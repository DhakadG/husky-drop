// The v3 admin's numbers and sentences (public/admin-data-v3.js), and that its page is wired up.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

globalThis.fmtBytes = (b) => `${b} B`; // public.js provides it in the page
const { activity, daily, dropRows, failedFiles, finishedLine, lastActive, liveOrder, liveRow, liveSum, mergeLive, monthToDate, named, noRows, people, posterText, storage } = await import("../public/admin-data-v3.js");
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
assert.deepEqual(liveRow(row), { status: "28 of 40 · 7 B · 3 min left", pill: "3 B/s", stale: false, files: [], queued: 12, queue: "12 waiting" });
assert.equal(liveRow({ ...row, error: 2, files: [{}, {}, {}] }).queue, "3 files on the way · 7 waiting", "failed files do not wait");
assert.equal(liveSum([{ ...row, error: 2 }, { ...row, speed: 4 }, { ...row, state: "stale" }]), "7 B/s · 22 files left", "only uploads that run count");
assert.equal(liveSum([]), "");
assert.deepEqual(liveOrder([{ id: "b", startedAt: 5 }, { id: "c", startedAt: 1, state: "done" }, { id: "a", startedAt: 2 }]).map((x) => x.id), ["a", "b"], "rows keep their place");
assert.equal(finishedLine({ files: 40, bytes: 9, duration: 240 }), "40 files, 9 B in 4 min");
assert.equal(finishedLine({ files: 12, count: 40, stopped: true }), "stopped after 12 of 40 files");
assert.equal(liveRow({ ...row, state: "stale" }, 121_000).status, "No update for 2 min · 28 of 40");
assert.equal(liveRow(row, 0, true).status, "Paused until Drive reconnects · 28 of 40");
assert.equal(liveRow({ ...row, paused: true }).pill, "Paused");

const said = activity([{ t: "share-clicks" }, { t: "share-open", s: "w", u: "Rahul", at: 3 }, { t: "share-open", s: "w", u: "Rahul", at: 2 }, { t: "sessionclose", l: "Trip", n: 1, at: 1 }], new Map([["drop:w", "Wedding uploads"], ["share:w", "Wedding"]]));
assert.deepEqual(said.map((e) => [e.text, e.times]), [["Rahul viewed Wedding", 2], ["A guest sent 1 file to Trip", 1]]);
assert.deepEqual(said.map((e) => e.path), ["/admin/shares/w", undefined], "a line opens its share; a link that is gone has nowhere to go");
const twins = new Map([["drop:w", "Uploads"], ["share:w", "Gallery"]]);
assert.deepEqual(activity([{ t: "sessionclose", s: "w", n: 1, at: 2 }, { t: "share-open", s: "w", at: 1 }], twins).map((e) => e.text), ["A guest sent 1 file to Uploads", "A guest viewed Gallery"], "a drop and a share can have the same slug");
assert.deepEqual(activity([{ t: "livedismiss", s: "w", at: 1 }], twins), [], "tidying the live list is not something a guest did");

const read = (f) => readFile(new URL(`../public/${f}`, import.meta.url), "utf8");
// Last activity: the feed knows the minute, the per-day totals only the day, and
// what the owner did, or what happened on a share with the same address, is not a guest's activity.
const now = at("2026-12-22");
const feed = [{ t: "linkedit", s: "a", at: now }, { t: "share-open", s: "a", at: now }, { t: "sessionclose", s: "a", at: now - 7200_000 }];
assert.equal(lastActive({ slug: "a", lastDay: "2026-12-22" }, { events: feed }, now).text, "2 h ago");
assert.equal(lastActive({ slug: "a" }, { events: feed, share: true }, now).text, "just now");
assert.deepEqual(["2026-12-22", "2026-12-21", "2026-11-12", "2025-11-12", null].map((lastDay) => lastActive({ slug: "b", lastDay }, {}, now).text), ["Today", "Yesterday", "12 Nov", "12 Nov 2025", "Not used yet"]);
assert.equal(lastActive({ slug: "b", stats: { files: 3 } }, {}, now).text, "–", "used, but no record of when");
const tick = (ms) => JSON.stringify(dropRows({ overview: { links: [{ slug: "a", label: "A", stats: {} }] }, live: [{ slug: "a", state: "uploading", lastSeen: now - ms }] }, {}, now));
assert.equal(tick(5000), tick(2000), "a live tick inside the same minute leaves the row alone");

