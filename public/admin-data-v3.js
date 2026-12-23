// Numbers and sentences for the v3 admin home. No DOM here: scripts/admin-v3-test.mjs runs it.
import { dropNotes } from "./admin-lists-data-v3.js";

const DAY = 86400_000;
const dayKey = (at) => new Date(at).toISOString().slice(0, 10); // the server's day rows are UTC
const sum = (rows, key) => rows.reduce((n, r) => n + (Number(r[key]) || 0), 0);
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

// One value per day, oldest first, with quiet days as 0.
export function daily(rows, key, days, now = Date.now()) {
  const byDay = new Map(rows.map((r) => [r.day, Number(r[key]) || 0]));
  return Array.from({ length: days }, (_, i) => {
    const day = dayKey(now - (days - 1 - i) * DAY);
    return { day, v: byDay.get(day) || 0 };
  });
}

// This month so far against the same number of days of the month before, so
// the 3rd of a month is not compared with 30 days.
export function monthToDate(rows, now = Date.now()) {
  const today = dayKey(now);
  const [year, month] = today.split("-").map(Number);
  const before = new Date(Date.UTC(year, month - 2, 1));
  const prefix = before.toISOString().slice(0, 8);
  const bytes = sum(rows.filter((r) => r.day.startsWith(today.slice(0, 8))), "bytes");
  const last = sum(rows.filter((r) => r.day.startsWith(prefix) && r.day.slice(8) <= today.slice(8)), "bytes");
  const name = before.toLocaleDateString("en-GB", { month: "short", timeZone: "UTC" });
  return { bytes, change: last ? Math.round((bytes / last - 1) * 100) : null, name };
}

// Live socket messages: a snapshot replaces the list, a patch changes parts of it.
export function mergeLive(active, msg) {
  if (msg.type === "snapshot") return msg.active || [];
  if (msg.type !== "patch") return active;
  const byId = new Map(active.map((x) => [x.id, x]));
  for (const x of msg.updated || []) byId.set(x.id, x);
  for (const id of msg.removed || []) byId.delete(id);
  return [...byId.values()].sort((a, b) => b.lastSeen - a.lastSeen);
}

function liveState(x, now = Date.now(), driveDown = false) {
  const files = `${x.done || 0} of ${x.count || 0}`;
  const live = x.state === "uploading" && !driveDown;
  if (live && !x.paused) {
    const parts = [files, x.total ? `${fmtBytes(x.sent || 0)} of ${fmtBytes(x.total)}` : fmtBytes(x.sent || 0)];
    if (x.eta) parts.push(x.eta < 60 ? "under a minute left" : `${Math.round(x.eta / 60)} min left`);
    return { status: parts.join(" · "), pill: x.speed ? `${fmtBytes(x.speed)}/s` : "Live", stale: false };
  }
  if (driveDown) return { status: `Paused until Drive reconnects · ${files}`, pill: "Stale", stale: true };
  if (live) return { status: `Paused by the guest · ${files}`, pill: "Paused", stale: true };
  if (x.state === "error") return { status: `Stopped with an error · ${files}`, pill: "Error", stale: true };
  const min = Math.floor((now - (x.lastSeen || now)) / 60_000);
  return { status: `No update for ${min < 1 ? "a moment" : `${min} min`} · ${files}`, pill: "Stale", stale: true };
}

// Files the guest will still send. Failed ones are over until they are retried.
const waiting = (x) => Math.max(0, (x.count || 0) - (x.done || 0) - (x.error || 0));
const OVER = ["error", "warning", "canceled", "skipped", "done"];
export function liveRow(x, now, driveDown) {
  const files = x.files || [];
  const going = files.filter((f) => !OVER.includes(f.state)).length;
  const queued = Math.max(0, waiting(x) - going);
  const queue = [going && `${plural(going, "file")} on the way`, queued && `${queued.toLocaleString()} waiting`].filter(Boolean).join(" · ");
  return { ...liveState(x, now, driveDown), files, queued, queue };
}

