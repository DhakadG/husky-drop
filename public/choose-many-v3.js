// Choosing many things at once: Shift and a press for all up to there, a drag
// with the mouse, or a hold and a drag with a finger. The holding and the
// scrolling at the edges come from the albums' own engine.
import { createDragSelectionController } from "./share-selection-engine.js";

// What changes when the pointer gets from the first thing to another. Those it
// leaves again on the way back get their old state. `items`: key -> element, in order.
export function sweep(from, yes) {
  let now = new Map(); // key -> chosen before
  return (items, to, has) => {
    const keys = [...items.keys()];
    const [a, b] = [keys.indexOf(from), keys.indexOf(to)].sort((x, y) => x - y);
    if (a < 0) return [];
    const next = new Map(keys.slice(a, b + 1).map((key) => [key, now.has(key) ? now.get(key) : has(items.get(key))]));
    const on = [...next.keys()].filter((key) => !now.has(key)).map((key) => [items.get(key), yes]);
    const back = [...now].filter(([key]) => !next.has(key) && items.has(key)).map(([key, was]) => [items.get(key), was]);
    now = next;
    return [...on, ...back];
  };
}

const inside = (n, most) => Math.max(1, Math.min(most - 2, n));

// `area` holds the things, `tile` finds them and `keyOf` names one (nothing: not
// to choose). `set` gets [element, chosen] pairs. `ready`: a press chooses now.
// `begin` turns that on, and says no where nothing can be chosen.
export function chooseMany({ area, tile, keyOf, has, set, ready = () => true, begin = () => true, touch = false }) {
  let last = null; // the key pressed last: Shift goes from here
  let held = null; // where the mouse went down
  let run = null; // the drag: { move, at }
  let quiet = false; // the press that ends a drag is no press

  const all = () => new Map([...area.querySelectorAll(tile)].filter((el) => keyOf(el) && el.checkVisibility()).map((el) => [keyOf(el), el]));
  // Through the bars at the edges, and with the mouse outside of the window too.
  const under = (x, y) => {
    const els = document.elementsFromPoint(inside(x, innerWidth), inside(y, innerHeight));
    const el = els.map((one) => one.closest(tile)).find((one) => one && area.contains(one));
    return el && keyOf(el);
  };
  function reach(key) {
    if (!run || !key || key === run.at) return;
    run.at = last = key;
    set(run.move(all(), key, has));
  }
  const drag = createDragSelectionController({
    isSelected: () => false,
    setSelected(key) { // the drag begins
      const el = all().get(key);
      if (!el || (!ready() && !begin())) return;
      run = { move: sweep(key, !has(el)) };
      reach(key);
    },
    hitTest: (x, y) => reach(under(x, y)),
    scrollBy: (y) => scrollBy({ top: y, behavior: "instant" }),
    viewportHeight: () => innerHeight,
    scheduleHold: (go, ms) => (held ? go() : setTimeout(go, ms)), // a mouse does not wait
    vibrate: (ms) => navigator.vibrate?.(ms),
  });
  const stop = () => {
    drag.cancel();
    held = run = null;
  };

  area.addEventListener("pointerdown", (event) => {
    stop();
    quiet = false;
    const el = event.target.closest(tile);
    const key = el && keyOf(el);
    if (!key || event.button || event.shiftKey) return;
    const at = { pointerId: event.pointerId, fileId: key, x: event.clientX, y: event.clientY };
    if (event.pointerType !== "touch") held = ready() ? at : null;
    else if (touch) drag.pointerDown(at);
  });
  addEventListener("pointermove", (event) => {
    const at = { pointerId: event.pointerId, x: event.clientX, y: event.clientY };
    if (held && !run && held.pointerId === at.pointerId) {
      const key = under(at.x, at.y);
      if (key && key !== held.fileId) drag.pointerDown(held);
    }
    drag.pointerMove(at);
  });
  addEventListener("pointerup", (event) => {
    quiet = drag.pointerUp(event.pointerId);
    held = run = null;
  });
  for (const type of ["pointercancel", "blur"]) addEventListener(type, stop);
  addEventListener("keydown", (event) => event.key === "Escape" && stop(), true);
  if (touch) {
    area.addEventListener("touchmove", (event) => run && event.preventDefault(), { passive: false });
    area.addEventListener("contextmenu", (event) => event.pointerType === "touch" && event.target.closest(tile) && event.preventDefault());
  }
  for (const type of ["dragstart", "selectstart"]) area.addEventListener(type, (event) => (held || run) && event.preventDefault());
  area.addEventListener("mousedown", (event) => event.shiftKey && event.target.closest(tile) && event.preventDefault()); // no text gets marked

  function upTo(key) {
    const was = ready();
    if (!was && !begin()) return false;
    const items = all();
    const from = was && items.has(last) ? last : key;
    set(sweep(from, !has(items.get(key)))(items, key, has));
    last = key;
    return true;
  }
  area.addEventListener("click", (event) => {
    const el = event.target.closest(tile);
    const key = el && keyOf(el);
    const own = !ready() && event.target.closest("button"); // a heart on a photo stays a heart
    if (quiet || (key && event.shiftKey && !own && upTo(key))) {
      quiet = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    } else if (key) setTimeout(() => (last = ready() ? key : null));
  }, true);
  return { forget: () => (stop(), last = null) };
}
