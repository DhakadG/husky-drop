// Fake Drive for /library. The folder id picks the state, one per Figma frame:
// root (LIB-01), day3 (02), empty (16), bookings (17), camera (18), deep (19),
// office (20), family (21), shared (22), long (23), pairs (24), videos (25),
// edits (26), wait (30), and gone, slow, broken for the errors.
import { getFixture, postFixture } from "./get-fixture.mjs";
import { setHidden } from "../../src/library-hidden.js";
import { tagged } from "../../src/library-people.js";
const DAY = 86400_000;
const ASPECTS = [1.67, 1.5, 1.33, 1, 0.75, 2]; // as thumbSvg in the fixture server
const file = (n, over = {}) => ({ id: `p${n}`, name: `DSC_${1000 + n}.jpg`, mime: "image/jpeg", size: 4.2e6, at: Date.now() - n * DAY, added: Date.now() - n * DAY, rev: "r1", thumb: true, in: "f", w: 600 * ASPECTS[n % 6], h: 600, dur: 0, link: "https://drive.google.com/", mine: 1, ...over });
const photos = (n, from = 0) => Array.from({ length: n }, (_, i) => file(from + i));
const video = (n, over) => file(n, { name: `MVI_${n}.mov`, mime: "video/quicktime", dur: 42_000, w: 1920, h: 1080, id: `v${300 + n}`, ...over });
const doc = (name, mime, size, ago) => file(900, { id: name.replace(/\W/g, ""), name, mime, size, at: Date.now() - ago * DAY, thumb: false, w: 0, h: 0 });
const dir = (id, name, over) => ({ id, name, link: "https://drive.google.com/", ...over });
const trip = { id: "trip", name: "Himachal trip 2026" };
const head = (id, name, above = [trip], over = {}) => ({ id, name, owner: "", link: "https://drive.google.com/", canAdd: true, top: "drive", above, ...over });