const drop = (slug, state, files, lastDay) => ({ slug, label: `Drop ${slug}`, state, stats: { files, bytes: files }, lastDay, createdAt: 1 });
const board = { overview: { events: [], links: [drop("a2", "active", 3, "2026-12-01"), drop("a10", "expired", 9, "2026-12-20"), drop("p", "paused", 1, null), drop("z", "archived", 2, "2026-12-02")] } };
const slugs = (view) => dropRows(board, view, now).map((r) => r.slug).join();
assert.equal(slugs(), "a10,z,a2,p", "newest activity first, unused last");
assert.equal(slugs({ filter: "ended" }), "a10,z", "past-date and archived drops are both closed");
assert.equal(slugs({ sort: "name", asc: true, q: "DROP A" }), "a2,a10", "names sort by number, search ignores case");
assert.equal(noRows("paused", "").body, "Every drop is open or ended.");

// A failure is a file whose last word was an error and that never arrived.
const ev = (t, name, when) => ({ t, name, at: when });
const tries = [{ viewer: "Rahul", events: [ev("upload_error", "lost", 1), ev("upload_retry", "lost", 0), ev("upload_error", "later", 1), ev("upload_error", "there", 5)] }, { viewer: "Rahul", events: [ev("upload_complete", "later", 2), ev("network_offline", "", 9)] }];
const files = [{ n: "there", u: "Rahul", s: 5, at: 6 }, { n: "b", u: "priya", s: 1, at: 9 }, { n: "c", u: "Ana", s: 90, at: 1 }];
const wrong = failedFiles(tries, files);
assert.deepEqual(wrong.map((f) => f.name), ["lost"]);
assert.deepEqual(people(files, [{ uploader: "Priya" }], wrong).map((p) => [p.name, p.files.length, p.failed.length, !!p.live]), [["priya", 1, 0, true], ["Rahul", 1, 1, false], ["Ana", 1, 0, false]], "sending first, then trouble, one row per person whatever the case");
assert.deepEqual(people(files, [], wrong, { q: "ana" }).map((p) => p.name), ["Ana"], "a search leaves out people without a match");

// Real telemetry has no name, only the upload session id; two guests may send the same file name.
const up = (t, name, id) => ({ sessionId: `visit-${id}`, viewer: "", events: [{ t, name, at: 1, data: { uploadSessionId: id } }] });
const same = [up("upload_error", "IMG_1", "s1"), up("upload_complete", "IMG_1", "s2"), up("upload_error", "IMG_2", "s3")];
const got = [{ n: "IMG_1", u: "Ana", si: "s2" }, { n: "IMG_9", u: "Rahul", si: "s1" }];
assert.deepEqual(failedFiles(same, got, [{ id: "s3", uploader: "Kabir" }]).map((f) => [f.who, f.name]), [["Rahul", "IMG_1"], ["Kabir", "IMG_2"]]);
assert.deepEqual(named(same, got).map((x) => x.viewer), ["Rahul", "Ana", ""]);

// The drop form: a save sends only what changed, and never drops half of the access rules.
const { blank, dayValue, fromLink, problems, toBody } = await import("../public/admin-form-data-v3.js");
const saved = { slug: "trip", label: "Trip", folderId: "f1", folderName: "Trip", hasPin: true, requireAuth: true, expiresAt: Date.now() + 3 * 86400_000, theme: { welcome: "Hi", accentColor: "#2f6bff", backgroundColor: "#eaf0f9" }, notify: { enabled: false, start: true, complete: false }, settings: { concurrency: 3, chunkMB: 8, adaptiveConcurrency: false, perUploaderFolders: true, maxTransferBytes: 5 * 1024 ** 4, maxTotalBytes: 1234567890, maxTotalFiles: 0, maxSessions: 0 } };
const same0 = fromLink(saved);
assert.deepEqual([same0.access, same0.both, same0.start, same0.file, same0.total], ["google", true, false, "", "1.15"]);
assert.deepEqual(toBody(same0, saved), {}, "nothing edited, nothing sent");
assert.deepEqual(problems(same0, saved), {});
const edit = (change) => toBody({ ...same0, ...change }, saved);
assert.deepEqual(edit({ label: " New " }), { label: "New" });
assert.deepEqual(edit({ both: false }), { pin: "" }, "Google only: the password goes");
assert.deepEqual(edit({ access: "pin" }), { requireAuth: false }, "password only: the saved one stays");
assert.deepEqual(edit({ access: "anyone" }), { requireAuth: false, pin: "" });
assert.deepEqual(edit({ closes: "" }), { expiresAt: null });
assert.deepEqual(edit({ finish: true }), { notify: { enabled: true, complete: true, start: false } });
const fresh = blank();
assert.deepEqual(Object.keys(problems(fresh)), ["label", "pin"]);
const make = toBody({ ...fresh, label: "Trip", pin: "4821", total: "50" });
assert.deepEqual([make.requireAuth, make.pin, make.settings.maxTotalBytes, make.settings.adaptiveConcurrency, make.notify.start, "folderId" in make, make.createShare], [false, "4821", 50 * 1024 ** 3, true, false, false, false]);
assert.equal(dayValue(make.expiresAt), fresh.closes, "open through the chosen day");
assert.deepEqual(Object.keys(problems({ ...fresh, label: "a", pin: "1", closes: "2020-01-01", ctaUrl: "http://x.y", total: "-1" })).sort(), ["closes", "ctaUrl", "total"]);
assert.deepEqual(Object.keys(problems({ ...fresh, label: "a", pin: "1", closes: dayValue(Date.now() + 40 * 86400_000) })), ["closes"]);

