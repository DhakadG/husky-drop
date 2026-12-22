// Numbers and sentences for the v3 admin home. No DOM here: scripts/admin-v3-test.mjs runs it.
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

export const failedJobs = (pipelines) => (pipelines?.shareIndex?.shares || []).filter((x) => !x.active && x.last?.status === "failed");

export function liveRow(x, now = Date.now(), driveDown = false) {
  const files = `${x.done || 0} of ${x.count || 0}`;
  const live = x.state === "uploading" && !driveDown;
  if (live && !x.paused) {
    const parts = [files, fmtBytes(x.sent || 0)];
    if (x.eta) parts.push(x.eta < 60 ? "under a minute left" : `${Math.round(x.eta / 60)} min left`);
    return { status: parts.join(" · "), pill: x.speed ? `${fmtBytes(x.speed)}/s` : "Live", stale: false };
  }
  if (driveDown) return { status: `Paused until Drive reconnects · ${files}`, pill: "Stale", stale: true };
  if (live) return { status: `Paused by the guest · ${files}`, pill: "Paused", stale: true };
  if (x.state === "error") return { status: `Stopped with an error · ${files}`, pill: "Error", stale: true };
  const min = Math.floor((now - (x.lastSeen || now)) / 60_000);
  return { status: `No update for ${min < 1 ? "a moment" : `${min} min`} · ${files}`, pill: "Stale", stale: true };
}

export function ago(at, now = Date.now()) {
  const min = Math.floor((now - at) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h ago`;
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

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
// the same sentence several times in a row becomes one with a count.
export function activity(events, names = new Map(), limit = 6) {
  const out = [];
  for (const e of events) {
    const say = SENTENCES[e.t];
    if (!say) continue;
    const [icon, text] = say(e.u || e.e || "A guest", e.l || names.get(e.s) || e.s || "a link", e);
    const last = out.at(-1);
    if (last?.text === text) last.times += 1;
    else if (out.length === limit) break;
    else out.push({ icon, text, at: e.at, times: 1 });
  }
  return out;
}
