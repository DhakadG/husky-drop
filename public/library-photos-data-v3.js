// What of a folder would go to Google Photos, in which albums, and why the rest
// stays out. No DOM. Limits and decisions: docs/GOOGLE-PHOTOS.md.
import { isVideo, RAW } from "./library-data-v3.js";
import { whenTaken } from "./share-order-v3.js";

const DEEP = 40;
export const ALBUM_MAX = 20_000;
const PHOTO_MAX = 200 * 1024 ** 2;
const VIDEO_MAX = 20 * 1024 ** 3;
const TAKES = /^(avif|bmp|gif|hei[cf]|ico|jpe?g|png|tiff?|webp|3gp|3g2|asf|avi|divx|m2ts?|m4v|mkv|mmv|mod|mov|mp4|mpe?g|mpg|mts|tod|wmv)$/i;
const LIVE_MS = 4000;
const SHORT_MS = 3000;

const stem = (f) => `${f.in}/${f.name.replace(/\.[^.]+$/, "").toLowerCase()}`;
const ending = (f) => f.name.match(/\.([^.]+)$/)?.[1] || f.mime.split("/")[1] || "";
const tooLarge = (f) => f.size > (isVideo(f) ? VIDEO_MAX : PHOTO_MAX);

// The first folder below the root on the way to `id`: "" for the root itself, null when it is elsewhere.
// Of several roots it is the root.
function branchOf(byId, roots) {
  const known = new Map(roots.map((id) => [id, roots.length > 1 ? id : ""]));
  return function branch(id, depth = 0) {
    if (known.has(id)) return known.get(id);
    const up = byId.get(id)?.in;
    const above = up && depth < DEEP ? branch(up, depth + 1) : null;
    known.set(id, above === "" ? id : above);
    return known.get(id);
  };
}

// The files right in the folder and its subfolders, and those that a shortcut puts there.
function inside({ all, byId, links = [] }, roots) {
  const branch = branchOf(byId, roots);
  const files = new Map(all.map((f) => [f.id, f]));
  const found = new Map();
  const add = (f, folder) => {
    const under = f ? branch(folder) : null;
    if (under !== null && !(found.get(f.id)?.under)) found.set(f.id, { ...f, under });
  };
  for (const f of all) add(f, f.in);
  for (const [id, folder] of links) add(files.get(id), folder);
  return [...found.values()];
}

// { files, out: { hidden, raw, copies, kind, large }, alone, pairs }: every file is in one list only.
// `alone` counts the RAW files without a photo of the same name. `pairs` tells which file goes in
// place of its copies: [{ keep, extra }]. `first` holds the copies that the owner chose.
export function sortOut(data, roots, first = new Set()) {
  const all = inside(data, [roots].flat());
  const developed = new Set(all.filter((f) => !RAW.test(f.name) && !isVideo(f)).map(stem));
  const out = { hidden: [], raw: [], copies: [], kind: [], large: [] };
  const seen = new Map(); // same bytes -> { keep, extra }
  const why = (f) => {
    if (f.hid) return "hidden";
    if (RAW.test(f.name)) return "raw";
    if (!TAKES.test(ending(f))) return "kind";
    if (tooLarge(f)) return "large";
    const same = sameBytes(f); // a revision that starts with "m" is no checksum
    if (f.rev.startsWith("m")) return "";
    if (!seen.has(same)) return seen.set(same, { keep: f, extra: [] }) && "";
    seen.get(same).extra.push(f);
    return "copies";
  };
  // The owner's own copy can be changed and stays. One in a subfolder says more about who took it than a loose one.
  const files = all.sort((a, b) => first.has(b.id) - first.has(a.id) || b.mine - a.mine || !a.under - !b.under || a.added - b.added).filter((f) => {
    const reason = why(f);
    if (reason) out[reason].push(f);
    return !reason;
  });
  return { files, out, alone: out.raw.filter((f) => !developed.has(stem(f))).length, pairs: [...seen.values()].filter((p) => p.extra.length) };
}

// Files that go and have a copy in another folder: [{ keep, extra }]. `apart`: groups that the owner wants to keep.
export const sameBytes = (f) => `${f.rev}-${f.size}`;
export function elsewhere({ all }, { files, out }, apart = new Set()) {
  const here = new Set([...files, ...Object.values(out).flat()].map((f) => f.id));
  const others = Map.groupBy(all.filter((f) => f.mine && !f.rev.startsWith("m") && !here.has(f.id)), sameBytes);
  return files.filter((f) => others.has(sameBytes(f)) && !apart.has(sameBytes(f))).map((keep) => ({ keep, extra: others.get(sameBytes(keep)) }));
}

