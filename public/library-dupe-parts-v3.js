// What both halves of the Duplicates page draw.
import { h, i3 } from "./admin-dom-v3.js";
import { isVideo, thumb } from "./library-data-v3.js";
import { writeLength } from "./share-utils.js";

export const added = (f) => (f.added ? `Added ${new Date(f.added).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : "");
export const label = (kind, icon, text) => h("span", `b3-dupe-label is-${kind} t-caption`, i3(icon), text);

// A video whose length nobody knows yet still says that it is one.
export const lengthMark = (ms) => (ms ? writeLength(h("span", "tile-mark is-length"), ms) : h("span", "tile-mark is-length", i3("play")));

export function picture(f, size = "") {
  const box = h("span", "b3-dupe-picture", f.thumb || f.pic ? Object.assign(h("img"), { src: `${thumb(f)}${size && f.thumb ? `/${size}` : ""}`, alt: "", loading: "lazy" }) : i3(isVideo(f) ? "video" : "image"));
  if (f.dur) box.append(lengthMark(f.dur));
  return box;
}
