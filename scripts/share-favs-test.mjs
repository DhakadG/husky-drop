// Guest favourites: one list per guest and share, and nothing outside the share
// is ever signed, whatever ids a guest sends.
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { sharePicks } from "../src/share-favs.js";
import { deleteShare } from "../src/share-admin.js";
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
    delete: async (keys) => { for (const k of keys) blobs.delete(k); },
  },
};
const store = (k, v) => blobs.set(k, { text: JSON.stringify(v), etag: "seed", uploaded: new Date(0) });
const share = (slug, extra = {}) => values.set(`share:${slug}`, JSON.stringify({ slug, mode: "gallery", requireAuth: false, folderIds: ["root"], folderNames: ["Root"], permissionIds: {}, ...extra }));
share("s", await makePinFields("2468"));
share("off", { likes: false });
share("new");

const row = (id, f, t) => ({ id, f, n: `${id}.jpg`, s: 10, m: "image/jpeg", t, r: "abc123", th: 1, w: 1, d: 0 });
const index = (slug, files) => {
  values.set(`share-stats:${slug}`, JSON.stringify({ r2Key: `stats/${slug}.json`, complete: true, files: files.length }));
  store(`stats/${slug}.json`, { folders: { root: { name: "Root", path: "Root", root: true, subfolders: ["day"] }, day: { name: "Day", path: "Root/Day", parent: "root", subfolders: [] }, gone: { name: "Gone", path: "Gone", root: true, subfolders: [] } } });
  store(`stats/${slug}.files.json`, { files });
};
index("s", [row("a", "root", 1), row("b", "day", 3), row("c", "root", 2), row("x", "gone", 9), ...Array.from({ length: 205 }, (_, i) => row(`n${i}`, "root", 100 + i))]);

const ASHA = "a".repeat(32);
const RAVI = "b".repeat(32);
const favs = async (did, body = {}, slug = "s") => {
  const res = await worker.fetch(new Request("https://drop.test/api/share/favs", { method: "POST", headers: { "content-type": "application/json", ...(did && { cookie: `hd_did=${did}` }) }, body: JSON.stringify({ slug, pin: "2468", ...body }) }), env, { waitUntil() {} });
  return { status: res.status, ...(await res.json()) };
};

// The gates
assert.equal((await favs(ASHA, { pin: "1111" })).status, 403);
assert.deepEqual(await favs("", { on: ["a"] }), { status: 200, on: false }, "no cookies, no favourites");
assert.deepEqual(await favs(ASHA, { on: ["a"] }, "off"), { status: 200, on: false }, "the owner turned them off");

// Two guests stay apart
assert.deepEqual((await favs(ASHA)).ids, []);
await favs(ASHA, { on: ["a", "b", "c"] });
await favs(ASHA, { on: ["n1"], off: ["c", "n1"] });
await favs(RAVI, { on: ["c"] });
assert.deepEqual((await favs(ASHA)).ids, ["n1", "b", "a"], "newest first");
assert.deepEqual((await favs(RAVI)).ids, ["c"]);
await favs(ASHA, { off: ["n1"] });

// Ids that are not in the share: removed folder, another file of the owner, junk
await favs(ASHA, { on: ["x", "someOtherDriveFile", "../../etc", 7, null] });
let r = await favs(ASHA, { from: 0 });
assert.deepEqual([r.ids, r.files.map((f) => f.id)], [["b", "a"], ["b", "a"]]);
assert.deepEqual(r.files.map((f) => [f.in, f.path.length]), [["Day", 1], ["", 0]], "a photo in a folder knows the way to it");
assert.match(r.files[0].dl, /^\/api\/share\/dl\//);

// Pages of 200, and a limit
await favs(RAVI, { on: Array.from({ length: 200 }, (_, i) => `n${i}`) });
await favs(RAVI, { on: ["n200", "n201", "n202"] });
assert.deepEqual([(await favs(RAVI, { from: 0 })).files.length, (await favs(RAVI, { from: 200 })).files.length], [200, 4]);
const fill = Array.from({ length: 10 }, (_, k) => Array.from({ length: 200 }, (_x, i) => `fake${k}-${i}`));
const statuses = await fill.reduce(async (done, on) => [...(await done), (await favs("c".repeat(32), { on })).status], Promise.resolve([]));
assert.deepEqual(statuses, Array(10).fill(200));
assert.equal((await favs("c".repeat(32), { on: ["a"] })).status, 409, "2,000 is the most");

// Not read yet: the guest keeps the hearts
await favs(ASHA, { on: ["a"] }, "new");
r = await favs(ASHA, { from: 0 }, "new");
assert.deepEqual([r.indexed, r.ids, r.files], [false, ["a"], undefined]);

// The owner
const picks = async (slug) => (await sharePicks(env, slug)).json();
r = await picks("s");
assert.deepEqual(r.guests.map((g) => [g.name, g.files.length, g.covers.length]), [["Guest 2", 204, 4], ["Guest 1", 2, 2]], "most picks first; the guest with only made-up ids is left out");
assert.deepEqual(r.guests[1].files, [{ id: "a", name: "a.jpg" }, { id: "b", name: "b.jpg" }]);
assert.equal((await picks("new")).indexed, false);
assert.equal((await sharePicks(env, "nope")).status, 404);
assert.equal((await worker.fetch(new Request("https://drop.test/api/admin/shares/s/picks"), env, { waitUntil() {} })).status, 401);

// A new share at the same address starts empty
await deleteShare(new Request("https://drop.test/"), env, "s");
assert.deepEqual([...blobs.keys()].filter((k) => k.startsWith("favs/s/")), []);
assert.equal([...blobs.keys()].filter((k) => k.startsWith("favs/new/")).length, 1);

console.log("share favourites: guests, limits, ids outside the share and the owner's picks ok");
