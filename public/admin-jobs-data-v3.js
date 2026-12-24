import { ago } from "./admin-people-data-v3.js";

// Background jobs in words, from GET /api/admin/pipelines. No DOM, so scripts/admin-system-test.mjs can run it.
// A row: { id, icon, name, of?, state, status, detail, done?, actions: [[icon, label, path, body, isMain?]], url?, log? }

const plural = (n, word) => `${Number(n).toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
const GITHUB = "DhakadG/husky-drop";
const FAILED = ["failure", "timed_out", "startup_failure"];
const QUIET_MS = 15 * 60_000; // a runner that has not reported for this long has stopped

const runsOf = (p, kind) => (p.github?.runs || []).filter((r) => r.kind === kind);
const liveRun = (p, kind) => runsOf(p, kind).find((r) => r.status !== "completed");
const lastRun = (p, kind) => runsOf(p, kind).find((r) => r.status === "completed");
const stop = (run) => ["close", "Cancel", "/api/admin/pipelines/cancel", { runId: run.id }];

function left(startedAt, done, total, now) {
  if (done < 20 || done >= total) return "";
  const min = Math.ceil(((now - startedAt) / done) * (total - done) / 60_000);
  return min < 90 ? `About ${min} min left` : `About ${Math.round(min / 60)} h left`;
}

// A runner that crashed or was cancelled leaves an unfinished report behind; its end is the newer fact.
const crashed = (last, progress) => [...FAILED, "cancelled"].includes(last?.conclusion) && (progress.startedAt || 0) <= last.updatedAt;

// Rows made by a GitHub workflow share everything but their numbers.
function runnerRow(p, base, { kind, path, body = {}, progress, idle }) {
  const live = liveRun(p, kind);
  const last = lastRun(p, kind);
  if (live ? live.status === "in_progress" : progress && !crashed(last, progress)) {
    const { done = 0, total = 0, startedAt = 0 } = progress || {};
    const status = total ? `Running · ${done.toLocaleString()} of ${total.toLocaleString()}` : "Running";
    return { ...base, state: "running", status, detail: total ? left(startedAt, done, total, p.now) : idle, ...(total && { done: done / total }), actions: live ? [stop(live)] : [] };
  }
  if (live) return { ...base, state: "queued", status: "Queued", detail: "Waiting for a runner on GitHub", actions: [stop(live)] };
  // GitHub stops the schedule of a quiet repository. The Worker wakes it at night (wakeRunners in src/pipelines.js).
  if (p.github?.off?.includes(kind)) return { ...base, state: "failed", status: "Switched off by GitHub", detail: "The repository was quiet for 60 days. Arukura switches this on again tonight, or now if you run it.", url: `https://github.com/${GITHUB}/actions`, actions: [["play", "Run now", path, body, true]] };
  if (!p.github?.configured) return { ...base, state: "idle", status: "Runs at night", detail: `${idle} · “Run now” needs a GitHub token`, actions: [] };
  if (FAILED.includes(last?.conclusion)) return { ...base, state: "failed", status: `Failed ${ago(last.updatedAt)}`, detail: "The runner on GitHub stopped with an error.", url: last.url, actions: [["refresh", "Retry now", path, body, true]] };
  return { ...base, state: "idle", status: `Idle${last ? ` · last run ${ago(last.updatedAt)}` : ""}`, detail: idle, actions: [["play", "Run now", path, body]] };
}

