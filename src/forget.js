// "Delete data" of one guest: everything Arukura keeps about a person, wherever it is.
// Runs inside the LiveTracker Durable Object, so nothing it still holds in memory comes back later.
//
// Stays: files in Drive with what is written on them, the totals of a link, a block, and the
// mark that somebody wants no album mails (a keyed code without the address).
//
// What says who somebody is goes last. If a step before it fails, the same call finds the same
// person again and goes on.
import { cleanText, json } from "./util.js";
import { identityMap, personKey, typedName, withVisitor } from "./people.js";
import { listAll } from "./backup.js";
import { dropProfile } from "./profiles.js";
import { dropGuestComments } from "./share-comments.js";
import { dropGuestFavs } from "./share-favs.js";
import { dropFollower } from "./share-digest.js";
import { liveStub } from "./store.js";

const lower = (text) => String(text || "").toLowerCase();
const session = (slug, id) => `${slug} ${id}`;

// Everything that names this person: account, devices, fingerprints, upload sessions, typed names.
export function guestOf(db, key) {
  const ids = identityMap(db);
  const all = withVisitor(db.exec("SELECT id, record_json FROM activity_events WHERE json_valid(record_json)").toArray().map((row) => ({ ...JSON.parse(row.record_json), row: row.id })));
  const events = all.filter((r) => personKey(r, ids) === key);
  const [kind, value] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
  const email = kind === "email" ? value : "";
  // A device that two accounts use belongs to the last one that signed in there.
  const own = (owner) => !owner || owner === email;
  const rows = email ? db.exec("SELECT did, fp FROM sessions WHERE lower(email) = ?", email).toArray() : [];
  const known = email ? [...ids].filter(([, who]) => lower(who.email) === email).map(([did]) => did) : [];
  // Joined by the owner, perhaps so long ago that no event is left.
  const joined = (type) => (email ? [...ids.aliases].filter(([id, who]) => id.startsWith(`${type}:`) && lower(who) === email).map(([id]) => id.slice(type.length + 1)) : []);
  const [dids, fps] = [
    [...events.map((r) => r.d), ...rows.map((r) => r.did), ...known, ...joined("device"), kind === "device" && value].filter((id) => id && own(lower(ids.get(id)?.email))),
    [...events.map((r) => r.p), ...rows.map((r) => r.fp), ...joined("fp"), kind === "fp" && value].filter((id) => id && own(ids.aliases.get(`fp:${id}`))),
  ].map((list) => new Set(list));
  const names = new Set([...events.filter((r) => typedName(r)).map((r) => r.u), ...joined("name")]);
  if (kind === "name") names.add(value);
  const uploads = new Set(events.filter((r) => r.si).map((r) => session(r.s, r.si)));
  const visits = new Set([...events.map((r) => r.si).filter(Boolean), ...(kind === "session" ? [value] : [])]);
  const is = (record) => !!record && personKey(record, ids) === key;
  return { key, email, dids, fps, names, uploads, visits, is, events: events.map((r) => r.row) };
}

// ---- Outside of the Durable Object ----

// The history of a drop keeps its files: they are still in Drive. Only who sent them goes.
async function clearUploads(env, slug, guest) {
  const rows = (await env.KV.get(`recent:${slug}`, "json")) || [];
  const theirs = (r) => guest.uploads.has(session(slug, r.si)) || guest.is({ u: r.u, si: r.si });
  if (rows.some(theirs)) await env.KV.put(`recent:${slug}`, JSON.stringify(rows.map((r) => (theirs(r) ? { ...r, u: "anonymous", si: "" } : r))));
}

async function clearViewer(env, slug, guest) {
  const stats = await env.KV.get(`sstats:${slug}`, "json");
  const left = withoutViewer(stats?.viewers, guest.email);
  if (left) await env.KV.put(`sstats:${slug}`, JSON.stringify({ ...stats, viewers: left }));
}

// null: this address is not there.
function withoutViewer(viewers, email) {
  const rows = Object.entries(viewers || {});
  const left = rows.filter(([who]) => lower(who) !== email);
  return left.length < rows.length ? Object.fromEntries(left) : null;
}

// Events in KV are from before SQLite, or from a day when it did not answer.
async function clearOldEvents(env, guest) {
  const [days, single] = await Promise.all(["events:day:", "ev:"].map((prefix) => listAll(env.KV, { prefix })));
  await Promise.all([
    ...["events:recent", ...days.map((k) => k.name)].map(async (name) => {
      const { value, metadata } = await env.KV.getWithMetadata(name, "json");
      const rows = value || [];
      const theirs = withVisitor(rows).map(guest.is);
      const expiration = days.find((k) => k.name === name)?.expiration;
      if (theirs.includes(true)) await env.KV.put(name, JSON.stringify(rows.filter((_, i) => !theirs[i])), { ...(metadata && { metadata }), ...(expiration && { expiration }) });
    }),
    ...single.map(async ({ name }) => {
      const record = await env.KV.get(name, "json");
      if (record && guest.is(record)) await env.KV.delete(name);
    }),
  ]);
}

async function clearOutside(env, guest) {
  const [links, shares] = await Promise.all(["recent:", "sstats:"].map((prefix) => listAll(env.KV, { prefix })));
  const slugs = (keys) => keys.map(({ name }) => name.slice(name.indexOf(":") + 1));
  const [favourites, comments] = await Promise.all([
    dropGuestFavs(env, guest),
    dropGuestComments(env, guest),
    clearOldEvents(env, guest),
    ...slugs(links).map((slug) => clearUploads(env, slug, guest)),
    ...(guest.email ? [dropProfile(env, guest.email), dropFollower(env, guest.email), ...slugs(shares).map((slug) => clearViewer(env, slug, guest))] : []),
  ]);
  return { favourites, comments };
}

