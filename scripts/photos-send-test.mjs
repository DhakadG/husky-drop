// A whole job "To Google Photos" against a small Drive and a small Google Photos:
// the Worker's routes, the ledger and the runner's upload. Nothing may go twice.
import assert from "node:assert/strict";
import { signPayload } from "../src/auth.js";
import { photosCallback } from "../src/photos-auth.js";
import { photoJobs, wakePhotoJobs } from "../src/photos-jobs.js";
import { recordOf } from "../src/photos-plan.js";
import { sender } from "./lib/photos-send.mjs";

const answer = (data, status = 200, headers = {}) => new Response(typeof data === "string" ? data : JSON.stringify(data), { status, headers });

// ---- R2, Drive and Google Photos ----
const shelf = new Map();
let version = 0;
const MEDIA_BUCKET = {
  get: async (k) => (shelf.has(k) ? { ...shelf.get(k), json: async () => JSON.parse(shelf.get(k).text) } : null),
  delete: async (k) => void shelf.delete(k),
  put: async (k, text, { onlyIf } = {}) => {
    const old = shelf.get(k);
    if (onlyIf && (onlyIf.etagMatches ? old?.etag !== onlyIf.etagMatches : old)) return null;
    shelf.set(k, { text, etag: String(++version) });
    return {};
  },
};
const env = {
  MEDIA_BUCKET, ADMIN_TOKEN: "test", ADMIN_EMAIL: "lena@example.com", GOOGLE_CLIENT_ID: "1-a", GOOGLE_CLIENT_SECRET: "test", GITHUB_TOKEN: "test",
  KV: { get: async (k) => (k === "gtoken" ? { tok: "drive", exp: Date.now() } : null), put: async () => {}, delete: async () => {} },
};
const bytesOf = (id) => Buffer.from(`${id}:`.repeat(40));
const drive = new Map(Array.from({ length: 30 }, (_, i) => [`f${i}`, { id: `f${i}`, name: i % 2 ? "DSC_1.jpg" : `P${i}.jpg`, mimeType: "image/jpeg", size: String(bytesOf(`f${i}`).length), md5Checksum: `sum${i}`, ownedByMe: true, description: i === 3 ? "Uploaded by Asha via Arukura (x)" : i === 4 ? "Uploaded by a@b.c via Arukura (x)" : "" }]));
drive.get("f7").trashed = true;

const photos = { albums: new Map(), items: new Map(), uploads: new Map(), starts: 0, dispatched: 0, next: 0, creating: 0 };
let trip = ""; // what goes wrong once
const once = (what) => trip === what && !(trip = "");
const id = (kind) => `${kind}${++photos.next}`;

