// The v3 People pages: who did what, what a block covers, and the rows behind it.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { blockTargets, blockedPeople, csv, facts, isBlocked, joinDays, joined, lastThing, nameOf, onlyThese, peopleRows, stillOpen, sureness, tomorrow } from "../public/admin-people-data-v3.js";
import { choices, device, feed, ownDevices, pick, sorted, totals, visits } from "../public/admin-activity-data-v3.js";
import { SESSION_SCHEMA, adminBans, banRows, isBanned, setBans, upgradeBans, upsertSession } from "../src/identity.js";
import { Analytics } from "../src/live-analytics.js";
import { sessionsOf } from "../src/live-diagnostics.js";
import { IDENTITY_SCHEMA, buildPeople, personEvents, withVisitor } from "../src/people.js";

const database = () => {
  const db = new DatabaseSync(":memory:");
  return { db, exec: (q, ...args) => { const st = db.prepare(q); const rows = /^\s*(SELECT|PRAGMA)/i.test(q) ? st.all(...args) : (st.run(...args), []); return { toArray: () => rows }; } };
};

// ---- Blocks ----
const old = database();
old.db.exec("CREATE TABLE bans (kind TEXT NOT NULL, value TEXT NOT NULL, reason TEXT, at INTEGER NOT NULL, PRIMARY KEY (kind, value)); INSERT INTO bans VALUES ('email', 'old@x.com', '', 5)");
old.db.exec(SESSION_SCHEMA);
upgradeBans(old);
upgradeBans(old); // every cold start runs it
assert.equal(isBanned(old, { email: "old@x.com" }), true, "blocks from before the change still hold");
const items = [{ kind: "email", value: "r@x.com" }, { kind: "device", value: "d1" }, { kind: "fp", value: "Fp1" }];
assert.equal(setBans(old, { items, reason: "Spam", who: "Rahul" }, 9), true);
assert.deepEqual(blockedPeople(banRows(old)).map((g) => [g.who, g.covers, g.reason, g.items.length]), [["Rahul", "1 device · email", "Spam", 3], ["old@x.com", "email", "", 1]]);
assert.equal(setBans(old, { items: [{ kind: "email", value: "z@x.com" }, { kind: "ip", value: "1" }] }), false);
assert.equal(isBanned(old, { email: "z@x.com" }), false, "one bad row saves nothing");
setBans(old, { items, on: false });
assert.equal(isBanned(old, { email: "r@x.com", did: "d1", fp: "Fp1" }), false);

const sent = [];
const env = { LIVE_TRACKER: { idFromName: () => "live", get: () => ({ fetch: async (_url, init) => (sent.push(JSON.parse(init.body)), new Response('{"ok":true}')) }) } };
const call = (method, body) => adminBans(new Request("https://drop.test/api/admin/bans", { method, body: JSON.stringify(body) }), env);
await call("DELETE", { items });
assert.deepEqual([sent[0].items, sent[0].on], [items, false]);
assert.equal((await call("POST", { items: [] })).status, 400);
assert.equal((await call("POST", { items: Array.from({ length: 1001 }, () => items[0]) })).status, 400);
assert.equal(sent.length, 1, "nothing refused reaches the tracker");

// ---- The same person twice ----
assert.deepEqual(joined({ aliases: ["name:ana: b", "device:d1", "session:x", "fp:F"], devices: [{ id: "d1", os: "iPhone" }] }).map((x) => x.text), ["“ana: b”", "iPhone", "One visit", "A device"]);
assert.deepEqual([sureness(0.8), sureness(0.555)], [["high", "80% sure"], ["low", "Only 56% sure"]]);

