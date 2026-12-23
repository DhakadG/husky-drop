// Writing a date into photos in Drive: only the owner's files, the old version kept first, copies
// stay copies, and nothing goes to Google Photos twice. The bytes are changed by a stand-in here;
// scripts/photo-date-proof.mjs proves the real one.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { photoDates } from "../src/photos-dates.js";
import { nextPhotos, onTheWay, photoJobs } from "../src/photos-jobs.js";
import { dater } from "./lib/date-run.mjs";
import { sender } from "./lib/photos-send.mjs";

const md5 = (bytes) => createHash("md5").update(bytes).digest("hex");
const answer = (data, status = 200) => new Response(JSON.stringify(data), { status });
const shelf = new Map();
let version = 0;
const env = {
  GITHUB_TOKEN: "test", GOOGLE_CLIENT_ID: "a",
  KV: { get: async (k) => (k === "gtoken" ? { tok: "drive", exp: Date.now() + 9e5 } : null), put: async () => {} },
  MEDIA_BUCKET: {
    get: async (k) => (shelf.has(k) ? { etag: shelf.get(k).etag, json: async () => JSON.parse(shelf.get(k).text) } : null),
    put: async (k, text, { onlyIf } = {}) => {
      const old = shelf.get(k);
      if (onlyIf && (onlyIf.etagMatches ? old?.etag !== onlyIf.etagMatches : old)) return null;
      shelf.set(k, { text, etag: String(++version) });
      return {};
    },
  },
};
const stored = (key) => JSON.parse(shelf.get(key)?.text || "null");

// ---- Drive ----
const drive = new Map();
const log = [];
let trip = "";
const once = (what) => trip === what && !(trip = "");
const photo = (id, text, over = {}) => drive.set(id, { id, bytes: Buffer.from(text), revision: `${id}-1`, mimeType: "image/jpeg", modifiedTime: "2020-01-01T00:00:00.000Z", ownedByMe: true, capabilities: { canEdit: true }, ...over });
const meta = ({ bytes, revision, ...f }) => ({ ...f, size: String(bytes.length), md5Checksum: md5(bytes), headRevisionId: revision });
async function patch(url, init) {
  const [, id, , revision] = url.pathname.match(/files\/([^/]+)(\/revisions\/(.+))?$/);
  const f = drive.get(id);
  if (revision) {
    assert.deepEqual([revision, JSON.parse(init.body)], [f.revision, { keepForever: true }]);
    if (once("no version") || trip === "never a version") return answer({}, 403);
    log.push(`keep ${id}`);
    return answer({});
  }
  assert.equal(log.at(-1), `keep ${id}`, "the version before is kept first");
  const [, head, , ...rest] = (await init.body.text()).split("\r\n\r\n").flatMap((part) => part.split(/\r\n--hd-/));
  const said = JSON.parse(head);
  assert.deepEqual(said, { modifiedTime: f.modifiedTime, mimeType: f.mimeType }, "nothing else of the file changes");
  f.bytes = Buffer.from(rest[0]);
  f.revision = `${id}-2`;
  log.push(`write ${id}`);
  if (once("answer lost")) return answer({}, 500);
  return answer({ id, md5Checksum: once("other bytes") ? md5("x") : md5(f.bytes) });
}
let dispatched = 0;
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (url.host === "api.github.com") return (dispatched += 1), new Response(null, { status: 204 });
  if (init.method === "PATCH") return patch(url, init);
  const f = drive.get(url.pathname.split("/").pop());
  return f ? answer(meta(f)) : answer({}, 404);
};

