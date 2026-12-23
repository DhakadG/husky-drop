// Arukura v3 motion that needs JavaScript. Every movement is an extra on top of a page that is
// already in its new state, so nothing waits for one and nothing breaks when one is cut off.
const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches; // asked each time: it can change
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const spring = (name) => {
  const curve = getComputedStyle(document.documentElement).getPropertyValue(`--spring-${name}`).trim();
  return curve && CSS.supports("transition-timing-function", curve) ? curve : EASE;
};

export const play = (el, frames, options) => (!el?.animate || still() ? null : el.animate(frames, { duration: 220, easing: EASE, ...options }));

// Takes something off the page after it has faded. It is out of reach at once, and gone at once when there is no motion.
export function leave(el, to = { opacity: 0, scale: 0.96 }) {
  const out = play(el, [{}, to], { duration: 150, easing: "ease-in", fill: "forwards" });
  if (!out) return el.remove();
  el.inert = true;
  out.finished.catch(() => {}).then(() => el.remove());
}
export const aside = () => (matchMedia("(max-width: 640px)").matches ? { translate: "0 60%", opacity: 0 } : { translate: "24px 0", opacity: 0 });

// Rows that appear together come one after the other; from the eleventh on they are just there.
let burst = 0;
export function enter(el) {
  if (!burst) requestAnimationFrame(() => { burst = 0; });
  if (burst < 10) play(el, [{ opacity: 0, transform: "translateY(8px)" }, {}], { delay: burst * 30, fill: "backwards" });
  burst += 1;
}

// A number that changed rolls in. `key` says which number it is, because the node may be new.
const numbers = new Map();
export function roll(el, key) {
  const was = numbers.get(key);
  numbers.set(key, el.textContent);
  if (was !== undefined && was !== el.textContent) play(el, [{ opacity: 0, transform: "translateY(0.5em)" }, {}], { duration: 300 });
}

const near = (r) => r.width > 0 && r.bottom > -200 && r.top < innerHeight + 200;

// Things that change place glide there: call it before the change, and the answer after it.
export function glide(list, ms = 280) {
  if (still()) return () => {};
  const from = new Map([...list].map((el) => [el, el.getBoundingClientRect()]).filter(([, r]) => near(r)));
  return () => {
    const moves = [...from].map(([el, a]) => [el, a, el.getBoundingClientRect()]).filter(([el, , b]) => el.isConnected && near(b));
    for (const [el, a, b] of moves) play(el, [{ transformOrigin: "0 0", transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${a.width / b.width}, ${a.height / b.height})` }, { transformOrigin: "0 0", transform: "none" }], { duration: ms, easing: "cubic-bezier(0.2, 0, 0, 1)" });
  };
}

// A copy of the photo flies between its tile and the viewer. It lies over the page and takes no
// clicks, so the viewer opens and closes at once, whatever happens to the copy. On the way in the
// viewer fades in below it; on the way out its dark background fades away behind it.
export function fly(img, from, to, { viewer, slide, dim = 1 }) {
  if (still()) return;
  const closing = !viewer;
  const duration = closing ? 190 : 320;
  const sky = document.createElement("div");
  sky.className = closing ? "v3-flight is-closing" : "v3-flight";
  sky.setAttribute("aria-hidden", "true");
  sky.style.setProperty("--dim", dim);
  document.body.append(sky);
  setTimeout(() => sky.remove(), duration); // a hidden tab may never finish an animation
  if (!closing) play(viewer, [{ opacity: 0 }, { opacity: 1 }], { duration: 220 });
  if (!img?.currentSrc || !from?.width || !to?.width) return; // no photo to move: only the fade
  const copy = Object.assign(document.createElement("img"), { alt: "", src: img.currentSrc });
  copy.style.cssText = `left:${to.left}px;top:${to.top}px;width:${to.width}px;height:${to.height}px`;
  sky.append(copy);
  if (!closing) play(slide, [{ opacity: 0 }, { opacity: 0 }], { duration });
  play(copy, [{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) scale(${from.width / to.width}, ${from.height / to.height})` }, { transform: "none" }], { duration, easing: closing ? EASE : spring("shared") });
}

export const onScreen = (r) => r.width > 0 && r.bottom > 0 && r.top < innerHeight;

// A phone sheet follows the finger from its handle and closes when it is pulled down. Letting go
// earlier brings it back; the way there is the transition in v3-motion.css.
export function dragSheet(sheet, close) {
  let start = null;
  sheet.addEventListener("pointerdown", (e) => {
    if (e.target.closest("button") || !e.target.closest("header, .g3-handle") || !matchMedia("(max-width: 640px)").matches) return;
    start = { y: e.clientY, at: e.timeStamp };
    sheet.setPointerCapture(e.pointerId);
    sheet.classList.add("is-dragged");
  });
  sheet.addEventListener("pointermove", (e) => {
    if (!start) return;
    const d = e.clientY - start.y;
    sheet.style.translate = `0 ${d < 0 ? d / (4 - 0.02 * d) : d}px`; // upwards it only gives a little
  });
  const release = (e) => {
    if (!start) return;
    const d = e.type === "pointerup" ? e.clientY - start.y : 0;
    const speed = d / Math.max(1, e.timeStamp - start.at);
    start = null;
    sheet.classList.remove("is-dragged");
    sheet.style.translate = "";
    if (d > 96 || (d > 24 && speed > 0.5)) close();
  };
  for (const type of ["pointerup", "pointercancel"]) sheet.addEventListener(type, release);
}