// ---- Who sent it ----
const log = database();
for (const s of [SESSION_SCHEMA, IDENTITY_SCHEMA, "CREATE TABLE activity_events (at INTEGER, day TEXT, slug TEXT, record_json TEXT)"]) log.db.exec(s);
const now = Date.now();
const insert = log.db.prepare("INSERT INTO activity_events VALUES (?, '', ?, ?)");
const write = (r) => insert.run(r.at, r.s || "", JSON.stringify(r));
write({ t: "start", at: now - 50, s: "trip", l: "Trip", u: "Rahul", si: "up1", d: "d1", p: "", c: { o: "iPhone", l: "Pune, IN" } });
write({ t: "start", at: now - 40, s: "other", l: "Other", u: "Mia", si: "up1", d: "d9", p: "", c: { o: "Mac" } });
write({ t: "file", at: now - 10, s: "trip", l: "Trip", u: "Rahul", si: "up1", n: 86, b: 5 });
write({ t: "lock", at: now - 5, s: "", d: "d9" });
write({ t: "lock", at: now - 4, s: "wed", d: "d8" });
write({ t: "share-browse", at: now - 60, s: "wed", u: "Rahul", d: "d1", m: "viewed 24 file(s), browsed 2 folder(s)" });
write({ t: "share-view", at: now - 61, s: "wed", u: "Rahul", d: "d1" });
const people = buildPeople(log);
assert.equal(withVisitor([{ t: "start", s: "a", si: "1", at: 9, e: "new@x.com" }, { t: "file", s: "a", si: "1", at: 5 }])[1].e, undefined, "an upload is never given to a later visitor");
assert.equal(feed([{ t: "file", si: "u", s: "t", n: 1, at: 9, k: "a" }, { t: "file", si: "u", s: "t", n: 1, at: 8, k: "b" }]).length, 2, "two guests on one browser stay apart");
const rahul = people.find((p) => p.key === "device:d1");
assert.equal(rahul?.uploads, 86, "files count for the device that sent them, not for a second person with the same name");
assert.deepEqual([rahul.views, rahul.looked], [2, 25], "how often, and how many files");
assert.equal(people.some((p) => p.key.startsWith("name:")), false);
assert.equal(personEvents(log, "device:d1").length, 4);
assert.deepEqual([people.find((p) => p.key === "device:d8").problem.t, people.find((p) => p.key === "device:d9").problem], ["lock", undefined], "a wrong admin token is not a guest's problem with a link");

// One upload writes hundreds of measurements. They must not push a visit off the list.
{
  const busy = database();
  const book = new Analytics(busy);
  for (const s of [SESSION_SCHEMA, IDENTITY_SCHEMA]) busy.db.exec(s);
  book.init();
  const noon = Date.parse("2026-12-20T12:00:00Z");
  book.recordEvent({ t: "open", at: noon, s: "trip", d: "guest" });
  for (let i = 1; i <= 350; i++) book.recordEvent({ t: "drop-upload_progress", at: noon + i, s: "trip", d: "guest" });
  const [day] = book.eventDays("2026-12-21", 1).days;
  assert.deepEqual([day.events.filter((e) => e.t === "open").length, day.full], [1, undefined]);
  assert.deepEqual(book.recentEvents(5).map((e) => e.t), ["open"]);
  assert.equal(personEvents(busy, "device:guest").some((e) => e.t === "open"), true);
  for (let i = 1; i <= 201; i++) book.recordEvent({ t: "share-open", at: noon + i, s: "w", d: "other" });
  assert.equal(book.eventDays("2026-12-21", 1).days[0].full, true, "the page can say that a day had more");
}

