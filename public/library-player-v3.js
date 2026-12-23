// The albums' player on the library's videos: a tile plays when the mouse rests on it,
// Shift scrubs through it, and the viewer has the same controls. The engine reads
// files the way an album lists them, so a row of the library gets that shape here.
import { isVideo, thumb } from "./library-data-v3.js";
import { ensureVideoPoster, installHoverPreview, leaveWhole, stopHoverPreview, videoWarmLease } from "./share-preview.js";
import { page } from "./share-urls.js";

// Drive sends about 30 to 50 Mbps. An original of phone 4K needs more than that and would stop all the time.
const EASY_BPS = 20_000_000;
const easy = (f) => f.dur > 0 && (f.size * 8000) / f.dur <= EASY_BPS && !navigator.connection?.saveData;
const HEAVY_BYTES = 50 * 1024 * 1024; // as in src/share-previews.js: from here on the original loads when asked
window.shareTrekker = { track() {} }; // the owner's own visits are not counted

// A browser asks for an original in three parts, and Drive takes a second for each: a short clip
// started after the mouse had left. A small file comes whole in half that time, and the last few stay.
const WHOLE_BYTES = 12_000_000;
const KEEP = 8;
const wholes = new Map(); // address -> { url: a promise, abort }
function forget(address) {
  const one = wholes.get(address);
  wholes.delete(address);
  one?.url.then(URL.revokeObjectURL, () => {});
}
async function fetchWhole(address, signal) {
  const answer = await fetch(address, { signal });
  if (!answer.ok) throw new Error(`The video did not load: ${answer.status}`);
  return URL.createObjectURL(await answer.blob());
}
export const wholeFile = (address) => ({
  async bring() {
    const one = wholes.get(address) || { abort: new AbortController() };
    one.url ||= fetchWhole(address, one.abort.signal).then((url) => (one.done = url));
    wholes.delete(address);
    wholes.set(address, one); // the newest is last
    if (wholes.size > KEEP) forget([...wholes.keys()].find((key) => wholes.get(key).done)); // never one that still loads
    try {
      return await one.url;
    } catch (error) {
      if (wholes.get(address) === one) wholes.delete(address);
      if (error.name === "AbortError") throw error;
      return ""; // the browser then asks for the parts itself
    }
  },
  stop() {
    const one = wholes.get(address);
    if (one && !one.done) one.abort.abort();
  },
});

export function playable(f, tile = null) {
  const id = encodeURIComponent(f.id);
  const pic = f.thumb || f.pic ? thumb(f) : "";
  return {
    id: f.id, name: f.name, mime: f.mime, size: f.size, w: f.w, h: f.h, row: f, _el: tile, heavy: f.size >= HEAVY_BYTES,
    thumb: pic, thumbs: pic ? { base: pic, mid: pic, max: `${pic}/max` } : null,
    dl: `/api/library/file/${id}`, dlExpiresAt: Infinity,
    preview: f.copy ? `/api/library/video/${id}/${f.copy}` : "", previewExpiresAt: Infinity,
    whole: !f.copy && f.size > 0 && f.size <= WHOLE_BYTES && !navigator.connection?.saveData ? wholeFile(`/api/library/file/${id}?inline=1`) : null,
    startHd: !!f.rough && easy(f), // the copy is still the old, rough one
  };
}

// Clips that are over before their file arrives load as soon as the page rests on them.
// In a folder full of them only the first few do, and the others when pointed at.
const SHORT_MS = 3000;
const REST_MS = 800;
const early = new Map(); // tile -> its timer
const nearby = globalThis.IntersectionObserver && new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    clearTimeout(early.get(target));
    if (!isIntersecting) leaveWhole(players.get(target));
    early.delete(target);
    if (!isIntersecting || early.size >= 4) continue;
    early.set(target, setTimeout(() => players.get(target).whole.bring().catch(() => {}), REST_MS));
  }
});

const players = new WeakMap(); // tile -> the file its hover preview plays
export function playOnHover(tile, f) {
  if (!isVideo(f)) return;
  const file = playable(f, tile);
  players.set(tile, file);
  installHoverPreview(tile, file);
  if (file.whole && f.dur > 0 && f.dur < SHORT_MS && matchMedia("(hover: hover)").matches) nearby?.observe(tile);
}

// Drive has no picture of this video, as for every clip under a second: a frame of the video is one.
export function drawFrame(tile) {
  const file = players.get(tile);
  if (!file) return;
  Object.assign(file, { thumb: "", thumbs: null });
  ensureVideoPoster(file, tile);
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
