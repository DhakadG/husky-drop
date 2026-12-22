// The owner's library: who may call it, what it asks Drive and what it shows.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { address, cardLine, clock, crumbs, explain, pairUp, route, summary, tileState } from "../public/library-data-v3.js";
import { libraryApi } from "../src/library.js";
import worker from "../src/worker.js";

// ---- The server, against a small fake Drive ----
const FOLDER = "application/vnd.google-apps.folder";
const DRIVE = {
  myroot: { id: "myroot", name: "My Drive", mimeType: FOLDER, ownedByMe: true },
  trip: { id: "trip", name: "Trip", mimeType: FOLDER, ownedByMe: true, parents: ["myroot"] },
  day: { id: "day", name: "Day 1", mimeType: FOLDER, ownedByMe: true, parents: ["trip"] },
  office: { id: "office", name: "Office", mimeType: FOLDER, ownedByMe: false, owners: [{ displayName: "Rahul" }] },
  office1: { id: "office1", name: "Day 1", mimeType: FOLDER, ownedByMe: false, parents: ["office"] },
  inner: { id: "inner", name: "Inner", mimeType: FOLDER, ownedByMe: false, parents: ["hidden"] },
  photo: { id: "photo", name: "a.jpg", mimeType: "image/jpeg", parents: ["day"], ownedByMe: true, md5Checksum: "abc", hasThumbnail: true, imageMediaMetadata: { width: 4000, height: 3000, rotation: 1 } },
  link: { id: "link", name: "Old laptop", mimeType: "application/vnd.google-apps.shortcut", parents: ["day"], ownedByMe: true, shortcutDetails: { targetId: "deleted", targetMimeType: FOLDER } },
  locked: { id: "locked", name: "Finance", mimeType: FOLDER, parents: ["day"], ownedByMe: false, owners: [{ displayName: "Rahul" }], capabilities: { canListChildren: false } },
  binned: { id: "binned", name: "Bin", mimeType: FOLDER, ownedByMe: true, trashed: true, parents: ["trip"] },
};
const asked = [];
let busy = false;
globalThis.fetch = async (input) => {
  const url = new URL(input);
  if (url.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "t", expires_in: 3600 });
  if (busy) return Response.json({ error: { errors: [{ reason: "userRateLimitExceeded" }] } }, { status: 403 });
  const id = url.pathname.split("/files/")[1];
  if (id) {
    const found = DRIVE[id === "root" ? "myroot" : id];
    return found ? Response.json(found) : new Response("not found", { status: 404 });
  }
  asked.push(url.searchParams);
  const q = url.searchParams.get("q");
  const parent = q.match(/^'([^']+)' in parents/)?.[1];
  if (parent && !DRIVE[parent === "root" ? "myroot" : parent]) return new Response("File not found", { status: 404 });
  return Response.json({ files: Object.values(DRIVE).filter((f) => f.parents?.[0] === parent), ...(url.searchParams.get("pageToken") ? {} : { nextPageToken: "p2" }) });
};
const env = { GOOGLE_CLIENT_ID: "x", GOOGLE_CLIENT_SECRET: "x", GOOGLE_REFRESH_TOKEN: "x", ADMIN_TOKEN: "owner", KV: { get: async (k) => (k === "previews:folder" ? "prev1" : null), put: async () => {} } };
const get = async (path, method = "GET") => {
  const url = new URL(`https://x/api/library/${path}`);
  const r = await libraryApi(new Request(url, { method }), env, {}, url);
  return { status: r.status, ...(await r.json()) };
};

const closed = await Promise.all(["list", "card?folder=day", "home", "thumb/photo/abc"].map((path) => worker.fetch(new Request(`https://x/api/library/${path}`), env, {})));
assert.deepEqual(closed.map((r) => r.status), [401, 401, 401, 401], "every route needs the owner");
const owned = await worker.fetch(new Request("https://x/api/library/list?folder=day", { headers: { authorization: "Bearer owner" } }), env, {});
assert.equal(owned.status, 200);
assert.equal((await get("list", "POST")).status, 404);

