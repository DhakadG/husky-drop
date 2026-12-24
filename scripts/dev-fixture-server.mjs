#!/usr/bin/env node
import fs from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { serveAdminFixture } from "../test/dev-fixtures/admin-fixture.mjs";
import { libraryFixture } from "../test/dev-fixtures/library-fixture.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEFAULT_PUBLIC_ROOT = path.join(ROOT, "public");
const DEFAULT_MEDIA_ROOT = path.join(ROOT, "test", "dev-fixtures", "media");
const V3_ROOT = path.join(ROOT, "test", "dev-fixtures", "v3");
const V3_PREFIX = "/__v3/";
const HOST = "127.0.0.1";
const SHARE_PATH = "/s/local-media";
const SHARE_API_PREFIX = "/api/share/";
const MEDIA_PATH_PREFIX = "/api/fixtures/media/";
const FIXTURE_AT = "2026-07-14T00:00:00.000Z";
const FAR_FUTURE = 4102444800000;
const MAX_JSON_BODY_BYTES = 64 * 1024;
const FIXTURE_CSP = "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self'; worker-src 'self' blob:";

const MEDIA_DEFINITIONS = [
  {
    id: "landscape-image",
    file: "landscape.png",
    name: "Landscape fixture.png",
    type: "image/png",
    width: 480,
    height: 270,
    durationMs: 0,
    thumbnailId: "landscape-image",
  },
  {
    id: "portrait-image",
    file: "portrait.jpg",
    name: "Portrait fixture.jpg",
    type: "image/jpeg",
    width: 270,
    height: 480,
    durationMs: 0,
    thumbnailId: "portrait-image",
  },
  {
    id: "h264-video",
    file: "compatible-h264.mp4",
    name: "Compatible H264.mp4",
    type: "video/mp4",
    width: 320,
    height: 180,
    durationMs: 2000,
    thumbnailId: "landscape-image",
  },
  {
    id: "webm-video",
    file: "compatible-vp9.webm",
    name: "Compatible VP9.webm",
    type: "video/webm",
    width: 320,
    height: 180,
    durationMs: 2000,
    thumbnailId: "landscape-image",
  },
  {
    id: "unsupported-mov",
    file: "unsupported.mov",
    name: "Unsupported QuickTime.mov",
    type: "video/quicktime",
    width: 640,
    height: 360,
    durationMs: 1000,
    infoWidth: 0,
    infoHeight: 0,
    infoDurationMs: 0,
    thumbnailId: "landscape-image",
  },
];

const MEDIA = new Map(MEDIA_DEFINITIONS.map((media) => [media.id, media]));

const SHARE_META = {
  slug: "local-media",
  label: "Local media fixtures",
  mode: "gallery",
  requiresPin: false,
  requiresAuth: false,
  viewer: null,
  allowZip: false,
  state: "active",
  expiresAt: null,
  theme: { accentColor: "#2f6bff" },
  appName: "LostHusky's DropBox",
};

const LANDSCAPE_EXIF = {
  source: "fixture",
  time: FIXTURE_AT,
  cameraMake: "Husky Labs",
  cameraModel: "Fixture Camera",
  lens: "Synthetic 24mm",
  exposureTime: 0.008,
  aperture: 5.6,
  isoSpeed: 100,
  focalLength: 24,
  focalLength35mm: 24,
  exposureBias: 0,
  exposureMode: "Manual",
  exposureProgram: "Manual",
  meteringMode: "Pattern",
  whiteBalance: "Auto",
  flashUsed: false,
  colorSpace: "sRGB",
  rotation: 0,
  location: null,
};

// Gallery fixtures for the v3 share page: /s/<slug> serves share-v3.html, or
// share.html with ?ui=2. fx-pin takes 1234; other fx- slugs are missing
// shares. /s/fx-banned serves the v3 state page.
const GALLERY_META = {
  label: "Himachal trip 2026",
  ownerName: "Lena",
  mode: "gallery",
  requiresPin: false,
  pinDigits: true,
  requiresAuth: false,
  viewer: null,
  allowZip: true,
  state: "active",
  expiresAt: Date.UTC(2027, 0, 3, 12),
  theme: {},
  appName: "LostHusky's DropBox",
};
const ASHA = { name: "Asha Rao", email: "asha@example.com", picture: "" };
const OWNER_LOOK = { accentColor: "#ffb000", backgroundColor: "#10243a" };
const GALLERY_STATES = {
  "fx-album": {},
  "fx-favs": {}, // starts with 3 favourites, one of them inside a folder
  "fx-talk": { comments: true }, // 4 comments on the first photo
  "fx-me": { comments: true, viewer: { ...ASHA } }, // the same, signed in with Google
  "fx-talkoff": { comments: false }, // the owner turned them off
  "fx-talkfail": { comments: true }, // comments load but cannot be sent
  "fx-favsfail": {}, // hearts cannot be saved
  "fx-order": { sort: "custom" }, // the last folder comes first
  "fx-live": {}, // Live Photos
  "fx-new": {}, // every fourth photo came an hour ago; the last visit is what the browser keeps
  "fx-paged": { sort: "taken-old" }, // three files a page, taken in another order than they were changed
  "fx-pin": { requiresPin: true },
  "fx-locked": { requiresPin: true },
  "fx-signin": { requiresAuth: true },
  "fx-signin-pin": { requiresAuth: true, requiresPin: true, viewer: { name: "Asha Rao", email: "asha@example.com", picture: "" } },
  "fx-empty": {},
  "fx-loaderr": {},
  "fx-loadonce": {}, // the root listing fails every other time, so Retry works
  "fx-deeperr": {}, // the root loads; each folder listing fails every other time
  "fx-listslow": {},
  "fx-slow": {},
  "fx-offline": {},
  "fx-error": {},
  "fx-missing": {},
  "fx-expired": { state: "expired", expiresAt: Date.UTC(2026, 0, 3, 12), ownerContact: "https://example.com/lena" },
  "fx-theme": { theme: OWNER_LOOK, get expiresAt() { return Date.now() + 40 * 3600e3; } }, // the owner's colours, one day and a bit left
  "fx-paused": { state: "paused" },
  "fx-archived": { state: "archived" },
  "fx-redirect": { mode: "redirect" },
  "fx-zipslow": {}, "fx-zipshort": {}, "fx-zipfail": {}, "fx-zipdrop": {}, "fx-ziplost": {}, // how a ZIP ends: ZIP_ENDS
  "fx-zipbig": {}, // too many files; so has Day 1
  "fx-noindex": {}, // search answers indexed:false, so the page filters the open folder
};
const THUMB_PREFIX = "/api/fixtures/thumb/";
const ASPECTS = [1.67, 1.5, 1.33, 1, 0.75, 2];

