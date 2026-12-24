// Search, filters and months of the owner's library, over the index. No DOM.
import { ago } from "./admin-data-v3.js";
import { onClock, whenTaken } from "./share-order-v3.js";
import { hider } from "./library-hidden-data-v3.js";
import { count, idForTrash, isVideo, join, pairUp, RAW } from "./library-data-v3.js";

const OWN_FOLDERS = /^_(archive|compressed|previews|backup)$/; // filled by the app, as SKIP_FOLDERS in src/share-index.js
const DAY_MS = 86400_000;
// Writing a date is slow, and the index does it for every photo: one answer for each day and format.
const written = new Map();
const day = (ms, options) => {
  const key = `${Math.floor(ms / DAY_MS)} ${Object.entries(options)}`;
  if (!written.has(key)) written.set(key, new Date(ms).toLocaleDateString("en-GB", { timeZone: "UTC", ...options }));
  return written.get(key);
};
export const plain = (text) => text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase();
const month = (ms) => day(ms, { month: "long", year: "numeric" });

// ---- The index ----

// Where every folder is, or null for a folder that was deleted, or that the app fills itself.
function placeFolders(rows, skip, gone) {
  const folders = new Map(rows.map((f) => [f.id, f]));
  const places = new Map();
  const place = (id, depth = 0) => {
    if (places.has(id)) return places.get(id);
    const f = folders.get(id);
    if (!f || depth > 40) return { path: "", names: [] };
    const above = place(f.in, depth + 1);
    const hidden = !above || gone.has(id) || skip.has(id) || OWN_FOLDERS.test(f.name);
    const names = hidden ? [] : [...above.names, f.name];
    places.set(id, hidden ? null : { names, path: plain(names.join(" ")) });
    return places.get(id);
  };
  return { folders, place };
}

// The page needs one clock: the camera's where it is known, else the owner's.

// Drive says no date of a video; a nightly job reads them from the files (src/library-dates.js).
// `looked`: the file was read, so a missing date is known to be missing.
function dated(f, { local, utc }) {
  const key = `${f.rev}-${f.size}`;
  if (key in utc) return { ...f, taken: onClock(utc[key]), looked: 1 };
  return key in local ? { ...f, taken: local[key], looked: 1 } : f;
}
const NO_DATES = { local: {}, utc: {} };

// ponytail: everything is held and searched in the page. Tens of thousands of
// photos are fine; a much larger Drive needs a search on the server.
export function buildIndex(pages, skip = [], gone = new Set(), hidden = undefined, dates = NO_DATES) {
  const skipped = new Set(skip);
  const { folders: byId, place } = placeFolders(pages.flatMap((p) => p.folders), skipped, gone);
  const once = new Map(pages.flatMap((p) => p.files).map((f) => [f.id, dated(f, dates)])); // a shared file can be listed twice, and of a changed one the last row is right
  const shortcuts = new Map(pages.flatMap((p) => p.links || []).map((link) => [link[2] || link.join(), link]));
  const albums = Map.groupBy([...shortcuts.values()].filter((link) => !gone.has(link[2])), ([id]) => id); // also in these folders
  const seen = [...once.values()].filter((f) => place(f.in) && !skipped.has(f.in) && !gone.has(idForTrash(f)));
  const rule = hider(byId, hidden);
  for (const f of seen) f.hid = rule.file(f); // whose rule keeps it out of the timeline, or ""
  const files = pairUp(seen).map((f) => {
    const when = whenTaken(f);
    return { ...f, when, albums: (albums.get(f.id) || []).map(([, folder]) => folder), words: plain(`${f.name} ${place(f.in).path} ${when ? day(when, { day: "numeric", month: "long", year: "numeric" }) : ""} ${f.cam || ""}`), link: `https://drive.google.com/file/d/${f.id}/view` };
  });
  files.sort((a, b) => b.when - a.when || (a.name < b.name ? -1 : 1));
  const inside = Map.groupBy(files, (f) => f.in);
  const folders = [...byId.values()].filter((f) => place(f.id)).map((f) => ({ ...f, plain: plain(f.name), path: place(f.id).path, names: place(f.id).names, line: tally(inside.get(f.id) || []) }));
  const cameras = [...Map.groupBy(files.filter((f) => f.cam), (f) => f.cam)].sort((a, b) => b[1].length - a[1].length).map(([name]) => name);
  return { all: seen, files, folders, cameras, byId, links: [...shortcuts.values()].filter((link) => !gone.has(link[2])) }; // `all` has each RAW file on its own
}

