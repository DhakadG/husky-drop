// One mail when a background job fails or stops coming, one when it is well again, and none on a guess.
import assert from "node:assert/strict";
import { judge, publicAlerts, watchJobs } from "../src/job-alerts.js";

const HOUR = 3600_000;
const T = Date.UTC(2026, 11, 24, 8, 10);
const start = { since: T - 1000 * HOUR, blind: 0, open: {}, well: [] };
const run = (ok, at, more) => ({ id: "write-dates", last: { ok, at }, ...more });
const open = (state) => Object.keys(state.open);

const down = judge([run(false, T - HOUR)], false, start, T);
assert.deepEqual([open(down), down.open["write-dates"]], [["write-dates"], { why: "failed", at: T, mailed: false }]);
const told = { ...down, open: { "write-dates": { ...down.open["write-dates"], mailed: true } } };
assert.deepEqual(judge([run(false, T)], false, told, T + HOUR).open, told.open, "the same trouble is one incident");
assert.deepEqual(judge([], false, told, T + HOUR).open, told.open, "what could not be read changes nothing");
const well = judge([run(true, T)], false, told, T + HOUR);
assert.deepEqual([open(well), well.well], [[], ["write-dates"]]);
assert.deepEqual(judge([run(true, T)], false, down, T).well, [], "nobody heard of it, so nobody hears that it is over");
assert.deepEqual(open(judge([run(false, T - HOUR)], false, null, T)), [], "older than the watcher itself");
assert.deepEqual(open(judge([{ id: "write-dates", last: undefined }], false, start, T)), [], "a job that runs when asked is never late");
const night = (goodAt, more) => judge([{ id: "backup", goodAt, late: 50 * HOUR, ...more }], false, start, T);
assert.deepEqual([open(night(T - 49 * HOUR)), open(night(T - 51 * HOUR)), open(night(0)), open(night(0, { muted: true }))], [[], ["backup"], ["backup"], []]);
assert.deepEqual(judge([run(false, T, { muted: true })], false, told, T).well, [], "switched off by the owner is not well again");

// GitHub that does not answer: twice in a row counts.
const once = judge([], true, start, T);
const twice = judge([], true, once, T);
assert.deepEqual([open(once), open(twice), open(judge([], false, twice, T)), open(judge([], null, start, T))], [[], ["github"], [], []]);

// The whole way, with GitHub, Resend and KV in between.
const kv = new Map([["alerts:jobs", JSON.stringify(start)]]);
let conclusion = "failure";
let mailWorks = false;
const mails = [];
globalThis.fetch = async (url, init) => {
  const u = String(url);
  if (u.includes("resend")) {
    if (mailWorks) mails.push(JSON.parse(init.body));
    return mailWorks ? Response.json({ id: "m" }) : new Response("no", { status: 500 });
  }
  if (u.includes("workflows?")) return Response.json({ workflows: [{ id: 1, path: ".github/workflows/send-photos.yml", state: "active" }, { id: 2, path: ".github/workflows/ci.yml", state: "active" }] });
  return Response.json({ workflow_runs: [{ conclusion: "cancelled", updated_at: new Date(T).toISOString() }, { conclusion, updated_at: new Date(T).toISOString() }] });
};
const env = { GITHUB_TOKEN: "test", RESEND_API_KEY: "test", NOTIFY_TO: "o@example.com", NOTIFY_FROM: "a@example.com", KV: { get: async (key, type) => (type === "json" ? JSON.parse(kv.get(key) || "null") : kv.get(key) ?? null), put: async (key, value) => void kv.set(key, value) } };
await watchJobs(env, null, T);
assert.equal(mails.length, 0);
assert.deepEqual(publicAlerts(JSON.parse(kv.get("alerts:jobs"))).open.map((x) => x.name), ["To Google Photos"], "on the page though the mail was refused");
mailWorks = true;
await watchJobs(env, null, T + HOUR);
await watchJobs(env, null, T + 2 * HOUR);
conclusion = "success";
await watchJobs(env, null, T + 3 * HOUR);
await watchJobs(env, null, T + 4 * HOUR);
assert.deepEqual(mails.map((m) => m.subject), ["Needs a look: To Google Photos", "Works again: To Google Photos"]);
// An album that is closed or gone has no list to wait for.
const lists = (...slugs) => kv.set("share-index:jobs", JSON.stringify({ jobs: slugs.map((slug) => ({ slug, status: "failed", createdAt: T, finishedAt: T })) }));
kv.set("share:closed", JSON.stringify({ slug: "closed", expiresAt: 1 }));
kv.set("share:open", JSON.stringify({ slug: "open", expiresAt: null }));
lists("closed", "gone");
await watchJobs(env, null, T + 5 * HOUR);
assert.deepEqual(open(JSON.parse(kv.get("alerts:jobs"))), []);
lists("closed", "open");
await watchJobs(env, null, T + 6 * HOUR);
assert.deepEqual(open(JSON.parse(kv.get("alerts:jobs"))), ["album-lists"]);
assert.match(mails[0].html, /because a background job changed its state/);

// Google took the sign-in away: said at once, and again when it is back.
const drive = (gone, was) => judge([{ id: "drive", gone }], null, was, T);
assert.equal(publicAlerts(drive(true, start)).open[0].name, "Google Drive");
assert.deepEqual([open(drive(false, start)), open(drive(false, drive(true, start)))], [[], []]);

// R2 switched off: the watcher used to fall over with it and sent nothing.
let r2On = false;
const stored = { ...env, GOOGLE_CLIENT_ID: "test", MEDIA_BUCKET: { get: async () => { if (!r2On) throw new Error("Please enable R2 (10042)"); return null; } } };
kv.set("alerts:jobs", JSON.stringify(start));
kv.set("alerts:backup", String(T));
await watchJobs(stored, null, T);
assert.ok(open(JSON.parse(kv.get("alerts:jobs"))).includes("storage"));
assert.match(mails.at(-1).subject, /^Needs a look/);
r2On = true;
await watchJobs(stored, null, T + HOUR);
assert.ok(!open(JSON.parse(kv.get("alerts:jobs"))).includes("storage"));
assert.match(mails.at(-1).subject, /^Works again/);
console.log("job-alerts-test: ok");
