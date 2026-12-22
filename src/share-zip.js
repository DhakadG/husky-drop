// Share links: "download all" as a streamed STORE-mode ZIP (zip64) built from
// Drive media streams, gated by a short-lived ticket.

import {
  SHARE_ZIP_TICKET_TTL,
  SHARE_ZIP_TRACKED_TTL,
  b64url,
  cleanText,
  json,
  sanitizeFilename,
} from "./util.js";
import { driveFileMetaCached, accessToken } from "./drive.js";
import { loadFiles } from "./share-index.js";
import { mediaRev } from "./media-cache.js";
import { sharePreviewIndex } from "./share-previews.js";
import { gatePin } from "./store.js";
import { loadActiveShare, requireViewer } from "./share.js";
import { verifyShareToken, downloadTokenFrom, publicDownloadSafety } from "./share-token.js";
import { scopeFiles } from "./share-zip-scope.js";
import { entryName, liveZip, segment, zipTracker } from "./share-zip-track.js";

const MAX_ZIP_FILES = 1000;

export async function createShareZipTicket(request, env) {
  const b = await request.json().catch(() => ({}));
  const { share, error } = await loadActiveShare(env, cleanText(b.slug || "", 60));
  if (error) return error;
  const gate = await requireViewer(request, env, share);
  if (gate.error) return gate.error;
  const failure = await gatePin(request, env, share, b.pin, "share:", `share-${share.slug}`);
  if (failure) return failure;
  if (share.allowZip === false) return json({ error: "zip downloads are disabled for this share" }, 403);
  if (!env.GOOGLE_CLIENT_ID) return json({ error: "Drive not configured" }, 503);

  // `track: true` adds status, cancel, retry and folder scope; without it the
  // v2 request and archive are untouched.
  const tracked = b.track === true;
  if (tracked && b.retry) return retryTicket(env, share, b.retry);
  const scope = tracked && b.all === true ? await scopeFiles(env, share, b) : null;
  if (scope?.error) return scope.error;
  const count = scope ? scope.picked.length : tracked && Array.isArray(b.files) ? b.files.length : 0;
  if (count > MAX_ZIP_FILES) return json({ error: `too many files for one zip (limit ${MAX_ZIP_FILES})`, count, limit: MAX_ZIP_FILES }, 413);
  const requested = !scope && Array.isArray(b.files) ? b.files.slice(0, MAX_ZIP_FILES) : [];
  if (!(scope ? scope.picked : requested).length) return json({ error: "choose at least one file" }, 400);
  // format "webp" (spec §6): files with a preview-equivalent in R2 come out
  // as WebP; anything not processed yet is the original.
  const smaller = b.format === "webp";
  const previews = smaller ? await sharePreviewIndex(env) : { files: {} };
  const files = [];
  const blocked = [];
  // Tokens first (no I/O), then metadata: from the share's index rows where
  // it has them, Drive only for the rest and 20 at a time. One uncached Drive
  // call per file, in series, made a 400-photo zip take half a minute.
  const picked = scope ? scope.picked : [];
  for (const item of requested) {
    const token = downloadTokenFrom(item?.dl || item?.token);
    const parsed = await verifyShareToken(env, token, "dl", { allowExpired: true });
    if (!parsed || parsed.slug !== share.slug) return json({ error: "invalid file selection" }, 403);
    picked.push({ item, parsed });
  }
  const rows = new Map((scope ? scope.rows : await loadFiles(env, share.slug).catch(() => [])).map((f) => [f.id, f]));
  const metas = new Map();
  for (const [id, f] of rows) metas.set(id, { id, name: f.n, size: f.s, mimeType: f.m, rev: f.r });
  const missing = [...new Set(picked.map((p) => p.parsed.fileId).filter((id) => !metas.has(id)))];
  for (let i = 0; i < missing.length; i += 20) {
    await Promise.all(missing.slice(i, i + 20).map(async (id) => {
      const meta = await driveFileMetaCached(env, id);
      if (meta?.id) metas.set(id, { ...meta, rev: mediaRev(meta) });
    }));
  }
  for (const { item, parsed, dir } of picked) {
    const meta = metas.get(parsed.fileId);
    if (!meta?.id) return json({ error: "selected file was not found" }, 404);
    const safety = publicDownloadSafety(meta);
    if (safety.blocked) {
      blocked.push(cleanText(meta.name || item?.name || parsed.fileId, 120));
      continue;
    }
    const preview = previews.files[parsed.fileId];
    // The WebP preview lives in Drive (`d`); older ones may still be in R2.
    const usePreview = smaller && preview && !preview.skip && preview.r === meta.rev && (preview.d || env.MEDIA_BUCKET);
    const name = sanitizeFilename(usePreview ? (meta.name || `${parsed.fileId}`).replace(/\.[^.]+$/, "") + ".webp" : meta.name || item?.name || `${parsed.fileId}.bin`);
    files.push({
      fileId: parsed.fileId,
      name: tracked ? segment(name) : name,
      ...(dir ? { dir } : {}),
      size: Math.max(0, Number(usePreview ? preview.s : meta.size || item?.size) || 0),
      mime: usePreview ? "image/webp" : cleanText(meta.mimeType || item?.mime || "application/octet-stream", 100),
      ...(usePreview ? (preview.d ? { previewDriveId: preview.d } : { r2Key: `media/${parsed.fileId}/preview-webp-${preview.r}` }) : {}),
    });
  }
  if (!files.length && blocked.length) {
    return json({ error: "All selected files are blocked by the public-download safety policy.", blocked }, 451, { "x-robots-tag": "noindex, nofollow, noarchive" });
  }

  const made = await saveTicket(env, share, files, tracked);
  return json({ ...made, count: files.length, blocked, ...(tracked ? { bytes: totalBytes(files) } : {}), ...(scope ? { complete: scope.complete } : {}) });
}