const day = await get("list?folder=day");
assert.deepEqual(day.folder.above, [{ id: "trip", name: "Trip" }], "My Drive itself is not repeated");
assert.equal(day.folder.top, "drive");
assert.deepEqual([day.files[0].w, day.files[0].h, day.files[0].rev], [3000, 4000, "abc"], "a turned photo is upright");
assert.deepEqual(day.folders.map((f) => [f.id, !!f.shortcut, !!f.locked, f.owner || ""]), [["deleted", true, false, ""], ["locked", false, true, "Rahul"]]);
assert.equal(day.next, "p2");
assert.equal((await get("list?folder=day&cursor=p2")).folder, undefined, "the trail is walked once, not for each page");

const inner = await get("list?folder=office1");
assert.deepEqual([inner.folder.top, inner.folder.above], ["shared", [{ id: "office", name: "Office" }]], "a folder shared directly keeps its name in the trail");
assert.deepEqual([(await get("list?folder=inner")).folder.top, (await get("list?folder=inner")).folder.above], ["shared", []], "a parent we may not see ends the trail");
assert.equal((await get("list?folder=root")).folder.id, "root");
assert.equal((await get("list?folder=myroot")).folder.id, "root");
const refused = await Promise.all(["nosuch", "binned", "photo"].map((id) => get(`list?folder=${id}`)));
assert.deepEqual(refused.map((r) => [r.status, r.code]), Array(3).fill([404, "access"]));
assert.equal((await get(`list?folder=${encodeURIComponent("a' or '1")}`)).status, 400, "an id cannot change the question");

await get("list?folder=recent");
assert.match(asked.at(-1).get("q"), /not 'prev1' in parents/, "our own preview videos are not the owner's");
await get("list?folder=day&order=size");
assert.equal(asked.at(-1).get("orderBy"), "folder,quotaBytesUsed desc");

DRIVE.prev1 = { ...DRIVE.locked, id: "prev1", name: "_previews" };
assert.ok(!JSON.stringify((await get("list?folder=day")).folders).includes("prev1"), "our own preview folder is not a folder of the owner");
delete DRIVE.prev1;

const card = await get("card?folder=day");
assert.deepEqual([card.count, card.more, card.cover], [3, true, { id: "photo", rev: "abc" }]);
assert.deepEqual([(await get("card?folder=deleted")).closed, (await get("card?folder=binned")).closed], [true, true]);
busy = true;
assert.deepEqual([(await get("list?folder=day")).status, (await get("card?folder=day")).status], [429, 429], "a busy Drive is not a closed folder");
busy = false;

// Browsing must not fill R2: the orphan sweep would only delete it again.
const puts = [];
globalThis.caches = { default: { match: async () => null, put: async () => {} } };
const drive = globalThis.fetch;
globalThis.fetch = async (input) => (new URL(input).hostname.startsWith("lh3") ? new Response("jpg", { headers: { "content-type": "image/jpeg" } }) : drive(input));
DRIVE.photo.thumbnailLink = "https://lh3.googleusercontent.com/x=s220";
const pictureUrl = new URL("https://x/api/library/thumb/photo/abc");
const picture = await libraryApi(new Request(pictureUrl), { ...env, MEDIA_BUCKET: { get: async () => null, put: async (key) => void puts.push(key) } }, {}, pictureUrl);
assert.equal(picture.status, 200);
assert.deepEqual(puts, []);
assert.match(picture.headers.get("cache-control"), /private/);
// "No picture" and "not now" are told apart: the page asks again only after the second.
globalThis.fetch = async (input) => (new URL(input).pathname.includes("/files/busy") ? new Response("no", { status: 429 }) : new URL(input).pathname.includes("/files/deleted") ? new Response("no", { status: 404 }) : drive(input));
const without = await Promise.all(["busy", "deleted"].map((id) => libraryApi(new Request("https://x/"), env, {}, new URL(`https://x/api/library/thumb/${id}/abc`))));
assert.deepEqual(without.map((r) => r.status), [503, 404]);

