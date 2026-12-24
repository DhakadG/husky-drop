// An album follows its shortcuts to the photos. Any other shared folder must not.
import assert from "node:assert/strict";
import { albumShare, newPin } from "../public/library-album-v3.js";
import { libraryApi } from "../src/library.js";
import { createShareRecord, patchShare } from "../src/share-admin.js";
import { listShareFolder } from "../src/share-album.js";
import { dedupeShareFolder, knownIds, planShareIndex, runShareIndexChunk } from "../src/share-index.js";
import { listShareFiles } from "../src/share.js";

const FOLDER = "application/vnd.google-apps.folder";
const [ALBUM, PLAIN] = ["album_folder_1", "plain_folder_1"];
const SHORTCUT = "application/vnd.google-apps.shortcut";
const to = (id, targetId, targetMimeType = "image/jpeg") => ({ id, name: id, mimeType: SHORTCUT, shortcutDetails: { targetId, targetMimeType } });
const photo = (id, more) => ({ id, name: `${id}.jpg`, mimeType: "image/jpeg", size: "5", md5Checksum: `${id}md5`, modifiedTime: "2026-01-01T00:00:00Z", parents: ["home"], ...more });
const files = {
  [ALBUM]: { id: ALBUM, name: "Best", mimeType: FOLDER, appProperties: { arukuraAlbum: "1" } },
  [PLAIN]: { id: PLAIN, name: "Plain", mimeType: FOLDER },
  one: photo("one"), two: photo("two"), binned: photo("binned", { trashed: true }), secret: photo("secret"),
};
const inside = {
  [ALBUM]: [to("s1", "one"), to("s2", "two"), to("s3", "binned"), to("s4", "missing"), to("s5", "private", FOLDER)],
  [PLAIN]: [photo("own", { parents: [PLAIN] }), to("s6", "secret")],
};
let down = false;
const posted = [];
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (url.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "t", expires_in: 3600 });
  if (init.method === "POST") {
    const body = JSON.parse(init.body);
    posted.push(body);
    if (body.shortcutDetails?.targetId === "refused") return new Response("no", { status: 403 });
    return Response.json({ id: `made${posted.length}`, name: body.name });
  }
  const id = url.pathname.split("/files/")[1];
  if (id) return down ? new Response("no", { status: 500 }) : files[id] ? Response.json(files[id]) : new Response("no", { status: 404 });
  const parent = /'(\w+)' in parents/.exec(url.searchParams.get("q") || "")?.[1];
  return Response.json({ files: inside[parent] || [] });
};
const kv = new Map();
const r2 = new Map();
const env = {
  GOOGLE_CLIENT_ID: "x", GOOGLE_CLIENT_SECRET: "x", GOOGLE_REFRESH_TOKEN: "x", ADMIN_TOKEN: "owner",
  KV: { get: async (k, type) => { const v = kv.get(k); return v === undefined ? null : type === "json" ? JSON.parse(v) : v; }, put: async (k, v) => void kv.set(k, String(v)), delete: async (k) => void kv.delete(k), list: async () => ({ keys: [], list_complete: true }) },
  MEDIA_BUCKET: { get: async (k) => (r2.has(k) ? { json: async () => JSON.parse(r2.get(k)), text: async () => r2.get(k) } : null), put: async (k, v) => void r2.set(k, v), head: async () => ({}), delete: async (k) => void r2.delete(k) },
};
const ctx = { waitUntil: (p) => void Promise.resolve(p).catch(() => {}) };
const request = (data, headers) => new Request("https://x/", { method: "POST", body: JSON.stringify(data), headers });
const ids = (list) => list.map((f) => f.id);

// ---- The listing ----
assert.deepEqual(ids((await listShareFolder(env, [ALBUM], ALBUM)).files), ["one", "two"], "photos in place of shortcuts; trash, lost files and folders left out");
assert.deepEqual(ids((await listShareFolder(env, [ALBUM], PLAIN)).files), ["own", "s6"], "an ordinary folder beside an album is not followed");
assert.deepEqual(ids((await listShareFolder(env, undefined, ALBUM)).files), ids(inside[ALBUM]));
down = true;
await assert.rejects(listShareFolder(env, [ALBUM], ALBUM, "", { strict: true }), /500/, "the index does not take a Drive failure for a photo that is gone");
down = false;

