// POST /api/share/search: answers from the share index only, scoped to the
// folders that are in the share now, behind the same gates as a listing.
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { signShareToken } from "../src/share-token.js";
import { makePinFields } from "../src/util.js";

const outbound = [];
globalThis.fetch = async (url) => {
  outbound.push(String(url?.url || url));
  return new Response("{}", { status: 500 });
};

const values = new Map();
const blobs = new Map();
const env = {
  ADMIN_TOKEN: "test-admin",
  GOOGLE_CLIENT_ID: "google-client",
  KV: {
    get: async (k, type) => (values.has(k) ? (type === "json" ? JSON.parse(values.get(k)) : values.get(k)) : null),
    put: async (k, v) => void values.set(k, String(v)),
    delete: async (k) => void values.delete(k),
    list: async ({ prefix = "" } = {}) => ({ keys: [...values.keys()].filter((k) => k.startsWith(prefix)).map((name) => ({ name })), list_complete: true }),
  },
  MEDIA_BUCKET: { get: async (k) => (blobs.has(k) ? { json: async () => JSON.parse(blobs.get(k)) } : null) },
};

const share = { slug: "s", mode: "gallery", requireAuth: false, folderIds: ["root"], folderNames: ["Root"], permissionIds: {}, ...(await makePinFields("2468")) };
values.set("share:s", JSON.stringify(share));
values.set("share:open", JSON.stringify({ ...share, slug: "open", pinHash: null }));
values.set("share:go", JSON.stringify({ ...share, slug: "go", mode: "redirect" }));

const row = (id, f, n, t, extra = {}) => ({ id, f, n, s: 10, m: "image/jpeg", t, c: t, r: "abc123", th: 1, w: 1, d: 0, ...extra });
const folders = {
  root: { name: "Root", path: "Root", root: true, subfolders: ["trip"] },
  trip: { name: "Goa Trip", path: "Root/Goa Trip", parent: "root", subfolders: ["day"] },
  day: { name: "05", path: "Root/Goa Trip/Beach 2024/05", parent: "trip", subfolders: [] },
  // Removed from share.folderIds after indexing; the blob still says root.
  gone: { name: "Beach secrets", path: "Beach secrets", root: true, subfolders: [] },
};
const files = [
  row("a", "root", "Beach Sunset.jpg", 100),
  row("b", "trip", "beach party.mp4", 300, { m: "video/mp4", d: 5000 }),
  row("c", "day", "Café beach.jpg".normalize("NFD"), 200, { th: 0 }),
  row("d", "day", "beach-tool.exe", 50, { m: "application/x-msdownload", th: 0 }),
  row("x", "gone", "beach secret.jpg", 999),
  row("y", "nowhere", "beach orphan.jpg", 999),
  ...Array.from({ length: 205 }, (_, i) => row(`n${i}`, "root", `bulk ${i}.jpg`, i + 1)),
];
const seed = (slug) => {
  values.set(`share-stats:${slug}`, JSON.stringify({ r2Key: `stats/${slug}.json`, complete: true, files: files.length }));
  blobs.set(`stats/${slug}.json`, JSON.stringify({ folders }));
  blobs.set(`stats/${slug}.files.json`, JSON.stringify({ files }));
};
seed("s");

const search = async (body) => {
  const res = await worker.fetch(new Request("https://drop.test/api/share/search", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug: "s", pin: "2468", ...body }) }), env, { waitUntil() {} });
  return { status: res.status, ...(await res.json()) };
};
const ids = (r) => r.files.map((f) => f.id);