// The runs before, one line each, for "Past runs".
const smaller = (r) => (r.bytesOut && r.bytesOut < r.bytesIn ? `${Math.floor((1 - r.bytesOut / r.bytesIn) * 100)}% smaller` : "");
const line = (at, ...parts) => `${ago(at)}: ${parts.filter(Boolean).join(", ")}`;
const some = (n, word) => n > 0 && `${n.toLocaleString()} ${word}`;
function thumbsPast(p) {
  const over = (r) => r.finishedAt || p.now - (r.updatedAt || r.startedAt) > QUIET_MS; // the one that goes is above
  const made = (p.shareThumbs?.runs || []).filter(over).map((r) => [r.startedAt, some(r.made, "made"), some(r.had, "there already"), some(r.failed, "failed"), smaller(r)]);
  const raw = (p.sharePreviews?.runs || []).map((r) => [r.startedAt, r.done ? `${plural(r.done, "RAW or HEIC file")} done` : "no RAW or HEIC files", some(r.kept, "kept as they are"), some(r.skipped, "failed")]);
  return [...made, ...raw].sort((a, b) => b[0] - a[0]).slice(0, 10).map((x) => line(...(x.some((v, i) => i && v) ? x : [x[0], "nothing to do"])));
}

function thumbs(p) {
  const run = p.shareThumbs?.runs?.[0];
  const shards = Object.values(run?.shards || {});
  // A runner that crashed never says it finished, so an old report is not "running".
  // A new run on GitHub that has not reported yet must not show the counts of the one before.
  const live = liveRun(p, "share-previews");
  const going = run && !run.finishedAt && (live ? String(live.id) === String(run.id) : p.now - (run.updatedAt || 0) < QUIET_MS);
  const progress = going && { done: run.made + run.had + run.failed, total: shards.reduce((t, x) => t + (x.total || 0), 0), startedAt: run.startedAt };
  const pending = p.sharePreviews?.pending || 0;
  const kept = p.sharePreviews?.keptOriginal || 0;
  const idle = [pending ? `${plural(pending, "photo")} waiting for a preview` : `${plural(p.shareThumbs?.files || 0, "file")} in your shares`, kept && `${plural(kept, "RAW or HEIC file")} shown as they are`].filter(Boolean).join(" · ");
  const ended = shards.filter((x) => x.finished).length;
  const row = runnerRow(p, { id: "thumbs", icon: "images", name: "Thumbnails" }, { kind: "share-previews", path: "/api/admin/share-index/previews/run", progress, idle });
  if (going && run.shardsTotal > 1) row.detail = [row.detail, `${ended} of ${run.shardsTotal} runners are finished`].filter(Boolean).join(" · ");
  return { ...row, past: thumbsPast(p) };
}

function videos(p) {
  const { indexed = 0, failed = 0, runs = [] } = p.videoPreviews || {};
  const run = runs[0];
  const row = runnerRow(p, { id: "videos", icon: "video", name: "Video previews", url: "/admin/previews?ui=3" }, {
    kind: "video-previews",
    path: "/api/admin/previews/run",
    idle: [plural(indexed, "video"), failed && `${failed} failed`].filter(Boolean).join(" · "),
    progress: run && !run.finishedAt && p.now - (run.updatedAt || run.startedAt || 0) < QUIET_MS && { startedAt: run.startedAt },
  });
  // Videos that failed stay out of the next run until they are asked for again.
  if (failed && row.state === "idle" && row.actions.length) row.actions = [["refresh", "Retry failed", "/api/admin/previews/run", { retryFailed: true }]];
  if (failed && row.state === "failed") row.actions[0][3] = { retryFailed: true };
  return row;
}

const PHASES = { walk: "Reading folders", warm: "Making thumbnails" };
const STALLED_MS = 5 * 60_000;
const albums = (n) => plural(n, "album");
const RUN = "/api/admin/share-index/run";

