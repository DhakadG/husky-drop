// What the index knows of one folder, in the shape of Drive's own answer, so that a
// folder opens before Drive has said anything. Drive's answer replaces it. No DOM.
import { FILE_ORDER, needsAll } from "./share-order-v3.js";

const PAGE = 200; // folders come first in it, as in Drive's
const BLANK = { size: 0, at: 0, added: 0, taken: 0, thumb: false, in: "", w: 0, h: 0, dur: 0, link: "" }; // the index leaves these out
const WEEK_MS = 7 * 86400_000;
const ORDER = { name: FILE_ORDER.name, added: FILE_ORDER.added, new: (a, b) => b.at - a.at, old: (a, b) => a.at - b.at, size: (a, b) => b.size - a.size };

// My Drive has no row of its own. It is where most of the owner's top folders are.
function rootOf({ byId }) {
  const count = new Map();
  for (const f of byId.values()) if (f.in && !f.owner && !byId.has(f.in)) count.set(f.in, (count.get(f.in) || 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
}

function headOf({ byId }, id, root) {
  const above = [];
  let up = byId.get(id);
  for (; up && byId.has(up.in) && above.length < 24; up = byId.get(up.in)) above.unshift({ id: up.in, name: byId.get(up.in).name });
  const { name, owner } = byId.get(id);
  return { id, name, ...(owner && { owner }), top: up.in === root ? "drive" : "shared", above };
}

// Null when the index does not know the folder, or nothing in it.
export function folderFromIndex(data, id, order, sort) {
  const root = rootOf(data);
  const at = id === "root" ? root : id;
  if (!at || (id !== "root" && !data.folders.some((f) => f.id === id))) return null;
  const folders = data.folders.filter((f) => f.in === at).sort(FILE_ORDER.name);
  const links = new Map(data.links.filter(([, folder]) => folder === at).map(([to, , self]) => [to, self]));
  const files = [];
  for (const f of data.all) {
    if (f.in === at) files.push({ ...BLANK, ...f });
    if (links.has(f.id)) files.push({ ...BLANK, ...f, self: links.get(f.id) }); // the trash must take the shortcut
  }
  if (!folders.length && !files.length) return null;
  files.sort(FILE_ORDER[sort] || ORDER[order]);
  const some = needsAll(sort) ? files : files.slice(0, Math.max(0, PAGE - folders.length));
  const folder = id === "root" ? { id, name: "My Drive", top: "drive", above: [] } : headOf(data, id, root);
  return { folder, folders, files: some, next: some.length < files.length ? "index" : "" };
}

export const recentFromIndex = (data, now = Date.now()) => data.files.filter((f) => f.mine && f.added > now - WEEK_MS).sort(ORDER.new).slice(0, 24).map((f) => ({ ...BLANK, ...f }));
