// The v3 viewer's Tools: turn, jump, fullscreen, filmstrip, motion, the quality
// mark and the list of shortcuts. The work itself is done by the shared engine.
import { STRIP_HEIGHTS, VIEWER_MOTION_LABELS, lightboxItems } from "./share-state.js";
import { trackEvent } from "./share-beacon.js";
import { normalizeViewerMotion } from "./share-viewer-engine.js";
import { rotationFor, syncAssetLadderVisibility, updateAssetLadder } from "./share-viewer-assets.js";
import { applyViewerTransition, toggleFilmstrip, toggleViewerFullscreen, toggleViewerMotion } from "./share-viewer-panels.js";
import { vs } from "./share-viewer-state.js";
import { applyStripScale } from "./share-viewer-strip.js";
import { GUIDE_SECTIONS, SHORTCUTS } from "./share-viewer-video.js";
import { resetCurrentRotation, rotateCurrentMedia, saveViewerMotion } from "./share-viewer.js";
import { h, i3 } from "./share-tools-v3.js";
import { aside, leave } from "./motion-v3.js";

const STRIP_KEY = "lhdb_strip_scale";
let tools = null; // { root, opener, extras, panel, sync, guide }

const jump = (by) => vs.pswp?.goTo(Math.max(0, Math.min(lightboxItems.length - 1, vs.pswp.currIndex + by)));
const filmstripShown = () => !vs.pswp?.element?.classList.contains("pswp-filmstrip-hidden");

// ---- Small parts ----

function press(cls, action, ...kids) {
  const el = h("button", cls, ...kids);
  el.type = "button";
  el.addEventListener("click", (event) => {
    event.stopPropagation();
    action();
  });
  return el;
}

function tool(icon, label, key, action, cls = "") {
  const el = press(`vw3-tool ${cls}`.trim(), () => {
    action();
    sync();
  }, i3(icon), h("span", "", label));
  if (key) el.append(h("kbd", "", key));
  return el;
}

function toggle(icon, label, key, action) {
  const box = h("input");
  box.type = "checkbox";
  box.setAttribute("role", "switch");
  box.addEventListener("change", () => {
    action();
    sync();
  });
  const el = h("label", "vw3-tool-line", i3(icon), h("span", "", label), h("kbd", "", key), h("span", "c-switch", box, h("span", "c-switch-track")));
  return { el, box };
}

function slider(label, { min, max, step, value, says }, change) {
  const range = h("input");
  Object.assign(range, { type: "range", min, max, step, value });
  range.setAttribute("aria-label", label);
  const out = h("output", "t-caption", says(value));
  range.setAttribute("aria-valuetext", says(value));
  range.addEventListener("input", () => {
    change(Number(range.value));
    out.textContent = says(Number(range.value));
    range.setAttribute("aria-valuetext", out.textContent);
  });
  return h("label", "vw3-tool-range", h("span", "t-caption", label), range, out);
}

// ---- What the sliders change ----

// The filmstrip keeps the size of the design until someone picks another one.
function showStripSize() {
  if (localStorage.getItem(STRIP_KEY)) tools.root.style.setProperty("--strip-s", `${STRIP_HEIGHTS[vs.stripScale - 1]}px`);
}

function sizeStrip(step) {
  vs.stripScale = step;
  localStorage.setItem(STRIP_KEY, String(step));
  showStripSize();
  applyStripScale(tools.root, true);
  trackEvent("filmstrip_size", `${STRIP_HEIGHTS[step - 1]} px`, { step });
}

function setMotion(change) {
  vs.viewerMotion = normalizeViewerMotion({ ...vs.viewerMotion, ...change });
  saveViewerMotion();
  sync();
}

function motionStyle() {
  const select = h("select", "vw3-tool-select", ...Object.entries(VIEWER_MOTION_LABELS).map(([mode, label]) => new Option(label, mode, false, mode === vs.viewerMotion.mode)));
  select.setAttribute("aria-label", "Style of the change");
  select.addEventListener("change", () => {
    setMotion({ mode: select.value, enabled: true });
    applyViewerTransition();
  });
  return h("label", "vw3-tool-range", h("span", "t-caption", "Style"), select);
}

