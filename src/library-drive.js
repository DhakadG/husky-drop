// What the owner's library asks of Google Drive, and the rows it makes of the answers.
import { accessToken } from "./drive.js";
import { mediaRev } from "./media-cache.js";
import { cleanText, json } from "./util.js";

export const FOLDER = "application/vnd.google-apps.folder";
export const SHORTCUT = "application/vnd.google-apps.shortcut";
export const FILE_FIELDS =
  "id,name,size,mimeType,parents,createdTime,modifiedTime,hasThumbnail,md5Checksum,webViewLink,ownedByMe,owners(displayName)," +
  "capabilities(canListChildren),shortcutDetails(targetId,targetMimeType)," +
  "imageMediaMetadata(width,height,rotation,time),videoMediaMetadata(width,height,durationMillis)";
export const MEDIA = "(mimeType contains 'image/' or mimeType contains 'video/')";
export const validId = (id) => /^[\w-]{1,120}$/.test(id);

// `keys` ({ id: key }) opens items behind an older link, which has a resource key.
async function driveGet(env, path, params, keys = {}) {
  const tok = await accessToken(env);
  const r = await fetch(`https://www.googleapis.com/drive/v3${path}?${new URLSearchParams({ supportsAllDrives: "true", ...params })}`, { headers: { authorization: `Bearer ${tok}`, ...keyHeader(keys) } });
  if (r.ok) return r.json();
  throw driveError(r.status, await r.text());
}
export const keyHeader = (keys = {}) => (Object.keys(keys).length ? { "x-goog-drive-resource-keys": Object.entries(keys).map((pair) => pair.join("/")).join(",") } : {});
const driveError = (status, body) => Object.assign(new Error(`Drive said ${status}: ${body.slice(0, 200)}`), { drive: status, slow: status === 429 || /rateLimitExceeded/i.test(body.slice(0, 600)) });
export const driveList = (env, params, keys) => driveGet(env, "/files", { includeItemsFromAllDrives: "true", ...params }, keys);
export const driveMeta = (env, id, fields, keys) => driveGet(env, `/files/${id}`, { fields }, keys);
export const driveChanges = (env, path = "", params = {}) => driveGet(env, `/changes${path}`, params);

export async function driveTrash(env, id, trashed) {
  const tok = await accessToken(env);
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}?supportsAllDrives=true`, { method: "PATCH", headers: { authorization: `Bearer ${tok}`, "content-type": "application/json" }, body: JSON.stringify({ trashed }) });
  if (!r.ok) throw driveError(r.status, await r.text());
}

// Drive answers 404 both for a deleted item and for one it will not show us.
export function refusal(error) {
  if (/invalid_grant/.test(error.message)) return json({ error: "Google Drive is disconnected", code: "disconnected" }, 503);
  if (error.slow) return json({ error: "Google Drive is busy", code: "slow" }, 429);
  if (error.drive === 403 || error.drive === 404) return json({ error: "Google Drive does not show this folder", code: "access" }, 404);
  console.warn("library", error.message);
  return json({ error: "Google Drive did not answer", code: "drive" }, 502);
}

export const owner = (f) => (f.ownedByMe === false ? cleanText(f.owners?.[0]?.displayName || "someone else", 80) : "");

export function folderRow(f) {
  const row = { id: f.shortcutDetails?.targetId || f.id, name: cleanText(f.name || "Folder", 200), link: f.webViewLink || "" };
  if (f.mimeType === SHORTCUT) row.shortcut = true;
  if (owner(f)) row.owner = owner(f);
  if (f.mimeType === FOLDER && f.capabilities?.canListChildren === false) row.locked = true;
  return row;
}

// The camera's clock has no time zone, so this is the time on that clock, as if in UTC.
export function takenAt(time) {
  const m = /^(\d{4})[:-](\d\d)[:-](\d\d)[ T](\d\d):(\d\d)(?::(\d\d))?/.exec(time || "");
  const at = m ? Date.UTC(m[1], m[2] - 1, m[3], m[4], m[5], m[6] || 0) : 0;
  return at > 0 ? at : 0; // a camera with an empty clock writes 0000:00:00
}

export function fileRow(f) {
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
    taken: takenAt(img.time),
    rev: mediaRev(f),
    thumb: !!(f.hasThumbnail || f.shortcutDetails),
    in: f.parents?.[0] || "",
    w,
    h,
    dur: Number(vid.durationMillis) || 0,
    link: f.webViewLink || "",
    mine: f.ownedByMe === false ? 0 : 1,
    ...(f.shortcutDetails && { self: f.id }), // `id` is the file it points to; the trash must take the shortcut
  };
}
