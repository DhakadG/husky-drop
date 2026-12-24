// The v3 System pages: what a job row says, which button it gets, and how log pages join.
import assert from "node:assert/strict";
import { albums, failedRows, howMany, lead, liveView, runs, started, totals as videoTotals } from "../public/admin-previews-data-v3.js";
import { readFileSync } from "node:fs";
import { albumRows, between, busyLine, byArea, failedJobs, isBusy, jobName, jobRows, joinLog, logText, outcome, pageRows, pretty, runRows, unreadOf } from "../public/admin-jobs-data-v3.js";

const now = Date.now();
const base = (over = {}) => ({ now, github: { configured: true, runs: [] }, shareIndex: { shares: [] }, sharePreviews: {}, shareThumbs: { runs: [], files: 5 }, videoPreviews: {}, images: {}, ...over });
const row = (p, id) => jobRows(p).find((x) => x.id === id);
const labels = (x) => x.actions.map((a) => a[1]);
const run = (over) => ({ id: 7, kind: "share-previews", status: "in_progress", updatedAt: now, ...over });
const report = (over) => ({ id: "7", made: 400, had: 10, failed: 2, startedAt: now - 412_000, updatedAt: now, shards: { 0: { total: 600 } }, ...over });

assert.deepEqual(jobRows(null), []);
assert.deepEqual(jobRows(base()).map((x) => x.id), ["thumbs", "videos", "index", "archive", "photos"]);
assert.equal(failedJobs(base()).length, 0);

const live = row(base({ github: { configured: true, runs: [run()] }, shareThumbs: { runs: [report()] } }), "thumbs");
assert.deepEqual([live.state, live.status, live.detail, labels(live)], ["running", "Running · 412 of 600", "About 4 min left", ["Cancel"]]);
assert.deepEqual(live.actions[0][3], { runId: 7 });
assert.equal(row(base({ github: { configured: true, runs: [run({ id: 8 })] }, shareThumbs: { runs: [report()] } }), "thumbs").status, "Running", "the counts of the run before are not shown");
const justCrashed = (startedAt) => row(base({ github: { configured: true, runs: [run({ status: "completed", conclusion: "failure" })] }, shareThumbs: { runs: [report({ startedAt })] } }), "thumbs").state;
assert.deepEqual([justCrashed(now - 60_000), justCrashed(now + 60_000)], ["failed", "running"], "a fresh unfinished report does not hide a crash, a newer run does");
const badVideos = row(base({ github: { configured: true, runs: [run({ kind: "video-previews", status: "completed", conclusion: "failure" })] }, videoPreviews: { indexed: 3, failed: 2 } }), "videos");
assert.deepEqual([badVideos.state, badVideos.actions[0][3]], ["failed", { retryFailed: true }]);
const crashed = base({ github: { configured: true, runs: [run({ status: "completed", conclusion: "failure" })] }, shareThumbs: { runs: [report({ updatedAt: now - 3_600_000 })] } });
assert.equal(row(crashed, "thumbs").state, "failed", "a runner that stopped reporting is not running");
assert.equal(row(base({ github: { configured: true, runs: [run({ status: "completed", conclusion: "success" }), run({ status: "completed", conclusion: "failure" })] } }), "thumbs").state, "idle", "a later good run clears the failure");
assert.deepEqual(labels(row(base({ github: { configured: false, runs: [] } }), "thumbs")), [], "no button that cannot work");
assert.deepEqual(row(base({ videoPreviews: { indexed: 9, failed: 2 } }), "videos").actions[0].slice(1), ["Retry failed", "/api/admin/previews/run", { retryFailed: true }]);

const shares = [{ slug: "a", label: "A", last: { status: "failed", finishedAt: now, error: "quota" } }, { slug: "b", label: "B", last: { status: "failed" }, active: { startedAt: now, phase: "walk" } }, { slug: "c", label: "C", last: { status: "failed" } }];
const failed = failedJobs(base({ shareIndex: { shares } }));
assert.deepEqual(failed.map(jobName), ["Album list: A", "Album list: C"], "each failed share has its own row; one that runs again is not failed");
assert.deepEqual(failed[0].actions[0][3], { slug: "a" });
assert.equal(isBusy(jobRows(base({ shareIndex: { shares } }))), true);

const archive = (status) => row(base({ images: { active: { id: "x/1", status, fileCount: 10, progress: { done: 4 } } } }), "archive");
assert.deepEqual(["running", "paused", "pausing", "queued"].map((s) => labels(archive(s))[0]), ["Pause", "Resume", "Resume", "Cancel"]);
assert.equal(archive("running").actions[0][2], "/api/admin/images/jobs/x%2F1/pause");
assert.deepEqual(labels(row(base(), "archive")), [], "a new archive job can replace originals, so it is planned on its own page");