// One album: what its file list is doing. A job that has not moved for five minutes has stopped.
function album(p, x) {
  const row = { id: `index-${x.slug}`, icon: "list", name: "Album list", of: x.label || x.slug, slug: x.slug, files: x.files || 0, detail: "", actions: [] };
  if (x.active) {
    const moved = x.active.updatedAt || x.active.startedAt || 0;
    if (p.now - moved > STALLED_MS) return { ...row, state: "failed", status: `Stopped ${ago(moved)}`, detail: "It stopped halfway. The album still opens.", actions: [["refresh", "Continue", `/api/admin/share-index/jobs/${encodeURIComponent(x.active.id)}/continue`, {}]] };
    return { ...row, state: "running", status: `Running · started ${ago(x.active.startedAt)}`, detail: PHASES[x.active.phase] || "" };
  }
  if (x.last?.status === "failed") return { ...row, state: "failed", status: `Failed ${ago(x.last.finishedAt)}`, detail: x.last.error || "It stopped without a reason.", log: "share-index", actions: [["refresh", "Retry now", RUN, { slug: x.slug }]] };
  return { ...row, state: "idle", status: x.indexedAt ? `Read ${ago(x.indexedAt)}${x.complete === false ? " · not complete" : x.needsReindex ? " · changed since" : ""}` : "Not read yet", actions: [["refresh", "Read now", RUN, { slug: x.slug }]] };
}

const WHY = { schedule: "at night", manual: "started by you", changes: "after a change in Drive", create: "for a new share", edit: "after the share was edited", dedupe: "after files were removed" };
function indexPast(p) {
  const names = new Map((p.shareIndex?.shares || []).map((x) => [x.slug, x.label || x.slug]));
  return (p.shareIndex?.jobs || []).map((j) => line(j.finishedAt || j.startedAt, names.get(j.slug) || j.slug, j.status === "failed" ? `failed. ${j.error || ""}`.trim() : j.status, WHY[j.trigger]));
}

const ORDER = { failed: 0, running: 1, idle: 2 };
// Ended albums are not read any more, so they are only counted.
export function albumRows(p) {
  const all = p?.shareIndex?.shares || [];
  const open = all.filter((x) => (x.state || "active") === "active" || x.active);
  return { ended: all.length - open.length, rows: open.map((x) => album(p, x)).sort((a, b) => ORDER[a.state] - ORDER[b.state] || b.files - a.files) };
}

function index(p) {
  const { rows } = albumRows(p);
  const busy = rows.filter((x) => x.state !== "idle");
  if (busy.length) return busy;
  const last = Math.max(0, ...(p.shareIndex?.shares || []).map((x) => x.indexedAt || 0));
  return [{ id: "index", icon: "list", name: "Album lists", state: "idle", status: last ? `Idle · last run ${ago(last)}` : "Idle", detail: `${plural(rows.reduce((t, x) => t + x.files, 0), "file")} in ${albums(rows.length)}`, actions: [] }];
}

// The Jobs page lists the albums beside this, so here they are one row.
function albumsAsOne(p, rows) {
  const some = rows.filter((x) => x.of);
  if (!some.length) return rows.map((x) => (x.id === "index" ? { ...x, past: indexPast(p) } : x));
  const failed = some.filter((x) => x.state === "failed").length;
  const one = { id: "index", icon: "list", name: "Album lists", state: failed ? "failed" : "running", status: failed ? `${albums(failed)} stopped` : `Reading ${albums(some.length)}`, detail: "", actions: [], past: indexPast(p) };
  return [...rows.filter((x) => x.id === "thumbs" || x.id === "videos"), one, ...rows.filter((x) => ["archive", "photos"].includes(x.id))];
}

function changes({ changes: c }) {
  return { id: "changes", icon: "drive", name: "Changes in Drive", state: "idle", status: c?.checkedAt ? `Checked ${ago(c.checkedAt)}` : "Not checked yet", detail: "Checked each night and when somebody opens an album", actions: [["refresh", "Check now", "/api/admin/share-index/check-changes", {}]] };
}

function cleanup({ orphans: o }) {
  return { id: "cleanup", icon: "trash", name: "Old previews", state: "idle", status: o?.at ? `Cleaned ${ago(o.at)}` : "Never cleaned", detail: o?.at ? `${plural(o.removed || 0, "old preview")} removed, ${Number(o.referenced || 0).toLocaleString()} kept` : "Previews that no album uses any more", actions: [["trash", "Clean up", "/api/admin/media/orphans", {}]] };
}
export const pageRows = (p) => (p ? [...alertRows(p, ownRows(p)), ...albumsAsOne(p, ownRows(p)), changes(p), cleanup(p), watcher(p)] : []);