const SHARE_POST_PATHS = new Set([
  "/api/share/stats",
  "/api/share/warm",
  "/api/share/verify",
  "/api/share/redirect",
  "/api/share/list",
  "/api/share/search",
  "/api/share/favs",
  "/api/share/comments",
  "/api/share/summary",
  "/api/share/refresh-dl",
  "/api/share/file-info",
  "/api/share/zip-ticket",
  "/api/share/opened",
  "/api/share/track",
]);

const CONTENT_TYPES = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".mjs", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".webp", "image/webp"],
  [".avif", "image/avif"],
  [".gif", "image/gif"],
  [".woff", "font/woff"],
  [".woff2", "font/woff2"],
  [".ico", "image/x-icon"],
]);

function decodeRequestPath(rawUrl) {
  const rawPath = String(rawUrl || "/").split("?", 1)[0];
  if (/%(?:00|2f|5c)/i.test(rawPath)) return null;
  let decoded;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  if (decoded.includes("\0") || decoded.split(/[\\/]+/).includes("..")) return null;
  return decoded.replaceAll("\\", "/");
}

function resolveInside(root, requestPath) {
  const absoluteRoot = path.resolve(root);
  const candidate = path.resolve(absoluteRoot, requestPath.replace(/^\/+/, ""));
  return candidate === absoluteRoot || candidate.startsWith(`${absoluteRoot}${path.sep}`)
    ? candidate
    : null;
}

function realPathIsInside(root, candidate) {
  const realRoot = fs.realpathSync.native(root);
  const realCandidate = fs.realpathSync.native(candidate);
  const relative = path.relative(realRoot, realCandidate);
  return relative === "" || (
    !path.isAbsolute(relative) &&
    relative !== ".." &&
    !relative.startsWith(`..${path.sep}`)
  );
}

function parseSingleRange(value, size) {
  if (!value) return null;
  if (typeof value !== "string" || value.includes(",")) return false;
  const match = /^bytes=(\d*)-(\d*)$/.exec(value.trim());
  if (!match || (!match[1] && !match[2])) return false;

  if (!match[1]) {
    const suffix = Number(match[2]);
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return false;
    return { start: Math.max(0, size - suffix), end: size - 1 };
  }

  const start = Number(match[1]);
  const requestedEnd = match[2] ? Number(match[2]) : size - 1;
  if (!Number.isSafeInteger(start) || !Number.isSafeInteger(requestedEnd)) return false;
  if (start < 0 || start >= size || requestedEnd < start) return false;
  return { start, end: Math.min(requestedEnd, size - 1) };
}

function sendStatus(response, statusCode, body) {
  response.writeHead(statusCode, {
    "Content-Type": "text/plain; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  response.end(body);
}

function sendJson(response, statusCode, value) {
  const body = JSON.stringify(value);
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
  });
  response.end(body);
}

function sendNoContent(response) {
  response.writeHead(204, { "Content-Length": 0 });
  response.end();
}

function streamResponse(source, response, logger) {
  let loggedUnexpected = false;
  const logUnexpected = (error) => {
    if (
      !loggedUnexpected &&
      !["ECONNRESET", "ERR_STREAM_PREMATURE_CLOSE"].includes(error.code)
    ) {
      loggedUnexpected = true;
      logger.error?.(error);
    }
  };
  const cleanupSource = () => {
    source.off("error", onSourceError);
  };
  const cleanupResponse = () => {
    response.off("error", onResponseError);
    response.off("close", onResponseClose);
    response.off("finish", cleanupResponse);
  };
  const onSourceError = (error) => {
    logUnexpected(error);
    response.destroy();
  };
  const onResponseError = (error) => {
    logUnexpected(error);
    source.destroy();
    response.destroy();
  };
  const onResponseClose = () => {
    if (!response.writableFinished) source.destroy();
    cleanupResponse();
  };

  source.on("error", onSourceError);
  source.once("close", cleanupSource);
  response.on("error", onResponseError);
  response.once("close", onResponseClose);
  response.once("finish", cleanupResponse);
  if (response.destroyed) {
    cleanupResponse();
    source.destroy();
    return;
  }
  source.pipe(response);
}

function fixtureMediaPath(id) {
  return `${MEDIA_PATH_PREFIX}${id}`;
}

function listingRecord(definition, size, dl, thumbs) {
  return {
    id: definition.id,
    name: definition.name,
    size,
    mime: definition.type,
    at: Date.parse(FIXTURE_AT),
    thumb: thumbs.base,
    thumbs,
    thumbsExpireAt: FAR_FUTURE,
    w: definition.width,
    h: definition.height,
    aspect: definition.width / definition.height,
    dur: definition.durationMs,
    dl,
    dlExpiresAt: FAR_FUTURE,
    downloadBlocked: false,
    downloadBlockReason: "",
  };
}

// Photos are generated SVG (their listed size is nominal); videos reuse the
// h264 fixture under a per-file query so refresh-dl/file-info stay distinct.
// `odd` overrides a photo: a name, or a file with no thumbnail or a broken one.
function galleryRecord(n, videoSize, odd = {}) {
  const video = videoSize !== undefined;
  const id = `fx-${n}`;
  const thumb = `${THUMB_PREFIX}${n}.svg`;
  const shown = odd.thumb === undefined ? thumb : odd.thumb;
  const thumbs = { base: shown, mid: shown, max: shown };
  const definition = {
    id,
    name: video ? `VID_${2000 + n}.mp4` : `IMG_${2000 + n}.JPG`,
    type: video ? "video/mp4" : "image/jpeg",
    width: video ? 1920 : Math.round(1200 * ASPECTS[n % ASPECTS.length]),
    height: video ? 1080 : 1200,
    durationMs: video ? 2000 : 0,
    ...(odd.name && { name: odd.name }),
    ...(odd.type && { type: odd.type, width: 0, height: 0 }),
  };
  const size = video ? videoSize : (2 + (n % 5)) * 1024 * 1024;
  const dl = odd.dl || (video ? `${fixtureMediaPath("h264-video")}?v=${id}` : thumb);
  return {
    ...definition,
    infoWidth: definition.width,
    infoHeight: definition.height,
    infoDurationMs: definition.durationMs,
    size,
    dl,
    thumbs,
    listing: listingRecord(definition, size, dl, thumbs),
  };
}

// The clip of photo `n`, as an iPhone names it.
const pairOf = (n, videoSize, dl) => {
  const clip = galleryRecord(n + 500, videoSize, { name: `IMG_${2000 + n}.MOV`, ...(dl && { dl }) });
  clip.type = clip.listing.mime = "video/quicktime";
  return clip;
};

const ready = (record) => {
  Object.assign(record.listing, { preview: fixtureMediaPath("h264-video"), previewExpiresAt: FAR_FUTURE, previewState: "ready" });
  return record;
};
const waiting = (record) => {
  record.listing.previewState = "queued";
  return record;
};