// ---- What a block covers ----
const visit = (did, fp, email, at) => upsertSession(log, { did, fp, email, at });
visit("laptop", "shared", "mia@x.com", 1); // the oldest of many
for (let i = 0; i < 150; i++) visit(`d${i}-rahul`, i ? "" : "shared", "rahul@x.com", 10 + i);
visit("phone", "shared", "rahul@x.com", 500);
assert.ok(sessionsOf(log, "rahul@x.com", []).some((s) => s.email === "mia@x.com"), "another account on a shared browser is found behind 100 newer visits");
const session = (did, fp, email = "") => ({ key: did || fp, did, fp, email, os: "iPhone", loc: "Pune, IN" });
const mine = blockTargets("email:r@x.com", ["R@x.com"], { sessions: [session("d1", "f1", "r@x.com"), session("d2", "f2", "r@x.com"), session("d3", "f2", "other@x.com")], events: [{ d: "d1", p: "f1" }] });
assert.deepEqual(mine.items, [{ kind: "email", value: "r@x.com" }, { kind: "device", value: "d1" }, { kind: "device", value: "d2" }, { kind: "fp", value: "f1" }], "a fingerprint another account has is left out");
assert.equal(mine.devices.length, 2, "cookie and fingerprint of one device count once");
const two = { emails: ["r@x.com"], devices: [{ did: "d1", fp: "f1" }, { did: "d2", fp: "f2" }, { did: "d3", fp: "f1" }] };
assert.deepEqual(onlyThese(two, (x) => x === two.devices[1]), [{ kind: "device", value: "d2" }, { kind: "fp", value: "f2" }], "one device alone");
assert.deepEqual(onlyThese(two, (x) => x === two.devices[0]), [{ kind: "device", value: "d1" }], "not the fingerprint that a device left out has too");
assert.equal(onlyThese(two, () => true).length, 6, "or everything");
assert.deepEqual(stillOpen(two, [{ kind: "device", value: "d2" }, { kind: "fp", value: "f1" }]).devices, [], "a blocked fingerprint blocks its devices");
assert.deepEqual([stillOpen(two, [{ kind: "device", value: "d2" }]).devices.length, stillOpen(two, []).emails.length], [2, 1], "after one device the rest can be blocked");
const family = blockTargets("email:r@x.com", [], { sessions: [session("d1", "f1", "other@x.com")], events: [{ d: "d1", p: "f1" }] });
assert.deepEqual([family.items, family.shared], [[{ kind: "email", value: "r@x.com" }], 1], "a device now used by another account is not blocked");
const twin = blockTargets("device:d1", [], { sessions: [session("d1", "f1"), session("d5", "f1")], events: [{ d: "d1", p: "f1" }] });
assert.deepEqual(twin.items, [{ kind: "device", value: "d1" }, { kind: "fp", value: "f1" }], "a stranger with the same fingerprint is not listed as this guest");
assert.deepEqual(blockTargets("fp:f7", [], { sessions: [session("", "f7")] }).items, [{ kind: "fp", value: "f7" }]);
assert.deepEqual(blockTargets("name:pixel", [], { events: [{ u: "Pixel" }] }).items, [], "a typed name alone cannot be blocked");

// ---- Rows ----
const person = (over) => ({ key: "device:x", emails: [], names: [], places: [], links: [], shares: [], last: 1, ...over });
assert.deepEqual([nameOf(person({ emails: ["a@x.com"], names: ["The Owner"] })), nameOf(person({ places: ["Mumbai, IN"] })), nameOf(person({}))], ["a@x.com", "Unknown · Mumbai", "Unknown"]);
const both = person({ links: [{ slug: "t", label: "Trip", files: 40, last: 5 }], shares: [{ slug: "w", label: "Wedding", last: 9 }], problem: { t: "clienterror", s: "t", l: "Trip", at: 3 } });
assert.deepEqual(["all", "uploads", "views", "problems"].map((v) => lastThing(both, v)).map((r) => [r.what, r.label, r.at]), [["Viewed", "Wedding", 9], ["Sent 40 files", "Trip", 5], ["Viewed", "Wedding", 9], ["Had an error", "Trip", 3]]);
assert.equal(lastThing(person({})).what, "Visited");
assert.equal(peopleRows([both, person({ shares: [{ slug: "w", label: "Wedding", last: 2 }] })], { view: "uploads" }).length, 1);
assert.equal(peopleRows([both], { q: "wedd" }).length, 1);

const events = [
  { t: "file", si: "u", s: "t", n: 3, at: 9, k: "device:x" }, { t: "sessionclose", si: "u", s: "t", n: 5, at: 8 }, { t: "file", si: "u", s: "t", n: 2, at: 7, k: "device:x" },
  { t: "share-open", s: "t", at: 6, k: "a" }, { t: "share-open", s: "t", at: 5, k: "a" }, { t: "linkedit", s: "t", at: 4 }, { t: "lock", s: "t", at: 3 }];
