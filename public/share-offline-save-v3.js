// Keeps an album on this device: its listings, photos (two sizes), ready video
// previews and the page itself. sw.js answers from this copy without a network.
import "/sw-keys.js";
import { meta, pin, slug } from "./share-state.js";
import { loadPswp } from "./share-viewer.js";

const K = globalThis.offlineKeys;
const AT_ONCE = 4;
const NEVER = Date.UTC(2100, 0); // a saved address does not run out
const PHOTO_BYTES = 400_000; // both sizes of one photo, measured roughly
const VIDEO_BYTES_PER_S = 1_000_000; // the most that our own copy of a video takes

const open = () => caches.open(K.cacheName(slug));
const store = (cache, key, data) => cache.put(key, new Response(JSON.stringify(data), { headers: { "content-type": "application/json" } }));

export const works = () => "serviceWorker" in navigator && "caches" in globalThis;

export async function readStatus() {
  if (!works() || !(await caches.has(K.cacheName(slug)))) return null;
  const hit = await (await open()).match(K.STATUS);
  return hit ? hit.json() : null;
}
export const forget = () => caches.delete(K.cacheName(slug));

// "reload" goes past sw.js: a save must never read the old copy as if it were new.
async function askServer(path, body = {}) {
  const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug, pin, ...body }), cache: "reload" });
  if (!r.ok) throw Object.assign(new Error(`HTTP ${r.status}`), { status: r.status });
  return r.json();
}

// ---- What there is to save ----

async function readPages(folder, token) {
  if (!folder.nextPageToken) return folder;
  const page = await askServer("/api/share/list", { pageToken: folder.nextPageToken, ...(token ? { folderToken: token } : { folderIndex: folder.index }) });
  const [more] = page.folders;
  folder.files.push(...more.files);
  folder.nextPageToken = more.nextPageToken || "";
  return readPages(folder, token);
}

// Every folder of the album, one after the other: Drive lists each of them.
async function readFolders(queue, out = new Map()) {
  if (!queue.length) return out;
  const token = queue.shift();
  const key = K.postKey("/api/share/list", { folderToken: token });
  if (!out.has(key)) {
    const listing = await askServer("/api/share/list", token ? { folderToken: token } : {});
    await Promise.all(listing.folders.map((folder) => readPages(folder, token)));
    out.set(key, listing);
    queue.push(...listing.folders.flatMap((folder) => folder.subfolders || []).map((sub) => sub.ls));
  }
  return readFolders(queue, out);
}

const lasting = (file) => ({ ...file, dlExpiresAt: NEVER, thumbsExpireAt: NEVER, ...(file.preview && { previewExpiresAt: NEVER }) });