const SCOPES = ["appendonly", "readonly.appcreateddata", "edit.appcreateddata"].map((s) => `https://www.googleapis.com/auth/photoslibrary.${s}`).join(" ");
function google(url, init, body) {
  if (url.pathname === "/v1/uploads") {
    const up = id("up");
    photos.starts += 1;
    photos.uploads.set(up, { size: Number(init.headers["x-goog-upload-raw-size"]), bytes: Buffer.alloc(0), open: true });
    return answer("", 200, { "x-goog-upload-url": `https://upload.example/${up}`, "x-goog-upload-chunk-granularity": "16" });
  }
  if (url.pathname === "/v1/albums" && init.method === "GET") return answer({ albums: [...photos.albums].map(([key, a]) => ({ id: key, title: a.title })) });
  if (url.pathname === "/v1/albums") {
    const key = id("album");
    photos.albums.set(key, { title: body.album.title, items: new Set() });
    return once("album lost") ? answer("", 502) : answer({ id: key });
  }
  if (url.pathname.endsWith(":batchCreate")) return create(body);
  if (url.pathname.endsWith(":search")) return answer({ mediaItems: [...photos.albums.get(body.albumId).items].map((key) => ({ id: key, filename: photos.items.get(key).name })) });
  return inAlbum(url, body);
}
function inAlbum(url, body) {
  if (url.pathname.startsWith("/v1/mediaItems/")) return photos.items.has(url.pathname.split("/").pop()) ? answer({ id: "x" }) : answer({}, 404);
  const [, key, act] = url.pathname.match(/^\/v1\/albums\/(\w+)(:\w+)?$/) || [];
  const album = photos.albums.get(key);
  if (!album) return answer({}, 404);
  if (!act) return answer({ id: key });
  if (!body.mediaItemIds.every((i) => photos.items.has(i) && !album.items.has(i))) return answer({}, 400);
  body.mediaItemIds.forEach((i) => album.items.add(i));
  return once("add lost") ? answer("", 502) : answer({});
}
function create({ albumId, newMediaItems }) {
  assert.equal(photos.creating++, 0, "one call at a time");
  queueMicrotask(() => (photos.creating = 0));
  if (once("busy")) return answer({}, 429);
  const album = photos.albums.get(albumId);
  if (!album) return answer({}, 404);
  const newMediaItemResults = newMediaItems.map(({ description, simpleMediaItem: { uploadToken, fileName } }) => {
    if (once("one refused")) return { uploadToken, status: { code: 3 } };
    const key = id("item");
    photos.items.set(key, { name: fileName, description, bytes: photos.uploads.get(uploadToken).bytes.toString() });
    album.items.add(key);
    return { uploadToken, mediaItem: { id: key } };
  });
  return once("answer lost") ? answer("", 503) : answer({ newMediaItemResults });
}
function upload(key, { headers, body }) {
  const up = photos.uploads.get(key);
  if (headers["x-goog-upload-command"] === "query") return answer("", 200, { "x-goog-upload-status": "active", "x-goog-upload-size-received": String(up.bytes.length) });
  assert.equal(Number(headers["x-goog-upload-offset"]), up.bytes.length, "each piece starts where the last one ended");
  up.bytes = Buffer.concat([up.bytes, body]);
  if (once("piece broken")) return answer("", 500);
  if (!headers["x-goog-upload-command"].includes("finalize")) return answer("");
  assert.equal(up.bytes.length, up.size);
  return answer(key);
}
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (url.host === "upload.example") return upload(url.pathname.slice(1), init);
  if (url.host === "photoslibrary.googleapis.com") return google(url, init, typeof init.body === "string" ? JSON.parse(init.body) : null);
  if (url.host === "api.github.com") return (photos.dispatched += 1), new Response(null, { status: 204 });
  if (url.pathname === "/tokeninfo") return answer({ aud: "1-a", email: "lena@example.com", email_verified: "true" });
  if (url.pathname === "/token") return answer({ id_token: "i", access_token: "t", refresh_token: "r", expires_in: 3600, scope: SCOPES });
  const file = drive.get(url.pathname.split("/").pop());
  return file ? answer(file) : answer("{}", 404);
};

// ---- The runner, with no waiting ----
const route = async (path, init = {}) => {
  if (path.includes("/images/source/")) {
    const [, from, to] = init.headers.range.match(/bytes=(\d+)-(\d+)/).map(Number);
    return new Response(bytesOf(path.split("/").pop()).subarray(from, to + 1), { status: 206 });
  }
  return photoJobs(new Request(`https://x${path}`, init), env, { waitUntil() {} }, path.split("/").slice(5));
};
const post = (path, body) => route(`/api/admin/photos/jobs${path}`, { method: "POST", body: JSON.stringify(body || {}) });
const job = async () => (await (await route("/api/admin/photos/jobs")).json()).jobs[0];
const { send, count } = sender({ api: route, wait: async () => {}, piece: 48, say() {} });

async function batch(name) {
  const next = await (await route(`/api/admin/photos/jobs/${name}/next`)).json();
  if (next.status !== "running") return next.status;
  const files = await Promise.all(next.files.map((f) => send(name, f)));
  return { place: next.place, run: count.run, asks: count.n, files };
}
async function run(name, tries = 12) {
  const ready = await batch(name);
  if (typeof ready === "string") return ready;
  const store = async (left) => ((await post(`/${name}/store`, ready)).status >= 429 && left ? store(left - 1) : null);
  await store(3);
  return tries ? run(name, tries - 1) : "too long";
}

