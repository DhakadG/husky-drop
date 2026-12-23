// Google Drive API helpers. All calls authenticate with the cached OAuth
// access token minted from the refresh token secret.

import { QUOTA_RESERVE, cleanText, driveQueryEscape, sanitizeFolderName, sha256 } from "./util.js";

// Application-level OAuth cache (not request-scoped state). It keeps Drive
// usable when KV cache writes are temporarily unavailable and also collapses
// concurrent refreshes inside one Worker isolate.
const tokenMemory = new Map();
const tokenRefreshes = new Map();

async function cachePut(env, key, value, options) {
  try {
    await env.KV.put(key, value, options);
    return true;
  } catch (error) {
    // Cache persistence is optional. A depleted KV write budget must never
    // invalidate a Google response that already succeeded.
    console.warn("KV cache write skipped", key, String(error?.message || error));
    return false;
  }
}

export async function accessToken(env) {
  const clientKey = String(env.GOOGLE_CLIENT_ID || "default");
  const memory = tokenMemory.get(clientKey);
  if (memory && memory.exp > Date.now() / 1000 + 120) return memory.tok;
  const cached = await env.KV.get("gtoken", "json");
  if (cached && cached.exp > Date.now() / 1000 + 120) {
    tokenMemory.set(clientKey, cached);
    return cached.tok;
  }

  if (tokenRefreshes.has(clientKey)) return tokenRefreshes.get(clientKey);
  const refresh = refreshAccessToken(env, clientKey).finally(() => tokenRefreshes.delete(clientKey));
  tokenRefreshes.set(clientKey, refresh);
  return refresh;
}

async function refreshAccessToken(env, clientKey) {
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      refresh_token: env.GOOGLE_REFRESH_TOKEN,
      grant_type: "refresh_token",
    }),
  });
  if (!r.ok) throw new Error("Google token refresh failed: " + (await r.text()).slice(0, 300));
  const d = await r.json();
  const value = { tok: d.access_token, exp: Date.now() / 1000 + d.expires_in };
  tokenMemory.set(clientKey, value);
  await cachePut(env,
    "gtoken",
    JSON.stringify(value),
    { expirationTtl: Math.max(60, d.expires_in - 60) }
  );
  return d.access_token;
}

// True only when Google says our grant is gone (revoked or expired), so a
// passing network fault never closes a link.
export async function driveDisconnected(env) {
  if (!env.GOOGLE_CLIENT_ID) return false;
  return accessToken(env).then(() => false, (e) => /invalid_grant/.test(e.message));
}

// Drive storage quota, cached for an hour. Used to refuse uploads that cannot
// fit and to show headroom on the drop page + admin dashboard.
export async function driveQuota(env) {
  if (!env.GOOGLE_CLIENT_ID) return null;
  const cached = await env.KV.get("gquota", "json");
  // A full Drive is asked again soon, so that the drops open when there is space.
  if (cached && cached.at > Date.now() - (quotaFull(cached) ? 300_000 : 3600_000)) return cached;
  try {
    const tok = await accessToken(env);
    const r = await fetch("https://www.googleapis.com/drive/v3/about?fields=storageQuota", {
      headers: { authorization: `Bearer ${tok}` },
    });
    if (!r.ok) return cached || null;
    const d = await r.json();
    const quota = {
      limit: Number(d.storageQuota?.limit) || 0,
      usage: Number(d.storageQuota?.usage) || 0,
      at: Date.now(),
    };
    await cachePut(env, "gquota", JSON.stringify(quota), { expirationTtl: 7200 });
    return quota;
  } catch {
    return cached || null;
  }
}

export function quotaFree(quota) {
  if (!quota || !quota.limit) return null; // unlimited or unknown
  return Math.max(0, quota.limit - quota.usage);
}

// The reserve is all that is left: every new file is refused.
export const quotaFull = (quota) => { const free = quotaFree(quota); return free !== null && free <= QUOTA_RESERVE; };

