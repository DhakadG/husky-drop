// Search, filters and months over a small index.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { askAddress, askName, buildIndex, chips, dateName, days, filterCount, find, folderLine, indexNote, months, onThisDay, readAsk, suggest, tally, thisMonth } from "../public/library-search-data-v3.js";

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
assert.deepEqual([typed.folders.length, typed.files.map((f) => f.id), typed.total], [1, ["himalaya"], 5]);

assert.deepEqual(readAsk("from=2026-13-45&type=nope&in=../x&q=%20a%20"), { q: "a", from: "", to: "", cam: [], type: [], who: [], fav: "", in: "" });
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