export async function planSave() {
  const listings = await readFolders([""]);
  const files = new Map();
  for (const listing of listings.values()) {
    for (const folder of listing.folders) {
      folder.files = folder.files.map(lasting);
      for (const file of folder.files) if (file.thumb && !file.downloadBlocked && /^(image|video)\//.test(file.mime)) files.set(file.id, file);
    }
  }
  const all = [...files.values()];
  const videos = all.filter((file) => /^video\//.test(file.mime) && file.preview);
  return {
    listings,
    videos,
    photos: all.filter((file) => /^image\//.test(file.mime)).length,
    pictures: all, // a video has a still too
    photoBytes: all.length * PHOTO_BYTES,
    videoBytes: videos.reduce((n, file) => n + ((file.dur || 0) / 1000) * VIDEO_BYTES_PER_S, 0),
  };
}

// ---- Saving ----

// The size stands in a header, so the total needs no file to be read again.
function sized(blob, from = { "content-type": blob.type }) {
  const headers = new Headers(from);
  for (const gone of ["content-encoding", "content-length"]) headers.delete(gone);
  headers.set("x-saved-bytes", String(blob.size));
  return new Response(blob, { headers });
}

async function savePage(cache) {
  await Promise.all([loadPswp(), import("./share-viewer-v3.js")]); // the viewer loads late
  const own = performance.getEntriesByType("resource").map((entry) => new URL(entry.name)).filter((url) => url.origin === location.origin && !url.pathname.startsWith("/api/"));
  const paths = new Set([...own.map((url) => url.pathname), "/icons-v3.svg", "/icons.svg"]);
  const got = await Promise.all([[location.pathname + location.search, K.PAGE], ...[...paths].map((path) => [path, K.urlKey(path)])].map(async ([url, key]) => {
    const r = await fetch(url, { cache: "reload" });
    if (!r.ok) throw new Error(`HTTP ${r.status}`); // all files or none: old and new scripts do not mix
    return [key, r.headers, await r.blob()];
  }));
  await Promise.all(got.map(([key, headers, blob]) => cache.put(key, sized(blob, headers))));
}

async function saveListings(cache, { listings }) {
  const [about, summary, stats] = await Promise.all([
    fetch(`/api/share/meta/${encodeURIComponent(slug)}`, { cache: "reload" }).then((r) => r.json()),
    askServer("/api/share/summary"),
    askServer("/api/share/stats").catch(() => ({})), // a small album has none
  ]);
  await Promise.all([
    store(cache, K.urlKey(`/api/share/meta/${encodeURIComponent(slug)}`), about),
    store(cache, K.postKey("/api/share/summary"), summary),
    store(cache, K.postKey("/api/share/stats"), stats),
    ...[...listings].map(([key, listing]) => store(cache, key, listing)),
  ]);
  return summary;
}

// One address. False when the server refuses it: one bad file does not stop the rest.
async function saveOne(cache, url, job) {
  const key = K.urlKey(url);
  if (await cache.match(key)) return true;
  const r = await fetch(url, { signal: job.signal });
  if (!r.ok) return false;
  const blob = await r.blob();
  await cache.put(key, sized(blob));
  job.bytes += blob.size;
  return true;
}

async function worker(cache, queue, job) {
  const item = queue.shift();
  if (!item) return;
  const kept = await Promise.all([...new Set(item.urls)].map((url) => saveOne(cache, url, job)));
  if (kept.includes(false)) job.missed += 1;
  job.done += 1;
  if (item.video) job.videos += 1;
  job.onStep(job);
  await worker(cache, queue, job);
}

const videoUrl = (file) => `${file.preview}?inline=1`;
const dropVideos = (cache, videos) => Promise.all(videos.map((file) => cache.delete(K.urlKey(videoUrl(file)))));

// Files of an older copy that the album no longer has.
async function tidy(cache, planned) {
  const wanted = new Set([...planned.pictures, ...planned.videos].flatMap(addresses).map(K.urlKey));
  const folders = new Set(planned.listings.keys());
  const list = K.postKey("/api/share/list");
  const old = (await cache.keys()).map((request) => request.url).filter((url) => (url.includes("/media/") && !wanted.has(url)) || (url.startsWith(list) && !folders.has(url)));
  await Promise.all(old.map((url) => cache.delete(url)));
}
const addresses = (file) => [file.thumbs?.mid || file.thumb, file.thumbs?.max || file.thumb, ...(file.preview ? [videoUrl(file)] : [])];

// `job` is { signal, onStep }. Rejects with AbortError, a network error, or QuotaExceededError.
export async function save(planned, withVideos, job) {
  await navigator.serviceWorker.register("/sw.js", { scope: "/s/" }).catch(() => { throw Object.assign(new Error("no service worker"), { name: "NoWorker" }); });
  navigator.storage?.persist?.().catch(() => {});
  const cache = await open();
  const videos = withVideos ? planned.videos : [];
  if (!withVideos) await dropVideos(cache, planned.videos); // first, so that a full device has space
  const status = {
    at: Date.now(), complete: false, withVideos, photos: planned.photos, videos: 0, left: planned.videos.length, items: planned.pictures.length + videos.length, bytes: 0, missed: 0,
    expiresAt: meta.expiresAt ? new Date(meta.expiresAt).getTime() : 0, viewer: meta.viewer?.email || "", lock: meta.requiresPin ? await K.digest(slug, pin) : "",
  };
  await store(cache, K.STATUS, status);
  const [summary] = await Promise.all([saveListings(cache, planned), savePage(cache)]);
  Object.assign(job, { done: 0, bytes: 0, missed: 0, videos: 0, total: status.items });
  const queue = [...planned.pictures.map((file) => ({ urls: addresses(file).slice(0, 2) })), ...videos.map((file) => ({ urls: addresses(file).slice(2), video: true }))];
  await Promise.all(Array.from({ length: AT_ONCE }, () => worker(cache, queue, job)));
  await tidy(cache, planned);
  Object.assign(status, { complete: true, videos: videos.length, left: planned.videos.length - videos.length, bytes: await used(cache), missed: job.missed, files: summary.files, total: summary.bytes });
  await store(cache, K.STATUS, status);
  return status;
}

async function used(cache) {
  const sizes = await Promise.all((await cache.keys()).map(async (key) => Number((await cache.match(key)).headers.get("x-saved-bytes"))));
  return sizes.reduce((n, size) => n + size, 0);
}

// After a deploy the saved page gets the new scripts.
export const refreshPage = async () => savePage(await open());
export async function savedVideos() {
  const keys = (await (await open()).keys()).map((request) => request.url);
  return (file) => !!file.preview && keys.includes(K.urlKey(videoUrl(file)));
}
