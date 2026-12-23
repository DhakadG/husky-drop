// Proves on real tools that stampPhoto() fills in a date and changes nothing of the picture.
// Needs exiftool, heif-enc, heif-convert and sharp, so it runs in photo-date-proof.yml and not in `npm test`.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import sharp from "sharp";
import { stampPhoto } from "./lib/photo-date.mjs";

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "proof-"));
const at = (name) => path.join(dir, name);
const tool = (name, ...args) => execFileSync(name, args, { encoding: "utf8" });
const told = (file) => JSON.parse(tool("exiftool", "-j", "-G1", file))[0];
console.log(`exiftool ${tool("exiftool", "-ver").trim()}`);

const noise = Buffer.from(Array.from({ length: 320 * 200 * 3 }, (_, i) => (i * 7919 + (i >> 5) * 31) % 256));
const picture = () => sharp(noise, { raw: { width: 320, height: 200, channels: 3 } });
await picture().withIccProfile("p3").jpeg({ quality: 90 }).toFile(at("plain.jpg"));
await picture().png().toFile(at("plain.png"));
await picture().tiff({ compression: "lzw" }).toFile(at("plain.tif"));
tool("heif-enc", "-q", "80", "-o", at("plain.heic"), at("plain.png"));
fs.copyFileSync(at("plain.jpg"), at("turned.jpg"));
tool("exiftool", "-q", "-overwrite_original", "-n", "-Orientation=6", "-Make=Old Maker", "-GPSLatitude=32.2", "-GPSLatitudeRef=N", "-UserComment=stays", at("turned.jpg"));
fs.copyFileSync(at("plain.jpg"), at("blank.jpg"));
tool("exiftool", "-q", "-overwrite_original", "-DateTimeOriginal#=0000:00:00 00:00:00", at("blank.jpg"));

async function pixels(file) {
  if (!file.endsWith(".heic")) return sharp(file).raw().toBuffer();
  tool("heif-convert", file, `${file}.png`);
  return sharp(`${file}.png`).raw().toBuffer();
}

const set = { taken: "2026-09-14T18:20:11", make: "Husky Labs", model: "Fixture Camera" };
const MIME = { jpg: "image/jpeg", png: "image/png", tif: "image/tiff", heic: "image/heic" };
async function prove(name) {
  const bytes = fs.readFileSync(at(name));
  const out = await stampPhoto(bytes, set, MIME[name.split(".")[1]]);
  const file = at(`out-${name}`);
  fs.writeFileSync(file, out);
  const now = JSON.parse(tool("exiftool", "-j", "-DateTimeOriginal", "-CreateDate", "-Make", "-Model", file))[0];
  assert.equal(now.DateTimeOriginal, "2026:09:14 18:20:11", name);
  assert.equal(now.CreateDate, "2026:09:14 18:20:11", name);
  assert.equal(now.Model, "Fixture Camera", name);
  assert.ok((await pixels(at(name))).equals(await pixels(file)), `${name}: every pixel is the same`);
  assert.equal(tool("exiftool", "-validate", "-warning", "-s3", file).includes("Error"), false, `${name} is still a right file`);
  console.log(`${name}: ok, ${out.length - bytes.length} bytes more`);
}
await Promise.all(["plain.jpg", "plain.png", "plain.tif", "plain.heic", "turned.jpg", "blank.jpg"].map(prove));

const was = told(at("turned.jpg"));
const now = told(at("out-turned.jpg"));
for (const tag of ["IFD0:Orientation", "IFD0:Make", "GPS:GPSLatitude", "ExifIFD:UserComment"]) assert.ok(was[tag] && now[tag] === was[tag], `${tag} stays`);
assert.equal(told(at("out-plain.jpg"))["ICC_Profile:ProfileDescription"], told(at("plain.jpg"))["ICC_Profile:ProfileDescription"], "the colours stay");

const why = (bytes, mime, what = set) => stampPhoto(bytes, what, mime).then(() => "written", (error) => error.code);
assert.equal(await why(fs.readFileSync(at("out-plain.jpg")), "image/jpeg"), "nothing", "a date that is there is never replaced");
assert.equal(await why(Buffer.from("not a photo"), "image/jpeg"), "write");
assert.equal(await why(fs.readFileSync(at("plain.jpg")), "image/webp"), "type");
assert.equal(await why(Buffer.concat([fs.readFileSync(at("plain.jpg")), Buffer.from("MotionPhoto")]), "image/jpeg"), "special");
console.log("photo-date-proof: ok");