const totalBytes = (files) => files.reduce((n, f) => n + f.size, 0);

async function saveTicket(env, share, files, tracked) {
  const ttl = tracked ? SHARE_ZIP_TRACKED_TTL : SHARE_ZIP_TICKET_TTL;
  const ticket = b64url(crypto.getRandomValues(new Uint8Array(18)));
  const expiresAt = Date.now() + ttl * 1000;
  const zipName = sanitizeFilename(`${share.label.replace(/[^\w-]+/g, "_") || "share"}.zip`);
  await env.KV.put(`sharezip:${ticket}`, JSON.stringify({ slug: share.slug, label: share.label, zipName, files, expiresAt, ...(tracked ? { tracked, roots: share.folderIds || [] } : {}) }), { expirationTtl: ttl });
  return { ticket, url: `/api/share/zip/${ticket}`, expiresAt };
}

async function loadTicket(env, ticket) {
  const id = cleanText(ticket || "", 200).replace(/[^A-Za-z0-9_-]/g, "");
  const payload = id ? await env.KV.get(`sharezip:${id}`, "json") : null;
  if (!payload) return { error: json({ error: "zip ticket not found or expired" }, 404) };
  if (payload.expiresAt && payload.expiresAt < Date.now()) {
    await env.KV.delete(`sharezip:${id}`);
    return { error: json({ error: "zip ticket expired" }, 410) };
  }
  return { id, payload };
}

async function loadTracked(env, ticket) {
  const found = await loadTicket(env, ticket);
  if (found.error || found.payload.tracked) return found;
  return { error: json({ error: "zip ticket not found or expired" }, 404) };
}

// A new ticket for what the old one did not deliver. Only a "short" archive
// reached the guest whole, so only that one is topped up. Browsers discard a
// download that broke or was cancelled: everything is sent again, as it is
// when there is no final status.
async function retryTicket(env, share, old) {
  const { id, payload, error } = await loadTracked(env, old);
  if (error) return error;
  if (payload.slug !== share.slug) return json({ error: "invalid file selection" }, 403);
  // A folder was taken out of the share: the page starts over from what is in it now.
  if (!payload.roots?.every((id) => share.folderIds?.includes(id))) return json({ error: "this share has changed, start again" }, 410);
  const last = await liveZip(env, "status", { ticket: id });
  let files = payload.files;
  if (last?.state === "done") files = [];
  else if (last?.state === "short" && last.gaps?.length) files = last.gaps.map((i) => payload.files[i]).filter(Boolean);
  if (!files.length) return json({ error: "nothing to retry" }, 400);
  const made = await saveTicket(env, share, files, true);
  return json({ ...made, count: files.length, blocked: [], bytes: totalBytes(files) });
}

const unavailable = () => json({ error: "download status is unavailable, try again" }, 503);

export async function shareZipStatus(env, ticket) {
  const { id, error } = await loadTracked(env, ticket);
  if (error) return error;
  const last = await liveZip(env, "status", { ticket: id });
  if (!last) return unavailable();
  if (!last.state) return json({ state: "waiting" });
  const { state, sent, total, files, missing, missingCount } = last;
  return json({ state, sent, total, files, missing, missingCount });
}

export async function shareZipCancel(env, ticket) {
  const { id, error } = await loadTracked(env, ticket);
  if (error) return error;
  return (await liveZip(env, "cancel", { ticket: id })) ? json({ ok: true }) : unavailable();
}