await photosCallback(env, new URL(`https://x/api/admin/auth/callback?code=c&state=${await signPayload(env, { purpose: "photos", exp: Date.now() })}`));
const ids = [...drive.keys()];
const plan = (albums, folder = "trip") => ({ folder, name: "Trip", albums });
const two = plan([{ to: "", name: "Trip A", part: "one|a|", files: ids.slice(0, 25), folders: ["day1", "day2"], from: ids.slice(0, 25).map((_, i) => Number(i > 9)) }, { to: "", name: "Trip B", files: ids.slice(25) }]);
const now = async () => (await route("/api/admin/photos/jobs")).json();
const keyOf = async (name) => (await now()).albums.find((a) => a.name === name).key;
const went = async (name) => (await now()).went.filter((w) => w.name === name).map((w) => [w.folder, w.n, ...(w.gone ? ["gone"] : [])]);

const refusals = await Promise.all([{}, plan([]), { ...two, folder: "a/b" }, plan([{ to: "", name: "", files: ["f1"] }]), plan([{ key: "", name: "Before", files: ["f1"] }])].map((bad) => post("", bad)));
assert.ok(refusals.every((r) => r.status === 400));
assert.equal((await post("", two)).status, 200);
assert.equal((await post("", two)).status, 409, "one job at a time");
assert.equal(photos.dispatched, 1);

// ---- Everything that can go wrong once, in one job ----
const first = await job();
trip = "piece broken";
const ready = await batch(first.id);
trip = "album lost";
assert.equal((await post(`/${first.id}/store`, ready)).status, 502);
trip = "busy";
assert.equal((await post(`/${first.id}/store`, ready)).status, 429);
trip = "answer lost";
assert.equal((await post(`/${first.id}/store`, ready)).status, 502);
assert.equal(photos.items.size, 19, "made, but the Worker does not know");
assert.equal((await post(`/${first.id}/store`, ready)).status, 200);
assert.equal(photos.items.size, 19, "found in the album and not made again");
assert.equal((await post(`/${first.id}/store`, ready)).status, 409, "a batch counts once");
assert.equal(await run(first.id), "done");

const done = await job();
assert.deepEqual([done.sent, done.had, done.failed, done.fails], [29, 0, { gone: 1 }, [["f7", "gone"]]]);
assert.deepEqual([...photos.albums.values()].map((a) => [a.title, a.items.size]), [["Trip A", 24], ["Trip B", 5]], "the album of the lost answer was found again");
assert.deepEqual([...photos.items.values()].map((i) => i.bytes).sort(), ids.filter((f) => f !== "f7").map((f) => bytesOf(f).toString()).sort(), "every byte arrived, once");
assert.deepEqual([...photos.items.values()].filter((i) => i.description).map((i) => i.description), ["Photo taken by Asha"], "an address is nobody's name");

const wrong = ids.filter((f) => f !== "f7").filter((f) => {
  const { md5Checksum, size } = drive.get(f);
  return photos.items.get(JSON.parse(shelf.get(`library/photos/sent/${md5Checksum}-${size}`).text).item).bytes !== bytesOf(f).toString();
});
assert.deepEqual(wrong, [], "photos of one name were not mixed up when the answer was lost");

// ---- Again, and another album: what is there is not uploaded twice ----
assert.deepEqual([await went("Trip A"), await went("Trip B")], [[["day1", 9], ["day2", 15]], [["trip", 5]]], "which folder went where, also after a lost answer");
assert.deepEqual(Object.entries((await now()).last).map(([part, l]) => [part, l.album]), [["one|a|", await keyOf("Trip A")]], "where this part goes next time");
const { starts } = photos;
assert.equal((await post("", plan([{ to: "away|", name: "Trip A", files: ["f1"] }]))).status, 409, "an album that is not there is not guessed");
const again = plan([{ ...two.albums[0], to: await keyOf("Trip A"), name: "" }, { ...two.albums[1], to: await keyOf("Trip B") }]);
await post("", again);
assert.equal(await run((await job()).id), "done");
assert.deepEqual([(await job()).had, photos.starts, photos.albums.size, photos.items.size], [29, starts, 2, 29]);
assert.deepEqual([await went("Trip A"), (await now()).albums.map((a) => a.n).sort()], [[["day1", 9], ["day2", 15]], [24, 5]], "sent again counts once");

