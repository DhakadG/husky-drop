// Mail when a background job fails or stops coming, and once more when it is
// well again. Looked at twice a day from the cron, not from GitHub Actions: a
// watcher there would sleep together with what it watches. What is open is in
// KV and shows on the System page.

import { appLog } from "./applog.js";
import { driveDisconnected } from "./drive.js";
import { loadState } from "./library-index.js";
import { ALERTS_KEY, gh, WORKFLOWS } from "./pipelines.js";
import { loadJobs } from "./share-index.js";
import { notifyEmail, sendNotify } from "./store.js";
import { escapeHtml, shareState } from "./util.js";

const HOUR = 3600_000;
const LATE = 50 * HOUR; // two nights: GitHub starts schedules hours late, and at times skips one
const READ_LATE = 74 * HOUR; // a large library is read in more than one night
const NIGHTLY = new Set(["share-previews", "video-previews", "video-dates"]);
const NAMES = { drive: "Google Drive", "share-previews": "Thumbnails", "video-previews": "Video previews", "video-dates": "Video dates", "image-archive": "Image archive", "google-photos": "To Google Photos", "write-dates": "Writing dates", github: "The runners on GitHub", backup: "The daily backup", storage: "Cloudflare storage (R2)", library: "The nightly read of the library", "album-lists": "Album lists" };
const FAILED = ["failure", "timed_out", "startup_failure"];

const WHY = {
  failed: "The last run stopped with an error.",
  late: "It has not finished a run for days.",
  off: "GitHub has switched it off.",
  gone: "Google no longer accepts the sign-in. Nothing can be sent, opened or backed up.",
  down: "The bucket does not answer. Thumbnails, the library and the backup stand still. Look at R2 and at billing in the Cloudflare dashboard.",
  unread: "GitHub does not answer. The token may have expired.",
};

// A fact is { id, last: { ok, at }, goodAt, late, off, gone, down, muted }. What could not be read is not in the list.
function trouble({ last, goodAt = 0, late, off, gone, down }, since, now) {
  if (down) return "down";
  if (gone) return "gone";
  if (off) return "off";
  if (last && !last.ok && last.at > since) return "failed"; // older ones were there before anybody watched
  if (late && now - Math.max(goodAt, since) > late) return "late";
  return "";
}

// `blind`: GitHub answered nothing at all. One time is the network, two times in a row is a fault.
function withGithub(facts, blind) {
  if (blind === null) return facts;
  return blind === 1 ? facts : [...facts, { id: "github", blind }];
}

// State: { since, blind, open: { id: { why, at, mailed } }, well: [ids to mail as well again] }
export function judge(facts, blind, was, now) {
  const since = was?.since || now;
  const dark = blind === null ? null : blind ? (was?.blind || 0) + 1 : 0;
  const open = { ...was?.open };
  const well = new Set(was?.well);
  for (const fact of withGithub(facts, dark)) {
    const why = fact.id === "github" ? (fact.blind ? "unread" : "") : trouble(fact, since, now);
    const had = open[fact.id];
    if (why && !fact.muted) {
      open[fact.id] = { why, at: had?.at || now, mailed: !!had?.mailed };
      // It fell over again before anybody heard that it was well: nothing new to say.
      if (well.delete(fact.id)) open[fact.id].mailed = true;
    } else if (had) {
      delete open[fact.id];
      if (had.mailed && !fact.muted) well.add(fact.id);
    }
  }
  return { since, blind: dark || 0, open, well: [...well], checkedAt: now };
}

// ---- What the jobs left behind ----

async function workflowFact(env, { id, path, state }) {
  const kind = WORKFLOWS[String(path || "").split("/").pop()];
  if (!kind) return null;
  const answer = await gh(env, `workflows/${id}/runs?status=completed&per_page=20`);
  if (!answer) return null;
  const at = (run) => Date.parse(run.updated_at) || 0;
  const good = answer.workflow_runs.find((run) => run.conclusion === "success");
  const ended = answer.workflow_runs.find((run) => run.conclusion === "success" || FAILED.includes(run.conclusion)); // one that was cancelled says nothing
  return { id: kind, muted: state === "disabled_manually", off: state === "disabled_inactivity", last: ended && { ok: ended === good, at: at(ended) }, goodAt: good && at(good), late: NIGHTLY.has(kind) && LATE };
}

