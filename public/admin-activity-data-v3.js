import { nameOf, problemText } from "./admin-people-data-v3.js";

// What happened on the links: which events count, how they read, and the
// filters over them. No DOM here: scripts/admin-people-test.mjs runs it.
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

// The server counts the files of one batch of looking only in its message.
const looked = (e) => (e.t === "share-browse" ? Number(/viewed (\d+) file/.exec(e.m || "")?.[1]) || 0 : 1);
const viewed = (e) => ["views", "images", e.n ? `Viewed ${plural(e.n, "file")}` : "Looked through folders", "share"];
const failed = (of, text = problemText("clienterror")) => (e) => ["problems", "alert", typeof text === "function" ? text(e) : text, of];
const own = (icon, text, of) => (e) => ["you", icon, typeof text === "function" ? text(e) : text, of];

// "file" is written when files are safe in Drive, once per batch, so batches of
// one upload are added up. "sessionclose" says the same thing and is left out,
// as are progress, clicks and timing samples.
const SAY = {
  file: (e) => ["uploads", "upload", `Sent ${plural(e.n || 1, "file")}`, "drop"],
  start: () => ["uploads", "play", "Started sending", "drop"],
  open: () => ["opens", "eye", "Opened", "drop"],
  "share-open": () => ["opens", "eye", "Opened", "share"],
  "share-browse": viewed,
  "share-view": viewed,
  "share-dl": (e) => ["downloads", "download", e.f ? `Downloaded ${e.f}` : "Downloaded", "share"],
  lock: (e) => ["problems", "alert", e.s ? problemText("lock") : "Wrong admin token", ""],
  "global-lock": failed("", "Wrong passwords from many places"),
  autopause: failed("drop", "Paused itself at its limit"),
  clienterror: failed("drop"),
  "drop-client_error": failed("drop"),
  "drop-upload_error": failed("drop", (e) => (e.f ? `Couldn’t send ${e.f}` : "Couldn’t send a file")),
  "share-client_error": failed("share"),
  "share-promise_rejection": failed("share"),
  "share-zip_failed": failed("share", "A ZIP download failed"),
  linknew: own("plus", "Made this drop", "drop"),
  linkedit: own("edit", "Changed this drop", "drop"),
  linkdel: own("trash", "Deleted this drop", "drop"),
  sharenew: own("plus", "Made this share", "share"),
  shareedit: own("edit", "Changed this share", "share"),
  sharedel: own("trash", "Deleted this share", "share"),
  filedel: own("trash", (e) => (e.f ? `Deleted ${e.f}` : "Deleted a file"), "drop"),
  livedismiss: own("close", "Took an upload off the live list", "drop"),
};

const say = (e) => {
  const [kind, icon, what, of] = SAY[e.t](e);
  return { kind, icon, what, of };
};
const isMine = (e) => say(e).kind === "you";
const sum = (list, of) => list.reduce((n, e) => n + of(e), 0);

function whoOf(e, people) {
  if (isMine(e)) return "You";
  const p = people.get(e.k);
  return p ? nameOf(p) : e.e || e.u || (e.c?.l ? `Unknown · ${e.c.l.split(",")[0]}` : "Unknown");
}
const whereOf = (e, of, names) => e.l || names.get(`${of || "drop"}:${e.s}`) || names.get(`share:${e.s}`) || e.s || "";
const linkOf = (e) => (e.s ? `${say(e).of || "any"}:${e.s}` : "");
const keyOf = (e) => (isMine(e) ? "you" : e.k || "");

// ---- Filters ----

export const NO_FILTER = { chip: "all", person: "", link: "", days: 0, q: "" };
// Midnight here, not at the server: "Today" is the reader's day.
// Whole days of the calendar: one of them can have 23 or 25 hours.
export function since(days, now = Date.now()) {
  const d = new Date(now);
  d.setDate(d.getDate() - days + 1);
  return days ? d.setHours(0, 0, 0, 0) : 0;
}

const LINKS = { "": () => true, drops: (e) => say(e).of === "drop", shares: (e) => say(e).of === "share", you: isMine };
// Wrong passwords do not say if the link was a drop or a share.
const onLink = (e, link) => (LINKS[link] ? LINKS[link](e) : linkOf(e) === link || linkOf(e) === `any:${link.split(":")[1]}`);