// Oldest first: the newest message must not make the rows change places.
export const liveOrder = (live) => live.filter((x) => x.state !== "done").sort((a, b) => (a.startedAt || 0) - (b.startedAt || 0) || a.id.localeCompare(b.id));
export function liveSum(live, driveDown = false) {
  const going = live.filter((x) => x.state === "uploading");
  if (!going.length || driveDown) return "";
  const speed = sum(going, "speed");
  return [speed && `${fmtBytes(speed)}/s`, `${plural(going.reduce((n, x) => n + waiting(x), 0), "file")} left`].filter(Boolean).join(" · ");
}
export function finishedLine(x) {
  const time = x.duration < 60 ? `${x.duration || 1} s` : `${Math.round(x.duration / 60)} min`;
  return x.stopped ? `stopped after ${x.files || 0} of ${plural(x.count || 0, "file")}` : `${plural(x.files || 0, "file")}, ${fmtBytes(x.bytes || 0)} in ${time}`;
}
export function initials(name) {
  const [a = "?", b = ""] = String(name || "").trim().split(/\s+/);
  return ((a[0] || "?") + (b[0] || "")).toUpperCase();
}

export function ago(at, now = Date.now()) {
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h ago`;
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

// ---- Drops ----

const dayOf = (at) => new Date(at).toISOString().slice(0, 10);
export function dayText(day, now = Date.now()) {
  if (day === dayOf(now)) return "Today";
  if (day === dayOf(now - 86400_000)) return "Yesterday";
  const year = day.slice(0, 4) === dayOf(now).slice(0, 4) ? undefined : "numeric";
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year, timeZone: "UTC" });
}

// What guests did last. The feed and the live list know the minute; for
// anything older the server's per-day totals know the day (lastDay).
const BY_OWNER = /^(link|share)(new|edit|del)$|^(filedel|lock|global-lock|livedismiss)$/;
export function lastActive(x, { events = [], live = [], share = false } = {}, now = Date.now()) {
  const seen = events.filter((e) => e.s === x.slug && !BY_OWNER.test(e.t) && e.t.startsWith("share") === share).map((e) => e.at);
  if (!share) seen.push(...live.filter((s) => s.slug === x.slug).map((s) => s.lastSeen));
  const at = Math.max(0, ...seen);
  // Floored to the minute: the live list ticks every few seconds, and a new
  // number each time would rebuild and reorder the table under the pointer.
  if (at && now - at < 86400_000) return { at: at - (at % 60_000), text: ago(at, now) };
  const day = [x.lastDay, at && dayOf(at)].filter(Boolean).sort().at(-1);
  return day ? { at: Math.max(at, Date.parse(day)), text: dayText(day, now) } : { at: 0, text: Object.values(x.stats || {}).some(Boolean) ? "–" : "Not used yet" };
}

// Archived and past-date links are both closed to guests, so both sit under Ended.
const STATES = { active: ["open", "Open"], paused: ["paused", "Paused"], expired: ["ended", "Ended"], archived: ["ended", "Archived"] };
export const linkStatus = (link) => {
  const [group, text] = STATES[link.state] || STATES.active;
  return { group, text };
};

const SORTS = { name: (a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }), files: (a, b) => a.files - b.files, size: (a, b) => a.bytes - b.bytes, last: (a, b) => a.last.at - b.last.at };
export function dropRows({ overview, live = [] }, { filter = "all", q = "", sort = "last", asc = false } = {}, now = Date.now()) {
  const find = q.trim().toLowerCase();
  return (overview.links || [])
    .map((l) => ({
      slug: l.slug, label: l.label, folderId: l.folderId, archived: l.archived, disabled: l.disabled, createdAt: l.createdAt,
      status: linkStatus(l), notes: dropNotes(l, now), files: l.stats.files, bytes: l.stats.bytes,
      sending: live.filter((s) => s.slug === l.slug && s.state === "uploading").length,
      last: lastActive(l, { events: overview.events, live }, now),
    }))
    .filter((r) => (filter === "all" || r.status.group === filter) && (!find || `${r.label} ${r.slug}`.toLowerCase().includes(find)))
    .sort((a, b) => SORTS[sort](a, b) * (asc ? 1 : -1) || b.createdAt - a.createdAt);
}

const OTHERS = { open: "paused or ended", paused: "open or ended", ended: "open or paused" };
export const noRows = (filter, q, what = "drop") => q.trim()
  ? { title: `Nothing matches “${q.trim()}”`, body: `Check the spelling, or look in all ${what}s.` }
  : { title: `No ${filter} ${what}s`, body: `Every ${what} is ${OTHERS[filter]}.` };

// Telemetry knows the browser visit, not who it was. Its events carry the id
// of the upload session, which the uploaded files and the live list tie to a name.
export function named(sessions, uploads, live = []) {
  const names = new Map([...uploads.map((u) => [u.si, u.u]), ...live.map((s) => [s.id, s.uploader])]);
  return sessions.map((s) => {
    const id = s.events.find((e) => e.data?.uploadSessionId)?.data.uploadSessionId;
    return { ...s, viewer: s.viewer || (id && names.get(id)) || "" };
  });
}

// Files whose last word was an error and that never arrived. Retries and lost
// connections are not failures: the upload may still have finished.
export function failedFiles(sessions, uploads, live = []) {
  const last = new Map();
  const key = (who, name) => `${who.toLowerCase()}\n${name}`; // two guests can both send IMG_0001.JPG
  const events = named(sessions, uploads, live).flatMap((s) => s.events.map((e) => ({ ...e, who: s.viewer, from: s.viewer || s.sessionId || "" }))).sort((a, b) => a.at - b.at);
  for (const e of events) if (e.name && /^upload_(error|complete|skipped_duplicate)$/.test(e.t)) last.set(key(e.from, e.name), e);
  const arrived = new Set(uploads.map((u) => key(u.u || "", u.n)));
  return [...last.values()].filter((e) => e.t === "upload_error" && !arrived.has(key(e.who, e.name))).map((e) => ({ name: e.name, who: e.who, why: e.data?.message || "" }));
}

// One row per person: who is sending now first, then who had trouble.
const FILE_SORTS = { new: (a, b) => b.at - a.at, old: (a, b) => a.at - b.at, size: (a, b) => b.s - a.s, name: (a, b) => a.n.localeCompare(b.n, undefined, { numeric: true }) };
export function people(uploads, live = [], failed = [], { q = "", sort = "new" } = {}) {
  const find = q.trim().toLowerCase();
  const rows = new Map();
  const row = (name) => {
    const key = (name || "anonymous").toLowerCase();
    if (!rows.has(key)) rows.set(key, { name: name || "anonymous", files: [], bytes: 0, live: null, failed: [], at: 0 });
    return rows.get(key);
  };
  for (const u of uploads) {
    if (find && !`${u.n} ${u.u}`.toLowerCase().includes(find)) continue;
    const r = row(u.u);
    r.files.push(u);
    r.bytes += u.s || 0;
    r.at = Math.max(r.at, u.at);
  }
  if (!find) {
    for (const s of live) row(s.uploader).live = s;
    for (const f of failed) row(f.who).failed.push(f);
  }
  for (const r of rows.values()) r.files.sort(FILE_SORTS[sort]);
  const within = { new: (a, b) => b.at - a.at, old: (a, b) => a.at - b.at, size: (a, b) => b.bytes - a.bytes, name: (a, b) => a.name.localeCompare(b.name) }[sort];
  return [...rows.values()].sort((a, b) => !!b.live - !!a.live || !!b.failed.length - !!a.failed.length || within(a, b));
}

// ---- Activity ----

const SENTENCES = {
  sessionclose: (who, where, e) => ["upload", e.n ? `${who} sent ${plural(e.n, "file")} to ${where}` : `${who} left ${where} without sending files`],
  "share-open": (who, where) => ["eye", `${who} viewed ${where}`],
  "share-dl": (who, where) => ["download", `${who} downloaded from ${where}`],
  lock: (who, where) => ["alert", `Too many wrong PINs on ${where}`],
  "global-lock": (who, where) => ["alert", `Wrong PINs from many places on ${where}`],
  autopause: (who, where) => ["alert", `${where} reached its limit and paused`],
  clienterror: (who, where) => ["alert", `${who} hit an error on ${where}`],
  filedel: (who, where) => ["trash", `You deleted a file from ${where}`],
  linknew: (who, where) => ["plus", `You created the drop ${where}`],
  linkdel: (who, where) => ["trash", `You deleted the drop ${where}`],
  sharenew: (who, where) => ["plus", `You created the share ${where}`],
  sharedel: (who, where) => ["trash", `You deleted the share ${where}`],
};

// Newest first; page-tracking events have no sentence and are left out, and
// the same sentence several times in a row becomes one with a count. A drop and
// a share can have the same slug, so `names` is keyed "drop:slug" and "share:slug".
export function activity(events, names = new Map(), limit = 6) {
  const out = [];
  for (const e of events) {
    const say = SENTENCES[e.t];
    if (!say) continue;
    const key = [`${e.t.startsWith("share") ? "share" : "drop"}:${e.s}`, `share:${e.s}`].find((k) => names.has(k));
    const [icon, text] = say(e.u || e.e || "A guest", e.l || names.get(key) || e.s || "a link", e);
    const last = out.at(-1);
    if (last?.text === text) last.times += 1;
    else if (out.length === limit) break;
    else out.push({ icon, text, at: e.at, times: 1, ...(key && { path: `/admin/${key.startsWith("share:") ? "shares" : "links"}/${encodeURIComponent(e.s)}` }) });
  }
  return out;
}

// The words on the printed poster of a drop or a share.
export function posterText(link, word, owner) {
  const who = owner && owner !== "Owner" ? `${owner}’s` : "the owner’s";
  const drop = word === "drop";
  const pin = (link.pin || "").trim();
  const how = drop ? `Scan, add your name, choose photos. Originals go straight to ${who} Google Drive.` : "Scan to open the album and save the photos you like.";
  return {
    title: drop ? "Send us your photos" : "See the photos",
    how: `${how} ${link.requireAuth ? "You sign in with your Google account." : "No app or account needed."}`,
    pin: pin && `${/^\d+$/.test(pin) ? "PIN" : "Password"} ${pin}`,
    until: link.expiresAt ? `open until ${new Date(link.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : "",
  };
}

// Google takes 750 GB of uploads a day from one account. Only what came through drops is known here.
const DAY_CAP = 750 * 1024 ** 3;

// The Drive storage tile and the warnings above it. `quota` is null while Drive cannot be asked.
export function storage(quota, today = 0) {
  const notices = [];
  if (today >= 0.9 * DAY_CAP) notices.push({ kind: "warn", icon: "clock", text: `Google allows 750 GB of uploads a day, and drops took ${fmtBytes(today)} today. If uploads stop, they work again within 24 hours.` });
  if (!quota) return { value: "–", note: "Couldn’t check", level: "", notices };
  const { limit, usage, free, full } = quota;
  if (!limit) return { value: fmtBytes(usage), note: "No limit", level: "", notices };
  const pct = Math.min(100, Math.floor((100 * usage) / limit));
  const of = `${fmtBytes(usage)} of ${fmtBytes(limit)}`;
  const level = full ? "full" : pct >= 90 ? "near" : "";
  if (full) notices.unshift({ kind: "err", icon: "alert", action: "Free up space", text: "Drive is full. Drops are closed and guests see “Not accepting files right now”. Free up space or get more from Google." });
  if (level === "near") notices.unshift({ kind: "warn", icon: "drive", action: "Review duplicates", text: `Drive is ${pct}% full (${of}). Uploads stop when it’s full; Gmail and Photos too.` });
  return { value: of, note: `${pct}% used · ${fmtBytes(free)} free`, level, notices };
}
