// What the owner does with files in the library: trash, undo, download.
import { driveMeta, driveTrash, FOLDER, refusal, validId } from "./library-drive.js";
import { noteGone } from "./library-index.js";
import { fileInfo, inlineAllowed, streamDriveFile } from "./share-media.js";
import { zipResponse } from "./share-zip.js";
import { cleanText, json, sanitizeFilename } from "./util.js";

const TRASH_AT_ONCE = 20; // two requests to Drive for each file
const ZIP_MAX = 1000;
const ZIP_TTL = 600;
const FILE_FIELDS = "id,name,size,mimeType,modifiedTime,ownedByMe";

// Checked here for each file, whatever the page believes: only the owner's own files.
async function trashOne(env, id, trashed) {
  try {
    const meta = await driveMeta(env, id, "mimeType,ownedByMe");
    if (meta.mimeType === FOLDER) return { id, why: "folder" };
    if (!meta.ownedByMe) return { id, why: "owner" };
    await driveTrash(env, id, trashed);
    return { id };
  } catch (error) {
    if (error.drive === 404) return { id, why: "access" };
    console.warn("library trash", error.message);
    return { id, why: error.slow ? "slow" : "drive" };
  }
}

export async function trashFiles(request, env, trashed) {
  const body = await request.json().catch(() => ({}));
  const ids = [...new Set(Array.isArray(body.ids) ? body.ids : [])].filter((id) => typeof id === "string" && validId(id));
  if (!ids.length || ids.length > TRASH_AT_ONCE) return json({ error: `name 1 to ${TRASH_AT_ONCE} files` }, 400);
  const results = await Promise.all(ids.map((id) => trashOne(env, id, trashed)));
  const done = results.filter((r) => !r.why).map((r) => r.id);
  // Drive has moved the files whatever happens here. At worst search lists them until the next read.
  if (done.length) await noteGone(env, done, trashed).catch((error) => console.warn("The library index was not told.", error.message));
  return json({ done, failed: results.filter((r) => r.why) });
}

export async function libraryFile(request, env, ctx, id) {
  if (!validId(id || "")) return json({ error: "not found" }, 404);
  try {
    const meta = await driveMeta(env, id, FILE_FIELDS);
    if (/^application\/vnd\.google-apps\./.test(meta.mimeType)) return json({ error: "this has no file to download" }, 404);
    const inline = new URL(request.url).searchParams.get("inline") === "1" && inlineAllowed(meta.mimeType);
    const answer = await streamDriveFile(request, env, ctx, meta, { inline });
    // Only the owner may see it, so no cache between us may keep it.
    if (inline) answer.headers.set("cache-control", "private, max-age=86400");
    return answer;
  } catch (error) {
    return refusal(error);
  }
}

// The owner sees all of it, the place included.
export async function libraryInfo(env, id) {
  if (!validId(id || "")) return json({ error: "not found" }, 404);
  try {
    const info = await fileInfo(env, id);
    return info ? json(info) : json({ error: "file not found" }, 404);
  } catch (error) {
    return refusal(error);
  }
}

// The page names the files, then follows a link: a link is what the browser
// saves as it arrives, and it cannot carry a thousand file ids.
export async function libraryZip(request, env) {
  const body = await request.json().catch(() => ({}));
  const files = (Array.isArray(body.files) ? body.files : []).filter((f) => typeof f?.id === "string" && validId(f.id)).map((f) => ({ fileId: f.id, name: sanitizeFilename(cleanText(f.name || "", 200) || `${f.id}.bin`), size: Math.max(0, Number(f.size) || 0) }));
  if (!files.length || files.length > ZIP_MAX) return json({ error: `name 1 to ${ZIP_MAX} files` }, 400);
  const ticket = crypto.randomUUID();
  await env.KV.put(`libzip:${ticket}`, JSON.stringify({ name: `${sanitizeFilename(cleanText(body.name || "", 80)) || "Library"}.zip`, files }), { expirationTtl: ZIP_TTL });
  return json({ url: `/api/library/zip/${ticket}` });
}

export async function libraryZipFile(env, ticket) {
  const saved = /^[0-9a-f-]{36}$/.test(ticket) ? await env.KV.get(`libzip:${ticket}`, "json") : null;
  return saved ? zipResponse(env, saved.files, saved.name) : json({ error: "this download link is over" }, 404);
}
