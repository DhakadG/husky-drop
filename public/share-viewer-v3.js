// v3 viewer chrome: bars, info panel, failure panels and the ?item= address.
// The engine (PhotoSwipe, asset tiers, video sessions, filmstrip) is shared with v2.
import { crumbs, current, lightboxItems, meta } from "./share-state.js";
import { trackEvent } from "./share-beacon.js";
import { downloadFile } from "./share-download.js";
import { canDecodeOriginal } from "./share-viewer-assets.js";
import { cameraDetails, fetchFileInfo, fileDetails, formatShutterSpeed } from "./share-viewer-info.js";
import { viewerChrome, vs } from "./share-viewer-state.js";
import { mountStrip } from "./share-viewer-strip.js";
import { toggleViewerFullscreen } from "./share-viewer-panels.js";
import { formatVideoTime, openViewer, rotateCurrentMedia } from "./share-viewer.js";
import { loadNextPage } from "./share.js";
import { drive, h, i3 } from "./share-tools-v3.js";
import { enabled, heart, showHeart } from "./share-favs-v3.js";
import { fill as fillComments, offered } from "./share-comments-v3.js";
import { cannotPlay, itemUrl, takenText, total } from "./share-viewer-parts-v3.js";
import { mountLive, showLive } from "./share-live-v3.js";
import { startSlideshow } from "./share-slideshow-v3.js";
import { closeTools, mountTools, qualityMark, qualityWords, toggleTools, toolKeys } from "./share-viewer-tools-v3.js";
import { until } from "./share-v3.js";
import { fly, onScreen } from "./motion-v3.js";

const DRAWERS = { // the panels beside the photo; one is open at a time
  info: { label: "Info", width: 340, fill: (file) => void fillInfo(file) },
  comments: { label: "Comments", width: 380, fill: (file) => fillComments(ui.panel, file, closeButton("Close comments")) },
};
const MAX_PAGES = 10; // ponytail: a linked item past 2,000 files is "not found"; look it up on the server if that ever matters
const phone = matchMedia("(max-width: 640px)");

let ui = null; // the open viewer's elements
let infoSeq = 0;
let opened = 0; // viewers opened so far
let cold = false; // the next viewer was opened by a link, not a tile

const fileNow = () => vs.pswp?.currSlide?.data?.file;

function button(cls, label, action, ...kids) {
  const el = h("button", cls, ...kids);
  el.type = "button";
  if (label) el.setAttribute("aria-label", label);
  el.addEventListener("click", (event) => {
    event.stopPropagation();
    action();
  });
  return el;
}

const downloadButton = (file, kind = "is-primary") => button(`c-button ${kind}`, "", () => void downloadFile(file, { original: true }), i3("download"), "Download original");

// ---- The address ----

// A search result can sit in another folder: the address names that folder, and
// the history entry (`at`) the one the viewer was opened over.
const here = () => crumbs.slice(1).map((c) => c.fid);
const itemAddress = (file) => itemUrl(location.href, file.id, file.path || here());

// The item gets its own history entry, so Back closes the viewer.
function pushItem(file) {
  if (!history.state?.viewer) history.pushState({ ...history.state, viewer: true, at: here().join("/") }, "", itemAddress(file));
}

let addressTimer = 0;
function followItem(file) {
  clearTimeout(addressTimer);
  // Safari throws after 100 history calls in 30 s, and holding an arrow key gets there.
  addressTimer = setTimeout(() => {
    if (vs.pswp && history.state?.viewer) history.replaceState(history.state, "", itemAddress(file));
  }, 300);
}

// True when a history step only opened or closed the viewer.
export function popItem() {
  if ((history.state?.viewer ? history.state.at : location.hash.slice(1)) !== here().join("/")) {
    vs.pswp?.close();
    return false;
  }
  if (!history.state?.viewer) {
    vs.pswp?.close();
    return true;
  }
  const index = indexOf(new URLSearchParams(location.search).get("item"));
  if (vs.pswp) vs.pswp.goTo(Math.max(0, index));
  else if (index >= 0) openViewer(index).catch(() => {}); // the album stays; the next tap tries again
  return true;
}

const indexOf = (id) => lightboxItems.findIndex((file) => file.id === id);

async function pageUntil(album, found, pages = MAX_PAGES - 1) {
  const folder = album.folders.find((f) => f.nextPageToken);
  if (found() || !folder || !pages) return;
  const token = folder.nextPageToken;
  await loadNextPage(folder);
  if (folder.nextPageToken === token && !found()) throw new Error("the next page did not load");
  await pageUntil(album, found, pages - 1);
}

