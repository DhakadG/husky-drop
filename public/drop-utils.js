import { $ } from "./drop-state.js";
export { fileExt, fileFamily } from "./drop-kinds.js";
import { ICON3 } from "./drop-icons-v3.js";

// drop-v3.html sets <html data-ui="3">: the Arukura v3 page. It runs the same
// engine; only the gate, the ready screen and the icons differ.
export const V3 = document.documentElement.dataset.ui === "3";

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

// fmtBytes/fmtTime/escAttr live in public.js (shared with admin.js/share.js).

export function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export const REDUCED_MOTION = matchMedia("(prefers-reduced-motion: reduce)");

// Building the drop page's DOM without innerHTML. icon() takes a name from
// the sprite catalog; uiIcon() validates it and throws on an unknown one.
const SVG_NS = "http://www.w3.org/2000/svg";
export function icon(name, cls = "") {
  const v3 = V3 && ICON3[name];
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

export const FAMILY = {
  photo: { icon: "image", from: "#15c0c9", to: "#0b7f8a" },
  raw: { icon: "aperture", from: "#7b6bff", to: "#4b3bc4" },
  video: { icon: "film", from: "#2f6bff", to: "#1d3fa8" },
  file: { icon: "file", from: "#64748b", to: "#334155" },
};

// "GX010294.MP4" stays whole; "IMG_20260914_183022.HEIC" keeps both ends.
export function midTrunc(name, max = 16) {
  const s = String(name || "");
  if (s.length <= max) return s;
  const keep = max - 1;
  return `${s.slice(0, Math.ceil(keep / 2))}…${s.slice(-Math.floor(keep / 2))}`;
}
