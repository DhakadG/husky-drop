// Our 720p copies in the owner's library: who gets them, what they add, how the owner asks for more.
import assert from "node:assert/strict";
import { copyNote, tileState } from "../public/library-data-v3.js";
import { join } from "../public/library-copies-v3.js";
import { libraryApi } from "../src/library.js";
import { listPendingPreviews } from "../src/previews.js";
import worker from "../src/worker.js";

const kv = new Map([
  ["previews:index", { files: { a: { id: "Copy_a-1", ms: 5000, w: 1280, h: 720 } }, failed: { bad: { tries: 3 }, once: { tries: 1 } }, runs: [] }],
  ["previews:tree_cache2", [{ folderId: "f", videos: [{ id: "a", name: "a.mov", size: 1 }] }]],
]);
const env = { GOOGLE_CLIENT_ID: "x", GOOGLE_CLIENT_SECRET: "x", GOOGLE_REFRESH_TOKEN: "x", ADMIN_TOKEN: "owner", KV: { get: async (k) => structuredClone(kv.get(k)) ?? null, put: async (k, v) => void kv.set(k, JSON.parse(v)) } };
const ranges = [];
globalThis.caches = { default: { match: async () => null, put: async () => {} } };
globalThis.fetch = async (input, init) => {
  const url = new URL(input);
  if (url.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "t", expires_in: 3600 });
  assert.match(url.pathname, /\/files\/Copy_a-1$/, "only the copy is read, never the original");
  const range = new Headers(init.headers).get("range");
  ranges.push(range);
  return new Response("ab", { status: range ? 206 : 200, headers: { "content-type": "video/mp4", "content-length": "2", ...(range && { "content-range": "bytes 4-5/9" }) } });
};
const call = (path, { body, headers } = {}) => {
  const url = new URL(`https://x/api/library/${path}`);
  return libraryApi(new Request(url, { method: body ? "POST" : "GET", headers, body: body && JSON.stringify(body) }), env, {}, url);
};

const closed = await Promise.all(["videos", "video/a/Copya1"].map((path) => worker.fetch(new Request(`https://x/api/library/${path}`), env, {})));
assert.deepEqual(closed.map((r) => r.status), [401, 401], "only the owner");

const known = await (await call("videos")).json();
assert.deepEqual(known, { copies: { a: ["Copy_a-1", 5000, 1280, 720, 1] }, failed: ["bad"], asked: [] }, "1: a copy of the old kind, whatever its size");

const part = await call("video/a/Copya1", { headers: { range: "bytes=4-5" } });
assert.deepEqual([part.status, part.headers.get("content-range"), ranges], [206, "bytes 4-5/9", ["bytes=4-5"]], "seeking asks for a part");
assert.deepEqual(await Promise.all(["video/nocopy/x1", "video/a/..", "video/a%2Fb/x"].map(async (p) => (await call(p)).status)), [404, 404, 404]);

// The page: only what is missing is filled in.
const video = (id, over) => ({ id, name: `${id}.mov`, mime: "video/quicktime", size: 9, added: 0, rev: "r", thumb: false, dur: 0, w: 0, h: 0, ...over });
const [a, bad, once, own, photo] = join([video("a"), video("bad"), video("once"), video("a", { thumb: true, dur: 7, w: 3, h: 4 }), { id: "a", mime: "image/jpeg" }], known);
assert.deepEqual([a.copy, a.pic, a.dur, a.w, a.h], ["Copya1", "Copy_a-1/Copya1", 5000, 1280, 720]);
assert.deepEqual([own.dur, own.w, own.h], [7, 3, 4], "what Drive knows stays");
assert.equal(photo.copy, undefined);
assert.deepEqual([a, bad, once].map((f) => tileState(f)), ["ready", "none", "none"]);
assert.deepEqual(copyNote([a, bad, once]).ask, [once], "a video that failed three times is not offered again");
assert.match(copyNote([bad]).text, /No preview could be made of 1 video/);
assert.equal(copyNote([a]), null);

// Asking: videos outside the shares reach the runner, with their name and size.
assert.equal((await call("videos", { body: { files: [{ id: "x", mime: "image/png" }] } })).status, 400);
assert.equal((await call("videos", { body: { files: [{ id: "far", name: "far.mov", size: 5, mime: "video/quicktime" }, { id: "bad", name: "b", size: 1, mime: "video/mp4" }] } })).status, 202);
await call("videos", { body: { files: [{ id: "far", name: "far.mov", size: 5, mime: "video/quicktime" }] } });
const { pending } = await (await listPendingPreviews(new Request("https://x/?cached=1"), env)).json();
assert.deepEqual(pending.map((f) => f.id), ["bad", "far", "a"], "once each; a failed one gets another chance; an old copy comes last");
assert.equal(pending.find((f) => f.id === "far").size, 5);
const later = join([video("far")], await (await call("videos")).json())[0];
assert.equal(tileState(later), "preparing");
assert.match(copyNote([later]).text, /Making previews for 1 video/);
console.log("library-videos-test: ok");