// Every event that is worth a line, newest first, once.
export function told(events) {
  const seen = new Set();
  return events.filter((e) => {
    const id = [e.at, e.t, e.s, e.k, e.f, e.si].join("\n");
    return SAY[e.t] && !seen.has(id) && seen.add(id);
  });
}

const isBatch = (e) => e.t === "file" && !!e.si;
const batchOf = (e) => `${e.si}\n${e.s}\n${e.k}`;

export function pick(events, filter, { people = new Map(), names = new Map() } = {}, now = Date.now()) {
  const { chip, person, link, days, q } = { ...NO_FILTER, ...filter };
  const from = since(days, now);
  const find = q.trim().toLowerCase();
  const all = told(events);
  // An upload is one line with all its files, so that number is the one to find.
  const sent = new Map();
  for (const e of all) if (isBatch(e)) sent.set(batchOf(e), (sent.get(batchOf(e)) || 0) + (e.n || 1));
  const holds = (e) => {
    const { what, of } = say(isBatch(e) ? { ...e, n: sent.get(batchOf(e)) } : e);
    return [whoOf(e, people), what, whereOf(e, of, names), e.u, e.e, e.f, e.m, e.c?.o, e.c?.l].some((v) => String(v || "").toLowerCase().includes(find));
  };
  return all.filter((e) => (chip === "all" || say(e).kind === chip) && (!person || keyOf(e) === person) && onLink(e, link) && e.at >= from && (!find || holds(e)));
}

export function choices(events, { people = new Map(), names = new Map() } = {}) {
  const who = new Map();
  const links = new Map();
  for (const e of told(events)) {
    if (!isMine(e) && e.k) who.set(e.k, whoOf(e, people));
    const { of } = say(e);
    if (of && e.s) links.set(linkOf(e), whereOf(e, of, names));
  }
  const byName = (map) => [...map].sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric: true }));
  return { people: byName(who), drops: byName(links).filter(([k]) => k.startsWith("drop:")), shares: byName(links).filter(([k]) => k.startsWith("share:")) };
}

export function totals(events) {
  const of = (kind) => events.filter((e) => say(e).kind === kind);
  const files = events.filter((e) => e.t === "file");
  return {
    people: new Set(events.filter((e) => !isMine(e)).map((e) => e.k || e.si).filter(Boolean)).size,
    opens: of("opens").length,
    files: sum(files, (e) => e.n || 1),
    bytes: sum(files, (e) => e.b || 0),
    views: sum(of("views"), looked),
    downloads: of("downloads").length,
    problems: of("problems").length,
  };
}

// ---- Rows ----

// One upload is one line, however many batches it came in.
function joinBatches(events) {
  const batches = new Map();
  const out = [];
  for (const e of events) {
    const id = batchOf(e);
    const had = isBatch(e) && batches.get(id);
    if (had) {
      had.events += 1;
      had.n += e.n || 1;
      had.b += e.b || 0;
      continue;
    }
    const copy = { ...e, n: say(e).kind === "views" ? looked(e) : e.n || (e.t === "file" ? 1 : 0), b: e.b || 0, events: 1 };
    if (isBatch(e)) batches.set(id, copy);
    out.push(copy);
  }
  return out;
}

const alike = (a, b) => a && a.key === b.key && a.who === b.who && a.where === b.where && a.kind === b.kind && a.of === b.of;
export function feed(events, { people = new Map(), names = new Map() } = {}) {
  const rows = [];
  for (const e of joinBatches(events.filter((x) => SAY[x.t]))) {
    const { kind, icon, what, of } = say(e);
    const p = kind !== "you" && people.get(e.k);
    const row = { key: keyOf(e), page: !!p, who: whoOf(e, people), kind, icon, what, where: whereOf(e, of, names), slug: e.s || "", of, at: e.at, times: 1, events: e.events, note: kind === "problems" ? e.m || "" : "", on: [e.c?.o, e.c?.l?.split(",")[0]].filter(Boolean).join(" · "), e };
    const last = rows.at(-1);
    const seen = last?.events || 0;
    if (kind === "views" && alike(last, row)) {
      last.events = seen + row.events;
      last.e.n += e.n;
      last.what = viewed(last.e)[2];
    } else if (e.t !== "file" && alike(last, row) && last.what === what && last.note === row.note) {
      last.times += 1;
      last.events = seen + row.events;
    } else rows.push(row);
  }
  return rows;
}

