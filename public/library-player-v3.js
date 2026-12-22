// The albums' player on the library's videos: a tile plays when the mouse rests on it,
// Shift scrubs through it, and the viewer has the same controls. The engine reads
// files the way an album lists them, so a row of the library gets that shape here.
import { isVideo, thumb } from "./library-data-v3.js";
import { installHoverPreview, stopHoverPreview, videoWarmLease } from "./share-preview.js";
import { page } from "./share-urls.js";

// Drive sends about 30 to 50 Mbps. An original of phone 4K needs more than that and would stop all the time.
const EASY_BPS = 20_000_000;
const easy = (f) => f.dur > 0 && (f.size * 8000) / f.dur <= EASY_BPS && !navigator.connection?.saveData;
const HEAVY_BYTES = 50 * 1024 * 1024; // as in src/share-previews.js: from here on the original loads when asked
window.shareTrekker = { track() {} }; // the owner's own visits are not counted

export function playable(f, tile = null) {
  const id = encodeURIComponent(f.id);
  const pic = f.thumb || f.pic ? thumb(f) : "";
  return {
    id: f.id, name: f.name, mime: f.mime, size: f.size, w: f.w, h: f.h, row: f, _el: tile, heavy: f.size >= HEAVY_BYTES,
    thumb: pic, thumbs: pic ? { base: pic, mid: pic, max: `${pic}/max` } : null,
    dl: `/api/library/file/${id}`, dlExpiresAt: Infinity,
    preview: f.copy ? `/api/library/video/${id}/${f.copy}` : "", previewExpiresAt: Infinity,
    startHd: !!f.rough && easy(f), // the copy is still the old, rough one
  };
}

const players = new WeakMap(); // tile -> the file its hover preview plays
export function playOnHover(tile, f) {
  if (!isVideo(f)) return;
  const file = playable(f, tile);
  players.set(tile, file);
  installHoverPreview(tile, file);
}

// The viewer goes on with the video that the tile has loaded. Call the answer when it is open.
export function handOver(tile) {
  const file = players.get(tile);
  if (!file) return () => {};
  const lease = videoWarmLease(file);
  lease.claim(tile);
  stopHoverPreview(tile, file, { removeBar: true });
  tile.classList.remove("scrubbing");
  return () => lease.release(tile);
}

export const whileChoosing = (choosing) => (page.busy = choosing);
