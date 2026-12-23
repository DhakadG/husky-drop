// The library's bars, info panel and failures around the shared viewer
// (share-viewer.js), which has the filmstrip, turning, motion and quality.
// Loaded with the first photo that is opened.
import { h, i3 } from "./admin-dom-v3.js";
import { clock } from "./library-data-v3.js";
import { favButton, paintFav } from "./library-favourites-v3.js";
import { index } from "./library-index-v3.js";
import { follow } from "./library-select-v3.js";
import { playable } from "./library-player-v3.js";
import { shownFiles } from "./library-view-v3.js";
import { atItem, page } from "./library-viewer-v3.js";
import { fileInfoCache, lightboxItems, setLightboxItems } from "./share-state.js";
import { canDecodeOriginal } from "./share-viewer-assets.js";
import { allDetails, exposure } from "./share-viewer-details-v3.js";
import { extendViewer, reorderViewer, rotateCurrentMedia } from "./share-viewer.js";
import { toggleViewerFullscreen } from "./share-viewer-panels.js";
import { takenText } from "./share-viewer-parts-v3.js";
import { viewerChrome, vs } from "./share-viewer-state.js";
import { mountStrip } from "./share-viewer-strip.js";
import { aside, leave } from "./motion-v3.js";
import { closeTools, keyRow, mountTools, playKey, qualityMark, qualityWords, toggleTools, toolKeys } from "./share-viewer-tools-v3.js";

const DRAWER = 340;
const phone = matchMedia("(max-width: 640px)");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const original = (f) => `/api/library/file/${encodeURIComponent(f.id)}`;

let ui = null; // the open viewer's parts
const now = () => vs.pswp.currSlide.data.file; // as the engine knows it; `row` is the library's own
const save = () => follow(original(now().row), now().name);

function button(cls, label, action, ...kids) {
  const el = Object.assign(h("button", cls, ...kids), { type: "button" });
  if (label) Object.assign(el, { title: label }).setAttribute("aria-label", label);
  el.addEventListener("click", (event) => {
    event.stopPropagation();
    action();
  });
  return el;
}

const inDrive = (f) => Object.assign(h("a", "c-button is-secondary", i3("external"), "Open in Drive"), { href: f.link, target: "_blank", rel: "noopener noreferrer" });

// ---- Failures ----

function failure(icon, title, text, ...actions) {
  const el = h("div", "vw3-fail", i3(icon), h("b", "t-heading", title), h("p", "t-body-small", text), h("div", "vw3-fail-actions", ...actions));
  el.setAttribute("role", "alert");
  el.addEventListener("pointerdown", (event) => event.stopPropagation());
  return el;
}

const waysOut = (f) => [...(f.link ? [inDrive(f)] : []), button("c-button is-primary", "", () => follow(original(f), f.name), i3("download"), "Download")];

export async function videoError(panel, kind, file) {
  const retry = panel.querySelector("[data-video-retry]"); // the engine's own, with its handler
  if (kind !== "codec") {
    retry.className = "c-button is-secondary";
    retry.replaceChildren(i3("retry"), "Retry");
  }
  const el = kind === "codec" ? failure("video", "This video can’t play here", "Your browser may not know its format. The file itself is fine.", ...waysOut(file.row))
    : failure("alert", "The video didn’t load", "The file itself is fine.", retry);
  el.classList.add("is-video");
  panel.replaceChildren(el);
}

function clearFailure() {
  ui.root.querySelector(".vw3-fail:not(.is-video), .vw3-soft")?.remove();
  ui.root.classList.remove("is-failed");
}

export function assetError(state, file) {
  if (!ui) return;
  clearFailure();
  if (!state.error) return;
  const shown = [...(vs.pswp.currSlide?.content?.element?.querySelectorAll("img") || [])].some((img) => img.naturalWidth);
  const none = /unavailable|HTTP 404/.test(state.error); // else Drive was busy, or the connection broke
  const retry = (kind) => button(`c-button ${kind}`, "", () => {
    clearFailure();
    void (state.failedTier === "full" ? vs.viewerAssets?.ensureFull(file, { force: true }) : vs.viewerAssets?.activate(file));
  }, i3("retry"), "Retry");
  // A small picture is still the photo: say so quietly instead of covering it.
  ui.root.append(shown ? h("div", "vw3-soft t-body-small", "Showing a smaller preview.", retry("is-ghost"))
    : none ? failure("image", "No preview", "Google Drive has no picture of this file. The file itself is fine.", ...waysOut(file.row))
      : failure("alert", "The preview didn’t load", "Google Drive may be busy. The file itself is fine.", retry("is-secondary"), ...waysOut(file.row)));
  ui.root.classList.toggle("is-failed", !shown);
}