assert.deepEqual(outcome({ ok: true, dispatched: false, reason: "a run is already in progress" }), { ok: false, text: "a run is already in progress" });
assert.equal(outcome({ ok: true, dispatched: true }).ok, true);
assert.equal(outcome({ changes: 1, shares: 2 }).text, "1 change in Drive, 2 shares affected");

const ids = (list) => list.map((r) => r.id);
const lines = (...n) => n.map((id) => ({ id }));
assert.deepEqual(ids(joinLog(lines(5, 4, 3, 2, 1), lines(7, 6, 5))), [7, 6, 5, 4, 3, 2, 1]);
assert.deepEqual(ids(joinLog(lines(3, 2), lines(9, 8))), [9, 8], "lines are missing in between, so nothing pretends to be complete");
assert.deepEqual(joinLog(lines(3), []), []);
assert.equal(pretty('{"a":1}'), '{\n  "a": 1\n}');
assert.equal(pretty("plain"), "plain");

// Unread errors: a day back, not marked, most from one place first.
const err = (id, area, over) => ({ id, area, level: "error", at: now - 1000, message: "m", detail: "", ...over });
const fresh = unreadOf([err(5, "drive"), err(4, "email"), err(3, "drive"), err(2, "drive", { at: now - 90_000_000 }), err(1, "drive", { level: "warn" }), err(9, "drive")], new Set([9]), now);
assert.deepEqual(ids(fresh), [5, 4, 3]);
assert.deepEqual(byArea(fresh), [["drive", 2], ["email", 1]]);
assert.deepEqual(between([9, 8, 7, 6], 7, 9), [9, 8, 7]);
assert.deepEqual(between([9, 8], 0, 8), [8], "Shift without a row before it picks one");
assert.equal(logText(err(1, "drive", { at: 0, detail: '{"a":1}' })), '1970-01-01T00:00:00.000Z  ERROR  drive  m\n    {\n      "a": 1\n    }');
// A job that has not moved is shown as stopped, with a button that carries on where it was.
const stuck = base({ shareIndex: { shares: [{ slug: "a", label: "A", state: "active", active: { id: "si-1", startedAt: now - 17 * 3_600_000 } }, { slug: "b", label: "B", state: "expired" }, { slug: "c", label: "C", state: "active", files: 4, indexedAt: now }] } });
assert.deepEqual([albumRows(stuck).ended, ...albumRows(stuck).rows.map((x) => `${x.of} ${x.state}`)], [1, "A failed", "C idle"]);
assert.deepEqual(albumRows(stuck).rows[0].actions[0].slice(1, 3), ["Continue", "/api/admin/share-index/jobs/si-1/continue"]);
assert.deepEqual(pageRows(stuck).map((x) => x.id), ["thumbs", "videos", "index", "archive", "photos", "changes", "cleanup", "watcher"]);
const seen = base({ shareIndex: { shares }, alerts: { checkedAt: now, open: [{ id: "backup", name: "The daily backup", text: "Late.", at: now }, { id: "album-lists", name: "Album lists", text: "Failed.", at: now }] } });
assert.deepEqual(failedJobs(seen).map(jobName), ["The daily backup", "Album list: A", "Album list: C"], "a trouble without a row of its own gets one, the others are not told twice");
const off = row(base({ github: { configured: true, runs: [], off: ["video-previews"] } }), "videos");
assert.deepEqual([off.state, off.actions[0][1]], ["failed", "Run now"], "a workflow GitHub switched off is not idle, and can be started");
// The stretched link of a table row, in a list row without a box of its own, covered the whole page.
assert.match(readFileSync(new URL("../public/admin-system-v3.css", import.meta.url), "utf8"), /\.j3-line \.a3-name::after \{ content: none; \}/);
const ended = (over) => runRows(base({ github: { runs: [run({ status: "completed", conclusion: "success", startedAt: now - 180_000, event: "schedule", ...over })] } }))[0];
assert.deepEqual([ended().status, ended().how, ended({ startedAt: now - 9e9 }).status, ended({ conclusion: "timed_out" }).state], ["Done · took 3 min", "Nightly", "Done", "failed"]);
// ---- Past runs ----
const told = base({
  shareIndex: { shares: [{ slug: "a", label: "Trip", files: 1, indexedAt: now, complete: false }, { slug: "b", label: "Old", files: 1, indexedAt: now, complete: true, needsReindex: true }], jobs: [{ slug: "a", trigger: "changes", status: "failed", error: "quota", finishedAt: now }] },
  shareThumbs: { files: 5, runs: [report({ finishedAt: 0 }), report({ id: "6", startedAt: now, finishedAt: now, made: 0, had: 0, failed: 0 })] },
  sharePreviews: { keptOriginal: 3, runs: [{ startedAt: now - 1, done: 2, kept: 1 }] },
});
const pastOf = (id) => pageRows(told).find((x) => x.id === id).past.map((text) => text.split(": ").slice(1).join(": "));
assert.deepEqual([pastOf("thumbs"), pastOf("index")], [["nothing to do", "2 RAW or HEIC files done, 1 kept as they are"], ["Trip, failed. quota, after a change in Drive"]], "the run that goes now is not a past one");
assert.deepEqual(albumRows(told).rows.map((x) => x.status.split(" · ")[1]), ["not complete", "changed since"]);
assert.deepEqual([busyLine(told), busyLine(base())], ["1 job running", "Nothing is running"]);

