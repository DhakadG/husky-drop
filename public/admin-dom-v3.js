// Small DOM builders for the v3 admin. Text always goes in as text, never HTML.
export const $ = (id) => document.getElementById(id);

export function h(tag, cls, ...kids) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.append(...kids);
  return el;
}

const NS = "http://www.w3.org/2000/svg";
export function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  el.append(...kids);
  return el;
}

// Rebuild an element only when its data changed, so a poll never closes an open
// row. The keyboard goes back to the control with the same data-k.
const drawn = new WeakMap();
export function draw(el, data, build) {
  const key = JSON.stringify(data);
  if (drawn.get(el) === key) return;
  drawn.set(el, key);
  const at = el.contains(document.activeElement) ? document.activeElement.dataset.k : "";
  el.replaceChildren(...build());
  if (at) el.querySelector(`[data-k="${CSS.escape(at)}"]`)?.focus();
}

export const i3 = (name, cls = "") => s("svg", { class: `ico3 ${cls}`.trim(), "aria-hidden": "true" }, s("use", { href: `/icons-v3.svg#${name}` }));
