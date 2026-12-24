// "Delete data" of one guest: fill every place that can hold a guest, delete one, and look for them everywhere.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { LiveTracker } from "../src/live.js";
import worker from "../src/worker.js";
import { signedId } from "../src/auth.js";
import { sha256 } from "../src/util.js";

const DAY = new Date().toISOString().slice(0, 10);
const now = Date.now();
const db = new DatabaseSync(":memory:");
const sql = { exec: (text, ...values) => {
  if (!values.length && /CREATE|INSERT.*;/s.test(text)) return void db.exec(text) || { toArray: () => [] };
  const rows = db.prepare(text).all(...values);
  return { toArray: () => rows };
} };

// KV and R2 that keep what they are given, with metadata, and can fail once.
let broken = "";
const kv = new Map();
const parse = (text, type) => (text === undefined ? null : type === "json" ? JSON.parse(text) : text);
const KV = {
  get: async (key, type) => parse(kv.get(key)?.value, type),
  getWithMetadata: async (key, type) => ({ value: parse(kv.get(key)?.value, type), metadata: kv.get(key)?.metadata ?? null }),
  put: async (key, value, { metadata } = {}) => void kv.set(key, { value, metadata }),
  delete: async (key) => {
    if (key.startsWith(broken || "\n")) throw new Error("KV is down");
    kv.delete(key);
  },
  list: async ({ prefix }) => ({ list_complete: true, keys: [...kv].filter(([key]) => key.startsWith(prefix)).map(([name, { metadata }]) => ({ name, metadata })) }),
};
const r2 = new Map();
const MEDIA_BUCKET = {
  get: async (key) => (r2.has(key) ? { etag: "1", json: async () => JSON.parse(r2.get(key)) } : null),
  put: async (key, text) => (r2.set(key, text), { key }),
  delete: async (key) => void r2.delete(key),
  list: async ({ prefix }) => ({ truncated: false, objects: [...r2.keys()].filter((key) => key.startsWith(prefix)).map((key) => ({ key })) }),
};
const stored = new Map();
const env = { ADMIN_TOKEN: "test", KV, MEDIA_BUCKET };
let ready;
const live = new LiveTracker({
  storage: { sql, get: async (key) => stored.get(key), put: async (key, value) => void stored.set(key, value), getAlarm: async () => 1, setAlarm: async () => {} },
  blockConcurrencyWhile: (work) => (ready = work()),
  getWebSockets: () => [],
}, env);
env.LIVE_TRACKER = { idFromName: () => "global", get: () => ({ fetch: (url, init) => live.fetch(new Request(url, init)) }) };
await ready;
const tell = async (path, body) => assert.equal((await live.fetch(new Request(`https://live.internal${path}`, { method: "POST", body: JSON.stringify(body) }))).status, 200, path);

const MIA = { mail: "mia@example.com", name: "Mia Weber", did: "did-mia-000000000001", fp: "FpMia00000000000001", si: "sess-mia", old: "sess-mia-old" };
const BEN = { mail: "ben@example.com", name: "Ben Okoro", did: "did-ben-000000000001", fp: "FpBen00000000000001", si: "sess-ben", old: "sess-ben-old" };
const SHARED = "did-both-00000000001"; // both used it, Ben signed in last

