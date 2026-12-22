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