// ---- The runs on GitHub ----

const RUNS = { "share-previews": "Thumbnails", "video-previews": "Video previews", "image-archive": "Image archive", "google-photos": "Google Photos" };
const ENDS = { success: ["ok", "Done"], cancelled: ["idle", "Cancelled"] };
function took(ms) {
  const min = Math.round(ms / 60_000);
  return ms <= 0 || min > 24 * 60 ? "" : min < 1 ? "under a minute" : min < 90 ? `${min} min` : `${Math.round(min / 60)} h`; // GitHub changes updatedAt of old runs later
}
export function runRows(p) {
  return (p?.github?.runs || []).slice(0, 8).map((r) => {
    const [state, word] = r.status !== "completed" ? ["running", r.status === "in_progress" ? "Running" : "Queued"] : ENDS[r.conclusion] || ["failed", "Failed"];
    const time = r.status === "completed" ? took(r.updatedAt - r.startedAt) : "";
    return { id: r.id, name: RUNS[r.kind] || r.kind, state, status: time ? `${word} · took ${time}` : word, how: r.event === "schedule" ? "Nightly" : "Started by you or an upload", at: r.startedAt, url: r.url };
  });
}

export const totals = (p) => [
  ["Photo previews", p.sharePreviews?.indexed || 0],
  ["Video previews", p.videoPreviews?.indexed || 0],
  ["Files in open albums", p.shareThumbs?.files || 0],
  ["Waiting for a preview", p.sharePreviews?.pending || 0],
];

const IMAGES = "/admin/images?ui=3";
function archive(p) {
  const base = { id: "archive", icon: "archive", name: "Image archive", url: IMAGES };
  const { active, last } = p.images || {};
  if (!active) return { ...base, state: "idle", status: last?.finishedAt ? `Idle · last run ${ago(last.finishedAt)}` : "Idle", detail: last ? plural(last.fileCount || 0, "file") : "No jobs yet", actions: [] };
  const done = active.progress?.done || 0;
  const total = active.fileCount || 0;
  const count = `${done.toLocaleString()} of ${total.toLocaleString()}`;
  const act = (icon, label, word) => [icon, label, `/api/admin/images/jobs/${encodeURIComponent(active.id)}/${word}`, {}];
  const bar = total ? { done: done / total } : {};
  if (active.status === "queued") return { ...base, state: "queued", status: `Queued · ${plural(total, "file")}`, detail: "Starts after the job before it", actions: [act("close", "Cancel", "cancel")] };
  if (active.status === "running") return { ...base, ...bar, state: "running", status: `Running · ${count}`, detail: "", actions: [act("pause", "Pause", "pause")] };
  return { ...base, ...bar, state: "paused", status: `Paused · ${count}`, detail: active.status === "pausing" ? "Finishing the current file" : "", actions: [act("play", "Resume", "resume")] };
}

function toPhotos({ photos: j }) {
  const base = { id: "photos", icon: "upload", name: "To Google Photos", url: "/library/photos" };
  if (!j) return { ...base, state: "idle", status: "Idle", detail: "Start it from a folder in the library", actions: [] };
  const done = j.sent + j.had + Object.values(j.failed).reduce((n, v) => n + v, 0);
  const count = `${done.toLocaleString()} of ${j.total.toLocaleString()}`;
  const act = (icon, label, word) => [[icon, label, `/api/admin/photos/jobs/${encodeURIComponent(j.id)}/${word}`, {}]];
  if (j.status === "done") return { ...base, state: "idle", status: `Idle · last run ${ago(j.finishedAt)}`, detail: plural(j.sent, "file"), actions: [] };
  if (j.status === "stopped") return { ...base, done: done / j.total, state: j.trouble ? "failed" : "paused", status: `Stopped · ${count}`, detail: "", actions: act("play", "Continue", "continue") };
  const waits = j.status === "waiting";
  return { ...base, done: done / j.total, state: waits ? "queued" : "running", status: `${waits ? "Waiting" : "Sending"} · ${count}`, detail: waits ? "Google’s limit for today is reached. Goes on tomorrow" : "", actions: act("pause", "Stop", "stop") };
}

