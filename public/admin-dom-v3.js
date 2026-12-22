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

// A row of tabs. `opening` runs before a hidden panel is shown.
export function tabs(list, opening = () => {}) {
  const tab = (name, focus) => {
    for (const t of list.children) {
      const panel = $(t.getAttribute("aria-controls"));
      const on = t.id === `tab-${name}`;
      if (on && panel.hidden) opening(name);
      t.setAttribute("aria-selected", on);
      t.tabIndex = on ? 0 : -1;
      panel.hidden = !on;
      if (on && focus) t.focus();
      if (on) t.scrollIntoView({ block: "nearest", inline: "nearest" }); // five tabs do not fit a phone
    }
  };
  list.addEventListener("click", (event) => {
    const t = event.target.closest("[role=tab]");
    if (t) tab(t.id.slice(4));
  });
  list.addEventListener("keydown", (event) => {
    if (!/^Arrow(Left|Right)$/.test(event.key)) return;
    const all = [...list.children];
    const next = all.indexOf(event.target) + (event.key === "ArrowRight" ? 1 : -1);
    tab(all.at(next % all.length).id.slice(4), true);
  });
  return tab;
}

export const i3 = (name, cls = "") => s("svg", { class: `ico3 ${cls}`.trim(), "aria-hidden": "true" }, s("use", { href: `/icons-v3.svg#${name}` }));