export async function shareZipDownload(request, env, ticket, ctx) {
  const { id, payload, error: gone } = await loadTicket(env, ticket);
  if (gone) return gone;
  const { share, error } = await loadActiveShare(env, payload.slug);
  if (error) return error;
  if (share.allowZip === false) return json({ error: "zip downloads are disabled for this share" }, 403);
  if (!env.GOOGLE_CLIENT_ID) return json({ error: "Drive not configured" }, 503);

  const files = (payload.files || [])
    .map((file, i) => ({ ...file, i }))
    .filter((file) => !publicDownloadSafety(file).blocked)
    .map((file) => ({
      ...file,
      name: sanitizeFilename(file.name || `${file.fileId}.bin`),
      size: Math.max(0, Number(file.size) || 0),
      stream: async () => (file.previewDriveId ? driveMediaStream(env, file.previewDriveId) : file.r2Key ? r2MediaStream(env, file.r2Key, file.fileId) : driveMediaStream(env, file.fileId)),
    }));
  if (!files.length) {
    return json({ error: "This ZIP contains no files allowed by the public-download safety policy." }, 451, { "x-robots-tag": "noindex, nofollow, noarchive" });
  }
  const headers = zipHeaders(payload.zipName || "share.zip");
  const { readable, writable } = new TransformStream();
  const writer = writable.getWriter();
  if (payload.tracked) {
    // waitUntil: the last report still goes out after the guest hangs up.
    ctx?.waitUntil(trackedZip(zipTracker(env, id, files), files, writer));
  } else {
    sendZip(files, writer);
  }
  return new Response(readable, { headers });
}

const zipHeaders = (name) => new Headers({
  "content-type": "application/zip",
  "content-disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
  "cache-control": "private, no-store",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow, noarchive",
});

function sendZip(files, writer) {
  zipStoreStream(files, async (chunk) => writer.write(chunk))
    .then(() => writer.close())
    .catch((err) => writer.abort(err));
}

// Files the owner picked in the library: { fileId, name, size }.
export function zipResponse(env, files, name) {
  const { readable, writable } = new TransformStream();
  sendZip(files.map((f) => ({ ...f, stream: () => driveMediaStream(env, f.fileId) })), writable.getWriter());
  return new Response(readable, { headers: zipHeaders(name) });
}

async function trackedZip(t, files, writer) {
  try {
    await t.start();
    await zipStoreStream(openFirst(files, t), (chunk) => writer.write(chunk).catch((err) => {
      t.hungUp = true;
      throw err;
    }));
  } catch (err) {
    writer.abort(err).catch(() => {});
    return t.fail();
  }
  await t.finish();
  await writer.close().catch(() => {});
}

// Each Drive stream is open before its local header is written, so a file that
// will not open (twice) is left out instead of breaking the archive.
async function* openFirst(files, t) {
  for (; t.at < files.length; t.at++) {
    if (t.cancelled) throw new Error("cancelled");
    const file = files[t.at];
    const body = await file.stream().catch(() => file.stream()).catch(() => null);
    if (body) yield { ...file, stream: async () => t.count(body) };
    else t.skipped.push(file);
  }
  if (!t.skipped.length) return;
  const note = new Blob([`These files could not be downloaded:\r\n${t.skipped.map(entryName).join("\r\n")}\r\n`]);
  yield { name: "MISSING FILES.txt", size: note.size, stream: async () => note.stream() };
}

// Preview-equivalent from R2; the original if the object is gone.
async function r2MediaStream(env, key, fileId) {
  const obj = await env.MEDIA_BUCKET?.get(key).catch(() => null);
  return obj?.body || driveMediaStream(env, fileId);
}

