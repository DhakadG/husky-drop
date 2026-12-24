// Copies of a shared shoot in the owner's Drive: made once, with the original's date, and with the reason when not.
import assert from "node:assert/strict";
import { addItems, batches, newFolder } from "../public/library-get-data-v3.js";
import { copyFiles, copyFolder } from "../src/library-copy.js";

const drive = []; // { id, name, parents, appProperties, mimeType }
const refuse = {}; // id of the original to Google's answer
let keys = [];
let ignoresDates = false;
const matches = (q, f) => f.parents[0] === /^'([^']+)' in parents/.exec(q)[1] && (!q.includes("mimeType=") || f.mimeType?.endsWith("folder")) && [...q.matchAll(/value='([^']+)'/g)].some(([, id]) => id === f.appProperties.src);
globalThis.fetch = async (url, init = {}) => {
  const { pathname, hostname, searchParams } = new URL(url);
  if (hostname === "oauth2.googleapis.com") return Response.json({ access_token: "t", expires_in: 3600 });
  if (init.method === "PATCH") {
    const f = drive.find((one) => pathname.endsWith(one.id));
    return Response.json(Object.assign(f, JSON.parse(init.body)));
  }
  if (init.method !== "POST") return Response.json({ files: drive.filter((f) => matches(searchParams.get("q"), f)) });
  const [, from] = /files\/([^/]+)\/copy$/.exec(pathname) || [];
  if (from) keys.push(init.headers["x-goog-drive-resource-keys"]);
  if (refuse[from]) return Response.json({ error: { errors: [{ reason: refuse[from][1] }] } }, { status: refuse[from][0] });
  const made = { id: `new${drive.length}`, ...JSON.parse(init.body) };
  if (ignoresDates) made.modifiedTime = "2026-12-24T00:00:00.000Z";
  drive.push(made);
  return Response.json(made);
};
const env = { GOOGLE_CLIENT_ID: "copy-test", KV: { get: async () => null, put: async () => {} } };
const post = async (run, body) => {
  const r = await run(new Request("https://x.test/", { method: "POST", body: JSON.stringify(body) }), env);
  return { status: r.status, ...(await r.json()) };
};

const { id: top } = await post(copyFolder, { in: "mine", name: "Shoot", src: "theirs" });
assert.equal((await post(copyFolder, { in: "mine", name: "Shoot", src: "theirs" })).id, top, "asked twice, made once");
assert.equal((await post(copyFolder, { in: "mine' or '1'='1", name: "x", src: "a" })).status, 400);

const clip = (id, more) => ({ id, name: `${id}.MP4`, at: Date.UTC(2026, 10, 14, 9), rev: "r1", ...more });
Object.assign(refuse, { shut: [403, "cannotCopyFile"], busy: [403, "userRateLimitExceeded"], big: [403, "storageQuotaExceeded"], lost: [404, "notFound"] });
const first = await post(copyFiles, { in: top, files: [clip("a", { key: "0-k" }), clip("b"), clip("shut"), clip("busy"), clip("big"), clip("lost")] });
assert.deepEqual([first.done, first.there], [["a", "b"], []]);
assert.deepEqual(first.failed.map((f) => [f.id, f.why]), [["shut", "owner"], ["busy", "slow"], ["big", "full"], ["lost", "access"]]);
assert.equal(keys[0], "a/0-k");
const copy = drive.find((f) => f.appProperties.src === "a");
assert.deepEqual([copy.parents, copy.modifiedTime], [[top], "2026-11-14T09:00:00.000Z"]);

ignoresDates = true;
await post(copyFiles, { in: top, files: [clip("late")] });
assert.equal(drive.find((f) => f.appProperties.src === "late").modifiedTime, "2026-11-14T09:00:00.000Z", "the date is set again when Google did not take it");
ignoresDates = false;

keys = [];
const second = await post(copyFiles, { in: top, files: [clip("a"), clip("b", { rev: "r2" })] });
assert.deepEqual([second.there, second.done, keys.length], [["a"], ["b"], 1], "only what is new or changed, and the older copy stays");
assert.equal(drive.filter((f) => f.appProperties.src === "b").length, 2);
assert.equal((await post(copyFiles, { in: top, files: Array.from({ length: 11 }, (_, i) => clip(`f${i}`)) })).status, 400);
assert.equal((await post(copyFiles, { in: top, files: [clip("a/../b")] })).status, 400);

// The order of the page: parents before children, ten at a time, nothing for folders without a chosen file.
const root = newFolder({ id: "root", name: "Shoot" });
addItems(root, [{ id: "A", name: "A", folder: true }, { id: "E", name: "Empty", folder: true }], new Set());
addItems(root.folders[0], [{ id: "B", name: "B", folder: true }], new Set());
const many = Array.from({ length: 12 }, (_, i) => ({ id: `c${i}`, name: `C${i}.MP4`, size: 1, md5: `m${i}` }));
addItems(root.folders[0].folders[0], many, new Set());
const steps = batches(root, many);
assert.deepEqual(steps.map((s) => [s.folder.id, s.parent?.id, s.batch.length]), [["root", undefined, 0], ["A", "root", 0], ["B", "A", 10], ["B", "A", 2]]);
assert.equal(steps[2].batch[0].rev, "m0");
console.log("library-copy-test: ok");
