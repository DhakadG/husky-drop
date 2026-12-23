// One file from Drive to an upload address of Google Photos, piece by piece, so a
// video of any length needs neither disk nor memory. Used by scripts/send-photos.mjs.
// The logs of a public repository are public: nothing here prints a name or an address.
import { GAIN_MAP_MARKERS } from "./image-decode.mjs";

const PIECE = 64 * 1024 * 1024;
const LARGE = 10e6;
const PIXELS = 16e6;
const WORTH = 0.8; // a smaller copy has to save at least a fifth
const WHOLE = [...GAIN_MAP_MARKERS, "MotionPhoto", "MicroVideo"]; // more than one still picture

const oops = (code, status = 0) => Object.assign(new Error(code), { code, status });

// A large JPEG at 16 megapixels with its date, place and colours. Null: send it as it is.
export async function shrink(sharp, bytes) {
  if (WHOLE.some((mark) => bytes.includes(mark))) return null;
  const { width = 0, height = 0 } = await sharp(bytes).metadata();
  const scale = Math.min(1, Math.sqrt(PIXELS / (width * height || 1)));
  const { data, info } = await sharp(bytes).rotate().resize({ width: Math.round((width > height ? width : height) * scale), height: Math.round((width > height ? width : height) * scale), fit: "inside", withoutEnlargement: true })
    .keepMetadata().jpeg({ quality: 90, mozjpeg: true, chromaSubsampling: "4:4:4" }).toBuffer({ resolveWithObject: true });
  return info.width && data.length < bytes.length * WORTH ? data : null;
}

// ---- One upload. `x`: { api, sharp, stamp, wait, count, piece, say } ----

async function again(x, run, { tries, pause, keepOn = () => true }) {
  try {
    return await run();
  } catch (error) {
    if (tries <= 1 || !keepOn(error)) throw error;
    await x.wait(error.code === "busy" ? 35_000 : pause);
    return again(x, run, { tries: tries - 1, pause: pause * 2, keepOn });
  }
}

const source = (x, id, from, to) => again(x, async () => {
  const r = await x.api(`/api/admin/images/source/${id}`, { headers: { range: `bytes=${from}-${to - 1}` } });
  const bytes = r.ok ? Buffer.from(await r.arrayBuffer()) : null;
  if (bytes?.length !== to - from) throw oops("source", r.status);
  return bytes;
}, { tries: 4, pause: 2000 });

const open = (x, job, size, mime) => again(x, async () => {
  x.count.n += 1;
  const r = await x.api(`/api/admin/photos/jobs/${job}/open`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ size, mime, run: x.count.run, asks: x.count.n }) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw oops(d.code || "upload", d.google || r.status);
  return d;
}, { tries: 5, pause: 5000, keepOn: (error) => !["stopped", "day"].includes(error.code) });

async function post(x, url, headers, body) {
  x.count.n += 1;
  const r = await fetch(url, { method: "POST", headers, body });
  if (!r.ok) throw oops(r.status === 429 ? "busy" : "upload", r.status);
  return r;
}

// Where the upload stands: after a broken piece Google may have a part of it.
async function reached(x, url) {
  const r = await post(x, url, { "x-goog-upload-command": "query" });
  if (r.headers.get("x-goog-upload-status") !== "active") throw oops("upload");
  return Number(r.headers.get("x-goog-upload-size-received")) || 0;
}

// `up`: { url, step, size, read }
async function put(x, up, from = 0, broken = 0) {
  const to = Math.min(up.size, from + Math.max(up.step, Math.floor(x.piece / up.step) * up.step));
  const last = to === up.size;
  try {
    const r = await post(x, up.url, { "x-goog-upload-command": last ? "upload, finalize" : "upload", "x-goog-upload-offset": String(from) }, await up.read(from, to));
    if (last) return (await r.text()).trim();
  } catch (error) {
    if (error.code === "source" || broken >= 3) throw error;
    await x.wait(3000 * (broken + 1));
    return put(x, up, await reached(x, up.url), broken + 1);
  }
  return put(x, up, to);
}

// What the owner filled in for a photo that Arukura may not change in Drive goes into the copy that is sent.
async function filled(x, f) {
  const whole = await source(x, f.id, 0, f.size);
  if (!f.set) return whole;
  return x.stamp(whole, f.set, f.mime).catch((error) => {
    if (error.code === "nothing") return whole;
    throw oops("date");
  });
}

// A large JPEG is held in memory and made smaller. Everything else is read piece by piece.
async function content(x, f) {
  if (!f.set && (f.mime !== "image/jpeg" || f.size < LARGE)) return { size: f.size, read: (from, to) => source(x, f.id, from, to) };
  const whole = await filled(x, f);
  const small = x.sharp && f.mime === "image/jpeg" && f.size >= LARGE;
  const bytes = (small && (await shrink(x.sharp, whole).catch(() => null))) || whole;
  return { size: bytes.length, read: async (from, to) => bytes.subarray(from, to) };
}

// These end the run: the file itself is fine.
const JOB = ["stopped", "day", "busy", "permission", "off", "expired"];

// The file with its upload token, or with why there is none.
async function send(x, job, f) {
  if (f.fail || f.item) return f;
  try {
    const { size, read } = await content(x, f);
    const token = await again(x, async () => put(x, { ...(await open(x, job, size, f.mime)), size, read }), { tries: 2, pause: 5000, keepOn: (error) => ["upload", "busy"].includes(error.code) });
    if (!token) throw oops("upload");
    return { ...f, token };
  } catch (error) {
    if (JOB.includes(error.code)) throw error;
    const fail = /^[a-z]{1,20}$/.test(error.code || "") ? error.code : "upload";
    x.say(`a file failed: ${fail} ${error.status || ""}`);
    return { ...f, fail };
  }
}

// `api(path, init)` asks the Worker. `count.n` adds up the requests to Google of this `count.run`.
export function sender({ api, sharp, stamp, wait = (ms) => new Promise((r) => setTimeout(r, ms)), piece = PIECE, say = console.log, run = crypto.randomUUID() }) {
  const x = { api, sharp, stamp, wait, piece, say, count: { n: 0, run } };
  return { count: x.count, send: (job, f) => send(x, job, f), again: (run, how) => again(x, run, how) };
}
