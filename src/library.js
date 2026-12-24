// The owner's library (/library): any folder of the connected Drive, read
// live. Every route here sits behind isAdmin() in worker.js.
import { driveQuota } from "./drive.js";
import { startUpload } from "./library-upload.js";
import { driveList, driveMeta, FILE_FIELDS, fileRow, FOLDER, folderRow, MEDIA, owner, refusal, validId } from "./library-drive.js";
import { libraryFile, libraryInfo, libraryZip, libraryZipFile, trashFiles } from "./library-files.js";
import { listApart, setApart, trashCopies } from "./library-duplicates.js";
import { copyFiles, copyFolder } from "./library-copy.js";
import { getShoot } from "./library-get.js";
import { listDates, saveDates } from "./library-dates.js";
import { listFavourites, setFavourites } from "./library-favourites.js";
import { askWhich } from "./library-helium.js";
import { setHidden } from "./library-hidden.js";
import { listPeople, tagPeople } from "./library-people.js";
import { askForCopies, listCopies, playCopy } from "./library-videos.js";
import { addToAlbum, createAlbum } from "./share-album.js";
import { followDrive } from "./library-changes.js";
import { indexPage, indexStatus, readOn } from "./library-index.js";
import { mediaRev, serveMedia, TIER_VARIANT } from "./media-cache.js";
import { ownerForGuests } from "./settings.js";
import { cleanText, json } from "./util.js";

const ORDER = { name: "folder,name_natural", new: "folder,modifiedTime desc", old: "folder,modifiedTime", added: "folder,createdTime desc", size: "folder,quotaBytesUsed desc" };
const WEEK_MS = 7 * 86400_000;
const MAX_DEPTH = 24;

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
  const [root, meta] = await Promise.all([driveMeta(env, "root", "id"), driveMeta(env, id, "id,name,mimeType,parents,trashed,ownedByMe,owners(displayName),webViewLink,capabilities(canAddChildren)")]);
  if (meta.mimeType !== FOLDER || meta.trashed) throw Object.assign(new Error("not an open folder"), { drive: 404 });
  if (meta.id === root.id) return { id: "root", name: "My Drive", top: "drive", above: [] };
  const { top, above } = meta.parents?.length ? await trail(env, meta.parents[0], root.id) : { top: meta.ownedByMe ? "drive" : "shared", above: [] };
  return { id, name: cleanText(meta.name || "Folder", 200), owner: owner(meta), link: meta.webViewLink || "", canAdd: !!meta.capabilities?.canAddChildren, top, above };
}

// The app's own preview videos and pictures are not the owner's photos.
const appFolders = (env) => Promise.all(["previews:folder", "share-previews:folder"].map((key) => env.KV.get(key)));
async function outsideAppFolders(env) {
  return (await appFolders(env)).filter((id) => id && validId(id)).map((id) => ` and not '${id}' in parents`).join("");
}

// Lists that are not one folder. Google warns against sorting a big Drive by
// createdTime, so these sort by modifiedTime.
const VIEWS = {
  shared: async () => ({ q: `sharedWithMe=true and mimeType='${FOLDER}'`, orderBy: "sharedWithMeTime desc" }),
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
    const ours = await appFolders(env);
    const rows = (page.files || []).filter((f) => !ours.includes(f.id));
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

// `size` is "max" for the viewer.
// Pictures of files that may be in no share stay out of R2: the orphan sweep
// would only delete them again.
export function libraryThumb(request, env, ctx, [id, rev, size = "base"]) {
  if (!validId(id || "") || !/^[a-z0-9]{1,16}$/i.test(rev || "") || !["base", "max"].includes(size)) return json({ error: "picture not found" }, 404);
  return serveMedia(request, ctx, env, { fileId: id, variant: TIER_VARIANT[size], rev, store: false });
}

const LISTS = { people: listPeople, favourites: listFavourites, duplicates: listApart, videos: listCopies, dates: listDates };
function libraryItem(request, env, ctx, [kind, ...parts]) {
  if (Object.hasOwn(LISTS, kind)) return LISTS[kind](env);
  if (kind === "info") return libraryInfo(env, parts[0]);
  if (kind === "index") return indexPage(env, parts);
  if (kind === "file") return libraryFile(request, env, ctx, parts[0]);
  if (kind === "video") return playCopy(request, env, ctx, parts);
  if (kind === "zip") return libraryZipFile(env, parts[0]);
  if (kind === "thumb") return libraryThumb(request, env, ctx, parts);
  return json({ error: "not found" }, 404);
}

const POST = {
  duplicates: setApart,
  "duplicates/trash": trashCopies,
  "duplicates/ask": askWhich,
  index: (request, env) => readOn(env),
  "index/changes": (request, env, query) => followDrive(env, query.has("now")),
  trash: (request, env) => trashFiles(request, env, true),
  restore: (request, env) => trashFiles(request, env, false),
  zip: libraryZip,
  upload: startUpload,
  people: tagPeople,
  favourites: setFavourites,
  hidden: setHidden,
  videos: askForCopies,
  dates: saveDates,
  album: (request, env) => createAlbum(request, env).catch(refusal),
  "get/folder": copyFolder,
  "get/copy": copyFiles,
  "album/add": (request, env) => addToAlbum(request, env).catch(refusal),
};
function libraryPost(request, env, p, query) {
  return Object.hasOwn(POST, p) ? POST[p](request, env, query) : json({ error: "not found" }, 404);
}

export function libraryApi(request, env, ctx, url) {
  if (!env.GOOGLE_CLIENT_ID) return json({ error: "Google Drive is not connected", code: "disconnected" }, 503);
  const p = url.pathname.slice("/api/library/".length);
  if (request.method === "POST") return libraryPost(request, env, p, url.searchParams);
  if (request.method !== "GET") return json({ error: "not found" }, 404);
  if (p === "list") return libraryList(env, url);
  if (p === "card") return libraryCard(env, url);
  if (p === "home") return libraryHome(env);
  if (p === "index") return indexStatus(env);
  if (p.startsWith("get/")) return getShoot(request, env, ctx, p.slice(4).split("/"), url.searchParams);
  return libraryItem(request, env, ctx, p.split("/"));
}
