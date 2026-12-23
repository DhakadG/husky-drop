import { ago } from "./admin-people-data-v3.js";

// Video previews in words, from GET /api/admin/previews/overview and /coverage.
// No DOM, so scripts/admin-system-test.mjs can run it.

export const MOST = 50; // folders in one request; the server drops the rest without a word
const plural = (n, word) => `${Number(n).toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
const percent = (a, b) => (b ? Math.floor((a / b) * 100) : 0);
const smaller = (from, to) => (from && to && to < from ? `${percent(from - to, from)}% smaller` : "");

// null means Drive was not read yet. That is not the same as none.
export function totals(t = {}) {
  const n = (v) => (v == null ? "–" : v.toLocaleString());
  return [
    ["Videos", n(t.videos)],
    ["Ready", t.videos ? `${n(t.ready)} · ${percent(t.ready, t.videos)}%` : n(t.ready)],
    ["Waiting", n(t.pending)],
    ["Failed", n(t.failed), !!t.failed],
    ["Size of the previews", t.previewBytes ? fmtBytes(t.previewBytes) : "–"],
  ];
}

// How many videos a run is for: those chosen, those that wait in the chosen folders, or all.
export function howMany({ fileIds, folderIds }, { data, folders }) {
  const n = fileIds?.length || (folderIds ? (folders || []).filter((f) => folderIds.includes(f.folderId)).reduce((sum, f) => sum + f.videos - f.ready, 0) : data?.totals.videos);
  return n || 40;
}

// Under the title: when they are made, what waits, and what it is good for.
export function lead(d, clock = (at) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })) {
  const { bytes = 0, previewBytes = 0, videos = 0, ready = 0 } = d.totals || {};
  const asked = [d.queue?.folderIds?.length && plural(d.queue.folderIds.length, "folder"), d.queue?.fileIds?.length && plural(d.queue.fileIds.length, "video")].filter(Boolean).join(" and ");
  return [
    d.nextRunAt && `New videos are done every night. Next: ${clock(d.nextRunAt)}.`,
    asked && `You asked for ${asked}; the next run does them first.`,
    d.dispatchConfigured === false && "Starting one now needs a GitHub token.",
    videos && ready === videos && previewBytes && bytes > previewBytes && `A guest who watches everything once loads ${fmtBytes(bytes - previewBytes)} less.`,
    d.orphans && `${plural(d.orphans, "preview")} ${d.orphans === 1 ? "belongs" : "belong"} to videos that are in no open album any more.`,
  ].filter(Boolean).join(" ");
}

const FITS = { all: () => true, waiting: (f) => f.pending > 0, failed: (f) => f.failed > 0, done: (f) => f.ready === f.videos };
function words(f) {
  if (f.ready === f.videos) return { state: "ok", status: f.videos === 1 ? "Ready" : `All ${f.videos.toLocaleString()} ready` };
  const status = `${f.ready.toLocaleString()} of ${f.videos.toLocaleString()} ready${f.failed ? ` · ${f.failed} failed` : ""}`;
  return { state: f.failed && !f.pending ? "failed" : "idle", status };
}

// The folders with videos, under the album they belong to. A folder deep down shows the way to it.
export function albums(folders, { view = "all", q = "" } = {}) {
  const byId = new Map(folders.map((f) => [f.folderId, f]));
  const way = (f) => {
    const names = [];
    for (let at = f; at && names.length < 12; at = byId.get(at.parentId)) names.unshift(at.name);
    return (names.length > 1 ? names.slice(1) : names).join(" / ");
  };
  const find = q.trim().toLowerCase();
  const rows = folders
    .filter((f) => f.videos && FITS[view](f))
    .map((f) => ({ id: f.folderId, slug: f.slug, album: f.label || f.slug, name: way(f), videos: f.videos, ready: f.ready, failed: f.failed, open: f.ready < f.videos, ...words(f) }))
    .filter((r) => `${r.album} ${r.name}`.toLowerCase().includes(find));
  return [...Map.groupBy(rows, (r) => r.slug)].map(([slug, list]) => ({ slug, label: list[0].album, rows: list, ...sum(list) }));
}
function sum(list) {
  const videos = list.reduce((t, r) => t + r.videos, 0);
  const ready = list.reduce((t, r) => t + r.ready, 0);
  return { open: list.some((r) => r.open), status: words({ videos, ready, failed: list.reduce((t, r) => t + r.failed, 0) }).status };
}

function rate({ startedAt, done }, now) {
  const min = (now - startedAt) / 60_000;
  return startedAt && done > 2 && min > 1 ? `${(done / min).toFixed(1)} a minute` : "";
}

const STAGES = { downloading: "Reading from Drive", transcoding: "Making the preview", uploading: "Saving to Drive" };
export function liveView(live, now = Date.now()) {
  if (!live?.active) return null;
  const { done = 0, skipped = 0, total = 0, startedAt } = live;
  const seen = done + skipped;
  const min = startedAt && seen >= 3 && total > seen ? Math.ceil(((now - startedAt) / seen) * (total - seen) / 60_000) : 0;
  return {
    url: live.runId && /^\d+$/.test(live.runId) ? `https://github.com/DhakadG/husky-drop/actions/runs/${live.runId}` : "",
    ended: (live.recent || []).slice(0, 5).map((r) => ({ name: r.name, ok: r.ok, note: r.ok ? `${fmtBytes(r.size)} to ${fmtBytes(r.previewSize)}` : plain(r.error) })),
    title: total ? `${seen.toLocaleString()} of ${total.toLocaleString()}` : "Starting",
    done: total ? Math.min(1, seen / total) : 0,
    facts: [min && (min < 90 ? `About ${min} min left` : `About ${Math.round(min / 60)} h left`), rate(live, now), plural(Object.keys(live.runners || {}).length || 1, "runner"), smaller(live.bytesIn, live.bytesOut), skipped && `${skipped} failed`].filter(Boolean).join(" · "),
    now: Object.entries(live.workers || {}).sort().map(([id, w]) => ({ id, name: w.name, stage: STAGES[w.stage] || STAGES.transcoding, done: (w.percent || 0) / 100, size: [fmtBytes(w.size || 0), w.speed, w.fps && `${w.fps}\u00a0fps`].filter(Boolean).join(" · ") })),
  };
}

