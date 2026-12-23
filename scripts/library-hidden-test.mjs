// What stays out of the timeline: whose rule wins, where it counts, and that the last visible copy stays visible.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { duplicates } from "../public/library-duplicates-data-v3.js";
import { hider, ruleFor, shoots, totals } from "../public/library-hidden-data-v3.js";
import { buildIndex, find, months, readAsk, withPeople } from "../public/library-search-data-v3.js";
import { versions } from "../public/library-versions-data-v3.js";
import { hiddenRules, setHidden } from "../src/library-hidden.js";

const dir = (id, up = "") => ({ id, name: id, in: up });
const folders = [dir("work"), dir("client", "work"), dir("best", "client"), dir("raw", "best"), dir("trip")];
const file = (id, up, more) => ({ id, name: `${id}.jpg`, mime: "image/jpeg", in: up, size: 10, rev: `r${id}`, added: 1, mine: 1, thumb: true, w: 40, h: 30, ...more });
const files = [file("w", "work"), file("c", "client"), file("b", "best"), file("r", "raw"), file("t", "trip"), file("loose", "")];
const indexOf = (rules, list = files) => ({ ...buildIndex([{ folders, files: list }], [], new Set(), rules), favs: new Set(["c", "t"]) });
const seen = (rules, ask = "") => find(indexOf(rules), readAsk(ask)).files.map((f) => f.id).sort().join();

// ---- Whose rule wins ----
assert.equal(seen(undefined), "b,c,loose,r,t,w", "no rules, nothing kept out");
assert.equal(seen({ folders: { work: "all" } }), "loose,t");
assert.equal(seen({ folders: { work: "all", best: "show" } }), "b,loose,r,t", "the nearest folder wins, for all below it");
assert.equal(seen({ folders: { work: "only" } }), "b,c,loose,r,t", "only what is right in the folder");
assert.equal(seen({ folders: { work: "all", client: "only" } }), "b,loose,r,t");
assert.equal(seen({ folders: { client: "all" }, files: { c: "show", t: "hide" } }), "c,loose,w", "a file's own rule wins");
const { byId } = indexOf();
assert.equal(hider(byId, { folders: { work: "all" } }).folder("raw"), "work", "and it says whose rule it was");
const work = { folders: { work: "all" } };
assert.deepEqual([ruleFor(byId, work, "client", true), ruleFor(byId, { folders: { client: "all" } }, "client", true), ruleFor(byId, work, "client", false)], ["show", "", "all"], "switching on needs a rule only below a folder that is off");
const loop = new Map([["a", { in: "b" }], ["b", { in: "a" }]]);
assert.equal(hider(loop, work).folder("a"), "", "folders in a circle end");

// ---- Where it counts ----
assert.equal(seen(work, "fav=1"), "t");
assert.equal(seen(work, "from=1970-01-01"), "loose,t", "filters browse, so they leave it out too");
assert.equal(seen(work, "q=client"), "b,c,r", "a typed search finds everything");
assert.equal(seen(work, "in=client"), "b,c,r", "and so does a named folder");
const all = find(indexOf(work), { ...readAsk(""), hid: "1" });
assert.deepEqual([find(indexOf(work), readAsk("")).out, all.files.length, all.out], [4, 6, 4], "the page can say how many, and show them");
const [person] = withPeople(indexOf(work), [{ id: "p", name: "P", files: ["c", "t"] }]).people;
assert.deepEqual([person.count, person.cover.id], [1, "t"]);
const pair = [file("a", "client", { name: "x.jpg" }), file("araw", "client", { name: "x.nef" })];
assert.equal(find(indexOf({ files: { a: "hide", araw: "hide" } }, pair), readAsk("")).out, 1, "a RAW and its JPG are one tile");