// ---- What the owner may not want in the gallery. Only offered, never left out by itself ----

const MAYBE = [
  { id: "screens", icon: "smartphone", name: "Screenshots", fits: (f) => /screen[ _-]?(shot|rec)/i.test(f.name) },
  { id: "messages", icon: "message", name: "From messengers", fits: (f) => /^(img|vid)-\d{8}-wa\d+|whatsapp|^telegram/i.test(f.name) },
  { id: "live", icon: "live", name: "Moving part of Live Photos", fits: (f, stills) => isVideo(f) && f.dur > 0 && f.dur <= LIVE_MS && stills.has(stem(f)) },
  { id: "small", icon: "image", name: "Small pictures, under 1 megapixel", fits: (f) => !isVideo(f) && f.w > 0 && f.w * f.h < 1e6 },
  { id: "short", icon: "video", name: "Videos under 3 seconds", fits: (f) => isVideo(f) && f.dur > 0 && f.dur < SHORT_MS },
];
// What misses something. It can be in a group above as well. A video counts only once its file was read.
const MISSING = [
  { id: "nodate", icon: "calendar", name: "Without a date inside", fits: (f) => !f.taken && (!isVideo(f) || !!f.looked) },
  { id: "nocam", icon: "camera", name: "Photos that name no camera", fits: (f) => !isVideo(f) && !!f.taken && !f.cam },
];
export function maybes(files) {
  const stills = new Set(files.filter((f) => !isVideo(f)).map(stem));
  const groups = Map.groupBy(files, (f) => MAYBE.find((m) => m.fits(f, stills)));
  for (const m of MISSING) groups.set(m, files.filter(m.fits));
  return [...MAYBE, ...MISSING].filter((m) => groups.get(m)?.length).map((m) => ({ id: m.id, icon: m.icon, name: m.name, files: groups.get(m) }));
}

// ---- Albums ----

// What to call it: the folder, or the one that all of them are in, or their names.
export function titleOf({ byId }, roots) {
  const names = roots.map((id) => byId.get(id)?.name || "This folder");
  if (roots.length < 2) return names[0] || "This folder";
  const above = new Set(roots.map((id) => byId.get(id)?.in));
  const [up] = above;
  if (above.size === 1 && byId.get(up)?.in) return byId.get(up).name;
  return `${names[0]} and ${roots.length - 1} more`;
}

// The folder that a file is counted under: the first one below the root, or the root.
export const sourceOf = (f, roots) => f.under || roots[0];
function allOf(roots) {
  const all = roots.toSorted().join(",");
  const sum = [...all].reduce((n, c) => (Math.imul(n, 31) + c.charCodeAt(0)) | 0, 0);
  return all.length > 400 ? `${all.slice(0, 300)}~${roots.length}~${sum}` : all; // many folders: short, and still their own
}
// What a part of a send is called, so that it goes into the same album next time. A subfolder that
// has an album of its own is the same as that folder sent alone.
export const partOf = (by, roots, key) => (by === "folder" && key ? `one|${key}|` : `${by}|${allOf(roots)}|${key}`);
// The album that a part went into last, { album, at }, or null. For sends of before this was kept, the
// album of the same name that one of its folders went into. Another album of these folders is no hint:
// it held only a piece of them, or more than them.
export function lastAlbum({ went, last }, part, folders, name) {
  if (last[part]) return last[part];
  return went.filter((w) => !w.gone && w.name === name && folders.has(w.folder)).sort((a, b) => b.at - a.at)[0] || null;
}

export function albums(data, roots, files, by) {
  const { byId } = data;
  const list = [roots].flat();
  const own = titleOf(data, list);
  const of = {
    one: () => ({ key: "", name: own }),
    folder: (f) => ({ key: f.under, name: f.under ? byId.get(f.under)?.name || own : own }),
    camera: (f) => ({ key: f.cam || "", name: `${own} · ${f.cam || "other cameras"}` }),
  }[by];
  const groups = new Map();
  for (const f of files) {
    const { key, name } = of(f);
    if (!groups.has(key)) groups.set(key, { key, name, files: [] });
    groups.get(key).files.push(f);
  }
  const time = whenTaken;
  for (const g of groups.values()) g.files.sort((a, b) => time(a) - time(b));
  return [...groups.values()].sort((a, b) => !a.key - !b.key || b.files.length - a.files.length);
}

export const bytes = (files) => files.reduce((n, f) => n + f.size, 0);
// Without a date inside they land on the day of the upload.
export const dateless = (files) => files.filter(MISSING[0].fits);
