// When the library's top bar leaves and comes back, which photo pairs share a tile, and with which icon.
import assert from "node:assert/strict";

const el = { classList: { toggle() {}, remove() {} }, addEventListener() {}, querySelector: () => null };
globalThis.document = { querySelector: () => el, getElementById: () => el };
const { barAway, SIZES } = await import("../public/library-bar-v3.js");
assert.equal(barAway(40, 0, 40, 900), false, "near the top it stays");
assert.equal(barAway(300, 280, 20, 900), true, "down: it leaves");
assert.equal(barAway(290, 300, -20, 900), false, "up: it is back");
assert.equal(barAway(305, 300, 5, 900), null, "a small move changes nothing");
assert.equal(barAway(5000, 0, 5000, 900), false, "a page that jumps to its old place keeps the bar");
assert.deepEqual(Object.keys(SIZES), ["XS", "S", "M", "L", "XL"]);

const { kindOf, pairUp } = await import("../public/library-data-v3.js");
const file = (name, more) => ({ in: "f", name, mime: "image/x", ...more });
const [a, b, c, ...rest] = pairUp([file("A.CR3"), file("A.jpg"), file("B.dng"), file("b.HEIC"), file("C.nef"), file("D.jpg"), file("D.heic"), file("D.dng")]);
assert.deepEqual([a.name, a.raw.name, b.name, b.raw.name, c.name], ["A.jpg", "A.CR3", "b.HEIC", "B.dng", "C.nef"]);
assert.equal(rest.length, 3, "three of one name: which two belong together would be a guess");
assert.deepEqual([a, b, c, rest[0]].map(kindOf), [["raw-jpg", "RAW + JPG"], ["raw-heic", "RAW + HEIC"], ["raw", "RAW"], null]);
console.log("library-bar-test: ok");