const [deleted] = photos.items.keys(); // by the owner, in Google Photos
photos.items.delete(deleted);
drive.set("new", { ...drive.get("f0"), id: "new", name: "New.jpg", md5Checksum: "sumnew", size: String(bytesOf("new").length) });
drive.set("bad", { ...drive.get("f0"), id: "bad", name: "Bad.jpg", md5Checksum: "sumbad", size: String(bytesOf("bad").length) });
await post("", plan([{ to: "", name: "Best", files: ["f0", "f1", "f2", "bad", "new"] }], "best"));
trip = "add lost";
assert.equal((await post(`/${(await job()).id}/store`, await batch((await job()).id))).status, 502);
assert.equal(await run((await job()).id), "done");
const best = await job();
assert.deepEqual([best.had, best.failed], [4, { deleted: 1 }], "what the owner deleted stays deleted, and the lost answer cost nothing");
assert.equal([...photos.albums.values()].at(-1).items.size, 4);

drive.set("odd", { ...drive.get("f0"), id: "odd", name: "Odd.jpg", md5Checksum: "sumodd", size: String(bytesOf("odd").length) });
await post("", plan([{ to: await keyOf("Best"), files: ["f1", "odd"] }], "best"));
trip = "one refused";
assert.equal(await run((await job()).id), "done");
assert.deepEqual([(await job()).sent, (await job()).had, (await job()).failed], [0, 1, { refused: 1 }]);

// ---- An answer lost in one album, then the same photo for another one ----
drive.set("late", { ...drive.get("new"), id: "late", name: "Late.jpg", md5Checksum: "sumlate", size: String(bytesOf("late").length) });
await post("", plan([{ to: "", name: "One", files: ["late"] }], "one"));
const one = (await job()).id;
trip = "answer lost";
await post(`/${one}/store`, await batch(one));
await post(`/${one}/stop`);
assert.equal((await job()).status, "stopped");
const before = photos.items.size;
await post("", plan([{ to: "", name: "Two", files: ["late"] }], "two"));
assert.equal(await run((await job()).id), "done");
assert.deepEqual([photos.items.size, (await job()).had, [...photos.albums.values()].at(-1).items.size], [before, 1, 1]);

// ---- An album that the owner deleted is made anew ----
photos.albums.delete([...photos.albums].find(([, a]) => a.title === "Two")[0]);
await post("", plan([{ to: await keyOf("Two"), files: ["late"] }], "two"));
assert.equal(await run((await job()).id), "done");
assert.deepEqual(await went("Two"), [["two", 1, "gone"], ["two", 1]], "what went into the old one is still known");
assert.equal([...photos.albums.values()].filter((a) => a.title === "Two").length, 1);

// ---- An album that the owner names: a new one, or one that is there ----
const books = () => JSON.parse(shelf.get("library/photos/jobs.json").text);
const older = books();
for (const a of Object.values(older.albums)) delete a.name; // as it was stored before
delete older.went;
shelf.set("library/photos/jobs.json", { text: JSON.stringify(older), etag: "old" });
assert.deepEqual((await now()).albums.map((a) => a.name).sort(), ["Best", "One", "Trip A", "Trip B", "Two"], "names of older albums come from their plans");
assert.deepEqual([await went("Trip A"), await went("Best")], [[["day1", 9], ["day2", 15]], [["best", 4]]], "and so does the record of what went where");
await post("", plan([{ to: await keyOf("Best"), files: ["f3"] }, { to: "", name: "Summer", files: ["f4"] }, { to: "", name: "summer", files: ["f4", "f5"] }], "elsewhere"));
assert.deepEqual([(await job()).albums, (await job()).total], [2, 3], "two new albums of one name are one");
assert.equal(await run((await job()).id), "done");
const holds = (title) => [...photos.albums.values()].filter((a) => a.title === title).map((a) => a.items.size);
assert.deepEqual([holds("Best"), holds("Summer")], [[5], [2]]);
await post("", plan([{ to: await keyOf("Summer"), files: ["f6"] }], "third"));
assert.equal(await run((await job()).id), "done");
assert.deepEqual([holds("Summer"), await went("Summer"), (await now()).albums[0].name], [[3], [["elsewhere", 2], ["third", 1]], "Summer"], "another folder adds to the same album, and it is offered first");
await post("", plan([{ to: "", name: "Summer", files: ["f6"] }], "third"));
assert.equal(await run((await job()).id), "done");
assert.deepEqual(holds("Summer"), [3, 1], "a new album is a new one, also with a name that is there");