// A page opened on ?item=: show that item over its folder.
export async function openLinked(missing) {
  let id = new URLSearchParams(location.search).get("item");
  if (!current || location.hash.slice(1) !== here().join("/")) return; // the folder did not load; Retry keeps the address
  const album = current;
  const was = opened;
  const left = () => current !== album || opened !== was; // the visitor went on without it
  const reloaded = history.state?.viewer;
  const address = location.href;
  if (!reloaded) history.replaceState(history.state, "", itemUrl(location.href)); // closing lands on the album
  const loaded = () => album.folders.some((folder) => folder.files.some((file) => file.id === id));
  await pageUntil(album, () => loaded() || left()).catch((err) => {
    if (!left()) history.replaceState(history.state, "", address); // a reload tries again
    throw err;
  });
  if (left()) return;
  const clip = album.folders.flatMap((folder) => folder.files).find((file) => file.id === id);
  id = clip?._still?.id || id; // the clip of a Live Photo shows as its photo
  if (loaded() && indexOf(id) < 0) drive("filter", "all"); // hidden by the saved filter
  const index = indexOf(id);
  if (index < 0) {
    history.replaceState({ ...history.state, viewer: false }, "", itemUrl(location.href));
    return missing();
  }
  if (reloaded) history.replaceState({ ...history.state, at: here().join("/") }, "", location.href);
  cold = !reloaded;
  await openViewer(index);
}

// ---- Bars ----

function topBar(linked, file) {
  const name = h("span", "c-viewer-top-name t-body-small");
  const count = h("span", "c-viewer-top-count t-body-small");
  const by = linked && meta.ownerName && matchMedia("(max-width: 640px)").matches ? "Shared by " : "";
  const owner = by + [meta.ownerName, until(meta)].filter(Boolean).join(" · ");
  const copy = button("vw3-icon vw3-copy", "Copy link", () => void copyLink(copy), i3("link"));
  const info = button("vw3-icon", "Info", () => togglePanel("info"), i3("info"));
  const talk = offered() ? button("vw3-icon", "Comments", () => togglePanel("comments"), i3("message")) : null;
  const more = button("vw3-icon", "Tools", () => toggleTools(), i3("sliders"));
  for (const opener of [info, talk, more]) opener?.setAttribute("aria-expanded", "false");
  const like = enabled() ? heart("vw3-icon", file) : null;
  const bar = h("header", `c-viewer-top vw3-top${linked ? " is-linked" : ""}${talk ? " has-talk" : ""}`,
    button("vw3-icon", "Back to the album", () => vs.pswp?.close(), i3("arrow-left")),
    h("div", "c-viewer-top-meta", h("b", "c-viewer-top-title", meta.label || "Shared files"), h("span", "c-viewer-top-sub t-caption", owner)),
    h("div", "c-viewer-top-file", name, count, qualityMark(file)),
    ...(like ? [like] : []),
    ...(talk ? [talk] : []),
    ...(lightboxItems.length > 1 ? [button("vw3-icon vw3-play", "Slideshow from here", () => play(), i3("play"))] : []),
    copy,
    button("vw3-icon vw3-turn", "Turn right", () => rotateCurrentMedia(90), i3("rotate-right")),
    button("vw3-icon vw3-full", "Fullscreen", () => void toggleViewerFullscreen(), i3("maximize")),
    more,
    info,
    button("vw3-icon", "Download", () => void downloadFile(fileNow()), i3("download")),
  );
  return { bar, name, count, info, comments: talk, like, copy, more };
}

function play() {
  startSlideshow(fileNow(), (file) => {
    const at = lightboxItems.indexOf(file);
    if (at >= 0) vs.pswp?.goTo(at);
  });
}

async function copyLink(el) {
  const file = fileNow();
  const ok = await navigator.clipboard.writeText(itemAddress(file)).then(() => true, () => false);
  if (!ui) return;
  ui.say.textContent = ok ? "Link copied" : "Could not copy the link";
  el.replaceChildren(i3(ok ? "check" : "alert"));
  setTimeout(() => {
    el.replaceChildren(i3("link"));
    if (ui) ui.say.textContent = "";
  }, 1800);
  trackEvent("viewer_copy_link", file.name);
}