const names = new Map([["drop:t", "Trip"], ["share:t", "Trip gallery"]]);
assert.deepEqual(feed(events, { names }).map((r) => [r.what, r.where, r.times]), [["Sent 5 files", "Trip", 1], ["Opened", "Trip gallery", 2], ["Changed this drop", "Trip", 1], ["Wrong passwords", "Trip", 1]]);
assert.equal(events[0].n, 3, "the events are not changed");
assert.equal(pick(events, { chip: "problems" }, { names }).length, 1);

// ---- Activity: filters, numbers and cards ----
const noon = new Date(2026, 11, 23, 12).getTime();
const hour = 3600_000;
const seen = [
  { t: "share-browse", s: "t", k: "a", u: "Ana", at: noon, m: "viewed 3 file(s), browsed 1 folder(s)" },
  { t: "share-browse", s: "t", k: "a", u: "Ana", at: noon - 1, m: "viewed 4 file(s), browsed 0 folder(s)" },
  { t: "share-performance", s: "t", k: "a", at: noon - 2 },
  { t: "share-dl", s: "t", k: "a", u: "Ana", f: "one.jpg", at: noon - 3 },
  { t: "linkedit", s: "t", k: "email:me@x.com", e: "me@x.com", at: noon - 4 },
  { t: "drop-upload_error", s: "t", k: "b", u: "Ben", f: "two.mov", m: "Drive said no", at: noon - hour, c: { o: "Android" } },
  { t: "file", s: "t", si: "1", k: "b", u: "Ben", n: 2, b: 10, at: noon - 20 * hour },
  { t: "lock", s: "t", k: "b", u: "Ben", at: noon - 21 * hour },
];
assert.deepEqual(feed(seen).slice(0, 3).map((r) => [r.who, r.what]), [["Ana", "Viewed 7 files"], ["Ana", "Downloaded one.jpg"], ["You", "Changed this drop"]], "looking is one line, and the owner is not a guest");
assert.deepEqual(totals(seen.filter((e) => e.t !== "share-performance")), { people: 2, opens: 0, files: 2, bytes: 10, views: 7, downloads: 1, problems: 2 });
const count = (filter) => pick(seen, filter, {}, noon).length;
assert.deepEqual([count({}), count({ days: 1 }), count({ chip: "downloads" }), count({ person: "b" }), count({ person: "you" }), count({ link: "you" }), count({ link: "shares" })], [7, 5, 1, 3, 1, 1, 3]);
assert.deepEqual([count({ link: "drop:t" }), count({ link: "share:t" })], [4, 4], "a drop and a share with one slug stay apart; a wrong password can be either");
assert.deepEqual([count({ q: "android" }), count({ q: "said no" }), count({ q: "me@x" })], [1, 1, 1], "the search looks at device, message and e-mail too");
assert.deepEqual(choices(seen), { people: [["a", "Ana"], ["b", "Ben"]], drops: [["drop:t", "t"]], shares: [["share:t", "t"]] });
const byDay = visits(pick(seen, {}));
assert.deepEqual(byDay.map((d) => [d.day, d.cards.map((c) => c.who)]), [["2026-12-23", ["Ana", "You", "Ben"]], ["2026-12-22", ["Ben"]]]);
assert.deepEqual([byDay[1].cards[0].did, byDay[1].cards[0].problems, byDay[0].cards[0].did], ["2 files sent", 1, "7 files viewed · 1 download"]);
assert.deepEqual(visits(pick(seen, {}), "oldest").map((d) => d.day), ["2026-12-22", "2026-12-23"]);
assert.equal(visits([{ t: "open", si: "1", s: "t", at: noon }, { t: "open", si: "2", s: "t", at: noon - 1 }])[0].cards.length, 2, "two strangers are two cards");
const mostly = [...Array.from({ length: 5 }, (_, i) => ({ t: "share-browse", s: "t", k: "a", u: "Ana", at: noon - i, m: "viewed 1 file(s)" })), { t: "open", s: "t", k: "c", u: "Ana", at: noon - 9 }, { t: "open", s: "t", k: "b", u: "Ben", at: noon - 10 }, { t: "open", s: "t", k: "b", u: "Ben", at: noon - 11 }];
assert.deepEqual(sorted(feed(mostly), "most").map((r) => r.key), ["a", "b", "c"], "every event counts, and two guests called Ana stay apart");
const twice = [{ t: "file", s: "t", si: "1", k: "b", n: 3, at: noon }, { t: "file", s: "t", si: "2", k: "b", n: 4, at: noon }, { t: "file", s: "t", si: "1", k: "b", n: 2, at: noon - 1 }];
assert.equal(totals(pick(twice, {})).files, 9, "two uploads that end together both count");
assert.deepEqual([pick(twice, { q: "sent 5 files" }).length, pick(twice, { q: "sent 3 files" }).length], [2, 0], "the number on the line is found");
const busyGuest = person({ dropOpens: 1, shareOpens: 2, uploads: 1, looked: 25, downloads: 0, errors: 0, devices: [{ id: "d1" }], emails: ["a@x.com"], places: ["Pune, IN"] });
assert.equal(facts(busyGuest), "3 opens · 1 file sent · 25 files viewed · 1 device · Pune, IN");
assert.deepEqual([isBlocked(busyGuest, [{ kind: "device", value: "d1" }]), isBlocked(person({ key: "device:d9" }), [{ kind: "device", value: "d9" }]), isBlocked(busyGuest, [{ kind: "email", value: "b@x.com" }]), isBlocked(busyGuest, null)], ["some", "all", "", ""]);
const laptop = device({ os: "Windows", loc: "Pune, IN", visits: 3, slug: "t", meta: { osVersion: "11", browser: "Chrome", vpn: true, cores: 8, mem: 16 } }, new Map([["share:t", "Trip"]]));
assert.deepEqual([laptop.title, laptop.browser, laptop.risks, laptop.facts.map((f) => f[2])], ["Windows 11", "Chrome", ["VPN"], ["Pune, IN", "8 cores · 16 GB", "Trip"]]);
assert.deepEqual([device({}).title, device({}).facts], ["A device", []]);
assert.equal(ownDevices([{ did: "d1" }, { did: "d2" }], [{ did: "d1", fp: "f" }]).length, 1, "somebody else's device is not listed");
assert.equal(peopleRows([person({ key: "a", bytes: 1, last: 9 }), person({ key: "b", bytes: 5, last: 1 })], { sort: "files" })[0].p.key, "b");
assert.equal(tomorrow(Date.parse("2026-12-31T23:00:00Z")), "2027-01-01");

