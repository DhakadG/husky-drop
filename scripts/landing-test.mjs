// The landing page's search data must say what the page says, and the v3 legal pages must keep every
// sentence of the ones they replace.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (f) => readFile(new URL(`../public/${f}`, import.meta.url), "utf8");
const words = (s) => s.replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
const all = (html, re) => [...html.matchAll(re)].map((m) => words(m[1]));

const page = await read("landing-v3.html");
const [app, faq] = JSON.parse(page.match(/<script type="application\/ld\+json">(.*?)<\/script>/s)[1]);
assert.equal(app["@type"], "WebApplication");
assert.deepEqual(faq.mainEntity.map((q) => q.name), all(page, /<summary><h3>(.*?)<\/h3>/gs), "the questions in the search data");
assert.deepEqual(faq.mainEntity.map((q) => q.acceptedAnswer.text), all(page, /<\/summary><p>(.*?)<\/p>/gs), "the answers in the search data");
assert.equal(all(page, /<h1[^>]*>(.*?)<\/h1>/gs).length, 1);
const description = page.match(/name="description" content="(.*?)"/)[1];
assert.ok(description.length <= 160 && page.includes(`property="og:description" content="${description}"`), "one description, short enough to show whole");

const canonical = (html) => html.match(/rel="canonical" href="(.*?)"/)[1];
const map = all(await read("sitemap.xml"), /<loc>(.*?)<\/loc>/gs);
const legal = await Promise.all(["privacy", "terms"].map(async (kind) => [kind, await read(`${kind}.html`), await read(`${kind}-v3.html`)]));
for (const [kind, old, now] of legal) {
  const said = new Set(all(now, /<(?:p|li)>(.*?)<\/(?:p|li)>/gs));
  for (const text of all(old.split('class="legal-date"')[1], /<(?:p|li)>(.*?)<\/(?:p|li)>/gs)) assert.ok(said.has(text.replaceAll("LostHusky Drop", "Arukura")), `${kind}-v3.html misses: ${text.slice(0, 80)}`);
  for (const [, id] of now.matchAll(/<a href="#([^"]+)"/g)) assert.ok(now.includes(`<h2 id="${id}">`), `${kind}-v3.html: no part called ${id}`);
}
assert.deepEqual(map, [page, ...legal.map(([, , now]) => now)].map(canonical), "the sitemap lists the pages under their canonical addresses");
const scenes = new Set(all(await read("scenes-v3.svg"), /<symbol id="([^"]+)"/g));
for (const name of all(await read("landing-v3.html"), /scenes-v3\.svg#([\w-]+)/g)) assert.ok(scenes.has(name), `scenes-v3.svg has no ${name}`);
// A path that is also a file in public/ skips the Worker, and with it ?ui=3 and the security headers.
const first = JSON.parse((await read("../wrangler.jsonc")).replace(/^\s*\/\/.*$/gm, "").replace(/,(\s*[}\]])/g, "$1")).assets.run_worker_first;
for (const path of ["/", "/privacy", "/terms", "/admin"]) assert.ok(first.includes(path), `${path} must run the Worker first`);
console.log("landing-test: ok");
