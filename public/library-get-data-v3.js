// Fetch a shoot: what a link means, what is chosen, and the names on disk. No page here, so
// scripts/library-get-test.mjs can run it.
import { fileExt, fileFamily } from "./drop-kinds.js";

const ID = "[\\w-]{10,120}";
const FORMS = [new RegExp(`/(?:folders|d|folderview)/(${ID})`), new RegExp(`[?&]id=(${ID})`), new RegExp(`^(${ID})$`)];

// { id, key } of a pasted link, or null.
export function parseLink(text) {
  const link = String(text || "").trim();
  if (/^https?:/i.test(link) && !/^https?:\/\/(drive|docs)\.google\.com\//i.test(link)) return null;
  const id = FORMS.map((form) => link.match(form)?.[1]).find(Boolean);
  return id ? { id, key: /[?&]resourcekey=([\w-]{1,120})/i.exec(link)?.[1] || "" } : null;
}

// ---- Kinds ----

// What cameras, drones and recorders write beside the footage for themselves. XMP (edits), SRT and
// LUTs are not among them: somebody may need those.
const EXTRAS = new Set("xml thm lrv lrf ctg bdm bup ifo cpi mpl bin bnp int inp smi ppn dat idx db ini lnk url tmp ds_store".split(" "));
const SOUND = new Set("wav mp3 aac m4a aif aiff flac ogg bwf".split(" "));
const FOOTAGE = new Set("mxf r3d braw crm ari arx insv 360 insp".split(" "));
const ORDER = ["video", "raw", "photo", "sound", "file", "extra"];
export const ICON = { video: "video", raw: "aperture", photo: "image", sound: "volume", file: "file", extra: "settings" };

export const extOf = (name) => fileExt(name) || /\.([a-z0-9_]{1,10})$/i.exec(name)?.[1].toLowerCase() || "";
export function kindOf(f) {
  const ext = extOf(f.name);
  if (EXTRAS.has(ext)) return "extra";
  if (FOOTAGE.has(ext)) return "video";
  if (SOUND.has(ext) || /^audio\//.test(f.mime)) return "sound";
  return fileFamily(f.name, f.mime);
}

// ---- The tree ----

// A folder: { name, path, folders, files, state }. A file: Drive's row, with `on` and `path`.
export const newFolder = (item, up) => ({ ...item, path: up ? [...up.path, item.name] : [], up: up || null, folders: [], files: [], want: up ? up.want : true, state: "waiting" });

// Puts one page of a folder into the tree. Returns the folders to read next. Shortcuts can point
// back up the tree, so a folder is read once. `out` holds the files unticked the last time.
export function addItems(folder, items, seen, out = new Set()) {
  const next = [];
  for (const item of items) {
    if (!item.folder) folder.files.push({ ...item, on: folder.want && !item.no && !out.has(item.id), path: folder.path });
    else if (!seen.has(item.id)) {
      seen.add(item.id);
      next.push(newFolder(item, folder));
    }
  }
  folder.folders.push(...next);
  return next;
}

export function* filesOf(folder) {
  yield* folder.files;
  for (const child of folder.folders) yield* filesOf(child);
}
export function* foldersOf(folder) {
  yield folder;
  for (const child of folder.folders) yield* foldersOf(child);
}

export function tick(folder, on) {
  for (const f of foldersOf(folder)) f.want = on; // for what is still to be read in it
  for (const f of filesOf(folder)) f.on = on && !f.no;
}

// One walk for all the numbers of the page. `off` holds the file types that are left out.
export function tally(root, off) {
  const types = new Map();
  const sum = { n: 0, bytes: 0, all: 0, left: 0, no: 0 };
  const count = (folder) => {
    const box = (folder.sum = { n: 0, bytes: 0, all: 0, on: 0 });
    for (const f of folder.files) {
      if (f.no) {
        sum.no++;
        continue;
      }
      const ext = extOf(f.name);
      const type = types.get(ext) || { ext, kind: kindOf(f), n: 0, bytes: 0 };
      types.set(ext, Object.assign(type, { n: type.n + 1, bytes: type.bytes + f.size }));
      if (off.has(ext)) continue;
      box.all++;
      if (f.on) Object.assign(box, { n: box.n + 1, bytes: box.bytes + f.size });
    }
    for (const child of folder.folders) for (const [k, v] of Object.entries(count(child))) box[k] += v;
    return box;
  };
  Object.assign(sum, count(root));
  sum.types = [...types.values()].sort((a, b) => ORDER.indexOf(a.kind) - ORDER.indexOf(b.kind) || b.bytes - a.bytes);
  sum.left = sum.types.filter((t) => off.has(t.ext)).reduce((n, t) => n + t.n, 0);
  return sum;
}
export const isPicked = (f, off) => f.on && !f.no && !off.has(extOf(f.name));
export const picked = (root, off) => [...filesOf(root)].filter((f) => isPicked(f, off));

// The types left out at the start: what the owner said last time, else the camera's own files.
export const startsOff = (type, choices) => choices[type.ext] ?? type.kind === "extra";

// ---- Names on disk ----

const RESERVED = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
export function diskName(name) {
  const clean = String(name).replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").replace(/[. ]+$/, "").slice(0, 200) || "_";
  return RESERVED.test(clean) ? `_${clean}` : clean;
}

// Drive lets two things in a folder have one name, and Windows sees no difference between A and a.
// The ID decides who keeps the name, so it is the same on each visit.
export function diskNames(items) {
  const groups = Map.groupBy(items, (item) => diskName(item.name).toLowerCase());
  const names = new Map();
  for (const group of groups.values()) {
    group.sort((a, b) => (a.id < b.id ? -1 : 1)).forEach((item, i) => {
      const name = diskName(item.name);
      const dot = item.folder ? -1 : name.lastIndexOf(".");
      names.set(item.id, !i ? name : dot > 0 ? `${name.slice(0, dot)} (${item.id.slice(-6)})${name.slice(dot)}` : `${name} (${item.id.slice(-6)})`);
    });
  }
  return names;
}

const version = (f) => f.md5 || `${f.at}-${f.size}`;

// What the download manager needs to know: a place on the disk for each file. Names are settled over
// the whole folder and not only the chosen files, so that they stay the same on each visit.
export function plan(root, off) {
  const files = [];
  const walk = (folder, dirs) => {
    const names = diskNames([...folder.folders, ...folder.files]);
    for (const f of folder.files) if (isPicked(f, off)) files.push({ id: f.id, key: f.key || "", name: names.get(f.id), dirs, size: f.size, rev: version(f) });
    for (const child of folder.folders) walk(child, [...dirs, names.get(child.id)]);
  };
  walk(root, []);
  return files;
}
export const isHere = (f, marks) => !!marks.get(f.id)?.done && marks.get(f.id).rev === version(f);

// For a copy in Drive: folder after folder, parents first, up to ten files at a time. A folder in
// which nothing is chosen is left out.
export function batches(root, files, size = 10) {
  const chosen = new Set(files.map((f) => f.id));
  const walk = (folder, parent) => {
    const mine = folder.files.filter((f) => chosen.has(f.id)).map((f) => ({ id: f.id, key: f.key || "", name: f.name, at: f.at, rev: version(f) }));
    const own = Array.from({ length: Math.ceil(mine.length / size) }, (_, i) => ({ folder, parent, batch: mine.slice(i * size, (i + 1) * size) }));
    const below = folder.folders.flatMap((child) => walk(child, folder));
    return own.length ? [...own, ...below] : below.length ? [{ folder, parent, batch: [] }, ...below] : [];
  };
  return walk(root, null);
}

// ---- rclone ----

const quote = (text) => `"${String(text).replace(/["`$\r\n]/g, "")}"`; // the same in PowerShell, cmd and bash
const target = (path) => quote(path.replaceAll("\\", "/")); // "D:\\" would eat the closing quote

