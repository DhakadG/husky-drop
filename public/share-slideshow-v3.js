// The slideshow: photos and videos of the open folder, one after the other, over
// the whole screen. Nothing here touches the DOM at import.
import { crumbs, current, lightboxItems, meta } from "./share-state.js";
import { trackEvent } from "./share-beacon.js";
import { ensureFreshDownload } from "./share-download.js";
import { createMusic } from "./share-music-v3.js";
import { leave } from "./motion-v3.js";
import { h, i3 } from "./share-tools-v3.js";
import { slideAfter, total, unseen } from "./share-viewer-parts-v3.js";
import { loadNextPage } from "./share.js";
import { inlineUrl, previewUrl, thumbUrl } from "./share-urls.js";

const KEY = "lhdb_show";
const SECONDS = [3, 5, 10];
const HIDE_MS = 3000;
const NEAR = 5; // photos before the end at which the next page is asked for
const FRESH_MS = 90_000;
const still = matchMedia("(prefers-reduced-motion: reduce)");

let show = null; // the running slideshow

function saved() {
  try {
    const was = JSON.parse(localStorage.getItem(KEY)) || {};
    return { seconds: SECONDS.includes(was.seconds) ? was.seconds : 5, full: was.full !== false, shuffle: was.shuffle === true, loop: was.loop === true, music: false };
  } catch {
    return { seconds: 5, full: true, shuffle: false, loop: false, music: false };
  }
}
function save({ music, ...rest }) {
  try {
    localStorage.setItem(KEY, JSON.stringify(rest));
    return true;
  } catch {
    return false; // storage is blocked: the choice counts for this slideshow
  }
}

const isVideo = (file) => /^video\//.test(file.mime);
const clock = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const size = () => total(lightboxItems.length, current?.folders, current?.summary);

