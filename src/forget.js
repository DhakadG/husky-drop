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
export function guestOf(sql, key) {
  const ids = identityMap(sql);
  const all = withVisitor(sql.exec("SELECT id, record_json FROM activity_events WHERE json_valid(record_json)").toArray().map((row) => ({ ...JSON.parse(row.record_json), row: row.id })));
  const events = all.filter((r) => personKey(r, ids) === key);
  const [kind, value] = [key.slice(0, key.indexOf(":")), key.slice(key.indexOf(":") + 1)];
  const email = kind === "email" ? value : "";
  // A device that two accounts use belongs to the last one that signed in there.
  const own = (owner) => !owner || owner === email;
  const rows = email ? sql.exec("SELECT did, fp FROM sessions WHERE lower(email) = ?", email).toArray() : [];
  const known = email ? [...ids].filter(([, who]) => lower(who.email) === email).map(([did]) => did) : [];
  const [dids, fps] = [
    [...events.map((r) => r.d), ...rows.map((r) => r.did), ...known, kind === "device" && value].filter((id) => id && own(lower(ids.get(id)?.email))),
    [...events.map((r) => r.p), ...rows.map((r) => r.fp), kind === "fp" && value].filter((id) => id && own(ids.aliases.get(`fp:${id}`))),
  ].map((list) => new Set(list));
  const names = new Set(events.filter((r) => typedName(r)).map((r) => r.u));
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

function clearLog(sql, { email, dids, fps, names }) {
  const words = [email, ...dids, ...fps, ...[...names].map((name) => `"uploader":${JSON.stringify(name)}`)].filter(Boolean);
  for (const word of words) sql.exec("DELETE FROM app_log WHERE instr(lower(message || ' ' || COALESCE(detail, '')), ?) > 0", lower(word));
}

function clearSessions(sql, { email, dids, fps, visits }) {
  if (email) sql.exec("DELETE FROM sessions WHERE lower(email) = ?", email);
  // One without an account, on a device of this person.
  for (const id of [...dids, ...fps, ...visits]) sql.exec("DELETE FROM sessions WHERE COALESCE(email, '') = '' AND (key = ? OR did = ? OR fp = ?)", id, id, id);
}

function clearViewers(sql, email) {
  for (const { slug, viewers_json } of sql.exec("SELECT slug, viewers_json FROM share_stats").toArray()) {
    const left = withoutViewer(JSON.parse(viewers_json || "{}"), email);
    if (left) sql.exec("UPDATE share_stats SET viewers_json = ? WHERE slug = ?", JSON.stringify(left), slug);
  }
}

function clearTables(sql, guest) {
  const { key, email, dids, fps } = guest;
  for (const id of guest.events) sql.exec("DELETE FROM activity_events WHERE id = ?", id);
  for (const upload of guest.uploads) {
    const at = upload.indexOf(" ");
    sql.exec("DELETE FROM telemetry_batches WHERE slug = ? AND session_id = ?", upload.slice(0, at), upload.slice(at + 1));
  }
  clearLog(sql, guest);
  clearSessions(sql, guest);
  if (email) {
    sql.exec("DELETE FROM telemetry_batches WHERE lower(viewer) = ?", email);
    clearViewers(sql, email);
    sql.exec("DELETE FROM suggestions WHERE lower(email) = ?", email);
    sql.exec("DELETE FROM aliases WHERE lower(email) = ?", email);
    sql.exec("DELETE FROM identities WHERE lower(email) = ?", email);
  }
  const keys = Object.entries({ device: dids, fp: fps }).flatMap(([kind, ids]) => [...ids].map((id) => [kind, id].join(":")));
  for (const id of [key, ...keys]) {
    sql.exec("DELETE FROM suggestions WHERE key = ?", id);
    sql.exec("DELETE FROM aliases WHERE key = ?", id);
  }
}

// POST https://live.internal/forget {key}
export async function forgetGuest(live, key) {
  const { sql } = live.state.storage;
  // What waits in memory is written first, so that it is found.
  await live.completions.flush();
  await live.analytics.flushKV(live.env);
  if (live.completions.size || live.analytics.hasPending()) throw new Error("the last uploads are not saved yet");
  const guest = guestOf(sql, key);
  const gone = await clearOutside(live.env, guest);
  const last = guestOf(sql, key); // with what came in meanwhile
  clearTables(sql, last);
  await live.keepDone(live.recentDone.filter((s) => !last.uploads.has(session(s.slug, s.id)) && !last.is({ u: s.uploader, si: s.id })));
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
