// What of a folder would go to Google Photos, in which album, and why the rest stays out.
import assert from "node:assert/strict";
import { albums, bytes, dateless, elsewhere, lastAlbum, maybes, partOf, sortOut, sourceOf } from "../public/library-photos-data-v3.js";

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
const { files, out, alone, pairs } = sortOut(data, "trip");
const ids = (list) => list.map((f) => f.id).sort();

assert.deepEqual(ids(files), ["a1", "a2j", "big", "linked", "loose", "nosum1", "nosum2"], "subfolders and shortcuts count, another folder does not");
assert.deepEqual(Object.fromEntries(Object.entries(out).map(([k, v]) => [k, ids(v)])), { hidden: ["job"], raw: ["a2", "alone"], copies: ["copy"], kind: ["art"], large: ["huge"] });
assert.deepEqual(pairs.map((p) => [p.keep.id, ids(p.extra)]), [["a1", ["copy"]]], "it is known which file goes in place of a copy");
const swapped = sortOut(data, "trip", new Set(["copy"]));
assert.deepEqual([ids(swapped.out.copies), swapped.files.length], [["a1"], files.length], "the owner can send the other copy");
const theirs = { ...data, all: [file("x1", "deep", { rev: "same", size: 5, mine: 0 }), file("x2", "trip", { rev: "same", size: 5 })] };
assert.deepEqual(ids(sortOut(theirs, "trip").files), ["x2"], "the owner's own copy goes before one of somebody else");
const more = { ...data, all: [...all, file("far", "else", { rev: "ca1", size: 1002 }), file("farther", "else", { rev: "cloose", size: 1005, mine: 0 })] };
const pairsOf = (apart) => elsewhere(more, sortOut(more, "trip"), apart).map((p) => [p.keep.id, ids(p.extra)]);
assert.deepEqual([pairsOf(), pairsOf(new Set(["ca1-1002"]))], [[["a1", ["far"]]], []], "copies outside the folder: only the owner's, and none that are kept on purpose");
assert.equal(alone, 1, "a RAW file with its JPEG is covered");
assert.equal(files.length + Object.values(out).flat().length, all.length - 1, "every file is counted once, only `away` is not in the folder");

const of = (by) => albums(data, "trip", files, by).map((a) => [a.name, a.files.length]);
assert.deepEqual(of("one"), [["Trip", 7]]);
assert.deepEqual(of("folder"), [["Asha", 3], ["Ben", 3], ["Trip", 1]], "loose files come last");
assert.deepEqual(of("camera"), [["Trip · Phone A", 1], ["Trip · other cameras", 6]]);
assert.deepEqual(ids(dateless(files)), ["a2j"], "Drive says nothing about the date of a video, so it is not counted");
assert.equal(bytes(files.slice(0, 0)), 0);
// Several folders at once: also one inside another, each file once.
const two = ["ben", "deep", "asha"];
const both = sortOut(data, two);
assert.deepEqual([ids(both.files), ids(both.out.copies)], [["a1", "a2j", "big", "linked", "nosum1", "nosum2"], []]);
const over = (by, roots = two) => albums(data, roots, sortOut(data, roots).files, by).map((a) => [a.name, a.files.length, a.key]);
assert.deepEqual(over("folder"), [["Ben", 3, "ben"], ["Asha", 2, "asha"], ["Day 1", 1, "deep"]]);
assert.deepEqual(over("one"), [["Ben and 2 more", 6, ""]]);
assert.deepEqual(over("one", ["asha", "ben"]), [["Trip", 6, ""]], "folders of one trip are called after it");

// Where a folder goes next: where it went last.
const went = [{ folder: "asha", album: "k1", name: "Goa", at: 1 }, { folder: "asha", album: "k2", name: "Trip", at: 2 }, { folder: "asha", album: "", name: "Old", at: 3, gone: true }];
const next = (part, name, folders = ["asha"], last = {}) => lastAlbum({ went, last }, part, new Set(folders), name)?.album || "";
assert.equal(next("one|asha|", "Asha"), "", "an album that held only a piece, or more, is not guessed");
assert.deepEqual([next("one|asha|", "Goa"), next("one|ben|", "Goa", ["ben"]), next("one|asha|", "Old")], ["k1", "", ""], "before the parts were kept the name tells");
assert.equal(next("one|asha|", "Goa", ["asha"], { "one|asha|": { album: "k2", at: 5 } }), "k2", "what the owner chose last goes before the name");
assert.equal(partOf("folder", ["trip"], "asha"), partOf("one", ["asha"], ""), "a folder alone, or as a part of the trip");
assert.notEqual(partOf("folder", ["trip"], ""), partOf("one", ["trip"], ""), "the loose files are not the whole trip");
const many = Array.from({ length: 20 }, (_, i) => `${i}`.padStart(33, "x"));
assert.notEqual(partOf("camera", many, "Phone A"), partOf("camera", many, "Phone B"), "two cameras of many folders are two parts");
assert.notEqual(partOf("one", many, ""), partOf("one", many.with(-1, "z".repeat(33)), ""), "one other folder at the end is another part");
assert.equal(partOf("one", ["b", "a"], ""), partOf("one", ["a", "b"], ""));
assert.deepEqual(both.files.map((f) => sourceOf(f, two)).sort(), ["asha", "asha", "ben", "ben", "ben", "deep"]);
assert.deepEqual(files.filter((f) => !f.under).map((f) => sourceOf(f, ["trip"])), ["trip"]);

const some = [
  file("s", "x", { name: "Screenshot_2026.png" }), file("w", "x", { name: "IMG-20260502-WA0004.jpg", w: 900, h: 900 }),
  file("p", "x", { name: "IMG_1.HEIC" }), file("m", "x", { name: "IMG_1.MOV", mime: "video/quicktime", dur: 2800 }),
  file("v", "x", { name: "V.mp4", mime: "video/mp4", dur: 1500 }), file("t", "x", { w: 800, h: 600 }), file("ok", "x"),
];
assert.deepEqual(maybes(some).map((m) => [m.id, ids(m.files)]), [["screens", ["s"]], ["messages", ["w"]], ["live", ["m"]], ["small", ["t"]], ["short", ["v"]], ["nocam", ["ok", "p", "s", "t", "w"]]], "each file is in one group, and also under what it misses");
assert.deepEqual(maybes([file("ok", "x", { cam: "A" })]), []);
assert.deepEqual(maybes([file("old", "x", { taken: 0 }), file("v", "x", { mime: "video/mp4", taken: 0 })]).map((m) => [m.id, ids(m.files)]), [["nodate", ["old"]]], "a photo without a date is listed once, a video not at all");
console.log("library-photos-test: ok");
