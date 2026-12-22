// The v3 admin's numbers and sentences (public/admin-data-v3.js), and that its page is wired up.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

globalThis.fmtBytes = (b) => `${b} B`; // public.js provides it in the page
const { activity, daily, failedJobs, liveRow, mergeLive, monthToDate } = await import("../public/admin-data-v3.js");
const at = (s) => Date.parse(`${s}T12:00:00Z`);

// Month to date compares the same number of days, and January looks at December.
const rows = [{ day: "2026-11-02", bytes: 100, files: 1 }, { day: "2026-11-20", bytes: 900, files: 9 }, { day: "2026-12-01", bytes: 50, files: 2 }, { day: "2026-12-03", bytes: 100, files: 3 }];
assert.deepEqual(monthToDate(rows, at("2026-12-03")), { bytes: 150, change: 50, name: "Nov" });
assert.deepEqual(monthToDate(rows, at("2027-01-02")), { bytes: 0, change: -100, name: "Dec" });
assert.equal(monthToDate([], at("2026-12-03")).change, null, "nothing to compare with");
// Quiet days count as 0 and the range ends today.
assert.deepEqual(daily(rows, "files", 3, at("2026-12-03")).map((p) => p.v), [2, 0, 3]);

let live = mergeLive([], { type: "snapshot", active: [{ id: "a", lastSeen: 1 }, { id: "b", lastSeen: 2 }] });
live = mergeLive(live, { type: "patch", updated: [{ id: "a", lastSeen: 9, pct: 50 }, { id: "c", lastSeen: 5 }], removed: ["b"] });
assert.deepEqual(live.map((x) => x.id), ["a", "c"], "patch updates, adds and removes, newest first");
assert.equal(mergeLive(live, { type: "previews:live" }), live, "other messages leave the list alone");

const row = { state: "uploading", done: 28, count: 40, sent: 7, speed: 3, eta: 180, lastSeen: 1 };
assert.deepEqual(liveRow(row), { status: "28 of 40 · 7 B · 3 min left", pill: "3 B/s", stale: false });
assert.equal(liveRow({ ...row, state: "stale" }, 121_000).status, "No update for 2 min · 28 of 40");
assert.equal(liveRow(row, 0, true).status, "Paused until Drive reconnects · 28 of 40");
assert.equal(liveRow({ ...row, paused: true }).pill, "Paused");

const said = activity([{ t: "share-clicks" }, { t: "share-open", s: "w", u: "Rahul", at: 3 }, { t: "share-open", s: "w", u: "Rahul", at: 2 }, { t: "sessionclose", l: "Trip", n: 1, at: 1 }], new Map([["w", "Wedding"]]));
assert.deepEqual(said.map((e) => [e.text, e.times]), [["Rahul viewed Wedding", 2], ["A guest sent 1 file to Trip", 1]]);
assert.equal(failedJobs({ shareIndex: { shares: [{ last: { status: "failed" } }, { last: { status: "failed" }, active: {} }, { last: { status: "done" } }] } }).length, 1, "a job that is running again is not failed");
assert.deepEqual(failedJobs(null), []);

const read = (f) => readFile(new URL(`../public/${f}`, import.meta.url), "utf8");
const html = await read("admin-v3.html");
const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
for (const f of ["admin-v3.js", "admin-home-v3.js"]) {
  const js = await read(f);
  for (const [, id] of js.matchAll(/(?:\$|fill)\("([a-z-]+)"/g)) assert.ok(ids.has(id), `${f} reads #${id}, which admin-v3.html does not have`);
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML/, `${f}: guest text must go through textContent`);
}
console.log("admin-v3-test: ok");
