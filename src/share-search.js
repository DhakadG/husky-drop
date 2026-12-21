// POST /api/share/search {slug, pin, q, folderToken?} - file and folder names,
// answered from the share-index blobs in R2, never Drive.

import { cleanText, json } from "./util.js";
import { gatePin } from "./store.js";
import { loadActiveShare, publicShareFile, requireViewer, resolveShareTargets } from "./share.js";
import { folderFid, loadFiles, loadStats } from "./share-index.js";
import { previewIndex } from "./previews.js";
import { sharePreviewIndex } from "./share-previews.js";
import { signShareToken } from "./share-token.js";

const MAX_FILES = 200;
const MAX_FOLDERS = 20;
const norm = (s) => String(s ?? "").normalize("NFKC").trim().toLowerCase();

// id -> parent id ("" for a start folder), for everything below `starts`.
export function walk(folders, starts) {
  const parents = new Map(starts.filter((id) => folders[id]).map((id) => [id, ""]));
  for (const [id] of parents) {
    // A Map grows under its own iterator, so this is the queue as well.
    for (const sub of folders[id].subfolders || []) if (folders[sub] && !parents.has(sub)) parents.set(sub, id);
  }
  return parents;
}

// The stored name is the last "/" segment, which cuts a Drive name holding one.
export function folderName(folders, parents, id) {
  const { name, path = "" } = folders[id];
  const above = `${folders[parents.get(id)]?.path}/`;
  return cleanText((path.startsWith(above) ? path.slice(above.length) : name) || "folder", 200);
}

// An index row in the shape Drive returns.
const driveRow = (f) => ({
  id: f.id,
  name: f.n,
  mimeType: f.m,
  size: f.s,
  modifiedTime: f.t ? new Date(f.t).toISOString() : "",
  thumbnailLink: f.th ? "indexed" : "",
  videoMediaMetadata: { durationMillis: f.d },
  rev: f.r,
});

export async function searchShare(request, env) {
  const b = await request.json().catch(() => ({}));
  const { share, error } = await loadActiveShare(env, cleanText(b.slug || "", 60));
  if (error) return error;
  if (share.mode === "redirect") return json({ error: "redirect shares cannot be searched" }, 400);
  const gate = await requireViewer(request, env, share);
  if (gate.error) return gate.error;
  const failure = await gatePin(request, env, share, b.pin, "share:", `share-${share.slug}`);
  if (failure) return failure;
  const resolved = await resolveShareTargets(env, share, { folderToken: b.folderToken });
  if (resolved.error) return resolved.error;
  const q = norm(cleanText(b.q || "", 80));
  if (q.length < 2) return json({ error: "search needs 2 letters" }, 400);
  return json(await searchIndex(env, share, resolved, q));
}

// Every gate has passed: read the index and answer.
async function searchIndex(env, share, resolved, q) {
  const [{ pointer, folders }, rows] = await Promise.all([loadStats(env, share.slug), loadFiles(env, share.slug)]);
  if (!folders || (!rows.length && pointer.files)) return { indexed: false };

  // The stored root/parent flags can be stale; only what today's share.folderIds
  // reaches is visible, also below a folder token minted before a removal.
  const shared = walk(folders, share.folderIds);
  const targets = resolved.targets.map(([, id]) => id);
  // Anything below a shared folder is itself shared, so checking the start is enough.
  const scope = resolved.folderToken ? walk(folders, targets.filter((id) => shared.has(id))) : shared;

  const words = q.split(/\s+/);
  const matches = (name) => {
    const n = norm(name);
    return words.every((w) => n.includes(w));
  };
  const nameOf = (id) => folderName(folders, shared, id);
  const cards = new Map();
  const card = (id) => {
    if (!cards.has(id)) cards.set(id, Promise.all([folderFid(env, id), signShareToken(env, "ls", share.slug, id, 4 * 3600)]).then(([fid, ls]) => ({ fid, name: nameOf(id), ls })));
    return cards.get(id);
  };

  // The folders from below the album down to this one.
  const trail = (id) => {
    const chain = [];
    for (let at = id; shared.get(at); at = shared.get(at)) chain.unshift(card(at));
    return Promise.all(chain);
  };

  const found = rows.filter((f) => scope.has(f.f) && matches(f.n)).sort((x, y) => y.t - x.t);
  const hits = [...scope.keys()]
    .filter((id) => shared.get(id) && !(resolved.folderToken && targets.includes(id)) && matches(nameOf(id)))
    .sort((x, y) => nameOf(x).localeCompare(nameOf(y)))
    .slice(0, MAX_FOLDERS);

  const [previews, imagePreviews] = await Promise.all([previewIndex(env), sharePreviewIndex(env)]);
  const files = await Promise.all(found.slice(0, MAX_FILES).map(async (f) => ({
    ...(await publicShareFile(env, share, driveRow(f), previews, imagePreviews)),
    in: shared.get(f.f) ? nameOf(f.f) : "",
    path: (await trail(f.f)).map((c) => c.fid),
  })));
  const matched = await Promise.all(hits.map(async (id) => ({ ...(await card(id)), path: await trail(id) })));
  const complete = pointer.complete !== false && targets.every((id) => folders[id]);
  return { indexed: true, complete, total: found.length, files, folders: matched };
}