// ---- Info ----

export function infoRows(f, known) {
  const more = known?.files.find((one) => one.id === f.id);
  const taken = f.taken || more?.taken;
  // The camera's clock has no time zone, so it is shown as it stands.
  const when = taken ? ["Taken", takenText(new Date(taken).toISOString().slice(0, 19))] : f.added && ["Added", takenText(new Date(f.added).toISOString())];
  const cam = f.cam || more?.cam;
  const place = more && known.folders.find((one) => one.id === more.in);
  return [
    ["File", f.name],
    ["Size", [f.w && f.h && `${f.w} × ${f.h}`, f.size && fmtBytes(f.size)].filter(Boolean).join(" · ")],
    f.dur && ["Length", clock(f.dur)],
    when,
    cam && ["Camera", cam],
    place && ["Folder", place.name],
    f.raw && ["RAW file", `${f.raw.name} · ${fmtBytes(f.raw.size)}`],
  ].filter((row) => row && row[1]);
}

// Read from the file itself when the panel opens, once per file.
function cameraInfo(id) {
  if (!fileInfoCache.has(id)) {
    const asked = fetch(`/api/library/info/${encodeURIComponent(id)}`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))));
    asked.catch(() => fileInfoCache.delete(id));
    fileInfoCache.set(id, asked);
  }
  return fileInfoCache.get(id);
}

async function addCamera(list, file) {
  list.setAttribute("aria-busy", "true");
  const data = await cameraInfo(file.id).catch(() => null);
  if (!list.isConnected) return; // another photo is shown by now
  list.removeAttribute("aria-busy");
  if (data) {
    list.before(...exposure(data.exif));
    list.after(allDetails(file, data));
  } else list.after(h("p", "c-viewer-info-notice t-caption", i3("info"), "Camera details could not be loaded."));
}

function fillInfo() {
  const file = now();
  const f = file.row;
  const acts = [button("c-button is-primary", "", save, i3("download"), f.raw ? "Download JPG" : "Download")];
  if (f.raw) acts.push(button("c-button is-secondary", "", () => follow(original(f.raw), f.raw.name), i3("download"), "Download RAW"));
  if (file.heavy && canDecodeOriginal(file)) acts.push(button("c-button is-secondary", "", () => void vs.viewerAssets?.ensureFull(file, { force: true }), i3("image"), "Show full quality"));
  if (f.link) acts.push(inDrive(f));
  const list = h("dl", "c-viewer-info-list", ...infoRows(f, index.data).map(([label, value]) => h("div", "c-viewer-info-row", h("dt", "t-caption", label), h("dd", "t-body-small", value))));
  ui.panel.replaceChildren(h("div", "c-viewer-info-head", h("h2", "c-viewer-info-title t-heading", "Info"), button("vw3-icon", "Close info", toggleInfo, i3(matchMedia("(max-width: 767px)").matches ? "close" : "chevron-right"))),
    list, ...acts);
  void addCamera(list, file);
}

function toggleInfo() {
  const show = !ui.panel;
  if (show) {
    ui.panel = h("aside", "c-viewer-info vw3-info");
    ui.panel.setAttribute("aria-label", "Info");
    ui.root.append(ui.panel);
    fillInfo();
    ui.panel.querySelector("button").focus({ preventScroll: true });
  } else {
    leave(ui.panel, aside());
    ui.panel = null;
    ui.info.focus({ preventScroll: true });
  }
  ui.info.setAttribute("aria-expanded", String(show));
  ui.root.classList.toggle("has-info", show);
  vs.pswp.updateSize(true);
}

// ---- The bars ----

