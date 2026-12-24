// The gallery page (public/share-v3.html). Guards: every element id the engine
// looks up exists, share.js loads the v3 modules late, and a gallery visitor
// never reads upload wording on a state page.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import { stateCopy, stateKind } from "../public/state-v3.js";
import { judge, percent, totals } from "../public/share-zip-v3.js";
import { cannotPlay, itemUrl, pairLive, slideAfter, takenText, total, unseen, withClips } from "../public/share-viewer-parts-v3.js";
import { hintText, matchesName, nearestSize, updatedText } from "../public/share-tools-v3.js";

const read = (f) => readFile(new URL(`../${f}`, import.meta.url), "utf8");

const engine = (await readdir(new URL("../public/", import.meta.url))).filter((f) => /^share.*\.js$/.test(f));
const [html, share, sprite, ...sources] = await Promise.all([
  read("public/share-v3.html"), read("public/share.js"), read("public/icons-v3.svg"),
  ...engine.map((f) => read(`public/${f}`)),
]);
const ids = (s) => new Set([...s.matchAll(/\sid="([\w-]+)"/g)].map((m) => m[1]));
const pageIds = ids(html);
const made = new Set([...sources.join("\n").matchAll(/id="([\w-]+)"|\.id = "([\w-]+)"/g)].map((m) => m[1] || m[2]));
made.add("gone"); // the old closed panel, only on the old path of share.js; showGone() in share-v3.js replaces it
for (const [i, source] of sources.entries()) {
  for (const [, id] of source.matchAll(/(?:\$|getElementById)\("([\w-]+)"\)/g)) {
    assert.ok(pageIds.has(id) || made.has(id), `${engine[i]} looks up #${id}, which share-v3.html does not have`);
  }
}
assert.match(html, /<html lang="en" data-ui="3">/, "share-v3.html must set data-ui=3 so share.js takes the v3 paths");
assert.ok(!/from "\.\/(share-v3|share-tools-v3|share-zip-v3|share-viewer-v3|state-v3)\.js"/.test(share), "share.js picks its page module when it runs; the page names it up front, below");

// The dock is drawn with component classes: its sheet must be on the page.
assert.match(html, /href="\/v3-viewer\.css"/, "share-v3.html needs v3-viewer.css for the selection dock");

// Vendor sheets linked directly would be unlayered and beat style.css (broke the viewer toolbar). A preload applies nothing.
assert.ok(!/rel="stylesheet" href="\/vendor\//.test(html), "share-v3.html must not link vendor CSS directly");
const css = await read("public/share-v3.css");

// The page names its modules and the sheets behind share-v3.css, so that they load side by side and not layer by layer.
const text = new Map(engine.map((f, i) => [f, sources[i]]));
const names = (re) => [...html.matchAll(re)].map((m) => m[1]).sort();
function graph(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  const source = text.get(file) ?? readFileSync(new URL(`../public/${file}`, import.meta.url), "utf8");
  for (const [, name] of source.matchAll(/^(?:(?:import|export)\b[^;]*?\bfrom |import )"\.\/([^"]+)";/gm)) graph(name, seen);
  return seen;
}
assert.deepEqual(names(/<link rel="modulepreload" href="\/([^"]+)"/g), [...graph("share-v3.js", graph("share.js"))].sort(), "share-v3.html names each module once in a modulepreload");
assert.deepEqual(names(/<link rel="preload" as="style" href="([^"]+)"/g), [...css.matchAll(/@import url\("([^"]+)"\)/g)].map((m) => m[1]).sort(), "share-v3.html names each sheet that share-v3.css imports");
for (const sheet of ["/vendor/photoswipe.css", "/vendor/swiper-bundle.min.css", "/style.css"]) {
  assert.ok(css.includes(`@import url("${sheet}") layer(v2);`), `share-v3.css must import ${sheet} into layer(v2)`);
}
assert.equal(share.split('location.pathname + (V3 ? location.search : "")').length - 1, 3, "three history URLs keep the query only under V3");
assert.ok(!/location\.pathname \+ location\.search/.test(share), "share.js must not keep the query string outside V3");

