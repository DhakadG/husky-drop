// The drop page (public/drop-v3.html) and its engine, drop.js.
// Guards: every element id the running modules look up exists in the page or
// is created by those modules, the page leaves out the court, and every v3
// icon the engine is redirected to exists in the Figma icon set.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { ICON3 } from "../public/drop-icons-v3.js";

const read = (f) => readFile(new URL(`../${f}`, import.meta.url), "utf8");

// Modules drop-v3.html loads (drop.js and its import graph minus the court,
// bench and batch, which drop.js skips on the v3 page).
// "Retry failed" leaves out what the guest canceled and what is in Drive already.
const engine = await readFile(new URL("../public/drop-queue.js", import.meta.url), "utf8");
assert.match(engine.match(/export function retryAll[\s\S]*?\n}\n/)[0], /if \(it\.state === "error" \|\| it\.state === "warning"\)/);
assert.match(engine.match(/function stopRest[\s\S]*?\n}\n/)[0], /q\.state === "queued" && !q\.uri/, "a half-sent file may finish after the link closed");
const RUNS = ["drop.js", "drop-render.js", "drop-queue.js", "drop-resume.js", "drop-live.js", "drop-report.js", "drop-utils.js", "drop-state.js", "drop-gate-v3.js", "link-theme-v3.js", "state-v3.js", "drop-up-v3.js", "drop-receipt-v3.js", "drop-eta.js", "drop-walk.js"];
const html = await read("public/drop-v3.html");
const pageIds = new Set([...html.matchAll(/\sid="([\w-]+)"/g)].map((m) => m[1]));
const sources = await Promise.all(RUNS.map(async (f) => [f, await read(`public/${f}`)]));
const created = new Set(sources.flatMap(([, s]) => [...s.matchAll(/id="([\w-]+)"/g)].map((m) => m[1])));
for (const [f, s] of sources) {
  for (const [, id] of s.matchAll(/(?:\$|getElementById)\("([\w-]+)"\)/g)) {
    assert.ok(pageIds.has(id) || created.has(id), `${f} looks up #${id}, which drop-v3.html does not have`);
  }
}

// Without the <b>, a guest who came back to an unfinished upload got a page whose buttons did nothing.
assert.match(html, /id="resume-banner">(?:(?!<\/div>)[\s\S])*<b>/, "the resume banner needs its <b> for the number of files");

assert.ok(!/drop-(court|bench|batch)/.test(html), "drop-v3.html must not load the court, bench or batch");
assert.match(html, /src="\/drop-trekker\.js"><\/script>[\s\S]*src="\/drop\.js"/, "the owner's upload sessions and failed files come from the trekker");
assert.doesNotMatch(await read("public/drop-trekker.js"), /"click"|clientX/, "the drop page does not record clicks");
assert.match(html, /<html lang="en" data-ui="3">/, "drop-v3.html must set data-ui=3 so drop.js takes the v3 paths");
assert.doesNotMatch(html, /id="zone"[^>]*(role|tabindex)=/, "the drop area holds buttons, so it is not one itself");

// v3 serves Figtree from /fonts; the page CSP must let it load.
assert.match(await read("src/util.js"), /"font-src 'self'/, "the CSP font-src must allow 'self' for /fonts/figtree");

const tokens = JSON.parse(await read("docs/v3/tokens-v3.json"));
const v3Icons = new Set(Array.isArray(tokens.icons) ? tokens.icons : Object.keys(tokens.icons));
for (const [from, to] of Object.entries(ICON3)) assert.ok(v3Icons.has(to), `drop-icons-v3.js maps ${from} to ${to}, which is not a v3 icon`);

console.log(`drop-v3 test: ok (${pageIds.size} page ids, ${Object.keys(ICON3).length} icon mappings)`);
