// What the owner's library shows, worked out from Drive's listing. No DOM.
export const RAW = /\.(cr2|cr3|crw|nef|nrw|arw|dng|raf|orf|rw2|pef|srw)$/i;
const JPG = /\.jpe?g$/i;
const DEVELOPED = /\.(jpe?g|hei[cf])$/i;
const DESIGN = /\.(psd|psb|ai|eps|xcf|afphoto|indd)$/i;
const DAY_MS = 86400_000;

export const isVideo = (f) => /^video\//.test(f.mime);
// Drive's own picture, or the one of our copy where Drive made none.
export const thumb = (f) => `/api/library/thumb/${f.thumb || !f.pic ? `${encodeURIComponent(f.id)}/${f.rev}` : f.pic}`;
export const isMedia = (f) => /^(image|video)\//.test(f.mime) || RAW.test(f.name) || DESIGN.test(f.name);
export const extension = (name) => (name.match(/\.([a-z0-9]{1,5})$/i)?.[1] || "").toUpperCase();

// The icon and the words for a tile with a RAW file in it, alone or with the photo made from it.
export function kindOf(f) {
  if (f.raw) return JPG.test(f.name) ? ["raw-jpg", "RAW + JPG"] : ["raw-heic", "RAW + HEIC"];
  return RAW.test(f.name) ? ["raw", "RAW"] : null;
}

// A RAW and a JPG (or HEIC) with one name in one folder are one photo. More than one of
// either kind is left alone: which two belong together would be a guess.
export function pairUp(files) {
  const groups = new Map();
  for (const f of files) {
    const kind = RAW.test(f.name) ? "raw" : DEVELOPED.test(f.name) ? "jpg" : "";
    if (!kind) continue;
    const key = `${f.in}/${f.name.replace(/\.[^.]+$/, "").toLowerCase()}`;
    const g = groups.get(key) || { raw: [], jpg: [] };
    g[kind].push(f);
    groups.set(key, g);
  }
  const pairs = new Map();
  const hidden = new Set();
  for (const { raw, jpg } of groups.values()) {
    if (raw.length !== 1 || jpg.length !== 1) continue;
    pairs.set(jpg[0], raw[0]);
    hidden.add(raw[0]);
  }
  return files.filter((f) => !hidden.has(f)).map((f) => (pairs.has(f) ? { ...f, raw: pairs.get(f) } : f));
}

// A tile of a RAW and a JPG stands for two files.
export const filesOf = (files) => files.flatMap((f) => (f.raw ? [f, f.raw] : [f]));
// The entry in Drive: a shortcut stands for itself here, not for the file it points to.
export const idForTrash = (f) => f.self || f.id;

// How a tile looks. Drive makes a video's picture itself, some time after the
// upload; an old video without one gets it only from our own copy (library-copies-v3.js).
export function tileState(f, now = Date.now()) {
  if (f.thumb || f.pic) return "ready";
  return isVideo(f) && !f.lost && (f.wait || now - f.added < DAY_MS) ? "preparing" : "none";
}

export const count = (n, one, many = `${one}s`) => `${n.toLocaleString("en")} ${n === 1 ? one : many}`;
export const join = (parts) => parts.filter(Boolean).join(" · ");

export function summary({ folders, files, more }) {
  const all = folders.length + files.length;
  if (more) return `Showing the first ${count(all, "item")}`;
  if (!all) return "Empty folder";
  const media = pairUp(files).filter(isMedia);
  const videos = media.filter(isVideo).length;
  const others = files.filter((f) => !isMedia(f)).length;
  if (!media.length && !folders.length) return `No photos or videos · ${count(others, "file")} shown as a list`;
  const n = (v, one, many) => (v ? count(v, one, many) : "");
  return join([n(folders.length, folders.every((f) => f.shortcut) ? "shortcut" : "folder"), n(media.length - videos, "photo"), n(videos, "video"), n(others, "other file")]);
}

