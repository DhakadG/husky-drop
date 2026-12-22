// Our own copies of videos (previews.js), for the owner's library.
import { validId } from "./library-drive.js";
import { parseMediaRange, serveMedia } from "./media-cache.js";
import { askForPreviews, fileState, isRough, previewIndex } from "./previews.js";
import { cleanText, json } from "./util.js";

const AT_ONCE = 500;

// All of them in one answer: a folder, the timeline and search need the same list.
// `copies` is {original: [copy, length in ms, width, height, 1 while the copy is of the old, rough kind]}.
export async function listCopies(env) {
  const index = await previewIndex(env);
  const copies = Object.fromEntries(Object.entries(index.files).map(([id, c]) => [id, [c.id, c.ms || 0, c.w || 0, c.h || 0, ...(isRough(c) ? [1] : [])]]));
  const failed = Object.keys(index.failed).filter((id) => fileState(index, id) === "failed");
  return json({ copies, failed, asked: index.asked.map((f) => f.id) });
}

export async function askForCopies(request, env) {
  const body = await request.json().catch(() => ({}));
  const files = (Array.isArray(body.files) ? body.files : [])
    .filter((f) => typeof f?.id === "string" && validId(f.id) && /^video\//.test(f.mime))
    .map((f) => ({ id: f.id, name: cleanText(f.name || "video", 200), size: Math.max(0, Number(f.size) || 0), mime: cleanText(f.mime, 100) }));
  if (!files.length || files.length > AT_ONCE) return json({ error: `name 1 to ${AT_ONCE} videos` }, 400);
  return json(await askForPreviews(env, files), 202);
}

// `rev` names the copy, so the browser may keep what it has until another copy is made.
export function playCopy(request, env, ctx, [id, rev]) {
  if (!validId(id || "") || !/^[a-z0-9]{1,16}$/i.test(rev || "")) return json({ error: "video not found" }, 404);
  return serveMedia(request, ctx, env, { fileId: id, variant: "video-720", rev, range: parseMediaRange(request.headers.get("range")) });
}
