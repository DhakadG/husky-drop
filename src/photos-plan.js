// Which album each file of a job to Google Photos goes into, and the record of which folder went
// into which album. The record (`went` in the list of jobs) outlives the jobs and the albums:
//   { "<folder>|<album>": { folder, album, name, n, at, gone? } }   n: files, each counted once
// `last` tells for each part of a send, as the page calls it, the album that it went into: { "<part>": { album, at } }
import { validId } from "./library-drive.js";
import { cleanText } from "./util.js";

export const ALBUM_MAX = 20_000;
export const FILES_MAX = 50_000;

// `folders` names the folders that the files come from, `from` tells which one for each file.
const PART_MAX = 600; // as public/library-photos-data-v3.js has it
function readAlbum(folder, { to, name, files, folders, from, part }) {
  const where = (Array.isArray(folders) ? folders : []).map((id) => (validId(id || "") ? id : folder));
  const at = (i) => where[Array.isArray(from) ? from[i] : 0] || folder;
  const pairs = (Array.isArray(files) ? files : []).map((id, i) => [id, at(i)]).filter(([id]) => typeof id === "string" && validId(id));
  return { to: typeof to === "string" ? to : null, name: cleanText(name || "", 200).trim(), part: cleanText(part || "", PART_MAX), files: new Map(pairs) };
}
export function readPlan(body) {
  const folder = validId(body.folder || "") ? body.folder : "";
  const albums = (Array.isArray(body.albums) ? body.albums : []).map((a) => readAlbum(folder, a || {})).filter((a) => a.files.size);
  return folder && albums.every((a) => a.to || (a.to === "" && a.name)) ? { folder, name: cleanText(body.name || "", 200), albums } : null;
}

// `to` is the key of an album that this app made, or "" for a new one. Two new ones of one name are one.
// Null when an album is not there: the owner chooses again, nothing goes elsewhere.
export function aim(plan, albums) {
  const merged = new Map();
  for (const { to, name, files, part } of plan.albums) {
    if (to && !(Object.hasOwn(albums, to) && albums[to].id)) return null;
    const at = to || `new ${name.toLowerCase()}`;
    const album = merged.get(at) || { key: to || `new|${crypto.randomUUID()}`, name: to ? albums[to].name : name, parts: [], files: new Map() };
    if (part) album.parts.push(part);
    for (const [id, folder] of files) if (!album.files.has(id)) album.files.set(id, folder);
    merged.set(at, album);
  }
  const made = [...merged.values()].map(({ key, name, parts, files }) => {
    const folders = [...new Set(files.values())];
    return { key, name, parts, files: [...files.keys()], folders, from: [...files.values()].map((id) => folders.indexOf(id)) };
  });
  return { ...plan, albums: made, total: made.reduce((n, a) => n + a.files.length, 0) };
}
export const fits = (plan) => plan.total > 0 && plan.total <= FILES_MAX && plan.albums.every((a) => a.files.length <= ALBUM_MAX);

// ---- The record ----

function add(went, album, folder, n, at) {
  const key = `${folder}|${album.key}`;
  went[key] = { folder, album: album.key, name: album.name, n: (went[key]?.n || 0) + n, at };
}
// `ids`: what is newly in the album. Nothing to do before the record was made from the older jobs.
export function record(all, album, ids, fallback, at = Date.now()) {
  if (!all.went) return;
  if (album.parts?.length) all.last = { ...all.last, ...Object.fromEntries(album.parts.map((part) => [part, { album: album.key, at }])) };
  const place = new Map(album.files.map((id, i) => [id, album.folders?.[album.from[i]] || fallback]));
  for (const [folder, list] of Map.groupBy(ids, (id) => place.get(id))) add(all.went, album, folder, list.length, at);
}
// The owner deleted the album in Google Photos: what went is still known, but nothing can be added.
export const forgetAlbum = (went = {}, key) => Object.fromEntries(Object.entries(went).map(([at, w]) => (w.album === key ? [`${w.folder}|gone ${w.at} ${key}`, { ...w, album: "", gone: true }] : [at, w])));

// Once: from the jobs of before. `plans`: job id -> its albums. Then the key of an album was
// `<folder>|<subfolder or camera>`, or `=<name>`.
function folderOf(job, album) {
  if (album.key.startsWith("=")) return job.folder;
  const [folder, sub = ""] = album.key.split("|");
  return validId(sub) && sub.length > 15 ? sub : folder; // the name of a camera is shorter than an ID of Drive
}
export function recordOf({ jobs, albums }, plans) {
  const all = { went: {} };
  const seen = new Set();
  for (const job of jobs.toReversed()) {
    const failed = new Set(job.fails.map(([id]) => id));
    (plans.get(job.id) || []).slice(0, job.album + 1).forEach((album, i) => {
      const gone = i < job.album ? album.files : album.files.slice(0, job.at);
      const ids = gone.filter((id) => !failed.has(id) && !seen.has(`${album.key} ${id}`));
      for (const id of ids) seen.add(`${album.key} ${id}`);
      if (albums[album.key]?.id) record(all, album, ids, folderOf(job, album), job.finishedAt || job.movedAt);
    });
  }
  return all.went;
}
