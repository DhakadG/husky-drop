// Arukura v3 sounds: six short tones, made here and not downloaded. One listener for the whole page.
// On for the owner and off for guests, until somebody presses a `data-sound` switch.
const KEY = "arukura-sound";
// Each tone: start and end pitch (Hz), length (s), loudness, delay (s). "off" is "on" backwards, like the name.
export const SOUNDS = {
  tap: [[1500, 1100, 0.035, 0.05]],
  on: [[620, 620, 0.06, 0.05], [930, 930, 0.09, 0.05, 0.055]],
  off: [[930, 930, 0.06, 0.05], [620, 620, 0.09, 0.05, 0.055]],
  open: [[420, 680, 0.12, 0.045]],
  done: [[784, 784, 0.1, 0.05], [1047, 1047, 0.1, 0.05, 0.07], [1568, 1568, 0.2, 0.045, 0.14]],
  error: [[330, 262, 0.14, 0.07], [247, 196, 0.18, 0.07, 0.11]],
};

export function render(ctx, name, at = ctx.currentTime) {
  for (const [from, to, length, loud, delay = 0] of SOUNDS[name]) {
    const start = at + delay;
    const tone = new OscillatorNode(ctx, { type: "triangle", frequency: from });
    const volume = new GainNode(ctx, { gain: 0 });
    tone.frequency.exponentialRampToValueAtTime(to, start + length);
    volume.gain.setValueAtTime(0, start);
    volume.gain.linearRampToValueAtTime(loud, start + 0.004); // no click at the start
    volume.gain.exponentialRampToValueAtTime(0.0001, start + length);
    tone.connect(volume).connect(ctx.destination);
    tone.start(start);
    tone.stop(start + length);
  }
}

const switches = () => [...document.querySelectorAll("[data-sound]")];
function isOn() {
  try {
    const kept = localStorage.getItem(KEY);
    if (kept) return kept === "1";
  } catch (error) {
    console.warn("No storage, so the choice for sounds is not kept.", error);
  }
  return switches().some((el) => el.dataset.sound === "on");
}

let on = false;
let ctx = null;
let sleep = 0;
let last = 0;
let touched = 0; // when the person last did something: a sound never comes by itself
const busy = () => !!document.querySelector("dialog.w3[open]") || [...document.querySelectorAll("video")].some((v) => !v.paused && !v.muted);

// `later`: the end of something long, such as an upload, may sound without a press just before.
export function sound(name, later = false) {
  const now = Date.now();
  if (!on || (!later && now - touched > 10_000) || now - last < 50 || busy()) return;
  last = now;
  ctx ||= new AudioContext();
  clearTimeout(sleep);
  sleep = setTimeout(() => ctx.suspend(), 2000); // a phone keeps its speaker awake otherwise
  ctx.resume().then(() => render(ctx, name)).catch((error) => console.warn("No sound.", error.message));
}

function paint() {
  for (const el of switches()) {
    el.checked = on; // a real switch
    el.setAttribute(el.type === "checkbox" ? "aria-checked" : "aria-pressed", String(on));
    const state = el.querySelector(".t-caption");
    if (state) state.textContent = on ? "On" : "Off";
    el.querySelector("use")?.setAttribute("href", `/icons-v3.svg#${on ? "volume" : "volume-off"}`);
  }
}
function set(next) {
  on = next;
  paint();
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch (error) {
    console.warn("The choice for sounds is not kept.", error);
  }
  sound("on");
}

function clicked(event) {
  if (!event.isTrusted) return;
  const el = event.target.closest("button, a[href], summary");
  if (!el || el.disabled) return;
  touched = Date.now();
  if (el.dataset.sound) return set(!on);
  if (el.popoverTargetElement) return; // the menu that opens has its own
  if (!el.hasAttribute("aria-pressed")) return sound("tap");
  setTimeout(() => sound(el.getAttribute("aria-pressed") === "true" ? "on" : "off")); // after the page has changed it
}
function changed(event) {
  const el = event.target;
  if (!event.isTrusted || el.type !== "checkbox") return;
  touched = Date.now();
  if (!el.dataset.sound) return sound(el.checked ? "on" : "off");
  event.stopImmediatePropagation(); // it is no setting to save
  set(el.checked);
}
const opened = (event) => event.newState === "open" && Date.now() - touched < 600 && event.target.matches("[popover]") && sound("open");

export function startSounds() {
  on = isOn();
  paint();
  addEventListener("click", clicked, true);
  addEventListener("change", changed, true);
  addEventListener("toggle", opened, true);
}
if (globalThis.document?.querySelectorAll && globalThis.addEventListener) startSounds();