export async function driveCreateFolder(env, name, parentId, appProperties) {
  const tok = await accessToken(env);
  const body = { name, mimeType: "application/vnd.google-apps.folder" };
  if (parentId) body.parents = [parentId];
  if (appProperties) body.appProperties = appProperties;
  const r = await fetch(
    "https://www.googleapis.com/drive/v3/files?fields=id,name&supportsAllDrives=true",
    {
      method: "POST",
      headers: { authorization: `Bearer ${tok}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    }
  );
  if (!r.ok) throw new Error("Drive folder create failed: " + (await r.text()).slice(0, 300));
  return r.json();
}

export async function driveFindFolder(env, name, parentId) {
  const tok = await accessToken(env);
  const parts = [
    "mimeType='application/vnd.google-apps.folder'",
    "trashed=false",
    `name='${driveQueryEscape(name)}'`,
  ];
  if (parentId) parts.push(`'${driveQueryEscape(parentId)}' in parents`);
  const url =
    "https://www.googleapis.com/drive/v3/files?" +
    new URLSearchParams({
      q: parts.join(" and "),
      fields: "files(id,name)",
      // Oldest first, so every caller converges on the same folder even when
      // duplicates exist.
      orderBy: "createdTime",
      pageSize: "1",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
  const r = await fetch(url, { headers: { authorization: `Bearer ${tok}` } });
  if (!r.ok) throw new Error("Drive folder lookup failed: " + (await r.text()).slice(0, 300));
  const d = await r.json();
  return d.files && d.files[0] ? d.files[0] : null;
}

// Find-or-create that converges. Concurrent callers (eight runner shards,
// parallel uploads) each missed the KV cache and Drive's lagging search index
// and created their own copy: prod grew eleven `_share_previews` folders. Now
// one isolate shares one in-flight lookup, the oldest same-named folder always
// wins, and a fresh create re-checks and trashes itself if it lost the race.
// ponytail: a racer whose re-check also misses the winner (search lag) can
// still leave a duplicate; driveMergeFolders cleans those up.
const ensuring = new Map();
export function driveEnsureFolder(env, name, parentId) {
  const key = `${parentId || ""}/${name}`;
  if (!ensuring.has(key)) ensuring.set(key, ensureFolder(env, name, parentId).finally(() => ensuring.delete(key)));
  return ensuring.get(key);
}
async function ensureFolder(env, name, parentId) {
  const found = await driveFindFolder(env, name, parentId);
  if (found) return found;
  const created = await driveCreateFolder(env, name, parentId);
  const oldest = await driveFindFolder(env, name, parentId).catch(() => null);
  if (oldest && oldest.id !== created.id) {
    await driveTrashFile(env, created.id).catch(() => false);
    return oldest;
  }
  return created;
}

// Folds every same-named sibling folder into the oldest one: children are
// moved (ids are kept, so stored references stay valid), then the emptied
// duplicate is trashed. Bounded per call; call again while `remaining` > 0.
export async function driveMergeFolders(env, name, parentId, { dryRun = true, limit = 200 } = {}) {
  const tok = await accessToken(env);
  const q = [
    "mimeType='application/vnd.google-apps.folder'",
    "trashed=false",
    `name='${driveQueryEscape(name)}'`,
    parentId ? `'${driveQueryEscape(parentId)}' in parents` : "'root' in parents",
  ].join(" and ");
  const list = async (query, extra = {}) => {
    const params = new URLSearchParams({ q: query, fields: "nextPageToken,files(id,name,createdTime)", pageSize: "1000", supportsAllDrives: "true", includeItemsFromAllDrives: "true", ...extra });
    const r = await fetch("https://www.googleapis.com/drive/v3/files?" + params, { headers: { authorization: `Bearer ${tok}` } });
    if (!r.ok) throw new Error("Drive list failed: " + (await r.text()).slice(0, 200));
    return r.json();
  };
  const folders = (await list(q, { orderBy: "createdTime" })).files || [];
  const [keeper, ...dupes] = folders;
  const out = { keeper: keeper?.id || null, duplicates: dupes.length, moved: 0, trashed: 0, failed: 0, remaining: 0 };
  const pages = await Promise.all(dupes.map((dupe) => list(`'${driveQueryEscape(dupe.id)}' in parents and trashed=false`)));
  let budget = dryRun ? 0 : limit;
  const moveOne = (child, dupe) =>
    fetch(`https://www.googleapis.com/drive/v3/files/${child.id}?addParents=${keeper.id}&removeParents=${dupe.id}&supportsAllDrives=true`, {
      method: "PATCH",
      headers: { authorization: `Bearer ${tok}`, "content-type": "application/json" },
      body: "{}",
    }).then((r) => r.ok, () => false);
  await Promise.all(
    dupes.map(async (dupe, i) => {
      const children = pages[i].files || [];
      const batch = children.slice(0, Math.max(0, budget));
      budget -= batch.length;
      const moved = (await Promise.all(batch.map((child) => moveOne(child, dupe)))).filter(Boolean).length;
      out.moved += moved;
      out.failed += batch.length - moved;
      out.remaining += children.length - moved;
      // A listing cut at one page may hide more files; only an emptied folder is trashed.
      if (!dryRun && !pages[i].nextPageToken && moved === children.length && (await driveTrashFile(env, dupe.id))) out.trashed += 1;
    }),
  );
  return out;
}

// Child folders of a parent (default: Drive root), for the admin folder picker.
export async function driveListFolders(env, parentId) {
  const parent = String(parentId || "root").replace(/[^a-zA-Z0-9_-]/g, "") || "root";
  const tok = await accessToken(env);
  const out = [];
  let pageToken = "";
  // ponytail: 5 pages x 1000 folders; past that, paste the folder ID.
  for (let page = 0; page < 5; page++) {
    const url =
      "https://www.googleapis.com/drive/v3/files?" +
      new URLSearchParams({
        q: `mimeType='application/vnd.google-apps.folder' and trashed=false and '${driveQueryEscape(parent)}' in parents`,
        fields: "nextPageToken,files(id,name)",
        pageSize: "1000",
        orderBy: "name",
        supportsAllDrives: "true",
        includeItemsFromAllDrives: "true",
        ...(pageToken ? { pageToken } : {}),
      });
    const r = await fetch(url, { headers: { authorization: `Bearer ${tok}` } });
    if (!r.ok) throw new Error("Drive folder list failed: " + (await r.text()).slice(0, 300));
    const d = await r.json();
    for (const f of d.files || []) out.push({ id: f.id, name: f.name });
    pageToken = d.nextPageToken || "";
    if (!pageToken) break;
  }
  return out;
}

// A navigable folder listing with a bounded ancestor chain for the admin picker.
// The folder that was asked for may come from a pasted link: it can be a file,
// gone, not shared with the owner, or My Drive itself.
async function mustBeFolder(env, meta) {
  const no = (message) => Object.assign(new Error(message), { status: 400 });
  if (!meta?.id || meta.trashed) throw no("This folder can’t be opened. It may be gone, or not shared with you.");
  if (meta.mimeType !== "application/vnd.google-apps.folder") throw no("That is a file, not a folder.");
  if (!meta.parents?.length && (await driveFileMeta(env, "root"))?.id === meta.id) throw no("My Drive itself can’t be chosen. Pick a folder in it.");
}

const crumbOf = (meta) => ({ id: meta.id, name: cleanText(meta.name || "Folder", 120) });
// The folders above, top first. The real "My Drive" has no parents; the
// synthetic root crumb already stands for it, so it is not listed twice.
async function foldersAbove(env, id, left = 24) {
  const meta = id === "root" || !left ? null : await driveFileMeta(env, id);
  if (!meta?.parents?.length) return [];
  return [...(await foldersAbove(env, meta.parents[0], left - 1)), crumbOf(meta)];
}

export async function driveBrowseFolders(env, parentId) {
  const currentId = String(parentId || "root").replace(/[^a-zA-Z0-9_-]/g, "") || "root";
  const path = [{ id: "root", name: "My Drive" }];
  if (currentId !== "root") {
    const meta = await driveFileMeta(env, currentId, { strict: true });
    await mustBeFolder(env, meta);
    path.push(...(await foldersAbove(env, meta.parents?.[0] || "root")), crumbOf(meta));
  }
  return { currentId, folders: await driveListFolders(env, currentId), breadcrumbs: path };
}

// null: no such file, or Drive did not answer. With `strict` the second one throws.
export async function driveFileMeta(env, fileId, { strict = false } = {}) {
  const id = String(fileId || "").replace(/[^a-zA-Z0-9_-]/g, "");
  if (!id) return null;
  const tok = await accessToken(env);
  const url = `https://www.googleapis.com/drive/v3/files/${id}?` + new URLSearchParams({
    fields:
      "id,name,size,mimeType,parents,trashed,appProperties,thumbnailLink,webViewLink,iconLink,createdTime,modifiedTime,md5Checksum," +
      "imageMediaMetadata(aperture,cameraMake,cameraModel,colorSpace,exposureBias,exposureMode,exposureTime," +
      "flashUsed,focalLength,height,isoSpeed,lens,location(latitude,longitude,altitude),maxApertureValue,meteringMode,rotation,sensor," +
      "subjectDistance,time,whiteBalance,width),videoMediaMetadata(width,height,durationMillis)",
    supportsAllDrives: "true",
  });
  const r = await fetch(url, { headers: { authorization: `Bearer ${tok}` } });
  if (r.ok) return r.json();
  if (strict && r.status !== 404) throw new Error(`Drive said ${r.status} for a file`);
  return null;
}

// Media requests (thumbnails, inline video, Range slices) hit the same file
// metadata dozens of times in a row; every lookup was a full Drive round
// trip in front of the actual byte fetch. Short isolate-local memo.
// ponytail: per-isolate Map; promote to caches.default if cold isolates dominate.
const META_TTL_MS = 120_000;
const metaMemory = new Map();
export async function driveFileMetaCached(env, fileId, options) {
  const id = String(fileId || "");
  const hit = metaMemory.get(id);
  if (hit && hit.exp > Date.now()) return hit.meta;
  const meta = await driveFileMeta(env, id, options);
  if (meta?.id) {
    if (metaMemory.size >= 500) metaMemory.delete(metaMemory.keys().next().value);
    metaMemory.set(id, { meta, exp: Date.now() + META_TTL_MS });
  }
  return meta;
}

export async function driveFileChunk(env, fileId, maxBytes = 8 * 1024 * 1024) {
  const id = String(fileId || "").replace(/[^a-zA-Z0-9_-]/g, "");
  const limit = Math.max(64 * 1024, Math.min(Number(maxBytes) || 0, 12 * 1024 * 1024));
  if (!id) return null;
  const tok = await accessToken(env);
  const response = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true`, {
    headers: { authorization: `Bearer ${tok}`, range: `bytes=0-${limit - 1}` },
  });
  if (!(response.status === 200 || response.status === 206)) return null;
  const reported = Number(response.headers.get("content-length")) || 0;
  if (response.status === 200 && reported > limit) return null;
  if (!response.body) return null;
  const reader = response.body.getReader();
  const chunks = [];
  let received = 0;
  while (received < limit) {
    const { done, value } = await reader.read();
    if (done) break;
    const remaining = limit - received;
    const chunk = value.byteLength > remaining ? value.slice(0, remaining) : value;
    chunks.push(chunk);
    received += chunk.byteLength;
    if (value.byteLength > remaining) break;
  }
  if (received >= limit) await reader.cancel().catch(() => {});
  const joined = new Uint8Array(received);
  let offset = 0;
  for (const chunk of chunks) {
    joined.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return joined.buffer;
}

// Google documents thumbnailLink as short-lived and unsuitable for direct
// browser use. These bounded tiers are fetched with OAuth on the Worker and
// served through Husky Drop's own signed route. The =sNNN suffix is a guarded,
// best-effort Google image-host convention rather than a Drive API guarantee.
const DRIVE_THUMB_SIZES = Object.freeze({ base: 512, mid: 1024, max: 1600 });
const DRIVE_THUMB_HOST = /^lh[3-6]\.googleusercontent\.com$/i;

export function driveThumbnailSize(tier) {
  return DRIVE_THUMB_SIZES[tier] || 0;
}

export function scaleDriveThumbnailUrl(value, size) {
  const url = new URL(String(value || ""));
  if (!DRIVE_THUMB_HOST.test(url.hostname)) throw new Error("unsupported Drive thumbnail host");
  return url.href.replace(/=s\d+(?:-[a-z0-9-]+)?$/i, `=s${size}`);
}

export async function driveThumbnail(env, meta, tier) {
  const size = driveThumbnailSize(tier);
  if (!size || !meta?.id || !meta.thumbnailLink) return null;
  const tok = await accessToken(env);
  const original = String(meta.thumbnailLink);
  const scaled = scaleDriveThumbnailUrl(original, size);
  let response = await fetch(scaled, { headers: { authorization: `Bearer ${tok}` } });
  if (!response.ok && scaled !== original) {
    response = await fetch(original, { headers: { authorization: `Bearer ${tok}` } });
  }
  if (!response.ok || !response.body || !/^image\//i.test(response.headers.get("content-type") || "")) return null;
  return { response, size, tier };
}

export async function driveListFolder(env, folderId, pageToken, options = {}) {
  const tok = await accessToken(env);
  const pageSize = Math.max(1, Math.min(Number(options.pageSize) || 200, 1000));
  const params = new URLSearchParams({
    q: `'${driveQueryEscape(folderId)}' in parents and trashed=false`,
    fields:
      "nextPageToken,files(id,name,size,mimeType,modifiedTime,createdTime,thumbnailLink,md5Checksum,shortcutDetails(targetId,targetMimeType)," +
      "imageMediaMetadata(width,height,rotation,time),videoMediaMetadata(width,height,durationMillis))",
    orderBy: options.orderBy || "folder,name",
    pageSize: String(pageSize),
    supportsAllDrives: "true",
    includeItemsFromAllDrives: "true",
  });
  if (pageToken) params.set("pageToken", pageToken);
  const r = await fetch("https://www.googleapis.com/drive/v3/files?" + params, {
    headers: { authorization: `Bearer ${tok}` },
  });
  if (!r.ok) throw new Error("Drive list failed: " + (await r.text()).slice(0, 200));
  return r.json();
}

export async function driveGrantAnyoneReader(env, folderId) {
  const tok = await accessToken(env);
  const r = await fetch(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}/permissions?supportsAllDrives=true`,
    {
      method: "POST",
      headers: { authorization: `Bearer ${tok}`, "content-type": "application/json" },
      body: JSON.stringify({ type: "anyone", role: "reader" }),
    }
  );
  if (!r.ok) throw new Error("Drive permission grant failed: " + (await r.text()).slice(0, 200));
  const d = await r.json();
  return d.id;
}

