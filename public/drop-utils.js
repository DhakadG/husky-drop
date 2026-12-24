import { $ } from "./drop-state.js";
export { fileFamily } from "./drop-kinds.js";
import { ICON3 } from "./drop-icons-v3.js";

// Toast + small helpers.
export function toast(title, message = "", tone = "") {
  const stack = $("toasts");
  if (!stack) return;
  const item = document.createElement("div");
  item.className = `toast ${tone}`;
  item.innerHTML = `<b></b>${message ? `<span></span>` : ""}`;
  item.querySelector("b").textContent = title;
  if (message) item.querySelector("span").textContent = message;
  stack.appendChild(item);
  requestAnimationFrame(() => item.classList.add("show"));
  setTimeout(() => {
    item.classList.remove("show");
    setTimeout(() => item.remove(), 260);
  }, 4200);
}

// fmtBytes/fmtTime/escAttr live in public.js (shared with share.js).

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Building the drop page's DOM without innerHTML. icon() takes a name from
// the sprite catalog; uiIcon() validates it and throws on an unknown one.
const SVG_NS = "http://www.w3.org/2000/svg";
export function icon(name, cls = "") {
  const v3 = ICON3[name];
  if (!v3) uiIcon(name);
  const svg = document.createElementNS(SVG_NS, "svg");
  const base = v3 ? "ico3" : "ico";
  svg.setAttribute("class", cls ? `${base} ${cls}` : base);
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", v3 ? `/icons-v3.svg#${v3}` : `/icons.svg#${name}`);
  svg.append(use);
  return svg;
}

export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") el.className = v;
    else el.setAttribute(k, v);
  }
  el.append(...children);
  return el;
}
