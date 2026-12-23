// What the camera wrote into a file, for the Info panel of the album and of the library.
import { cameraDetails, fileDetails, formatShutterSpeed } from "./share-viewer-info.js";
import { h, i3 } from "./share-tools-v3.js";

// Shutter, aperture and ISO, side by side.
export function exposure(exif = {}) {
  const parts = [
    ["clock", "Shutter", formatShutterSpeed(exif.exposureTime).split(" (")[0]],
    ["aperture", "Aperture", exif.aperture && `f/${exif.aperture}`],
    ["gauge", "ISO", exif.isoSpeed],
  ].filter(([, , value]) => value);
  return parts.length ? [h("dl", "vw3-exposure", ...parts.map(([icon, label, value]) => h("div", "", i3(icon), h("dt", "t-caption", label), h("dd", "t-label", String(value)))))] : [];
}

let detailsOpen = false; // stays as it was left, from photo to photo
export function allDetails(file, data) {
  const rows = [...fileDetails(data, file), ...cameraDetails(data.exif || {})].filter(([, value]) => value !== "" && value != null);
  const el = h("details", "vw3-details", h("summary", "t-label", i3("camera"), "All details", i3("chevron-down")),
    h("dl", "c-viewer-info-list", ...rows.map(([label, value]) => h("div", "c-viewer-info-row", h("dt", "t-caption", label), h("dd", "t-body-small", String(value))))));
  el.open = detailsOpen;
  el.addEventListener("toggle", () => (detailsOpen = el.open));
  return el;
}
