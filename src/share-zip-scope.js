// Which indexed files "download all" covers: everything under the share (or
// under one folder token) that today's share.folderIds still reaches.

import { json } from "./util.js";
import { resolveShareTargets } from "./share.js";
import { loadFiles, loadStats } from "./share-index.js";
import { folderName, walk } from "./share-search.js";
import { segment } from "./share-zip-track.js";

export async function scopeFiles(env, share, b) {
  if (share.mode === "redirect") return { error: json({ error: "redirect shares cannot be zipped by folder" }, 400) };
  const resolved = await resolveShareTargets(env, share, { folderToken: b.folderToken });
  if (resolved.error) return resolved;
  const [{ pointer, folders }, rows] = await Promise.all([loadStats(env, share.slug), loadFiles(env, share.slug)]);
  const targets = resolved.targets.map(([, id]) => id);
  if (!folders || (!rows.length && pointer.files) || (resolved.folderToken && targets.some((id) => !folders[id]))) {
    return { error: json({ error: "not indexed", indexed: false }, 409) };
  }
  const shared = walk(folders, share.folderIds);
  const scope = resolved.folderToken ? walk(folders, targets.filter((id) => shared.has(id))) : shared;
  // Entry paths start below the scope: a start folder (parent "") adds nothing.
  const dirs = new Map();
  const dirOf = (id) => {
    if (!dirs.has(id)) {
      const up = scope.get(id);
      dirs.set(id, up ? [dirOf(up), segment(folderName(folders, scope, id))].filter(Boolean).join("/") : "");
    }
    return dirs.get(id);
  };
  const except = new Set(Array.isArray(b.except) ? b.except : []);
  const picked = new Map();
  for (const f of rows) {
    // direct: files in the start folders themselves (their parent is ""), no subfolders.
    if (b.direct === true && scope.get(f.f)) continue;
    if (scope.has(f.f) && !except.has(f.id) && !picked.has(f.id)) picked.set(f.id, { item: {}, parsed: { fileId: f.id }, dir: dirOf(f.f) });
  }
  return { picked: [...picked.values()], rows, complete: pointer.complete !== false && targets.every((id) => folders[id]) };
}