// ---- Video previews ----
const has = { data: { totals: { videos: 80 } }, folders: [{ folderId: "a", videos: 9, ready: 2 }, { folderId: "b", videos: 5, ready: 5 }] };
assert.deepEqual([{ fileIds: ["x"] }, { folderIds: ["a", "b"] }, {}].map((body) => howMany(body, has)), [1, 7, 80], "one video again does not start all that wait");
assert.equal(howMany({}, { data: null }), 40);
globalThis.fmtBytes ??= (n) => `${n} B`; // a page script in the browser
const dir = (folderId, parentId, name, [videos, ready, bad = 0]) => ({ slug: "a", label: "Album", folderId, parentId, name, videos, ready, failed: bad, pending: videos - ready - bad });
const dirs = [dir("r", null, "Root", [0, 0]), dir("x", "r", "Day 1", [3, 3]), dir("y", "r", "Day 2", [4, 1, 1]), dir("z", "y", "Night", [2, 0, 2])];
assert.deepEqual(albums(dirs)[0].rows.map((r) => [r.name, r.status, r.state, r.open]), [["Day 1", "All 3 ready", "ok", false], ["Day 2", "1 of 4 ready · 1 failed", "idle", true], ["Day 2 / Night", "0 of 2 ready · 2 failed", "failed", true]]);
assert.deepEqual(["waiting", "failed", "done"].map((view) => albums(dirs, { view }).flatMap((a) => a.rows.map((r) => r.id))), [["y"], ["y", "z"], ["x"]]);
assert.equal(albums([dir("p", "q", "Loop", [1, 0]), dir("q", "p", "Loop", [1, 0])]).length, 1, "folders that point at each other do not hang the page");
assert.deepEqual(videoTotals({ videos: null, ready: null, pending: null, failed: 0 }).map((x) => x[1]), ["–", "–", "–", "0", "–"], "not read yet is not none");
assert.equal(videoTotals({ videos: 200, ready: 199, pending: 1, failed: 0 })[1][1], "199 · 99%", "100% only when all are ready");
assert.equal(liveView({ active: false }), null);
assert.equal(lead({ totals: { videos: 2, ready: 2, bytes: 9, previewBytes: 4 }, nextRunAt: 1, queue: { folderIds: ["a"], fileIds: ["b", "c"] }, orphans: 1 }, () => "03:00"), "New videos are done every night. Next: 03:00. You asked for 1 folder and 2 videos; the next run does them first. A guest who watches everything once loads 5 B less. 1 preview belongs to videos that are in no open album any more.");
assert.equal(lead({ totals: { videos: null }, dispatchConfigured: false }), "Starting one now needs a GitHub token.");
assert.deepEqual([liveView({ active: true }).title, liveView({ active: true, total: 10, done: 4, skipped: 1, startedAt: now - 300_000 }, now).facts], ["Starting", "About 5 min left · 0.8 a minute · 1 runner · 1 failed"]);
assert.deepEqual(failedRows([{ id: "a", name: "a", tries: 3, at: now }]).map((f) => [f.name, f.note.split(" · ")[0]]), [["A video that is not in an open album", "Given up"]]);
assert.equal(runs([{ id: "1", startedAt: now, finishedAt: now }])[0].status, "Nothing to do");
assert.deepEqual([{ dispatched: true }, { dispatched: false, reason: "a run is already in progress" }, { reason: "GitHub refused: 502" }].map((d) => started(d).ok), [true, true, false]);

console.log("admin-system-test: ok");