// The share form follows the same rules.
const { blankShare, fromShare, shareBody, shareProblems } = await import("../public/admin-form-data-v3.js");
const share = { slug: "trip", label: "Trip", folderIds: ["f1", "f2"], folderNames: ["One", "Two"], mode: "gallery", hasPin: true, requireAuth: true, allowZip: true, showLocation: true, emailOnFirst: false, indexSchedule: "daily", expiresAt: null, theme: { accentColor: "#2f6bff", backgroundColor: "#eaf0f9" } };
const as = (change) => shareBody({ ...fromShare(share), ...change }, share);
assert.deepEqual(as({}), {}, "nothing edited, nothing sent");
assert.deepEqual(shareProblems(fromShare(share), share), {});
assert.deepEqual(as({ showLocation: false }), { showLocation: false });
assert.deepEqual(as({ access: "anyone" }), { requireAuth: false, pin: "" });
assert.deepEqual(as({ drive: true, schedule: "weekly" }), { indexSchedule: "weekly", mode: "redirect" });
assert.deepEqual(as({ schedule: "" }), { indexSchedule: null }, "back to the schedule of the whole site");
assert.equal(shareBody({ ...blankShare(), schedule: "daily" }).indexSchedule, "daily", "every day is a choice of its own");
assert.deepEqual(as({ folders: JSON.stringify([{ id: "f2", name: "Two" }]) }), { folders: ["f2"] });
assert.equal(blankShare(Date.UTC(2026, 11, 1, 12)).closes, "2026-12-15", "a new share closes in 14 days");
assert.equal(shareBody({ ...blankShare(), closes: "" }).expiresAt, null, "or never, when the date is taken out");
assert.deepEqual(Object.keys(shareProblems({ ...blankShare(), access: "pin" })), ["label", "folders", "pin"]);
const shareNew = shareBody({ ...blankShare(), closes: "", label: "Trip", folders: JSON.stringify([{ id: "f1", name: "One" }]), access: "anyone" });
assert.deepEqual([shareNew.requireAuth, shareNew.expiresAt, shareNew.folders, shareNew.mode, shareNew.showLocation, "pin" in shareNew], [false, null, ["f1"], "gallery", false, false], "an open share says so: the server asks for Google by default");