// ---- The panel ----

function filmstripPart() {
  const { el, box } = toggle("filmstrip", "Filmstrip", "T", toggleFilmstrip);
  const size = slider("Size", { min: 1, max: STRIP_HEIGHTS.length, step: 1, value: vs.stripScale, says: (step) => `${STRIP_HEIGHTS[step - 1]} px` }, sizeStrip);
  return { el: h("section", "", el, size), sync: () => (box.checked = filmstripShown()) };
}

function motionPart() {
  const { el, box } = toggle("wand", "Animate between items", "A", toggleViewerMotion);
  const speed = slider("Speed", { min: 120, max: 700, step: 20, value: vs.viewerMotion.speed, says: (ms) => `${ms} ms` }, (ms) => setMotion({ speed: ms }));
  return { el: h("section", "", el, motionStyle(), speed), sync: () => (box.checked = vs.viewerMotion.enabled) };
}

function buttonsPart() {
  const many = lightboxItems.length > 1;
  const reset = tool("rotate-reset", "Straighten", "0", resetCurrentRotation);
  const full = tool("maximize", "Fullscreen", "F", () => void toggleViewerFullscreen());
  const el = h("div", "vw3-tool-grid",
    tool("rotate-left", "Turn left", "[", () => rotateCurrentMedia(-90)),
    tool("rotate-right", "Turn right", "]", () => rotateCurrentMedia(90)),
    ...(many ? [tool("chevrons-left", "Back 10", ",", () => jump(-10)), tool("chevrons-right", "Forward 10", ".", () => jump(10))] : []),
    reset, full,
    ...tools.extras.map(([icon, label, action]) => tool(icon, label, "", action, "is-narrow")));
  const syncButtons = () => {
    const turned = rotationFor(vs.pswp?.currSlide?.data?.file);
    reset.disabled = !turned;
    reset.querySelector("span").textContent = turned ? `Reset ${turned}°` : "Straighten";
    full.disabled = !document.fullscreenElement && !tools.root.requestFullscreen; // an iPhone has it for videos only
    full.querySelector("span").textContent = document.fullscreenElement ? "Leave fullscreen" : "Fullscreen";
  };
  return { el, sync: syncButtons };
}

// The panel beside the photo always stays while browsing here, so nothing is pinned.
const keysHere = [...SHORTCUTS.filter(([key]) => key !== "P"), ["Space", "Play or pause a video"], ["D", "Download the original"]];

// Below the filmstrip, so it never lies on the photo. What a key does stands beside it.
export function keyRow() {
  const does = [["←", "→", "Browse"], ["Space", "Play"], ["I", "Info"], ["D", "Download"], ["F", "Fullscreen"], ["?", "All shortcuts"], ["Esc", "Close"]];
  const row = h("div", "vw3-keys", ...does.map((part) => h("span", part[0] === "Space" ? "is-video" : "", ...part.slice(0, -1).map((key) => h("kbd", "", key)), part.at(-1))));
  row.setAttribute("aria-hidden", "true"); // the buttons above have names, and "?" lists the keys
  return row;
}

function guidePart() {
  const keys = h("dl", "vw3-guide-keys", ...keysHere.filter(([key]) => !tools.lacks.includes(key)).map(([key, does]) => h("div", "", h("dt", "", h("kbd", "", key)), h("dd", "t-body-small", does))));
  const words = GUIDE_SECTIONS.map(([title, lines]) => h("section", "", h("h3", "t-label", title), ...lines.filter((line) => !line.startsWith("Pin ")).map((line) => h("p", "t-caption", line))));
  return h("div", "vw3-guide", keys, ...words);
}