// ---- The runner ----
const api = (path, init = {}) => {
  if (path.includes("/images/source/")) return Promise.resolve(new Response(drive.get(path.split("/").pop()).bytes));
  return photoDates(new Request(`https://x${path}`, init), env, { waitUntil() {} }, new URL(`https://x${path}`).pathname.split("/").slice(5));
};
const stamp = async (bytes, set, mime) => {
  if (mime !== "image/jpeg") throw Object.assign(new Error("type"), { code: "type" });
  return Buffer.concat([bytes, Buffer.from(` ${JSON.stringify(set)}`)]);
};
const said = [];
const run = dater({ api, stamp, wait: async () => {}, say: (text) => said.push(text) });
const start = (edits) => api("/api/admin/photos/dates", { method: "POST", body: JSON.stringify({ edits }) });
const jobs = async () => (await photoJobs(new Request("https://x/"), env, {}, [])).json();
const last = async () => (await jobs()).dates[0];
async function done(edits) {
  assert.equal((await start(edits)).status, 200);
  await run((await last()).id);
  return last();
}
const taken = "2026-09-14T18:20:11";
const clock = Date.UTC(2026, 8, 14, 18, 20, 11);
const keyOf = (bytes) => `${md5(bytes)}-${bytes.length}`;
const revOf = (bytes) => `${md5(bytes).slice(0, 16)}-${bytes.length}`;

const wrongs = [[], [{ ids: ["a"] }], [{ ids: ["a"], taken: "2026-02-31T10:00:00" }], [{ ids: ["a"], taken: "2999-01-01T00:00:00" }], [{ ids: ["a"], taken: "yesterday" }], [{ ids: ["../x"], taken }], [null]];
assert.ok((await Promise.all(wrongs.map(start))).every((r) => r.status === 400));

// ---- A photo and its exact copy, one of them sent already ----
photo("a", "same");
photo("copy", "same");
photo("theirs", "same", { ownedByMe: false });
const old = Buffer.from("same");
shelf.set(`library/photos/sent/${keyOf(old)}`, { text: JSON.stringify({ state: "made", item: "item1", name: "a.jpg", albums: [] }), etag: "s" });
shelf.set("library/apart.json", { text: JSON.stringify({ keys: [revOf(old)] }), etag: "k" });
let job = await done([{ ids: ["theirs", "a", "copy"], taken, make: "Husky\u0000 Labs" }]);
assert.deepEqual([job.status, job.done, job.kept, job.failed], ["done", 1, 0, {}]);
const now = drive.get("a").bytes;
assert.match(now.toString(), /^same .*"taken":"2026-09-14T18:20:11"/);
assert.ok(now.equals(drive.get("copy").bytes), "copies stay copies");
assert.equal(drive.get("theirs").bytes.toString(), "same", "somebody else's file is not touched");
assert.deepEqual(log, ["keep a", "write a", "keep copy", "write copy"]);
assert.deepEqual(stored(`library/photos/written/${job.id}.json`).rows, [["a", "a-1", md5(old), md5(now)], ["copy", "copy-1", md5(old), md5(now)]]);
assert.equal(stored(`library/photos/sent/${keyOf(now)}`).item, "item1", "it does not go to Google Photos again");
assert.deepEqual(stored("library/apart.json").keys, [revOf(old), revOf(now)]);
assert.deepEqual(stored("library/video-dates.json").local, { [revOf(old)]: clock, [revOf(now)]: clock }, "the library knows the date at once");
assert.equal(stored("library/photos/set.json")[keyOf(old)].taken, taken, "and the copy of somebody else gets it when it is sent");

