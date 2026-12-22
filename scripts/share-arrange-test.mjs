// Covers and orders of a share: what is stored, and what guests get.
import assert from "node:assert/strict";
import { byPlace, driveOrder, FILE_ORDER, needsAll } from "../public/share-order-v3.js";
import { arrangementFrom, chosenCovers } from "../src/share-arrange.js";
import { shareStatsPayload } from "../src/share-index.js";

// ---- What is stored ----
assert.deepEqual(arrangementFrom({ label: "x" }), {}, "an edit of something else leaves the arrangement alone");
assert.deepEqual(arrangementFrom({ covers: { root: "p1", "../x": "p2", day: { a: 1 } }, order: ["a", "a", 7, "b"], sort: "rm -rf" }), { covers: { root: "p1" }, order: ["a", "b"], sort: "" });
assert.deepEqual(arrangementFrom({ covers: null, order: "a", sort: "taken-old" }), { covers: {}, order: [], sort: "taken-old" });

// ---- Covers ----
const share = { slug: "trip", folderIds: ["root"], covers: { root: "deep", day: "gone", other: "notInShare" } };
const files = [{ id: "deep", f: "day", r: "r2", th: 1 }, { id: "plain", f: "day", r: "r3", th: 0 }];
assert.deepEqual([...chosenCovers(share, files)].map(([folder, f]) => [folder, f.id]), [["root", "deep"]], "a photo that left the share is no cover");
assert.equal(chosenCovers({ covers: { root: "plain" } }, files).size, 0, "a file without a picture is no cover");

const folder = (cover) => ({ files: 1, photos: 1, videos: 0, bytes: 1, oldest: 1, newest: 1, subfolders: [], cover });
const blobs = { "stats/trip.json": { folders: { root: folder(null), day: folder({ id: "auto", r: "r1", t: 1 }) } }, "stats/trip.files.json": { files } };
const reads = [];
const env = {
  SHARE_SIGNING_KEY: "test",
  KV: { get: async (key) => (key === "share-stats:trip" ? { r2Key: "stats/trip.json", complete: true } : null) },
  MEDIA_BUCKET: { get: async (key) => (reads.push(key), blobs[key] ? { json: async () => blobs[key] } : null) },
};
const covers = async (s) => Object.values((await shareStatsPayload(env, s)).folders).map((f) => f.cover);
const [chosen, automatic] = await covers(share);
assert.ok(chosen && automatic && chosen !== automatic, "the album takes the chosen photo, the day falls back to its newest one");
assert.equal((await covers({ ...share, covers: undefined }))[0], "");
assert.equal(reads.filter((key) => key.endsWith("files.json")).length, 1, "the list of files is read only for a share with covers");

// ---- Orders ----
const photo = (name, taken, at, added = 0) => ({ name, taken, at, added });
const day = 86400_000;
const list = [photo("b", 3 * day, 9 * day), photo("a", 1 * day, 8 * day), photo("c", 0, 2 * day)];
const sorted = (by) => [...list].sort(FILE_ORDER[by]).map((f) => f.name).join("");
assert.deepEqual([sorted("taken"), sorted("taken-old"), sorted("name")], ["bca", "acb", "abc"], "without a time taken, the time of the last change counts");
assert.deepEqual([needsAll("taken"), needsAll("added"), driveOrder("taken-old"), driveOrder("added"), driveOrder("custom")], [true, false, "old", "added", ""]);
assert.deepEqual([{ name: "new" }, { name: "z", pos: 0 }, { name: "a", pos: 1 }].sort(byPlace).map((f) => f.name), ["z", "a", "new"], "a new folder goes to the end");
console.log("share-arrange-test: ok");
