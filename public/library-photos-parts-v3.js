// What the parts of "To Google Photos" share: the owner's choice, rows and tiles.
import { h, i3 } from "./admin-dom-v3.js";
import { picture } from "./library-dupe-parts-v3.js";
import { button } from "./library-found-v3.js";

const TILES_AT_ONCE = 60;
const KEY = "b3-photos-";

// ---- The choice, kept on this device until it is sent. `off`: left out by hand, `first`: goes in place of its other copies, `to`: chosen albums, `names`: of new albums, `set`: dates and cameras that the owner filled in ----

export function choice(folder) {
  try {
    const { off = [], first = [], by = "", names = {}, to = {}, set = {} } = JSON.parse(localStorage.getItem(KEY + folder)) || {};
    return { off: new Set(off), first: new Set(first), by, names, to, set };
  } catch {
    return { off: new Set(), first: new Set(), by: "", names: {}, to: {}, set: {} };
  }
}
export function save({ group, pick }) {
  try {
    localStorage.setItem(KEY + group, JSON.stringify({ off: [...pick.off], first: [...pick.first], by: pick.by, names: pick.names, to: pick.to, set: pick.set }));
  } catch (error) {
    console.warn("The choice lasts until the page is closed.", error);
  }
}
export function leave(view, files, yes) {
  for (const f of files) yes ? view.pick.off.add(f.id) : view.pick.off.delete(f.id);
  save(view);
  view.redraw();
}
export const going = (view, files) => files.filter((f) => !view.pick.off.has(f.id));

// ---- Drawing ----

export const line = (icon, title, text, ...acts) => h("div", "b3-tree-row", i3(icon), h("span", "b3-file-text", h("span", "t-label", title), h("span", "t-caption", text)), ...acts);
export const row = (...args) => h("li", "", line(...args));
export const section = (title, text, ...rows) => h("section", "b3-dupe b3-tree", h("div", "", h("h2", "t-label", title), h("p", "t-caption", text)), h("ul", "", ...rows));
export const go = (href, cls, ...kids) => {
  const a = Object.assign(h("a", cls, ...kids), { href });
  a.dataset.go = "";
  return a;
};

// A press leaves the file out, or puts it back. `place` tells two tiles of one file apart.
export function tile(view, f, place = "", named = false) {
  const off = view.pick.off.has(f.id);
  const b = button(`b3-send${off ? " is-off" : ""}`, () => leave(view, [f], !off), picture(f), h("span", "b3-send-mark", i3(off ? "close" : "check")));
  b.dataset.file = `${place} ${f.id}`;
  b.setAttribute("aria-pressed", String(!off));
  b.setAttribute("aria-label", f.name);
  b.title = f.name;
  return h("li", "", b, ...(named ? [h("span", "t-caption b3-send-name", f.name)] : []));
}

export function lookButton(view, key, name) {
  const open = view.open.has(key);
  const look = button("c-button is-secondary is-s", () => {
    open ? view.open.delete(key) : view.open.set(key, TILES_AT_ONCE);
    view.redraw();
  }, i3(open ? "chevron-down" : "eye"), open ? "Close" : "Look through");
  look.setAttribute("aria-expanded", String(open));
  look.dataset.file = `look ${key}`;
  look.setAttribute("aria-label", `${open ? "Close" : "Look through"} ${name}`);
  return look;
}

// The list under a "Look through" button, some at a time. `draw` makes one <li>.
export function opened(view, key, items, draw, cls = "b3-send-tiles") {
  const open = view.open.get(key) || 0;
  if (!open) return [];
  const list = h("ul", cls, ...items.slice(0, open).map(draw));
  if (open >= items.length) return [list];
  return [list, button("c-button is-ghost is-s", () => {
    view.open.set(key, open + TILES_AT_ONCE * 2);
    view.redraw();
  }, `Show more of ${items.length.toLocaleString("en")}`)];
}
export const look = (view, key) => view.open.set(key, view.open.get(key) || TILES_AT_ONCE);

// The page is drawn again after each choice and while a job runs. The keyboard
// stays on the same control: by its file or album, else by its words.
export function focused(box) {
  const at = box.contains(document.activeElement) && document.activeElement;
  if (!at) return () => {};
  const same = (el) => (at.dataset.file ? el.dataset.file === at.dataset.file : !el.dataset.file && el.ariaLabel === at.ariaLabel && el.textContent === at.textContent && el.value === at.value);
  return () => [...box.querySelectorAll(at.localName)].find(same)?.focus({ preventScroll: true }); // the caret of a text field goes to the end
}
