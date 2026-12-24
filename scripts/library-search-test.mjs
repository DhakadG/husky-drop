// Search, filters and months over a small index.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { answer, understand } from "../public/library-ask-v3.js";
import { boxOf, fit, groups, isSpot, lines, scaleBar } from "../public/library-map-data-v3.js";
import { areaOf, askAddress, askName, buildIndex, chips, dateName, days, filterCount, find, folderLine, indexNote, months, onlyWords, onThisDay, readAsk, suggest, tally, thisMonth, writeAsk } from "../public/library-search-data-v3.js";

const at = (text) => Date.parse(`${text}Z`);
const photo = (id, parent, over = {}) => ({ id, name: `${id}.jpg`, mime: "image/jpeg", in: parent, ...over });
const pages = [
  { folders: [{ id: "trip", name: "Himachal trip 2026", in: "root" }, { id: "day", name: "Day 3 · Spiti", in: "trip" }, { id: "prev", name: "Made by the app", in: "root" }, { id: "prev2", name: "deep", in: "prev" }, { id: "arch", name: "_archive", in: "trip" }], files: [] },
  { folders: [], files: [
    photo("late", "day", { taken: at("2026-11-30T23:30:00"), cam: "Canon R5" }),
    photo("himalaya", "root", { taken: at("2024-03-02T10:00:00"), cam: "Sony ILCE-7M4" }),
    photo("webp", "prev2"), photo("old", "arch"),
    photo("DSC_1", "trip", { taken: at("2026-03-01T00:00:00") }), photo("raw", "trip", { name: "DSC_1.NEF", mime: "image/x-nikon-nef" }),
    { ...photo("clip", "trip", { taken: at("2026-03-05T10:00:00") }), name: "Zoë.mp4", mime: "video/mp4" },
  ] },
  { folders: [], files: [photo("late", "day", { taken: at("2026-11-30T23:30:00"), cam: "Canon R5" })] },
];
const index = buildIndex(pages, ["prev"]);
const ids = (search) => find(index, readAsk(search)).files.map((f) => f.id).join(" ");

assert.equal(ids(""), "late clip DSC_1 himalaya", "newest first, once each, without the app's own folders");
assert.equal(ids("q=himachal"), "late clip DSC_1", "a folder name finds what is in it");
assert.equal(ids("q=zoe"), "clip", "accents do not matter");
assert.equal(ids("q=november+spiti"), "late");
assert.equal(ids("q=himachal+zanskar"), "");
assert.equal(ids("from=2026-11-30&to=2026-11-30"), "late", "the last day counts whole");
assert.equal(ids("from=2026-12-01"), "");
assert.equal(ids("cam=Canon+R5&cam=Sony+ILCE-7M4"), "late himalaya");
assert.deepEqual([ids("type=raw"), ids("type=video"), ids("type=raw&type=video")], ["DSC_1", "clip", "clip DSC_1"]);
assert.deepEqual([ids("in=trip"), ids("in=day")], ["late clip DSC_1", "late"]);
assert.deepEqual(find(index, readAsk("q=himachal")).folders.map((f) => f.id), ["trip"]);
assert.deepEqual(find(index, readAsk("q=himachal&type=raw")).folders, [], "a filter on photos leaves folders out");
assert.deepEqual(index.cameras.sort(), ["Canon R5", "Sony ILCE-7M4"]);
assert.deepEqual(months(index.files).map((m) => m.name), ["November 2026", "March 2026", "March 2024"], "no shift to the next month");

