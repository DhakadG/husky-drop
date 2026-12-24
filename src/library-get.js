// Fetch a shoot (/library/get): somebody shared a Drive folder by link, and the owner picks what
// to take from it. The page walks the folders itself, one request each, so nothing is kept here.
import { driveList, driveMeta, FOLDER, refusal, SHORTCUT, validId } from "./library-drive.js";
import { libraryFile } from "./library-files.js";
import { json } from "./util.js";

const FIELDS = "id,name,size,mimeType,modifiedTime,md5Checksum,resourceKey,capabilities(canDownload,canCopy),shortcutDetails(targetId,targetMimeType,targetResourceKey)";
const GOOGLE = /^application\/vnd\.google-apps\./; // Docs and Sheets: there is no file to take

export const validKey = (key) => /^[\w-]{0,120}$/.test(key);
// Google asks for this second half of an older link with each request for the item.
export const keyOf = (id, key) => (key ? { [id]: key } : undefined);

// Names stay as they are in Drive: rclone has to find the files by them.
function row(f) {
  const key = f.resourceKey ? { key: f.resourceKey } : {};
  if (f.mimeType === FOLDER) return { id: f.id, name: f.name || "Folder", folder: true, ...key };
  return {
    id: f.id,
    name: f.name || "file",
    size: Number(f.size) || 0,
    mime: f.mimeType || "",
    at: Date.parse(f.modifiedTime) || 0,
    md5: f.md5Checksum || "",
    ...key,
    ...(GOOGLE.test(f.mimeType) ? { no: "google" } : f.capabilities?.canDownload === false && { no: "owner" }),
    ...(f.capabilities?.canCopy === false && { still: true }),
  };
}

// A shortcut has no size of its own, so Drive is asked for what it points to.
async function follow(env, f) {
  if (f.mimeType !== SHORTCUT) return row(f);
  const { targetId: id, targetResourceKey: key = "" } = f.shortcutDetails || {};
  const gone = { id: f.id, name: f.name || "file", size: 0, mime: "", at: 0, md5: "", no: "gone" };
  if (!validId(id || "")) return gone;
  const meta = await driveMeta(env, id, FIELDS, keyOf(id, key)).catch((error) => {
    if (error.slow || ![403, 404].includes(error.drive)) throw error;
    return null;
  });
  return meta ? { ...row({ resourceKey: key, ...meta }), name: f.name || meta.name } : gone;
}

// GET open?id=&key= : what the link leads to. Asked first, because Drive answers a folder that it
// does not show us with an empty list.
async function openLink(env, id, key) {
  const f = await driveMeta(env, id, `${FIELDS},trashed`, keyOf(id, key));
  return f.trashed ? json({ error: "this is in the trash", code: "access" }, 404) : json({ item: await follow(env, { resourceKey: key, ...f }) });
}

// GET list?id=&key=&cursor= : one page of one folder, every kind of file.
async function listFolder(env, id, key, cursor) {
  const page = await driveList(env, { q: `'${id}' in parents and trashed=false`, orderBy: "folder,name_natural", pageSize: "1000", fields: `nextPageToken,files(${FIELDS})`, ...(cursor && { pageToken: cursor }) }, keyOf(id, key));
  return json({ items: await Promise.all((page.files || []).map((f) => follow(env, f))), next: page.nextPageToken || "" });
}

// GET file/<id>?key= gives the bytes, with Range, so that a download goes on where it stopped.
export async function getShoot(request, env, ctx, [what, file], params) {
  const id = file || params.get("id") || "";
  const key = params.get("key") || "";
  if (!validId(id) || !validKey(key)) return json({ error: "this is not a Google Drive link", code: "link" }, 400);
  if (what === "file") return libraryFile(request, env, ctx, id, keyOf(id, key));
  try {
    if (what === "open") return await openLink(env, id, key);
    if (what === "list") return await listFolder(env, id, key, (params.get("cursor") || "").slice(0, 2000));
    return json({ error: "not found" }, 404);
  } catch (error) {
    return refusal(error);
  }
}