// True once Drive confirms the permission is gone (404: already gone).
export async function driveRevokePermission(env, folderId, permissionId) {
  try {
    const tok = await accessToken(env);
    const r = await fetch(
      `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(folderId)}/permissions/${encodeURIComponent(permissionId)}?supportsAllDrives=true`,
      { method: "DELETE", headers: { authorization: `Bearer ${tok}` } }
    );
    if (r.ok || r.status === 404) return true;
    console.error("permission revoke failed", r.status);
  } catch (err) {
    console.error("permission revoke failed", err.message);
  }
  return false;
}

export async function driveUploadsForLink(env, slug) {
  if (!env.GOOGLE_CLIENT_ID) return null;
  const tok = await accessToken(env);
  const q = `trashed=false and appProperties has { key='dropLink' and value='${driveQueryEscape(slug)}' }`;
  const url =
    "https://www.googleapis.com/drive/v3/files?" +
    new URLSearchParams({
      q,
      fields: "files(id,name,size,mimeType,createdTime,modifiedTime,appProperties)",
      orderBy: "modifiedTime desc",
      pageSize: "200",
      supportsAllDrives: "true",
      includeItemsFromAllDrives: "true",
    });
  const r = await fetch(url, { headers: { authorization: `Bearer ${tok}` } });
  if (!r.ok) return null; // not read, which is not the same as empty
  const d = await r.json();
  return (d.files || []).map((f) => ({
    n: cleanText(f.name || "file", 160),
    s: Number(f.size) || 0,
    m: cleanText(f.mimeType || "", 80),
    u: cleanText(f.appProperties?.uploader || "anonymous", 60),
    f: cleanText(f.id || "", 120),
    at: Date.parse(f.modifiedTime || f.createdTime) || Date.now(),
  }));
}

