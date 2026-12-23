// One file from Drive to an upload address of Google Photos, piece by piece, so a
// video of any length needs neither disk nor memory. Used by scripts/send-photos.mjs.
// The logs of a public repository are public: nothing here prints a name or an address.
import { GAIN_MAP_MARKERS } from "./image-decode.mjs";

const PIECE = 64 * 1024 * 1024;
const LARGE = 10e6;
const PIXELS = 16e6;
const WORTH = 0.8; // a smaller copy has to save at least a fifth
const WHOLE = [...GAIN_MAP_MARKERS, "MotionPhoto", "MicroVideo"]; // more than one still picture

const oops = (code) => Object.assign(new Error(code), { code });

// A large JPEG at 16 megapixels with its date, place and colours. Null: send it as it is.
export async function shrink(sharp, bytes) {
  if (WHOLE.some((mark) => bytes.includes(mark))) return null;
  const { width = 0, height = 0 } = await sharp(bytes).metadata();
  const scale = Math.min(1, Math.sqrt(PIXELS / (width * height || 1)));
  const { data, info } = await sharp(bytes).rotate().resize({ width: Math.round((width > height ? width : height) * scale), height: Math.round((width > height ? width : height) * scale), fit: "inside", withoutEnlargement: true })
    .keepMetadata().jpeg({ quality: 90, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer({ resolveWithObject: true });
  return info.width && data.length < bytes.length * WORTH ? data : null;
}

// `api(path, init)` asks the Worker. `count.n` adds up the requests to Google.
export function sender({ api, sharp, wait = (ms) => new Promise((r) => setTimeout(r, ms)), count = { n: 0 }, piece = PIECE }) {
  async function again(run, tries, pause, keepOn = () => true) {
    try {
      return await run();
    } catch (error) {
      if (tries <= 1 || !keepOn(error)) throw error;
      await wait(error.code === "busy" ? 35_000 : pause);
      return again(run, tries - 1, pause * 2, keepOn);
    }
  }

  const source = (id, from, to) => again(async () => {
    const r = await api(`/api/admin/images/source/${id}`, { headers: { range: `bytes=${from}-${to - 1}` } });
    const bytes = r.ok ? Buffer.from(await r.arrayBuffer()) : null;
    if (bytes?.length !== to - from) throw oops("source");
    return bytes;
  }, 4, 2000);

  const open = (id, size, mime) => again(async () => {
    count.n += 1;
    const r = await api(`/api/admin/photos/jobs/${id}/open`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ size, mime }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw oops(d.code || "upload");
    return d;
  }, 5, 5000);

  const post = async (url, headers, body) => {
    count.n += 1;
    const r = await fetch(url, { method: "POST", headers, body });
    if (!r.ok) throw oops("upload");
    return r;
  };

  // Where the upload stands: after a broken piece Google may have a part of it.
  async function reached(url) {
    const r = await post(url, { "x-goog-upload-command": "query" });
    if (r.headers.get("x-goog-upload-status") !== "active") throw oops("upload");
    return Number(r.headers.get("x-goog-upload-size-received")) || 0;
  }

  async function put(url, step, size, read, from = 0, broken = 0) {
    const to = Math.min(size, from + Math.max(step, Math.floor(piece / step) * step));
    const last = to === size;
    try {
      const r = await post(url, { "x-goog-upload-command": last ? "upload, finalize" : "upload", "x-goog-upload-offset": String(from) }, await read(from, to));
      if (last) return (await r.text()).trim();
    } catch (error) {
      if (error.code === "source" || broken >= 3) throw error;
      await wait(3000 * (broken + 1));
      return put(url, step, size, read, await reached(url), broken + 1);
    }
    return put(url, step, size, read, to, 0);
  }

  // The upload token of one file, or why there is none.
  async function send(job, f) {
    if (f.fail || f.item) return f;
    try {
      const jpeg = f.mime === "image/jpeg" && f.size >= LARGE;
      let bytes = jpeg ? await source(f.id, 0, f.size) : null;
      if (bytes && sharp) bytes = (await shrink(sharp, bytes).catch(() => null)) || bytes;
      const size = bytes ? bytes.length : f.size;
      const read = bytes ? async (from, to) => bytes.subarray(from, to) : (from, to) => source(f.id, from, to);
      const token = await again(async () => {
        const { url, step } = await open(job, size, f.mime);
        return put(url, step, size, read);
      }, 2, 5000, (error) => error.code === "upload");
      return token ? { ...f, token } : { ...f, fail: "upload" };
    } catch (error) {
      return { ...f, fail: /^[a-z]{1,20}$/.test(error.code || "") ? error.code : "upload" };
    }
  }
  return { send, again, count };
}
