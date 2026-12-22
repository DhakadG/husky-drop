// How the owner arranged a share: cover photos, the order of its folders and
// the order of the photos. All three are optional fields of the share record.
import { validId } from "./library-drive.js";

const SORTS = ["taken", "taken-old", "added", "name", "custom"];
const COVERS_MAX = 500;
const FOLDERS_MAX = 2000;
const isId = (id) => typeof id === "string" && validId(id);

// { covers: {folder: file}, order: [folder], sort }, each only when it was sent.
export function arrangementFrom(b) {
  const covers = b.covers && typeof b.covers === "object" ? b.covers : {};
  return {
    ...("covers" in b && { covers: Object.fromEntries(Object.entries(covers).filter((pair) => pair.every(isId)).slice(-COVERS_MAX)) }),
    ...("order" in b && { order: [...new Set(Array.isArray(b.order) ? b.order.filter(isId) : [])].slice(0, FOLDERS_MAX) }),
    ...("sort" in b && { sort: SORTS.includes(b.sort) ? b.sort : "" }),
  };
}

export const arrangement = ({ covers = {}, order = [], sort = "" }) => ({ covers, order, sort });
export const hasCovers = (share) => Object.keys(share.covers || {}).length > 0;

// Folder id -> the row of its chosen photo. `files` are the files of the share, so
// a photo that was deleted or is not in the share falls back to the automatic cover.
export function chosenCovers(share, files) {
  const rows = new Map(files.filter((f) => f.th).map((f) => [f.id, f]));
  return new Map(Object.entries(share.covers || {}).filter(([, file]) => rows.has(file)).map(([folder, file]) => [folder, rows.get(file)]));
}