assert.equal(csv(["Who"], [['=HYPERLINK("x")'], ["-1"], ["Ana, B"]]), '\uFEFF"Who"\r\n"\'=HYPERLINK(""x"")"\r\n"\'-1"\r\n"Ana, B"\r\n');
const loaded = { days: [{ day: "2026-12-22" }, { day: "2026-12-21" }, { day: "2026-12-20" }, { day: "2026-12-14" }], oldest: "2026-12-13" };
assert.deepEqual(joinDays({ days: [{ day: "2026-11-29", events: [] }], oldest: "2026-11-27", at: Date.parse("2026-11-29T10:00:00Z") }, { days: [], oldest: "2026-12-08" }), { days: [], oldest: "2026-12-08" }, "days nobody asked for are not skipped");
assert.equal(blockedPeople([["device", "D1"], ["fp", "F1"], ["fp", "F2"]].map(([kind, value]) => ({ kind, value, at: 1, who: "x" })))[0].covers, "2 devices");
const [, , later] = withVisitor([{ t: "start", s: "a", si: "1", at: 9, e: "new@x.com" }, { t: "start", s: "a", si: "1", at: 1, e: "old@x.com" }, { t: "file", s: "a", si: "1", at: 10 }]);
assert.equal(later.e, "new@x.com", "the start just before the upload names the guest");
const again = joinDays(loaded, { days: [{ day: "2026-12-22", events: [1] }], oldest: "2026-12-20" });
assert.deepEqual([again.days.map((d) => d.day), again.oldest], [["2026-12-22", "2026-12-14"], "2026-12-13"], "a refresh keeps the earlier days");
assert.deepEqual(joinDays({ days: [], oldest: "" }, { days: [], oldest: "2026-12-20" }), { days: [], oldest: "2026-12-20" });
console.log("admin-people-test: ok");
