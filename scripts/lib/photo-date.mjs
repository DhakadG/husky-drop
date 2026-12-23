// Fills in the date or the camera of a photo with exiftool. The picture itself is not touched:
// its data is compared before and after, for each photo. Used by scripts/write-dates.mjs and
// scripts/send-photos.mjs; proved on real tools by scripts/photo-date-proof.mjs.
import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { GAIN_MAP_MARKERS } from "./image-decode.mjs";

const run = promisify(execFile);
const ENDING = { "image/jpeg": "jpg", "image/png": "png", "image/tiff": "tif", "image/heic": "heic", "image/heif": "heif" };
const WHOLE = [...GAIN_MAP_MARKERS, "MotionPhoto", "MicroVideo"]; // parts after the picture, found by their place
const oops = (code) => Object.assign(new Error(code), { code });
const has = (value) => value !== undefined && /[1-9a-z]/i.test(String(value)); // "0000:00:00 00:00:00" is an empty clock

async function facts(path) {
  const { stdout } = await run("exiftool", ["-j", "-api", "requestTags=ImageDataHash", "-ImageDataHash", "-DateTimeOriginal", "-Make", "-Model", "-Orientation", "-ImageSize", "-ICC_Profile:ProfileDescription", path], { maxBuffer: 4e6 });
  return JSON.parse(stdout)[0];
}
const PICTURE = ["ImageDataHash", "Orientation", "ImageSize", "ProfileDescription"];

// `set`: { taken: "2026-09-14T18:20:11", make, model }. Only what the photo misses is written.
// Throws { code }: "type", "special", "nothing" when there is nothing to fill in, "write", or "picture".
export async function stampPhoto(bytes, { taken = "", make = "", model = "" }, mime) {
  if (!Object.hasOwn(ENDING, mime)) throw oops("type");
  if (WHOLE.some((mark) => bytes.includes(mark))) throw oops("special");
  const dir = await mkdtemp(join(tmpdir(), "date-"));
  const [from, to] = ["from", "to"].map((name) => join(dir, `${name}.${ENDING[mime]}`));
  try {
    await writeFile(from, bytes);
    const was = await facts(from).catch(() => { throw oops("write"); });
    const clock = taken.replaceAll("-", ":").replace("T", " ");
    const add = [
      ...(clock && !has(was.DateTimeOriginal) ? [`-EXIF:DateTimeOriginal=${clock}`, `-EXIF:CreateDate=${clock}`] : []),
      ...(make && !has(was.Make) ? [`-EXIF:Make=${make}`] : []),
      ...(model && !has(was.Model) ? [`-EXIF:Model=${model}`] : []),
    ];
    if (!add.length) throw oops("nothing");
    await run("exiftool", ["-q", "-q", ...add, "-o", to, from]).catch(() => { throw oops("write"); });
    const now = await facts(to).catch(() => { throw oops("write"); });
    if (!now.ImageDataHash || PICTURE.some((tag) => now[tag] !== was[tag])) throw oops("picture");
    if (clock && !has(was.DateTimeOriginal) && now.DateTimeOriginal !== clock) throw oops("write");
    return await readFile(to);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