const arrow = (icon) => i3(icon).outerHTML;
export const options = {
  counter: false, zoom: false, close: false, mainClass: "vw3", bgOpacity: 1,
  arrowPrevSVG: arrow("chevron-left"), arrowNextSVG: arrow("chevron-right"), arrowPrevTitle: "Previous", arrowNextTitle: "Next",
  showHideAnimationType: still.matches ? "none" : "fade", showAnimationDuration: 333, hideAnimationDuration: 333,
  // Room for the panel beside the photo, and for the controls below a video.
  paddingFn: (_, item) => ({ top: viewerChrome.top, bottom: viewerChrome.bottom + (item.type === "video" ? 60 : 0), left: 0, right: ui?.panel && !phone.matches ? DRAWER : 0 }),
};

export function mount(instance, file) {
  const root = instance.element;
  root.dataset.theme = "dark";
  const name = h("span", "c-viewer-top-name t-body-small");
  const place = h("span", "c-viewer-top-count t-body-small");
  const more = button("vw3-icon", "Tools", () => toggleTools(), i3("sliders"));
  const info = button("vw3-icon", "Info", toggleInfo, i3("info"));
  for (const opener of [more, info]) opener.setAttribute("aria-expanded", "false");
  const fav = favButton(() => now().row);
  const bar = h("header", "c-viewer-top vw3-top", h("div", "c-viewer-top-meta", h("b", "c-viewer-top-title", page.title())), h("div", "c-viewer-top-file", name, place, qualityMark(file)), fav,
    button("vw3-icon vw3-turn", "Turn right", () => rotateCurrentMedia(90), i3("rotate-right")),
    button("vw3-icon vw3-full", "Fullscreen", () => void toggleViewerFullscreen(), i3("maximize")),
    more, info, button("vw3-icon", "Download", save, i3("download")), button("vw3-icon vw3-close", "Close", () => instance.close(), i3("close")));
  const bottom = h("div", "pswp-bottom-bar vw3-bottom");
  root.append(bar, bottom);
  ui = { root, name, place, info, fav, panel: null, busy: false };
  mountStrip(instance, bottom);
  bottom.append(keyRow());
  mountTools(instance, more, [], ["Touch + hold a tile"]);
  instance.on("zoomPanUpdate", ({ slide }) => {
    // Zooming in asks for the real pixels, except on originals heavy enough to need a tap in Info.
    const image = slide.data.file;
    if (slide.isActive && slide.currZoomLevel > slide.zoomLevels.initial * 1.1 && !image.heavy && canDecodeOriginal(image)) void vs.viewerAssets?.ensureFull(image, { force: true });
  });
  instance.on("destroy", () => (ui = null));
  changed(file);
}

export function changed(file) {
  if (!ui) return;
  clearFailure();
  ui.name.textContent = file.name;
  count();
  paintFav(ui.fav, file.row);
  if (ui.panel) fillInfo();
  atItem(file.id);
  grow().catch(console.error);
}

const count = () => (ui.place.textContent = `${vs.pswp.currIndex + 1} / ${lightboxItems.length}${page.rest() ? "+" : ""}`);

// Near the end the page loads more, and the viewer goes on with it.
async function grow() {
  const mine = ui;
  if (mine.busy || vs.pswp.currIndex < lightboxItems.length - 3) return;
  mine.busy = true;
  try {
    await page.more();
    if (ui === mine) take(shownFiles());
  } finally {
    mine.busy = false;
  }
}

// The page has more files, or the same ones in another order.
function take(files) {
  const had = lightboxItems.length;
  const longer = lightboxItems.every((f, i) => f.id === files[i]?.id);
  const at = files.findIndex((f) => f.id === now().id);
  if (at < 0 || (longer && files.length === had)) return;
  setLightboxItems(longer ? [...lightboxItems, ...files.slice(had).map((f) => playable(f))] : files.map((f) => playable(f)));
  if (longer) extendViewer();
  else reorderViewer(at);
  count();
}

// ---- Keys ----

export const keys = {
  i: toggleInfo, I: toggleInfo, p: toggleInfo, P: toggleInfo, // the panel stays while you browse, so there is nothing to pin
  d: save, D: save,
  ...toolKeys,
};

// True when the key was used here. Escape closes the tools, then the info, then the viewer.
export function keydown(event) {
  if (playKey(event)) return true;
  if (event.key !== "Escape") return false;
  if (!closeTools()) {
    if (!ui?.panel) return false;
    toggleInfo();
  }
  event.preventDefault();
  event.stopImmediatePropagation();
  return true;
}

export { qualityWords };
