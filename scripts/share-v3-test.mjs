// The v3 gallery page (public/share-v3.html) runs the same engine as
// share.html. Guards: every element id the engine looks up exists, share.js
// loads the v3 module only on the v3 page, and a gallery visitor never reads
// upload wording on a state page.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import { stateCopy, stateKind } from "../public/state-v3.js";

const read = (f) => readFile(new URL(`../${f}`, import.meta.url), "utf8");

const engine = (await readdir(new URL("../public/", import.meta.url))).filter((f) => /^share.*\.js$/.test(f));
const [html, v2, share, sprite, ...sources] = await Promise.all([
  read("public/share-v3.html"), read("public/share.html"), read("public/share.js"), read("public/icons-v3.svg"),
  ...engine.map((f) => read(`public/${f}`)),
]);
const ids = (s) => new Set([...s.matchAll(/\sid="([\w-]+)"/g)].map((m) => m[1]));
const pageIds = ids(html);
const v2Ids = ids(v2);
v2Ids.delete("gone"); // the v2 closed panel; showGone() in share-v3.js replaces it
for (const [i, source] of sources.entries()) {
  for (const [, id] of source.matchAll(/(?:\$|getElementById)\("([\w-]+)"\)/g)) {
    // share-v3.js runs only here; other modules may name an element they create.
    if (engine[i] === "share-v3.js" || v2Ids.has(id)) assert.ok(pageIds.has(id), `${engine[i]} looks up #${id}, which share-v3.html does not have`);
  }
}
assert.match(html, /<html lang="en" data-ui="3">/, "share-v3.html must set data-ui=3 so share.js takes the v3 paths");
assert.ok(!/from "\.\/(share-v3|state-v3)\.js"/.test(share), "share.js must load the v3 modules lazily: live v2 galleries share this file");

// Vendor sheets linked directly would be unlayered and beat style.css (broke the viewer toolbar).
assert.ok(!/href="\/vendor\/[^"]*\.css"/.test(html), "share-v3.html must not link vendor CSS directly");
const css = await read("public/share-v3.css");
for (const sheet of ["/vendor/photoswipe.css", "/vendor/swiper-bundle.min.css", "/style.css"]) {
  assert.ok(css.includes(`@import url("${sheet}") layer(v2);`), `share-v3.css must import ${sheet} into layer(v2)`);
}
// Live v2 galleries have always dropped the query string from history URLs.
assert.equal(share.split('location.pathname + (V3 ? location.search : "")').length - 1, 3, "three history URLs keep the query only under V3");
assert.ok(!/location\.pathname \+ location\.search/.test(share), "share.js must not keep the query string outside V3");

for (const [, icon] of [html, await read("public/share-v3.js")].join("\n").matchAll(/icons-v3\.svg#([\w-]+)"/g)) {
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
console.log(`share-v3 test: ok (${pageIds.size} page ids, ${engine.length} modules)`);
