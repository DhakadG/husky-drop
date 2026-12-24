// Low-res video previews. Originals stay untouched; a GitHub Actions job
// (.github/workflows/transcode-previews.yml) pulls videos that have no
// preview yet, runs ffmpeg, and PUTs an MP4 (1080p at most) back here. The worker stores
// it in a private "_previews" folder under DRIVE_PARENT_ID (never inside a
// shared folder, so folder-level "anyone with link" grants never reach it).
//
// KV footprint is deliberately one key, `previews:index`:
//   { files: {origId: {id, size, at}}, failed: {origId: {error, at, tries}},
//     runs: [last 20 run summaries], queue: {folderIds, fileIds, limit} }
// PUT does not touch KV; the Action reports in batches and the worker merges
// each report with a single write. Overview scans live in isolate memory.

import { accessToken, driveEnsureFolder, driveTrashFile } from "./drive.js";
import { listShareFolder } from "./share-album.js";
import { json, shareState, cleanText } from "./util.js";
import { mediaSig, sigScope } from "./share-token.js";
import { MEDIA_TTL, TIER_VARIANT, mediaUrl } from "./media-cache.js";
import { appLog } from "./applog.js";
import { liveStub, sendNotify } from "./store.js";
import { startWorkflow } from "./runners.js";

const INDEX_KEY = "previews:index";
const FOLDER_KEY = "previews:folder";
const FOLDER_NAME = "_previews";
const MAX_PREVIEW_BYTES = 90 * 1024 * 1024; // Workers request-body ceiling with margin
const MAX_TRIES = 3;
const RUNS_KEPT = 20;
// Which recipe (scripts/lib/video-plan.mjs) made a copy. The first one squeezed every video into
// 2.4 Mbps, portrait ones at three times the pixels: those are made again, the videos without a
// copy first. The old copy plays until the new one is there.
const COPY_VERSION = 2;
export const isRough = (entry) => !!entry && (entry.v || 1) < COPY_VERSION; // its w and h can be the copy's own, so they say nothing
// GitHub-hosted Linux runners: 4 vCPU each, 20 concurrent jobs on a public repo.
const MAX_SHARDS = 20;
const MAX_RUN_LIMIT = 5000;
// One runner clears roughly 300 videos in the 4h30m budget, so ask for as many
// as the queue needs and let the cap do the rest.
// Hash the file id so a video always belongs to the same runner, however much
// the pending list has shrunk since that runner last asked.
function shardOf(id, shards) {
  let h = 2166136261;
  for (let i = 0; i < id.length; i += 1) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % shards;
}
const defaultShards = (limit) => Math.max(1, Math.min(MAX_SHARDS, Math.ceil(limit / 300)));
const CRON_UTC = { hour: 21, minute: 30 }; // keep in sync with the workflow schedule
const WORKFLOW = "transcode-previews.yml";
const isVideo = (f) => /^video\//.test(f?.mimeType || f?.mime || "");

export async function previewIndex(env) {
  const raw = (await env.KV.get(INDEX_KEY, "json")) || {};
  // First version stored the file map flat.
  const files = raw.files || (raw.runs || raw.failed ? {} : raw);
  return { files, failed: raw.failed || {}, runs: raw.runs || [], queue: raw.queue || null, asked: raw.asked || [] };
}
const saveIndex = (env, index) => env.KV.put(INDEX_KEY, JSON.stringify(index));

