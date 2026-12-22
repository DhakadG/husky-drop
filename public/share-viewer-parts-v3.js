// The parts of the v3 viewer that need no page, so share-v3-test can run them.

// The address of one item; `path` is the folder it sits in.
export function itemUrl(href, id, path) {
  const url = new URL(href);
  if (id) url.searchParams.set("item", id);
  else url.searchParams.delete("item");
  if (path) url.hash = path.join("/");
  return url.href;
}

// The folder's own count while only its first pages are loaded.
export function total(loaded, folders, summary) {
  const paged = folders?.some((folder) => folder.nextPageToken);
  return paged ? Math.max(loaded, (summary?.images || 0) + (summary?.videos || 0)) : loaded;
}

// Live Photos: a still and a clip of at most 5 seconds in one folder, with one
// name and saved within a day of each other. Two cameras can use the same name,
// so a clip without a known length stays a video. Returns the files to show.
const CLIP_MS = 5000;
const DAY_MS = 86_400_000;
const baseName = (file) => `${(file.path || []).join("/")}/${file.name.replace(/\.[^.]*$/, "").toLowerCase()}`;
const isClip = (file) => /\.mov$/i.test(file.name) && file.dur > 0 && file.dur <= CLIP_MS;
export function pairLive(files) {
  const stills = new Map();
  for (const file of files) {
    file._clip = file._still = null;
    if (!/\.(heic|heif|jpe?g)$/i.test(file.name)) continue;
    const key = baseName(file);
    if (!stills.has(key) || /\.hei[cf]$/i.test(file.name)) stills.set(key, file);
  }
  return files.filter((file) => {
    const photo = isClip(file) && stills.get(baseName(file));
    if (!photo || photo._clip || Math.abs(photo.at - file.at) > DAY_MS) return true;
    photo._clip = file;
    file._still = photo;
    return false;
  });
}
export const withClips = (files) => [...new Set(files.flatMap((file) => (file._clip ? [file, file._clip] : [file])))];

// The slideshow: files that it does not have yet, and where a step goes. "more"
// asks for the next page of the folder.
export function unseen(queue, files) {
  const known = new Set(queue);
  return files.filter((file) => !known.has(file));
}
export function slideAfter({ at, by, length, unread, loop }) {
  const to = Math.max(0, at + by);
  if (to < length) return to;
  if (unread) return "more";
  return loop ? 0 : "end";
}

export function takenText(time) {
  // EXIF writes 2026:12:12 18:04:00, in the camera's own time.
  const at = new Date(String(time || "").replace(/^(\d{4}):(\d\d):(\d\d) /, "$1-$2-$3T"));
  return Number.isNaN(at.getTime()) ? "" : at.toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

// Browsers report a refused download and an unknown format the same way. A file
// the server hands over, but that never gave a length, is a format problem.
export const cannotPlay = (kind, duration, served) => kind !== "network" && (duration ? kind === "codec" : served);

// The record of a guest's last visit after a listing at `now` (share-new-v3.js). Within half an hour it is still the same
// visit, so a reload keeps the badges.
export function nextVisit(was, now) {
  if (!was) return { base: 0, seen: now, at: now };
  const again = now - was.at > 30 * 60_000;
  return { base: again ? was.seen : was.base, seen: again ? now : was.seen, at: Math.max(now, was.at) };
}
