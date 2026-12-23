// The bar at the top of the library, and the menu for the size of the photos.
import { $, h, i3 } from "./admin-dom-v3.js";

// It leaves while you scroll down and is back as soon as you scroll up.
const FAR = 80; // px from the top where it always stays
const TURN = 12; // px the other way before it moves, so a shaking finger does nothing
const bar = document.querySelector(".b3-bar");
const busy = () => !$("hits").hidden || !$("select-off").hidden || !!bar.querySelector("#q:focus, :focus-visible") || !!bar.querySelector(".c-menu:popover-open");
let last = 0;
let since = 0; // how far it went in one direction

export function barAway(y, was, run, height) {
  if (y < FAR || Math.abs(y - was) > height) return false; // a jump is the page, not a hand
  if (run > TURN) return true;
  return run < -TURN ? false : null; // null: as it is
}

// The day or month under the bar, once its own title is behind it.
function month() {
  const box = bar.getBoundingClientRect();
  const at = document.elementFromPoint(box.left + 40, bar.offsetHeight + 60)?.closest(".b3-month");
  const title = at?.firstElementChild;
  $("bar-month").textContent = title && title.getBoundingClientRect().bottom < bar.offsetHeight ? title.textContent : "";
}

export function startBar() {
  addEventListener("scroll", () => {
    const y = Math.max(0, scrollY); // iOS goes above the top
    since = Math.sign(y - last) === Math.sign(since) ? since + y - last : y - last;
    const away = busy() ? false : barAway(y, last, since, innerHeight);
    last = y;
    bar.classList.toggle("is-stuck", y > 8);
    if (away !== null) bar.classList.toggle("is-away", away);
    month();
  }, { passive: true });
  bar.addEventListener("focusin", () => bar.classList.remove("is-away"));
}

export const SIZES = { XS: "Tiny", S: "Small", M: "Medium", L: "Large", XL: "Huge" };

// The menu stays open, so that the sizes can be compared.
export function startSizes(size, change) {
  const items = Object.entries(SIZES).map(([key, name]) => {
    const item = h("button", "c-menu__item b3-size", h("i", `b3-size-art is-${key.toLowerCase()}`), h("span", "", name), i3("check"));
    item.type = "button";
    item.setAttribute("role", "menuitemradio");
    item.addEventListener("click", () => pick(key));
    return [key, item];
  });
  const paint = (key) => {
    for (const [k, item] of items) item.setAttribute("aria-checked", String(k === key));
    $("view").lastElementChild.textContent = SIZES[key];
    $("view").setAttribute("aria-label", `Photo size: ${SIZES[key].toLowerCase()}. Change it`);
  };
  const pick = (key) => {
    if (key === size) return;
    size = key;
    paint(key);
    change(key);
  };
  $("sizes").replaceChildren(...items.map(([, item]) => item));
  $("sizes").addEventListener("keydown", (event) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const all = items.map(([, item]) => item);
    all.at((all.indexOf(document.activeElement) + step) % all.length).focus();
  });
  paint(size);
}
