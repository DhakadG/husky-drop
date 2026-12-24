// The library index: every page is read once, a broken read goes on, two reads at once do no harm.
import assert from "node:assert/strict";
import { cameraName, mediaRow, readNightly, takenAt } from "../src/library-index.js";
import { libraryApi } from "../src/library.js";
import worker from "../src/worker.js";

assert.equal(takenAt("2026:11:30 23:30:05"), Date.UTC(2026, 10, 30, 23, 30, 5), "a late photo stays in its month");
assert.deepEqual([takenAt("0000:00:00 00:00:00"), takenAt(undefined), takenAt("yesterday")], [0, 0, 0]);
assert.equal(cameraName({ cameraMake: "SONY", cameraModel: "ILCE-7M4" }), "SONY ILCE-7M4");
assert.equal(cameraName({ cameraMake: "Canon", cameraModel: "Canon EOS R5" }), "Canon EOS R5");
assert.equal(cameraName({ cameraMake: "NIKON CORPORATION", cameraModel: "NIKON Z 6" }), "NIKON Z 6");
assert.equal(cameraName(undefined), "");

const FOLDER = "application/vnd.google-apps.folder";
const folder = (id, parent, mine = true) => ({ id, name: id, mimeType: FOLDER, parents: parent ? [parent] : undefined, ownedByMe: mine, owners: [{ displayName: "Rahul" }] });
const photo = (id, parent, img = {}) => ({ id, name: `${id}.jpg`, mimeType: "image/jpeg", parents: [parent], ownedByMe: true, modifiedTime: "2026-12-01T10:00:00Z", hasThumbnail: true, md5Checksum: id, imageMediaMetadata: { width: 4, height: 3, ...img } });
const PAGES = {
  folders: { "": { files: [folder("trip", "root"), folder("office", "", false)] } },
  files: { "": { files: [photo("a", "trip", { time: "2026:11:30 23:30:00", cameraMake: "Canon", cameraModel: "Canon R5", location: { latitude: 1, longitude: 77.10449 } })], nextPageToken: "f2" }, f2: { files: [photo("b", "trip")] } },
  office: { "": { files: [folder("inner", "office", false), photo("c", "office")] } },
  inner: { "": { files: [photo("d", "inner")] } },
};
let fail = null; // (kind, place) => status
let during = null;
const calls = [];
globalThis.fetch = async (input) => {
  const url = new URL(input);
  if (url.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "t", expires_in: 3600 });
  if (url.pathname.endsWith("/startPageToken")) return Response.json({ startPageToken: "t1" });
  const q = url.searchParams.get("q");
  const place = url.searchParams.get("pageToken") || "";
  // As Drive does: one question for two folders leaves out those shared by link.
  const parents = [...q.matchAll(/'([^']+)' in parents/g)].map((m) => m[1]);
  const kind = parents.join("+") || (q.startsWith("mimeType=") ? "folders" : "files");
  calls.push(`${kind}:${place}`);
  if (parents.length > 1) return Response.json({ files: [] });
  const status = fail?.(kind, place);
  if (status) return new Response("no", { status });
  await during?.(kind, place);
  return Response.json(PAGES[kind][place]);
};

const r2 = new Map();
let version = 0;
const MEDIA_BUCKET = {
  get: async (k) => { const o = r2.get(k); return o ? { etag: o.etag, body: o.text, json: async () => JSON.parse(o.text) } : null; },
  put: async (k, text, { onlyIf } = {}) => {
    if (onlyIf && r2.get(k)?.etag !== onlyIf.etagMatches) return null; // "none yet" has no etagMatches either
    r2.set(k, { text, etag: `v${++version}` });
    return {};
  },
  delete: async (keys) => { for (const k of [keys].flat()) r2.delete(k); },
};
const env = { GOOGLE_CLIENT_ID: "x", GOOGLE_CLIENT_SECRET: "x", GOOGLE_REFRESH_TOKEN: "x", ADMIN_TOKEN: "owner", MEDIA_BUCKET, KV: { get: async (k) => (k === "previews:folder" ? "prev1" : null), put: async () => {} } };
const call = async (path, method = "GET") => {
  const url = new URL(`https://x/api/library/${path}`);
  const r = await libraryApi(new Request(url, { method }), env, {}, url);
  return { status: r.status, ...(await r.json()) };
};
const names = async (read) => (await Promise.all(Array.from({ length: read.pages }, (_, n) => call(`index/${read.run}/${n}`)))).flatMap((p) => p.files.map((f) => f.id)).join("");