// Resolves (and caches) the per-uploader Drive subfolder for a link.
export async function resolveUploaderFolderDirect(env, link, uploader) {
  if (!link.settings?.perUploaderFolders) return link.folderId;
  const safeName = sanitizeFolderName(uploader || "anonymous");
  const cacheKey = `folder:${link.slug}:${await sha256(safeName.toLowerCase())}`;
  const cached = await env.KV.get(cacheKey, "json");
  if (cached?.id) return cached.id;
  const folder = await driveEnsureFolder(env, safeName, link.folderId);
  await cachePut(env, cacheKey, JSON.stringify(folder), { expirationTtl: 180 * 86400 });
  return folder.id;
}

// Resolves (and caches) a nested subfolder path under the upload target
// folder, creating any missing folders along the way. Used to mirror the
// folder tree of a folder upload ("Trip/Day 1/...") inside Drive.
export async function resolvePathFolderDirect(env, link, uploader, segments) {
  let parentId = await resolveUploaderFolderDirect(env, link, uploader);
  if (!Array.isArray(segments) || !segments.length) return parentId;
  let pathKey = parentId;
  for (const segment of segments) {
    const name = sanitizeFolderName(segment);
    pathKey += `/${name.toLowerCase()}`;
    const cacheKey = `pathfolder:${link.slug}:${await sha256(pathKey)}`;
    const cached = await env.KV.get(cacheKey, "json");
    if (cached?.id) {
      parentId = cached.id;
      continue;
    }
    const folder = await driveEnsureFolder(env, name, parentId);
    await cachePut(env, cacheKey, JSON.stringify({ id: folder.id }), { expirationTtl: 180 * 86400 });
    parentId = folder.id;
  }
  return parentId;
}

// Lazy Drive folder creation for links returned instantly at create time.
export async function ensureLinkFolderDirect(env, slug) {
  const link = await env.KV.get(`link:${slug}`, "json");
  if (!link) throw new Error("link not found");
  if (link.folderId) return link.folderId;
  const folder = await driveCreateFolder(
    env,
    link.folderName || link.label || slug,
    env.DRIVE_PARENT_ID || undefined
  );
  link.folderId = folder.id;
  link.folderName = folder.name;
  link.folderPending = false;
  await cachePut(env, `link:${slug}`, JSON.stringify(link));
  return folder.id;
}

// Move a file to Drive's trash (recoverable for 30 days) instead of a hard
// delete. Returns false when Drive refuses.
export async function driveTrashFile(env, fileId) {
  const id = String(fileId || "").replace(/[^a-zA-Z0-9_-]/g, "");
  if (!id) return false;
  const tok = await accessToken(env);
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?supportsAllDrives=true`, {
    method: "PATCH",
    headers: { authorization: `Bearer ${tok}`, "content-type": "application/json" },
    body: JSON.stringify({ trashed: true }),
  });
  return r.ok;
}
