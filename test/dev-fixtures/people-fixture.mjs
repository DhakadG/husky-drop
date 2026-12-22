// Fake guests for the v3 People pages. Blocks are kept while the server runs, so
// blocking and unblocking can be tried. The shapes copy src/people.js and src/identity.js.
const back = (min) => Date.now() - min * 60_000;
const DAY = 60 * 24;
const dayOf = (at) => new Date(at).toISOString().slice(0, 10);

const person = (key, over) => ({ key, emails: key.startsWith("email:") ? [key.slice(6)] : [], names: [], devices: [], places: [], first: back(DAY * 40), last: back(1), events: 4, dropOpens: 1, uploads: 0, bytes: 0, shareOpens: 0, views: 0, downloads: 0, errors: 0, links: [], shares: [], aliases: [], ...over });
const used = (slug, label, minutes, files = 0) => ({ slug, label, events: 3, last: back(minutes), files, bytes: files * 9e6 });

const people = (fx) => [
  person("device:d-priya", { names: ["Priya Sharma"], places: ["Mumbai, IN"], uploads: 40, links: [used("himachal", "Himachal trip 2026", 2, 40)], last: back(2) }),
  person("email:rahul@example.com", { names: ["Rahul Mehta"], places: ["Mumbai, IN", "Pune, IN"], uploads: 86, shareOpens: 214, downloads: 3, links: [used("himachal", "Himachal trip 2026", 300, 86)], shares: [used("wedding-album", "Wedding · Sana & Kabir", 18)], last: back(18) }),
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
  { t: "file", at: back(DAY), s: "himachal", l: "Himachal trip 2026", u: "Ananya", n: 52, si: "up-ananya", k: "name:ananya", c: null },
];
const session = (did, fp, email, os, loc) => ({ key: did, did, fp, email, os, loc, ua: "", meta: {}, slug: "himachal", first: back(DAY * 9), last: back(20), visits: 4 });
const sessions = [
  session("d-rahul", "FpRahul", "rahul@example.com", "iPhone", "Mumbai, IN"),
  session("d-rahul-pc", "FpPc", "rahul@example.com", "Windows", "Pune, IN"),
  session("d-sana", "FpPc", "sana@example.com", "Windows", "Pune, IN"),
  session("d-priya", "", "", "iPhone", "Mumbai, IN"),
  session("d-unknown", "FpUnknown", "", "Android", "Mumbai, IN"),
];

let bans = [
  { kind: "email", value: "k.s@example.com", reason: "Asked by Sana", at: back(DAY * 24), who: null },
  { kind: "device", value: "d-spam", reason: "Uploaded spam to Wedding album", at: back(DAY * 20), who: "Unknown · Delhi" },
  { kind: "fp", value: "FpSpam", reason: "Uploaded spam to Wedding album", at: back(DAY * 20), who: "Unknown · Delhi" },
];
bans[2].at = bans[1].at;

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
  return { days: list.map((day) => ({ day, events: events.filter((e) => dayOf(e.at) === day) })), oldest: list.at(-1) };
}

// Returns the body for one of these addresses, or null for any other.
export function peopleFixture(method, url, fx, body) {
  const path = url.pathname;
  const none = fx === "first" || fx === "quiet";
  if (path === "/api/admin/bans") return none && method === "GET" ? { bans: [] } : ownBans(method, body);
  if (path === "/api/admin/events") return none ? { ...eventDays(url), days: [] } : eventDays(url);
  if (path === "/api/admin/people") return { people: none ? [] : people(fx) };
  if (!path.startsWith("/api/admin/people/")) return null;
  const key = decodeURIComponent(path.slice("/api/admin/people/".length));
  const mine = events.filter((e) => e.k === key);
  const ids = new Set(mine.flatMap((e) => [e.d, e.p]).filter(Boolean));
  return { events: mine, sessions: sessions.filter((s) => ids.has(s.did) || ids.has(s.fp) || `email:${s.email}` === key) };
}