// Listing fields for one file: `preview` (4h token) when ready, else the
// state so share pages can say "optimising soon" / "failed".
export async function previewFields(env, share, file, index) {
  if (!isVideo(file)) return {};
  const slug = share.slug;
  const entry = index.files[file.id];
  if (entry) {
    // Served through the media cache ladder (media-cache.js): the URL is
    // keyed by the original's id and the preview file's id, so a regenerated
    // preview gets a fresh URL and the old one simply ages out.
    const sig = await mediaSig(env, sigScope(share), file.id);
    const rev = entry.id.replace(/[^a-z0-9]/gi, "").slice(0, 16);
    const url = (fileId, variant, r, s) => mediaUrl(slug, fileId, variant, r, s);
    const fields = { preview: url(file.id, "video-720", rev, sig), previewExpiresAt: Date.now() + MEDIA_TTL * 1000, previewState: "ready" };
    // Drive generates thumbnails and videoMediaMetadata itself, and for a fair
    // number of these originals it simply never did - which is why those tiles
    // had no still and no duration while their size showed fine. The 720p
    // preview is a plain H.264 MP4 that Drive is happy to describe, so borrow
    // its metadata for whatever the original is missing.
    if (!Number(file.videoMediaMetadata?.durationMillis) && entry.ms) fields.dur = entry.ms;
    if (!Number(file.videoMediaMetadata?.width) && entry.w && entry.h) {
      fields.w = entry.w;
      fields.h = entry.h;
      fields.aspect = entry.w / entry.h;
    }
    if (!file.thumbnailLink) {
      const previewSig = await mediaSig(env, sigScope(share), entry.id);
      fields.thumbs = Object.fromEntries(Object.entries(TIER_VARIANT).map(([tier, variant]) => [tier, url(entry.id, variant, rev, previewSig)]));
      fields.thumb = fields.thumbs.base;
      fields.thumbsExpireAt = Date.now() + MEDIA_TTL * 1000;
    }
    return fields;
  }
  const failed = index.failed[file.id];
  return { previewState: failed && failed.tries >= MAX_TRIES ? "failed" : "queued" };
}

async function previewFolderId(env) {
  const cached = await env.KV.get(FOLDER_KEY);
  if (cached) return cached;
  const parent = env.DRIVE_PARENT_ID || undefined;
  const folder = await driveEnsureFolder(env, FOLDER_NAME, parent);
  await env.KV.put(FOLDER_KEY, folder.id).catch(() => {});
  return folder.id;
}

// ---- share tree scan (Drive reads with memory & KV cache) ----
const TREE_CACHE_KEY = "previews:tree_cache2";
const MAX_DEPTH = 3;
const CRAWL_PARALLEL = 6;
let scanMemo = { at: 0, tree: null };

async function scanShares(env, fresh = false) {
  if (!fresh && scanMemo.tree && Date.now() - scanMemo.at < 300_000) return scanMemo.tree;
  if (!fresh) {
    const cached = await env.KV.get(TREE_CACHE_KEY, "json").catch(() => null);
    if (cached && Array.isArray(cached) && cached.length) {
      scanMemo = { at: Date.now(), tree: cached };
      return cached;
    }
  }

  const slugs = (await env.KV.get("shares:index", "json")) || [];
  const folders = []; // {slug, label, folderId, name, depth, videos: [{id,name,size,mime}]}
  const seen = new Set();

  // A bounded pool: fanning out over every subfolder at once ran into the
  // subrequest cap and Drive's rate limit, and a failed listing silently
  // dropped the folder. Failures are marked `unreadable`; subfolders past
  // MAX_DEPTH are counted in `deeper` so coverage can say what it skipped.
  const queue = [];
  let active = 0;
  const visit = async ({ slug, label, folderId, name, depth, parentId, albumIds }) => {
    if (seen.has(folderId)) return;
    seen.add(folderId);
    const node = { slug, label, folderId, parentId, name, depth, videos: [] };
    folders.push(node);
    let pageToken = "";
    do {
      let page;
      try {
        page = await listShareFolder(env, albumIds, folderId, pageToken, { strict: true });
      } catch {
        node.unreadable = true;
        break;
      }
      for (const f of page.files || []) {
        if (f.mimeType === "application/vnd.google-apps.folder") {
          if (depth + 1 > MAX_DEPTH) node.deeper = (node.deeper || 0) + 1;
          else queue.push({ slug, label, folderId: f.id, name: f.name, depth: depth + 1, parentId: folderId });
        } else if (isVideo(f)) {
          node.videos.push({ id: f.id, name: f.name, size: Number(f.size) || 0, mime: f.mimeType });
        }
      }
      pageToken = page.nextPageToken || "";
    } while (pageToken);
  };
  const worker = async () => {
    for (;;) {
      const item = queue.shift();
      if (!item) {
        if (!active) return;
        await new Promise((r) => setTimeout(r, 20));
        continue;
      }
      active += 1;
      try {
        await visit(item);
      } finally {
        active -= 1;
      }
    }
  };

  for (const slug of slugs) {
    const share = await env.KV.get(`share:${slug}`, "json");
    if (shareState(share) !== "active") continue;
    for (const id of share.folderIds || []) queue.push({ slug, label: share.label || slug, folderId: id, name: share.label || slug, depth: 0, parentId: null, albumIds: share.albumIds });
  }
  await Promise.all(Array.from({ length: CRAWL_PARALLEL }, worker));

  scanMemo = { at: Date.now(), tree: folders };
  // No TTL: the overview must answer from this instantly; scans and the
  // nightly run refresh it.
  env.KV.put(TREE_CACHE_KEY, JSON.stringify(folders)).catch(() => {});
  return folders;
}

