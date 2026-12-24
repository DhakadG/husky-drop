// The owner sends photos and videos into a folder of the library. No link, so no guest, no record and no mail.
import { refusal, validId } from "./library-drive.js";
import { openUpload } from "./drive-upload.js";
import { json, sanitizeFilename } from "./util.js";

// The date a file had on the owner's disk. Without it a video would sit on the day it was sent.
const madeAt = (ms) => (Number.isFinite(ms) && ms > 0 && ms <= Date.now() ? { modifiedTime: new Date(ms).toISOString() } : {});

export async function startUpload(request, env) {
  const { folder, name, size, mime, made, pageOrigin } = await request.json().catch(() => ({}));
  if (typeof folder !== "string" || !validId(folder) || typeof name !== "string" || !name || !Number.isFinite(size) || size <= 0) return json({ error: "folder, name and size are required" }, 400);
  if (!/^(image|video)\/[\w.+-]{1,80}$/.test(mime || "")) return json({ error: "only photos and videos", code: "type" }, 415);
  try {
    const file = { name: sanitizeFilename(name), parents: [folder], mimeType: mime, ...madeAt(made) };
    return json({ sessionUri: await openUpload(env, request, { origin: pageOrigin, size, mime, file }) });
  } catch (error) {
    return error.full ? json({ error: "Google Drive is full", code: "full" }, 507) : refusal(error);
  }
}