// folderToken -> contents; "" is the root.
function buildGallery(videoSize) {
  const photos = (from, count) => Array.from({ length: count }, (_, i) => galleryRecord(from + i));
  // Seven names with "tent" in them: four at the root, three in Day 1.
  const TENTS = { 1: "tent.jpg", 4: "tent 2.jpg", 9: "tent 3.jpg", 16: "tent 4.jpg", 101: "tent 5.jpg", 104: "tent 6.jpg", 106: "tent 7.jpg" };
  const named = (files) => files.map((file) => {
    const n = Number(file.id.slice(3));
    return TENTS[n] ? galleryRecord(n, undefined, { name: TENTS[n] }) : file;
  });
  const odd = [
    galleryRecord(206, undefined, { name: "Trek permit.pdf", type: "application/pdf", thumb: "" }),
    galleryRecord(207, undefined, { name: "DSC_0207.DNG", type: "image/x-adobe-dng", thumb: "" }),
    galleryRecord(208, undefined, { name: "IMG_2208.JPG", thumb: `${THUMB_PREFIX}gone.svg` }),
  ];
  const videos = (from) => [galleryRecord(from, videoSize), galleryRecord(from + 1, videoSize)]; // ids >= 300: 16:9 thumbs
  return new Map([
    ["", { fid: "", name: "Himachal trip 2026", files: [...named(photos(0, 24)), ...videos(302).map(ready)], subfolders: ["day1", "day2", "day3", "videos"] }],
    ["fx:day1", { fid: "fx-day1", name: "Day 1 · Manali", files: named(photos(100, 8)), subfolders: ["oldtown"] }],
    ["fx:oldtown", { fid: "fx-oldtown", name: "Old town", files: photos(150, 4), subfolders: [] }],
    ["fx:day2", { fid: "fx-day2", name: "Day 2 · Solang", files: [...photos(200, 6), ...odd], subfolders: [] }],
    ["fx:day3", { fid: "fx-day3", name: "Day 3 · Kasol", files: [], subfolders: [] }],
    ["fx:live", { fid: "", name: "Himachal trip 2026", files: [ // Live Photos: a still and its clip
      ...photos(180, 7), pairOf(181, videoSize), pairOf(184, videoSize), pairOf(185, videoSize, `${THUMB_PREFIX}gone.svg`), // the last clip fails
    ], subfolders: [] }],
    ["fx:videos", { fid: "fx-videos", name: "Videos", files: [
      ...videos(300),
      galleryRecord(304, videoSize, { name: "VID_0400.MKV", dl: `${THUMB_PREFIX}304.svg` }), // served, but not a video
      waiting(galleryRecord(306, videoSize, { name: "VID_0322.MOV", dl: `${THUMB_PREFIX}306.svg` })), // its preview is still being made
      galleryRecord(305, videoSize, { name: "VID_0401.mp4", dl: `${THUMB_PREFIX}gone.svg` }), // the download fails
    ], subfolders: [] }],
  ]);
}

function gallerySummary(gallery, token) {
  if (!token) return { files: 232, folders: 4, bytes: 6549825126, images: 214, videos: 18, allowZip: true };
  const total = { files: 0, folders: 0, bytes: 0, images: 0, videos: 0, allowZip: true };
  const add = (folder) => {
    for (const file of folder.files) {
      total.files += 1;
      total.bytes += file.size;
      if (file.type.startsWith("video/")) total.videos += 1;
      else if (file.type.startsWith("image/")) total.images += 1;
    }
    for (const key of folder.subfolders) {
      total.folders += 1;
      add(gallery.get(`fx:${key}`));
    }
  };
  add(gallery.get(token));
  return total;
}

function galleryStats() {
  const day = 24 * 3600 * 1000;
  const folder = (photos, videos, gb, cover, age, folders = 0) => ({
    files: photos + videos, photos, videos, folders,
    bytes: Math.round(gb * 1024 ** 3),
    // From now, so the gallery's "updated 2 days ago" stays true.
    newest: Date.now() - age * day,
    oldest: Date.now() - (age + 1) * day,
    cover: `${THUMB_PREFIX}${cover}.svg`,
  });
  return {
    indexed: true,
    generatedAt: Date.parse(FIXTURE_AT),
    complete: true,
    folders: {
      "fx-day1": folder(86, 0, 1.4, 100, 3, 1), // the newest top folder is Day 2
      "fx-oldtown": folder(4, 0, 0.1, 150, 4),
      "fx-day2": folder(64, 0, 1.1, 200, 2),
      "fx-day3": folder(46, 0, 0.8, 7, 8),
      "fx-videos": folder(0, 18, 2.8, 300, 5),
    },
  };
}

function thumbSvg(n, scale = 1) {
  const height = 600;
  const width = Math.round(height * (n >= 300 ? 16 / 9 : ASPECTS[n % ASPECTS.length]));
  if (n >= 990) return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect width="100%" height="100%" fill="#fdfdfb"/></svg>`; // snow: white marks must stay readable
  const hue = (n * 47) % 360;
  const at = (x, y) => `${Math.round(x * width)},${Math.round(y * height)}`;
  const peak = 0.2 + (n % 5) * 0.08;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width * scale}" height="${height * scale}" viewBox="0 0 ${width} ${height}">
<defs><linearGradient id="s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${hue},55%,55%)"/><stop offset="1" stop-color="hsl(${(hue + 40) % 360},70%,85%)"/></linearGradient></defs>
<rect width="100%" height="100%" fill="url(#s)"/>
<polygon points="${at(0, 0.75)} ${at(peak + 0.1, peak)} ${at(0.75, 0.8)} ${at(0.75, 1)} ${at(0, 1)}" fill="hsl(${(hue + 180) % 360},25%,40%)"/>
<polygon points="${at(0.2, 1)} ${at(0.8 - peak / 3, peak + 0.2)} ${at(1, 0.65)} ${at(1, 1)}" fill="hsl(${(hue + 150) % 360},30%,25%)"/>
</svg>`;
}

function buildFixtureData(mediaRoot) {
  const records = MEDIA_DEFINITIONS.map((definition) => {
    const stats = fs.statSync(path.join(mediaRoot, definition.file));
    if (!stats.isFile()) {
      throw new Error(`fixture media must be a file: ${definition.file}`);
    }
    const dl = fixtureMediaPath(definition.id);
    const thumbnail = fixtureMediaPath(definition.thumbnailId);
    const thumbs = { base: thumbnail, mid: thumbnail, max: thumbnail };
    return {
      ...definition,
      infoWidth: definition.infoWidth ?? definition.width,
      infoHeight: definition.infoHeight ?? definition.height,
      infoDurationMs: definition.infoDurationMs ?? definition.durationMs,
      size: stats.size,
      dl,
      thumbs,
      listing: listingRecord(definition, stats.size, dl, thumbs),
    };
  });
  const gallery = buildGallery(records.find((record) => record.id === "h264-video").size);
  const all = [...records, ...[...gallery.values()].flatMap((folder) => folder.files)];
  return {
    records,
    gallery,
    byDownload: new Map(all.map((record) => [record.dl, record])),
    totalBytes: records.reduce((total, record) => total + record.size, 0),
  };
}