const PLAIN = [[/moov atom|invalid data|could not find codec/i, "The file is damaged or not complete"], [/download/i, "Drive did not send the video"], [/upload/i, "Drive did not take the preview"], [/timed? ?out/i, "It took too long"]];
const plain = (error) => PLAIN.find(([pattern]) => pattern.test(error))?.[1] || error || "No reason given";
const NEED = 3; // tries before a video is left out of the nightly run
export const failedRows = (list = []) => list.map((f) => ({ id: f.id, name: f.name === f.id ? "A video that is not in an open album" : f.name, why: plain(f.error), note: `${f.tries >= NEED ? "Given up" : "Tries again tonight"} · ${ago(f.at)}` }));

export function runs(list = []) {
  return list.map((r) => {
    const min = Math.round(((r.finishedAt || 0) - r.startedAt) / 60_000);
    const facts = [r.finishedAt && (min < 1 ? "under a minute" : `${min} min`), smaller(r.bytes, r.previewBytes)].filter(Boolean).join(" · ");
    return {
      id: r.id, at: r.startedAt, how: r.trigger === "schedule" ? "Nightly" : "Started by you or an upload", facts,
      state: r.skipped && !r.done ? "failed" : "ok",
      status: r.done || r.skipped ? [r.done && `${plural(r.done, "preview")} made`, r.skipped && `${r.skipped} failed`].filter(Boolean).join(", ") : "Nothing to do",
      again: (r.items || []).filter((i) => !i.ok && i.id).map((i) => i.id),
      items: (r.items || []).map((i) => ({ name: i.name || i.id, ok: i.ok, note: i.ok ? `${fmtBytes(i.size)} to ${fmtBytes(i.previewSize)}` : i.error || "failed" })),
    };
  });
}

// What the answer to "make previews" means for the owner.
export function started(d) {
  if (d.dispatched) return { ok: true, text: "Started. The first video shows up here in a minute or two." };
  if (/already in progress/.test(d.reason || "")) return { ok: true, text: "Added. A run is going, so these come in the one after it." };
  if (d.queued && /GITHUB_TOKEN/.test(d.reason || "")) return { ok: true, text: "Saved for tonight. Starting now needs a GitHub token." };
  return { ok: false, text: d.reason || "Couldn’t start. Try again." };
}