// ---- The day's limit, and the night ----
const list = JSON.parse(shelf.get("library/photos/jobs.json").text);
list.asks.n = 9000;
list.jobs = list.jobs.slice(0, 1); // older jobs go, the record stays
shelf.set("library/photos/jobs.json", { text: JSON.stringify(list), etag: "x" });
assert.equal((await went("Trip A")).length, 2);
await post("", again);
assert.equal(await run((await job()).id), "waiting");
const { dispatched } = photos;
await wakePhotoJobs(env);
assert.deepEqual([(await job()).status, photos.dispatched], ["waiting", dispatched], "not on the same day");
const next = JSON.parse(shelf.get("library/photos/jobs.json").text);
next.asks.day = "yesterday";
shelf.set("library/photos/jobs.json", { text: JSON.stringify(next), etag: "y" });
await wakePhotoJobs(env);
assert.deepEqual([(await job()).status, photos.dispatched], ["running", dispatched + 1]);
assert.equal((await batch((await job()).id)).files.length, 20, "and it goes on");

// ---- Stop in the middle of a batch, and a day that ends in the middle of one ----
const inside = await job();
const half = await batch(inside.id);
const asked = async () => (await (await route("/api/admin/photos/jobs")).json()).asks;
await post(`/${inside.id}/stop`);
assert.equal((await post(`/${inside.id}/store`, half)).status, 409);
assert.deepEqual([(await job()).at, (await job()).failed], [inside.at, {}], "Continue takes the same files again");
drive.set("fresh", { ...drive.get("f0"), id: "fresh", name: "F.jpg", md5Checksum: "sumfresh", size: String(bytesOf("fresh").length) });
const unsent = { id: "fresh", key: "k", name: "F.jpg", mime: "image/jpeg", size: bytesOf("fresh").length };
await assert.rejects(send(inside.id, unsent), { code: "stopped" }, "not a failure of the file");
await post(`/${inside.id}/end`, { trouble: "stopped", run: count.run, asks: count.n });
const told = await asked();
await post(`/${inside.id}/end`, { trouble: "stopped", run: count.run, asks: count.n });
assert.equal(await asked(), told, "the same requests count once");
await post(`/${inside.id}/continue`);
const late = JSON.parse(shelf.get("library/photos/jobs.json").text);
late.asks.n = 9700;
shelf.set("library/photos/jobs.json", { text: JSON.stringify(late), etag: "z" });
await assert.rejects(send(inside.id, unsent), { code: "day" });
await post(`/${inside.id}/end`, { trouble: "day", run: count.run, asks: count.n });
assert.equal((await job()).status, "waiting");
await post(`/${inside.id}/stop`);
await wakePhotoJobs(env);
assert.equal((await job()).status, "stopped");
await post(`/${inside.id}/continue`);
await post(`/${(await job()).id}/end`, { trouble: "upload" });
assert.deepEqual([(await job()).status, (await job()).trouble], ["stopped", "upload"]);
assert.ok(!shelf.get("library/photos/jobs.json").text.includes("upload.example"));
// ---- The record of before: the key of an album said which folder it came from ----
const sub = "1".repeat(28);
const oldPlans = new Map([["new", [{ key: `trip|${sub}`, name: "Day", files: ["a", "b", "c"] }, { key: "trip|X-T5", name: "Cam", files: ["d"] }, { key: "=Best", name: "Best", files: ["e"] }]], ["old", [{ key: `trip|${sub}`, name: "Day", files: ["a", "z"] }]]]);
const oldJobs = [{ id: "new", folder: "trip", album: 1, at: 1, fails: [["b", "gone"]], movedAt: 9 }, { id: "old", folder: "trip", album: 1, at: 0, fails: [], movedAt: 5 }];
const all = recordOf({ jobs: oldJobs, albums: { [`trip|${sub}`]: { id: "1" }, "trip|X-T5": { id: "2" }, "=Best": { id: "3" } } }, oldPlans);
assert.deepEqual(Object.values(all).map((w) => [w.folder, w.name, w.n, w.at]), [[sub, "Day", 3, 9], ["trip", "Cam", 1, 9]], "each file once, only what really went");
console.log("photos-send-test: ok");
