// The owner's library (/library): any folder of the connected Drive, read
// live. Every route here sits behind isAdmin() in worker.js.
import { accessToken, driveQuota } from "./drive.js";
import { mediaRev, serveMedia, TIER_VARIANT } from "./media-cache.js";
import { ownerForGuests } from "./settings.js";
import { cleanText, json } from "./util.js";

const FOLDER = "application/vnd.google-apps.folder";
const SHORTCUT = "application/vnd.google-apps.shortcut";
const FILE_FIELDS =
  "id,name,size,mimeType,parents,createdTime,modifiedTime,hasThumbnail,md5Checksum,webViewLink,ownedByMe,owners(displayName)," +
  "capabilities(canListChildren),shortcutDetails(targetId,targetMimeType)," +
  "imageMediaMetadata(width,height,rotation),videoMediaMetadata(width,height,durationMillis)";
const ORDER = { name: "folder,name_natural", new: "folder,modifiedTime desc", old: "folder,modifiedTime", size: "folder,quotaBytesUsed desc" };
const MEDIA = "(mimeType contains 'image/' or mimeType contains 'video/')";
const WEEK_MS = 7 * 86400_000;
const MAX_DEPTH = 24;
const validId = (id) => /^[\w-]{1,120}$/.test(id);

async function driveGet(env, path, params) {
  const tok = await accessToken(env);
  const r = await fetch(`https://www.googleapis.com/drive/v3/files${path}?${new URLSearchParams({ supportsAllDrives: "true", ...params })}`, { headers: { authorization: `Bearer ${tok}` } });
  if (r.ok) return r.json();
  const body = (await r.text()).slice(0, 600);
  throw Object.assign(new Error(`Drive said ${r.status}: ${body.slice(0, 200)}`), { drive: r.status, slow: r.status === 429 || /rateLimitExceeded/i.test(body) });
}
const driveList = (env, params) => driveGet(env, "", { includeItemsFromAllDrives: "true", ...params });
const driveMeta = (env, id, fields) => driveGet(env, `/${id}`, { fields });

// Drive answers 404 both for a deleted item and for one it will not show us.
function refusal(error) {
  if (/invalid_grant/.test(error.message)) return json({ error: "Google Drive is disconnected", code: "disconnected" }, 503);
  if (error.slow) return json({ error: "Google Drive is busy", code: "slow" }, 429);
  if (error.drive === 403 || error.drive === 404) return json({ error: "Google Drive does not show this folder", code: "access" }, 404);
  console.warn("library", error.message);
  return json({ error: "Google Drive did not answer", code: "drive" }, 502);
}

const owner = (f) => (f.ownedByMe === false ? cleanText(f.owners?.[0]?.displayName || "someone else", 80) : "");

function folderRow(f) {
  const row = { id: f.shortcutDetails?.targetId || f.id, name: cleanText(f.name || "Folder", 200), link: f.webViewLink || "" };
  if (f.mimeType === SHORTCUT) row.shortcut = true;
  if (owner(f)) row.owner = owner(f);
  if (f.mimeType === FOLDER && f.capabilities?.canListChildren === false) row.locked = true;
  return row;
}

function fileRow(f) {
  const img = f.imageMediaMetadata || {};
  const vid = f.videoMediaMetadata || {};
  let w = Number(img.width || vid.width) || 0;
  let h = Number(img.height || vid.height) || 0;
  if (Number(img.rotation) % 2 === 1) [w, h] = [h, w]; // turned a quarter: the picture is upright
  return {
    id: f.shortcutDetails?.targetId || f.id,
    name: cleanText(f.name || "file", 200),
    mime: cleanText(f.shortcutDetails?.targetMimeType || f.mimeType || "", 100),
    size: Number(f.size) || 0,
    at: Date.parse(f.modifiedTime) || 0,
    added: Date.parse(f.createdTime) || 0,
    rev: mediaRev(f),
    thumb: !!(f.hasThumbnail || f.shortcutDetails),
    in: f.parents?.[0] || "",
    w,
    h,
    dur: Number(vid.durationMillis) || 0,
    link: f.webViewLink || "",
  };
}

// Folders above this one, outermost first. `top` says where the walk ended.
async function trail(env, id, rootId, above = []) {
  if (above.length >= MAX_DEPTH) return { top: "drive", above };
  const meta = await driveMeta(env, id, "id,name,parents,ownedByMe").catch((error) => {
    if (error.drive === 404 || error.drive === 403) return null; // shared from a folder that is not
    throw error;
  });
  if (!meta) return { top: "shared", above };
  if (meta.id === rootId) return { top: "drive", above };
  const next = [{ id: meta.id, name: cleanText(meta.name || "Folder", 200) }, ...above];
  if (!meta.parents?.length) return { top: meta.ownedByMe ? "drive" : "shared", above: next };
  return trail(env, meta.parents[0], rootId, next);
}

async function folderHead(env, id) {
  if (id === "root") return { id, name: "My Drive", top: "drive", above: [] };
  const [root, meta] = await Promise.all([driveMeta(env, "root", "id"), driveMeta(env, id, "id,name,mimeType,parents,trashed,ownedByMe,owners(displayName),webViewLink")]);
  if (meta.mimeType !== FOLDER || meta.trashed) throw Object.assign(new Error("not an open folder"), { drive: 404 });
  if (meta.id === root.id) return { id: "root", name: "My Drive", top: "drive", above: [] };
  const { top, above } = meta.parents?.length ? await trail(env, meta.parents[0], root.id) : { top: meta.ownedByMe ? "drive" : "shared", above: [] };
  return { id, name: cleanText(meta.name || "Folder", 200), owner: owner(meta), link: meta.webViewLink || "", top, above };
}