const html = await read("admin-v3.html");
const ids = new Set([...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]));
await Promise.all(["admin-v3.js", "admin-home-v3.js", "admin-drops-v3.js", "admin-drop-v3.js", "admin-actions-v3.js", "admin-create-v3.js", "admin-folders-v3.js", "admin-people-v3.js", "admin-jobs-v3.js", "admin-log-v3.js", "admin-settings-v3.js", "admin-person-v3.js", "admin-block-v3.js", "admin-shares-v3.js", "admin-share-v3.js", "admin-picks-v3.js", "admin-comments-v3.js", "admin-faces-v3.js", "admin-form-v3.js", "admin-forms-v3.js", "admin-share-form-v3.js"].map(async (f) => {
  const js = await read(f);
  for (const [, id] of js.matchAll(/(?:\$|fill)\("([a-z-]+)"/g)) assert.ok(ids.has(id), `${f} reads #${id}, which admin-v3.html does not have`);
  assert.doesNotMatch(js, /innerHTML|insertAdjacentHTML/, `${f}: guest text must go through textContent`);
}));
{
  globalThis.fmtBytes ??= (n) => `${n} B`;
  const kinds = (quota, today) => storage(quota, today).notices.map((n) => `${n.kind}:${n.action || ""}`);
  const at = (usage, full = false) => ({ limit: 100, usage, free: 100 - usage, full });
  assert.deepEqual([storage(at(89)).level, kinds(at(89))], ["", []]);
  assert.deepEqual([storage(at(90)).level, kinds(at(90))], ["near", ["warn:Review duplicates"]]);
  assert.deepEqual([storage(at(99, true)).level, kinds(at(99, true), 700 * 1024 ** 3)], ["full", ["err:Free up space", "warn:"]]);
  assert.deepEqual([storage(null).value, kinds(null, 675 * 1024 ** 3), kinds(null, 674 * 1024 ** 3)], ["–", ["warn:"], []]);
  assert.equal(storage({ limit: 0, usage: 5, free: null, full: false }).note, "No limit");
}
{
  const drop = posterText({ pin: " 4821 ", expiresAt: new Date(2027, 0, 3, 23).getTime() }, "drop", "Lena");
  assert.deepEqual([drop.title, drop.pin, drop.until], ["Send us your photos", "PIN 4821", "open until 3 Jan"]);
  assert.match(drop.how, /Lena’s Google Drive\. No app or account needed\.$/);
  const share = posterText({ pin: "sea and sand", requireAuth: true }, "share", "Owner");
  assert.deepEqual([share.pin, share.until], ["Password sea and sand", ""]);
  assert.match(share.how, /sign in with your Google account/);
  assert.equal(posterText({}, "drop", "Owner").pin, "");
}

// The chart is drawn from the rows of the server, and says which day had the most.
{
  const el = () => ({ kids: [], setAttribute() {}, append(...kids) { this.kids.push(...kids); } });
  globalThis.document ??= { createElement: el, createElementNS: el };
  globalThis.matchMedia ??= () => ({ matches: true, addEventListener() {} });
  const { chart } = await import("../public/admin-home-v3.js");
  const [svg, days] = chart([{ day: new Date().toISOString().slice(0, 10), bytes: 2048 }]);
  assert.equal(svg.kids.length, 30);
  assert.match(days.kids[1].kids[0], /^Most: 2.* on \d+ \w+$/);
  const [, , note] = chart([{ day: new Date().toISOString().slice(0, 10), bytes: 2048, files: 7 }], "files");
  assert.equal(note.kids[0], "7 today · 7 in 30 days", "a count is not shown as bytes");
}

// The facts in the lists: only what is set or happened.
{
  const { allTime, dropNotes, limits, shareNotes } = await import("../public/admin-lists-data-v3.js");
  const at = Date.UTC(2026, 11, 20, 12);
  const none = { opens: 0, sessions: 0, files: 0, bytes: 0 };
  const text = (list) => list.map(([, t]) => t);
  assert.deepEqual(dropNotes({ stats: none }, at), []);
  const full = { hasPin: true, expiresAt: at - 86400_000, settings: { maxTotalBytes: 10, maxTotalFiles: 4, maxSessions: 0 }, stats: { opens: 1, sessions: 2, files: 5, bytes: 5 } };
  assert.deepEqual(text(dropNotes(full, at)), ["Closed 19 Dec", "Password", "1 open", "2 upload visits", "5 B of 10 B", "5 of 4 files"]);
  assert.deepEqual(limits(full).map((x) => x.part), [0.5, 1], "a bar never runs over its end");
  const share = (over) => text(shareNotes({ label: "Trip", folderNames: ["Trip"], mode: "gallery", index: { files: 3 }, stats: {}, ...over }, at));
  assert.deepEqual(share(), []);
  assert.deepEqual(share({ index: null }), ["Not read yet"]);
  assert.deepEqual(share({ index: null, mode: "redirect" }), []);
  assert.deepEqual(share({ index: { files: 3, active: { id: 1 }, last: { status: "failed" } } }), ["Reading the folder"]);
  assert.deepEqual(share({ folderNames: ["Trip", "More"], viewerCount: 1, stats: { views: 2, downloads: 1, bytes: 7 } }), ["Trip +1", "1 guest signed in", "2 files viewed", "1 download, 7 B"]);
  assert.equal(text(allTime({ links: [{}], shares: [{ stats: { opens: 2 } }, { stats: { opens: 3, downloads: 1, bytes: 4 } }] })).join(" | "), "1 drop | 0 opens of drops | 0 upload visits | 0 files received, 0 B | 2 shares | 5 opens of shares | 1 download, 4 B");
}

console.log("admin-v3-test: ok");