export function fileState(index, id) {
  if (index.files[id]) return "ready";
  const failed = index.failed[id];
  return failed && failed.tries >= MAX_TRIES ? "failed" : "pending";
}

// ---- GitHub Actions bridge (optional: needs GITHUB_TOKEN secret) ----
function ghConfigured(env) {
  return !!env.GITHUB_TOKEN;
}
async function gh(env, path, init = {}) {
  const repo = env.GITHUB_REPO || "DhakadG/husky-drop";
  return fetch(`https://api.github.com/repos/${repo}/actions/${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${env.GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
      "user-agent": "husky-drop-worker",
      ...(init.headers || {}),
    },
  });
}
async function activeRun(env) {
  if (!ghConfigured(env)) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 3000);
  try {
    const r = await gh(env, `workflows/${WORKFLOW}/runs?per_page=3`, { signal: ctrl.signal });
    if (!r.ok) return null;
    const { workflow_runs: runs = [] } = await r.json();
    const live = runs.find((run) => ["queued", "in_progress", "waiting"].includes(run.status));
    return live ? { id: live.id, status: live.status, startedAt: Date.parse(live.run_started_at || live.created_at), url: live.html_url } : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
function nextScheduledRun(now = Date.now()) {
  const next = new Date(now);
  next.setUTCHours(CRON_UTC.hour, CRON_UTC.minute, 0, 0);
  if (next.getTime() <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime();
}

function computeCoverage(tree, index) {
  const totals = { videos: 0, ready: 0, pending: 0, failed: 0, bytes: 0, previewBytes: 0 };
  const folders = tree.map((node) => {
    const row = { slug: node.slug, label: node.label, folderId: node.folderId, parentId: node.parentId || null, name: node.name, depth: node.depth, videos: node.videos.length, ready: 0, pending: 0, failed: 0, bytes: 0, previewBytes: 0 };
    for (const v of node.videos) {
      const state = fileState(index, v.id);
      row[state] += 1;
      row.bytes += v.size;
      row.previewBytes += index.files[v.id]?.size || 0;
    }
    for (const key of ["videos", "ready", "pending", "failed", "bytes", "previewBytes"]) totals[key] += row[key];
    return row;
  });
  const names = new Map(tree.flatMap((node) => node.videos.map((v) => [v.id, v])));
  const failed = Object.entries(index.failed).map(([id, f]) => ({ id, name: names.get(id)?.name || id, ...f }));
  // Previews whose original is no longer in any active share: deleted, moved,
  // or nested deeper than the scan goes. They are real storage, so they belong
  // in the byte totals, but they are not coverage.
  const orphans = Object.keys(index.files).filter((id) => !names.has(id)).length;
  return { folders, totals, failed, orphans };
}

// ---- admin: fast overview (returns in <50ms without waiting for a full Drive crawl) ----
export async function previewsOverview(request, env) {
  const [index, active, live] = await Promise.all([
    previewIndex(env),
    activeRun(env),
    env.LIVE_TRACKER
      ? liveStub(env)
          .fetch("https://live.internal/transcoder-status")
          .then((r) => r.json())
          .catch(() => null)
      : null,
  ]);

  // Use whatever tree we already have. `fresh` is about re-crawling Drive, and
  // that is the coverage endpoint's job - the overview must stay fast and must
  // not drop the numbers it can already answer.
  let tree = scanMemo.tree && Date.now() - scanMemo.at < 300_000 ? scanMemo.tree : null;
  if (!tree) {
    tree = await env.KV.get(TREE_CACHE_KEY, "json").catch(() => null);
    if (tree) scanMemo = { at: Date.now(), tree };
  }

  // Without the tree, nothing about coverage is knowable. `ready` counts every
  // preview in the index, including ones whose original has left the shares, so
  // reporting it beside a tree-wide `videos` produced "3777 of 3654, 103%".
  let totals = {
    videos: null,
    ready: null,
    pending: null,
    failed: Object.values(index.failed).filter((f) => (f.tries || 0) >= MAX_TRIES).length,
    bytes: 0,
    previewBytes: 0,
  };
  for (const f of Object.values(index.files)) totals.previewBytes += f.size || 0;

  let folders = null;
  let foldersLoading = false;
  let orphans = 0;
  let failed = Object.entries(index.failed).map(([id, f]) => ({ id, name: id, ...f }));

  if (tree) {
    const cov = computeCoverage(tree, index);
    folders = cov.folders;
    totals = cov.totals;
    failed = cov.failed;
    orphans = cov.orphans;
  } else {
    foldersLoading = true;
  }

  return json({
    totals,
    folders,
    foldersLoading,
    orphans,
    indexed: Object.keys(index.files).length,
    failed,
    runs: index.runs,
    queue: index.queue,
    active,
    live,
    nextRunAt: nextScheduledRun(),
    dispatchConfigured: ghConfigured(env),
    scannedAt: scanMemo.at,
  });
}

// ---- admin: separate coverage endpoint (can run in background without hanging overview) ----
export async function previewsCoverage(request, env) {
  const fresh = new URL(request.url).searchParams.get("fresh") === "1";
  const [index, tree] = await Promise.all([
    previewIndex(env),
    scanShares(env, fresh),
  ]);

  const cov = computeCoverage(tree, index);
  return json({
    totals: cov.totals,
    folders: cov.folders,
    failed: cov.failed,
    orphans: cov.orphans,
    unreadable: tree.filter((n) => n.unreadable).map((n) => n.name),
    tooDeep: tree.reduce((t, n) => t + (n.deeper || 0), 0),
    indexed: Object.keys(index.files).length,
    scannedAt: scanMemo.at,
  });
}

// ---- Action: what to do next ----
// Queue (explicit folders/files from the admin) first, then everything else.
// Files that failed MAX_TRIES times are skipped until retried from the admin.
export async function listPendingPreviews(request, env) {
  const url = new URL(request.url);
  const limit = Math.max(1, Math.min(MAX_RUN_LIMIT, Number(url.searchParams.get("limit")) || 20));
  // Shards let several runners drain one queue without talking to each other:
  // every runner gets the same ordered list and keeps every Nth entry.
  const shards = Math.max(1, Math.min(MAX_SHARDS, Number(url.searchParams.get("shards")) || 1));
  const shard = Math.max(0, Math.min(shards - 1, Number(url.searchParams.get("shard")) || 0));
  const cached = url.searchParams.get("cached") === "1";
  const index = await previewIndex(env);
  // Trust the folder over the index: a preview that exists in Drive but was
  // never reported (run killed before its batch) must not be made twice.
  if (!cached) {
    const inDrive = await previewsInFolder(env);
    let repaired = 0;
    for (const [of, entry] of Object.entries(inDrive)) {
      if (index.files[of]) continue;
      index.files[of] = entry;
      repaired += 1;
    }
    if (repaired) await saveIndex(env, index);
  }
  const tree = await scanShares(env, !cached);
  const byId = new Map(tree.flatMap((node) => node.videos.map((v) => [v.id, v])));
  const eligible = (id) => (index.failed[id]?.tries || 0) < MAX_TRIES;
  const wantsCopy = new Map();
  const push = (v) => v && !index.files[v.id] && eligible(v.id) && !wantsCopy.has(v.id) && wantsCopy.set(v.id, v);
  const queue = index.queue || {};
  for (const id of queue.fileIds || []) push(byId.get(id));
  for (const v of index.asked) push(v); // from the library: these may be in no share
  for (const node of tree) if ((queue.folderIds || []).includes(node.folderId)) node.videos.forEach(push);
  for (const node of tree) node.videos.forEach(push);
  // A copy the owner asked for can be of a video that is in no share, so only its id is known.
  const again = Object.entries(index.files).filter(([id, entry]) => isRough(entry) && eligible(id))
    .sort(([, a], [, b]) => (b.h || 0) - (a.h || 0)).map(([id]) => byId.get(id) || { id, name: id, size: 0, mime: "video/mp4" });
  const ordered = [...wantsCopy.values(), ...again];
  const wanted = Math.max(limit, Number(queue.limit) || 0);
  const mine = shards > 1 ? ordered.filter((v) => shardOf(v.id, shards) === shard) : ordered;
  return json({
    pending: mine.slice(0, Math.ceil(wanted / shards)),
    indexed: Object.keys(index.files).length,
    total: ordered.length,
    shard,
    shards,
  });
}

// Stream the original to the transcoder.
export async function previewSource(request, env, fileId) {
  const id = String(fileId || "").replace(/[^a-zA-Z0-9_-]/g, "");
  if (!id) return json({ error: "bad file id" }, 400);
  const tok = await accessToken(env);
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`, {
    headers: { authorization: `Bearer ${tok}` },
    signal: request.signal,
  });
  if (!r.ok || !r.body) return json({ error: "Drive download failed" }, 502);
  return new Response(r.body, { headers: { "content-type": r.headers.get("content-type") || "application/octet-stream" } });
}