function readJsonBody(request) {
  const declaredLength = Number(request.headers["content-length"]);
  if (Number.isFinite(declaredLength) && declaredLength > MAX_JSON_BODY_BYTES) {
    request.resume();
    return Promise.resolve({ ok: false, status: 413, error: "request body too large" });
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    let size = 0;
    let chunks = [];

    request.on("data", (chunk) => {
      if (settled) return;
      size += chunk.length;
      if (size > MAX_JSON_BODY_BYTES) {
        settled = true;
        chunks = [];
        request.resume();
        resolve({ ok: false, status: 413, error: "request body too large" });
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => {
      if (settled) return;
      settled = true;
      try {
        const value = JSON.parse(Buffer.concat(chunks).toString("utf8"));
        resolve({ ok: true, value });
      } catch {
        resolve({ ok: false, status: 400, error: "invalid JSON body" });
      }
    });
    request.on("error", (error) => {
      if (!settled) reject(error);
    });
  });
}

function sendShareNotFound(response) {
  sendJson(response, 404, { error: "fixture share not found" });
}

function hasFixtureSlug(body) {
  return body != null && typeof body === "object" && (body.slug === SHARE_META.slug || Object.hasOwn(GALLERY_STATES, body.slug));
}

// Fails the 1st, 3rd, 5th... call for a key, so every Retry has something to recover to.
const flaky = new Map();
function failsThisTime(key) {
  const n = (flaky.get(key) || 0) + 1;
  flaky.set(key, n);
  return n % 2 === 1;
}

// Like src/share-search.js: every name below the root, no dimensions, and each
// folder hit carries the path to it.
function searchGallery(gallery, q) {
  const words = String(q || "").toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (name) => words.every((w) => name.toLowerCase().includes(w));
  const files = [];
  const folders = [];
  const visit = (key, path) => {
    const folder = gallery.get(key);
    const here = key ? [...path, { fid: folder.fid, name: folder.name, ls: key }] : path;
    if (key && matches(folder.name)) folders.push({ ...here.at(-1), path: here });
    for (const file of folder.files) {
      if (matches(file.name)) files.push({ ...file.listing, w: 0, h: 0, aspect: 0, in: key ? folder.name : "", path: here.map((c) => c.fid) });
    }
    for (const sub of folder.subfolders) visit(`fx:${sub}`, here);
  };
  visit("", []);
  return { indexed: true, complete: true, total: files.length, files, folders };
}

function galleryList(gallery, slug, folderToken) {
  if (slug === "fx-listslow") return null; // never answered
  const flaky = slug === (folderToken ? "fx-deeperr" : "fx-loadonce");
  if (slug === "fx-loaderr" || (flaky && failsThisTime(`${slug} ${folderToken}`))) return [500, { error: "internal error" }];
  const folder = gallery.get(slug === "fx-live" ? "fx:live" : folderToken);
  if (!folder) return NO_FOLDER;
  const { files, subfolders } = slug === "fx-empty" ? { files: [], subfolders: [] } : folder;
  return [200, {
    folders: [{
      index: 0, fid: folder.fid, name: folder.name, nextPageToken: "", loadedCount: files.length, hasMore: false,
      files: files.map((file) => file.listing),
      subfolders: subfolders.map((key) => ({ fid: `fx-${key}`, name: gallery.get(`fx:${key}`).name, ls: `fx:${key}`, ...(slug === "fx-order" && { pos: subfolders.length - subfolders.indexOf(key) }) })),
    }],
    allowZip: true,
    now: Date.now(),
  }];
}

const HOUR = 3_600_000;
const isLate = (file) => Number(file.id.split("-")[1]) % 4 === 0;
const withAdded = (file) => ({ ...file, added: Date.now() - (isLate(file) ? 1 : 24 * 30) * HOUR });
function newList(gallery, token) {
  const [, answer] = galleryList(gallery, "fx-new", token);
  answer.folders[0].files = answer.folders[0].files.map(withAdded);
  return [200, answer];
}
function newFiles(gallery, since, from = 0) {
  const files = searchGallery(gallery, "").files.map(withAdded).filter((file) => file.added > since);
  return [200, { indexed: true, total: files.length, files: files.slice(from, from + 200) }];
}

const PAGE = 3;
function pagedList(gallery, from, token) {
  const [, { folders: [folder], allowZip }] = galleryList(gallery, "fx-paged", token);
  const files = folder.files.map((f, i) => ({ ...f, taken: Date.UTC(2026, 11, 1 + ((i * 5) % 11)) }));
  const next = from + PAGE < files.length ? String(from + PAGE) : "";
  return [200, { folders: [{ ...folder, files: files.slice(from, from + PAGE), subfolders: from ? [] : folder.subfolders, nextPageToken: next, hasMore: !!next }], allowZip }];
}

// Each handler returns [status, body], or null to leave the request open.
// One list per gallery state, kept until the server stops. Every guest shares it.
const favLists = new Map();
function favsAnswer(gallery, { slug, on = [], off = [], from }) {
  const all = searchGallery(gallery, "").files;
  if (!favLists.has(slug)) favLists.set(slug, new Set(slug === "fx-album" ? [] : [all[0], all[2], all.at(-1)].map((f) => f.id)));
  const ids = favLists.get(slug);
  if (on.length || off.length) {
    if (slug === "fx-favsfail") return [503, { error: "The favourites were not saved. Tap the heart again." }];
    for (const id of on) ids.add(id);
    for (const id of off) ids.delete(id);
    return [200, { on: true }];
  }
  return [200, { on: true, indexed: true, ids: [...ids], ...(Number.isInteger(from) && { files: all.filter((f) => ids.has(f.id)).slice(from, from + 200) }) }];
}

const STILL = "/api/fixtures/media/portrait-image";
const LAND = "/api/fixtures/media/landscape-image";
let profile = { email: ASHA.email, name: ASHA.name, photo: STILL, google: true };
const talks = new Map();
function commentsAnswer(gallery, { slug, file, add }) {
  const first = searchGallery(gallery, "").files[0].id;
  const now = Date.now();
  if (!talks.has(slug)) talks.set(slug, [["Priya Sharma", "The light on this one!", 120], ["Rahul Mehta", "Can I get the original?", 60], ["Lena", "Sent you the folder link", 40], ["Ananya N", "Best day of the trip <b>ever</b>", 5]].map(([name, text, ago], i) => ({ id: `seed-${i}`, file: first, name, text, at: now - ago * 60_000, mine: false, photo: [LAND, "", STILL, ""][i] })));
  if (add && slug === "fx-talkfail") return [503, { error: "The comment was not saved." }];
  if (add) talks.get(slug).push({ ...add, file, at: now, mine: true, photo: slug === "fx-me" ? profile.photo : "" });
  const on = slug !== "fx-talkoff";
  return [200, { on, likes: 12, me: slug === "fx-me" ? { name: profile.name, photo: profile.photo } : null, faces: on ? [{ name: "Priya Sharma", photo: LAND }, { name: "Rahul Mehta", photo: "" }, { name: "Lena", photo: STILL }] : [], comments: on ? talks.get(slug).filter((c) => c.file === file) : [] }];
}

const NO_FOLDER = [404, { error: "fixture folder not found" }];
const GALLERY_POSTS = {
  verify(gallery, { slug, pin }) {
    if (slug === "fx-locked") return [429, { error: "too many wrong attempts", retryAfter: 58 }];
    return GALLERY_STATES[slug].requiresPin && pin !== "1234" ? [403, { error: "wrong PIN" }] : [200, { ok: true }];
  },
  redirect: () => [200, { urls: ["a", "b"].map((id) => `https://drive.google.com/drive/folders/${id}`) }],
  list: (gallery, { slug, folderToken = "", pageToken = "" }) => (slug === "fx-new" ? newList(gallery, folderToken) : slug === "fx-paged" ? pagedList(gallery, Number(pageToken), folderToken) : galleryList(gallery, slug, folderToken)),
  search: (gallery, { slug, q, since, from }) => since !== undefined ? newFiles(gallery, since, from) : [200, slug === "fx-noindex" ? { indexed: false } : searchGallery(gallery, q)],
  favs: (gallery, body) => favsAnswer(gallery, body),
  comments: (gallery, body) => commentsAnswer(gallery, body),
  summary(gallery, { slug, folderToken = "" }) {
    if (slug === "fx-empty") return [200, { files: 0, folders: 0, bytes: 0, images: 0, videos: 0, allowZip: true }];
    return gallery.has(folderToken) ? [200, gallerySummary(gallery, folderToken)] : NO_FOLDER;
  },
  stats: (gallery, { slug }) => [200, slug === "fx-empty" ? { indexed: false, folders: {} } : galleryStats()],
};

// Returns true when a gallery slug answered; false falls through to the
// handlers shared with local-media (refresh-dl, file-info, opened, track...).
function serveGalleryPost(response, requestPath, body, gallery) {
  const action = requestPath.replace("/api/share/", "");
  if (action === "zip-ticket") sendZipTicket(response, gallery, body);
  else if (action === "warm") sendNoContent(response);
  else {
    if (!Object.hasOwn(GALLERY_POSTS, action) || (action === "redirect" && body.slug !== "fx-redirect")) return false;
    const answer = GALLERY_POSTS[action](gallery, body);
    if (answer) sendJson(response, ...answer);
  }
  return true;
}

// ZIP fixtures. The slug picks how the download ends; a retry always works.
const zipTickets = new Map();
const ZIP_ENDS = {
  "fx-zipslow": { state: "running" }, // stays at 64%
  "fx-zipshort": { state: "short", missingCount: 14 },
  "fx-zipfail": { state: "failed", missingCount: 14 },
  "fx-zipdrop": { state: "cancelled", missingCount: 14 }, // a lost connection, not Cancel
  "fx-ziplost": { state: "waiting" }, // the status was evicted
};

function sendZipTicket(response, gallery, { slug, all, folderToken = "", files = [], except = [], retry, direct }) {
  if (retry && !zipTickets.has(retry)) return sendJson(response, 404, { error: "zip ticket not found or expired" });
  if (all && slug === "fx-noindex") return sendJson(response, 409, { error: "not indexed", indexed: false });
  const sum = all ? gallerySummary(gallery, folderToken) : { files: files.length, bytes: files.reduce((n, f) => n + f.size, 0) };
  if (slug === "fx-zipbig" && all && !direct && (!folderToken || folderToken === "fx:day1")) return sendJson(response, 413, { error: "too many files for one zip (limit 1000)", count: folderToken ? 1100 : 1240, limit: 1000 });
  const ticket = `zip${zipTickets.size + 1}`;
  const job = { slug: retry ? "fx-album" : slug, count: retry ? 14 : sum.files - except.length, bytes: retry ? 2e8 : sum.bytes, at: 0 };
  zipTickets.set(ticket, job);
  return sendJson(response, 200, { ticket, url: `/api/share/zip/${ticket}`, expiresAt: Date.now() + 7200000, count: job.count, bytes: job.bytes, blocked: [], ...(all ? { complete: true } : {}) });
}

function zipStatus(job) {
  const base = { sent: 0, total: job.bytes, files: job.count, missing: [], missingCount: 0 };
  if (job.cancelled) return { ...base, state: "cancelled", missingCount: job.count };
  if (!job.at) return { state: "waiting" };
  if (Date.now() - job.at <= 3000) return { ...base, state: "running", sent: Math.round(job.bytes * 0.64) };
  const end = ZIP_ENDS[job.slug] || { state: "done" };
  if (end.state === "waiting") return end;
  return { ...base, sent: Math.round(job.bytes * (end.state === "done" ? 1 : 0.64)), ...end };
}

function serveZip(request, response, requestPath) {
  const [, action, ticket] = /^\/api\/share\/(zip|zip-status|zip-cancel)\/(\w+)$/.exec(requestPath) || [];
  if (!action) return false;
  const job = zipTickets.get(ticket);
  if (!job) sendJson(response, 404, { error: "zip ticket not found or expired" });
  else if (action === "zip-status") sendJson(response, 200, zipStatus(job));
  else if (action === "zip") {
    job.at = Date.now();
    response.writeHead(200, { "content-type": "application/zip", "content-disposition": "attachment; filename=album.zip" });
    response.end(Buffer.from([0x50, 0x4b, 5, 6, ...new Array(18).fill(0)])); // an empty archive
  } else {
    job.cancelled = true;
    sendJson(response, 200, { ok: true });
  }
  return true;
}

function sendRootListing(response, fixtureData) {
  sendJson(response, 200, {
    folders: [{
      index: 0,
      fid: "",
      name: "Local fixture media",
      files: fixtureData.records.map((record) => record.listing),
      subfolders: [{
        fid: "fixture-empty-folder",
        name: "Empty fixture folder",
        ls: "fixture-folder:empty",
      }],
      nextPageToken: "",
      loadedCount: fixtureData.records.length,
      hasMore: false,
    }],
    allowZip: false,
  });
}

function sendEmptyListing(response) {
  sendJson(response, 200, {
    folders: [{
      index: 0,
      fid: "fixture-empty-folder",
      name: "Empty fixture folder",
      files: [],
      subfolders: [],
      nextPageToken: "",
      loadedCount: 0,
      hasMore: false,
    }],
    allowZip: false,
  });
}

async function serveShareApiRequest(request, response, requestPath, fixtureData) {
  if (requestPath.startsWith("/api/share/meta/")) {
    if (request.method !== "GET") {
      sendJson(response, 405, { error: "Method Not Allowed" });
      return;
    }
    const slug = requestPath.slice("/api/share/meta/".length);
    if (slug === SHARE_META.slug) sendJson(response, 200, SHARE_META);
    else if (slug === "fx-slow") return; // never answered
    else if (slug === "fx-offline") response.destroy();
    else if (slug === "fx-error") sendJson(response, 500, { error: "internal error" });
    else if (slug === "fx-missing" || (slug.startsWith("fx-") && !Object.hasOwn(GALLERY_STATES, slug))) sendJson(response, 404, { error: "share not found" });
    else if (Object.hasOwn(GALLERY_STATES, slug)) sendJson(response, 200, { slug, ...GALLERY_META, ...GALLERY_STATES[slug] });
    else sendShareNotFound(response);
    return;
  }

  if (serveZip(request, response, requestPath)) return;
  if (!SHARE_POST_PATHS.has(requestPath)) {
    sendJson(response, 404, { error: "fixture API route not found" });
    return;
  }
  if (request.method !== "POST") {
    sendJson(response, 405, { error: "Method Not Allowed" });
    return;
  }

  const parsed = await readJsonBody(request);
  if (!parsed.ok) {
    sendJson(response, parsed.status, { error: parsed.error });
    return;
  }
  const body = parsed.value;
  if (!hasFixtureSlug(body)) {
    sendShareNotFound(response);
    return;
  }

  if (body.slug !== SHARE_META.slug && serveGalleryPost(response, requestPath, body, fixtureData.gallery)) return;

  switch (requestPath) {
    case "/api/share/verify":
      sendJson(response, 200, { ok: true });
      return;
    case "/api/share/redirect":
      sendJson(response, 400, { error: "not a redirect share" });
      return;
    case "/api/share/list":
      if (!body.folderToken) {
        sendRootListing(response, fixtureData);
      } else if (body.folderToken === "fixture-folder:empty") {
        sendEmptyListing(response);
      } else {
        sendJson(response, 404, { error: "fixture folder not found" });
      }
      return;
    case "/api/share/summary":
      if (!body.folderToken) {
        sendJson(response, 200, {
          files: fixtureData.records.length,
          folders: 1,
          bytes: fixtureData.totalBytes,
          images: fixtureData.records.filter((record) => record.type.startsWith("image/")).length,
          videos: fixtureData.records.filter((record) => record.type.startsWith("video/")).length,
          allowZip: false,
        });
      } else if (body.folderToken === "fixture-folder:empty") {
        sendJson(response, 200, {
          files: 0,
          folders: 0,
          bytes: 0,
          images: 0,
          videos: 0,
          allowZip: false,
        });
      } else {
        sendJson(response, 404, { error: "fixture folder not found" });
      }
      return;
    case "/api/share/refresh-dl": {
      const record = fixtureData.byDownload.get(body.dl);
      if (!record) {
        sendJson(response, 404, { error: "fixture file not found" });
        return;
      }
      sendJson(response, 200, {
        dl: record.dl,
        dlExpiresAt: FAR_FUTURE,
        thumbs: record.thumbs,
        thumbsExpireAt: FAR_FUTURE,
      });
      return;
    }
    case "/api/share/file-info": {
      const record = fixtureData.byDownload.get(body.dl);
      if (!record) {
        sendJson(response, 404, { error: "fixture file not found" });
        return;
      }
      const megapixels = record.infoWidth && record.infoHeight
        ? Math.round((record.infoWidth * record.infoHeight) / 10000) / 100
        : 0;
      sendJson(response, 200, {
        file: {
          id: record.id,
          name: record.name,
          mime: record.type,
          size: record.size,
          createdAt: Date.parse(FIXTURE_AT),
          modifiedAt: Date.parse(FIXTURE_AT),
          width: record.infoWidth,
          height: record.infoHeight,
          megapixels,
          durationMs: record.infoDurationMs,
        },
        exif: record.id === "landscape-image" ? LANDSCAPE_EXIF : {},
      });
      return;
    }
    case "/api/share/zip-ticket":
      sendJson(response, 501, {
        error: "ZIP downloads are not supported by the local fixture server.",
      });
      return;
    case "/api/share/opened":
    case "/api/share/track":
      sendNoContent(response);
      return;
    default:
      sendJson(response, 404, { error: "fixture API route not found" });
  }
}

async function serveMediaRequest(request, response, mediaRoot, requestPath, logger) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    sendJson(response, 405, { error: "Method Not Allowed" });
    return;
  }

  const id = requestPath.slice(MEDIA_PATH_PREFIX.length);
  const media = MEDIA.get(id);
  if (!media) {
    sendStatus(response, 404, "Not Found");
    return;
  }

  const file = resolveInside(mediaRoot, media.file);
  let stats;
  try {
    stats = file ? await fs.promises.stat(file) : null;
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") {
      sendStatus(response, 404, "Not Found");
      return;
    }
    throw error;
  }
  if (!file || !stats?.isFile() || !realPathIsInside(mediaRoot, file)) {
    sendStatus(response, 404, "Not Found");
    return;
  }

  const range = parseSingleRange(request.headers.range, stats.size);
  if (range === false) {
    response.writeHead(416, {
      "Accept-Ranges": "bytes",
      "Content-Range": `bytes */${stats.size}`,
      "Content-Length": 0,
    });
    response.end();
    return;
  }

  const start = range?.start ?? 0;
  const end = range?.end ?? stats.size - 1;
  const headers = {
    "Content-Type": media.type,
    "Content-Length": end - start + 1,
    "Accept-Ranges": "bytes",
  };
  if (range) {
    headers["Content-Range"] = `bytes ${start}-${end}/${stats.size}`;
  }
  const query = new URL(request.url || "/", `http://${HOST}`).searchParams;
  if (query.get("inline") === "1") {
    headers["X-Husky-Asset-Tier"] = "full";
    headers["X-Husky-Original-Bytes"] = stats.size;
  }

  response.writeHead(range ? 206 : 200, headers);
  if (request.method === "HEAD") {
    response.end();
    return;
  }

  const stream = fs.createReadStream(file, { start, end });
  streamResponse(stream, response, logger);
}

