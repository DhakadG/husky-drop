// Trash, undo and download in the library: only the owner's own files, never a folder.
import assert from "node:assert/strict";
import { noteGone } from "../src/library-index.js";
import { libraryApi } from "../src/library.js";
import { fileRow } from "../src/library-drive.js";

const SHORTCUT = "application/vnd.google-apps.shortcut";
const drive = {
  mine: { id: "mine", name: "a.jpg", mimeType: "image/jpeg", size: "5", ownedByMe: true },
  shot: { id: "shot", name: "b.jpg", mimeType: "image/jpeg", size: "9", imageMediaMetadata: { width: 40, height: 30, rotation: 1, isoSpeed: 200, aperture: 1.8, location: { latitude: 12.5, longitude: 77.5 } } },
  theirs: { id: "theirs", mimeType: "image/jpeg", ownedByMe: false },
  folder: { id: "folder", mimeType: "application/vnd.google-apps.folder", ownedByMe: true },
  page: { id: "page", name: "x.svg", mimeType: "image/svg+xml", size: "5", ownedByMe: true },
  stuck: { id: "stuck", mimeType: "image/jpeg", ownedByMe: true },
};
const patched = [];
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (url.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "t", expires_in: 3600 });
  const id = url.pathname.split("/files/")[1];
  if (!drive[id]) return new Response("no", { status: 404 });
  if (init.method === "PATCH") {
    if (id === "stuck") return new Response("no", { status: 500 });
    patched.push([id, JSON.parse(init.body).trashed]);
    return Response.json({});
  }
  if (url.searchParams.get("alt") === "media") return new Response("hello", { status: 200 });
  return Response.json(drive[id]);
};
const kv = new Map();
const r2 = new Map();
let version = 0;
const MEDIA_BUCKET = {
  get: async (k) => { const o = r2.get(k); return o ? { etag: o.etag, body: o.text, json: async () => JSON.parse(o.text) } : null; },
  put: async (k, text, { onlyIf } = {}) => {
    if (onlyIf && r2.get(k)?.etag !== onlyIf.etagMatches) return null; // "none yet" has no etagMatches either
    r2.set(k, { text, etag: `v${++version}` });
    return {};
  },
  delete: async () => {},
};
const env = { GOOGLE_CLIENT_ID: "x", GOOGLE_CLIENT_SECRET: "x", GOOGLE_REFRESH_TOKEN: "x", ADMIN_TOKEN: "owner", MEDIA_BUCKET, KV: { get: async (k) => kv.get(k) ?? null, put: async (k, v) => kv.set(k, JSON.parse(v)), delete: async () => {} } };
const call = (path, body, headers) => {
  const url = new URL(`https://x/api/library/${path}`);
  return libraryApi(new Request(url, body ? { method: "POST", body, headers } : { headers }), env, {}, url);
};
const post = async (path, data) => {
  const r = await call(path, JSON.stringify(data));
  return { status: r.status, ...(await r.json()) };
};

// ---- A shortcut stands for itself in the trash, not for the file it points to ----
const link = fileRow({ id: "link", name: "a", mimeType: SHORTCUT, ownedByMe: true, shortcutDetails: { targetId: "far", targetMimeType: "image/jpeg" } });
assert.deepEqual([link.id, link.self, link.mine], ["far", "link", 1]);
assert.equal("self" in fileRow(drive.mine), false);
assert.equal(fileRow(drive.theirs).mine, 0);

// ---- Trash ----
r2.set("library/state.json", { text: JSON.stringify({ live: { run: "aaaaaa", pages: 1, files: 1, at: 5 } }), etag: "v0" });
const out = await post("trash", { ids: ["mine", "theirs", "folder", "missing", "stuck", "../x"] });
assert.deepEqual(out.done, ["mine"]);
assert.deepEqual(out.failed.map((f) => [f.id, f.why]), [["theirs", "owner"], ["folder", "folder"], ["missing", "access"], ["stuck", "drive"]]);
assert.deepEqual(patched, [["mine", true]]);
assert.equal((await post("trash", { ids: [] })).status, 400);
assert.equal((await post("trash", { ids: Array.from({ length: 21 }, (_, i) => `f${i}`) })).status, 400, "the page sends small groups");

// ---- The index forgets it until the next read, and remembers it after undo ----
const gone = async () => (await (await call("index")).json()).gone;
assert.deepEqual(await gone(), ["mine"]);
assert.deepEqual((await post("restore", { ids: ["mine"] })).done, ["mine"]);
assert.deepEqual([patched.at(-1), await gone()], [["mine", false], []]);
const realPut = MEDIA_BUCKET.put;
let clash = 1;
MEDIA_BUCKET.put = async (...a) => (clash-- > 0 ? null : realPut(...a));
await noteGone(env, ["mine"], true);
assert.deepEqual(await gone(), ["mine"], "a write that lost the race is made again");
MEDIA_BUCKET.put = async () => null;
assert.deepEqual((await post("restore", { ids: ["mine"] })).done, ["mine"], "Drive did it, so the page hears it was done");
MEDIA_BUCKET.put = realPut;

// ---- Download ----
const file = await call("file/mine");
assert.deepEqual([file.status, await file.text()], [200, "hello"]);
assert.match(file.headers.get("content-disposition"), /^attachment/);
assert.match((await call("file/page?inline=1")).headers.get("content-disposition"), /^attachment/, "an SVG never opens on this origin");
assert.match((await call("file/mine?inline=1")).headers.get("content-disposition"), /^inline/);
assert.match((await call("file/mine?inline=1")).headers.get("cache-control"), /^private/, "no shared cache keeps a private original");
assert.equal((await call("file/folder")).status, 404);
assert.equal((await call("file/missing")).status, 404);

const info = await (await call("info/shot")).json();
assert.deepEqual([info.file.width, info.file.height, info.exif.isoSpeed, info.exif.aperture], [30, 40, 200, 1.8], "a turned photo has its shown size");
assert.equal(info.exif.location.latitude, 12.5, "the owner sees the place");
assert.equal((await call("info/missing")).status, 404);

const made = await post("zip", { name: "Day 1", files: [{ id: "mine", name: "a.jpg", size: 5 }, { id: "page", name: "a.jpg", size: 5 }] });
const zip = await call(made.url.replace("/api/library/", ""));
assert.equal(zip.headers.get("content-type"), "application/zip");
const bytes = Buffer.from(await zip.arrayBuffer()).toString("latin1");
assert.ok(bytes.startsWith("PK") && bytes.split("hello").length === 3, "both files are inside");
assert.equal((await post("zip", { files: "nope" })).status, 400);
assert.equal((await call("zip/nope")).status, 404);
console.log("library-files-test: ok");