// ---- Who may call it ----
const signed = { authorization: "Bearer owner" };
const ask = (init) => worker.fetch(new Request("https://x/api/library/index", init), env, {}).then((r) => r.status);
assert.deepEqual([await ask({}), await ask({ method: "POST" })], [401, 401]);
assert.equal(await ask({ method: "POST", headers: { ...signed, origin: "https://evil.example" } }), 403);

// ---- A whole read ----
await readNightly(env, {});
assert.equal(calls.length, 0, "the nightly read waits until search was used once");
assert.deepEqual(await call("index"), { status: 200, live: null, next: null, old: null, skip: ["prev1"], gone: [], hidden: { folders: {}, files: {} } });
fail = (kind, place) => (place === "f2" ? 429 : 0);
assert.deepEqual([(await call("index", "POST")).code, (await call("index")).next.files], ["slow", 1], "what was read stays");
fail = null;
calls.length = 0;
const first = (await call("index", "POST"));
assert.deepEqual(calls, ["files:f2", "office:", "inner:"], "it goes on where it stopped, then walks shared folders");
assert.equal(first.next, null);
assert.equal(await names(first.live), "abcd");
const [a] = (await call(`index/${first.live.run}/1`)).files;
assert.deepEqual([a.taken, a.cam, a.gps, a.mine, "link" in a, "dur" in a], [Date.UTC(2026, 10, 30, 23, 30), "Canon R5", [1, 77.104], 1, false, false]);
assert.deepEqual([mediaRow({}).gps, mediaRow({ imageMediaMetadata: { location: { latitude: 0, longitude: 0 } } }).gps, mediaRow({ imageMediaMetadata: { location: { latitude: -1.23456, longitude: 0 } } }).gps], [undefined, undefined, [-1.235, 0]], "an empty place is none");
assert.equal((await call("index/..%2f/0")).status, 404);

// ---- A second read fails half way: search keeps the first ----
fail = (kind) => (kind === "files" ? 500 : 0);
assert.equal((await call("index", "POST")).status, 502);
const half = await call("index");
assert.deepEqual([half.live.run, half.next.of], [first.live.run, 4]);
assert.equal(await names(half.live), "abcd");

// ---- Drive forgot the place in the list, and a folder is not shared any more ----
fail = (kind, place) => (place === "f2" ? 429 : 0);
await call("index", "POST");
let forgot = true;
fail = (kind, place) => {
  if (place === "f2" && forgot) return ((forgot = false), 400);
  return kind === "inner" ? 404 : 0;
};
const second = await call("index", "POST");
assert.equal(second.next, null);
assert.equal(await names(second.live), "abc");
assert.equal((await call(`index/${first.live.run}/0`)).status, 200, "an open page can still load the read before");

// ---- Two reads at once ----
fail = null;
let once = true;
during = async (kind) => {
  if (!once || kind !== "files") return;
  once = false;
  await readNightly(env, {});
};
await call("index", "POST");
during = null;
const last = await call("index");
assert.equal(await names(last.live), "abcd", "no file twice, none lost");
assert.equal((await call(`index/${first.live.run}/0`)).code, "replaced");

// ---- Several shared folders in one step, one of them with a second page that Drive forgets once ----
PAGES.folders[""].files.push(folder("lent", "", false));
PAGES.lent = { "": { files: [photo("e", "lent")], nextPageToken: "l2" }, l2: { files: [photo("f", "lent")] } };
let lost = true;
fail = (kind, place) => (place === "l2" && lost ? ((lost = false), 400) : 0);
await call("index", "POST");
if ((await call("index")).next) await call("index", "POST");
const lent = await call("index");
assert.equal([...new Set(await names(lent.live))].sort().join(""), "abcdef", "every shared folder is read, all its pages");
fail = null;
PAGES.lent = { "": { files: [] } };

// ---- A big Drive in one night: the read once stopped after 40 pages and started over the next night ----
const many = 60;
PAGES.files = Object.fromEntries(Array.from({ length: many }, (_, n) => [n ? `p${n}` : "", { files: [photo(`n${n}`, "trip")], ...(n < many - 1 && { nextPageToken: `p${n + 1}` }) }]));
let clash = 3;
during = async (kind, place) => {
  if (place && clash-- > 0) await MEDIA_BUCKET.put("library/state.json", r2.get("library/state.json").text); // somebody puts a file in the trash
};
calls.length = 0;
await readNightly({ ...env, INDEX_CHUNK: "200" }, {});
during = null;
const big = await call("index");
assert.deepEqual([big.next, big.live.files], [null, many + 2], "one night reads it to the end");
await readNightly(env, {});
assert.ok((await call("index")).next, "the free plan does a few pages only");
console.log("library-index-test: ok");