async function fill(p) {
  const event = (t, more = {}) => ({ t, at: now - 5000, s: "trip", l: "Trip", u: p.name, si: p.si, e: p.mail, d: p.did, p: p.fp, ...more });
  const events = [event("start", { at: now - 9000 }), event("open"), event("share-open", { d: SHARED, p: "" }), event("open", { e: "", d: p.did, si: "before-sign-in" + p.si })];
  await tell("/hello", { did: p.did, fp: p.fp, email: p.mail, slug: "trip", at: now, meta: "", ua: p.did });
  await tell("/hello", { did: SHARED, fp: "", email: p.mail, slug: "trip", at: now, meta: "" });
  for (const record of events) live.analytics.recordEvent(record);
  live.analytics.recordEvent({ t: "file", at: now - 4000, s: "trip", u: p.name, si: p.si, f: "a.jpg", n: 1, b: 5 }); // the tracker wrote it: no device
  live.analytics.storeTelemetry({ kind: "share", slug: "trip", sessionId: `t-${p.si}`, viewer: p.mail, events: [{ t: "x" }] });
  live.analytics.storeTelemetry({ kind: "drop", slug: "trip", sessionId: `page-${p.si}`, viewer: "", events: [{ t: p.name, data: { uploadSessionId: p.si } }] });
  live.analytics.storeTelemetry({ kind: "drop", slug: "trip", sessionId: `page-${p.si}`, viewer: "", events: [{ t: "click", name: p.name }] });
  live.analytics.bumpShareStat("trip", { opens: 1, viewer: { email: p.mail.toUpperCase(), name: p.name } });
  db.prepare("INSERT INTO suggestions (key, email, confidence, reason, at) VALUES (?, ?, ?, ?, ?)").run(`device:x-${p.si}`, p.mail, 0.9, p.name, now);
  db.prepare("INSERT INTO aliases (key, email, at) VALUES (?, ?, ?)").run(`name:${p.name.toLowerCase()} phone`, p.mail, now);
  await tell("/log", { message: `risky visit on trip: vpn (${p.mail})`, detail: JSON.stringify({ did: p.did }), area: "people" });
  await tell("/log", { message: "page: TypeError", detail: JSON.stringify({ uploader: p.name }), area: "client" });
  await tell("/bans", { items: [{ kind: "email", value: p.mail }], who: p.name });
  live.completions.add("trip", "Trip", { n: "late.jpg", s: 5, u: p.name, f: `late-${p.si}`, si: p.si }); // still in memory
  live.recentDone.push({ id: p.si, slug: "trip", uploader: p.name, endedAt: now });
  const row = (id, more) => ({ n: "a.jpg", s: 5, u: p.name, f: id, at: now, ...more });
  const recent = (await KV.get("recent:trip", "json")) || [];
  await KV.put("recent:trip", JSON.stringify([...recent, row(`f1-${p.si}`, { si: p.si }), row(`f2-${p.si}`, { u: p.mail })]));
  const sstats = (await KV.get("sstats:trip", "json")) || { opens: 7, viewers: {} };
  await KV.put("sstats:trip", JSON.stringify({ ...sstats, viewers: { ...sstats.viewers, [p.mail]: { n: p.name, at: 1 } } }));
  await Promise.all(["events:recent", `events:day:${DAY}`].map(async (key) => KV.put(key, JSON.stringify([...((await KV.get(key, "json")) || []), ...events]))));
  await KV.put(`ev:${p.si}`, JSON.stringify(events[0]));
  const id = await signedId(env, `profile:${p.mail}`);
  const profile = { email: p.mail, name: p.name, at: 1 };
  await KV.put(`profile:${id}`, JSON.stringify(profile), { metadata: profile });
  await KV.put(`face:${id}`, "aGk=", { metadata: { at: 1 } });
  const follower = await signedId(env, `digest:${p.mail}`);
  await KV.put(`follow:trip:${follower}`, "", { metadata: { mail: p.mail, seen: 1 } });
  await KV.put(`nomail:${follower}`, "1");
  const list = async (who, mail) => MEDIA_BUCKET.put(`favs/trip/${(await sha256(who)).slice(0, 40)}.json`, JSON.stringify({ name: p.name, mail, since: 1, ids: [p.si] }));
  await list(`mail:${p.mail}`, p.mail);
  await list(p.did, "");
  await list(`other-device-${p.si}`, p.mail);
  const was = JSON.parse(r2.get("comments/trip.json") || '{"list":[]}').list;
  const comment = (n, who) => ({ id: `${n}-${p.si}`, file: "a", name: p.name, text: "Nice", at: 1, who });
  r2.set("comments/trip.json", JSON.stringify({ list: [...was, comment(1, { email: p.mail, did: SHARED, fp: "" }), comment(2, { email: "", did: p.did, fp: p.fp })] }));
}
await fill(MIA);
await fill(BEN);
// A device that the owner joined to Mia long ago: no event is left of it.
const OLD = "did-old-000000000001";
await tell("/alias", { key: `device:${OLD}`, email: MIA.mail });
// Somebody without an account whose phone has the same fingerprint as Mia's.
const TWIN = "did-twin-00000000001";
const comments = JSON.parse(r2.get("comments/trip.json")).list;
for (const [did, fp] of [[OLD, ""], [TWIN, MIA.fp]]) {
  comments.push({ id: did, file: "a", name: "?", text: "Hi", at: 1, who: { email: "", did, fp } });
  db.prepare("INSERT INTO sessions (key, did, fp, email, first, last) VALUES (?, ?, ?, '', 1, 1)").run(did, did, fp);
}
r2.set("comments/trip.json", JSON.stringify({ list: comments }));
r2.set(`favs/trip/${(await sha256(OLD)).slice(0, 40)}.json`, JSON.stringify({ name: "old-pick", mail: "", since: 1, ids: [] }));
await tell("/log", { message: "Problem of ÉLODIE", detail: JSON.stringify({ uploader: "Élodie" }), area: "client" });
await tell("/alias", { key: "name:élodie", email: MIA.mail });

