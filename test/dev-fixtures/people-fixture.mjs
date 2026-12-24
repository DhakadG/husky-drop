// Fake guests for the v3 People pages. Blocks are kept while the server runs, so
// blocking and unblocking can be tried. The shapes copy src/people.js and src/identity.js.
const back = (min) => Date.now() - min * 60_000;
const DAY = 60 * 24;
const dayOf = (at) => new Date(at).toISOString().slice(0, 10);

const person = (key, over) => ({ key, emails: key.startsWith("email:") ? [key.slice(6)] : [], names: [], devices: [], places: [], first: back(DAY * 40), last: back(1), events: 4, dropOpens: 1, uploads: 0, bytes: 0, shareOpens: 0, views: 0, looked: 0, downloads: 0, errors: 0, links: [], shares: [], aliases: [], ...over });
const used = (slug, label, minutes, files = 0) => ({ slug, label, events: 3, last: back(minutes), files, bytes: files * 9e6 });

const people = (fx) => [
  person("device:d-priya", { names: ["Priya Sharma"], places: ["Mumbai, IN"], uploads: 40, links: [used("himachal", "Himachal trip 2026", 2, 40)], last: back(2) }),
  person("email:rahul@example.com", { names: ["Rahul Mehta"], devices: [{ id: "d-rahul", os: "iPhone" }, { id: "d-rahul-pc", os: "Windows" }], places: ["Mumbai, IN", "Pune, IN"], uploads: 86, shareOpens: 214, looked: 24, downloads: 3, links: [used("himachal", "Himachal trip 2026", 300, 86)], shares: [used("wedding-album", "Wedding · Sana & Kabir", 18)], last: back(18) }),
  person("email:sana@example.com", { names: ["Sana"], places: ["Pune, IN"], shareOpens: 12, shares: [used("wedding-album", "Wedding · Sana & Kabir", 240)], last: back(240) }),
  person("device:d-unknown", { places: ["Mumbai, IN"], problem: { t: "lock", s: "wedding-album", l: "", at: back(65) }, last: back(65) }),
  person("name:ananya", { names: ["Ananya"], uploads: 52, links: [used("himachal", "Himachal trip 2026", DAY, 52)], last: back(DAY) }),
  person("session:v1", { shares: [used("wedding-album", "Wedding · Sana & Kabir", DAY * 3)], shareOpens: 1, last: back(DAY * 3) }),
  ...(fx === "many" ? Array.from({ length: 40 }, (_, i) => person(`device:many-${i}`, { names: [i ? `Guest ${i}` : "<b>A guest with a very long name</b> that goes on and on and never seems to stop"], links: [used("himachal", "Himachal trip 2026", 90 + i * 60, i)], last: back(90 + i * 60) })) : []),
];
const phone = { o: "iPhone", l: "Mumbai, IN" };
const events = [
  { t: "file", at: back(2), s: "himachal", l: "Himachal trip 2026", u: "Priya Sharma", n: 40, si: "up-priya", d: "d-priya", k: "device:d-priya", c: phone },
  { t: "share-open", at: back(18), s: "wedding-album", l: "", u: "rahul@example.com", e: "rahul@example.com", d: "d-rahul", p: "FpRahul", k: "email:rahul@example.com", c: phone },
  { t: "lock", at: back(65), s: "wedding-album", l: "", d: "d-unknown", k: "device:d-unknown", c: phone },
  { t: "lock", at: back(66), s: "wedding-album", l: "", d: "d-unknown", k: "device:d-unknown", c: phone },
  { t: "share-dl", at: back(200), s: "wedding-album", l: "", u: "rahul@example.com", f: "IMG_4411.JPG", d: "d-rahul", k: "email:rahul@example.com", c: phone },
  { t: "file", at: back(300), s: "himachal", l: "Himachal trip 2026", u: "Rahul Mehta", n: 86, si: "up-rahul", d: "d-rahul-pc", p: "FpPc", k: "email:rahul@example.com", c: { o: "Windows", l: "Pune, IN" } },
  { t: "share-browse", at: back(19), s: "wedding-album", l: "", u: "rahul@example.com", e: "rahul@example.com", d: "d-rahul", k: "email:rahul@example.com", c: phone, m: "viewed 24 file(s), browsed 2 folder(s)" },
  { t: "start", at: back(9), s: "himachal", l: "Himachal trip 2026", u: "Priya Sharma", si: "up-priya", d: "d-priya", k: "device:d-priya", c: phone },
  { t: "open", at: back(10), s: "himachal", l: "Himachal trip 2026", d: "d-priya", k: "device:d-priya", c: phone },
  { t: "drop-upload_error", at: back(6), s: "himachal", l: "Himachal trip 2026", f: "VID_0092.MOV", m: "The connection was lost", d: "d-priya", k: "device:d-priya", c: phone },
  { t: "linkedit", at: back(30), s: "himachal", l: "Himachal trip 2026", k: "email:lena@example.com", e: "lena@example.com" },
  { t: "clienterror", at: back(301), s: "himachal", l: "Himachal trip 2026", m: "Script error", d: "d-rahul-pc", k: "email:rahul@example.com", c: { o: "Windows", l: "Pune, IN" } },
  { t: "open", at: back(DAY * 9), s: "himachal", l: "Himachal trip 2026", u: "Ananya", k: "name:ananya", c: null },
  { t: "file", at: back(DAY), s: "himachal", l: "Himachal trip 2026", u: "Ananya", n: 52, si: "up-ananya", k: "name:ananya", c: null },
].sort((a, b) => b.at - a.at);
const session = (did, fp, email, os, loc) => ({ key: did, did, fp, email, os, loc, ua: "", meta: {}, slug: "himachal", first: back(DAY * 9), last: back(20), visits: 4 });
const sessions = [
  { ...session("d-rahul", "FpRahul", "rahul@example.com", "iPhone", "Mumbai, IN"), meta: { osVersion: "19.1", browser: "Safari", screen: "393×852", tz: "Asia/Kolkata", lang: "en-IN", conn: "4g", cores: 6, touch: 5 } },
  { ...session("d-rahul-pc", "FpPc", "rahul@example.com", "Windows", "Pune, IN"), meta: { osVersion: "11", browserName: "Chrome", city: "Pune", asn: "Example Telecom", screen: "1920×1080", tz: "Asia/Kolkata", lang: "en-US", cores: 12, mem: 32, vpn: true, suspect: 31 } },
  session("d-rahul-tab", "", "rahul@example.com", "", ""),
  session("d-sana", "FpPc", "sana@example.com", "Windows", "Pune, IN"),
  session("d-priya", "", "", "iPhone", "Mumbai, IN"),
  session("d-unknown", "FpUnknown", "", "Android", "Mumbai, IN"),
];

