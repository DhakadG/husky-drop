// What changed in Drive between two states of the index. No DOM.
import { count, join } from "./library-data-v3.js";

const bytesOf = (f) => (f.size && !f.rev?.startsWith("m") ? `${f.rev}-${f.size}` : ""); // "m": Drive has no checksum
const place = (data, id) => data.folders.find((f) => f.id === id)?.names.join(" / ") || "My Drive";

// The highest folder above a file that is gone too: one line for it instead of one for each file.
function goneAbove(id, before, still) {
  let top = "";
  for (let at = id, depth = 0; before.byId.has(at) && depth < 40; at = before.byId.get(at).in, depth += 1) if (!still.has(at)) top = at;
  return top;
}

function sortFiles(before, after, out) {
  const was = new Map(before.all.map((f) => [f.id, f]));
  const same = new Map(before.all.map((f) => [bytesOf(f), f]));
  same.delete("");
  for (const f of after.all) {
    const old = was.get(f.id);
    const twin = same.get(bytesOf(f));
    if (!old) (twin ? out.copied : out.added).push({ file: f, from: twin });
    else if (old.in !== f.in) out.moved.push({ file: f, from: old });
    else if (old.name !== f.name) out.renamed.push({ file: f, from: old });
  }
}

function sortFolders(before, after, out) {
  const was = new Map(before.folders.map((f) => [f.id, f]));
  for (const f of after.folders) {
    const old = was.get(f.id);
    if (!old) out.added.push({ folder: f });
    else if (old.in !== f.in) out.moved.push({ folder: f, from: old });
    else if (old.name !== f.name) out.renamed.push({ folder: f, from: old });
  }
}

function sortDeleted(before, after, out) {
  const files = new Set(after.all.map((f) => f.id));
  const still = new Set(after.folders.map((f) => f.id));
  const lost = before.all.filter((f) => !files.has(f.id));
  const under = Map.groupBy(lost, (f) => goneAbove(f.in, before, still));
  const tops = new Set(before.folders.filter((f) => !still.has(f.id)).map((f) => goneAbove(f.id, before, still)));
  for (const id of tops) out.deleted.push({ folder: before.folders.find((f) => f.id === id), files: under.get(id)?.length || 0 });
  for (const file of under.get("") || []) out.deleted.push({ file });
}

// Two states as buildIndex makes them. Each kind is a list of
// { file or folder, from?, files? }; `from` is how it was, or what it is a copy of.
export function changes(before, after) {
  const out = { deleted: [], moved: [], renamed: [], copied: [], added: [] };
  sortDeleted(before, after, out);
  sortFolders(before, after, out);
  sortFiles(before, after, out);
  return out;
}

// "2 folders and 214 files": a deleted folder counts with what was in it.
export function amount(rows) {
  const folders = rows.filter((r) => r.folder).length;
  const files = rows.reduce((n, r) => n + (r.file ? 1 : r.files || 0), 0);
  return [folders && count(folders, "folder"), files && count(files, "file")].filter(Boolean).join(" and ");
}

export const headline = (found) => join(Object.entries(found).map(([kind, rows]) => (rows.length ? `${amount(rows)} ${kind}` : "")));

// The second line of a row.
export function rowLine(kind, { file, folder, from, files }, before, after) {
  const it = file || folder;
  if (kind === "renamed") return `Was ${from.name}`;
  if (kind === "moved") return `From ${place(before, from.in)} to ${place(after, it.in)}`;
  if (kind === "copied") return `In ${place(after, it.in)}, a copy of ${from.name} in ${place(before, from.in)}`;
  if (kind === "deleted") return join([`Was in ${place(before, it.in)}`, files ? count(files, "file") : ""]);
  return `In ${place(after, it.in)}`;
}
