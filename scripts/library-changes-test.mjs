// The library follows Drive: what was deleted, moved, renamed or copied after the whole read.
import assert from "node:assert/strict";
import { libraryApi } from "../src/library.js";
import { buildIndex } from "../public/library-search-data-v3.js";
import { amount, changes, headline, rowLine } from "../public/library-changes-data-v3.js";

const FOLDER = "application/vnd.google-apps.folder";
const folder = (id, parent, name = id) => ({ id, name, mimeType: FOLDER, parents: [parent], ownedByMe: true });
const photo = (id, parent, name = `${id}.jpg`, md5 = id) => ({ id, name, size: "10", mimeType: "image/jpeg", parents: [parent], ownedByMe: true, hasThumbnail: true, modifiedTime: "2026-12-01T10:00:00Z", md5Checksum: md5 });
const shortcut = (id, target, parent) => ({ id, name: id, mimeType: "application/vnd.google-apps.shortcut", parents: [parent], shortcutDetails: { targetId: target, targetMimeType: "image/jpeg" } });
const DRIVE = {
  folders: [folder("trip", "root"), folder("day", "trip"), folder("best", "root")],
  files: [photo("a", "trip"), photo("b", "trip"), photo("c", "trip"), photo("d", "day"), photo("e", "day"), shortcut("s", "a", "best")],
};
let feed = {}; // place -> answer or status
let start = "t1";
let during = null;
const asked = [];
globalThis.fetch = async (input) => {
  const url = new URL(input);
  if (url.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "t", expires_in: 3600 });
  if (url.pathname.endsWith("/startPageToken")) return Response.json({ startPageToken: start });
  if (url.pathname.endsWith("/changes")) {
    const place = url.searchParams.get("pageToken");
    asked.push(place);
    await during?.();
    const answer = feed[place] || { changes: [], newStartPageToken: place };
    return typeof answer === "number" ? new Response("no", { status: answer }) : Response.json(answer);
  }
  return Response.json({ files: url.searchParams.get("q").startsWith("mimeType=") ? DRIVE.folders : DRIVE.files });
};
const now = (file) => ({ fileId: file.id, file });
const trashed = (file, own = true) => now({ ...file, trashed: true, explicitlyTrashed: own });

const r2 = new Map();
let version = 0;
const MEDIA_BUCKET = {
  get: async (k) => { const o = r2.get(k); return o ? { etag: o.etag, body: o.text, json: async () => JSON.parse(o.text) } : null; },
  put: async (k, text, { onlyIf } = {}) => {
    if (onlyIf && r2.get(k)?.etag !== onlyIf.etagMatches) return null;
    const etag = `v${++version}`;
    r2.set(k, { text, etag });
    return { etag };
  },
  delete: async (keys) => { for (const k of [keys].flat()) r2.delete(k); },
};
const env = { GOOGLE_CLIENT_ID: "x", GOOGLE_CLIENT_SECRET: "x", GOOGLE_REFRESH_TOKEN: "x", MEDIA_BUCKET, KV: { get: async () => null, put: async () => {} } };
const call = async (path, method = "GET") => {
  const url = new URL(`https://x/api/library/${path}`);
  const r = await libraryApi(new Request(url, { method }), env, {}, url);
  return { status: r.status, ...(await r.json()) };
};
const follow = () => call("index/changes", "POST");
const state = (edit) => {
  const s = JSON.parse(r2.get("library/state.json").text);
  if (edit) r2.set("library/state.json", { text: JSON.stringify(edit(s)), etag: `v${++version}` });
  return s;
};
const later = () => state((s) => ({ ...s, askedAt: 0 })); // half a minute passes
const load = async ({ live, gone }) => buildIndex(await Promise.all(Array.from({ length: live.pages }, (_, n) => call(`index/${live.run}/${n}`))), [], new Set(gone));
const ids = (data) => data.all.map((f) => f.id).sort().join("");

assert.equal((await follow()).live, null, "nothing to follow before the first read");
const first = await call("index", "POST");
const before = await load(first);
assert.equal(ids(before), "abcde");
assert.deepEqual(before.files.find((f) => f.id === "a").albums, ["best"]);