// What is typed becomes filters. Thursday, 24 December 2026.
const asked = { ...index, people: [{ id: "s", name: "Sana", ids: new Set(["late", "clip"]) }, { id: "sk", name: "Sana Khan", ids: new Set() }, { id: "z", name: "Zoë", ids: new Set() }, { id: "z2", name: "zoe", ids: new Set() }] };
const NOW = new Date(2026, 11, 24, 12);
const means = (q) => { const a = understand(q, asked, NOW); return a && writeAsk(a); };
for (const [q, want] of Object.entries({
  "himachal": null, "canon r5": null, "march": null, "marina": null, "zoe": null, "31 june 2024 x": "q=31+x&from=2024-06-01&to=2024-06-30",
  "Videos of Sana last month": "from=2026-11-01&to=2026-11-30&type=video&who=s",
  "sana khan": "who=sk", "Spiti, photos with Sana": "q=Spiti&type=photo&who=s",
  "24 Dec 2024": "from=2024-12-24&to=2024-12-24", "december 24th, 2024": "from=2024-12-24&to=2024-12-24", "2024-13-01": null, "2024-02-29": "from=2024-02-29&to=2024-02-29",
  "feb 2024": "from=2024-02-01&to=2024-02-29", "2019 to 2021": "from=2019-01-01&to=2021-12-31", "2019-2021": "from=2019-01-01&to=2021-12-31",
  "before 2020": "to=2019-12-31", "since 2020 raw": "from=2020-01-01&type=raw", "today": "from=2026-12-24&to=2026-12-24", "yesterday": "from=2026-12-23&to=2026-12-23",
  "this week": "from=2026-12-21&to=2026-12-27", "last week": "from=2026-12-14&to=2026-12-20", "last year": "from=2025-01-01&to=2025-12-31",
  "past 7 days": "from=2026-12-18&to=2026-12-24", "my favourites in Goa": "q=Goa&fav=1",
})) assert.equal(means(q), want, q);
const enter = (q, base = "") => writeAsk(answer(q, asked, readAsk(base), NOW));
assert.equal(enter("sana videos"), "type=video&who=s");
assert.equal(enter("himachal trip 2026"), "q=himachal+trip+2026", "a folder of that name wins");
assert.equal(enter("sana 1999"), "from=1999-01-01&to=1999-12-31&who=s", "nothing either way: chips to take away");
assert.equal(enter("himalaya 2024 photos"), "q=himalaya&from=2024-01-01&to=2024-12-31&type=photo");
assert.equal(writeAsk(answer("clip 2019", { ...asked, files: [{ id: "x", name: "clip 2019.mp4", words: "clip 2019.mp4", when: at("2026-01-01"), albums: [] }], folders: [] }, readAsk(""), NOW)), "q=clip+2019", "a file of that name is found");
assert.equal(enter("sana march 2026", "cam=Canon+R5&from=2020-01-01"), "from=2026-03-01&to=2026-03-31&cam=Canon+R5&who=s");
assert.equal(enter("sana november 2026", "cam=Canon+R5&from=2020-01-01"), "from=2026-11-01&to=2026-11-30&cam=Canon+R5&who=s", "filters that were on stay on");

// The map: a box of the world, groups that open closer, and photos of one box.
const spot = (id, lat, lon) => ({ ...photo(id, "trip", { taken: at("2026-01-01") }), gps: [lat, lon] });
const spots = [spot("p1", 28.613, 77.229), spot("p2", 28.614, 77.229), spot("p3", 48.858, 2.294), spot("p4", -33.857, 151.215), spot("p5", -33.857, 151.215)];
const near = (a, b, by = 0.01) => a.every((n, i) => Math.abs(n - b[i]) < by);
assert.deepEqual(boxOf(spots), [-33.857, 2.294, 48.858, 151.215]);
for (const [w, h] of [[960, 500], [343, 340]]) {
  const world = fit(boxOf(spots), w, h);
  for (const f of spots) assert.ok(world.put(f.gps).every((n, i) => n > 50 && n < [w, h][i] - 50), "every photo is inside, with air");
  assert.ok(near([...world.put([world.seen[0], world.seen[1]]), ...world.put([world.seen[2], world.seen[3]])], [0, h, w, 0]), "the box of the picture is its corners");
  const made = groups(spots, world);
  assert.equal(made.reduce((n, g) => n + g.files.length, 0), 5, "nobody is lost");
  for (const a of made) for (const b of made) assert.ok(a === b || Math.hypot(a.x - b.x, a.y - b.y) >= 84, "groups do not cover each other");
  const one = fit(boxOf(spots.slice(3)), w, h);
  assert.ok(near(one.put(spots[3].gps), [w / 2, h / 2]) && Number.isFinite(one.size), "two photos of one place: in the middle, not endless");
  assert.equal(groups(spots.slice(3), one).length, 1);
  for (const v of [world, one]) assert.ok(lines(v).lats.length + lines(v).lons.length > 0 && lines(v).lons.length < 30, "some lines, not a wall");
  for (const v of [world, one]) assert.ok(scaleBar(v).width <= 120.001 && scaleBar(v).width > 40);
}
assert.deepEqual([isSpot(boxOf(spots.slice(0, 2))), isSpot(boxOf(spots))], [true, false]);
assert.equal(groups(spots, fit(boxOf(spots), 960, 500)).length, 3);
assert.equal(groups([spot("w", 0, 179.99), spot("e", 0, -179.99)], fit([0, -179.99, 0, 179.99], 960, 500)).length, 2, "both sides of the date line");
assert.deepEqual(["1,2,3,4", "3,2,1,4", "1,2,3", "1,2,3,x", "-91,0,0,0", "-33.857,2.294,48.858,151.215", "1,2,3,4.12345"].map(areaOf), ["1,2,3,4", "", "", "", "", "-33.857,2.294,48.858,151.215", ""]);
const world = buildIndex([{ folders: [{ id: "trip", name: "Trip", in: "root" }], files: [...spots, { ...photo("before", "trip"), gps: 1 }, photo("none", "trip")] }]);
const there = (search) => find(world, readAsk(search)).files.map((f) => f.id).sort().join(" ");
assert.equal(there("at=28.613,77.229,28.614,77.229"), "p1 p2", "the edges of the box count");
assert.equal(there("at=-90,-180,90,180"), "p1 p2 p3 p4 p5", "a place that is not known yet is nowhere");
assert.equal(chips(readAsk("at=1,2,3,4&type=raw"), world).at(-1).without.at, "");
assert.equal(writeAsk(onlyWords(readAsk("q=x&at=1,2,3,4&fav=1&in=trip"))), "q=x");

