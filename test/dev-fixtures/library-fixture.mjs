// Fake Drive for /library. The folder id picks the state, one per Figma frame:
// root (LIB-01), day3 (02), empty (16), bookings (17), camera (18), deep (19),
// office (20), family (21), shared (22), long (23), pairs (24), videos (25),
// edits (26), wait (30), and gone, slow, broken for the errors.
const DAY = 86400_000;
const ASPECTS = [1.67, 1.5, 1.33, 1, 0.75, 2]; // as thumbSvg in the fixture server
const file = (n, over = {}) => ({ id: `p${n}`, name: `DSC_${1000 + n}.jpg`, mime: "image/jpeg", size: 4.2e6, at: Date.now() - n * DAY, added: Date.now() - n * DAY, rev: "r1", thumb: true, in: "f", w: 600 * ASPECTS[n % 6], h: 600, dur: 0, link: "https://drive.google.com/", ...over });
const photos = (n, from = 0) => Array.from({ length: n }, (_, i) => file(from + i));
const video = (n, over) => file(n, { name: `MVI_${n}.mov`, mime: "video/quicktime", dur: 42_000, w: 1920, h: 1080, id: `v${300 + n}`, ...over });
const doc = (name, mime, size, ago) => file(900, { id: name.replace(/\W/g, ""), name, mime, size, at: Date.now() - ago * DAY, thumb: false, w: 0, h: 0 });
const dir = (id, name, over) => ({ id, name, link: "https://drive.google.com/", ...over });
const trip = { id: "trip", name: "Himachal trip 2026" };
const head = (id, name, above = [trip], over = {}) => ({ id, name, owner: "", link: "https://drive.google.com/", top: "drive", above, ...over });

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
  pairs: () => ({ folder: head("pairs", "Day 2 · Solang"), files: photos(9).flatMap((f, i) => (i % 3 ? [f] : [f, { ...f, id: `r${i}`, name: f.name.replace("jpg", "NEF"), mime: "image/x-nikon-nef" }])) }),
  videos: () => ({ files: Array.from({ length: 10 }, (_, i) => video(i, i % 4 === 1 ? { thumb: false, dur: 0, added: Date.now() } : {})) }),
  recent: () => ({ files: [file(0), video(1), ...photos(8, 2)] }),
  edits: () => ({ folder: head("edits", "Edits", [{ id: "wedding", name: "Wedding · Sana & Kabir" }]), files: photos(9).map((f, i) => (i % 4 === 1 ? { ...f, name: `cover-${i}.psd`, mime: "image/vnd.adobe.photoshop", thumb: false } : f)) }),
  wait: () => ({ ...FOLDERS.day3(), wait: 60_000 }),
  gone: () => ({ status: 404, error: "no", code: "access" }),
  slow: () => ({ status: 429, error: "no", code: "slow" }),
  broken: () => ({ status: 502, error: "no", code: "drive" }),
  out: () => ({ status: 401, error: "unauthorized" }),
};
const COUNTS = { trip: 142, wedding: 380, office: 86, family: 3102, a: 24, b: 31, empty: 0 };

export function libraryFixture(url) {
  if (url.pathname.endsWith("/home")) return { name: "Lena", photo: "", quota: { usage: 335007449088, limit: 2199023255552 }, folders: [dir("trip", "Trips"), dir("family", "Family"), dir("camera", "Camera uploads"), dir("empty", "Drop inbox")] };
  const id = url.searchParams.get("folder") || "root";
  if (url.pathname.endsWith("/card")) return id === "gone" ? { closed: true } : { count: id === "camera" ? 1000 : COUNTS[id] ?? 12, more: id === "camera", ...(id === "empty" ? {} : { cover: { id: `p${id.length + 1}`, rev: "r1" } }) };
  return { folders: [], files: [], next: "", ...(FOLDERS[id] || FOLDERS.gone)(url.searchParams.get("cursor")) };
}