function draw(guide) {
  const title = guide ? "Shortcuts and tips" : "Tools";
  const close = press("vw3-icon", closeTools, i3("close"));
  close.setAttribute("aria-label", `Close ${title.toLowerCase()}`);
  const parts = guide ? [] : [buttonsPart(), ...(lightboxItems.length > 1 ? [filmstripPart()] : []), motionPart()];
  const other = guide
    ? tool("arrow-left", "All tools", "", () => openTools(false), "is-wide")
    : tool("help", "Shortcuts and tips", "?", () => openTools(true), "is-wide");
  tools.sync = () => parts.forEach((part) => part.sync());
  tools.guide = guide;
  tools.panel.setAttribute("aria-label", title);
  tools.panel.replaceChildren(h("header", "", h("h2", "t-heading", title), close), ...(guide ? [guidePart()] : parts.map((part) => part.el)), other);
  sync();
  close.focus({ preventScroll: true });
}

function sync() {
  if (tools?.panel) tools.sync();
}

export function openTools(guide = false) {
  if (!tools) return;
  if (!tools.panel) {
    tools.panel = h("section", "vw3-tools");
    for (const type of ["pointerdown", "wheel", "click"]) tools.panel.addEventListener(type, (event) => event.stopPropagation());
    tools.root.append(tools.panel);
    tools.opener.setAttribute("aria-expanded", "true");
  }
  draw(guide);
}

export function closeTools() {
  if (!tools?.panel) return false;
  const hadFocus = tools.panel.contains(document.activeElement);
  leave(tools.panel, aside());
  tools.panel = null;
  tools.opener.setAttribute("aria-expanded", "false");
  if (hadFocus) tools.opener.focus({ preventScroll: true });
  return true;
}

// Pressing the same thing again closes it.
export function toggleTools(guide = false) {
  if (tools?.panel && tools.guide === guide) closeTools();
  else openTools(guide);
}

// `extras` are shown on a phone only, where the bar has no room for them.
// `lacks` names the shortcuts of the list that this page does not have.
export function mountTools(instance, opener, extras, lacks = []) {
  tools = { root: instance.element, opener, extras, lacks, panel: null, sync: null, guide: false };
  showStripSize();
  vs.syncRotationUi = sync;
  document.addEventListener("fullscreenchange", sync);
  instance.scrollWrap?.addEventListener("pointerdown", closeTools);
  instance.on("destroy", () => {
    document.removeEventListener("fullscreenchange", sync);
    tools = null;
  });
}

// Keys of the shared engine that also show in the panel.
const shown = (action) => () => {
  action();
  sync();
};
export const toolKeys = {
  t: shown(toggleFilmstrip), T: shown(toggleFilmstrip),
  a: shown(toggleViewerMotion), A: shown(toggleViewerMotion),
  "?": () => toggleTools(true),
};

// Space plays and pauses, unless it presses the button that has the focus.
export function playKey(event) {
  const play = event.key === " " && !event.target.closest?.("button, input, textarea, a") && vs.pswp?.currSlide?.container?.querySelector("[data-video-play]");
  if (!play) return false;
  event.preventDefault();
  play.click();
  return true;
}

// ---- Which quality is on the screen ----

const QUALITY = {
  "base-ready": "Preview", "max-fetching": "Preview", "max-presenting": "High quality", "max-ready": "High quality", intent: "High quality",
  "full-fetching": "Loading full quality", "full-presenting": "Loading full quality", "full-ready": "Full quality",
};
export const qualityWords = ({ key }, { failedTier, assetWidth, assetHeight }) => {
  if (key === "failed") return failedTier === "full" ? "Full quality did not load" : "Only the preview loaded";
  return key === "full-ready" && assetWidth ? `Full quality · ${assetWidth} × ${assetHeight}` : QUALITY[key];
};

// The engine finds the parts by these class names and fills them.
export function qualityMark(file) {
  const rail = h("span", "pswp-asset-progress", h("i"));
  rail.ariaHidden = "true"; // the words beside it say the same
  const el = h("span", "vw3-quality t-caption", h("span", "pswp-asset-lamp"), h("span", "pswp-asset-label"), rail);
  vs.assetLadderElement = el;
  updateAssetLadder();
  syncAssetLadderVisibility(file);
  return el;
}
