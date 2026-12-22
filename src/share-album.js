// An album is a Drive folder of shortcuts: photos picked in the library, which
// stay where they are. Only folders that carry our mark have their shortcuts
// followed. In any other shared folder a shortcut stays hidden, because it can
// point to something the owner never meant to share.
import { accessToken, driveCreateFolder, driveEnsureFolder, driveFileMeta, driveFileMetaCached, driveListFolder } from "./drive.js";
import { driveList, driveMeta, driveTrash } from "./library-drive.js";
import { cleanText, json } from "./util.js";

const FOLDER = "application/vnd.google-apps.folder";
const SHORTCUT = "application/vnd.google-apps.shortcut";
const ALBUMS_FOLDER = "Arukura albums";
const ADD_AT_ONCE = 20;
// A shortcut tells nothing about its photo, so each one costs a request more.
export const ALBUM_PAGE = 20;

export const isAlbum = (meta) => meta?.appProperties?.arukuraAlbum === "1";
const validId = (id) => typeof id === "string" && /^[\w-]{1,120}$/.test(id);

// One page of a shared folder, with the photos themselves in place of an
// album's shortcuts. `strict` fails the page when Drive does not answer for a
// photo: the index must not take that for a photo that is gone.
export async function listShareFolder(env, albumIds, id, pageToken, { strict = false, ...options } = {}) {
  if (!albumIds?.includes(id)) return driveListFolder(env, id, pageToken, options);
  const page = await driveListFolder(env, id, pageToken, { ...options, pageSize: ALBUM_PAGE });
  const describe = strict ? (target) => driveFileMeta(env, target, { strict }) : (target) => driveFileMetaCached(env, target);
  const files = await Promise.all((page.files || []).map((f) => {
    if (f.mimeType !== SHORTCUT) return f;
    // "Date added" is the day it came into the album, as Drive sorts the pages.
    return f.shortcutDetails?.targetMimeType === FOLDER ? null : describe(f.shortcutDetails?.targetId).then((meta) => meta && { ...meta, createdTime: f.createdTime || meta.createdTime });
  }));
  return { ...page, files: files.filter((f) => f?.id && !f.trashed && f.mimeType !== SHORTCUT) };
}

// What the share form and the drop form ask about each folder.
export async function describeRoots(env, folderIds, mode) {
  if (!env.GOOGLE_CLIENT_ID) return { names: folderIds, albumIds: [] };
  const metas = await Promise.all(folderIds.map((id) => driveFileMeta(env, id)));
  const missing = metas.findIndex((meta) => !meta);
  if (missing >= 0) return { error: `folder ${folderIds[missing]} was not found in Drive` };
  const wrong = metas.findIndex((meta) => meta.mimeType !== FOLDER);
  if (wrong >= 0) return { error: `${metas[wrong].name || folderIds[wrong]} is not a folder` };
  const albumIds = folderIds.filter((_, i) => isAlbum(metas[i]));
  if (albumIds.length && mode === "redirect") return { error: "an album can only be shared as a gallery" }; // Drive would show the shortcuts, not the photos
  return { names: metas.map((meta, i) => meta.name || folderIds[i]), albumIds };
}

// ---- Making one: the folder, then the photos in small groups, then the share ----

export async function createAlbum(request, env) {
  const body = await request.json().catch(() => ({}));
  const name = cleanText(body.name || "", 80);
  if (!name) return json({ error: "give the album a name" }, 400);
  const home = await driveEnsureFolder(env, ALBUMS_FOLDER, env.DRIVE_PARENT_ID || undefined);
  const made = await driveCreateFolder(env, name, home.id, { arukuraAlbum: "1" });
  return json({ folder: made.id });
}

const shortcutsTo = async (env, id) => (await driveList(env, { q: `shortcutDetails.targetId='${id}' and trashed=false`, fields: "files(id,name,parents)", pageSize: "1000" })).files || [];
export const foldersShowing = async (env, id) => new Set((await shortcutsTo(env, id)).map((s) => s.parents?.[0]));

// Before `copy` goes to the trash: each album that shows it gets `keep` in its place.
// Shortcuts that the owner made elsewhere in Drive are left alone. `has` is the
// folders that show `keep` already. One shortcut after the other, so that an album
// with two of the copies gets the kept one once.
export async function switchInAlbums(env, copy, keep, has) {
  await switchNext(env, await shortcutsTo(env, copy.id), keep, has);
}

async function switchNext(env, [shortcut, ...rest], keep, has) {
  if (!shortcut) return;
  const album = shortcut.parents?.[0];
  if (album && isAlbum(await driveMeta(env, album, "appProperties"))) {
    if (!has.has(album) && !(await addShortcut(env, await accessToken(env), album, { id: keep.id, name: shortcut.name }))) throw new Error("an album did not take the kept copy");
    has.add(album);
    await driveTrash(env, shortcut.id, true);
  }
  return switchNext(env, rest, keep, has);
}

async function addShortcut(env, tok, folder, { id, name }) {
  const r = await fetch("https://www.googleapis.com/drive/v3/files?fields=id&supportsAllDrives=true", {
    method: "POST",
    headers: { authorization: `Bearer ${tok}`, "content-type": "application/json" },
    body: JSON.stringify({ name: cleanText(name || "", 200) || "Photo", mimeType: SHORTCUT, parents: [folder], shortcutDetails: { targetId: id } }),
  });
  if (!r.ok) console.warn("album shortcut", r.status, (await r.text()).slice(0, 200));
  return r.ok;
}

export async function addToAlbum(request, env) {
  const body = await request.json().catch(() => ({}));
  const files = (Array.isArray(body.files) ? body.files : []).filter((f) => validId(f?.id));
  if (!files.length || files.length > ADD_AT_ONCE) return json({ error: `name 1 to ${ADD_AT_ONCE} files` }, 400);
  if (!validId(body.folder) || !isAlbum(await driveFileMeta(env, body.folder))) return json({ error: "this is not an album" }, 400);
  const tok = await accessToken(env);
  // A page that did not hear our answer sends the same photos again.
  const there = await driveList(env, { q: `'${body.folder}' in parents and trashed=false and (${files.map((f) => `shortcutDetails.targetId='${f.id}'`).join(" or ")})`, fields: "files(shortcutDetails(targetId))", pageSize: "1000" });
  const has = new Set((there.files || []).map((f) => f.shortcutDetails?.targetId));
  const added = await Promise.all(files.map((f) => has.has(f.id) || addShortcut(env, tok, body.folder, f).catch(() => false)));
  return json({ failed: files.filter((_, i) => !added[i]).map((f) => f.id) });
}
