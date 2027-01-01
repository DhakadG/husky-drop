// Share-index chunks of different shares run in parallel and each wrote back
// the whole job list it read at its start, so one job's "done" was
// overwritten with "running" and it stayed running for days (blocking the
// orphan sweep). Job changes are now ops applied to a fresh read, serialized
// by the Durable Object; checked with a KV whose calls take time.
import assert from "node:assert/strict";
import { serialBatches } from "../src/previews.js";
import { maybeCheckChanges } from "../src/share-changes.js";
import { applyJobOps, loadJobs, planShareIndex, runShareIndexChunk } from "../src/share-index.js";

const kv = new Map();
const tick = () => new Promise((r) => setTimeout(r, 5));
const env = {
  KV: {
    get: async (k, t) => (await tick(), kv.has(k) ? (t === "json" ? JSON.parse(kv.get(k)) : kv.get(k)) : null),
    put: async (k, v) => { await tick(); kv.set(k, String(v)); },
  },
};
const queue = serialBatches((ops) => applyJobOps(env, ops));
await queue({ add: { id: "a", slug: "alpha", status: "running" } });
await queue({ add: { id: "b", slug: "beta", status: "running" } });
await Promise.all([
  queue({ patch: { id: "a", status: "done", finishedAt: 1 } }),
  queue({ add: { id: "c", slug: "gamma", status: "running" } }),
  queue({ patch: { id: "b", status: "failed", error: "boom" } }),
]);
const jobs = await loadJobs(env);
const by = Object.fromEntries(jobs.map((j) => [j.id, j.status]));
assert.deepEqual(by, { a: "done", b: "failed", c: "running" }, "no finish is lost to a parallel add");

// A read of the job list may be a minute old and miss the job that was just
// added. The chunk then quit without a word and the share stayed "running"
// until the next night. The starter hands the job over, so it runs anyway.
const late = { id: "d", slug: "delta", status: "running" };
assert.equal(await runShareIndexChunk(env, null, "d", null), null, "an unknown job does nothing");
assert.equal((await runShareIndexChunk(env, null, "d", null, late)).status, "failed", "a job the list does not show yet is worked on (here its share is gone)");

// A job that runs out of steps with folders still to read has failed. It was
// marked done, and the owner saw a finished index with files missing.
const r2 = new Map();
const capped = { ...env, MEDIA_BUCKET: { get: async (k) => (r2.has(k) ? { json: async () => JSON.parse(r2.get(k)), text: async () => r2.get(k) } : null), put: async (k, v) => { r2.set(k, String(v)); } } };
kv.set("share:big", JSON.stringify({ slug: "big", folderIds: ["f1"], folderNames: ["One"] }));
const big = (await planShareIndex(capped, null, { slug: "big", folderIds: ["f1"], folderNames: ["One"] })).job;
const [cursorKey, cursor] = [...r2].find(([, v]) => JSON.parse(v).id === big.id);
const budgetGone = { ...JSON.parse(cursor), chunks: 4999, phase: "done", changed: [], queue: [{ id: "f1", path: "One", parent: "", root: true }] };
r2.set(cursorKey, JSON.stringify(budgetGone));
const realFetch = globalThis.fetch;
globalThis.fetch = async (url) => Response.json(String(url).includes("token") ? { access_token: "x", expires_in: 3600 } : { files: [{ id: "p1", name: "a.jpg", mimeType: "image/jpeg", size: "1" }], nextPageToken: "more" });
const stopped = await runShareIndexChunk(capped, null, big.id, null, big);

// Drive that does not answer (429, 5xx) for a changed file: the job fails and
// is tried again. The file was taken for deleted and left the album's index.
const files = [...r2].find(([k, v]) => JSON.parse(v).files?.some?.((f) => f.id === "p1"));
assert.ok(files, "the walk above kept the photo");
kv.set("share:big", JSON.stringify({ slug: "big", folderIds: ["f1"], folderNames: ["One"] }));
const small = (await planShareIndex(capped, null, { slug: "big", folderIds: ["f1"] }, { full: false, changed: ["p1"] })).job;
globalThis.fetch = async (url) => (String(url).includes("token") ? Response.json({ access_token: "x", expires_in: 3600 }) : new Response("", { status: 503 }));
const hiccup = await runShareIndexChunk(capped, null, small.id, null, small);
assert.equal(hiccup.status, "failed", "the job says so");
assert.ok(JSON.parse(r2.get(files[0])).files.some((f) => f.id === "p1"), "and the photo stays in the index");
globalThis.fetch = realFetch;
assert.equal(stopped.status, "failed", "a job that ran out of steps is not done");
assert.match(stopped.error, /before the whole album was read/);

// The next change must not wipe what a failed job left to do.
const pointerKey = [...kv.keys()].find((k) => k.includes("big") && JSON.parse(kv.get(k)).r2Key);
assert.ok(pointerKey, "the album has an index");
kv.set(pointerKey, JSON.stringify({ ...JSON.parse(kv.get(pointerKey)), needsReindex: true, changed: ["left"] }));
kv.set("shares:index", JSON.stringify(["big"]));
capped.GOOGLE_CLIENT_ID = "x";
kv.set("changes:cursor", JSON.stringify({ pageToken: "t" }));
globalThis.fetch = async (url) => Response.json(String(url).includes("/changes") ? { changes: [{ fileId: "p1", file: { parents: ["f1"] } }], newStartPageToken: "u" } : { access_token: "x", expires_in: 3600 });
// A bucket that refuses (R2 switched off): the changes stay unread for later.
const refused = { ...capped, MEDIA_BUCKET: { ...capped.MEDIA_BUCKET, get: async () => { throw new Error("Please enable R2 (10042)"); } } };
assert.ok((await maybeCheckChanges(refused, null, null, { force: true })).skipped);
assert.equal(JSON.parse(kv.get("changes:cursor")).pageToken, "t", "the cursor waits for the bucket");
await maybeCheckChanges(capped, null, null, { force: true });
globalThis.fetch = realFetch;
assert.deepEqual(JSON.parse(kv.get(pointerKey)).changed, ["left", "p1"], "old and new changes are both due");
console.log("share-index-jobs-test: ok");