// Drop fixtures for the v3 drop page: /d/<slug> serves drop-v3.html and the
// slug picks the link's state. fx-pw (password), fx-code (digits), fx-signin
// (Google sign-in), fx-open (no gate), fx-slow (link meta never answers, so
// the loading state stays), anything else is a missing link. State pages:
// fx-expired, fx-closed, fx-paused, fx-budget, fx-drive, fx-limit (429),
// fx-error (500), fx-offline (dropped connection), fx-banned.
// /state-v3.html itself is the site 404.
const DROP_FIXTURE = { label: "Himachal trip 2026", ownerName: "Lena", expiresAt: Date.UTC(2026, 11, 19, 12), settings: {}, theme: {} };
const DROP_STATES = {
  "fx-theme": { theme: OWNER_LOOK },
  "fx-pale": { theme: { accentColor: "#c2410c", backgroundColor: "#f6e7d8" } },
  "fx-pw": { requiresPin: true, pinDigits: false },
  "fx-code": { requiresPin: true },
  "fx-signin": { requiresAuth: true },
  "fx-open": {},
  "fx-me": { requiresAuth: true, viewer: { ...ASHA } },
  "fx-expired": { state: "expired", expired: true, expiresAt: Date.UTC(2026, 0, 3, 12) },
  "fx-closed": { state: "archived", expired: true },
  "fx-paused": { state: "paused", paused: true, ownerContact: "mailto:lena@example.com" },
  "fx-full": { driveFull: true },
  "fx-budget": { state: "paused", paused: true, budgetHit: true },
  "fx-drive": { state: "active", driveDown: true },
};

