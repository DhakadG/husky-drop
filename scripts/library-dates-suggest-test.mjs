// The date that is suggested for a photo without one, and what is sent to be written.
import assert from "node:assert/strict";
import { editsFor, fixed, fromField, lacks, neighbours, stateOf, suggester, toField, whole } from "../public/library-photos-suggest-v3.js";

const at = (day, hour = 9, minute = 0) => Date.UTC(2026, 8, day, hour, minute);
const file = (name, taken = 0, over = {}) => ({ id: name, name, mime: "image/jpeg", in: "trip", rev: `r${name}`, size: 1000, mine: 1, taken, when: at(28), at: at(28), added: at(28), cam: "A", ...over });
const all = [
  file("IMG_9.jpg", at(14, 9)), file("IMG_10.jpg"), file("IMG_11.jpg", at(14, 11)), file("IMG_12.jpg"), file("IMG_13.jpg", at(16)), file("IMG_14.jpg"),
  file("a.jpg", at(3, 8), { in: "day" }), file("b.jpg", at(3, 12), { in: "day" }), file("c.jpg", at(3, 18), { in: "day" }), file("scan.png", 0, { in: "day" }),
  file("alone.jpg", 0, { in: "empty" }),
];
const suggest = suggester({ all });
const of = (name, over = {}) => suggest(all.find((f) => f.name === name) || file(name, 0, { in: "empty", ...over }));
assert.deepEqual(of("IMG_10.jpg"), { at: at(14, 10), why: "Between IMG_9.jpg and IMG_11.jpg of that day" }, "names are ordered by number");
assert.equal(of("IMG_12.jpg").at, undefined, "neighbours of two days suggest nothing");
assert.match(of("IMG_12.jpg").hint, /14 Sept? 2026 and 16 Sept? 2026/);
assert.equal(of("IMG_14.jpg").at, undefined);
assert.deepEqual([of("scan.png").at, of("scan.png").why], [at(3, 12), "3 of 3 dated photos in this folder are from that day"]);
assert.deepEqual(of("alone.jpg"), {}, "the day of the last change is never suggested");

const named = (name) => (of(name).at ? toField(of(name).at) : "");
assert.equal(named("PXL_20260914_182011123.jpg"), "2026-09-14T18:20:11");
assert.equal(named("Screenshot 2026-09-14 at 18.20.11.png"), "2026-09-14T18:20:11");
assert.equal(named("IMG-20260502-WA0004.jpg"), "2026-05-02T12:00:00");
assert.match(of("IMG-20260502-WA0004.jpg").why, /sent on WhatsApp/);
assert.deepEqual(["IMG_20260231_101010.jpg", "2099-01-01.jpg", "120260914555.jpg", "DSC_2026.jpg"].map(named), ["", "", "", ""], "no such day, the future, a part of a number, a year");

// The camera and the files beside it.
const cams = [file("DSC_1.jpg", at(5), { cam: "X-T5" }), file("DSC_2.jpg", 0, { cam: "" }), file("DSC_3.jpg", at(6), { cam: "X-T5" }), file("IMG_1.jpg", at(7), { cam: "Pixel" }), file("scan.jpg", at(7), { cam: "" }), file("IMG-20260907-WA1.jpg", 0, { cam: "" })];
const camOf = (list, name) => suggester({ all: list })(list.find((f) => f.name === name)).cam;
assert.equal(camOf(cams, "DSC_2.jpg").like.cam, "X-T5", "photos of one series agree, whatever else is there");
assert.match(camOf(cams, "DSC_2.jpg").why, /^Same camera as 2 photos with a name like this/);
assert.equal(camOf(cams, "scan.jpg"), undefined, "two cameras in the folder say nothing");
assert.equal(camOf(cams.filter((f) => f.cam !== "Pixel"), "scan.jpg").like.cam, "X-T5");
assert.equal(camOf(cams.filter((f) => f.cam !== "Pixel"), "IMG-20260907-WA1.jpg"), undefined, "a picture from a messenger is of no camera here");
assert.equal(camOf(cams, "DSC_1.jpg"), undefined, "nothing is missing");
const bare = file("DSC_4.jpg", 0, { cam: "" }); // neighbours of two days, one camera
const half = suggester({ all: [...cams, bare] })(bare);
assert.deepEqual([half.at, half.cam.like.cam, whole(bare, half)], [undefined, "X-T5", false], "a camera alone is not taken in one go while the date is missing");
assert.equal(whole({ ...bare, taken: at(5) }, half), true);
assert.deepEqual([lacks(bare, { make: "F" }), lacks(bare, { make: "F", taken: "x" }), lacks({ ...bare, cam: "X" }, { make: "F" })], [true, false, true], "the date can still be filled in after the camera was written");
assert.deepEqual(neighbours({ all: cams }, cams[1], 3).map((f) => f.name), ["DSC_1.jpg", "DSC_3.jpg", "IMG_1.jpg"], "its own series first");
assert.deepEqual(neighbours({ all }, all.at(-1)), []);

assert.deepEqual(["2026-09-14T18:20", "2026-09-14T18:20:11", "", "2099-01-01T00:00"].map(fromField), ["2026-09-14T18:20:00", "2026-09-14T18:20:11", "", ""]);
assert.deepEqual([file("a.jpg"), file("a.heic"), file("a.webp"), file("v.mp4", 0, { mime: "video/mp4" }), file("a.jpg", 0, { size: 5e7 })].map((f) => !!fixed(f)), [false, false, true, true, true]);

const f = file("x.jpg");
const edit = { taken: "2026-09-14T18:20:11", job: "dt-1" };
const state = (over, one = f, set = edit) => stateOf(one, set, [{ id: "dt-1", status: "done", fails: [], ...over }]).state;
assert.deepEqual([stateOf(f).state, stateOf(f, edit).state, state({}), state({ status: "running" }), state({ status: "stopped" }), state({ fails: [["x.jpg", "special"]] })], ["none", "open", "written", "running", "open", "failed"]);
assert.equal(stateOf(file("x.jpg", at(1)), edit).state, "written");

const twins = [f, file("y", 0, { rev: f.rev }), file("theirs", 0, { rev: f.rev, mine: 0 }), file("other"), file("m1", 0, { rev: "m5" }), file("m2", 0, { rev: "m5" })];
const set = { "x.jpg": { ...edit, make: "" }, m1: { model: "X1" } };
assert.deepEqual(editsFor({ all: twins }, [f, twins[4]], set), [{ ids: ["x.jpg", "y"], taken: edit.taken }, { ids: ["m1"], model: "X1" }], "exact copies of the owner go along, and nothing that only looks the same");
console.log("library-dates-suggest-test: ok");