// Store one finished preview in Drive. No KV write here: the Action reports
// the batch and `reportPreviewRun` records it.
export async function putPreview(request, env, fileId) {
  const id = String(fileId || "").replace(/[^a-zA-Z0-9_-]/g, "");
  if (!id) return json({ error: "bad file id" }, 400);
  const declared = Number(request.headers.get("content-length")) || 0;
  if (declared > MAX_PREVIEW_BYTES) return json({ error: "preview too large" }, 413);
  const body = await request.arrayBuffer();
  if (!body.byteLength || body.byteLength > MAX_PREVIEW_BYTES) return json({ error: "preview empty or too large" }, 413);

  const tok = await accessToken(env);
  const meta = { name: `${id}.mp4`, parents: [await previewFolderId(env)], appProperties: { previewOf: id } };
  const boundary = `hd-${crypto.randomUUID()}`;
  const head = `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\ncontent-type: video/mp4\r\n\r\n`;
  const payload = new Blob([head, body, `\r\n--${boundary}--`]);
  const r = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,size&supportsAllDrives=true", {
    method: "POST",
    headers: { authorization: `Bearer ${tok}`, "content-type": `multipart/related; boundary=${boundary}` },
    body: payload,
  });
  if (!r.ok) return json({ error: "Drive upload failed: " + (await r.text()).slice(0, 200) }, 502);
  const created = await r.json();
  return json({ ok: true, previewId: created.id, size: Number(created.size) || body.byteLength }, 201);
}

