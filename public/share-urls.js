// What the viewer and the hover preview need from a file and from the page they
// are on. The album page and the library both use them, so nothing here knows
// about either: a page fills in `page`.
import { STRIP_WIDTHS } from "./share-state.js";

export const page = {
  frame: async () => null, // the v3 bars and panels around the viewer; the v2 album has its own
  relayout() {}, // the shape of a tile changed
  more: async () => {}, // the next files of a folder that is not loaded whole
  tools() {}, // opens or closes the gallery's View panel
  busy: () => false, // true while tiles are being chosen: then hovering plays nothing
};

export function stripSizeDescription(step) {
  return `${STRIP_WIDTHS[step - 1]} px`;
}

function thumbTierForSize(size) {
  return size <= 512 ? "base" : size <= 1280 ? "mid" : "max";
}

export function thumbUrl(file, sizeOrTier = "base") {
  if (!file?.thumb && !file?.thumbs) return "";
  if (/^data:/i.test(file.thumb || "")) return file.thumb;
  const tier = typeof sizeOrTier === "string" ? sizeOrTier : thumbTierForSize(sizeOrTier);
  return file.thumbs?.[tier] || file.thumb || "";
}

export function iconFor(mime) {
  if (/^image\//.test(mime)) return "IMG";
  if (/^video\//.test(mime)) return "VID";
  if (/^audio\//.test(mime)) return "AUD";
  if (/pdf/.test(mime)) return "PDF";
  if (/zip|compressed|tar/.test(mime)) return "ZIP";
  return "FILE";
}

export function inlineUrl(file) {
  if (!file?.dl) return thumbUrl(file, "max");
  return `${file.dl}${file.dl.includes("?") ? "&" : "?"}inline=1`;
}

// Low-res transcode (see src/previews.js) when one exists and its token is
// still good; otherwise the original.
export function previewUrl(file) {
  return file?.preview && file.previewExpiresAt - Date.now() > 60_000 ? `${file.preview}?inline=1` : "";
}
