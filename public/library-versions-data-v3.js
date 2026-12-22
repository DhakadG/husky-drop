// Which files are one photo or video in another size or format. No DOM: the
// server checks with the same rule before anything goes to the trash.
import { isVideo, RAW } from "./library-data-v3.js";

const LONG = 1000; // ms; short clips with one name are too easily of one length
// "Copy of IMG_1 (2).jpg" and "IMG_1-edited.heic" are both IMG_1.
export const coreName = (name) => name.toLowerCase().replace(/\.[^.]+$/, "").replace(/^copy of /, "").replace(/ ?\(\d+\)$|[-_ ](copy|edited|compressed)( \d+)?$/, "").trim();
const pixels = (f) => f.w * f.h;
const shape = (f) => Math.max(f.w, f.h) / Math.min(f.w, f.h);
const moment = (f) => (isVideo(f) ? f.dur : f.taken);
export const smaller = (f, than) => pixels(f) < pixels(than) * 0.9;

// A RAW and its JPG are a pair, a crop has another shape, and a burst has other names: none of them is a version.
const fits = (f) => pixels(f) > 0 && !RAW.test(f.name) && (isVideo(f) ? f.dur > LONG : f.taken > 0);
const sameMoment = (a, b) => (isVideo(a) ? Math.abs(a.dur - b.dur) <= 100 : a.taken === b.taken);
export const sameShot = (a, b) => fits(a) && fits(b) && isVideo(a) === isVideo(b) && coreName(a.name) === coreName(b.name) && sameMoment(a, b) && Math.abs(shape(a) - shape(b)) < 0.02 * shape(a);

// The largest file takes the ones that match it; what is left is tried again.
function clusters([top, ...rest]) {
  if (!rest.length) return [];
  const like = rest.filter((f) => sameShot(top, f));
  return [...(like.length ? [[top, ...like]] : []), ...clusters(rest.filter((f) => !like.includes(f)))];
}

// `spare` is only a proposal, and never the one in the timeline when the larger is kept out of it. With equal pixels there is none until the owner picks one to keep.
function group(copies, keepers) {
  const [top] = copies;
  const key = `v:${coreName(top.name)}|${moment(top)}|${shape(top).toFixed(2)}`;
  const picked = copies.find((f) => f.id === keepers.get(key));
  const keep = picked || top;
  return { key, name: top.name, video: isVideo(top), copies, keep, picked: !!picked, spare: copies.filter((f) => f !== keep && (picked || (smaller(f, keep) && !(keep.hid && !f.hid)))), extra: [], free: 0 };
}

// `apart` also holds folders ("in:<id>") that keep small versions on purpose.
export function versions({ all, folders }, apart = new Set(), keepers = new Map()) {
  // A video without a picture from Drive has the size of our 720p copy in its row.
  const own = all.filter((f) => f.mine && f.thumb && f.size && !f.rev.startsWith("m") && fits(f) && !apart.has(`in:${f.in}`));
  const once = new Map([...own].sort((a, b) => b.added - a.added).map((f) => [`${f.rev}-${f.size}`, f])); // of exact copies, the oldest
  const named = Map.groupBy([...once.values()], (f) => `${coreName(f.name)}|${isVideo(f) ? "" : f.taken}`);
  const places = new Map(folders.map((f) => [f.id, f.names.join(" / ")]));
  return [...named.values()].filter((list) => list.length > 1)
    .flatMap((list) => clusters(list.sort((a, b) => pixels(b) - pixels(a) || b.size - a.size)))
    .map((copies) => group(copies.map((f) => ({ ...f, place: `${places.get(f.in) || "My Drive"}${f.hid ? " · not in the timeline" : ""}` })), keepers)).filter((g) => !apart.has(g.key));
}

export const spareBytes = (g) => g.spare.reduce((n, f) => n + f.size, 0);
// The folders with the most small versions: an export folder is one decision, not hundreds.
export function crowded(groups, atLeast = 5) {
  const rows = Map.groupBy(groups.flatMap((g) => g.spare), (f) => f.in);
  return [...rows].map(([id, files]) => ({ id, n: files.length })).filter((r) => r.id && r.n >= atLeast).sort((a, b) => b.n - a.n);
}