// Every value anywhere, as one text for each place.
const TABLES = ["activity_events", "telemetry_batches", "share_stats", "identities", "aliases", "sessions", "suggestions", "app_log", "completed_files", "day_stats"];
const places = () => [
  ...TABLES.map((table) => [table, JSON.stringify(db.prepare(`SELECT * FROM ${table}`).all())]),
  ...[...kv].map(([key, v]) => [key.replace(/^ev:.*/, "ev:<id>").replace(/[\w-]{32}$/, "<id>"), `${key} ${v.value} ${JSON.stringify(v.metadata ?? "")}`]),
  ...[...r2].map(([key, text]) => [key.replace(/\w{40}/, "<hash>"), `${key} ${text}`]),
  ["memory", JSON.stringify([live.recentDone, [...live.completions.pending.values()], live.analytics.pendingEvents, [...stored]])],
];
const words = (p) => [p.mail, p.name, p.did, p.fp, `"${p.si}"`].map((w) => w.toLowerCase());
const found = (p) => places().filter(([, text]) => words(p).some((w) => text.toLowerCase().replaceAll('\\"', '"').includes(w))).map(([place]) => place).sort();
const [mias, bens] = [found(MIA), found(BEN)];
assert.deepEqual(mias, bens);
for (const place of ["activity_events", "telemetry_batches", "share_stats", "identities", "aliases", "sessions", "suggestions", "app_log", "recent:trip", "sstats:trip", "events:recent", "ev:<id>", "comments/trip.json", "memory"]) {
  assert.ok(mias.includes(place), `${place} is filled`);
}

const ask = (key, headers = { authorization: "Bearer test" }) => worker.fetch(new Request("https://a.example/api/admin/people/forget", { method: "POST", headers, body: JSON.stringify({ key }) }), env, { waitUntil() {} });
assert.equal((await ask(`email:${MIA.mail}`, {})).status, 401);
assert.equal((await ask("nobody")).status, 400);

const files = () => db.prepare("SELECT COUNT(*) AS n FROM completed_files").get().n;
broken = "profile:";
assert.equal((await ask(`email:${MIA.mail}`)).status, 500);
assert.ok(db.prepare("SELECT 1 FROM identities WHERE email = ?").get(MIA.mail), "after a failure the same person can be found again");
broken = "";
const kept = files();
const answer = await ask(`email:${MIA.mail}`);
assert.equal(answer.status, 200);
const gone = await answer.json();
assert.deepEqual([gone.ok, gone.events >= 5], [true, true]); // comments and favourites went in the try that failed

const twins = db.prepare("SELECT did FROM sessions WHERE fp = ?").all(MIA.fp).map((r) => r.did);
assert.deepEqual(twins, [TWIN], "the same fingerprint is not the same person");
assert.ok(r2.get("comments/trip.json").includes(TWIN));
db.prepare("DELETE FROM sessions WHERE did = ?").run(TWIN);
r2.set("comments/trip.json", JSON.stringify({ list: JSON.parse(r2.get("comments/trip.json")).list.filter((c) => c.who.did !== TWIN) }));
assert.deepEqual(places().filter(([, text]) => text.includes(OLD) || /old-pick|élodie/i.test(text)), [], "nor of what was joined to them");
assert.deepEqual(found(MIA), [], "nothing of the guest is left anywhere");
assert.deepEqual(found(BEN), bens, "the other guest is still everywhere");
assert.equal(db.prepare("SELECT COUNT(*) AS n FROM activity_events WHERE json_extract(record_json, '$.e') = ?").get(BEN.mail).n, 3);
assert.equal(db.prepare("SELECT email FROM sessions WHERE did = ?").get(SHARED).email, BEN.mail, "a shared device stays with who used it last");
assert.ok(db.prepare("SELECT 1 FROM bans WHERE value = ?").get(MIA.mail), "a block stays");
assert.ok(kv.has(`nomail:${await signedId(env, `digest:${MIA.mail}`)}`), "so does an unsubscribe");
const recent = await KV.get("recent:trip", "json");
assert.deepEqual(recent.map((r) => r.f).sort(), ["f1-sess-ben", "f1-sess-mia", "f2-sess-ben", "f2-sess-mia", "late-sess-ben", "late-sess-mia"], "the files stay in the history of the drop");
assert.equal(recent.filter((r) => r.u === "anonymous").length, 3);
assert.deepEqual([files(), (await KV.get("sstats:trip", "json")).opens, live.analytics.shareStatRows()[0].opens], [kept, 7, 2], "totals stay");
await live.alarm();
assert.deepEqual(found(MIA), [], "and nothing comes back with the next flush");
assert.equal((await ask(`email:${MIA.mail}`)).status, 200, "a second time finds nothing and is fine");

