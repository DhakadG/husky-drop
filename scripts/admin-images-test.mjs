import assert from "node:assert/strict";
import { cfgOf, cfgOfRule, folderIdOf, impact, itemRows, jobView, optionsOf, PRESETS, presetOf, problem, ruleView } from "../public/admin-images-data-v3.js";
import { summarize } from "../public/admin-images-plan.js";
import { normalizeOptions } from "../src/images.js";

// The v3 image archive: the form, the server and a saved rule must mean the same thing.
globalThis.fmtBytes ??= (n) => `${n} B`; // a page script in the browser

const form = (over = {}) => {
  const data = new FormData();
  const base = { maxMp: "8", quality: "82", targetMb: "0", minMb: "1.5", skipRecentDays: "0", parallel: "4", format: "same", metadata: "keep", mode: "copy", exclude: "", onlyIfSmaller: "on", skipSidecar: "on", ...over };
  for (const [k, v] of Object.entries(base)) if (v !== null) data.set(k, v);
  for (const t of over.types === null ? [] : ["jpeg", "raw"]) data.append("types", t);
  return cfgOf(data);
};

// ---- The server keeps every setting as it was sent ----
const cfg = form({ maxMp: "0", quality: "75", targetMb: "2.5", minMb: "0", skipRecentDays: "7", exclude: "_edit|final", mode: "archive", largestFirst: "on", skipSidecar: null, onlyIfSmaller: null, parallel: "8", format: "avif", metadata: "strip" });
const stored = normalizeOptions(optionsOf(cfg, ["a"], ["b"]));
assert.deepEqual(stored, { folderIds: ["a"], excludeFolderIds: ["b"], recursive: true, maxMp: 0, quality: 75, format: "avif", types: ["jpeg", "raw"], metadata: "strip", minBytes: 0, onlyIfSmaller: false, mode: "archive", excludeRe: "_edit|final", targetBytes: 2621440, skipRecentDays: 7, skipSidecar: false, largestFirst: true, parallel: 8 });
// A rule that is opened and saved without a change stays the same.
const again = cfgOfRule({ options: stored, notify: false });
assert.equal(again.notify, false);
assert.deepEqual(normalizeOptions(optionsOf(again, ["a"], ["b"])), stored);
assert.equal(presetOf(form()), "web");
assert.equal(presetOf({ ...form(), ...PRESETS.tiny }), "tiny");
assert.equal(presetOf(form({ quality: "81" })), "");

// ---- What the server would drop without a word is stopped here ----
const many = (n) => Array.from({ length: n }, (_, i) => String(i));
assert.equal(problem(form(), ["a"], []), "");
assert.match(problem(form(), [], []), /folder/);
assert.match(problem(form(), many(21), []), /20/);
assert.match(problem(form(), ["a"], many(201)), /200/);
assert.match(problem(form({ exclude: "(" }), ["a"], []), /pattern/);
assert.match(problem(form({ types: null }), ["a"], []), /kind/);

// ---- The estimate ----
const row = (id, over) => ({ id, n: `${id}.jpg`, f: 0, t: "jpeg", s: 12e6, w: 6000, h: 4000, m: 0, x: 0, c: 0, a: 0, ...over });
const scan = { folders: [{ id: "a", name: "A", depth: 0, parent: -1 }], rows: [row("1"), row("2", { s: 1000 }), row("3"), row("4", { t: "png" })], doneSet: new Set(["3"]), now: Date.now() };
const seen = impact(summarize(scan, form(), new Set()), form());
assert.deepEqual([seen.title, seen.leftCount], ["1 photo", 3]);
assert.deepEqual(Object.fromEntries(seen.left), { "Small already": 1, "Done before": 1, "Kind of file is off": 1 });

// ---- Jobs: only what can be undone offers undo ----
const now = Date.now();
const acts = (status, over = {}, mode = "copy") => jobView({ id: "j", status, options: { mode }, fileCount: 10, progress: { done: 4, failed: 1, bytesIn: 100, bytesOut: 20 }, startedAt: now - 300_000, finishedAt: now, ...over }, now).acts.map((a) => a[2]);
assert.deepEqual(acts("planned"), ["start", "cancel"]);
assert.deepEqual(acts("running"), ["pause", "cancel"]);
assert.deepEqual(acts("done"), ["to-archive", "undo"]);
assert.deepEqual(acts("done", {}, "archive"), ["to-copy", "undo"]);
assert.deepEqual(acts("done", { converting: "archive" }), ["to-archive"], "a half-moved job is finished before it is undone");
assert.deepEqual([acts("done", {}, "replace"), acts("planned", {}, "replace"), acts("undone")], [[], ["cancel"], []]);
const run = jobView({ id: "j", status: "running", options: { mode: "copy" }, fileCount: 10, progress: { done: 4, failed: 1, bytesIn: 100, bytesOut: 20 }, startedAt: now - 300_000 }, now);
assert.deepEqual([run.done, run.facts], [0.5, "5 of 10 photos · 1 failed · about 5 min left"]);
assert.equal(run.how, "100 B to 20 B, 80% smaller · Copies · full size");
assert.equal(jobView({ id: "j", status: "done", options: { mode: "copy" }, fileCount: 2, progress: { done: 1, failed: 1 }, finishedAt: now }).state, "paused", "a job with failed photos is not green");
assert.deepEqual(itemRows([{ id: "a", ok: true }, { id: "b", ok: false, soft: true, error: "x" }, { id: "c", ok: true, undoError: "no" }]).map((r) => [r.name, r.bad]), [["c", true], ["a", false], ["b", false]]);
assert.deepEqual(ruleView({ id: "r", name: "R", every: "daily", enabled: true, options: { mode: "archive", folderIds: ["a"] } }).what, "Every night · 1 folder · puts originals away");
assert.deepEqual(["https://drive.google.com/open?id=1AbC_def-2345", "https://drive.google.com/folderview?usp=sharing&id=1AbC_def-2345#list", "https://drive.google.com/file/d/1AbC_def-2345/view"].map(folderIdOf), ["1AbC_def-2345", "1AbC_def-2345", ""], "a link to a file is no folder");
assert.deepEqual([folderIdOf("https://drive.google.com/drive/u/0/folders/1AbC_def-2345?usp=sharing"), folderIdOf("1AbC_def-2345"), folderIdOf("hello there")], ["1AbC_def-2345", "1AbC_def-2345", ""]);

console.log("admin-images-test: ok");
