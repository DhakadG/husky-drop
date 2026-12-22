// One share for the v3 admin: what is in it and who looked. Read from the
// stored index, never from Drive, so it shows what the last index run saw.

import { chosenCovers, hasCovers } from "./share-arrange.js";
import { addShareStats, json } from "./util.js";
import { liveShareStats } from "./store.js";
import { TIER_VARIANT, mediaRev, serveMedia } from "./media-cache.js";
import { fileState, previewIndex } from "./previews.js";
import { adminShare, shareIndexStates } from "./share-admin.js";
import { loadFiles, loadStats } from "./share-index.js";
import { sharePreviewIndex, wantsPreview } from "./share-previews.js";

const COVERS = 3;
export const thumb = (f) => `/api/admin/media/${encodeURIComponent(f.id)}/${mediaRev({ rev: f.r })}`;

// The guest address for the same picture is closed while a share is paused or
// ended, or asks for a Google sign-in. The owner still sees what is in it.
export function adminThumb(request, env, ctx, [fileId, rev]) {
  if (!/^[\w-]{1,120}$/.test(fileId) || !/^[a-z0-9]{1,16}$/i.test(rev)) return json({ error: "picture not found" }, 404);
  if (!env.GOOGLE_CLIENT_ID) return json({ error: "Drive not configured" }, 503);
  return serveMedia(request, ctx, env, { fileId, variant: TIER_VARIANT.base, rev });
}

// Every folder id mapped to the card it counts towards. A share of one folder
// shows that folder's subfolders, and its loose files as a card of their own.
function cardOf(folders, roots) {
  const only = roots.length === 1 && folders[roots[0]].subfolders?.some((id) => folders[id]) ? roots[0] : "";
  const cards = new Map(only ? [[only, only]] : []);
  const tops = only ? folders[only].subfolders.filter((id) => folders[id]) : roots;
  for (const top of tops) {
    const stack = [top];
    while (stack.length) {
      const id = stack.pop();
      if (cards.has(id)) continue; // a folder shared twice, or a shortcut loop
      cards.set(id, top);
      stack.push(...(folders[id].subfolders || []).filter((sub) => folders[sub]));
    }
  }
  return cards;
}

async function folderCards(env, share) {
  const { folders } = await loadStats(env, share.slug);
  if (!folders) return null;
  const [files, images, videos] = await Promise.all([loadFiles(env, share.slug), sharePreviewIndex(env), previewIndex(env)]);
  const roots = (share.folderIds || []).filter((id) => folders[id]);
  if (!roots.length) return [];
  // Only videos are given up on; a photo that failed is tried again.
  const preview = (f) => {
    if (/^video\//.test(f.m)) return fileState(videos, f.id);
    return wantsPreview({ name: f.n, mime: f.m, size: f.s }) && images.files[f.id]?.r !== f.r ? "pending" : "ready";
  };
  const cards = cardOf(folders, roots);
  const groups = new Map([...new Set(cards.values())].map((id) => [id, { id, name: folders[id].name, files: 0, videos: 0, bytes: 0, pending: 0, failed: 0, ready: 0, best: [] }]));
  for (const f of files) {
    const g = groups.get(cards.get(f.f));
    if (!g) continue;
    g.files += 1;
    g.bytes += f.s || 0;
    if (/^video\//.test(f.m)) g.videos += 1;
    g[preview(f)] += 1;
    if (f.th) g.best = [...g.best, f].sort((a, b) => b.t - a.t).slice(0, COVERS);
  }
  for (const [id, f] of chosenCovers(share, files)) {
    const g = groups.get(id);
    if (g) g.first = f;
  }
  const shown = [...groups.values()].filter((g) => g.files || groups.size === 1).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return shown.map(({ best, first, ...g }) => ({ ...g, covers: [...(first ? [first] : []), ...best.filter((f) => f.id !== first?.id)].slice(0, COVERS).map(thumb) }));
}

const load = (env, slug) => env.KV.get(`share:${slug}`, "json");

export async function shareDetail(env, slug) {
  const share = await load(env, slug);
  if (!share) return json({ error: "share not found" }, 404);
  const [folders, base, deltas, [index]] = await Promise.all([folderCards(env, share), env.KV.get(`sstats:${slug}`, "json"), liveShareStats(env), shareIndexStates(env, [share])]);
  const stats = addShareStats(base, deltas.get(slug));
  const viewers = Object.entries(stats.viewers)
    .map(([email, v]) => ({ email, name: v.n || "", at: v.at || 0 }))
    .sort((a, b) => b.at - a.at);
  return json({ share: adminShare(share, stats, index), folders, viewers });
}

// The picture on a row of the shares list: the chosen cover, else the newest folder cover.
export async function shareCover(env, slug) {
  const share = await load(env, slug);
  if (!share) return json({ error: "share not found" }, 404);
  const chosen = hasCovers(share) ? chosenCovers(share, await loadFiles(env, slug)) : new Map();
  const own = share.folderIds?.map((id) => chosen.get(id)).find(Boolean);
  if (own) return json({ cover: thumb(own) });
  const { folders } = await loadStats(env, slug);
  const [newest] = Object.values(folders || {}).map((f) => f.cover).filter(Boolean).sort((a, b) => b.t - a.t);
  return json({ cover: newest ? thumb(newest) : "" });
}
