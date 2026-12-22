import { ago } from "./admin-data-v3.js";

// Who a guest is, what they did, and what blocking them covers.
// No DOM here: scripts/admin-people-test.mjs runs it.
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
const newest = (list) => list.reduce((a, b) => (b.last > a.last ? b : a));

export const oneVisit = (p) => p.key.startsWith("session:");

// A typed name is only a claim, so a signed-in guest goes by the account.
export function nameOf(p) {
  if (p.emails[0]) return p.emails[0];
  if (p.names[0]) return p.names[0];
  const city = (p.places[0] || "").split(",")[0];
  return city ? `Unknown · ${city}` : "Unknown";
}
export const known = (p) => !!(p.emails[0] || p.names[0]);

// How sure a suggested match is: the level gives the colour, the words say it.
export const sureness = (c) => (c >= 0.8 ? ["high", `${Math.round(c * 100)}% sure`] : ["low", `Only ${Math.round(c * 100)}% sure`]);

// What was joined to an account: a typed name, a device, or one visit. The key takes it off again.
export function joined(p) {
  return (p.aliases || []).map((key) => {
    const [, kind, value] = key.match(/^([a-z]+):(.*)$/s) || [];
    if (kind === "name") return { key, icon: "user", text: `“${value}”`, name: true };
    if (kind === "session") return { key, icon: "eye", text: "One visit" };
    return { key, icon: "smartphone", text: p.devices.find((d) => d.id === value)?.os || "A device" };
  });
}

// ---- People ----

export const problemText = (t) => (t === "lock" ? "Wrong passwords" : "Had an error");

// What the row says: the newest place this guest used, and what they did there.
export function lastThing(p, view = "all") {
  const uploads = p.links.filter((l) => l.files);
  if (view === "problems" || (p.problem && !p.links.length && !p.shares.length)) return { icon: "alert", what: problemText(p.problem.t), slug: p.problem.s, label: p.problem.l, of: "", at: p.problem.at };
  const sent = (l) => ({ icon: "upload", what: `Sent ${plural(l.files, "file")}`, slug: l.slug, label: l.label, of: "drop", at: l.last });
  if (view === "uploads") return sent(newest(uploads));
  const share = p.shares.length && newest(p.shares);
  const drop = p.links.length && newest(p.links);
  if (view === "views" || (share && (!drop || share.last > drop.last))) return { icon: "eye", what: "Viewed", slug: share.slug, label: share.label, of: "share", at: share.last };
  if (!drop) return { icon: "eye", what: "Visited", slug: "", label: "", of: "", at: p.last };
  return drop.files ? sent(drop) : { icon: "eye", what: "Opened, sent nothing", slug: drop.slug, label: drop.label, of: "drop", at: drop.last };
}

const VIEWS = { all: () => true, uploads: (p) => p.links.some((l) => l.files), views: (p) => p.shares.length > 0, problems: (p) => !!p.problem };
export function peopleRows(people, { view = "all", q = "" } = {}) {
  const find = q.trim().toLowerCase();
  return people
    .filter((p) => VIEWS[view](p) && [...p.emails, ...p.names, ...p.places, ...p.links.map((l) => l.label), ...p.shares.map((s) => s.label), nameOf(p)].some((v) => v.toLowerCase().includes(find)))
    .map((p) => ({ p, ...lastThing(p, view) }))
    .sort((a, b) => b.at - a.at);
}

// ---- Activity ----

// "file" is written when files are safe in Drive, once per batch, so batches of
// one upload are added up. "sessionclose" says the same thing and is left out.
const SAY = {
  file: (e) => ["uploads", "upload", `Sent ${plural(e.n || 1, "file")}`, "drop"],
  open: () => ["views", "eye", "Opened", "drop"],
  "share-open": () => ["views", "eye", "Viewed", "share"],
  "share-dl": (e) => ["views", "download", e.f ? `Downloaded ${e.f}` : "Downloaded", "share"],
  lock: (e) => ["problems", "alert", e.s ? problemText("lock") : "Wrong admin token", ""],
  "global-lock": () => ["problems", "alert", "Wrong passwords from many places", ""],
  clienterror: () => ["problems", "alert", problemText("clienterror"), "drop"],
};

export function feed(events, { view = "all", q = "", people = new Map(), names = new Map() } = {}) {
  const batches = new Map();
  const out = [];
  for (const e of events) {
    if (!SAY[e.t]) continue;
    const batch = e.t === "file" && e.si && batches.get(`${e.si}\n${e.s}\n${e.k}`);
    if (batch) {
      batch.n += e.n || 1;
      continue;
    }
    const own = { ...e, n: e.n || (e.t === "file" ? 1 : 0) };
    if (e.t === "file" && e.si) batches.set(`${e.si}\n${e.s}\n${e.k}`, own);
    out.push(own);
  }
  const find = q.trim().toLowerCase();
  const rows = [];
  for (const e of out) {
    const [kind, icon, what, of] = SAY[e.t](e);
    if (view !== "all" && kind !== view) continue;
    const p = people.get(e.k);
    const who = p ? nameOf(p) : e.e || e.u || (e.c?.l ? `Unknown · ${e.c.l.split(",")[0]}` : "Unknown");
    const where = e.l || names.get(`${of || "drop"}:${e.s}`) || names.get(`share:${e.s}`) || e.s || "";
    if (![who, what, where].some((v) => v.toLowerCase().includes(find))) continue;
    const last = rows.at(-1);
    if (last && last.key === (e.k || "") && last.who === who && last.what === what && last.where === where && e.t !== "file") last.times += 1;
    else rows.push({ key: e.k || "", page: !!p, who, icon, what, where, slug: e.s || "", of, at: e.at, times: 1, on: [e.c?.o, e.c?.l?.split(",")[0]].filter(Boolean).join(" · ") });
  }
  return rows;
}