// ---- The page's own rules ----
const f = (name, over = {}) => ({ id: name, name, mime: "image/jpeg", in: "d", thumb: true, added: 0, ...over });
const [pair] = pairUp([f("DSC_1.JPG"), f("dsc_1.nef")]);
assert.equal(pair.raw.name, "dsc_1.nef");
// A shortcut has the id of its target, but it is an entry of its own.
assert.deepEqual(pairUp([f("a.jpg"), f("a.nef", { id: "x", self: "link" }), f("b.nef", { id: "x" })]).map((p) => p.name), ["a.jpg", "b.nef"]);
assert.equal(pairUp([f("a.jpg"), f("a.nef", { in: "other" })]).length, 2, "two folders, two photos");
assert.equal(pairUp([f("a.jpg", { id: "1" }), f("a.jpg", { id: "2" }), f("a.nef")]).length, 3, "no guess between two JPGs");
assert.equal(pairUp([...[f("a.jpg")], ...[f("a.nef")]]).length, 1, "halves from two pages meet");

const video = { mime: "video/mp4", thumb: false };
assert.equal(tileState(f("a.mp4", { ...video, added: Date.now() - 1000 })), "preparing");
assert.equal(tileState(f("a.mp4", video)), "none", "an old video is not being prepared");

const pdf = f("a.pdf", { mime: "application/pdf" });
const all = { folders: [{}], files: [f("a.jpg"), f("b.mp4", video), pdf], more: false };
assert.equal(summary(all), "1 folder · 1 photo · 1 video · 1 other file");
assert.equal(summary({ ...all, more: true }), "Showing the first 4 items", "no total while there is more");
assert.equal(summary({ folders: [], files: [f("a.jpg"), f("a.nef")], more: false }), "1 photo", "a pair is one photo");
assert.equal(summary({ folders: [], files: [], more: false }), "Empty folder");
assert.equal(summary({ folders: [{ shortcut: true }, { shortcut: true }], files: [], more: false }), "2 shortcuts");
assert.equal(summary({ folders: [], files: [pdf], more: false }), "No photos or videos · 1 file shown as a list");
assert.equal(explain([f("a.jpg")]), null);
assert.match(explain([f("a.psd", { thumb: false })]).text, /PSD/);

assert.equal(cardLine({ owner: "Rahul" }, { count: 1000, more: true }), "From Rahul · 1,000+ items");
assert.equal(cardLine({ shortcut: true }, { closed: true }), "Target deleted or not shared with you");
assert.equal(cardLine({}, null), "", "no count is not zero");
assert.deepEqual([clock(42_400), clock(3_725_000)], ["0:42", "1:02:05"]);
for (const id of ["root", "shared", "videos", "changes", "abc_-1"]) assert.equal(route(address(id)), id);
assert.equal(route("/library/nope"), "");
assert.deepEqual(crumbs({ id: "x", name: "X", top: "shared", above: [] }).map((c) => c.name), ["Shared with me", "X"]);

assert.deepEqual(crumbs({ id: "videos", name: "Videos" }), []);

const html = await fs.readFile("public/library-v3.html", "utf8");
const scripts = await Promise.all(["library-v3.js", "library-view-v3.js", "library-select-v3.js"].map((name) => fs.readFile(`public/${name}`, "utf8")));
for (const [, id] of scripts.join("").matchAll(/\$\("([a-z-]+)"\)/g)) assert.ok(html.includes(`id="${id}"`), `#${id} is missing`);
const noPicture = await Promise.all(["thumb/photo/abc/huge", "thumb/photo/..", "thumb/a%2Fb/abc"].map((path) => libraryApi(new Request("https://x/"), { GOOGLE_CLIENT_ID: "x" }, {}, new URL(`https://x/api/library/${path}`))));
assert.deepEqual(noPicture.map((r) => r.status), [404, 404, 404]);
console.log("library-test: ok");