let r = await search({ q: "BEACH" });
assert.equal(r.status, 200);
assert.deepEqual([r.indexed, r.complete, r.total], [true, true, 4]);
assert.deepEqual(ids(r), ["b", "c", "a", "d"], "newest first; removed and unknown folders do not leak");
assert.deepEqual(r.files.map((f) => f.in), ["Goa Trip", "Beach 2024/05", "", "Beach 2024/05"]);
assert.deepEqual(r.folders.map((f) => f.name), ["Beach 2024/05"], "the removed folder is not offered");
assert.deepEqual(r.folders[0].path.map((p) => p.name), ["Goa Trip", "Beach 2024/05"]);
assert.ok(r.folders[0].ls && r.folders[0].fid === r.folders[0].path[1].fid);
assert.deepEqual(r.files.map((f) => f.path.length), [1, 2, 0, 2]);
assert.deepEqual(r.files[1].path, r.folders[0].path.map((p) => p.fid), "a file links to the folder it is in");
const [video, noThumb, , exe] = r.files;
assert.match(video.dl, /^\/api\/share\/dl\//);
assert.equal(video.dur, 5000);
assert.equal(video.previewState, "queued");
assert.ok(video.thumb);
assert.equal(noThumb.thumb, "", "no dead thumbnail URL for a file Drive has no thumbnail of");
assert.equal(exe.downloadBlocked, true);

assert.deepEqual(ids(await search({ q: "  sunset   beach " })), ["a"], "every word must match");
assert.deepEqual(ids(await search({ q: "café" })), ["c"], "NFKC on both sides");

r = await search({ q: "bulk" });
assert.deepEqual([r.total, r.files.length, r.files[0].id], [205, 200, "n204"]);

const trip = await signShareToken(env, "ls", "s", "trip");
r = await search({ q: "beach", folderToken: trip });
assert.deepEqual(ids(r), ["b", "c", "d"]);
assert.deepEqual(r.folders[0].path.map((p) => p.name), ["Goa Trip", "Beach 2024/05"], "paths start at the shared root");
assert.deepEqual((await search({ q: "trip", folderToken: trip })).folders, [], "not the folder being looked at");
assert.deepEqual(ids(await search({ q: "beach", folderIndex: 5 })), ["b", "c", "a", "d"]);
r = await search({ q: "beach", folderToken: await signShareToken(env, "ls", "s", "gone") });
assert.deepEqual([r.total, r.folders.length], [0, 0], "an old token for a removed folder finds nothing");
assert.equal((await search({ q: "beach", folderToken: await signShareToken(env, "ls", "open", "trip") })).status, 403);

assert.equal((await search({ q: "beach", pin: "" })).status, 403);
assert.equal((await search({ q: "beach", pin: "1111" })).status, 403);
r = await search({ q: " b " });
assert.deepEqual([r.status, r.error], [400, "search needs 2 letters"]);
assert.equal((await search({ slug: "go", q: "beach" })).status, 400);

assert.deepEqual(await search({ slug: "open", q: "beach" }), { status: 200, indexed: false });
seed("open");
blobs.delete("stats/open.files.json");
assert.deepEqual(await search({ slug: "open", q: "beach" }), { status: 200, indexed: false }, "a lost files blob is not zero results");

const banned = await worker.fetch(new Request("https://drop.test/api/share/search", { method: "POST", headers: { "content-type": "application/json", cookie: "hd_did=0123456789abcdef01234567" }, body: JSON.stringify({ slug: "s", pin: "2468", q: "beach" }) }), {
  ...env,
  LIVE_TRACKER: { idFromName: () => "global", get: () => ({ fetch: async () => Response.json({ banned: true }) }) },
}, { waitUntil() {} });
assert.deepEqual([banned.status, await banned.json()], [403, { error: "blocked" }], "a banned visitor cannot search");

const all = await search({ since: 0 });
assert.deepEqual([all.status, all.total, all.files.length], [200, 209, 200], "since: the whole share");
const times = all.files.map((f) => f.added);
assert.deepEqual(times, [...times].sort((x, y) => y - x), "newest first");
assert.equal((await search({ since: times[0] })).total, 0, "nothing after the newest");
assert.equal((await search({ since: 0, from: 200 })).files.length, 9, "the rest");
assert.equal((await search({ since: 0, pin: "" })).status, 403);

assert.deepEqual(outbound.filter((u) => u.includes("googleapis")), [], "search never calls Drive");
console.log("share-search test: ok");
