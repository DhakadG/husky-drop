import { DROP, canShare, copyBox, linkUrl, systemShare } from "./admin-actions-v3.js";
import { posterText } from "./admin-data-v3.js";
import { $, h, i3, s } from "./admin-dom-v3.js";

// The QR code of a drop or a share: on screen, as a PNG and on an A4 poster.

const QUIET = 4; // the empty edge that scanners need, in modules

function drawQr(url, label) {
  const q = qrcode(0, "M");
  q.addData(url);
  q.make();
  const n = q.getModuleCount();
  const side = n + 2 * QUIET;
  const scale = Math.ceil(1200 / side);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = side * scale;
  const ink = canvas.getContext("2d");
  ink.fillStyle = "#fff";
  ink.fillRect(0, 0, canvas.width, canvas.height);
  ink.fillStyle = "#000";
  let d = "";
  for (let i = 0; i < n * n; i++) {
    const [x, y] = [i % n + QUIET, Math.floor(i / n) + QUIET];
    if (!q.isDark(y - QUIET, x - QUIET)) continue;
    d += `M${x} ${y}h1v1h-1z`;
    ink.fillRect(x * scale, y * scale, scale, scale);
  }
  const svg = s("svg", { viewBox: `0 0 ${side} ${side}`, role: "img", "aria-label": `QR code for ${label}`, "shape-rendering": "crispEdges" }, s("path", { d: `M0 0h${side}v${side}h-${side}z`, fill: "#fff" }), s("path", { d, fill: "#000" }));
  svg.setAttribute("xmlns", "http://www.w3.org/2000/svg"); // the saved file needs it, the page does not
  return { svg, png: canvas.toDataURL("image/png") };
}

function printPoster(link, kind, svg) {
  const url = linkUrl(link.slug, kind);
  const t = posterText({ ...link, pin: $("qr-pin").value }, kind.word, $("rail-name").textContent);
  $("poster").replaceChildren(
    h("p", "a3-poster-brand", h("span", "d3-mark"), "Arukura"), h("h1", "", t.title), h("h2", "", link.label), svg.cloneNode(true),
    h("p", "a3-poster-how", t.how), ...(t.pin ? [h("p", "a3-poster-pin", t.pin)] : []),
    h("p", "a3-poster-url", [url.replace(/^https?:\/\//, ""), t.until].filter(Boolean).join(" · ")),
  );
  window.print();
}
window.addEventListener("afterprint", () => $("poster").replaceChildren());

// `link.pin` is there only right after the link was made: later the server has a hash, not the PIN.
export function showQr(link, kind = DROP) {
  const url = linkUrl(link.slug, kind);
  const { svg, png } = drawQr(url, link.label);
  $("qr-title").textContent = link.label;
  $("qr-code").replaceChildren(svg);
  const open = Object.assign(h("a", "c-button is-secondary", i3("external"), "Open"), { href: url, target: "_blank", rel: "noopener" });
  const send = h("button", "c-button is-secondary", i3("share"), "Send");
  send.type = "button";
  send.addEventListener("click", () => systemShare(link, kind));
  $("qr-link").replaceChildren(copyBox(url), open, ...(canShare() ? [send] : []));
  $("qr-pin-row").hidden = !link.hasPin;
  $("qr-pin").value = link.pin || "";
  Object.assign($("qr-save"), { href: png, download: `${link.slug}-qr.png` });
  Object.assign($("qr-svg"), { href: `data:image/svg+xml,${encodeURIComponent(svg.outerHTML)}`, download: `${link.slug}-qr.svg` });
  $("qr-print").onclick = () => printPoster(link, kind, svg);
  $("qr").showModal();
}