async function githubFacts(env) {
  if (!env.GITHUB_TOKEN) return { facts: [], blind: null };
  const list = (await gh(env, "workflows?per_page=100"))?.workflows;
  if (!list) return { facts: [], blind: true };
  return { facts: (await Promise.all(list.map((workflow) => workflowFact(env, workflow)))).filter(Boolean), blind: false };
}

async function ownFacts(env, now) {
  const facts = [];
  const stuck = (job) => now - (job.createdAt || now) > 24 * HOUR;
  const ended = (await loadJobs(env)).filter((job) => job.status !== "running" || stuck(job));
  const newest = new Map(ended.reverse().map((job) => [job.slug, job])); // the list has the newest first, and the last one set stays
  const bad = [...newest.values()].filter((job) => ["failed", "running"].includes(job.status));
  const shares = await Promise.all(bad.map((job) => env.KV.get(`share:${job.slug}`, "json")));
  const open = bad.filter((_, i) => shares[i] && shareState(shares[i]) === "active").map((job) => job.finishedAt || now); // nobody waits for the list of a closed album
  facts.push({ id: "album-lists", last: { ok: !open.length, at: Math.max(0, ...open) } });
  if (!env.MEDIA_BUCKET || !env.GOOGLE_CLIENT_ID) return facts;
  // Without its bucket the watcher must still be able to say so. Asked twice, because one miss is the network.
  const read = await loadState(env).catch(() => loadState(env)).catch(() => null);
  facts.push({ id: "storage", down: !read });
  const state = read?.state || {};
  if (state.live) facts.push({ id: "library", goodAt: state.live.at, late: READ_LATE });
  return [...facts, { id: "drive", gone: await driveDisconnected(env) }, { id: "backup", goodAt: Number(await env.KV.get("alerts:backup")) || 0, late: LATE }];
}

// ---- The mail ----

function mailOf(env, { fresh, well }) {
  const names = [...fresh.map(([id]) => id), ...well].map((id) => NAMES[id] || id);
  const subject = `${fresh.length ? "Needs a look" : "Works again"}: ${names.length > 2 ? `${names.length} background jobs` : names.join(" and ")}`;
  const facts = [...fresh.map(([id, { why }]) => [NAMES[id] || id, WHY[why]]), ...well.map((id) => [NAMES[id] || id, "Works again."])];
  return { ...notifyEmail({ subject, headline: escapeHtml(fresh.length ? "A background job needs a look." : "All is well again."), facts, cta: { href: `${env.SELF_ORIGIN}/admin/pipelines`, label: "Open System" } }), category: "job-alert", because: "a background job changed its state" };
}

// The new state after the mail: only what was sent counts as told, so a refused one goes out the next time.
async function tell(env, state) {
  const fresh = Object.entries(state.open).filter(([, x]) => !x.mailed);
  if (!fresh.length && !state.well.length) return state;
  if (!(await sendNotify(env, mailOf(env, { fresh, well: state.well })))) return state;
  return { ...state, well: [], open: Object.fromEntries(Object.entries(state.open).map(([id, x]) => [id, { ...x, mailed: true }])) };
}

export async function watchJobs(env, ctx, now = Date.now()) {
  try {
    const [was, github, own] = await Promise.all([env.KV.get(ALERTS_KEY, "json"), githubFacts(env), ownFacts(env, now)]);
    await env.KV.put(ALERTS_KEY, JSON.stringify(await tell(env, judge([...github.facts, ...own], github.blind, was, now))));
  } catch (error) {
    appLog(env, ctx, { level: "error", area: "admin", message: `looking at the background jobs failed: ${error.message}` });
  }
}

// What the System page shows.
export const publicAlerts = (state) => state && { checkedAt: state.checkedAt, open: Object.entries(state.open).map(([id, { why, at }]) => ({ id, name: NAMES[id] || id, text: WHY[why], at })) };