let bans = [
  { kind: "email", value: "k.s@example.com", reason: "Asked by Sana", at: back(DAY * 24), who: null },
  { kind: "device", value: "d-unknown", reason: "", at: back(50), who: "Unknown · Mumbai" },
  { kind: "device", value: "d-spam", reason: "Uploaded spam to Wedding album", at: back(DAY * 20), who: "Unknown · Delhi" },
  { kind: "fp", value: "FpSpam", reason: "Uploaded spam to Wedding album", at: back(DAY * 20), who: "Unknown · Delhi" },
];
bans[3].at = bans[2].at;

function ownBans(method, body) {
  if (method === "GET") return { bans };
  const same = (b) => body.items.some((x) => x.kind === b.kind && x.value === b.value);
  bans = bans.filter((b) => !same(b));
  const at = Date.now();
  if (method === "POST") bans = [...body.items.map((x) => ({ ...x, reason: body.reason, who: body.who, at })), ...bans];
  return { ok: true };
}

function eventDays(url) {
  const days = Number(url.searchParams.get("days"));
  const end = Date.parse(url.searchParams.get("before"));
  const list = Array.from({ length: days }, (_, i) => dayOf(end - (i + 1) * 86400_000));
  return { days: list.map((day) => ({ day, events: events.filter((e) => dayOf(e.at) === day && !forgotten.has(e.k)) })), oldest: list.at(-1) };
}

// ---- Matches: joining and dismissing is kept while the server runs. ----
const joins = new Map([["name:rahul m", "rahul@example.com"], ["device:d-rahul-pc", "rahul@example.com"]]);
const guesses = () => [
  { key: "device:d-priya", email: "sana@example.com", confidence: 0.92, reason: "Same iPhone and screen size, both in Mumbai, and both used the Himachal link within an hour." },
  { key: "name:ananya", email: "rahul@example.com", confidence: 0.55, reason: "Same city and the same time of day." },
  { key: "session:gone", email: "rahul@example.com", confidence: 0.8, reason: "" },
];
let matches = guesses();
function suggestions(method, body, fx) {
  if (method === "GET") return { suggestions: ["first", "quiet"].includes(fx) ? [] : matches };
  if (method === "DELETE") matches = matches.filter((x) => x.key !== body.key);
  else if (fx === "many") return { skipped: "no key" };
  else matches = guesses().filter((x) => !joins.has(x.key));
  return { ok: true, suggestions: matches.length };
}
function setAlias({ key, email }) {
  if (email) joins.set(key, email);
  else joins.delete(key);
  return { ok: true };
}
const forgotten = new Set();
const withJoins = (list) => list.filter((p) => !joins.has(p.key) && !forgotten.has(p.key)).map((p) => ({ ...p, aliases: [...joins].filter(([, email]) => p.key === `email:${email}`).map(([key]) => key) }));

// Returns the body for one of these addresses, or null for any other.
export function peopleFixture(method, url, fx, body) {
  const path = url.pathname;
  const none = fx === "first" || fx === "quiet";
  if (path === "/api/admin/bans") return none && method === "GET" ? { bans: [] } : ownBans(method, body);
  if (path === "/api/admin/events") return none ? { ...eventDays(url), days: [] } : eventDays(url);
  if (path === "/api/admin/people") return { people: none ? [] : withJoins(people(fx)) };
  if (path === "/api/admin/people/suggestions") return suggestions(method, body, fx);
  if (path === "/api/admin/people/forget") return forgotten.add(body.key), { ok: true };
  if (path === "/api/admin/people/merge") return setAlias(body);
  if (!path.startsWith("/api/admin/people/")) return null;
  const key = decodeURIComponent(path.slice("/api/admin/people/".length));
  const mine = events.filter((e) => e.k === key);
  const ids = new Set(mine.flatMap((e) => [e.d, e.p]).filter(Boolean));
  return { events: mine, sessions: sessions.filter((s) => ids.has(s.did) || ids.has(s.fp) || `email:${s.email}` === key) };
}