// The app's own preview videos and pictures are not the owner's photos.
async function outsideAppFolders(env) {
  const ids = await Promise.all(["previews:folder", "share-previews:folder"].map((key) => env.KV.get(key)));
  return ids.filter((id) => id && validId(id)).map((id) => ` and not '${id}' in parents`).join("");
}

// Lists that are not one folder. Google warns against sorting a big Drive by
// createdTime, so these sort by modifiedTime.
const VIEWS = {
  shared: async () => ({ q: `sharedWithMe=true and mimeType='${FOLDER}'`, orderBy: "sharedWithMeTime desc" }),
  videos: async (env) => ({ q: `mimeType contains 'video/' and 'me' in owners${await outsideAppFolders(env)}`, orderBy: "modifiedTime desc" }),
  recent: async (env) => ({ q: `${MEDIA} and 'me' in owners and createdTime > '${new Date(Date.now() - WEEK_MS).toISOString()}'${await outsideAppFolders(env)}`, orderBy: "modifiedTime desc", pageSize: "24" }),
};

export async function libraryList(env, url) {
  const id = url.searchParams.get("folder") || "root";
  const cursor = (url.searchParams.get("cursor") || "").slice(0, 2000);
  if (!validId(id)) return json({ error: "unknown folder" }, 400);
  const view = Object.hasOwn(VIEWS, id) ? VIEWS[id] : null;
  try {
    const query = view ? await view(env) : { q: `'${id}' in parents`, orderBy: ORDER[url.searchParams.get("order")] || ORDER.name };
    const [page, folder] = await Promise.all([
      driveList(env, { pageSize: "200", ...query, q: `${query.q} and trashed=false`, fields: `nextPageToken,files(${FILE_FIELDS})`, ...(cursor ? { pageToken: cursor } : {}) }),
      view || cursor ? null : folderHead(env, id),
    ]);
    const isFolder = (f) => (f.shortcutDetails?.targetMimeType || f.mimeType) === FOLDER;
    const rows = page.files || [];
    return json({ ...(folder ? { folder } : {}), folders: rows.filter(isFolder).map(folderRow), files: rows.filter((f) => !isFolder(f)).map(fileRow), next: page.nextPageToken || "" });
  } catch (error) {
    return refusal(error);
  }
}

// What a folder card shows: how many items, and a picture. The page asks per
// card, so a folder of folders does not cost one request a call for each.
export async function libraryCard(env, url) {
  const id = url.searchParams.get("folder") || "";
  if (!validId(id)) return json({ error: "unknown folder" }, 400);
  try {
    const [page, meta] = await Promise.all([
      driveList(env, { q: `'${id}' in parents and trashed=false`, pageSize: "1000", fields: "nextPageToken,files(id,mimeType,hasThumbnail,md5Checksum,modifiedTime)" }),
      driveMeta(env, id, "trashed"),
    ]);
    if (meta.trashed) return json({ closed: true });
    const files = page.files || [];
    const cover = files.find((f) => f.hasThumbnail && /^image\//.test(f.mimeType)) || files.find((f) => f.hasThumbnail && /^video\//.test(f.mimeType));
    return json({ count: files.length, more: !!page.nextPageToken, ...(cover ? { cover: { id: cover.id, rev: mediaRev(cover) } } : {}) });
  } catch (error) {
    return error.drive === 403 && !error.slow || error.drive === 404 ? json({ closed: true }) : refusal(error);
  }
}

// The rail: who is signed in, how full Drive is, and the folders used last.
export async function libraryHome(env) {
  try {
    const [who, quota, page] = await Promise.all([
      ownerForGuests(env, false),
      driveQuota(env),
      driveList(env, { q: `'root' in parents and mimeType='${FOLDER}' and trashed=false`, orderBy: "recency desc", pageSize: "4", fields: "files(id,name)" }),
    ]);
    return json({ name: who.ownerName || "", photo: who.ownerPhoto || "", quota, folders: (page.files || []).map((f) => ({ id: f.id, name: cleanText(f.name || "Folder", 200) })) });
  } catch (error) {
    return refusal(error);
  }
}

// Pictures of files that may be in no share stay out of R2: the orphan sweep
// would only delete them again.
export function libraryThumb(request, env, ctx, [id, rev]) {
  if (!validId(id || "") || !/^[a-z0-9]{1,16}$/i.test(rev || "")) return json({ error: "picture not found" }, 404);
  return serveMedia(request, ctx, env, { fileId: id, variant: TIER_VARIANT.base, rev, store: false });
}

export function libraryApi(request, env, ctx, url) {
  if (request.method !== "GET") return json({ error: "not found" }, 404);
  if (!env.GOOGLE_CLIENT_ID) return json({ error: "Google Drive is not connected", code: "disconnected" }, 503);
  const p = url.pathname.slice("/api/library/".length);
  if (p === "list") return libraryList(env, url);
  if (p === "card") return libraryCard(env, url);
  if (p === "home") return libraryHome(env);
  if (p.startsWith("thumb/")) return libraryThumb(request, env, ctx, p.split("/").slice(1));
  return json({ error: "not found" }, 404);
}
