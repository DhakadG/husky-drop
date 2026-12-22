// Photos and videos of the library, one at a time. The look is the guest
// viewer's (share-viewer-v3.css); its engine is not used, because it lives on
// share links and tokens. The library reads its files with the admin session.
import { $, h, i3 } from "./admin-dom-v3.js";
import { clock, isVideo } from "./library-data-v3.js";
import { favButton, paintFav } from "./library-favourites-v3.js";
import { index } from "./library-index-v3.js";
import { follow, selecting } from "./library-select-v3.js";
import { fileOfTile, shownFiles, thumb } from "./library-view-v3.js";
import { takenText } from "./share-viewer-parts-v3.js";

const DRAWER = 340;
const BAR = 56;
const phone = matchMedia("(max-width: 640px)");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const original = (f) => `/api/library/file/${encodeURIComponent(f.id)}`;

let ui = null; // the open viewer
let under = null; // the address of the page it lies on
let page = { title: () => "", more: async () => {}, rest: () => false };

function button(cls, label, action, ...kids) {
  const el = Object.assign(h("button", cls, ...kids), { type: "button" });
  if (label) Object.assign(el, { title: label }).setAttribute("aria-label", label);
  el.addEventListener("click", (event) => {
    event.stopPropagation();
    action();
  });
  return el;
}

// ---- The address: ?item= over the page's own, so Back closes the viewer ----

function address(id) {
  const url = new URL(location.href);
  if (id) url.searchParams.set("item", id);
  else url.searchParams.delete("item");
  return url.pathname + url.search;
}

// True when a history step only opened or closed the viewer.
export function viewerStep() {
  if (under === null || under !== address()) {
    ui?.leave();
    return false;
  }
  if (history.state?.viewer) openItem();
  else ui?.leave();
  return true;
}

// The page changed: call it after the new one is drawn. A link to a photo opens it.
export function viewerPage() {
  under = null;
  const linked = new URLSearchParams(location.search).get("item");
  if (!linked) return;
  if (!history.state?.viewer) {
    history.replaceState(null, "", address());
    if (find(linked) >= 0) history.pushState({ viewer: true }, "", address(linked));
  }
  openItem(linked);
}

const find = (id) => shownFiles().findIndex((f) => f.id === id);
function openItem(id = new URLSearchParams(location.search).get("item")) {
  const at = find(id);
  if (at >= 0) return void openAt(at).catch(console.error);
  history.replaceState(null, "", address()); // gone, or further down than what is loaded
}

// ---- Slides ----

const slide = (f) => ({ file: f, type: isVideo(f) ? "video" : "image", width: f.w || 1600, height: f.h || (isVideo(f) ? 900 : 1200), msrc: f.thumb || f.pic ? thumb(f) : "", src: isVideo(f) ? undefined : `${thumb(f)}/max` });

function failure(f) {
  const video = isVideo(f);
  const acts = [button("c-button is-primary", "", () => follow(original(f), f.name), i3("download"), "Download")];
  if (f.link) acts.unshift(Object.assign(h("a", "c-button is-secondary", i3("external"), "Open in Drive"), { href: f.link, target: "_blank", rel: "noopener noreferrer" }));
  const el = h("div", "vw3-fail", i3(video ? "video" : "image"), h("b", "t-heading", video ? "This video can’t play here" : "No preview"), h("p", "t-body-small", video ? "Your browser may not know its format. The file itself is fine." : "Google Drive has no picture of this file. The file itself is fine."), h("div", "vw3-fail-actions", ...acts));
  el.setAttribute("role", "alert");
  return el;
}

function videoSlide(f) {
  const video = Object.assign(document.createElement("video"), { controls: true, playsInline: true, preload: "metadata", src: f.copy ? `/api/library/video/${encodeURIComponent(f.id)}/${f.copy}` : `${original(f)}?inline=1`, poster: f.thumb || f.pic ? thumb(f) : "" });
  video.setAttribute("aria-label", f.name);
  const box = h("div", "b3-video", video);
  video.addEventListener("error", () => box.replaceChildren(failure(f)));
  return box;
}