async function serveDropApiRequest(request, response, requestPath) {
  if (requestPath.startsWith("/api/link/")) {
    const slug = requestPath.slice("/api/link/".length);
    if (slug === "fx-slow") return true; // never answered: the page stays on its loading state
    if (slug === "fx-offline") { response.destroy(); return true; }
    if (slug === "fx-limit") sendJson(response, 429, { error: "slow down" });
    else if (slug === "fx-error") sendJson(response, 500, { error: "internal error" });
    else if (!DROP_STATES[slug]) sendJson(response, 404, { error: "not found" });
    else sendJson(response, 200, { ...DROP_FIXTURE, ...DROP_STATES[slug] });
    return true;
  }
  if (requestPath === "/api/profile") {
    if (request.method === "PUT") {
      const { name, photo } = (await readJsonBody(request)).value;
      profile = { ...profile, name, ...(photo !== undefined && { photo: photo === "google" ? STILL : photo }) };
    }
    sendJson(response, 200, profile);
    return true;
  }
  if (request.method !== "POST") return false;
  if (["/api/hello", "/api/client-error"].includes(requestPath)) sendNoContent(response);
  else if (requestPath === "/api/verify") sendJson(response, 403, { error: "wrong pin" });
  else if (["/api/auth/logout", "/api/unsubscribe"].includes(requestPath)) sendJson(response, 200, { ok: true });
  else if (["/api/opened", "/api/preflight", "/api/identify"].includes(requestPath)) sendJson(response, 200, { results: [] });
  else return false;
  return true;
}

