// Comments: off by default, inside the share only, and guests never learn who wrote one.
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { adminComments } from "../src/share-comments.js";
import { deleteShare, patchShare } from "../src/share-admin.js";
import { makePinFields } from "../src/util.js";

globalThis.fetch = async () => new Response("{}", { status: 500 });
const values = new Map();
const blobs = new Map();
let writes = 0;
const env = {
  ADMIN_TOKEN: "test-admin",
  KV: {
    get: async (k, type) => (values.has(k) ? (type === "json" ? JSON.parse(values.get(k)) : values.get(k)) : null),
    put: async (k, v) => void values.set(k, String(v)),
    delete: async (k) => void values.delete(k),
    list: async () => ({ keys: [], list_complete: true }),
  },
  MEDIA_BUCKET: {
    get: async (k) => (blobs.has(k) ? { etag: blobs.get(k).etag, json: async () => JSON.parse(blobs.get(k).text) } : null),
    put: async (k, text, opts) => {
      if (opts?.onlyIf && blobs.get(k)?.etag !== opts.onlyIf.etagMatches) return null;
      writes += 1;
      blobs.set(k, { text, etag: String(writes), uploaded: new Date(writes) });
      return {};
    },
    list: async ({ prefix }) => ({ objects: [...blobs].filter(([k]) => k.startsWith(prefix)).map(([key, { uploaded }]) => ({ key, uploaded })), truncated: false }),
    delete: async (keys) => { for (const k of [keys].flat()) blobs.delete(k); },
  },
};
const store = (k, v) => blobs.set(k, { text: JSON.stringify(v), etag: "seed", uploaded: new Date(0) });
const share = (slug, extra = {}) => values.set(`share:${slug}`, JSON.stringify({ slug, mode: "gallery", requireAuth: false, folderIds: ["root"], folderNames: ["Root"], permissionIds: {}, ...extra }));
share("s", { comments: true, ...(await makePinFields("2468")) });
share("old");
share("off", { comments: false, likes: false });
share("new", { comments: true });

const row = (id, f, t) => ({ id, f, n: `${id}.jpg`, s: 10, m: "image/jpeg", t, r: "abc123", th: 1, w: 1, d: 0 });
const index = (slug, files) => {
  values.set(`share-stats:${slug}`, JSON.stringify({ r2Key: `stats/${slug}.json`, complete: true, files: files.length }));
  store(`stats/${slug}.json`, { folders: { root: { name: "Root", path: "Root", root: true, subfolders: ["day"] }, day: { name: "Day", path: "Root/Day", parent: "root", subfolders: [] }, gone: { name: "Gone", path: "Gone", root: true, subfolders: [] } } });
  store(`stats/${slug}.files.json`, { files });
};
index("s", [row("a", "root", 1), row("b", "day", 3), row("c", "root", 2), row("x", "gone", 9)]);

const ASHA = "a".repeat(32);
const RAVI = "b".repeat(32);
const post = (path, body, did, token) => worker.fetch(new Request(`https://drop.test${path}`, { method: "POST", headers: { "content-type": "application/json", ...(did && { cookie: `hd_did=${did}` }), ...(token && { authorization: "Bearer test-admin" }) }, body: JSON.stringify(body) }), env, { waitUntil() {} }).then(async (res) => ({ status: res.status, ...(await res.json()) }));
const comments = (did, body = {}, slug = "s") => post("/api/share/comments", { slug, pin: "2468", file: "a", ...body }, did);
const say = (id, text, name = "Asha") => ({ add: { id, text, name } });
const stored = (slug) => JSON.parse(blobs.get(`comments/${slug}.json`)?.text || '{"list":[]}').list;

// The gates
assert.equal((await comments(ASHA, { pin: "1111", ...say("comment-0", "Hi") })).status, 403);
assert.deepEqual([(await comments(ASHA, say("comment-0", "Hi"), "old")).on, stored("old").length], [false, 0], "off unless the owner turned it on");
assert.deepEqual(await comments(ASHA, {}, "off"), { status: 200, on: false, likes: null, me: null, comments: [], faces: [] });
assert.equal((await comments("", say("comment-0", "Hi"))).status, 400, "a guest nobody can block may not write");
assert.equal((await comments(ASHA, say("comment-0", "Hi", " "))).status, 400, "a name is needed");
assert.equal((await comments(ASHA, say("x", "Hi"))).status, 400);
assert.equal((await comments(ASHA, { file: "x", ...say("comment-0", "Hi") })).status, 404, "a file of a folder that is not shared any more");
assert.equal((await comments(ASHA, { file: "../secret", ...say("comment-0", "Hi") })).status, 400);
assert.equal(stored("s").length, 0);

