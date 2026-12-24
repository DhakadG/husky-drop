// What is checked before a byte leaves the browser, and what the server asks Drive for.
import assert from "node:assert/strict";
import { mimeFor, sift } from "../public/drop-kinds.js";
import { startUpload } from "../src/library-upload.js";

const file = (name, size = 10, type = "") => ({ name, size, type });
assert.equal(mimeFor("IMG_1.HEIC"), "image/heic", "Windows names no type for HEIC");
assert.equal(mimeFor("DSC_1.ARW"), "image/x-sony-arw");
assert.equal(mimeFor("a.jpg"), "image/jpeg");
assert.equal(mimeFor("C0001.MTS", "model/vnd.mts"), "video/mp2t", "a type that is no photo or video does not hide the file");
assert.equal(mimeFor("a.mov", "video/quicktime"), "video/quicktime");

const twice = file("b.jpg", 5);
const { go, left } = sift([file("IMG_1.HEIC"), file("list.pdf", 10, "application/pdf"), file("nothing.jpg", 0), file("old.jpg", 7), twice, twice, file("long.mov", 100), file("c.dng", 80)], { here: [{ name: "old.jpg", size: 7 }], free: 95 });
assert.deepEqual(go.map((f) => f.name), ["IMG_1.HEIC", "b.jpg", "c.dng"]);
assert.deepEqual(left.map((f) => f.why), ["is no photo or video", "is empty", "is already in this folder", "is already in this folder", "does not fit in Drive"]);
assert.equal(sift([file("long.mov", 1e15)]).go.length, 1, "a Drive without an end");

let asked = [];
let answer = () => new Response("", { headers: { location: "https://www.googleapis.com/upload/x" } });
globalThis.fetch = async (url, init) => {
  if (!String(url).includes("uploadType=resumable")) return Response.json({ access_token: "t", expires_in: 3600 });
  asked.push({ headers: init.headers, file: JSON.parse(init.body) });
  return answer();
};
const env = { GOOGLE_CLIENT_ID: "a", GOOGLE_CLIENT_SECRET: "b", KV: { get: async () => "refresh", put: async () => {} } };
const start = async (body) => {
  const r = await startUpload(new Request("https://drop.test/api/library/upload", { method: "POST", body: JSON.stringify(body) }), env);
  return { status: r.status, ...(await r.json()) };
};
const good = { folder: "day3", name: "IMG_1.HEIC", size: 10, mime: "image/heic", made: Date.UTC(2020, 1, 2), pageOrigin: "https://drop.test" };
assert.deepEqual(await start(good), { status: 200, sessionUri: "https://www.googleapis.com/upload/x" });
assert.deepEqual(asked[0].file, { name: "IMG_1.HEIC", parents: ["day3"], mimeType: "image/heic", modifiedTime: "2020-02-02T00:00:00.000Z" });
assert.equal(asked[0].headers.origin, "https://drop.test");
await start({ ...good, made: Date.now() + 1e9 });
assert.equal(asked[1].file.modifiedTime, undefined, "a clock that runs ahead is not written down");
asked = [];
assert.equal((await start({ ...good, mime: "application/pdf" })).status, 415);
assert.equal((await start({ ...good, folder: "a' or 1" })).status, 400);
assert.equal((await start({ ...good, size: 0 })).status, 400);
assert.equal(asked.length, 0, "Drive is not asked for what is refused");
answer = () => new Response('{"error":{"errors":[{"reason":"storageQuotaExceeded"}]}}', { status: 403 });
assert.deepEqual(await start(good), { status: 507, error: "Google Drive is full", code: "full" });
answer = () => new Response("no", { status: 404 });
assert.equal((await start(good)).code, "access");
console.log("upload-check-test: ok");