// ---- Nothing changed ----
const quiet = await follow();
assert.deepEqual([quiet.live.pages, quiet.gone, asked], [first.live.pages, [], ["t1"]], "no page is added, from the place before the read");
assert.equal((await follow()).status, 200);
assert.equal(asked.length, 1, "a second tab does not ask again at once");
const press = () => call("index/changes?now=1", "POST");
await press();
assert.equal(asked.length, 1, "nor does a second press");
state((s) => ({ ...s, askedAt: Date.now() - 12_000 }));
await follow();
assert.equal(asked.length, 1, "the page itself waits half a minute");
await press();
assert.equal(asked.length, 2, "the Refresh button does not");
asked.length = 1;

// ---- Deleted, moved, renamed, copied, over two answers ----
feed = {
  t1: { nextPageToken: "t1b", changes: [trashed(photo("b", "trip")), now(photo("c", "trip", "first.jpg")), { fileId: "s", removed: true }, trashed({ id: "doc", mimeType: "text/plain" })] },
  t1b: { newStartPageToken: "t2", changes: [now(photo("c", "best")), now(photo("a", "trip", "sunset.jpg")), now(photo("d2", "best", "d.jpg", "d")), now(photo("n", "trip")), trashed(folder("day", "trip")), trashed(photo("e", "day"), false)] },
};
later();
const moved = await follow();
assert.deepEqual([moved.live.pages, moved.gone.sort()], [first.live.pages + 1, ["b", "day", "s"]], "one page more; a text file is not ours");
const after = await load(moved);
assert.equal(ids(after), "acd2n", "what is in a deleted folder goes with it");
assert.deepEqual(after.files.find((f) => f.id === "a").albums, [], "taken out of the album");
const found = changes(before, after);
const names = (rows) => rows.map((r) => (r.file || r.folder).id).join();
assert.deepEqual(Object.fromEntries(Object.entries(found).map(([k, rows]) => [k, names(rows)])), { deleted: "day,b", moved: "c", renamed: "a", copied: "d2", added: "n" });
assert.equal(amount(found.deleted), "1 folder and 3 files", "the two photos in the folder count, but have no line of their own");
assert.match(headline(found), /1 folder and 3 files deleted · 1 file moved · 1 file renamed/);
assert.equal(rowLine("moved", found.moved[0], before, after), "From trip to best");
assert.match(rowLine("copied", found.copied[0], before, after), /a copy of d\.jpg in trip \/ day/);
assert.equal(headline(changes(after, after)), "");

// ---- Put back in Drive ----
feed = { t2: { newStartPageToken: "t3", changes: [now(folder("day", "trip")), now(photo("b", "trip"))] } };
later();
assert.equal(ids(await load(await follow())), "abcdd2en", "the folder comes back with its photos");

// ---- Drive is busy, forgot our place, or answers while somebody else writes ----
feed = { t3: 429 };
later();
assert.deepEqual([(await follow()).code, state().live.since], ["slow", "t3"]);
assert.equal((await press()).waited, true, "Try again at once: Drive was not asked, and the answer says so");
feed = { t3: { newStartPageToken: "t4", changes: [now(photo("x", "trip"))] } };
later();
during = async () => { during = null; state((s) => ({ ...s, gone: { a: Date.now() } })); };
await follow();
assert.deepEqual([state().live.since, Object.keys(state().gone)], ["t3", ["a"]], "the other write stays, and the change is read again");
later();
assert.ok(ids(await load(await follow())).includes("x"));
feed = { t4: 410 };
later();
const nowhere = await follow();
assert.deepEqual([nowhere.read, nowhere.lost], [undefined, true], "no whole read right after a whole read, but it says so");
state((s) => ({ ...s, askedAt: 0, live: { ...s.live, at: 1 } }));
assert.equal((await follow()).read, true);

// ---- A whole read is on its way ----
state((s) => ({ ...s, askedAt: 0, next: { movedAt: Date.now() } }));
asked.length = 0;
await follow();
assert.equal(asked.length, 0, "it would stop the read");
state((s) => ({ ...s, next: null }));
start = "t9";
feed = { t9: { newStartPageToken: "t10", changes: [trashed(photo("a", "trip"))] } };
await call("index", "POST");
assert.equal(ids(await load(await follow())), "bcde", "a file deleted during the read is gone after it");
const { old } = await call("index");
assert.deepEqual([old.run, old.base < old.pages], [first.live.run, true]);
assert.match(headline(changes(await load({ live: { run: old.run, pages: old.base }, gone: [] }), after)), /1 file moved/, "what was followed during the day is still a change the next morning");
state((s) => ({ ...s, askedAt: 0, live: { ...s.live, since: undefined } }));
assert.equal((await follow()).read, true, "an index from before this existed is read again");
console.log("library-changes-test: ok");
