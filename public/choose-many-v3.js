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

const READY = { ready: () => true, begin: () => true, touch: false };

// The things on the page now: key -> element, and the key under a point.
function things({ area, tile, keyOf }) {
  const key = (el) => (el && area.contains(el) && keyOf(el)) || "";
  return {
    all: () => new Map([...area.querySelectorAll(tile)].filter((el) => keyOf(el) && el.checkVisibility()).map((el) => [keyOf(el), el])),
    of: (event) => key(event.target.closest(tile)),
    // Through the bars at the edges, and with the mouse outside of the window too.
    under: (x, y) => document.elementsFromPoint(inside(x, innerWidth), inside(y, innerHeight)).map((el) => key(el.closest(tile))).find(Boolean),
  };
}

// The drag itself. `st`: { last: the key pressed last, held: where the mouse went down, run: { move, at } }
function dragging({ ready, begin, has, set }, st, { all, under }) {
  function reach(key) {
    if (!st.run || !key || key === st.run.at) return;
    st.run.at = st.last = key;
    set(st.run.move(all(), key, has));
  }
  return createDragSelectionController({
    isSelected: () => false,
    setSelected(key) { // the drag begins
      const el = all().get(key);
      if (!el || (!ready() && !begin())) return;
      st.run = { move: sweep(key, !has(el)) };
      reach(key);
    },
    hitTest: (x, y) => reach(under(x, y)),
    scrollBy: (y) => scrollBy({ top: y, behavior: "instant" }),
    viewportHeight: () => innerHeight,
    scheduleHold: (go, ms) => (st.held ? go() : setTimeout(go, ms)), // a mouse does not wait
    vibrate: (ms) => navigator.vibrate?.(ms),
  });
}

const point = (event) => ({ pointerId: event.pointerId, x: event.clientX, y: event.clientY });

function watchPointer({ area, touch, ready }, st, seen, drag, stop) {
  area.addEventListener("pointerdown", (event) => {
    stop();
    st.quiet = false;
    const key = seen.of(event);
    if (!key || event.button || event.shiftKey) return;
    const at = { ...point(event), fileId: key };
    if (event.pointerType !== "touch") st.held = ready() ? at : null;
    else if (touch) drag.pointerDown(at);
  });
  addEventListener("pointermove", (event) => {
    const at = point(event);
    const key = st.held && !st.run && seen.under(at.x, at.y);
    if (key && key !== st.held.fileId) drag.pointerDown(st.held);
    drag.pointerMove(at);
  });
  addEventListener("pointerup", (event) => {
    st.quiet = drag.pointerUp(event.pointerId);
    setTimeout(() => (st.quiet = false), 300); // let go outside of the area, no click comes, and a later Space must count
    st.held = st.run = null;
  });
  for (const type of ["pointercancel", "blur"]) addEventListener(type, stop);
  addEventListener("keydown", (event) => event.key === "Escape" && stop(), true);
}

// What the browser would do by itself: carry a picture away, mark text, scroll, open its menu.
function keepBrowserOut({ area, touch }, st, seen) {
  for (const type of ["dragstart", "selectstart"]) area.addEventListener(type, (event) => (st.held || st.run) && event.preventDefault());
  area.addEventListener("mousedown", (event) => event.shiftKey && seen.of(event) && event.preventDefault());
  if (!touch) return;
  area.addEventListener("touchmove", (event) => st.run && event.preventDefault(), { passive: false });
  area.addEventListener("contextmenu", (event) => event.pointerType === "touch" && seen.of(event) && event.preventDefault());
}

// `area` holds the things, `tile` finds them and `keyOf` names one (nothing: not
// to choose). `set` gets [element, chosen] pairs. `ready`: a press chooses now.
// `begin` turns that on, and says no where nothing can be chosen.
export function chooseMany(options) {
  const o = { ...READY, ...options };
  const st = { last: null, held: null, run: null, quiet: false }; // quiet: the press that ends a drag is no press
  const seen = things(o);
  const drag = dragging(o, st, seen);
  const stop = () => {
    drag.cancel();
    st.held = st.run = null;
  };
  watchPointer(o, st, seen, drag, stop);
  keepBrowserOut(o, st, seen);

  function upTo(key) {
    const was = o.ready();
    if (!was && !o.begin()) return false;
    const items = seen.all();
    const from = was && items.has(st.last) ? st.last : key;
    o.set(sweep(from, !o.has(items.get(key)))(items, key, o.has));
    st.last = key;
    return true;
  }
  o.area.addEventListener("click", (event) => {
    const key = seen.of(event);
    const own = !o.ready() && event.target.closest("button"); // a heart on a photo stays a heart
    if (st.quiet || (key && event.shiftKey && !own && upTo(key))) {
      st.quiet = false;
      event.preventDefault();
      event.stopImmediatePropagation();
    } else if (key) setTimeout(() => (st.last = o.ready() ? key : null));
  }, true);
  return { forget: () => (stop(), st.last = null) };
}