// What the watcher found (src/job-alerts.js), unless the job's own row says it already.
const ROW_OF = { "share-previews": "thumbs", "video-previews": "videos", "google-photos": "photos", "image-archive": "archive", "album-lists": "index" };
function alertRows(p, rows) {
  const told = (id) => rows.some((x) => x.state === "failed" && (x.id === ROW_OF[id] || (id === "album-lists" && x.of)));
  return (p.alerts?.open || []).filter((x) => !told(x.id)).map((x) => ({ id: `alert-${x.id}`, icon: "alert", name: x.name, state: "failed", status: `Noticed ${ago(x.at)}`, detail: x.text, actions: [] }));
}
const watcher = ({ alerts }) => ({ id: "watcher", icon: "mail", name: "Job alerts", state: "idle", status: alerts ? `Checked ${ago(alerts.checkedAt)}` : "Not checked yet", detail: "One e-mail when a job fails or stops coming, and one when it works again", actions: [] });

const ownRows = (p) => [thumbs(p), videos(p), ...index(p), archive(p), toPhotos(p)];
export const jobRows = (p) => (p ? [...alertRows(p, ownRows(p)), ...ownRows(p)] : []);
export const failedJobs = (p) => jobRows(p).filter((x) => x.state === "failed");
export const jobName = (x) => (x.of ? `${x.name}: ${x.of}` : x.name);
// "2 jobs are running", next to "Worker online".
export function busyLine(p) {
  const n = jobRows(p).filter((x) => x.state === "running").length;
  return n ? `${plural(n, "job")} running` : "Nothing is running";
}
export const isBusy = (rows) => rows.some((x) => ["running", "queued"].includes(x.state));

// Several of these answers are a success that did nothing, with the reason next to it.
export function outcome(d = {}, path = "") {
  if (d.jobs?.some((j) => j.trouble && path.includes(j.id))) return { ok: false, text: "GitHub did not start it. Try again." };
  const no = d.dispatched === false || d.started === false || d.cancelled === false || d.skipped;
  if (no) return { ok: false, text: String(d.reason || d.skipped || "Nothing was started.") };
  if ("changes" in d) return { ok: true, text: d.changes ? `${plural(d.changes, "change")} in Drive, ${plural(d.shares, "share")} affected` : "Nothing changed in Drive" };
  return { ok: true, text: "" };
}

// ---- Log ----

// The newest page in front of what was loaded before. No overlap means lines are missing in between, so the old ones go.
export function joinLog(had, fresh) {
  const last = fresh.at(-1)?.id;
  const old = had.filter((r) => r.id < last);
  return had.some((r) => r.id >= last) ? [...fresh, ...old] : fresh;
}

// Errors of the last day that nobody marked as read, and where they came from, most first.
const ALERT_MS = 86_400_000;
export const unreadOf = (errors, read, now) => errors.filter((r) => r.level === "error" && now - r.at < ALERT_MS && !read.has(r.id));
export const byArea = (list) => [...Map.groupBy(list, (r) => r.area)].map(([area, all]) => [area, all.length]).sort((a, b) => b[1] - a[1]);

// Picks everything between two rows, for a click with Shift held.
export function between(ids, from, to) {
  const [a, b] = [ids.indexOf(from), ids.indexOf(to)].sort((x, y) => x - y);
  return a < 0 ? [to] : ids.slice(a, b + 1);
}

export const logText = (r) => [`${new Date(r.at).toISOString()}  ${r.level.toUpperCase()}  ${r.area}  ${r.message}`, ...(r.detail ? [pretty(r.detail).replace(/^/gm, "    ")] : [])].join("\n");

export function pretty(detail) {
  try {
    return JSON.stringify(JSON.parse(detail), null, 2);
  } catch {
    return detail; // plain text
  }
}
