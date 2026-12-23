import { leave } from "./motion-v3.js";
import { sound } from "./sound-v3.js";

const SVG_NS = "http://www.w3.org/2000/svg";
const ICONS = { undo: "pause", error: "alert", done: "check-circle", info: "info" };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function getRegion() {
  let region = document.querySelector(".c-toast-region");
  if (!region) {
    region = el("div", "c-toast-region");
    region.setAttribute("role", "status");
    region.setAttribute("aria-live", "polite");
    document.body.appendChild(region);
  }
  return region;
}

function makeIcon(name) {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("class", "ico3 c-toast__icon");
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(SVG_NS, "use");
  use.setAttribute("href", `/icons-v3.svg#${name}`);
  svg.appendChild(use);
  return svg;
}

// Runs `done` after `ms`, but not while the pointer or the focus is on `root`.
function countdown(root, ms, done) {
  const on = new Set();
  let left = ms;
  let since = 0;
  let timer = 0;
  const run = () => { since = Date.now(); timer = setTimeout(done, left); };
  const hold = (e) => { if (!on.size) { clearTimeout(timer); left -= Date.now() - since; } on.add(e.type); root.classList.add("is-held"); };
  const release = (type) => () => { if (on.delete(type) && !on.size) { root.classList.remove("is-held"); run(); } };
  for (const [start, end] of [["pointerenter", "pointerleave"], ["focusin", "focusout"]]) {
    root.addEventListener(start, hold);
    root.addEventListener(end, release(start));
  }
  root.style.setProperty("--ms", `${ms}ms`);
  run();
  return () => { clearTimeout(timer); on.clear(); };
}

export function toast(message, { kind = "done", action, onAction, ms = 5000 } = {}) {
  const region = getRegion();
  const root = el("div", `c-toast is-${kind}`);
  const body = el("div", "c-toast__body");
  body.append(makeIcon(ICONS[kind] || ICONS.done), el("span", "c-toast__text", String(message ?? "")));
  let closed = false;
  let stop = () => {};
  const dismiss = () => {
    if (closed) return;
    closed = true;
    stop();
    leave(root);
  };
  const label = action || (kind === "undo" ? "Undo" : "");
  if (label) {
    const btn = el("button", "c-toast__action", label);
    btn.type = "button";
    btn.addEventListener("click", () => { if (typeof onAction === "function") onAction(); dismiss(); });
    body.appendChild(btn);
  }
  root.appendChild(body);
  if (kind === "undo") {
    const progress = el("div", "c-toast__progress");
    progress.appendChild(el("div", "c-toast__bar"));
    root.appendChild(progress);
  }
  region.appendChild(root);
  if (kind !== "info") sound(kind === "error" ? "error" : "done");
  if (ms > 0) stop = countdown(root, ms, dismiss);
  return dismiss;
}

export function confirmDialog(dialog) {
  return new Promise((resolve) => {
    if (!dialog) return resolve(false);
    const onCancel = () => finish(false);
    const onClose = () => finish(dialog.returnValue === "ok");
    const finish = (ok) => {
      dialog.removeEventListener("close", onClose);
      dialog.removeEventListener("cancel", onCancel);
      resolve(ok);
    };
    if (dialog.open) dialog.close();
    dialog.returnValue = "";
    dialog.addEventListener("cancel", onCancel);
    dialog.addEventListener("close", onClose);
    dialog.showModal();
  });
}