const arrow = (icon) => i3(icon).outerHTML;
export const options = {
  counter: false, zoom: false, close: false,
  arrowPrevSVG: arrow("chevron-left"), arrowNextSVG: arrow("chevron-right"),
  arrowPrevTitle: "Previous", arrowNextTitle: "Next",
  mainClass: "vw3", bgOpacity: 1,
  // Room for the drawer beside the photo, and for the controls below a video.
  paddingFn: (_, item) => ({ top: viewerChrome.top, bottom: viewerChrome.bottom + (item.type === "video" ? 60 : 0), left: 0, right: ui?.panel && !phone.matches ? DRAWERS[ui.kind].width : 0 }),
};

// The photo grows out of its tile and goes back into it. A tile that is not on screen has no place
// to fly from, and a turned photo or a video does not match its tile: those only fade.
function flight(instance, closing) {
  const image = fileNow();
  const slide = instance.currSlide?.content?.element;
  const picture = slide?.querySelector("img");
  const tile = image?._el?.getBoundingClientRect();
  const ends = tile && onScreen(tile) && /^image\//.test(image.mime) && !parseFloat(slide?.style.getPropertyValue("--media-rotation")) ? [tile, picture?.getBoundingClientRect()] : [];
  if (closing) fly(picture, ends[1], ends[0], { dim: instance.bgOpacity });
  else fly(picture, ends[0], ends[1], { viewer: instance.element, slide });
}

export function mount(instance, file) {
  opened += 1;
  const linked = cold;
  cold = false;
  const root = instance.element;
  root.dataset.theme = "dark";
  const top = topBar(linked, file);
  const bottom = h("div", "pswp-bottom-bar vw3-bottom");
  const say = h("p", "vw3-say t-label");
  say.setAttribute("role", "status");
  const keys = h("div", "vw3-keys", ...["←", "→", "I", "D", "F", "?", "Esc"].map((key) => h("kbd", "", key)));
  keys.setAttribute("aria-hidden", "true");
  root.append(top.bar, bottom, keys, say);
  if (lightboxItems.length > 1) mountStrip(instance, bottom);
  ui = { ...top, bottom, say, root, instance, panel: null, linked: null };
  mountLive(instance);
  mountTools(instance, top.more, [["link", "Copy link", () => void copyLink(top.copy)], ...(lightboxItems.length > 1 ? [["play", "Slideshow", play]] : [])]);
  if (linked) {
    ui.linked = h("div", "vw3-linked",
      i3("link"),
      h("span", "vw3-linked-text t-body-small", `Opened from a link to ${file.name}. Close to see the whole album.`),
      button("c-button is-ghost", "", () => instance.close(), i3("grid"), h("span", "vw3-wide", "See album"), h("span", "vw3-narrow", "See the whole album")));
    root.append(ui.linked);
  }
  instance.scrollWrap?.addEventListener("pointerdown", () => phone.matches && closePanel());
  instance.on("zoomPanUpdate", ({ slide }) => {
    // Zooming in asks for the real pixels, except on originals heavy enough to need a tap in Info.
    const image = slide.data.file;
    if (slide.isActive && slide.currZoomLevel > slide.zoomLevels.initial * 1.1 && !image.heavy && canDecodeOriginal(image)) void vs.viewerAssets?.ensureFull(image, { force: true });
  });
  instance.on("close", () => flight(instance, true));
  if (!linked) flight(instance);
  instance.on("destroy", () => {
    clearTimeout(addressTimer);
    ui = null;
    if (history.state?.viewer) history.back();
  });
  pushItem(file);
  paint(file);
  showLive(file);
}

function paint(file) {
  ui.name.textContent = file.name;
  const count = total(lightboxItems.length, current?.folders, current?.summary);
  const at = vs.pswp.currIndex + 1;
  ui.count.replaceChildren(h("span", "vw3-wide", `${at} / ${count}`), h("span", "vw3-narrow", `${at} of ${count}`));
}

export function changed(file) {
  if (!ui) return;
  clearFailure();
  paint(file);
  showLive(file);
  if (ui.like) showHeart(ui.like, file);
  followItem(file);
  if (ui.linked) {
    ui.linked.remove();
    ui.linked = null;
    ui.bar.classList.remove("is-linked");
  }
  if (ui.panel) DRAWERS[ui.kind].fill(file);
}

// ---- The drawer: info, or comments ----

const closeButton = (label) => button("vw3-icon vw3-info-close", label, closePanel, i3("close"));

