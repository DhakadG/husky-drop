import { ago } from "./admin-people-data-v3.js";

// Background jobs in words, from GET /api/admin/pipelines. No DOM, so scripts/admin-system-test.mjs can run it.
// A row: { id, icon, name, of?, state, status, detail, done?, actions: [[icon, label, path, body, isMain?]], url?, log? }

const plural = (n, word) => `${Number(n).toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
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
  if (!p.github?.configured) return { ...base, state: "idle", status: "Runs at night", detail: `${idle} · “Run now” needs a GitHub token`, actions: [] };
  if (FAILED.includes(last?.conclusion)) return { ...base, state: "failed", status: `Failed ${ago(last.updatedAt)}`, detail: "The runner on GitHub stopped with an error.", url: last.url, actions: [["refresh", "Retry now", path, body, true]] };
  return { ...base, state: "idle", status: `Idle${last ? ` · last run ${ago(last.updatedAt)}` : ""}`, detail: idle, actions: [["play", "Run now", path, body]] };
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
  const idle = pending ? `${plural(pending, "photo")} waiting for a preview` : `${plural(p.shareThumbs?.files || 0, "file")} in your shares`;
  return runnerRow(p, { id: "thumbs", icon: "images", name: "Thumbnails" }, { kind: "share-previews", path: "/api/admin/share-index/previews/run", progress, idle });
}

function videos(p) {
  const { indexed = 0, failed = 0, runs = [] } = p.videoPreviews || {};
  const run = runs[0];
  const row = runnerRow(p, { id: "videos", icon: "video", name: "Video previews" }, {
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

const PHASES = { walk: "Reading folders", warm: "Warming thumbnails" };
function index(p) {
  const base = { id: "index", icon: "list", name: "Share index" };
  const shares = p.shareIndex?.shares || [];
  const at = (x) => ({ ...base, id: `index-${x.slug}`, of: x.label || x.slug });
  const running = shares.filter((x) => x.active).map((x) => ({ ...at(x), state: "running", status: `Running · started ${ago(x.active.startedAt)}`, detail: PHASES[x.active.phase] || "", actions: [] }));
  const failed = shares.filter((x) => !x.active && x.last?.status === "failed").map((x) => ({ ...at(x), state: "failed", status: `Failed ${ago(x.last.finishedAt)}`, detail: x.last.error || "It stopped without a reason.", log: "share-index", actions: [["refresh", "Retry now", "/api/admin/share-index/run", { slug: x.slug }, true]] }));
  if (running.length || failed.length) return [...failed, ...running];
  const last = Math.max(0, ...shares.map((x) => x.indexedAt || 0));
  const files = shares.reduce((t, x) => t + (x.files || 0), 0);
  return [{ ...base, state: "idle", status: last ? `Idle · last run ${ago(last)}` : "Idle", detail: `${plural(files, "file")} in ${plural(shares.length, "gallery").replace("gallerys", "galleries")}`, actions: shares.length ? [["refresh", "Check Drive", "/api/admin/share-index/check-changes", {}]] : [] }];
}

const IMAGES = "/admin/images"; // v2 page: a new job is planned there, because it can replace originals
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

export const jobRows = (p) => (p ? [thumbs(p), videos(p), ...index(p), archive(p)] : []);
export const failedJobs = (p) => jobRows(p).filter((x) => x.state === "failed");
export const jobName = (x) => (x.of ? `${x.name}: ${x.of}` : x.name);
export const isBusy = (rows) => rows.some((x) => ["running", "queued"].includes(x.state));

// Several of these answers are a success that did nothing, with the reason next to it.
export function outcome(d = {}) {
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

export function pretty(detail) {
  try {
    return JSON.stringify(JSON.parse(detail), null, 2);
  } catch {
    return detail; // plain text
  }
}