// On this day: the camera's date, never this year, a day without a date, or what is kept out.
const old = (id, taken, over = {}) => ({ ...photo(id, "trip"), taken: taken && at(taken), thumb: true, ...over });
const thatDay = (files, now, favs) => onThisDay({ files, favs }, now).map((y) => `${y.ago}|${y.name}|${y.date}|${y.cover.id}`);
assert.deepEqual(thatDay([
  old("a", "2024-12-24T23:59:00"), old("b", "2024-12-24T00:00:00"), old("v", "2025-12-24T12:00:00", { mime: "video/mp4" }), old("w", "2025-12-24T09:00:00"),
  old("now", "2026-12-24T09:00:00"), old("next", "2025-12-25T00:00:00"), old("hid", "2020-12-24T09:00:00", { hid: "trip" }), old("sent", 0, { when: at("2019-12-24T09:00:00"), at: at("2019-12-24T09:00:00") }),
], new Date(2026, 11, 24, 23, 30), new Set(["b"])), ["1 year ago|24 December 2025|2025-12-24|w", "2 years ago|24 December 2024|2024-12-24|b"]);
assert.deepEqual(thatDay([old("a", "2024-02-29T10:00:00")], new Date(2027, 1, 28)), []);

assert.deepEqual(days(index.files).map((d) => d.files.length).reduce((a, b) => a + b), index.files.length);
const shotAt = (id, when) => ({ id, when });
assert.deepEqual(days([shotAt("a", Date.UTC(2026, 9, 14, 23, 59)), shotAt("b", Date.UTC(2026, 9, 14)), shotAt("c", Date.UTC(2026, 9, 13, 23, 59)), shotAt("d", 0)]).map((d) => [d.name.replace(",", ""), d.files.length]), [["Wed 14 October 2026", 2], ["Tue 13 October 2026", 1], ["No date", 1]], "a day ends at midnight on the camera's clock");

const typed = suggest(index, "hima");
assert.deepEqual([typed.folders.length, typed.files.map((f) => f.id)], [1, ["himalaya"]]);

assert.deepEqual(readAsk("from=2026-13-45&type=nope&in=../x&q=%20a%20"), { q: "a", from: "", to: "", cam: [], type: [], who: [], fav: "", in: "", at: "" });
const ask = readAsk("q=Sana&from=2026-11-01&to=2026-11-30&cam=A&cam=B&type=raw&in=trip");
assert.deepEqual(readAsk(new URL(askAddress(ask), "https://x").search), ask);
assert.equal(filterCount(ask), 5);
assert.equal(askName(ask, index), "Sana, camera: A, camera: B, Nov 2026, RAW, Himachal trip 2026");
assert.deepEqual(chips(ask, index)[0].without.cam, ["B"]);
assert.equal(dateName({ from: "2024-01-01", to: "2024-12-31" }), "2024");
assert.equal(dateName({ from: "2024-02-01", to: "2024-02-29" }), "Feb 2024");
assert.equal(dateName({ from: "2024-02-03", to: "" }), "From 3 Feb 2024");
assert.equal(dateName({ from: "2024-02-03", to: "2024-02-04" }), "3 Feb 2024 – 4 Feb 2024");
assert.deepEqual(thisMonth(new Date(2026, 11, 22)), { from: "2026-12-01", to: "2026-12-31" });
assert.equal(tally(index.files), "3 photos · 1 video");
assert.equal(folderLine(index.files, index), "Himachal trip 2026 and 1 more folder");

const now = Date.now();
assert.equal(indexNote({ live: { at: now }, next: null }, "ready", now), null);
assert.match(indexNote({ live: { at: now - 3 * 86400_000 }, next: null }, "ready", now).text, /3 days ago/);
assert.match(indexNote({ live: null, next: { files: 1420, phase: "files" } }, "reading", now).text, /: 1,420 files\. Results grow/, "no total is made up");
assert.match(indexNote({ live: null, next: { files: 9, phase: "shared" } }, "ready", now).text, /Shared with me/);
assert.match(indexNote({ live: null, next: { files: 9, phase: "files" } }, "ready", now).text, /stopped after 9 files/);

const html = await fs.readFile("public/library-v3.html", "utf8");
const scripts = await Promise.all(["library-search-v3.js", "library-found-v3.js"].map((name) => fs.readFile(`public/${name}`, "utf8")));
for (const [, id] of scripts.join("").matchAll(/\$\("([a-z-]+)"\)/g)) assert.ok(html.includes(`id="${id}"`), `#${id} is missing`);
console.log("library-search-test: ok");