// ---- The mark comes from Drive, never from the request ----
const made = await createShareRecord(env, ctx, request({}), { label: "Best", slug: "best", folderIds: [ALBUM, PLAIN], albumIds: [PLAIN], requireAuth: false });
assert.deepEqual(made.share.albumIds, [ALBUM]);
assert.equal(Math.round((made.share.expiresAt - Date.now()) / 86400_000), 14, "a share that says nothing closes in 14 days");
assert.equal((await createShareRecord(env, ctx, request({}), { label: "Open", folderIds: [PLAIN], expiresAt: null })).share.expiresAt, null, "and stays open when that was chosen");
assert.match((await createShareRecord(env, ctx, request({}), { label: "x", folderIds: [ALBUM], mode: "redirect" })).error, /gallery/);
assert.equal((await patchShare(request({ mode: "redirect" }), env, "best")).status, 400);
await createShareRecord(env, ctx, request({}), { label: "Plain", slug: "plain", folderIds: [PLAIN], requireAuth: false });
assert.equal((await patchShare(request({ folders: [ALBUM], albumIds: [] }), env, "plain")).status, 200);
assert.deepEqual(JSON.parse(kv.get("share:plain")).albumIds, [ALBUM], "swapping the folder asks Drive again");
assert.equal((await patchShare(request({ folders: [PLAIN] }), env, "plain")).status, 200);
assert.deepEqual(JSON.parse(kv.get("share:plain")).albumIds, []);

// ---- What a guest gets ----
const guest = async (slug) => (await (await listShareFiles(request({ slug }), env, ctx)).json());
const names = (r) => r.folders.map((f) => f.files.map((x) => x.name));
assert.deepEqual(names(await guest("best"))[0], ["one.jpg", "two.jpg"]);
assert.ok(!JSON.stringify(await guest("best")).includes("secret"));

// ---- The index knows the photos by their own ids ----
const index = async (options) => {
  kv.delete("share-index:jobs");
  const { job } = await planShareIndex(env, ctx, JSON.parse(kv.get("share:best")), options);
  const run = async (left) => (await runShareIndexChunk(env, ctx, job.id)).status === "done" || (left && run(left - 1));
  assert.ok(await run(8), "the job ends, also with the smallest budget");
  return [...(await knownIds(env, "best")).fileIds].sort();
};
assert.deepEqual((await index()).filter((id) => id !== "own" && id !== "s6"), ["one", "two"]);
files.one.modifiedTime = "2026-02-01T00:00:00Z";
assert.ok((await index({ full: false, changed: ["one"] })).includes("one"), "a photo edited in its own folder stays in the album");
files.one.trashed = true;
assert.ok(!(await index({ full: false, changed: ["one"] })).includes("one"), "a photo in the trash leaves it");
assert.equal((await dedupeShareFolder(env, ctx, null, { slug: "best", folder: ALBUM, dryRun: false })).status, 409);

// ---- Making one ----
const post = async (path, data) => {
  const url = new URL(`https://x/api/library/${path}`);
  const r = await libraryApi(new Request(url, { method: "POST", body: JSON.stringify(data) }), env, {}, url);
  return { status: r.status, ...(await r.json()) };
};
posted.length = 0;
assert.equal((await post("album", { name: "  " })).status, 400);
assert.ok((await post("album", { name: "Manali" })).folder);
assert.deepEqual(posted.at(-1).appProperties, { arukuraAlbum: "1" });
assert.deepEqual((await post("album/add", { folder: ALBUM, files: [{ id: "one" }, { id: "new", name: "a" }, { id: "refused" }] })).failed, ["refused"]);
assert.deepEqual(posted.flatMap((p) => p.shortcutDetails?.targetId || []), ["new", "refused"], "a batch sent twice does not add a photo twice");
assert.equal((await post("album/add", { folder: PLAIN, files: [{ id: "one" }] })).status, 400, "only into an album");
assert.equal((await post("album/add", { folder: ALBUM, files: [{ id: "../x" }] })).status, 400);

// ---- The page ----
assert.match(newPin(), /^\d{6}$/);
assert.equal(newPin(() => [7]), "000007");
const share = (access) => albumShare({ name: "n", folder: "f", access, pin: "123456", hide: true, closes: false });
assert.equal(albumShare({ name: "n", folder: "f", access: "anyone", closes: true }, 0).expiresAt, 14 * 86400_000);
assert.deepEqual(share("pin"), { label: "n", folders: ["f"], mode: "gallery", requireAuth: false, showLocation: false, expiresAt: null, pin: "123456" });
assert.deepEqual([share("google").requireAuth, share("google").pin, share("anyone").requireAuth, share("anyone").pin], [true, undefined, false, undefined]);
console.log("share-album-test: ok");