// The name of the list and of the folder: as they are on the disk, less what a shell would read as its own.
export const listName = (name) => diskName(name).replace(/[`$%!]/g, "_");
// How rclone writes a name from Drive: a slash or a line break in it becomes a sign that looks like it.
const rcloneName = (name) => name.replace(/[／␀-␟␡]/g, "‛$&").replace(/\//g, "／").replace(/[\u0000-\u001f]/g, (c) => String.fromCharCode(0x2400 + c.charCodeAt(0))).replace(/\u007f/g, "␡");

// rclone finds files by their path in Drive, so of two with one path it can take only one.
export function rcloneList(files) {
  const paths = files.map((f) => [...f.path, f.name].map(rcloneName).join("/"));
  const good = [...new Set(paths)];
  return { text: `${good.join("\n")}\n`, lost: paths.length - good.length };
}
export function rcloneCommand({ link, name, remote, to, list }) {
  const drive = `${remote},root_folder_id=${link.id}${link.key ? `,resource_key=${link.key}` : ""}:`;
  return `rclone copy ${quote(drive)} ${target(to || listName(name))} --files-from-raw ${quote(list)} --transfers 4 --retries 10 --progress`;
}
// A link to one file has no folder to start from.
export const rcloneFile = ({ link, name, remote, to }) => `rclone backend copyid ${quote(`${remote}:`)} ${link.id} ${target(`${(to || listName(name)).replace(/[\\/]+$/, "")}/`)} --progress`;
export const goodRemote = (name) => /^[\w][\w .+@-]*$/.test(name);
