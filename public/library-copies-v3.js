// Our own copies of the videos in the library: they play in every browser, and
// they have a picture and a length where Google Drive made none for the original.
import { api } from "./admin-api-v3.js";
import { isVideo } from "./library-data-v3.js";

let known = null; // the answer, once
const NONE = { copies: {}, failed: [], asked: [] };
const read = () => (known ??= api("/api/library/videos").catch((error) => {
  console.warn("The list of video copies did not load.", error.message);
  known = null;
  return NONE;
}));

// Adds what the copy knows to the rows. `rev` is how the server names a copy (previewFields in src/previews.js).
export function join(files, { copies, failed, asked }) {
  const [lost, waits] = [new Set(failed), new Set(asked)];
  for (const f of files.filter(isVideo)) {
    const [copy, ms, w, h, rough] = copies[f.id] || [];
    if (!copy) {
      Object.assign(f, { copy: "", wait: waits.has(f.id), lost: lost.has(f.id) });
      continue;
    }
    f.copy = copy.replace(/[^a-z0-9]/gi, "").slice(0, 16);
    f.pic = `${encodeURIComponent(copy)}/${f.copy}`;
    f.dur ||= ms;
    f.rough = !!rough;
    if (!f.w || !f.h) Object.assign(f, { w, h });
  }
  return files;
}

export const withCopies = async (files) => join(files, await read());

// The nightly run makes copies only for shared albums. The owner asks for the others.
export async function makeCopies(files) {
  const answer = await api("/api/library/videos", "POST", { files: files.slice(0, 500).map(({ id, name, size, mime }) => ({ id, name, size, mime })) });
  known = null;
  for (const f of files.slice(0, 500)) Object.assign(f, { wait: true, lost: false });
  return answer;
}
