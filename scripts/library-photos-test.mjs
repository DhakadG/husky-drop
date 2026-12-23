// What of a folder would go to Google Photos, in which album, and why the rest stays out.
import assert from "node:assert/strict";
import { albums, bytes, dateless, maybes, sortOut } from "../public/library-photos-data-v3.js";

const T = Date.UTC(2026, 4, 2);
const file = (id, folder, over = {}) => ({ id, name: `${id}.jpg`, mime: "image/jpeg", size: 1000 + id.length, rev: `c${id}`, in: folder, added: 5, at: T, taken: T, cam: "", w: 4000, h: 3000, dur: 0, mine: 1, hid: "", ...over });
const folders = [["trip", "Trip", "root"], ["asha", "Asha", "trip"], ["deep", "Day 1", "asha"], ["ben", "Ben", "trip"], ["else", "Elsewhere", "root"]].map(([id, name, up]) => ({ id, name, in: up }));
const all = [
  file("loose", "trip"),
  file("a1", "deep", { cam: "Phone A" }),
  file("copy", "trip", { rev: "ca1", size: 1002, added: 1 }), // older, but the one in a person's folder says more
  file("nosum1", "ben", { rev: "m1", size: 7 }), file("nosum2", "ben", { rev: "m1", size: 7 }),
  file("a2", "asha", { name: "A2.ARW" }), file("a2j", "asha", { name: "a2.jpg", taken: 0 }), file("alone", "asha", { name: "x.nef" }),
  file("job", "ben", { hid: "ben" }),
  file("art", "ben", { name: "cover.psd", mime: "image/vnd.adobe.photoshop" }),
  file("huge", "ben", { size: 300 * 1024 ** 2 }),
  file("big", "ben", { name: "big.mp4", mime: "video/mp4", size: 300 * 1024 ** 2, dur: 60_000, taken: 0 }),
  file("away", "else"), file("linked", "else"),
];
const data = { all, byId: new Map(folders.map((f) => [f.id, f])), links: [["linked", "asha", "s1"], ["gone", "asha", "s2"]] };
const { files, out, alone } = sortOut(data, "trip");
const ids = (list) => list.map((f) => f.id).sort();

assert.deepEqual(ids(files), ["a1", "a2j", "big", "linked", "loose", "nosum1", "nosum2"], "subfolders and shortcuts count, another folder does not");
assert.deepEqual(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, ids(v)])), { hidden: ["job"], raw: ["a2", "alone"], copies: ["copy"], kind: ["art"], large: ["huge"] });
assert.equal(alone, 1, "a RAW file with its JPEG is covered");
assert.equal(files.length + Object.values(out).flat().length, all.length - 1, "every file is counted once, only `away` is not in the folder");

const of = (by) => albums(data, "trip", files, by).map((a) => [a.name, a.files.length]);
assert.deepEqual(of("one"), [["Trip", 7]]);
assert.deepEqual(of("folder"), [["Asha", 3], ["Ben", 3], ["Trip", 1]], "loose files come last");
assert.deepEqual(of("camera"), [["Trip · Phone A", 1], ["Trip · other cameras", 6]]);
assert.deepEqual(ids(dateless(files)), ["a2j"], "Drive says nothing about the date of a video, so it is not counted");
assert.equal(bytes(files.slice(0, 0)), 0);

const some = [
  file("s", "x", { name: "Screenshot_2026.png" }), file("w", "x", { name: "IMG-20260502-WA0004.jpg", w: 900, h: 900 }),
  file("p", "x", { name: "IMG_1.HEIC" }), file("m", "x", { name: "IMG_1.MOV", mime: "video/quicktime", dur: 2800 }),
  file("v", "x", { name: "V.mp4", mime: "video/mp4", dur: 1500 }), file("t", "x", { w: 800, h: 600 }), file("ok", "x"),
];
assert.deepEqual(maybes(some).map((m) => [m.id, ids(m.files)]), [["screens", ["s"]], ["messages", ["w"]], ["live", ["m"]], ["short", ["v"]], ["small", ["t"]]], "each file is in one group");
assert.deepEqual(maybes([file("ok", "x")]), []);
console.log("library-photos-test: ok");