const FOLDERS = {
  root: () => ({ folder: { id: "root", name: "My Drive", top: "drive", above: [] }, folders: [dir("trip", "Himachal trip 2026"), dir("wedding", "Wedding · Sana & Kabir"), dir("camera", "Camera uploads"), dir("office", "Office offsite", { owner: "Rahul" }), dir("family", "Family", { shortcut: true }), dir("empty", "Drop inbox")] }),
  trip: () => ({ folder: head("trip", "Himachal trip 2026", []), folders: [dir("pairs", "Day 2 · Solang"), dir("day3", "Day 3 · Spiti"), dir("empty", "Day 5 · Return"), dir("bookings", "Bookings")], files: photos(8) }),
  day3: () => ({ folder: head("day3", "Day 3 · Spiti"), folders: [dir("a", "Kaza sunset"), dir("b", "Key monastery")], files: [...photos(2), video(2), ...photos(14, 3)] }),
  empty: () => ({ folder: head("empty", "Day 5 · Return") }),
  bookings: () => ({ folder: head("bookings", "Bookings"), files: [doc("Hotel Manali.pdf", "application/pdf", 245760, 20), doc("Train tickets.pdf", "application/pdf", 90112, 24), doc("Budget.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", 32768, 26), doc("Itinerary", "application/vnd.google-apps.document", 0, 21), doc("Old trip <b>.zip", "application/zip", 1.3e9, 700)] }),
  camera: (cursor) => ({ ...(cursor ? {} : { folder: head("camera", "Camera uploads", []) }), files: photos(60, Number(cursor) || 0), next: Number(cursor) >= 120 ? "" : String((Number(cursor) || 0) + 60) }),
  deep: () => ({ folder: head("deep", "Raw exports for Kabir’s family album", [{ id: "wedding", name: "Wedding · Sana & Kabir" }, trip, { id: "day3", name: "Day 3" }, { id: "edits", name: "Edits" }]), files: photos(9) }),
  office: () => ({ folder: head("office", "Office offsite", [], { owner: "Rahul", top: "shared" }), folders: [dir("a", "Day 1", { owner: "Rahul" }), dir("finance", "Finance", { owner: "Rahul", locked: true })] }),
  family: () => ({ folder: head("family", "Family", []), folders: [dir("a", "Mum’s phone backup", { shortcut: true }), dir("b", "Diwali 2026", { shortcut: true }), dir("gone", "Old laptop", { shortcut: true })] }),
  shared: () => ({ folders: [dir("office", "Office offsite", { owner: "Rahul" }), dir("a", "Goa 2025", { owner: "Priya" }), dir("camera", "College reunion", { owner: "Ananya" })] }),
  long: () => ({ folder: head("long", "Himachal trip 2026 – final selects for the printed album (do not delete)", []), folders: [dir("a", "2026-12-02 Manali morning walk with everyone before the snow <b>started</b>"), dir("b", "Untitled folder (3)")], files: photos(4) }),
  pairs: () => ({ folder: head("pairs", "Day 2 · Solang"), files: photos(9).map((f, i) => ({ ...f, name: i === 3 ? f.name.replace("jpg", "heic") : i === 4 ? f.name.replace("jpg", "dng") : f.name })).flatMap((f, i) => (i % 3 ? [f] : [f, { ...f, id: `r${i}`, name: f.name.replace(/jpg|heic/, "NEF"), mime: "image/x-nikon-nef" }])) }),
  videos: () => ({ files: Array.from({ length: 10 }, (_, i) => video(i, i % 4 === 1 ? { thumb: false, dur: 0, added: Date.now() } : {})) }),
  // Drive made no picture of the first four: one has our copy, one waits for it, one failed, one has nothing.
  clips: () => ({ folder: head("clips", "Day 4 · Clips"), files: [401, 402, 403, 404].map((n) => video(n, { id: `v${n}`, thumb: false, dur: 0, w: 0, h: 0 })).concat(video(5), photos(6)) }),
  // Every mark that a tile can have, on wide, upright and very bright pictures. v499 is a clip that Drive makes no picture of.
  tiles: () => ({ folder: head("tiles", "Day 5 · Every tile"), files: [400, 1500, 7000, 65_000, 754_000, 3_900_000].flatMap((dur, i) => [video(410 + i, { id: `v${410 + i * 4}`, dur }), video(430 + i, { id: `v${434 + i * 4}`, dur, w: 1080, h: 1920, size: 6e6 }), file(440 + i)])
    .concat(video(499, { id: "v499", name: "IMG_499.mov", thumb: false, dur: 0, w: 1080, h: 1920 }), video(498, { id: "v498", thumb: false, dur: 7000, added: 0, w: 1080, h: 1920 }), video(497, { id: "v497", thumb: false, dur: 0, added: Date.now() }))
    .concat(video(990, { id: "v990", dur: 7000 }), video(991, { id: "v992", dur: 65_000, w: 1080, h: 1920 }), file(993, { name: "DSC_993.ARW" }))
    .concat(file(7, { name: "DSC_7.ARW" }), file(4, { name: "DSC_4.ARW", mime: "image/x-sony-arw" }), file(8, { name: "DSC_8.jpg" }), file(9, { name: "DSC_8.ARW" }), file(10, { name: "DSC_10.HEIC" }), file(11, { name: "DSC_10.ARW" })) }),
  recent: () => ({ files: [file(0), video(1), ...photos(8, 2)] }),
  edits: () => ({ folder: head("edits", "Edits", [{ id: "wedding", name: "Wedding · Sana & Kabir" }]), files: photos(9).map((f, i) => (i % 4 === 1 ? { ...f, name: `cover-${i}.psd`, mime: "image/vnd.adobe.photoshop", thumb: false } : f)) }),
  wait: () => ({ ...FOLDERS.day3(), wait: 60_000 }),
  gone: () => ({ status: 404, error: "no", code: "access" }),
  slow: () => ({ status: 429, error: "no", code: "slow" }),
  broken: () => ({ status: 502, error: "no", code: "drive" }),
  out: () => ({ status: 401, error: "unauthorized" }),
};
const COUNTS = { trip: 142, wedding: 380, office: 86, family: 3102, a: 24, b: 31, empty: 0 };

