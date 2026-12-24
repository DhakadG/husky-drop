// The library uses the albums' player. It must not load the album page with it,
// and the owner's own files must never ask the guest endpoints for anything.
// The viewer is theirs as well, with the library's own bars around it.
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (name) => fs.readFileSync(new URL(`../public/${name}`, import.meta.url), "utf8");
const seen = new Set();
(function walk(name) {
  if (seen.has(name)) return;
  seen.add(name);
  for (const [, next] of read(name).matchAll(/(?:from |import\()"\.\/([\w-]+\.js)"/g)) walk(next);
})("library-v3.js");
assert.ok(seen.has("share-viewer-video.js") && seen.has("share-preview.js"), "the library lost the player");
assert.ok(!seen.has("share.js"), "the library loads the album page (share.js)");
const frame = read("library-frame-v3.js");
const asked = new Set([...seen].flatMap((name) => [...read(name).matchAll(/\bvs\.v3\??\.(\w+)/g)].map((m) => m[1])));
assert.ok(asked.size > 5, "the engine asks its frame for nothing: did the name change?");
for (const part of asked) assert.match(frame, new RegExp(`export (async )?(function|const) ${part}\\b|export \\{[^}]*\\b${part}\\b`), `the library's viewer lacks ${part}, which the engine uses`);
for (const does of ["mountStrip(", "mountTools(", "qualityMark(", "rotateCurrentMedia(90)", "ensureFull("]) assert.ok(frame.includes(does), `the library's viewer lost ${does}`);

const html = read("library-v3.html");
assert.ok(html.indexOf("/vendor/gsap.min.js") > 0 && html.indexOf("/vendor/gsap.min.js") < html.indexOf("/share-fx.js"), "share-fx.js looks for gsap once, when it loads");
assert.match(read("share-viewer.js"), /loadScript\("\/vendor\/swiper-bundle\.min\.js"/, "the filmstrip needs Swiper, and the viewer brings it");
for (const page of ["library-v3.css", "share-v3.css"]) assert.match(read(page), /\/viewer\.css/, `${page} has no filmstrip styles`);
assert.ok(html.indexOf("/share-fx.js") < html.indexOf("/library-v3.js"), "share-state.js needs share-fx.js before it");
for (const page of ["library-v3.html", "share-v3.css"]) assert.match(read(page), /\/player\.css/, `${page} has no player styles`);

const store = { getItem: () => null, setItem() {} };
Object.assign(globalThis, { location: { pathname: "/library" }, localStorage: store, sessionStorage: store, shareFx: { canHoverPreview: false, setScrubbing() {} }, matchMedia: () => ({ matches: false }) });
globalThis.window = globalThis;
const { playable, wholeFile } = await import("../public/library-player-v3.js");
const { inlineUrl, previewUrl, thumbUrl } = await import("../public/share-urls.js");
const { ensureFreshDownload } = await import("../public/share-download.js");
const { trackEvent } = await import("../public/share-beacon.js");
globalThis.fetch = () => assert.fail("a guest endpoint was asked");

const row = { id: "v 1", rev: "r1", name: "a.mov", mime: "video/quicktime", size: 5, w: 0, h: 0, thumb: false, pic: "Copy/c1", copy: "c1" };
const file = playable(row);
assert.equal(previewUrl(file), "/api/library/video/v%201/c1?inline=1");
assert.equal(inlineUrl(file), "/api/library/file/v%201?inline=1");
assert.equal(thumbUrl(file, "max"), "/api/library/thumb/Copy/c1/max");
assert.equal(await ensureFreshDownload(file, true), "/api/library/file/v%201", "a retry keeps the address");
for (let i = 0; i < 25; i++) trackEvent("view", "x");
const bare = playable({ ...row, pic: "", copy: "" });
assert.deepEqual([previewUrl(bare), thumbUrl(bare)], ["", ""], "without a copy the original plays");

// A small original without a copy is fetched whole; a large one, and one with a copy, never.
assert.ok(bare.whole && !file.whole && !playable({ ...row, copy: "", size: 13e6 }).whole && !playable({ ...row, copy: "", size: 0 }).whole);
let asks = 0;
const revoked = [];
Object.assign(URL, { createObjectURL: () => `blob:${asks}`, revokeObjectURL: (url) => revoked.push(url) });
globalThis.fetch = async (address, { signal }) => {
  asks += 1;
  await new Promise((done) => setTimeout(done, 5));
  signal.throwIfAborted();
  return { ok: address !== "/broken", blob: async () => ({}) };
};
const clip = wholeFile("/a");
assert.deepEqual([await clip.bring(), await wholeFile("/a").bring(), asks], ["blob:1", "blob:1", 1], "the second hover asked again");
clip.stop();
assert.equal(await clip.bring(), "blob:1", "leaving a loaded clip threw it away");
const left = wholeFile("/b");
const wait = assert.rejects(left.bring(), { name: "AbortError" });
left.stop();
await wait;
assert.equal(await left.bring(), "blob:3", "a clip that was left once never loads again");
assert.equal(await wholeFile("/broken").bring(), "", "a failure must fall back to the original");
const slow = Promise.all(Array.from({ length: 12 }, (_, i) => wholeFile(`/slow${i}`).bring()));
assert.deepEqual(revoked.filter((url) => url > "blob:4"), [], "a clip that still loads was thrown away");
await slow;
await Promise.all(Array.from({ length: 12 }, (_, i) => wholeFile(`/more${i}`).bring()));
await new Promise((done) => setTimeout(done, 5));
assert.deepEqual(revoked.slice(0, 2), ["blob:1", "blob:3"], "the oldest clips must leave the memory first");

const { clock } = await import("../public/library-data-v3.js");
assert.deepEqual([400, 1400, 65_000, 3_661_000].map(clock), ["0:01", "0:01", "1:05", "1:01:01"]);

// The length on a tile, and the line that stands for it on a narrow one.
const { writeLength } = await import("../public/share-utils.js");
const written = (ms) => {
  const el = { style: { setProperty: (name, value) => (el[name] = Number(value)) } };
  return writeLength(el, ms);
};
assert.deepEqual([400, 7000, 65_000, 9e6].map((ms) => written(ms).textContent), ["0:01", "0:07", "1:05", "2:30:00"]);
const lines = [400, 7000, 65_000, 3.6e6, 9e6].map((ms) => written(ms)["--len"]);
assert.ok(lines[0] === 0.2 && lines[1] < lines[2] && lines[2] < lines[3] && lines[3] === 1 && lines[4] === 1, `the line does not grow with the length: ${lines}`);
const marks = read("tile-marks-v3.css");
assert.match(marks, /max-width: 55px[\s\S]*is-length[^}]*font-size: 0/, "a narrow tile must show no digits: they would be cut off");
for (const page of ["library-v3.html", "share-v3.css"]) assert.match(read(page), /\/tile-marks-v3\.css/, `${page} has no tile marks`);
console.log("library-player-test: ok");