// The people of the tags, with the photos that are in the index.
export function withPeople(data, people) {
  const known = people.map(({ id, name, files }) => {
    const ids = new Set(files);
    const theirs = data.files.filter((f) => ids.has(f.id) && !f.hid);
    return { id, name, ids, count: theirs.length, cover: theirs.find((f) => f.thumb) };
  });
  return { ...data, people: known.sort((a, b) => b.count - a.count || (a.name < b.name ? -1 : 1)) };
}

// Who fits what is typed, and the name to create when nobody has exactly this one.
export function matchPeople(people, text) {
  const name = text.trim().replace(/\s+/g, " ").slice(0, 60);
  const starts = (p) => (plain(p.name).startsWith(plain(name)) ? 0 : 1);
  const found = people.filter((p) => plain(p.name).includes(plain(name))).sort((a, b) => starts(a) - starts(b));
  return { found, fresh: name && !people.some((p) => p.name.toLowerCase() === name.toLowerCase()) ? name : "" };
}

// "38 photos · 6 videos"
export function tally(files) {
  const videos = files.filter(isVideo).length;
  const photos = files.length - videos;
  return join([photos || !videos ? count(photos, "photo") : "", videos ? count(videos, "video") : ""]);
}

// ---- What is asked: q, from, to (days), cam, type and who (several each), fav, in (a folder), at (a piece of the map) ----

const DAY = /^\d{4}-\d\d-\d\d$/;
const dayOf = (text) => (DAY.test(text || "") && !Number.isNaN(Date.parse(text)) ? text : "");
export const TYPES = { photo: ["Photos", "image"], video: ["Videos", "video"], raw: ["RAW", "file"] };

// "south,west,north,east" in degrees, or "".
export function areaOf(text) {
  if (!/^-?\d+(\.\d{1,3})?(,-?\d+(\.\d{1,3})?){3}$/.test(text || "")) return "";
  const [s, w, n, e] = text.split(",").map(Number);
  return s >= -90 && n <= 90 && w >= -180 && e <= 180 && s <= n && w <= e ? text : "";
}

export function readAsk(search) {
  const p = new URLSearchParams(search);
  return {
    q: (p.get("q") || "").trim().slice(0, 80),
    from: dayOf(p.get("from")),
    to: dayOf(p.get("to")),
    cam: [...new Set(p.getAll("cam"))].slice(0, 20),
    type: [...new Set(p.getAll("type"))].filter((t) => Object.hasOwn(TYPES, t)),
    who: [...new Set(p.getAll("who"))].filter((id) => /^[\w-]{1,20}$/.test(id)).slice(0, 20),
    fav: p.get("fav") === "1" ? "1" : "",
    in: /^[\w-]{1,120}$/.test(p.get("in") || "") ? p.get("in") : "",
    at: areaOf(p.get("at")),
  };
}

export function writeAsk(ask) {
  const p = new URLSearchParams();
  for (const key of ["q", "from", "to", "cam", "type", "who", "fav", "in", "at"]) for (const value of [ask[key]].flat()) if (value) p.append(key, value);
  return p.toString();
}
export const askAddress = (ask) => {
  const text = writeAsk(ask);
  return text ? `/library/search?${text}` : "/library/search";
};
export const filterCount = (ask) => ask.cam.length + ask.type.length + ask.who.length + (ask.from || ask.to ? 1 : 0) + (ask.fav ? 1 : 0) + (ask.in ? 1 : 0) + (ask.at ? 1 : 0);
// The same words without a filter.
export const onlyWords = (ask) => ({ ...readAsk(""), q: ask.q });

// ---- Looking ----

const wordsOf = (q) => plain(q).split(/\s+/).filter(Boolean);

function within(index, id, top) {
  for (let at = id, depth = 0; at && depth < 40; at = index.byId.get(at)?.in, depth += 1) if (at === top) return true;
  return false;
}

const TYPE_TEST = { video: isVideo, photo: (f) => !isVideo(f), raw: (f) => !!f.raw || RAW.test(f.name) };