// The index for search and the timeline. `fx` in the page's address picks the
// state: build (LIB-08), part (09), stale (10), none (an empty Drive), busy, down.
const CAMERAS = [["Fujifilm X-T5", 6], ["iPhone 15 Pro", 4], ["Sony ILCE-7M4", 3], ["DJI Mini 4", 1]].flatMap(([name, n]) => Array(n).fill(name));
const indexed = (i) => {
  const { link, ...f } = i % 9 === 4 ? video(i) : file(i, i % 11 === 0 ? { name: `Himachal_${i}.jpg` } : {});
  const at = Date.now() - i * 0.7 * DAY;
  // 20 to 26 are copies, and 26 belongs to somebody else; 30 and 31 only look the same.
  const same = { 21: 20, 22: 20, 24: 23, 26: 25 }[i] ?? i;
  const twin = { ...f, rev: `r${same}`, size: 4.2e6 + same * 1e5, ...([20, 21, 22, 23, 24, 25, 26].includes(i) && { name: `IMG_${2000 + same}.jpg`, thumb: true }), ...([30, 31].includes(i) && { name: "IMG_2050.jpg", size: 5e6 }), ...(i === 26 && { mine: 0 }) };
  // Places everybody knows; every ninth is from before the index kept them.
  const [lat, lon] = [[32.246, 78.035], [28.613, 77.229], [28.656, 77.241], [27.175, 78.042], [48.858, 2.294], [48.861, 2.336], [-33.857, 151.215]][i % 7];
  const gps = i % 3 ? 0 : i % 9 ? [Math.round((lat + (i % 5) / 500) * 1000) / 1000, lon] : 1;
  return { gps, mine: 1, ...twin, in: ["trip", "day3", "wedding", "camera"][i % 4], at, taken: at, cam: CAMERAS[i % CAMERAS.length] };
};
const INDEX_FOLDERS = [["trip", "Himachal trip 2026", "root"], ["day3", "Day 3 · Spiti", "trip"], ["wedding", "Wedding · Sana & Kabir", "root"], ["camera", "Camera uploads", "root"]].map(([id, name, up]) => ({ id, name, in: up }));
const PAGES = [{ folders: INDEX_FOLDERS, files: [] }, { folders: [], files: Array.from({ length: 700 }, (_, i) => indexed(i)) }];
// Web exports of 100 to 107, and one HEIC that is as large as its JPG.
PAGES[1].files.push(...PAGES[1].files.slice(100, 108).filter((f) => f.w && !f.dur).map((f) => ({ ...f, id: `web-${f.id}`, rev: `w${f.rev}`, size: Math.round(f.size / 9), w: Math.round(f.w * 0.4), h: Math.round(f.h * 0.4), in: "camera" })));
PAGES[1].files.push({ ...PAGES[1].files[120], id: "heic120", rev: "h120", name: PAGES[1].files[120].name.replace(".jpg", ".heic"), mime: "image/heic", size: 1.9e6 });
// `fx=moved`: what Drive says a moment later. Two photos trashed, one moved, one renamed, one copied, a folder renamed.
PAGES.push({ folders: [{ id: "camera", name: "Phone uploads", in: "root" }], files: [{ ...indexed(6), in: "trip" }, { ...indexed(5), name: "Best of Spiti.jpg" }, { ...indexed(8), id: "copy8", in: "day3" }] });