function togglePanel(kind) {
  const was = ui.panel && ui.kind;
  closePanel();
  if (was === kind) return;
  const file = fileNow();
  ui.kind = kind;
  ui.panel = h("aside", `c-viewer-info vw3-info is-${kind}`);
  ui.panel.setAttribute("aria-label", DRAWERS[kind].label);
  ui.root.append(ui.panel);
  ui[kind].setAttribute("aria-expanded", "true");
  resized();
  DRAWERS[kind].fill(file);
  ui.panel.querySelector(".vw3-info-close").focus({ preventScroll: true });
  trackEvent(`file_${kind}_open`, file.name);
}

function closePanel() {
  if (!ui?.panel) return false;
  infoSeq += 1; // an answer still on its way is not for the next panel
  const hadFocus = ui.panel.contains(document.activeElement);
  ui.panel.remove();
  ui.panel = null;
  ui[ui.kind].setAttribute("aria-expanded", "false");
  resized();
  if (hadFocus) ui[ui.kind].focus({ preventScroll: true });
  return true;
}

function resized() {
  ui.root.classList.toggle("has-info", !!ui.panel);
  ui.root.classList.toggle("has-comments", !!ui.panel && ui.kind === "comments");
  ui.instance.updateSize(true);
}

export function infoRows(file, folder, data) {
  const { file: full = {}, exif = {} } = data || {};
  const width = full.width || file.w;
  const height = full.height || file.h;
  const lens = exif.focalLength35mm || exif.focalLength;
  const taken = takenText(exif.time);
  const place = exif.location;
  return [
    ["File", file.name],
    ["Size", [width && height && `${width} × ${height}`, fmtBytes(file.size)].filter(Boolean).join(" · ")],
    full.durationMs && ["Length", formatVideoTime(full.durationMs / 1000)],
    taken ? ["Taken", taken] : file.at && ["Added", takenText(new Date(file.at).toISOString())],
    exif.cameraModel && ["Camera", [exif.cameraModel, lens && `${lens}mm`].filter(Boolean).join(" · ")],
    ["Folder", file.in || folder],
    place?.latitude != null && place.longitude != null && ["Location", `${place.latitude.toFixed(4)}, ${place.longitude.toFixed(4)}`],
  ].filter(Boolean);
}

// Shutter, aperture and ISO, side by side.
function exposure(exif = {}) {
  const parts = [
    ["clock", "Shutter", formatShutterSpeed(exif.exposureTime).split(" (")[0]],
    ["aperture", "Aperture", exif.aperture && `f/${exif.aperture}`],
    ["gauge", "ISO", exif.isoSpeed],
  ].filter(([, , value]) => value);
  return parts.length ? [h("dl", "vw3-exposure", ...parts.map(([icon, label, value]) => h("div", "", i3(icon), h("dt", "t-caption", label), h("dd", "t-label", String(value)))))] : [];
}

let detailsOpen = false; // stays as it was left, from photo to photo
function allDetails(file, data) {
  const rows = [...fileDetails(data, file), ...cameraDetails(data.exif || {})].filter(([, value]) => value !== "" && value != null);
  const el = h("details", "vw3-details", h("summary", "t-label", i3("camera"), "All details", i3("chevron-down")),
    h("dl", "c-viewer-info-list", ...rows.map(([label, value]) => h("div", "c-viewer-info-row", h("dt", "t-caption", label), h("dd", "t-body-small", String(value))))));
  el.open = detailsOpen;
  el.addEventListener("toggle", () => (detailsOpen = el.open));
  return el;
}

function paintInfo(file, data, note) {
  const rows = infoRows(file, crumbs.at(-1)?.name, data).map(([label, value]) => {
    const row = h("div", `c-viewer-info-row${label === "File" ? " is-file" : ""}`, h("dt", "t-caption", label), h("dd", "t-body-small", value));
    return row;
  });
  const list = h("dl", "c-viewer-info-list", ...rows);
  list.setAttribute("aria-busy", String(!data && !note));
  const close = ui.panel.querySelector(".vw3-info-close") || closeButton("Close info");
  const head = h("div", "c-viewer-info-head", h("h2", "c-viewer-info-title t-heading", "Info"));
  const kids = [...exposure(data?.exif), list];
  if (data) kids.push(allDetails(file, data));
  if (note) kids.push(h("p", "c-viewer-info-notice t-caption", i3("info"), note));
  if (file.heavy && canDecodeOriginal(file)) kids.push(button("c-button is-secondary", "", () => void vs.viewerAssets?.ensureFull(file, { force: true }), i3("image"), "Show full quality"));
  kids.push(downloadButton(file));
  if (file._clip) kids.push(button("c-button is-secondary", "", () => void downloadFile(file._clip, { original: true }), i3("live"), `Download motion clip (${fmtBytes(file._clip.size)})`));
  // The close button stays in the page, so it keeps focus while the rest is redrawn.
  if (close.isConnected) {
    for (const old of [...ui.panel.children].slice(1)) old.remove();
    ui.panel.append(...kids);
  } else {
    head.append(close);
    ui.panel.append(head, ...kids);
  }
}

