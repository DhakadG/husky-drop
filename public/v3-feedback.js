const SVG_NS = "http://www.w3.org/2000/svg";
const ICONS = { undo: "pause", error: "alert", done: "check-circle" };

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

export function toast(message, { kind = "done", action, onAction, ms = 5000 } = {}) {
  const region = getRegion();
  const root = el("div", `c-toast is-${kind}`);
  const body = el("div", "c-toast__body");
  body.append(makeIcon(ICONS[kind] || ICONS.done), el("span", "c-toast__text", String(message ?? "")));
  let closed = false;
  let timer = 0;
  const dismiss = () => {
    if (closed) return;
    closed = true;
    clearTimeout(timer);
    root.remove();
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
  if (ms > 0) timer = setTimeout(dismiss, ms);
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