// A small folder with one of each reason for the review page of Google Photos.
if (process.env.SHOOT) {
  const odd = (i, over) => ({ ...indexed(400 + i), id: `odd${i}`, rev: `odd${i}`, name: `IMG_${900 + i}.jpg`, mime: "image/jpeg", dur: 0, w: 4000, h: 3000, thumb: true, in: "mixed", cam: "Fujifilm X-T5", taken: Date.UTC(2026, 8, 14, 9) + i * 60_000, ...over });
  PAGES[1].files.push(...Array.from({ length: 12 }, (_, i) => odd(i, {})), odd(12, { taken: 0, size: 5e6 }), odd(13, { taken: 0, cam: "", mine: 0 }), odd(14, { cam: "", size: 5e6 }), odd(30, { size: 5e6, taken: 0, name: "PXL_20260914_182011123.jpg" }), odd(31, { size: 5e6, taken: 0, name: "IMG-20260502-WA0004.jpg" }), odd(32, { name: "DSC_0101.jpg", taken: Date.UTC(2026, 8, 14, 9, 10) }), odd(33, { name: "DSC_0102.jpg", size: 5e6, mine: 0, taken: 0 }), odd(34, { name: "DSC_0103.jpg", taken: Date.UTC(2026, 8, 14, 9, 30) }), odd(15, { name: "IMG_915.nef" }), odd(16, { name: "cover.psd" }), odd(17, { name: "clip.mp4", mime: "video/mp4", dur: 2000, taken: 0 }), odd(18, { size: 3e8 }), odd(19, { rev: "odd3", size: odd(3).size, in: "mixedin" }), odd(20, { rev: "odd3", size: odd(3).size }), odd(21, { rev: "odd5", size: odd(5).size, in: "shoot" }));
  INDEX_FOLDERS.push({ id: "mixed", name: "Mixed bag", in: "root" }, { id: "mixedin", name: "From the group", in: "mixed" });
}
if (process.env.SHOOT) PAGES[1].files.push(...Array.from({ length: 140 }, (_, i) => ({ ...indexed(300 + i), id: `s${i}`, rev: `s${i}`, name: `SHOOT_${i}.${i % 2 ? "nef" : "jpg"}`, mime: "image/jpeg", dur: 0, in: "shoot", taken: Date.UTC(2026, 4, 2, 9) + i * 60_000 }))), INDEX_FOLDERS.push({ id: "shoot", name: "Product shoot", in: "root" });
// "On this day": some photos of today's date in earlier years.
const yearsAgo = (n) => { const d = new Date(); return Date.UTC(d.getFullYear() - n, d.getMonth(), d.getDate(), 11); };
if (process.env.SHOOT) PAGES[1].files.push(...[1, 1, 2, 4, 5, 8].map((n, i) => ({ ...indexed(500 + i), id: `ago${i}`, rev: `ago${i}`, name: `AGO_${i}.jpg`, mime: "image/jpeg", dur: 0, thumb: true, taken: yearsAgo(n), at: yearsAgo(n) })));
let polls = 0; // `fx=later`: the change comes with the second question
function indexFixture(url, request) {
  const fx = new URL(request.headers.referer || "http://x/").searchParams.get("fx");
  const page = url.pathname.match(/\/index\/\w+\/(\d)$/)?.[1];
  if (page) return PAGES[page];
  if (request.method === "POST" && url.pathname.endsWith("/changes")) polls += 1;
  const moved = fx === "moved" || (fx === "later" && polls > 1);
  const live = { run: "fixture1", pages: fx === "none" ? 1 : 2, files: 700, at: Date.now() - (fx === "stale" ? 3.2 : 0.1) * DAY };
  const next = { run: "fixture1", pages: 2, files: 1420, phase: fx === "part" ? "shared" : "files", ...(fx === "build" && { of: 4800 }) };
  if (fx === "down") return { status: 503, error: "no", code: "disconnected" };
  if (request.method === "POST" && (fx === "part" || fx === "busy")) return { status: 429, error: "no", code: "slow" };
  if (request.method === "POST" && fx === "build") return { live: null, next, skip: [], wait: 60_000 };
  return fx === "build" || fx === "part" || fx === "busy" ? { live: null, next, skip: [] } : { live: moved && request.method === "POST" ? { ...live, pages: 3 } : live, next: null, old: { ...live, at: live.at - DAY }, skip: [], hidden: JSON.parse(hiddenText), gone: moved && request.method === "POST" ? ["p0", "p1"] : [] };
}

let apart = [];
let people = [["sana", "Sana", 3], ["kabir", "Kabir", 4], ["lena", "Lena", 9]].map(([id, name, n]) => ({ id, name, files: PAGES[1].files.filter((_, i) => i % n === 0).map((f) => f.id) }));
function peopleFixture(body) {
  if (!body) return { people };
  const next = tagged(people, { id: "", name: "", add: [], remove: [], ...body });
  if (next) people = next.people;
  return next || { status: 404, error: "this person has no photos any more" };
}

function apartFixture(body) {
  if (body) apart = [...apart.filter((k) => k !== body.key), ...(body.apart ? [body.key] : [])];
  return { keys: apart };
}

function cardFixture(id) {
  if (id === "gone") return { closed: true };
  const cover = id === "empty" ? {} : { cover: { id: `p${id.length + 1}`, rev: "r1" } };
  return { count: id === "camera" ? 1000 : COUNTS[id] ?? 12, more: id === "camera", ...cover };
}

// p1 stays, as when Drive refuses one file.
const moved = ({ ids }) => ({ done: ids.filter((id) => id !== "p1"), failed: ids.filter((id) => id === "p1").map((id) => ({ id, why: "drive" })) });

