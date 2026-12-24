// Format cards: a file reads as photo, RAW, video or other by its extension
// first (Windows hands HEIC and RAW over with an empty MIME type).
const FAMILY_EXT = {
  video: /^(mp4|mov|m4v|mkv|avi|webm|3gp|mts|m2ts|hevc|wmv|mpg|mpeg)$/,
  raw: /^(dng|cr2|cr3|nef|nrw|arw|srf|sr2|raf|orf|rw2|pef|srw|x3f|3fr|iiq|erf|kdc)$/,
  photo: /^(jpe?g|png|heic|heif|webp|avif|gif|tiff?|bmp|jxl)$/,
};
export function fileExt(name) {
  const m = /\.([a-z0-9]{1,5})$/i.exec(name || "");
  return m ? m[1].toLowerCase() : "";
}

export function fileFamily(name, mime = "") {
  const ext = fileExt(name);
  for (const fam of ["video", "raw", "photo"]) if (FAMILY_EXT[fam].test(ext)) return fam;
  if (/^video\//.test(mime)) return "video";
  if (/^image\//.test(mime)) return "photo";
  return "file";
}

// What Drive has to call the file. A browser often names no type for HEIC and RAW, and the library
// lists only what Drive knows as a photo or a video.
const MIME = {
  jpg: "image/jpeg", tif: "image/tiff",
  mov: "video/quicktime", m4v: "video/x-m4v", mkv: "video/x-matroska", avi: "video/x-msvideo", wmv: "video/x-ms-wmv",
  "3gp": "video/3gpp", mts: "video/mp2t", m2ts: "video/mp2t", mpg: "video/mpeg",
  dng: "image/x-adobe-dng", cr2: "image/x-canon-cr2", cr3: "image/x-canon-cr3", nef: "image/x-nikon-nef", nrw: "image/x-nikon-nrw",
  arw: "image/x-sony-arw", srf: "image/x-sony-srf", sr2: "image/x-sony-sr2", raf: "image/x-fuji-raf", orf: "image/x-olympus-orf",
  rw2: "image/x-panasonic-rw2", pef: "image/x-pentax-pef", srw: "image/x-samsung-srw", x3f: "image/x-sigma-x3f",
};
export function mimeFor(name, type = "") {
  if (/^(image|video)\//.test(type)) return type;
  const family = fileFamily(name);
  const ext = fileExt(name);
  if (family === "file") return type || "application/octet-stream";
  return MIME[ext] || { photo: `image/${ext}`, video: `video/${ext}`, raw: `image/x-${ext}` }[family];
}

const key = (f) => `${f.name}|${f.size}`;

// Before a byte leaves. `here`: the files of the folder, `free`: bytes left in Drive, null when it has no end.
export function sift(files, { here = [], free = null } = {}) {
  const known = new Set(here.map(key));
  let room = free ?? Infinity;
  const go = [];
  const left = [];
  for (const file of files) {
    const why = !file.size ? "is empty"
      : fileFamily(file.name, file.type) === "file" ? "is no photo or video"
      : known.has(key(file)) ? "is already in this folder"
      : file.size > room ? "does not fit in Drive" : "";
    if (why) {
      left.push({ name: file.name, why });
      continue;
    }
    known.add(key(file));
    room -= file.size;
    go.push(file);
  }
  return { go, left };
}