async function serveRequest(request, response, publicRoot, mediaRoot, fixtureData, logger) {
  const decodedPath = decodeRequestPath(request.url);
  if (decodedPath == null) {
    sendStatus(response, 400, "Bad Request");
    return;
  }

  if (decodedPath.startsWith(SHARE_API_PREFIX)) {
    await serveShareApiRequest(request, response, decodedPath, fixtureData);
    return;
  }

  if (decodedPath.startsWith("/api/library/thumb/gone")) return sendStatus(response, 404, "Not Found");
  if (decodedPath.startsWith("/api/library/thumb/")) {
    if (![undefined, "base", "max"].includes(decodedPath.split("/")[6])) return sendStatus(response, 404, "Not Found"); // as src/library.js has it
    const body = thumbSvg(Number(decodedPath.split("/")[4].replace(/\D/g, "")) || 0);
    response.writeHead(200, { "Content-Type": "image/svg+xml", "Content-Length": Buffer.byteLength(body) });
    response.end(body);
    return;
  }
  if (decodedPath.startsWith("/fixture-upload/") && request.method === "PUT") {
    // In the place of Drive: a piece in the middle gets 308 and how much is there, the last one an ID.
    const [, end, size] = (/-(\d+)\/(\d+)$/.exec(request.headers["content-range"]) || []).map(Number);
    request.resume().on("end", () => (end + 1 < size ? response.writeHead(308, { Range: `bytes=0-${end}` }).end() : sendJson(response, 200, { id: "fixture" })));
    return;
  }
  if (decodedPath.startsWith("/api/library/zip/")) {
    response.writeHead(200, { "Content-Type": "application/zip", "Content-Disposition": 'attachment; filename="fixture.zip"' });
    return response.end(Buffer.concat([Buffer.from("PK\x05\x06"), Buffer.alloc(18)])); // an empty ZIP
  }
  if (decodedPath.startsWith("/api/library/video/")) return serveMediaRequest(request, response, mediaRoot, `${MEDIA_PATH_PREFIX}h264-video`, logger);
  if (decodedPath.startsWith("/api/library/file/")) {
    // Every fourth video has a format that browsers cannot play.
    const n = Number(decodedPath.replace(/\D/g, ""));
    const name = !decodedPath.includes("/v") ? "landscape-image" : n % 4 === 1 ? "unsupported-mov" : "h264-video";
    return serveMediaRequest(request, response, mediaRoot, MEDIA_PATH_PREFIX + name, logger);
  }
  if (decodedPath.startsWith("/api/library/")) {
    const { status = 200, wait = 0, ...body } = await libraryFixture(new URL(request.url, `http://${HOST}`), request, request.method === "POST" ? JSON.parse((await Array.fromAsync(request)).join("") || "{}") : null);
    setTimeout(() => sendJson(response, status, body), wait);
    return;
  }

  if (decodedPath.startsWith("/api/admin/")) return serveAdminFixture(request, response, decodedPath, sendJson);

  if (decodedPath.startsWith("/api/") && await serveDropApiRequest(request, response, decodedPath)) return;

  if (decodedPath.startsWith(MEDIA_PATH_PREFIX)) {
    await serveMediaRequest(request, response, mediaRoot, decodedPath, logger);
    return;
  }

  if (request.method !== "GET" && request.method !== "HEAD") {
    sendStatus(response, 404, "Not Found");
    return;
  }

  const thumb = decodedPath.startsWith(THUMB_PREFIX) && /^(\d{1,4})\.svg$/.exec(decodedPath.slice(THUMB_PREFIX.length));
  if (thumb) {
    const inline = new URL(request.url, `http://${HOST}`).searchParams.get("inline") === "1";
    const body = thumbSvg(Number(thumb[1]), inline ? 2 : 1); // the listings advertise twice the thumbnail size
    const headers = { "Content-Type": "image/svg+xml", "Content-Length": Buffer.byteLength(body) };
    // the viewer rejects a "full" image without these
    if (inline) {
      headers["X-Husky-Asset-Tier"] = "full";
      headers["X-Husky-Original-Bytes"] = headers["Content-Length"];
    }
    response.writeHead(200, headers);
    response.end(body);
    return;
  }

  let requestPath = decodedPath;
  let isFixtureShare = false;
  if (["/", "/privacy", "/terms"].includes(decodedPath)) {
    const v3 = new URL(request.url || "/", `http://${HOST}`).searchParams.get("ui") !== "2";
    const name = decodedPath === "/" ? (v3 ? "/landing" : "/index") : decodedPath;
    requestPath = `${name}${v3 ? "-v3" : ""}.html`;
  } else if (decodedPath === "/admin" || decodedPath.startsWith("/admin/")) {
    // As in production: with ui=2 it is the v2 page, where v3 sends what it has no screen for.
    requestPath = new URL(request.url || "/", `http://${HOST}`).searchParams.get("ui") !== "2" ? "/admin-v3.html" : "/admin.html";
  } else if (decodedPath === "/library" || decodedPath.startsWith("/library/")) {
    requestPath = "/library-v3.html";
  } else if (decodedPath === SHARE_PATH || decodedPath.startsWith("/s/fx-")) {
    const v3 = new URL(request.url || "/", `http://${HOST}`).searchParams.get("ui") !== "2";
    requestPath = !v3 ? "/share.html" : decodedPath === "/s/fx-banned" ? "/state-v3.html" : "/share-v3.html";
    isFixtureShare = true;
  } else if (decodedPath.startsWith("/d/")) {
    // ?fx=<state> adds test/dev-fixtures/v3/drop-fx.js, which fakes an upload
    // in that state so a headless screenshot can show it.
    if (new URL(request.url || "/", `http://${HOST}`).searchParams.get("fx")) {
      const html = (await fs.promises.readFile(path.join(publicRoot, "drop-v3.html"), "utf8")).replace("</body>", '<script type="module" src="/__v3/drop-fx.js"></script></body>');
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": FIXTURE_CSP });
      response.end(html);
      return;
    }
    requestPath = decodedPath === "/d/fx-banned" ? "/state-v3.html" : "/drop-v3.html";
  } else if (decodedPath.startsWith("/s/")) {
    sendStatus(response, 404, "Not Found");
    return;
  }

  const isV3 = decodedPath.startsWith(V3_PREFIX);
  const staticRoot = isV3 ? V3_ROOT : publicRoot;
  if (isV3) requestPath = decodedPath.slice(V3_PREFIX.length - 1);

  const candidate = resolveInside(staticRoot, requestPath);
  if (candidate == null) {
    sendStatus(response, 404, "Not Found");
    return;
  }

  let stats;
  try {
    stats = await fs.promises.stat(candidate);
  } catch (error) {
    if (error?.code === "ENOENT" || error?.code === "ENOTDIR") {
      sendStatus(response, 404, "Not Found");
      return;
    }
    throw error;
  }

  const isFixtureMedia = realPathIsInside(mediaRoot, candidate);
  if (!stats.isFile() || !realPathIsInside(staticRoot, candidate) || isFixtureMedia) {
    sendStatus(response, 404, "Not Found");
    return;
  }

  const headers = {
    "Content-Type": CONTENT_TYPES.get(path.extname(candidate).toLowerCase()) || "application/octet-stream",
    "Content-Length": stats.size,
  };
  if (isFixtureShare) {
    headers["Content-Security-Policy"] = FIXTURE_CSP;
  }
  response.writeHead(200, headers);

  if (request.method === "HEAD") {
    response.end();
    return;
  }

  const stream = fs.createReadStream(candidate);
  streamResponse(stream, response, logger);
}