function tests(index, ask) {
  const words = wordsOf(ask.q);
  const [s, w, n, e] = ask.at ? ask.at.split(",").map(Number) : [];
  const [from, to] = [Date.parse(ask.from || "0001-01-01"), Date.parse(ask.to || "9999-12-30") + DAY_MS];
  return [
    words.length && ((f) => words.every((w) => f.words.includes(w))),
    (ask.from || ask.to) && ((f) => f.when >= from && f.when < to),
    ask.cam.length && ((f) => ask.cam.includes(f.cam)),
    ask.type.length && ((f) => ask.type.some((t) => TYPE_TEST[t](f))),
    ask.who.length && ((f) => ask.who.every((id) => index.people?.find((p) => p.id === id)?.ids.has(f.id))),
    ask.fav && ((f) => index.favs?.has(f.id)),
    ask.at && ((f) => Array.isArray(f.gps) && f.gps[0] >= s && f.gps[0] <= n && f.gps[1] >= w && f.gps[1] <= e),
    ask.in && ((f) => [f.in, ...f.albums].some((id) => within(index, id, ask.in))),
  ].filter(Boolean);
}

// Folders are found by name only, and a filter on photos leaves them out.
function findFolders(index, ask) {
  const words = wordsOf(ask.q);
  if (!words.length || filterCount(ask)) return [];
  return index.folders.filter((f) => words.every((w) => f.path.includes(w)) && words.some((w) => f.plain.includes(w)));
}

export function find(index, ask) {
  const all = tests(index, ask);
  const files = all.length ? index.files.filter((f) => all.every((test) => test(f))) : index.files;
  // Who types a word or names a folder is looking for something; the rest is browsing.
  const shown = ask.q || ask.in || ask.hid ? files : files.filter((f) => !f.hid);
  return { folders: findFolders(index, ask), files: shown, out: ask.hid ? files.filter((f) => f.hid).length : files.length - shown.length };
}

export function suggest(index, q) {
  const ask = { ...readAsk(""), q };
  const { folders, files } = find(index, ask);
  const words = wordsOf(q);
  const named = files.filter((f) => words.every((w) => plain(f.name).includes(w)));
  return { folders: folders.slice(0, 3), files: named.slice(0, 3), total: folders.length + files.length };
}

// One group for each day of the timeline. A page of results spans years, so it stays with months.
export function days(files) {
  const groups = Map.groupBy(files, (f) => f.when && Math.floor(f.when / DAY_MS));
  return [...groups.values()].map((list) => ({ name: list[0].when ? day(list[0].when, { weekday: "short", day: "numeric", month: "long", year: "numeric" }) : "No date", files: list }));
}
export function months(files) {
  return [...Map.groupBy(files, (f) => (f.when ? month(f.when) : "No date"))].map(([name, list]) => ({ name, files: list }));
}

// ---- Words for it ----

export const iso = (y, m, d) => new Date(Date.UTC(y, m, d)).toISOString().slice(0, 10);
export function thisMonth(now = new Date()) {
  const [y, m] = [now.getFullYear(), now.getMonth()];
  return { from: iso(y, m, 1), to: iso(y, m + 1, 0) };
}

// Today's date in earlier years, newest first. Only what a camera or a file says itself:
// the time a file came to Drive would put a whole upload on one day.
export function onThisDay(index, now = new Date()) {
  const [y, m, d] = [now.getFullYear(), now.getMonth(), now.getDate()];
  const mine = index.files.filter((f) => {
    if (!f.taken || f.hid || !f.thumb) return false;
    const at = new Date(f.taken); // the camera's clock, as if in UTC
    return at.getUTCMonth() === m && at.getUTCDate() === d && at.getUTCFullYear() < y;
  });
  return [...Map.groupBy(mine, (f) => new Date(f.taken).getUTCFullYear())].sort((a, b) => b[0] - a[0]).map(([year, files]) => ({
    ago: y - year === 1 ? "1 year ago" : `${y - year} years ago`,
    name: day(files[0].taken, { day: "numeric", month: "long", year: "numeric" }),
    date: iso(year, m, d),
    cover: files.find((f) => index.favs?.has(f.id)) || files.find((f) => !isVideo(f)) || files[0],
  }));
}

export function dateName({ from, to }) {
  const short = (text) => day(Date.parse(text), { day: "numeric", month: "short", year: "numeric" });
  if (!from || !to) return from ? `From ${short(from)}` : to ? `Until ${short(to)}` : "";
  const [y, m] = from.split("-").map(Number);
  if (from === `${y}-01-01` && to === `${y}-12-31`) return String(y);
  if (from === iso(y, m - 1, 1) && to === iso(y, m, 0)) return day(Date.parse(from), { month: "short", year: "numeric" });
  return from === to ? short(from) : `${short(from)} – ${short(to)}`;
}