// ---- Lost answers and refusals ----
photo("lost", "lost");
trip = "answer lost";
job = await done([{ ids: ["lost"], taken }]);
assert.deepEqual([job.status, job.done, drive.get("lost").bytes.toString().match(/taken/g).length], ["done", 1, 1], "written once");
photo("pinned", "pinned");
trip = "no version";
log.length = 0;
job = await done([{ ids: ["pinned"], taken }]);
assert.deepEqual([job.done, log], [1, ["keep pinned", "write pinned"]], "without a kept version nothing is written");
photo("bare", "bare");
trip = "never a version";
job = await done([{ ids: ["bare"], taken }, { ids: ["lost"], model: "X2" }]);
trip = "";
assert.deepEqual([job.status, job.failed.version, job.fails[0], drive.get("bare").bytes.toString()], ["done", 2, ["bare", "version"], "bare"], "one that cannot be kept does not stop the others");
assert.equal(revOf(Buffer.from("bare")) in stored("library/video-dates.json").local, false, "after a failed write the library does not claim a date");
photo("png", "png", { mimeType: "image/webp" });
photo("only", "only", { capabilities: { canEdit: false } });
photo("bin", "bin", { trashed: true });
job = await done([{ ids: ["png"], taken }, { ids: ["bin"], taken }, { ids: ["nobody"], taken }, { ids: ["only"], model: "X1" }]);
assert.deepEqual([job.status, job.done, job.kept, job.failed], ["done", 0, 1, { type: 1, gone: 2 }]);
assert.deepEqual([drive.get("png").bytes.toString(), drive.get("only").bytes.toString()], ["png", "only"]);
assert.ok(said.every((text) => /^\d+ photos done$|^stopped: [a-z]+$/.test(text)), "the public log has no names");

// The photo changed between reading and writing.
photo("moving", "one");
await start([{ ids: ["moving"], taken }]);
const { id } = await last();
const next = await (await api(`/api/admin/photos/dates/${id}/next`)).json();
drive.get("moving").bytes = Buffer.from("two");
const put = (from) => api(`/api/admin/photos/dates/${id}/file?place=${next.place}&from=${from}&to=${md5("new")}`, { method: "PUT", body: "new" });
assert.equal((await put("nonsense")).status, 400);

// ---- Never while something is sent, and the other way round ----
const send = () => photoJobs(new Request("https://x/", { method: "POST", body: JSON.stringify({ folder: "f", name: "F", albums: [{ key: "", name: "F", files: ["only"] }] }) }), env, { waitUntil() {} }, []);
assert.equal((await send()).status, 409, "dates are being written");
assert.equal(await onTheWay(env, ["anything"]), true);
assert.equal((await start([{ ids: ["a"], model: "Y" }])).status, 409);
const all = stored("library/photos/jobs.json");
shelf.set("library/photos/jobs.json", { text: JSON.stringify({ ...all, dates: all.dates.map((j) => ({ ...j, movedAt: j.movedAt - 3600_000 })) }), etag: "old" });
assert.equal((await last()).status, "stopped", "a runner that never came does not lock the page");
assert.equal((await api(`/api/admin/photos/dates/${id}/next`)).status, 409, "and one that comes too late writes nothing");
shelf.set("library/photos/jobs.json", { text: JSON.stringify(all), etag: "new" });
await put(next.file.md5);
assert.deepEqual([(await last()).failed, drive.get("moving").bytes.toString()], [{ changed: 1 }, "two"]);
assert.equal((await send()).status, 200);
assert.equal((await start([{ ids: ["a"], model: "Y" }])).status, 409, "a folder is being sent");

// ---- What Arukura may not change gets the date in the copy that is sent ----
const [row] = (await (await nextPhotos(env, (await jobs()).jobs[0].id)).json()).files;
assert.equal(row.set.model, "X1");
let sent = "";
globalThis.fetch = async (_url, { headers, body }) => ((sent = Buffer.from(body).toString()), new Response("token", { headers: { "x-goog-upload-status": headers["x-goog-upload-command"] ? "final" : "" } }));
const sending = (how) => sender({ api: async (path, init) => (path.includes("source") ? new Response(drive.get("only").bytes.subarray(0, Number(init.headers.range.split("-")[1]) + 1), { status: 206 }) : answer({ url: "https://up.example/", step: 16 })), stamp: how, wait: async () => {}, say() {} }).send("gp", row);
assert.equal((await sending(stamp)).token, "token");
assert.match(sent, /^only .*"model":"X1"/);
assert.equal((await sending(async () => { throw Object.assign(new Error("x"), { code: "picture" }); })).fail, "date", "it does not go with a wrong date");
assert.ok(dispatched > 0);
console.log("photos-dates-test: ok");
