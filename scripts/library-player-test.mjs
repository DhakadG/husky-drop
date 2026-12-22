// The library uses the albums' player. It must not load the album page with it,
// and the owner's own files must never ask the guest endpoints for anything.
import assert from "node:assert/strict";
import fs from "node:fs";

const read = (name) => fs.readFileSync(new URL(`../public/${name}`, import.meta.url), "utf8");
const seen = new Set();
(function walk(name) {
  if (seen.has(name)) return;
  seen.add(name);
  for (const [, next] of read(name).matchAll(/(?:from |import\()"\.\/([\w-]+\.js)"/g)) if (name !== "share-viewer.js" || next !== "share-viewer-v3.js") walk(next);
})("library-v3.js");
assert.ok(seen.has("share-viewer-video.js") && seen.has("share-preview.js"), "the library lost the player");
assert.ok(!seen.has("share.js"), "the library loads the album page (share.js)");

const html = read("library-v3.html");
assert.ok(html.indexOf("/share-fx.js") < html.indexOf("/library-v3.js"), "share-state.js needs share-fx.js before it");
for (const page of ["library-v3.html", "share.html", "share-v3.css"]) assert.match(read(page), /\/player\.css/, `${page} has no player styles`);

const store = { getItem: () => null, setItem() {} };
Object.assign(globalThis, { location: { pathname: "/library" }, localStorage: store, sessionStorage: store, shareFx: { canHoverPreview: false, setScrubbing() {} }, matchMedia: () => ({ matches: false }) });
globalThis.window = globalThis;
const { playable } = await import("../public/library-player-v3.js");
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
console.log("library-player-test: ok");