// The server's day rows are UTC and `before` is not included, so today needs tomorrow's date.
export const tomorrow = (now = Date.now()) => new Date(now + 86400_000).toISOString().slice(0, 10);

// ---- Blocking ----

// A block covers accounts, device cookies and browser fingerprints. The server
// finds a guest's devices by fingerprint too, so its answer can hold somebody
// else's: anything another account also uses is left out and reported.
export function blockTargets(key, emails, { sessions = [], events = [] }) {
  const mine = new Set([...(key.startsWith("email:") ? [key.slice(6)] : []), ...emails].map((e) => e.toLowerCase()));
  const foreign = new Set(sessions.filter((s) => s.email && !mine.has(s.email.toLowerCase())).flatMap((s) => [s.did, s.fp]).filter(Boolean));
  const seen = new Set([...events.flatMap((e) => [e.d, e.p]), key.replace(/^(device|fp):/, "")].filter(Boolean));
  const own = [
    ...sessions.filter((s) => !s.email || mine.has(s.email.toLowerCase())).filter((s) => s.email || seen.has(s.did || s.fp)),
    ...events.filter((e) => e.d || e.p).map((e) => ({ did: e.d, fp: e.p, os: e.c?.o, loc: e.c?.l })),
  ];
  const devices = new Map();
  let shared = 0;
  const skipped = new Set();
  for (const { did, fp, os, loc } of own) {
    const id = did || fp;
    if (!id || devices.has(id)) {
      if (id && fp && !foreign.has(fp)) devices.get(id).fp ||= fp;
      continue;
    }
    if (foreign.has(id)) {
      if (!skipped.has(id)) shared += 1;
      skipped.add(id);
      continue;
    }
    devices.set(id, { did: did || "", fp: fp && !foreign.has(fp) ? fp : "", name: [os || "Unknown device", (loc || "").split(",")[0]].filter(Boolean).join(" · ") });
  }
  const list = [...devices.values()];
  const items = [...[...mine].map((value) => ({ kind: "email", value })), ...list.filter((d) => d.did).map((d) => ({ kind: "device", value: d.did })), ...[...new Set(list.map((d) => d.fp).filter(Boolean))].map((value) => ({ kind: "fp", value }))];
  return { emails: [...mine], devices: list, shared, items };
}

export const covers = (emails, devices) => [devices && plural(devices, "device"), emails && (emails === 1 ? "email" : `${emails} emails`)].filter(Boolean).join(" · ");

// Rows saved together are one person. Blocks made on the v2 page have no name.
export function blockedPeople(bans) {
  const groups = new Map();
  for (const b of bans) {
    const id = b.who ? `${b.at}\n${b.who}` : `${b.kind}\n${b.value}`;
    if (!groups.has(id)) groups.set(id, { who: b.who || (b.kind === "email" ? b.value : `Device ${b.value.slice(0, 6)}`), reason: b.reason || "", at: b.at, items: [] });
    groups.get(id).items.push({ kind: b.kind, value: b.value });
  }
  const n = (g, kind) => g.items.filter((x) => x.kind === kind).length;
  return [...groups.values()].map((g) => ({ ...g, covers: covers(n(g, "email"), Math.max(n(g, "device"), n(g, "fp"))) })).sort((a, b) => b.at - a.at);
}

// ---- CSV ----

// Guests type their own names, and a spreadsheet runs a cell that starts like a formula.
const cell = (v) => {
  const text = String(v ?? "");
  return `"${(/^[=+\-@\t\r]/.test(text) ? `'${text}` : text).replaceAll('"', '""')}"`;
};
export const csv = (head, rows) => `\uFEFF${[head, ...rows].map((r) => r.map(cell).join(",")).join("\r\n")}\r\n`;

const short = (at) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(new Date(at).getFullYear() === new Date().getFullYear() ? {} : { year: "numeric" }) });
export { ago, short };

// The newest days, asked again, in front of what "Load earlier" already brought.
export function joinDays(had, { days = [], oldest = "" }) {
  // A tab that slept for days has a hole between the two: start again.
  if (had.at && new Date(had.at).toISOString().slice(0, 10) < oldest) return { days, oldest };
  const kept = had.days.filter((d) => d.day < oldest);
  return { days: [...days, ...kept], oldest: kept.length ? had.oldest : oldest };
}
