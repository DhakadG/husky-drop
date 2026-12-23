// What both halves of the Duplicates page draw.
import { h, i3 } from "./admin-dom-v3.js";
import { clock, isVideo, thumb } from "./library-data-v3.js";

export const added = (f) => (f.added ? `Added ${new Date(f.added).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : "");
export const label = (kind, icon, text) => h("span", `b3-dupe-label is-${kind} t-caption`, i3(icon), text);

export function picture(f, size = "") {
  const box = h("span", "b3-dupe-picture", f.thumb || f.pic ? Object.assign(h("img"), { src: `${thumb(f)}${size && f.thumb ? `/${size}` : ""}`, alt: "", loading: "lazy" }) : i3(isVideo(f) ? "video" : "image"));
  if (f.dur) box.append(h("span", "c-photo-tile-badge", i3("play"), clock(f.dur)));
  return box;
}