// A guest without an account.
const anna = { t: "open", at: now, s: "trip", u: "Anna", si: "sess-anna", e: "", d: "did-anna-0000000001", p: "" };
live.analytics.recordEvent(anna);
await tell("/hello", { did: anna.d, fp: "", email: "", slug: "trip", at: now, meta: "" });
r2.set("comments/trip.json", JSON.stringify({ list: [...JSON.parse(r2.get("comments/trip.json")).list, { id: "anna", name: "Anna", who: { email: "", did: anna.d } }] }));
assert.equal((await (await ask(`device:${anna.d}`)).json()).comments, 1);
assert.deepEqual(places().filter(([, text]) => /anna/i.test(text)), []);
assert.deepEqual(found(BEN), bens);

// Somebody whose address ends the same way, and a list that says another account than its device.
await tell("/log", { message: "risky visit (joanna@example.com)", detail: "", area: "people" });
await tell("/log", { message: "risky visit (anna@example.com).", detail: "", area: "people" });
r2.set("favs/trip/other.json", JSON.stringify({ name: "Ben", mail: BEN.mail, ids: ["x"] }));
const shared = "did-shared-000000001";
r2.set(`favs/trip/${(await sha256(shared)).slice(0, 40)}.json`, JSON.stringify({ name: "Ben", mail: BEN.mail, ids: ["x"] }));
await tell("/hello", { did: shared, fp: "", email: "anna@example.com", slug: "trip", at: now, meta: "" });
// An upload that is on its way, with its mail to the owner, and a flush that already took the pending file.
const sending = { si: "sess-now", u: "Anna Now" };
live.analytics.recordEvent({ t: "start", at: now, s: "trip", u: sending.u, si: sending.si, e: "anna@example.com", d: shared, p: "" });
live.recordSession({ id: sending.si, slug: "trip", uploader: sending.u, state: "uploading", sent: 5, total: 9, done: 0 });
live.digests.note(sending.si, { slug: "trip", uploader: sending.u });
live.completions.add("trip", "Trip", { n: "now.jpg", s: 5, u: sending.u, si: sending.si, f: "f-now", at: now });
const { put } = KV;
KV.put = async (key, ...rest) => {
  if (key === "recent:trip") {
    KV.put = put; // the write of the running flush is slow
    await new Promise((r) => setTimeout(r, 50));
  }
  return put(key, ...rest);
};
const alarm = live.completions.flush();
assert.equal((await ask("email:anna@example.com")).status, 200);
await alarm;
const log = db.prepare("SELECT message FROM app_log").all().map((r) => r.message).join();
assert.ok(log.includes("joanna@example.com") && !log.includes("(anna@example.com)"), "only the whole address");
assert.equal([...r2.keys()].filter((key) => key.startsWith("favs/trip/")).filter((key) => JSON.parse(r2.get(key)).mail === BEN.mail && JSON.parse(r2.get(key)).ids[0] === "x").length, 2, "the list of the other account stays");
assert.deepEqual([live.sessions.has(sending.si), live.digests.get(sending.si), live.recentDone.some((s) => s.uploader === sending.u)], [false, undefined, false]);
assert.ok(!kv.get("recent:trip").value.includes(sending.u), "not written back by the flush that was running");

// Another guest's upload is written while the deletion runs: it must not bring the name back.
const late = { u: "Lena Late", si: "sess-late", e: "lena@example.com", d: "did-lena-0000000001" };
live.analytics.recordEvent({ t: "start", at: now, s: "trip", u: late.u, si: late.si, e: late.e, d: late.d, p: "" });
live.completions.add("trip", "Trip", { n: "lena.jpg", s: 5, u: late.u, si: late.si, f: "f-lena", at: now });
await live.completions.flush();
assert.ok(kv.get("recent:trip").value.includes(late.u));
let other;
const { get } = KV;
KV.get = async (key, type) => {
  if (key === "recent:trip" && !other) {
    live.completions.add("trip", "Trip", { n: "ben.jpg", s: 5, u: BEN.name, si: "sess-ben-3", f: "f-ben-3", at: now });
    KV.put = async (name, ...rest) => {
      if (name === "recent:trip" && rest[0].includes(late.u)) await new Promise((r) => setTimeout(r, 50));
      return put(name, ...rest);
    };
    other = live.completions.flush();
    await new Promise((r) => setTimeout(r, 10));
  }
  return get(key, type);
};
assert.equal((await ask(`email:${late.e}`)).status, 200);
await other;
Object.assign(KV, { get, put });
assert.ok(!kv.get("recent:trip").value.includes(late.u) && kv.get("recent:trip").value.includes("f-ben-3"), "the other upload is there, the name is not");
console.log("forget-test: ok");