const v3Sources = sources.filter((_, i) => /-v3\.js$/.test(engine[i]));
for (const [, a, b] of [html, ...v3Sources].join("\n").matchAll(/icons-v3\.svg#([\w-]+)"|\bi3\("([\w-]+)"/g)) {
  const icon = a || b;
  assert.ok(sprite.includes(`id="${icon}"`), `icon ${icon} is not in icons-v3.svg`);
}

const link = { label: "Himachal trip 2026", ownerName: "Lena", expiresAt: Date.UTC(2026, 0, 3, 12) };
for (const [state, kind] of [["expired", "expired"], ["archived", "closed"], ["paused", "paused"], ["active", ""]]) {
  assert.equal(stateKind(200, { ...link, state }), kind, `a share in state ${state}`);
}
for (const kind of ["notfound", "expired", "closed", "paused", "banned", "offline", "error"]) {
  for (const who of [link, null]) {
    const c = stateCopy(kind, who, 60, true);
    assert.ok(c.title && c.body && c.action, `${kind} has copy`);
    assert.ok(!/upload|sent|send|collect|undefined/i.test(`${c.title} ${c.body}`.replace("sent it", "")), `${kind} talks about uploads: ${c.body}`);
  }
}
assert.equal(hintText("tent", 7, 7), "7 matches");
assert.equal(hintText("tent", 1, 1), "1 match");
assert.equal(hintText("sunset", 0, 0), "No matches for “sunset”");
assert.equal(hintText("a b", 340, 200), "200 of 340 matches");
assert.equal(hintText("tent", 3, 3, true), "3 matches in this folder");
const now = new Date(2026, 2, 20, 9).getTime();
const ago = (days, hour = 9) => updatedText(new Date(2026, 2, 20 - days, hour).getTime(), now);
assert.deepEqual([ago(0), ago(1, 23), ago(2), ago(29), ago(17 + 20)], ["updated today", "updated yesterday", "updated 2 days ago", "updated 29 days ago", "updated 11 Feb"]);
assert.equal(updatedText(new Date(2026, 2, 3).getTime(), new Date(2026, 4, 1).getTime()), "updated 3 Mar");
assert.deepEqual([1, 3.75, 4, 5, 6, 6.25, 9].map(nearestSize), [3, 3, 5, 5, 5, 7, 7]);
assert.ok(matchesName("Tent 2.JPG", "  tent  jpg") && !matchesName("Landscape.png", "tent"));

// ---- ZIP job: every way a status answer can end it ----
const fresh = (extra) => ({ seen: false, sent: 0, total: 0, at: 0, ...extra });
const min = 60000;
let job = fresh();
assert.equal(judge(job, { state: "waiting" }, min), "waiting");
assert.equal(judge(job, null, min), "waiting", "one missed answer is not the end");
assert.equal(judge(job, { state: "waiting" }, 3 * min), "failed", "the browser never asked for the file");
assert.equal(judge(job, { state: "running", sent: 64, total: 100 }, 3 * min), "running");
assert.deepEqual([job.seen, percent(job)], [true, 64]);
assert.equal(judge(job, { state: "running", sent: 64, total: 100 }, 4 * min), "running", "a pause is allowed");
assert.equal(judge(job, { state: "running", sent: 64, total: 100 }, 9 * min), "lost", "no progress for five minutes");
assert.equal(judge(job, null, 9 * min), "lost");
assert.equal(judge(job, { state: "waiting" }, 4 * min), "lost", "the status was evicted");
assert.equal(judge(fresh(), { state: "gone" }, 0), "lost");
assert.deepEqual(["done", "short", "failed", "cancelled"].map((state) => judge(fresh(), { state }, 0)), ["done", "short", "failed", "failed"]);
assert.equal(percent(fresh()), 0, "no division by zero");
const pickedFiles = new Map([["a", { size: 5 }], ["b", { size: 7 }]]);
assert.deepEqual(totals({ all: false }, pickedFiles), { n: 2, bytes: 12 });
assert.deepEqual(totals({ all: true, except: pickedFiles }, new Map(), { files: 232, bytes: 100 }), { n: 230, bytes: 88 });

// The viewer's address keeps ?ui=3 and the folder, and closing takes only the item away.
const album = "https://x.test/s/a?ui=3#d1";
assert.equal(itemUrl(album, "f 1"), "https://x.test/s/a?ui=3&item=f+1#d1");
assert.equal(itemUrl(itemUrl(album, "f1")), album);
assert.equal(itemUrl("https://x.test/s/a?ui=3", "f1", ["d1", "d2"]), "https://x.test/s/a?ui=3&item=f1#d1/d2", "a search result links to its own folder");
assert.equal(total(200, [{ nextPageToken: "p" }], { images: 214, videos: 18 }), 232);
assert.equal(total(26, [{ nextPageToken: "" }], { images: 214, videos: 18 }), 26, "a filtered or whole list counts itself");
assert.match(takenText("2026:12:12 18:04:00"), /2026/);
assert.equal(takenText("0000:00:00 00:00:00"), "");
assert.equal(cannotPlay("codec", NaN, true), true);
// Live Photos: only a short clip with the photo's name, place and day is hidden.
const at = Date.UTC(2026, 11, 1);
const shot = (name, more) => ({ id: name, name, at, dur: 0, size: 1, ...more });
const live = [shot("IMG_1.HEIC"), shot("img_1.mov", { dur: 2800 }), shot("IMG_2.MOV", { dur: 2800 }), shot("IMG_3.HEIC"), shot("IMG_3.MOV", { dur: 42_000 }),
  shot("IMG_4.JPG"), shot("IMG_4.MOV", { dur: 3000, at: at + 9 * 86_400_000 }), shot("IMG_5.JPG", { path: ["a"] }), shot("IMG_5.MOV", { dur: 3000, path: ["b"] }), shot("IMG_6.JPG"), shot("IMG_6.MOV")];
assert.deepEqual(live.filter((f) => !pairLive(live).includes(f)).map((f) => f.name), ["img_1.mov"]);
assert.deepEqual(withClips(live.slice(0, 1)).map((f) => f.name), ["IMG_1.HEIC", "img_1.mov"], "a download has both files");
assert.equal(withClips([live[1], live[0]]).length, 2, "a clip picked before its photo arrived goes once");
assert.equal(live[0]._clip._still, live[0]);
assert.equal(pairLive(live.slice(0, 1)).length, 1);
assert.equal(live[0]._clip, null, "pairs are found again for each listing");
// The slideshow ends only when no page is left to read.
const last = { at: 199, by: 1, length: 200, unread: false, loop: false };
assert.equal(slideAfter({ ...last, at: 3 }), 4);
assert.equal(slideAfter({ ...last, at: 0, by: -1 }), 0);
assert.equal(slideAfter(last), "end");
assert.equal(slideAfter({ ...last, loop: true }), 0);
assert.equal(slideAfter({ ...last, unread: true, loop: true }), "more", "a loop starts over only after the whole folder");
assert.deepEqual(unseen(["a", "b"], ["b", "c", "a", "d"]), ["c", "d"]);
assert.equal(cannotPlay("codec", NaN, false), false, "a refused download is not a format problem");
assert.equal(cannotPlay("network", 42, true), false, "a video that was playing lost its connection");
assert.equal(cannotPlay("network", NaN, true), false, "a stream that broke before its length arrived can be retried");
assert.match(share, /^if \(V3\) host\.frame = \(\) => import\("\.\/share-viewer-v3\.js"\);/m, "v2 keeps its own viewer chrome");
// v3 shipped without the old viewer's tools once. Each has its place in the Tools panel, and no key is switched off.
const toolsV3 = sources[engine.indexOf("share-viewer-tools-v3.js")];
for (const does of ["rotateCurrentMedia(-90)", "rotateCurrentMedia(90)", "resetCurrentRotation", "jump(-10)", "jump(10)", "toggleFilmstrip", "applyStripScale", "toggleViewerMotion", "VIEWER_MOTION_LABELS", "toggleViewerFullscreen", "keysHere"]) assert.ok(toolsV3.includes(does), `the v3 viewer lost ${does}`);
assert.doesNotMatch(sources[engine.indexOf("share-viewer-v3.js")], /^\s+(\w|"."): null/m, "a shortcut of the viewer is off in v3");

const { nextVisit } = await import("../public/share-viewer-parts-v3.js");
const HOUR = 3_600_000;
const first = nextVisit(null, 10 * HOUR);
assert.deepEqual(first, { base: 0, seen: 10 * HOUR, at: 10 * HOUR }, "nothing is new on a first visit");
const reload = nextVisit(first, 10.2 * HOUR);
assert.deepEqual([reload.base, reload.seen], [0, 10 * HOUR], "a reload is the same visit");
const back = nextVisit(reload, 20 * HOUR);
assert.deepEqual([back.base, back.seen], [10 * HOUR, 20 * HOUR]);
assert.equal(nextVisit(back, 20.4 * HOUR).base, 10 * HOUR, "and keeps what was new");
console.log(`share-v3 test: ok (${pageIds.size} page ids, ${engine.length} modules)`);