// ---- Inside ----

// Whole addresses and ids only: "ann@x.com" is not in "joann@x.com" or "ann@x.com.au".
const PART = "[\\p{L}\\p{N}_%+-]";
const wholeWord = (word) => new RegExp(`(?<!${PART}|${PART}\\.)${word.replace(/[\\^$.*+?()[\]{}|/]/g, "\\$&")}(?!${PART}|\\.${PART})`, "u");

function clearLog(db, { email, dids, fps, names }) {
  const words = [email, ...dids, ...fps, ...[...names].map((name) => `"uploader":${JSON.stringify(name)}`)].filter(Boolean).map((word) => wholeWord(lower(word)));
  // Not in SQL: its lower() leaves É as it is.
  for (const { id, message, detail } of db.exec("SELECT id, message, detail FROM app_log").toArray()) {
    const line = lower(`${message} ${detail || ""}`);
    if (words.some((word) => word.test(line))) db.exec("DELETE FROM app_log WHERE id = ?", id);
  }
}

function clearSessions(db, { email, dids, fps, visits }) {
  if (email) db.exec("DELETE FROM sessions WHERE lower(email) = ?", email);
  // One without an account, on a device of this person. Equal phones can have the same fingerprint, so it counts only where there is no device.
  for (const id of [...dids, ...visits]) db.exec("DELETE FROM sessions WHERE COALESCE(email, '') = '' AND (key = ? OR did = ?)", id, id);
  for (const id of fps) db.exec("DELETE FROM sessions WHERE COALESCE(email, '') = '' AND COALESCE(did, '') = '' AND fp = ?", id);
}

function clearViewers(db, email) {
  for (const { slug, viewers_json } of db.exec("SELECT slug, viewers_json FROM share_stats").toArray()) {
    const left = withoutViewer(JSON.parse(viewers_json || "{}"), email);
    if (left) db.exec("UPDATE share_stats SET viewers_json = ? WHERE slug = ?", JSON.stringify(left), slug);
  }
}

function clearTables(db, guest) {
  const { key, email, dids, fps } = guest;
  for (const id of guest.events) db.exec("DELETE FROM activity_events WHERE id = ?", id);
  for (const upload of guest.uploads) {
    const at = upload.indexOf(" ");
    const [slug, id] = [upload.slice(0, at), upload.slice(at + 1)];
    // The page has an id of its own, and names the upload inside of its events.
    const pages = db.exec("SELECT DISTINCT session_id FROM telemetry_batches WHERE slug = ? AND (session_id = ? OR instr(events_json, ?) > 0)", slug, id, JSON.stringify(id)).toArray();
    for (const { session_id } of pages) db.exec("DELETE FROM telemetry_batches WHERE slug = ? AND session_id = ? AND (session_id <> '' OR instr(events_json, ?) > 0)", slug, session_id, JSON.stringify(id));
  }
  clearLog(db, guest);
  clearSessions(db, guest);
  if (email) {
    db.exec("DELETE FROM telemetry_batches WHERE lower(viewer) = ?", email);
    clearViewers(db, email);
    db.exec("DELETE FROM suggestions WHERE lower(email) = ?", email);
    db.exec("DELETE FROM aliases WHERE lower(email) = ?", email);
    db.exec("DELETE FROM identities WHERE lower(email) = ?", email);
  }
  const keys = Object.entries({ device: dids, fp: fps }).flatMap(([kind, ids]) => [...ids].map((id) => [kind, id].join(":")));
  for (const id of [key, ...keys]) {
    db.exec("DELETE FROM suggestions WHERE key = ?", id);
    db.exec("DELETE FROM aliases WHERE key = ?", id);
  }
}

// POST https://live.internal/forget {key}
export async function forgetGuest(live, key) {
  // What waits in memory is written first, so that it is found.
  await live.completions.flush();
  await live.analytics.flushKV(live.env);
  if (live.completions.size || live.analytics.hasPending()) throw new Error("the last uploads are not saved yet");
  // A flush reads a list, and writes it back later: beside this it would bring back what goes.
  return live.completions.alone(() => live.analytics.alone(() => clearGuest(live, key)));
}

async function clearGuest(live, key) {
  const db = live.state.storage.sql;
  const guest = guestOf(db, key);
  const gone = await clearOutside(live.env, guest);
  const last = guestOf(db, key); // with what came in meanwhile
  clearTables(db, last);
  const theirs = (s, id) => last.uploads.has(session(s.slug, id)) || last.is({ u: s.uploader, si: id });
  // Before the finished ones: a session that goes stale is written there.
  for (const [id, s] of live.sessions) if (theirs(s, id)) {
    live.sessions.delete(id);
    live.markDirty(id);
  }
  for (const [id, d] of live.digests.map) if (theirs(d, id)) live.digests.map.delete(id);
  await live.keepDone(live.recentDone.filter((s) => !theirs(s, s.id)));
  return { ok: true, events: last.events.length, ...gone };
}

// POST /api/admin/people/forget {key}
export async function adminForget(request, env) {
  const b = await request.json().catch(() => ({}));
  const key = cleanText(b.key || "", 200);
  if (!/^(email|device|fp|name|session):./.test(key)) return json({ error: "key required" }, 400);
  const r = await liveStub(env).fetch("https://live.internal/forget", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ key }) });
  return json(await r.json().catch(() => ({ error: "unavailable" })), r.status);
}