// ---- Copies: what shows in the timeline must not be the one that goes ----
const twins = [file("old", "client", { rev: "same", added: 1 }), file("new", "trip", { rev: "same", added: 9 })];
assert.deepEqual([undefined, work].map((rules) => duplicates(indexOf(rules, twins))[0].keep.id), ["old", "new"]);
const sizes = [file("big", "client", { name: "s.jpg", taken: 5, w: 4000, h: 3000 }), file("small", "trip", { name: "s.jpg", taken: 5, w: 400, h: 300 })];
assert.deepEqual([undefined, work].map((rules) => versions(indexOf(rules, sizes))[0].spare.length), [1, 0]);

// ---- What looks like a shoot ----
const many = (up, n, raw, days) => Array.from({ length: n }, (_, i) => file(`${up}${i}`, up, { name: `${up}${i}.${i < raw ? "nef" : "jpg"}`, taken: 1e12 + (i * days * 864e5) / n }));
const guess = (list, rules = {}) => {
  const index = indexOf(rules, list);
  return shoots(index, totals(index), rules).map((f) => f.id).join();
};
assert.equal(guess(many("raw", 120, 60, 1)), "work", "one line for the whole job, not one for each folder in it");
assert.deepEqual([guess(many("trip", 120, 60, 9)), guess(many("trip", 120, 10, 1)), guess(many("trip", 90, 90, 1))], ["", "", ""], "too long, too few RAW, too small");
assert.deepEqual([guess(many("trip", 120, 60, 1), { folders: { trip: "show" } }), guess(many("raw", 120, 60, 1), work)], ["", ""], "answered already");
assert.deepEqual([totals(indexOf({ folders: { client: "all" } })).get("work").n, totals(indexOf({ folders: { client: "all" } })).get("work").out], [4, 3]);

// ---- Each switch builds the index again, so dates must cost by day and not by photo ----
const { toLocaleDateString } = Date.prototype;
let dates = 0;
Date.prototype.toLocaleDateString = function (...args) {
  dates += 1;
  return toLocaleDateString.apply(this, args);
};
const days = Array.from({ length: 3000 }, (_, i) => file(`d${i}`, "trip", { taken: Date.UTC(2001, 2, 1 + (i % 5), i % 24) }));
months(indexOf(undefined, days).files);
Date.prototype.toLocaleDateString = toLocaleDateString;
assert.ok(dates <= 5 * 3, `3,000 photos of 5 days wrote ${dates} dates`);

// ---- Saving ----
let text = "";
const env = { MEDIA_BUCKET: { get: async () => (text ? { etag: "1", json: async () => JSON.parse(text) } : null), put: async (key, body) => !!(text = body) } };
const save = async (body) => {
  const r = await setHidden(new Request("https://x/", { method: "POST", body: JSON.stringify(body) }), env);
  return [r.status, await r.json()];
};
assert.deepEqual(await save({ folders: ["work", "work"], as: "all" }), [200, { folders: { work: "all" }, files: {} }]);
assert.deepEqual(await save({ files: ["a", "b"], as: "hide" }), [200, { folders: { work: "all" }, files: { a: "hide", b: "hide" } }]);
assert.deepEqual((await save({ folders: ["work"], as: "" }))[1], { folders: {}, files: { a: "hide", b: "hide" } });
for (const bad of [{ folders: ["work"], as: "hide" }, { files: ["a"], as: "all" }, { files: [], as: "hide" }, { files: ["a/b"], as: "hide" }, { folders: "work", as: "all" }, {}]) assert.equal((await save(bad))[0], 400, JSON.stringify(bad));
assert.deepEqual(await hiddenRules(env), { folders: {}, files: { a: "hide", b: "hide" } });

const [html, script] = await Promise.all(["public/library-v3.html", "public/library-hidden-v3.js"].map((f) => fs.readFile(f, "utf8")));
for (const [, id] of script.matchAll(/\$\("([a-z-]+)"\)/g)) assert.ok(html.includes(`id="${id}"`), `#${id} is missing`);
console.log("library-hidden-test: ok");