// Batch report from the Action: {runId, trigger, startedAt, finishedAt?,
// done: [{id, name, size, previewId, previewSize, ms}], skipped: [{id, name, error}]}.
// One KV write per report; the script reports every few files and at the end.
// KV has no compare-and-set and up to 20 shards report at once, so a
// read-modify-write here lost whichever reports landed in between. Reports go
// through the LiveTracker Durable Object, which applies them one batch at a
// time (and a burst in a single KV write).
export async function reportPreviewRun(request, env, ctx) {
  const b = await request.json().catch(() => null);
  if (!b || !b.runId) return json({ error: "runId required" }, 400);
  if (!env.LIVE_TRACKER) return json(await applyPreviewReports(env, ctx, [b]));
  const r = await liveStub(env).fetch("https://live.internal/preview-report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
  return json(await r.json().catch(() => ({ error: "report failed" })), r.status);
}

// Runs callers' batches strictly one after another; batches that arrive while
// one is being applied are merged into the next.
export function serialBatches(apply) {
  let waiting = [];
  let running = null;
  const drain = async () => {
    while (waiting.length) {
      const batch = waiting;
      waiting = [];
      try {
        const out = await apply(batch.map((w) => w.item));
        for (const w of batch) w.resolve(out);
      } catch (error) {
        for (const w of batch) w.reject(error);
      }
    }
    running = null;
  };
  return (item) =>
    new Promise((resolve, reject) => {
      waiting.push({ item, resolve, reject });
      running ||= drain();
    });
}

export async function applyPreviewReports(env, ctx, bodies) {
  const index = await previewIndex(env);
  for (const b of bodies) applyPreviewReport(env, ctx, index, b);
  await saveIndex(env, index);
  return { ok: true, indexed: Object.keys(index.files).length };
}

// Durations the share-index job read from preview files. They arrive through
// the same serialized queue as the runner reports, so neither overwrites the
// other; an entry replaced meanwhile (different preview id) is left alone.
export async function patchPreviewDurations(env, durations) {
  if (!Object.keys(durations).length) return;
  const body = { durations };
  if (!env.LIVE_TRACKER) return applyPreviewReports(env, null, [body]);
  await liveStub(env).fetch("https://live.internal/preview-report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
}

function applyPreviewReport(env, ctx, index, b) {
  if (b.durations) {
    for (const [id, d] of Object.entries(b.durations)) {
      const entry = index.files[id];
      if (!entry || entry.id !== d.previewId) continue;
      entry.ms = entry.ms || d.ms;
      if (!entry.w && d.w) Object.assign(entry, { w: d.w, h: d.h });
    }
    return;
  }
  const now = Date.now();
  const superseded = [];
  for (const d of b.done || []) {
    if (!d.id || !d.previewId) continue;
    // A run that was cancelled between transcoding and reporting leaves work
    // that the next run redoes, and putPreview always creates a new Drive file.
    // Bin the one we are replacing instead of leaking it.
    const prev = index.files[d.id];
    if (prev && prev.id !== d.previewId) superseded.push(prev.id);
    // ffprobe already read the duration and shape on the runner. Drive never
    // produced either for some of these originals, so this is the only place
    // the share page can get them.
    index.files[d.id] = {
      id: d.previewId,
      v: COPY_VERSION,
      size: Number(d.previewSize) || 0,
      at: now,
      ms: Math.max(0, Math.round(Number(d.durationMs) || 0)),
      w: Math.max(0, Math.round(Number(d.w) || 0)),
      h: Math.max(0, Math.round(Number(d.h) || 0)),
    };
    delete index.failed[d.id];
  }
  if (superseded.length) {
    ctx?.waitUntil?.(Promise.all(superseded.map((id) => driveTrashFile(env, id).catch(() => {}))));
    appLog(env, ctx, { level: "warn", area: "previews", message: `replaced ${superseded.length} duplicate preview(s)` });
  }
  for (const s of b.skipped || []) {
    if (!s.id) continue;
    const prev = index.failed[s.id] || { tries: 0 };
    index.failed[s.id] = { error: cleanText(s.error || "failed", 200), at: now, tries: prev.tries + 1 };
  }
  const runId = String(b.runId).slice(0, 40);
  const existing = index.runs.find((r) => r.id === runId);
  const run = existing || { id: runId, trigger: cleanText(b.trigger || "schedule", 20), startedAt: Number(b.startedAt) || now, done: 0, skipped: 0, bytes: 0, previewBytes: 0, items: [] };
  // A held-back report is re-sent, and a file that failed once can succeed
  // later in the same run. Count each file once, by its latest outcome, or the
  // run summary drifts above the number of videos that exist.
  const seen = new Map(run.items.map((i) => [i.id, i]));
  const record = (item) => {
    const prev = seen.get(item.id);
    if (prev) {
      if (prev.ok === item.ok) return false;
      // outcome flipped: undo the old one before counting the new
      if (prev.ok) {
        run.done -= 1;
        run.bytes -= prev.size || 0;
        run.previewBytes -= prev.previewSize || 0;
      } else {
        run.skipped -= 1;
      }
      run.items = run.items.filter((i) => i.id !== item.id);
    }
    seen.set(item.id, item);
    run.items.push(item);
    return true;
  };
  for (const d of b.done || []) {
    const item = { id: d.id, name: cleanText(d.name || d.id, 120), ok: true, ms: Number(d.ms) || 0, size: Number(d.size) || 0, previewSize: Number(d.previewSize) || 0 };
    if (!record(item)) continue;
    run.done += 1;
    run.bytes += item.size;
    run.previewBytes += item.previewSize;
  }
  for (const s of b.skipped || []) {
    if (record({ id: s.id, name: cleanText(s.name || s.id, 120), ok: false, error: cleanText(s.error || "", 200) })) run.skipped += 1;
  }
  run.items = run.items.slice(-300);
  for (const s of b.skipped || []) appLog(env, ctx, { level: "warn", area: "previews", message: `preview failed: ${s.name || s.id}`, detail: s.error });
  if (b.finishedAt) {
    run.finishedAt = Number(b.finishedAt) || now;
    run.pendingLeft = Number(b.pendingLeft) || 0;
    index.queue = null; // an explicit request has been served
    // Every parallel runner posts its own finishedAt; log and mail once.
    const firstFinish = !run.finishLogged;
    run.finishLogged = true;
    if (firstFinish) appLog(env, ctx, { area: "previews", message: `run ${runId} (${run.trigger}) finished: ${run.done} done, ${run.skipped} skipped, ${run.pendingLeft} left` });
    if (firstFinish && (run.done || run.skipped)) ctx?.waitUntil?.(sendNotify(env, { subject: `Video previews: ${run.done} made${run.skipped ? `, ${run.skipped} failed` : ""}${run.pendingLeft ? `, ${run.pendingLeft} left` : ""}`, html: `<p>${run.trigger} run ${runId}: <b>${run.done}</b> previews made, ${run.skipped} failed, ${run.pendingLeft} still pending.</p><p>${(run.bytes / 1e9).toFixed(2)} GB of originals → ${(run.previewBytes / 1e6).toFixed(0)} MB of previews.</p><p><a href="${env.SELF_ORIGIN}/admin/previews">Video previews</a></p>`, category: "video-previews", idempotencyKey: `prev-digest-${runId}` }));
  }
  if (!existing) index.runs.unshift(run);
  index.runs = index.runs.slice(0, RUNS_KEPT);
}

// ---- admin actions ----
// Queue specific folders/files (or everything) and start the workflow now.
export async function startPreviewRun(request, env) {
  const b = await request.json().catch(() => ({}));
  const index = await previewIndex(env);
  const folderIds = (b.folderIds || []).map((id) => cleanText(id, 120)).filter(Boolean).slice(0, 50);
  const fileIds = (b.fileIds || []).map((id) => cleanText(id, 120)).filter(Boolean).slice(0, 500);
  const limit = Math.max(1, Math.min(MAX_RUN_LIMIT, Math.trunc(b.limit) || 40));
  const shards = Math.max(1, Math.min(MAX_SHARDS, Math.trunc(b.shards) || defaultShards(limit)));
  if (b.retryFailed) index.failed = {};
  index.queue = { folderIds, fileIds, limit, at: Date.now() };
  await saveIndex(env, index);
  const answer = await dispatchRun(env, limit, shards);
  return json(answer, answer.ok ? 202 : 502);
}

async function dispatchRun(env, limit, shards) {
  if (!ghConfigured(env)) return { ok: true, queued: true, dispatched: false, reason: "GITHUB_TOKEN not set - the nightly run will pick the queue up" };
  if (await activeRun(env)) return { ok: true, queued: true, dispatched: false, reason: "a run is already in progress" };
  const r = await startWorkflow(env, WORKFLOW, { limit: String(limit), shards: String(shards) });
  if (r.status !== 204) return { ok: false, queued: true, dispatched: false, reason: `GitHub refused: ${r.status} ${(await r.text()).slice(0, 120)}` };
  return { ok: true, queued: true, dispatched: true, limit, shards };
}

// Videos the owner asked for in the library. They wait in the index, with what the
// runner needs to know, because the scan of the shares does not see them.
export async function askForPreviews(env, files) {
  const index = await previewIndex(env);
  const ids = new Set(files.map((f) => f.id));
  index.asked = [...index.asked.filter((f) => !index.files[f.id] && !ids.has(f.id)), ...files.filter((f) => !index.files[f.id])];
  for (const id of ids) delete index.failed[id];
  await saveIndex(env, index);
  return dispatchRun(env, files.length, defaultShards(files.length));
}

// Stop the workflow run that is going. GitHub has no pause, so this cancels;
// previews already reported stay, the rest are picked up by the next run.
export async function cancelPreviewRun(request, env) {
  if (!ghConfigured(env)) return json({ error: "GITHUB_TOKEN not set" }, 400);
  const live = await activeRun(env);
  if (!live) return json({ ok: true, cancelled: false, reason: "no run in progress" });
  const r = await gh(env, `runs/${live.id}/cancel`, { method: "POST" });
  if (r.status !== 202) return json({ ok: false, cancelled: false, reason: `GitHub refused: ${r.status}` }, 502);
  return json({ ok: true, cancelled: true, id: live.id });
}

export async function retryFailedPreviews(request, env) {
  const b = await request.json().catch(() => ({}));
  const index = await previewIndex(env);
  const ids = (b.fileIds || []).map(String);
  if (ids.length) for (const id of ids) delete index.failed[id];
  else index.failed = {};
  await saveIndex(env, index);
  return json({ ok: true, failed: Object.keys(index.failed).length });
}

// Remove one preview (Drive trash + index) so the next run regenerates it.
export async function deletePreview(env, fileId) {
  const id = cleanText(fileId, 120);
  const index = await previewIndex(env);
  const entry = index.files[id];
  if (!entry) return json({ error: "no preview for this file" }, 404);
  await driveTrashFile(env, entry.id);
  delete index.files[id];
  await saveIndex(env, index);
  return json({ ok: true });
}

// Called when an original is trashed: drop its preview too (no-op otherwise).
export async function forgetPreview(env, fileId) {
  const index = await previewIndex(env);
  const entry = index.files[fileId];
  if (!entry) return;
  await driveTrashFile(env, entry.id).catch(() => {});
  delete index.files[fileId];
  await saveIndex(env, index);
}

// previewOf -> {id, size, at} for everything in the _previews folder.
async function previewsInFolder(env) {
  const folderId = await previewFolderId(env);
  const tok = await accessToken(env);
  const files = {};
  let pageToken = "";
  do {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and trashed=false`,
      fields: "nextPageToken,files(id,size,appProperties,createdTime)",
      pageSize: "1000",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const r = await fetch("https://www.googleapis.com/drive/v3/files?" + params, { headers: { authorization: `Bearer ${tok}` } });
    if (!r.ok) throw new Error("Drive list failed");
    const page = await r.json();
    for (const f of page.files || []) {
      const of = f.appProperties?.previewOf;
      if (of) files[of] = { id: f.id, size: Number(f.size) || 0, at: Date.parse(f.createdTime) || Date.now() };
    }
    pageToken = page.nextPageToken || "";
  } while (pageToken);
  return files;
}

// Rebuild the file map from the _previews folder (recovery after a KV wipe).
export async function reindexPreviews(request, env) {
  const index = await previewIndex(env);
  try {
    index.files = await previewsInFolder(env);
  } catch {
    return json({ error: "Drive list failed" }, 502);
  }
  await saveIndex(env, index);
  return json({ ok: true, indexed: Object.keys(index.files).length });
}