async function driveMediaStream(env, fileId) {
  const tok = await accessToken(env);
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true`, { headers: { authorization: `Bearer ${tok}` } });
  if (!r.ok || !r.body) throw new Error("Drive download failed");
  return r.body;
}

const ZIP32_MAX = 0xffffffffn;
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(crc, buf) {
  crc = crc ^ 0xffffffff;
  for (let i = 0; i < buf.length; i++) crc = CRC_TABLE[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

function u16(v) {
  return new Uint8Array([v & 255, (v >>> 8) & 255]);
}

function u32(v) {
  return new Uint8Array([v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255]);
}

function u64(v) {
  const out = new Uint8Array(8);
  let n = BigInt(v);
  for (let i = 0; i < 8; i++) {
    out[i] = Number(n & 255n);
    n >>= 8n;
  }
  return out;
}

function concatBytes(parts) {
  let len = 0;
  for (const p of parts) len += p.length;
  const out = new Uint8Array(len);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function dosDateTime(d = new Date()) {
  const time = ((d.getHours() & 31) << 11) | ((d.getMinutes() & 63) << 5) | ((d.getSeconds() >> 1) & 31);
  const date = (((d.getFullYear() - 1980) & 127) << 9) | (((d.getMonth() + 1) & 15) << 5) | (d.getDate() & 31);
  return { time, date };
}

function zip64Extra(values) {
  const body = concatBytes(values.map((v) => u64(v)));
  return concatBytes([u16(0x0001), u16(body.length), body]);
}

async function zipStoreStream(files, write) {
  const enc = new TextEncoder();
  const { time, date } = dosDateTime();
  const central = [];
  let offset = 0n;

  for await (const file of files) {
    const nameBytes = enc.encode(dedupeZipName(file.name, central, file.dir));
    const lfhOffset = offset;
    const declaredSize = BigInt(Math.max(0, Number(file.size) || 0));
    const localZip64 = declaredSize > ZIP32_MAX;
    const localExtra = localZip64 ? zip64Extra([0n, 0n]) : new Uint8Array();
    const lfh = concatBytes([
      u32(0x04034b50),
      u16(localZip64 ? 45 : 20),
      u16(0x0808),
      u16(0),
      u16(time),
      u16(date),
      u32(0),
      u32(localZip64 ? 0xffffffff : 0),
      u32(localZip64 ? 0xffffffff : 0),
      u16(nameBytes.length),
      u16(localExtra.length),
      nameBytes,
      localExtra,
    ]);
    await write(lfh);
    offset += BigInt(lfh.length);

    let crc = 0;
    let size = 0n;
    const stream = await file.stream();
    const reader = stream.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = value instanceof Uint8Array ? value : new Uint8Array(value);
      crc = crc32(crc, chunk);
      size += BigInt(chunk.length);
      await write(chunk);
    }
    offset += size;

    const zip64 = localZip64 || size > ZIP32_MAX || lfhOffset > ZIP32_MAX;
    const descriptor = zip64 ? concatBytes([u32(0x08074b50), u32(crc), u64(size), u64(size)]) : concatBytes([u32(0x08074b50), u32(crc), u32(Number(size)), u32(Number(size))]);
    await write(descriptor);
    offset += BigInt(descriptor.length);

    const centralExtraValues = [];
    if (size > ZIP32_MAX || localZip64) centralExtraValues.push(size, size);
    if (lfhOffset > ZIP32_MAX) centralExtraValues.push(lfhOffset);
    const centralExtra = centralExtraValues.length ? zip64Extra(centralExtraValues) : new Uint8Array();
    central.push({
      name: new TextDecoder().decode(nameBytes),
      bytes: concatBytes([
        u32(0x02014b50),
        u16(zip64 ? 45 : 20),
        u16(zip64 ? 45 : 20),
        u16(0x0808),
        u16(0),
        u16(time),
        u16(date),
        u32(crc),
        u32(size > ZIP32_MAX || localZip64 ? 0xffffffff : Number(size)),
        u32(size > ZIP32_MAX || localZip64 ? 0xffffffff : Number(size)),
        u16(nameBytes.length),
        u16(centralExtra.length),
        u16(0),
        u16(0),
        u16(0),
        u32(0),
        u32(lfhOffset > ZIP32_MAX ? 0xffffffff : Number(lfhOffset)),
        nameBytes,
        centralExtra,
      ]),
    });
  }

  const cdStart = offset;
  for (const entry of central) {
    await write(entry.bytes);
    offset += BigInt(entry.bytes.length);
  }
  const cdSize = offset - cdStart;
  const needsZip64 = central.length >= 0xffff || cdSize > ZIP32_MAX || cdStart > ZIP32_MAX;
  if (needsZip64) {
    const zip64EocdStart = offset;
    const zip64Eocd = concatBytes([u32(0x06064b50), u64(44n), u16(45), u16(45), u32(0), u32(0), u64(BigInt(central.length)), u64(BigInt(central.length)), u64(cdSize), u64(cdStart)]);
    await write(zip64Eocd);
    offset += BigInt(zip64Eocd.length);
    const locator = concatBytes([u32(0x07064b50), u32(0), u64(zip64EocdStart), u32(1)]);
    await write(locator);
    offset += BigInt(locator.length);
  }
  const eocd = concatBytes([
    u32(0x06054b50),
    u16(0),
    u16(0),
    u16(needsZip64 ? 0xffff : central.length),
    u16(needsZip64 ? 0xffff : central.length),
    u32(needsZip64 ? 0xffffffff : Number(cdSize)),
    u32(needsZip64 ? 0xffffffff : Number(cdStart)),
    u16(0),
  ]);
  await write(eocd);
}

// `dir` segments are sanitized when the ticket is made; only the leaf is
// renamed on a clash.
function dedupeZipName(name, central, dir) {
  const used = new Set(central.map((entry) => entry.name));
  const base = sanitizeFilename(name);
  const prefix = dir ? `${dir}/` : "";
  let out = prefix + base;
  let i = 1;
  while (used.has(out)) {
    const dot = base.lastIndexOf(".");
    out = prefix + (dot > 0 ? `${base.slice(0, dot)} (${i})${base.slice(dot)}` : `${base} (${i})`);
    i++;
  }
  return out;
}