// Guests see names and words, never who is behind them
let r = await comments(ASHA, say("comment-1", "The light\n on this one!"));
assert.deepEqual(Object.keys(r.comments[0]).sort(), ["at", "id", "mine", "name", "photo", "text"]);
assert.deepEqual([r.comments[0].text, r.comments[0].mine, (await comments(RAVI)).comments[0].mine], ["The light on this one!", true, false]);
assert.equal((await comments(ASHA, say("comment-1", "The light on this one!"))).comments.length, 1, "sent twice is one comment");
await comments(RAVI, say("comment-2", "followers at cheap-likes dot com", "Bot"));
assert.deepEqual((await comments(RAVI, { file: "b" })).comments, [], "each photo has its own");
await comments(ASHA, say("comment-3", "x".repeat(900)), "new");
assert.equal(stored("new")[0].text.length, 500);
assert.deepEqual([stored("s").map((c) => c.flag), stored("s").map((c) => c.fileName)], [[false, true], ["a.jpg", "a.jpg"]]);

// Likes are those of the others
await post("/api/share/favs", { slug: "s", pin: "2468", on: ["a"], name: "Ravi" }, RAVI);
assert.deepEqual([JSON.parse([...blobs].find(([k]) => k.startsWith("favs/s/"))[1].text).name], ["Ravi"], "the name typed for comments is used for picks too");

// The owner
const moderate = (id, what) => post("/api/admin/shares/s/comments", { id, do: what }, "", true);
assert.equal((await post("/api/admin/shares/s/comments", { id: "comment-1", do: "delete" }, ASHA)).status, 401);
await moderate("comment-2", "hide");
assert.deepEqual((await comments(RAVI)).comments.map((c) => c.id), ["comment-1"], "hidden from everybody, its writer too");
r = await (await adminComments(env, "s")).json();
assert.deepEqual(r.comments.map((c) => [c.id, !!c.hidden, c.who.did, !!c.picture]), [["comment-2", true, RAVI, true], ["comment-1", false, ASHA, true]]);
await moderate("comment-2", "show");
await moderate("comment-1", "delete");
assert.deepEqual((await comments(RAVI)).comments.map((c) => c.id), ["comment-2"]);
assert.deepEqual([(await moderate("comment-1", "hide")).status, (await moderate("comment-2", "burn")).status], [404, 400]);

// Turning on and off
const setting = async (slug, comments) => {
  await patchShare(new Request("https://drop.test/", { method: "PATCH", body: JSON.stringify({ comments }) }), env, slug, { waitUntil() {} });
  return (await env.KV.get(`share:${slug}`, "json")).comments;
};
assert.deepEqual([await setting("old", false), await setting("old", true), await setting("old", false)], [undefined, true, false], "never offered is not turned off");

// Full, and storage that refuses
store("comments/new.json", { list: Array.from({ length: 1000 }, (_, i) => ({ id: `old-${i}`, file: "z", who: {} })) });
assert.equal((await comments(ASHA, say("comment-4", "Hi"), "new")).status, 409);
const { put } = env.MEDIA_BUCKET;
env.MEDIA_BUCKET.put = async () => { throw new Error("one write a second"); };
assert.equal((await comments(ASHA, say("comment-5", "Hi"))).status, 503, "the page keeps it and tries again");
env.MEDIA_BUCKET.put = put;

// Somebody the owner blocked
env.LIVE_TRACKER = { idFromName: () => 1, get: () => ({ fetch: async (url) => new Response(JSON.stringify({ banned: String(url.url || url).endsWith("/banned"), allowed: true })) }) };
assert.equal((await comments("d".repeat(32), say("comment-6", "Hi"))).status, 403);
delete env.LIVE_TRACKER;

// A new share at the same address starts empty
await deleteShare(new Request("https://drop.test/"), env, "s");
assert.equal(blobs.has("comments/s.json"), false);

console.log("share comments: gates, names only, hiding, deleting and blocking ok");
