// Live Photos: a still and its short clip, two files in Drive, shown as one
// photo. The clip plays while the photo is held (pairLive finds the pairs).
import { ensureFreshDownload } from "./share-download.js";
import { h, i3 } from "./share-tools-v3.js";
import { inlineUrl, previewUrl } from "./share-urls.js";

const HOLD_MS = 250;
const SLIP = 10; // px a finger may move and still hold
const still = matchMedia("(prefers-reduced-motion: reduce)");

export const badge = () => h("span", "g-live tile-mark is-live", Object.assign(i3("live"), { ariaHidden: "false", ariaLabel: "Live Photo", role: "img" }));

// After a listing was drawn: the line that says how to play them.
export function sync(current) {
  const none = !current?.folders.some((folder) => folder.files.some((file) => file._clip));
  document.getElementById("live-note").hidden = none;
  document.getElementById("v3-show-live").hidden = none && document.getElementById("filter").value !== "live";
}

let live = null; // the open viewer: { instance, pill, file, clip, timer, from, held }

function say(icon, text, playing = false) {
  live.pill.replaceChildren(i3(icon), text);
  live.pill.setAttribute("aria-pressed", String(playing));
}
function rest() {
  if (still.matches) say("eye-off", "Motion off · still only");
  else say("live", "LIVE · hold to play");
  live.pill.disabled = still.matches;
}
function endClip() {
  if (!live?.clip) return;
  live.clip.pause();
  live.clip.remove();
  live.clip = null;
  rest();
}
function letGo() {
  clearTimeout(live.timer);
  live.from = null;
  endClip();
}

async function playClip(hold) {
  endClip();
  const el = Object.assign(document.createElement("video"), { className: "pswp-progressive-full vw3-clip", muted: true, playsInline: true, loop: hold });
  const { file } = live;
  const now = () => live?.clip === el;
  live.clip = el;
  say("live", "LIVE · loading", true);
  el.addEventListener("ended", endClip);
  try {
    await ensureFreshDownload(file._clip);
    if (!now()) return;
    el.src = previewUrl(file._clip) || inlineUrl(file._clip);
    live.instance.currSlide.content.element.append(el);
    await el.play();
    if (now()) say("live", hold ? "LIVE · playing while held" : "LIVE · playing", true);
  } catch {
    if (!now()) return; // let go before it began
    endClip();
    say("info", "Motion clip can’t play · still only");
  }
}

function press(event) {
  live.held = false;
  if (event.button || !live.file?._clip || still.matches || !event.target.closest(".pswp__item")) return;
  if (live.from) return letGo(); // a second finger zooms
  live.from = [event.clientX, event.clientY];
  live.timer = setTimeout(() => {
    live.held = true;
    void playClip(true);
  }, HOLD_MS);
}
function slip(event) {
  if (live.from && Math.hypot(event.clientX - live.from[0], event.clientY - live.from[1]) > SLIP) letGo();
}
const lift = () => live.from && letGo();

// The pill over an open Live Photo is a button too: a click or a key plays the clip once.
export function mountLive(instance) {
  const pill = h("button", "vw3-live t-label");
  pill.type = "button";
  pill.addEventListener("click", () => (live.clip ? endClip() : void playClip(false)));
  live = { instance, pill, file: null, clip: null, timer: 0, from: null, held: false }; // held: the tap that follows is not a zoom
  instance.element.append(pill);
  instance.scrollWrap.addEventListener("pointerdown", press);
  instance.scrollWrap.addEventListener("contextmenu", (event) => (live.from || live.clip) && event.preventDefault()); // a long press on a phone
  const page = { pointermove: slip, pointerup: lift, pointercancel: lift };
  for (const [type, run] of Object.entries(page)) addEventListener(type, run);
  for (const type of ["imageClickAction", "tapAction", "doubleTapAction"]) instance.on(type, (event) => live.held && event.preventDefault());
  instance.on("destroy", () => {
    letGo();
    for (const [type, run] of Object.entries(page)) removeEventListener(type, run);
    live = null;
  });
}
export function showLive(file) {
  letGo();
  live.file = file;
  live.pill.hidden = !file._clip;
  rest();
}