const localDay = (at) => {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const group = (list, by) => {
  const out = new Map();
  for (const x of list) out.set(by(x), [...(out.get(by(x)) || []), x]);
  return [...out];
};

function visit([key, events], day, ctx) {
  const t = totals(events);
  const did = [t.files && `${plural(t.files, "file")} sent`, t.opens && plural(t.opens, "open"), t.views && `${plural(t.views, "file")} viewed`, t.downloads && plural(t.downloads, "download")].filter(Boolean);
  const rows = feed(events, ctx);
  return { id: `${day}\n${key}`, key: events[0].k && !isMine(events[0]) ? events[0].k : "", who: rows[0].who, page: rows[0].page, from: events.at(-1).at, to: events[0].at, count: events.length, did: did.join(" · ") || (t.problems ? "" : rows[0].what), problems: t.problems, places: [...new Set(rows.map((r) => r.where).filter(Boolean))], rows };
}

// One card per person per day. A guest nobody can name gets one per upload session.
export function visits(events, sort = "newest", ctx = {}) {
  const old = sort === "oldest";
  const order = sort === "most" ? (a, b) => b.count - a.count || b.to - a.to : (a, b) => (b.to - a.to) * (old ? -1 : 1);
  const days = group(events, (e) => localDay(e.at)).map(([day, list]) => ({ day, at: list[0].at, cards: group(list, (e) => keyOf(e) || e.si || `${e.t}${e.s}`).map((g) => visit(g, day, ctx)).sort(order) }));
  if (old) for (const c of days.flatMap((d) => d.cards)) c.rows.reverse();
  return days.sort((a, b) => (b.at - a.at) * (old ? -1 : 1));
}

export function sorted(rows, sort = "newest") {
  if (sort === "oldest") return [...rows].reverse();
  if (sort !== "most") return rows;
  const busy = new Map();
  const by = (r) => r.key || r.e.si || r.who; // two guests can have one name
  for (const r of rows) busy.set(by(r), (busy.get(by(r)) || 0) + r.events);
  return [...rows].sort((a, b) => busy.get(by(b)) - busy.get(by(a)) || a.who.localeCompare(b.who) || by(a).localeCompare(by(b)) || b.at - a.at);
}

// ---- One person's devices ----

const list = (...parts) => parts.filter(Boolean).join(" · ");
const RISKS = [
  ["Blocked by a rule", (m) => m.rule === "block"], ["Tor", (m) => m.tor], ["VPN", (m) => m.vpn], ["Proxy", (m) => m.proxy], ["Data center", (m) => m.datacenter],
  ["Tampered", (m) => m.tampering], ["Hides its identity", (m) => m.antiDetect], ["Known attacker", (m) => m.attackSource], ["Unusually active", (m) => m.highActivity],
  ["Suspicious", (m) => Number(m.suspect) >= 25], ["Several countries in a day", (m) => Number(m.countries24h) > 1],
];
export function device(s, names = new Map()) {
  const m = s.meta || {};
  const browser = m.browserName && m.browserName !== "Chromium-Based Browser" ? m.browserName : m.browser;
  const facts = [
    ["map-pin", "Place", m.city || s.loc], ["wifi", "Network", list(m.asn, m.conn)], ["maximize", "Screen", m.screen], ["clock", "Time zone", m.tz], ["globe", "Language", m.lang],
    ["gauge", "Hardware", list(m.cores && `${m.cores} cores`, m.mem && `${m.mem} GB`, m.touch > 0 && "touch")], ["link", "Last page", s.slug && (names.get(`drop:${s.slug}`) || names.get(`share:${s.slug}`) || s.slug)],
  ].filter(([, , value]) => value);
  return { title: list([s.os, m.osVersion].filter(Boolean).join(" ") || "A device", m.device && m.device !== "Other" && m.device), browser: browser || "", risks: RISKS.filter(([, is]) => is(m)).map(([text]) => text), visits: s.visits || 0, last: s.last, facts };
}
// The server also finds devices by fingerprint, so some belong to another account.
export const ownDevices = (sessions, targets) => sessions.filter((s) => targets.some((d) => (d.did || d.fp) === (s.did || s.fp)));
