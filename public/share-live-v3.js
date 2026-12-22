// Live Photos: a still and its short clip, two files in Drive, shown as one
// photo. The clip plays while the photo is held (pairLive finds the pairs).
import { ensureFreshDownload } from "./share-download.js";
import { h, i3 } from "./share-tools-v3.js";
import { inlineUrl, previewUrl } from "./share.js";

const HOLD_MS = 250;
const SLIP = 10; // px a finger may move and still hold
const still = matchMedia("(prefers-reduced-motion: reduce)");

export const badge = () => h("span", "g-live", i3("live"), "LIVE");

// After a listing was drawn: the line that says how to play them.
export function sync(current) {
  const none = !current?.folders.some((folder) => folder.files.some((file) => file._clip));
  document.getElementById("live-note").hidden = none;
  document.getElementById("v3-show-live").hidden = none && document.getElementById("filter").value !== "live";
}

// The pill over an open Live Photo. It is a button too: a click or a key plays the clip once.
export function mountLive(instance) {
  let file = null;
  let clip = null; // the playing video
  let timer = 0;
  let from = null; // where the finger went down
  let held = false; // the photo was held: the tap that follows is not a zoom
  const pill = h("button", "vw3-live t-label");
  pill.type = "button";

  function say(icon, text, playing = false) {
    pill.replaceChildren(i3(icon), text);
    pill.setAttribute("aria-pressed", String(playing));
  }
  function rest() {
    if (still.matches) say("eye-off", "Motion off · still only");
    else say("live", "LIVE · hold to play");
    pill.disabled = still.matches;
  }
  function end() {
    if (!clip) return;
    clip.pause();
    clip.remove();
    clip = null;
    rest();
  }
  function stop() {
    clearTimeout(timer);
    from = null;
    end();
  }
  async function play(hold) {
    end();
    const el = Object.assign(document.createElement("video"), { className: "pswp-progressive-full vw3-clip", muted: true, playsInline: true, loop: hold });
    clip = el;
    const mine = file;
    say("live", "LIVE · loading", true);
    el.addEventListener("ended", end);
    try {
      await ensureFreshDownload(mine._clip);
      if (clip !== el) return;
      el.src = previewUrl(mine._clip) || inlineUrl(mine._clip);
      instance.currSlide.content.element.append(el);
      await el.play();
      if (clip === el) say("live", hold ? "LIVE · playing while held" : "LIVE · playing", true);
    } catch {
      if (clip !== el) return; // let go before it began
      end();
      say("info", "Motion clip can’t play · still only");
    }
  }

  function down(event) {
    if (!file?._clip || still.matches || !event.target.closest(".pswp__item")) return;
    if (from) return stop(); // a second finger zooms
    held = false;
    from = [event.clientX, event.clientY];
    timer = setTimeout(() => {
      held = true;
      void play(true);
    }, HOLD_MS);
  }
  function move(event) {
    if (from && Math.hypot(event.clientX - from[0], event.clientY - from[1]) > SLIP) stop();
  }
  const up = () => from && stop();

  pill.addEventListener("click", () => (clip ? end() : void play(false)));
  instance.element.append(pill);
  instance.scrollWrap.addEventListener("pointerdown", down);
  instance.scrollWrap.addEventListener("contextmenu", (event) => (from || clip) && event.preventDefault()); // a long press on a phone
  addEventListener("pointermove", move);
  for (const type of ["pointerup", "pointercancel"]) addEventListener(type, up);
  for (const type of ["imageClickAction", "tapAction", "doubleTapAction"]) instance.on(type, (event) => held && event.preventDefault());
  instance.on("destroy", () => {
    stop();
    removeEventListener("pointermove", move);
    for (const type of ["pointerup", "pointercancel"]) removeEventListener(type, up);
  });
  return function show(next) {
    stop();
    file = next;
    pill.hidden = !file._clip;
    rest();
  };
}