async function fillInfo(file) {
  const seq = ++infoSeq;
  paintInfo(file, null, "");
  const data = await fetchFileInfo(file).catch(() => null);
  if (seq !== infoSeq || !ui?.panel) return;
  paintInfo(file, data, data ? "" : "Camera details could not be loaded.");
}

// ---- Failures ----

function failure(icon, title, text, ...buttons) {
  const el = h("div", "vw3-fail", i3(icon), h("b", "t-heading", title), h("p", "t-body-small", text), h("div", "vw3-fail-actions", ...buttons));
  el.setAttribute("role", "alert");
  el.addEventListener("pointerdown", (event) => event.stopPropagation());
  return el;
}

const safe = () => `The original is still safe${meta.ownerName ? ` in ${meta.ownerName}’s Drive` : ""}.`;

function clearFailure() {
  ui.root.querySelector(".vw3-fail:not(.is-video), .vw3-soft")?.remove();
  ui.root.classList.remove("is-failed");
}

export function assetError(state, file) {
  if (!ui) return;
  clearFailure();
  if (!state.error) return;
  const retry = () => {
    clearFailure();
    void (state.failedTier === "full" ? vs.viewerAssets?.ensureFull(file, { force: true }) : vs.viewerAssets?.activate(file));
    trackEvent("viewer_asset_retry", file.name, { tier: state.tier, error: state.error });
  };
  const shown = [...(ui.instance.currSlide?.content?.element?.querySelectorAll("img") || [])].some((img) => img.naturalWidth);
  const again = (kind) => button(`c-button ${kind}`, "", retry, i3("retry"), "Retry");
  // A blurry thumbnail is still a photo: say so quietly instead of covering it.
  const el = shown
    ? h("div", "vw3-soft t-body-small", "Showing a smaller preview.", again("is-ghost"))
    : failure("image", "Preview didn’t load", safe(), again("is-secondary"), downloadButton(file));
  ui.root.append(el);
  ui.root.classList.toggle("is-failed", !shown);
}

export async function videoError(panel, kind, file, video) {
  const src = video.currentSrc || video.src;
  const run = (panel._run = (panel._run || 0) + 1); // a retry can fail while the last check is out
  const served = !!src && await fetch(src, { headers: { range: "bytes=0-0" }, signal: AbortSignal.timeout(4000) })
    .then((r) => (void r.body?.cancel(), r.ok), () => false);
  if (run === panel._run) paintVideoError(panel, cannotPlay(kind, video.duration, served), file);
}

// The server queues every video without a preview, so a copy that plays may still come.
const formatWords = (file) => (file.previewState === "queued"
  ? ["hourglass", "Preparing a preview you can play here", "The preview is still being made. Try again later, or download the original."]
  : ["video", "This video can’t play here", `${file.name} uses a format your browser can’t play. The original is fine.`]);

// Fills the shared video error panel; its own buttons keep their handlers.
function paintVideoError(panel, codec, file) {
  const [retry, download] = panel.querySelectorAll("button");
  retry.className = "c-button is-secondary";
  retry.hidden = codec; // a second try cannot change the format
  download.className = "c-button is-primary";
  retry.replaceChildren(i3("retry"), "Retry");
  download.replaceChildren(i3("download"), codec && file.size ? `Download original (${fmtBytes(file.size)})` : "Download original");
  const [icon, title, text] = codec ? formatWords(file) : ["alert", "The video didn’t load", safe()];
  const el = failure(icon, title, text, retry, download);
  el.classList.add("is-video");
  panel.replaceChildren(el);
}

// ---- Keys ----

export const keys = {
  i: () => togglePanel("info"), I: () => togglePanel("info"),
  d: () => void downloadFile(fileNow()), D: () => void downloadFile(fileNow()),
  p: () => togglePanel("info"), P: () => togglePanel("info"), // the v3 panel always stays while you browse
  ...toolKeys,
};

// True when the key was used here.
export function keydown(event) {
  if (event.key !== "Escape" || !(closeTools() || closePanel())) return false;
  event.preventDefault();
  event.stopImmediatePropagation();
  return true;
}

export { qualityWords };