// One line above the photos when something needs explaining.
export function explain(files) {
  const media = files.filter(isMedia);
  if (files.length && !media.length) return { tone: "neutral", icon: "info", text: "These are not photos or videos, so they are listed. They open in Google Drive." };
  const blind = [...new Set(media.filter((f) => !isVideo(f) && tileState(f) === "none").map((f) => extension(f.name)).filter(Boolean))];
  if (blind.length) return { tone: "neutral", icon: "file", text: `Google Drive has no preview for some ${blind.slice(0, 3).join(", ")} files. They open in Drive as they are.` };
  if (media.some((f) => f.raw)) return { tone: "accent", icon: "images", text: "A RAW and a JPG or HEIC with the same name show as one photo. It opens the JPG or HEIC." };
  return null;
}

// Videos without a picture. `ask` are those the owner can have a copy made of.
export function copyNote(files) {
  const videos = files.filter(isVideo);
  const ask = videos.filter((f) => tileState(f) === "none" && !f.lost);
  const n = (list) => count(list.length, "video");
  if (ask.length) return { tone: "neutral", icon: "video", ask, text: `${n(ask)} here ${ask.length === 1 ? "has" : "have"} no preview: Google Drive made none. Arukura can make a small copy that plays in every browser. The original stays as it is.` };
  const waits = videos.filter((f) => f.wait && !f.pic);
  if (waits.length) return { tone: "accent", icon: "hourglass", text: `Making previews for ${n(waits)}. This can take an hour; the photos and videos stay usable.` };
  const lost = videos.filter((f) => f.lost && !f.thumb && !f.pic);
  return lost.length ? { tone: "neutral", icon: "file", text: `No preview could be made of ${n(lost)}. The ${lost.length === 1 ? "file is" : "files are"} still in Drive as ${lost.length === 1 ? "it is" : "they are"}.` } : null;
}

const GOOGLE = { document: "Google Doc", spreadsheet: "Google Sheet", presentation: "Google Slides", form: "Google Form" };
export function fileLine(f, size, now = Date.now()) {
  const own = f.mime.match(/^application\/vnd\.google-apps\.(\w+)/)?.[1];
  const day = new Date(f.at);
  const date = f.at ? day.toLocaleDateString("en-GB", { day: "numeric", month: "short", ...(day.getFullYear() === new Date(now).getFullYear() ? {} : { year: "numeric" }) }) : "";
  return join([own ? GOOGLE[own] || "Google file" : extension(f.name) || "File", f.size ? size(f.size) : "", date]);
}
export const fileIcon = (f) => (/zip|compressed|x-tar|x-7z/.test(f.mime) ? "archive" : /pdf|document|text/.test(f.mime) ? "file-text" : "file");

export function cardLine(folder, card) {
  if (folder.locked) return "You need access";
  if (card?.closed) return folder.shortcut ? "Target deleted or not shared with you" : "You need access";
  const items = card?.count == null ? "" : card.more ? "1,000+ items" : count(card.count, "item");
  return join([folder.owner ? `From ${folder.owner}` : folder.shortcut ? "Shortcut" : "", items]);
}

export const clock = (ms) => {
  const s = Math.max(1, Math.round(ms / 1000)); // a clip of 0.4 s is not 0:00
  const two = (n) => String(n).padStart(2, "0");
  return s >= 3600 ? `${Math.floor(s / 3600)}:${two(Math.floor(s / 60) % 60)}:${two(s % 60)}` : `${Math.floor(s / 60)}:${two(s % 60)}`;
};

// Addresses: /library, /library/shared, /library/videos, /library/timeline, /library/search,
// /library/folder/<id>.
export function route(path) {
  const [, list] = path.match(/^\/library\/(shared|videos|timeline|search|people|favourites|duplicates|changes|hidden|photos)\/?$/) || [];
  if (list) return list;
  return path.match(/^\/library\/folder\/([\w-]{1,120})\/?$/)?.[1] || (/^\/library\/?$/.test(path) ? "root" : "");
}
export const address = (id) => (id === "root" ? "/library" : ["shared", "videos", "timeline", "search", "people", "favourites", "duplicates", "changes", "hidden", "photos"].includes(id) ? `/library/${id}` : `/library/folder/${id}`);

// Long trails keep the first folder and the last one above the current.
export const crumbs = (head) => {
  const start = head.top === "shared" ? { id: "shared", name: "Shared with me" } : { id: "root", name: "My Drive" };
  return !head.above || head.id === "root" ? [] : [start, ...head.above, { id: head.id, name: head.name }];
};