function slides(pswp) {
  pswp.on("contentLoad", (event) => {
    const { content } = event;
    if (content.type !== "video") return;
    event.preventDefault();
    content.element = videoSlide(content.data.file);
    content.state = "loaded";
  });
  pswp.on("contentDeactivate", ({ content }) => content.element?.querySelector?.("video")?.pause());
  // The video's own controls are for the video, not for swiping.
  pswp.on("pointerDown", (event) => {
    const { target, clientY } = event.originalEvent;
    if (target.closest?.("video") && clientY > target.getBoundingClientRect().bottom - 80) event.preventDefault();
  });
  pswp.addFilter("contentErrorElement", (_, content) => failure(content.data.file));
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

function fillInfo() {
  const f = ui.file();
  const close = button("vw3-icon", "Close info", toggleInfo, i3("close"));
  const acts = [button("c-button is-primary", "", () => follow(original(f), f.name), i3("download"), f.raw ? "Download JPG" : "Download")];
  if (f.raw) acts.push(button("c-button is-secondary", "", () => follow(original(f.raw), f.raw.name), i3("download"), "Download RAW"));
  if (f.link) acts.push(Object.assign(h("a", "c-button is-secondary", i3("external"), "Open in Drive"), { href: f.link, target: "_blank", rel: "noopener noreferrer" }));
  ui.panel.replaceChildren(h("div", "c-viewer-info-head", h("h2", "c-viewer-info-title t-heading", "Info"), close),
    h("dl", "c-viewer-info-list", ...infoRows(f, index.data).map(([label, value]) => h("div", "c-viewer-info-row", h("dt", "t-caption", label), h("dd", "t-body-small", value)))), ...acts);
}

function toggleInfo() {
  const show = !ui.panel;
  if (show) {
    ui.panel = h("aside", "c-viewer-info vw3-info");
    ui.panel.setAttribute("aria-label", "Info");
    ui.pswp.element.append(ui.panel);
    fillInfo();
    ui.panel.querySelector("button").focus({ preventScroll: true });
  } else {
    ui.panel.remove();
    ui.panel = null;
    ui.info.focus({ preventScroll: true });
  }
  ui.info.setAttribute("aria-expanded", String(show));
  ui.pswp.element.classList.toggle("has-info", show);
  ui.pswp.updateSize(true);
}

// ---- The viewer ----

function frame(pswp) {
  const name = h("span", "c-viewer-top-name t-body-small");
  const place = h("span", "c-viewer-top-count t-body-small");
  const info = button("vw3-icon", "Info", toggleInfo, i3("info"));
  info.setAttribute("aria-expanded", "false");
  const fav = favButton(() => ui.file());
  const bar = h("header", "c-viewer-top vw3-top", button("vw3-icon", "Back to the library", () => pswp.close(), i3("arrow-left")),
    h("div", "c-viewer-top-meta", h("b", "c-viewer-top-title", page.title())), h("div", "c-viewer-top-file", name, place), fav, info,
    button("vw3-icon", "Download", () => follow(original(ui.file()), ui.file().name), i3("download")));
  const keys = h("div", "vw3-keys", ...["←", "→", "I", "D", "Esc"].map((key) => h("kbd", "", key)));
  keys.setAttribute("aria-hidden", "true");
  pswp.element.dataset.theme = "dark";
  pswp.element.append(bar, keys);
  return { name, place, info, fav };
}

// The page has more files, or the same ones in another order.
function sync(pswp, items, files) {
  if (items.every((item, i) => item.file.id === files[i]?.id)) return items.push(...files.slice(items.length).map(slide));
  const at = files.findIndex((f) => f.id === ui.file().id);
  if (at < 0) return;
  items.splice(0, items.length, ...files.map(slide));
  items.forEach((_, i) => pswp.contentLoader.removeByIndex(i));
  pswp.currIndex = pswp.potentialIndex = at;
  pswp.mainScroll.itemHolders.forEach((holder, i) => pswp.setContent(holder, at - 1 + i, true));
  pswp.currSlide.setIsActive(true);
  pswp.dispatch("change"); // the arrows know where they are
}

// Near the end the page loads more, and the viewer goes on with it.
async function grow() {
  const { pswp, items } = ui;
  if (ui.busy || pswp.currIndex < items.length - 3) return;
  ui.busy = true;
  await page.more();
  if (!ui || ui.pswp !== pswp) return;
  sync(pswp, items, shownFiles());
  ui.busy = false;
  count();
}

const count = () => (ui.place.textContent = `${ui.pswp.currIndex + 1} / ${ui.items.length}${page.rest() ? "+" : ""}`);

function changed() {
  const f = ui.file();
  ui.name.textContent = f.name;
  count();
  paintFav(ui.fav, f);
  if (ui.panel) fillInfo();
  clearTimeout(ui.timer);
  // Safari throws after 100 history calls in 30 s, and holding an arrow key gets there.
  ui.timer = setTimeout(() => history.state?.viewer && history.replaceState(history.state, "", address(f.id)), 300);
  grow().catch(console.error);
}

const KEYS = { i: toggleInfo, d: () => follow(original(ui.file()), ui.file().name) };
function keydown(event) {
  const key = event.originalEvent;
  if (key.key === "Escape" && ui.panel) toggleInfo();
  else if (KEYS[key.key.toLowerCase()] && !key.ctrlKey && !key.metaKey && !key.altKey) KEYS[key.key.toLowerCase()]();
  else return;
  event.preventDefault();
}

async function openAt(at) {
  if (ui) return void ui.pswp.goTo(at);
  const here = address();
  const { default: PhotoSwipe } = await import("/vendor/photoswipe.esm.min.js");
  if (ui || here !== address()) return; // the owner went elsewhere meanwhile
  under = here;
  const items = shownFiles().map(slide);
  const arrow = (icon) => i3(icon).outerHTML;
  const pswp = new PhotoSwipe({
    dataSource: items, index: at, loop: false, bgOpacity: 1, mainClass: "vw3", counter: false, zoom: false, close: false,
    showHideAnimationType: still.matches ? "none" : "fade", arrowPrevSVG: arrow("chevron-left"), arrowNextSVG: arrow("chevron-right"), arrowPrevTitle: "Previous", arrowNextTitle: "Next",
    paddingFn: () => ({ top: BAR, bottom: phone.matches ? 0 : 24, left: 0, right: ui?.panel && !phone.matches ? DRAWER : 0 }),
  });
  let stepped = false; // closed by Back, so the address is right already
  ui = { pswp, items, file: () => items[pswp.currIndex].file, leave: () => (stepped = true) && pswp.close() };
  slides(pswp);
  pswp.on("keydown", keydown);
  pswp.on("change", changed);
  pswp.on("destroy", () => {
    clearTimeout(ui.timer);
    ui = null;
    if (!stepped && history.state?.viewer) history.back();
  });
  pswp.on("uiRegister", () => Object.assign(ui, frame(pswp)));
  pswp.init();
  changed();
}

function click(event) {
  const el = event.target.closest(".c-photo-tile");
  if (!el || selecting() || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  const { id } = fileOfTile(el);
  openAt(find(id)).then(() => !ui || history.state?.viewer || history.pushState({ viewer: true }, "", address(id)), (error) => {
    console.warn("The viewer did not load.", error.message);
    if (el.href) window.open(el.href, "_blank", "noopener"); // Drive shows it too
  });
}

export function startViewer(options) {
  page = options;
  for (const id of ["grid", "months"]) $(id).addEventListener("click", click);
}