async function validateDirectory(directory, label) {
  const stats = await fs.promises.stat(directory).catch(() => null);
  if (!stats?.isDirectory()) throw new Error(`${label} root must be an existing directory`);
}

export function createFixtureServer({
  port = Number(process.env.PORT ?? 8788),
  publicRoot = DEFAULT_PUBLIC_ROOT,
  mediaRoot = DEFAULT_MEDIA_ROOT,
  logger = console,
} = {}) {
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    throw new TypeError("port must be an integer from 0 through 65535");
  }

  let server = null;
  let started = null;
  let starting = null;
  let stopping = null;

  async function start() {
    if (stopping) await stopping;
    if (started) return started;
    if (starting) return starting;

    starting = (async () => {
      await validateDirectory(publicRoot, "public");
      await validateDirectory(mediaRoot, "media");
      const fixtureData = buildFixtureData(mediaRoot);

      const candidate = createServer((request, response) => {
        serveRequest(request, response, publicRoot, mediaRoot, fixtureData, logger).catch((error) => {
          logger.error?.(error);
          if (response.headersSent) {
            response.destroy();
          } else {
            sendStatus(response, 500, "Internal Server Error");
          }
        });
      });
      server = candidate;

      await new Promise((resolve, reject) => {
        const onError = (error) => {
          candidate.off("listening", onListening);
          if (server === candidate) server = null;
          reject(error);
        };
        const onListening = () => {
          candidate.off("error", onError);
          resolve();
        };
        candidate.once("error", onError);
        candidate.once("listening", onListening);
        candidate.listen(port, HOST);
      });

      const address = candidate.address();
      const listeningPort = typeof address === "object" && address ? address.port : null;
      if (!Number.isInteger(listeningPort)) {
        throw new Error("fixture server did not expose a listening port");
      }
      const origin = `http://${HOST}:${listeningPort}`;
      started = {
        host: HOST,
        port: listeningPort,
        origin,
        shareUrl: `${origin}${SHARE_PATH}`,
      };
      return started;
    })();

    try {
      return await starting;
    } finally {
      starting = null;
    }
  }

  async function stop() {
    if (stopping) return stopping;
    const operation = (async () => {
      await starting?.catch(() => {});
      const active = server;
      if (!active) return;
      server = null;
      started = null;
      await new Promise((resolve, reject) => {
        active.close((error) => {
          if (!error || error.code === "ERR_SERVER_NOT_RUNNING") {
            resolve();
          } else {
            reject(error);
          }
        });
      });
    })();
    stopping = operation;
    try {
      await operation;
    } finally {
      if (stopping === operation) stopping = null;
    }
  }

  return { start, stop };
}

async function runDirectly() {
  const fixture = createFixtureServer();
  const started = await fixture.start();
  console.log(`Husky Drop fixture share: ${started.shareUrl}`);

  let stopping = false;
  const stopAndExit = async () => {
    if (stopping) return;
    stopping = true;
    await fixture.stop();
    process.exit(0);
  };
  process.once("SIGINT", stopAndExit);
  process.once("SIGTERM", stopAndExit);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runDirectly().catch((error) => {
    console.error(error);
    process.exitCode = 1;
  });
}