let favourites = PAGES[1].files.filter((_, i) => i % 5 === 0).map((f) => f.id);
function favouritesFixture(body) {
  if (body) favourites = [...new Set([...favourites, ...(body.add || [])])].filter((id) => !body.remove?.includes(id));
  return { files: favourites };
}

// The real route over a small R2 in memory.
let hiddenText = JSON.stringify({ folders: {}, files: {} });
const shelf = { get: async () => ({ etag: "1", json: async () => JSON.parse(hiddenText) }), put: async (key, text) => !!(hiddenText = text) };
const hiddenFixture = (body) => setHidden(new Request("http://x/", { method: "POST", body: JSON.stringify(body) }), { MEDIA_BUCKET: shelf }).then((r) => r.json());

const CAMERA = {
  file: { name: "IMG_2041.jpg", mime: "image/jpeg", size: 5_242_880, width: 4032, height: 3024, megapixels: 12.19, createdAt: 1_766_000_000_000 },
  exif: { time: "2026:12:12 18:04:00", cameraMake: "Husky Labs", cameraModel: "Fixture Camera", lens: "Synthetic 24mm", exposureTime: 0.008, aperture: 5.6, isoSpeed: 100, focalLength: 24, meteringMode: "Pattern", location: { latitude: 32.2432, longitude: 77.1892, altitude: 2050 } },
};
let asked = ["v402"];
const ANSWERS = {
  favourites: ({ body }) => favouritesFixture(body),
  videos: ({ body }) => {
    if (body) asked = [...asked, ...body.files.map((f) => f.id)];
    return { copies: { v401: ["copy-401_a", 12_000, 1280, 720], v499: ["gone-499_c", 400, 1080, 1920], v305: ["copy-305_b", 42_000, 1920, 1080] }, failed: ["v403"], asked };
  },
  dates: () => ({ local: Object.fromEntries(PAGES.flatMap((p) => p.files).filter((f) => f.mime.startsWith("video/")).map((f, i) => [`${f.rev}-${f.size}`, i % 7 ? Date.UTC(2026, 9, 1 + (i % 28), 9 + (i % 9), i % 60) : 0])), utc: {} }),
  people: ({ body }) => peopleFixture(body),
  duplicates: ({ body }) => apartFixture(body),
  "duplicates/trash": ({ body }) => ({ done: body.ids, failed: [] }),
  hidden: ({ body }) => hiddenFixture(body),
  "duplicates/ask": ({ body }) => ({ same: "edited", keep: body.ids[1], why: "The one to keep has finished colour; the other looks straight from the camera." }),
  index: ({ url, request }) => indexFixture(url, request),
  trash: ({ body }) => moved(body),
  restore: ({ body }) => moved(body),
  album: () => ({ folder: "album1" }),
  // One photo named p3 is refused, as when it was just deleted.
  "album/add": ({ body }) => ({ failed: body.files.filter((f) => f.id === "p3").map((f) => f.id) }),
  // The fixture server takes the bytes itself and keeps nothing.
  upload: ({ body }) => ({ sessionUri: `/fixture-upload/${encodeURIComponent(body.name)}` }),
  zip: () => ({ url: "/api/library/zip/fixture" }),
  home: () => ({ name: "Lena", photo: "", quota: { usage: 335007449088, limit: 2199023255552 }, folders: [dir("trip", "Trips"), dir("family", "Family"), dir("camera", "Camera uploads"), dir("empty", "Drop inbox")] }),
  card: ({ id }) => cardFixture(id),
};

export function libraryFixture(url, request, body) {
  const id = url.searchParams.get("folder") || "root";
  const path = url.pathname.slice("/api/library/".length);
  if (path.startsWith("get/") && body) return postFixture(path.slice(4), body);
  if (path.startsWith("get/")) return getFixture(path.slice(4), url.searchParams);
  if (path === "info/p3") return { status: 502 };
  if (path.startsWith("info/")) return CAMERA;
  const answer = ANSWERS[path.startsWith("index/") ? "index" : path];
  if (answer) return answer({ url, request, body, id });
  return { folders: [], files: [], next: "", ...(FOLDERS[id] || FOLDERS.gone)(url.searchParams.get("cursor")) };
}