function shuffled(list) {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Files of pages that arrived after the start go to the end.
function refill() {
  const fresh = unseen(show.queue, lightboxItems);
  show.queue.push(...(show.set.shuffle ? shuffled(fresh) : fresh));
}

const unread = () => (show.album === current ? current?.folders.find((f) => f.nextPageToken) : null);

// True when a page came, false when it did not, null when none can be asked for.
async function more() {
  const folder = unread();
  const going = folder && loadNextPage(folder);
  if (!going) return null;
  const came = await going;
  if (show) refill();
  return Boolean(came);
}

// ---- One slide ----

async function photoSlide(file) {
  if (file.thumbsExpireAt && file.thumbsExpireAt - Date.now() < FRESH_MS) await ensureFreshDownload(file, true);
  const img = Object.assign(new Image(), { alt: file.name, className: "w3-media", referrerPolicy: "no-referrer", src: thumbUrl(file, "max") });
  await img.decode();
  return img;
}

async function videoSlide(file) {
  await ensureFreshDownload(file);
  const el = Object.assign(document.createElement("video"), { className: "w3-media", playsInline: true, preload: "auto", src: previewUrl(file) || inlineUrl(file) });
  if (file.thumb) el.poster = thumbUrl(file, "max");
  return el;
}

function place(el) {
  const before = show.stage.querySelectorAll(".w3-media");
  show.stage.prepend(el);
  requestAnimationFrame(() => el.classList.add("is-on"));
  for (const old of before) {
    old.classList.remove("is-on");
    old.pause?.();
    setTimeout(() => old.remove(), still.matches ? 0 : 700);
  }
}

function later(ms) {
  clearTimeout(show.timer);
  if (show.playing) show.timer = setTimeout(() => step(1), ms);
}

// A browser may refuse sound without a tap on this page.
const start = (el) => el.play().catch((err) => {
  if (err.name === "AbortError") return; // paused before it began
  if (err.name !== "NotAllowedError") throw err;
  el.muted = true;
  return show?.playing && show.video === el ? el.play() : undefined;
});

function run(el) {
  const mine = show.turn;
  start(el).catch(() => show?.turn === mine && later(show.set.seconds * 1000));
}

function follow(el, file) {
  const mine = show.turn;
  const now = () => show && show.turn === mine;
  clearTimeout(show.timer); // set by a change while the clip was on its way
  el.addEventListener("ended", () => now() && step(1));
  el.addEventListener("error", () => now() && later(show.set.seconds * 1000)); // the poster stands in for a clip this browser cannot play
  el.addEventListener("timeupdate", () => {
    if (!now()) return;
    if (show.set.full) say("play", `Video plays to the end · ${clock(el.currentTime)} / ${clock(el.duration || 0)}`, true);
    else if (el.currentTime >= show.set.seconds) step(1);
  });
  show.video = el;
  show.music?.pause();
  if (show.playing) run(el);
}

async function display() {
  const mine = ++show.turn;
  const file = show.queue[show.at];
  clearTimeout(show.timer);
  show.video = null;
  paint();
  if (show.queue.length - show.at <= NEAR) more().catch(() => {}); // the next slide asks again
  const el = await (isVideo(file) ? videoSlide(file) : photoSlide(file)).catch(() => null);
  if (!show || show.turn !== mine) return;
  if (!el) return missed();
  show.misses = 0;
  place(el);
  if (isVideo(file)) return follow(el, file);
  if (show.playing) show.music?.play();
  later(show.set.seconds * 1000);
  const next = show.queue[show.at + 1];
  if (next && !isVideo(next)) photoSlide(next).catch(() => {}); // warm the cache
}

// One broken photo is skipped. Several in a row mean that the network is gone.
function missed() {
  show.misses += 1;
  if (show.misses < 3) return later(1000);
  stall();
}
function stall() {
  toggle(false);
  say("wifi-off", "The photos don’t load. Check your connection, then press play.", true);
}

function step(by) {
  if (!show) return;
  const to = slideAfter({ at: show.at, by, length: show.queue.length, unread: Boolean(unread()), loop: show.set.loop });
  if (to === "end") return finish();
  if (to === "more") return void readOn();
  show.at = to;
  void display();
}

// The last loaded slide of an album with more pages: read one, then go on.
async function readOn() {
  const mine = ++show.turn;
  clearTimeout(show.timer);
  const came = await more().catch(() => false);
  if (!show || show.turn !== mine) return;
  if (came === false) return stall();
  if (came) return step(1);
  if (!show.set.loop) return finish();
  show.at = 0;
  void display();
}

function finish() {
  show.turn += 1;
  clearTimeout(show.timer);
  show.music?.pause();
  show.video?.pause();
  show.root.classList.add("is-over");
  const minutes = Math.max(1, Math.round((Date.now() - show.since) / 60_000));
  const again = press("c-button w3-again", "", () => restart(), i3("refresh"), "Play again");
  show.end.replaceChildren(h("h2", "t-title", `That’s all ${show.queue.length.toLocaleString("en-GB")}`), h("p", "t-body-small", `${meta.label || "Shared files"} · ${minutes} min`),
    h("div", "", again, press("c-button is-primary", "", close, i3("images"), "Back to album")));
  again.focus();
}

function restart() {
  show.root.classList.remove("is-over");
  show.end.replaceChildren();
  Object.assign(show, { at: 0, since: Date.now(), playing: true });
  void display();
}

// ---- Controls ----

function press(cls, label, action, ...kids) {
  const el = h("button", cls, ...kids);
  el.type = "button";
  if (label) el.setAttribute("aria-label", label);
  el.addEventListener("click", (event) => {
    event.stopPropagation();
    action();
  });
  return el;
}

function say(icon, text, stay = false) {
  if (show.said !== text) show.note.replaceChildren(i3(icon), h("span", "", text));
  show.said = text;
  show.note.classList.toggle("is-on", stay);
}

function paint() {
  const file = show.queue[show.at];
  const count = Math.max(size(), show.queue.length);
  show.where.textContent = `${show.at + 1} / ${count.toLocaleString("en-GB")} · ${isVideo(file) ? file.name : crumbs.at(-1)?.name || meta.label || ""}`;
  show.bar.style.scale = `${(show.at + 1) / count} 1`;
  show.play.replaceChildren(i3(show.playing ? "pause" : "play"));
  show.play.setAttribute("aria-label", show.playing ? "Pause" : "Play");
  if (still.matches) say("info", "Reduced motion: no fade or pan");
  else say("play", `Slideshow · ${show.set.seconds} s · music ${show.set.music ? "on" : "off"}`);
}

// The controls go away while it plays and nobody moves.
function awake() {
  show.root.classList.remove("is-idle");
  clearTimeout(show.idle);
  show.idle = setTimeout(() => show?.playing && show.sheet.hidden && show.root.classList.add("is-idle"), HIDE_MS);
}

function toggle(on = !show.playing) {
  show.playing = on;
  if (on) {
    show.misses = 0;
    if (show.video) run(show.video);
    else if (show.stage.querySelector(".w3-media.is-on")) later(show.set.seconds * 1000);
    else void display();
  } else {
    clearTimeout(show.timer);
    show.video?.pause();
  }
  show.music?.[on && !show.video ? "play" : "pause"]();
  paint();
  awake();
}

function setMusic(on) {
  if (on) show.music ??= createMusic();
  show.music?.[on && show.playing && !show.video ? "play" : "pause"]();
  if (!on && show.music) {
    show.music.stop().catch(() => {});
    show.music = null;
  }
}

function change(key, value) {
  show.set[key] = value;
  save(show.set);
  if (key === "music") setMusic(value);
  if (key === "shuffle") {
    const seen = show.queue.slice(0, show.at + 1);
    const rest = lightboxItems.filter((file) => !seen.includes(file));
    show.queue = [...seen, ...(value ? shuffled(rest) : rest)];
  }
  if (key === "seconds" && !show.video) later(value * 1000);
  paint();
}

function toggleRow(key, icon, label) {
  const input = Object.assign(h("input"), { type: "checkbox", checked: show.set[key] });
  input.setAttribute("role", "switch");
  input.addEventListener("change", () => change(key, input.checked));
  return h("label", "w3-row", i3(icon), h("span", "t-body-small", label), h("span", "c-switch", input, h("span", "c-switch-track")));
}

function settings() {
  const times = h("div", "w3-times", ...SECONDS.map((n) => {
    const input = Object.assign(h("input"), { type: "radio", name: "w3-seconds", checked: show.set.seconds === n });
    input.addEventListener("change", () => change("seconds", n));
    return h("label", "c-filter-chip", input, `${n} s`);
  }));
  times.setAttribute("role", "radiogroup");
  times.setAttribute("aria-label", "Time per photo");
  show.sheet.replaceChildren(h("header", "", h("b", "t-label", "Slideshow"), press("c-icon-button", "Close settings", () => openSheet(false), i3("close"))),
    h("span", "w3-label t-label", i3("clock"), "Time per photo"), times,
    toggleRow("music", "volume", "Music"), toggleRow("full", "video", "Play videos in full"), toggleRow("shuffle", "shapes", "Shuffle"), toggleRow("loop", "refresh", "Loop at the end"),
    h("p", "t-caption", "Music is off unless you turn it on."));
}

function openSheet(on) {
  if (on) settings();
  show.sheet.hidden = !on;
  show.gear.setAttribute("aria-expanded", String(on));
  (on ? show.sheet.querySelector("button") : show.gear).focus();
  awake();
}

function keydown(event) {
  event.stopPropagation(); // the photo viewer may be open below
  awake();
  if (show.root.classList.contains("is-over") || event.target.closest(".w3-sheet")) return;
  const run = { ArrowRight: () => step(1), ArrowLeft: () => step(-1), " ": () => event.target.closest("button") || toggle() }[event.key];
  if (!run) return;
  if (event.key !== " " || !event.target.closest("button")) event.preventDefault();
  run();
}

// ---- Opening and closing ----

function build() {
  const bar = h("span", "w3-bar", h("i", ""));
  const where = h("span", "w3-where t-body-small");
  const play = press("w3-round is-big", "Pause", () => toggle());
  const gear = press("w3-round", "Slideshow settings", () => openSheet(show.sheet.hidden), i3("sliders"));
  const foot = h("footer", "w3-foot", bar, where, h("div", "w3-mid", press("w3-round", "Previous", () => step(-1), i3("chevron-left")), play, press("w3-round", "Next", () => step(1), i3("chevron-right"))),
    h("div", "w3-end", gear, press("w3-round", "Close the slideshow", close, i3("close"))));
  const note = h("p", "w3-note t-body-small");
  const sheet = h("section", "w3-sheet");
  sheet.hidden = true;
  sheet.dataset.theme = "light";
  sheet.setAttribute("aria-label", "Slideshow settings");
  const end = h("div", "w3-over");
  const stage = h("div", "w3-stage");
  const screen = h("div", "w3-screen", stage, note, foot, sheet, end);
  const root = h("dialog", "w3", screen);
  root.dataset.theme = "dark";
  root.setAttribute("aria-label", "Slideshow");
  return { root, screen, stage, note, sheet, end, play, gear, where, bar: bar.firstChild };
}

function wire({ root, screen, sheet, stage }) {
  root.addEventListener("keydown", keydown);
  for (const type of ["wheel", "pointerdown", "click"]) root.addEventListener(type, (event) => event.stopPropagation());
  root.addEventListener("pointermove", awake);
  stage.addEventListener("click", () => {
    if (!sheet.hidden) return openSheet(false);
    if (show.root.classList.contains("is-idle")) awake();
    else toggle();
  });
  root.addEventListener("cancel", (event) => {
    event.preventDefault();
    if (sheet.hidden) close();
    else openSheet(false);
  });
  screen.addEventListener("fullscreenchange", () => !document.fullscreenElement && show && close());
}

const lock = () => navigator.wakeLock?.request("screen").then((held) => {
  if (show) show.lock = held;
  else void held.release();
}, () => {});
const visible = () => {
  if (!show) return;
  if (document.hidden) toggle(false);
  else void lock();
};

function close() {
  if (!show) return;
  const { root, music, timer, idle, video: clip, done, queue, at, lock: held } = show;
  show = null;
  clearTimeout(timer);
  clearTimeout(idle);
  clip?.pause();
  document.removeEventListener("visibilitychange", visible);
  music?.stop().catch(() => {});
  held?.release().catch(() => {});
  if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  leave(root, { opacity: 0 }); // still open meanwhile: a closed dialog is not shown
  done(queue[at]);
}

// `from` is the photo to start at. `done` gets the photo it stopped at.
export function startSlideshow(from, done = () => {}) {
  if (show || !lightboxItems.length) return;
  const set = saved();
  const at = Math.max(0, lightboxItems.indexOf(from));
  const parts = build();
  show = { ...parts, set, done, album: current, at, turn: 0, misses: 0, playing: true, since: Date.now(), timer: 0, idle: 0, video: null, music: null, lock: null, said: "",
    queue: set.shuffle ? [lightboxItems[at], ...shuffled(lightboxItems.filter((_, i) => i !== at))] : [...lightboxItems] };
  if (set.shuffle) show.at = 0;
  wire(parts);
  (document.querySelector(".pswp") || document.body).append(parts.root);
  parts.root.showModal();
  parts.play.focus();
  parts.screen.requestFullscreen?.().catch(() => {}); // an iPhone has none; the page is covered anyway
  void lock();
  document.addEventListener("visibilitychange", visible);
  void display();
  awake();
  trackEvent("slideshow_start", String(lightboxItems.length));
}