// One chip for each filter. `without` is the question once the chip is gone.
export function chips(ask, index) {
  const less = (key, value) => ({ ...ask, [key]: ask[key].filter((v) => v !== value) });
  return [
    ...ask.cam.map((c) => ({ icon: "camera", text: c, without: less("cam", c) })),
    ...(ask.from || ask.to ? [{ icon: "calendar", text: dateName(ask), without: { ...ask, from: "", to: "" } }] : []),
    ...ask.who.map((id) => ({ icon: "user", text: index?.people?.find((p) => p.id === id)?.name || "Somebody", without: less("who", id) })),
    ...ask.type.map((t) => ({ icon: TYPES[t][1], text: TYPES[t][0], without: less("type", t) })),
    ...(ask.fav ? [{ icon: "heart", text: "Favourites", without: { ...ask, fav: "" } }] : []),
    ...(ask.in ? [{ icon: "folder", text: index?.byId.get(ask.in)?.name || "One folder", without: { ...ask, in: "" } }] : []),
    ...(ask.at ? [{ icon: "map-pin", text: "Place on the map", without: { ...ask, at: "" } }] : []),
  ];
}

// How a past search is listed: "Himachal", "camera: Fujifilm X-T5", "Sana, Nov 2026".
export function askName(ask, index) {
  return [ask.q, ...chips(ask, index).map((c) => (c.icon === "camera" ? `camera: ${c.text}` : c.text))].filter(Boolean).join(", ");
}

// "Wedding · Sana & Kabir and 2 more folders"
export function folderLine(files, index) {
  const by = [...Map.groupBy(files.filter((f) => index.byId.has(f.in)), (f) => f.in)].sort((a, b) => b[1].length - a[1].length);
  if (!by.length) return "";
  const first = index.byId.get(by[0][0]).name;
  return by.length === 1 ? first : `${first} and ${count(by.length - 1, "more folder")}`;
}

// ---- How complete the index is ----

const STALE_MS = 2 * DAY_MS;
const number = (n) => n.toLocaleString("en");
function readingNote(live, next) {
  const { files, of = 0, phase } = next || { files: 0, phase: "folders" };
  const done = phase === "folders" ? "getting the folders first" : `${number(files)}${of > files ? ` of ${number(of)}` : ""} files`;
  return { tone: "accent", icon: "hourglass", text: `Reading camera and date details: ${done}. ${live ? "Until then these are the results from before." : "Results grow as it goes."}`, part: of ? Math.min(1, files / of) : null };
}

export function indexNote({ live, next }, state, now = Date.now()) {
  if (state === "reading") return readingNote(live, next);
  if (next && !live) {
    const text = next.phase === "shared" ? "Shared with me isn’t read yet, so its photos are missing from these results." : `Reading stopped after ${number(next.files)} files, so photos are missing from these results.`;
    return { tone: "warn", icon: "users", text, act: "Read now" };
  }
  const days = live ? Math.floor((now - live.at) / DAY_MS) : 0;
  if (live && now - live.at > STALE_MS) return { tone: "warn", icon: "clock", text: `Search details were last read ${days} days ago. Photos added since then may be missing.`, act: "Refresh" };
  return null;
}

function why(error, online, at) {
  const from = at ? ` You see what was there ${ago(at)}.` : "";
  if (!online) return `You’re offline.${from}`;
  if (error.code === "slow") return `Google Drive asked us to slow down. Try again in a minute.${from}`;
  if (error.code === "lost") return "Google Drive no longer knows what changed since last time. Read the whole Drive again to catch up.";
  if (error.code === "disconnected") return "Google took back Arukura’s access to your Drive. Connect it again in Settings.";
  return `Google Drive did not answer.${from}`;
}

// What the box of the Refresh button says: icon, title, text and tone.
export function refreshLine({ state, status, checked }, asking, online = true) {
  if (state === "reading") return ["hourglass", "Reading your whole Drive", indexNote(status, state).text];
  if (asking) return ["refresh", "Checking Google Drive", "Looking for new, moved and deleted files."];
  if (checked.error) return ["alert", "Couldn’t refresh", why(checked.error, online, checked.at), "warn"];
  if (status.reading && status.next) return ["hourglass", "Reading your whole Drive", "This happens each night. New files show when it is done."];
  if (!status.live) return ["hourglass", "Not finished yet", "Your Drive was never read to the end. Files show when that is done."];
  if (checked.news) return ["activity", "Updated from Google Drive", `${checked.news[0].toUpperCase()}${checked.news.slice(1)}.`];
  return ["check-circle", "Everything is up to date", checked.at ? `Google Drive was checked ${ago(checked.at)}.` : "", "ok"];
}
