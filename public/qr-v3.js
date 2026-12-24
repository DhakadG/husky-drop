// Draws the QR code of a link. The library behind it is a script of its own.
import { s } from "./admin-dom-v3.js";

const QUIET = 4; // the empty edge that scanners need, in modules

export function drawQr(url, label) {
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

// For a page that does not load the script by itself.
export const qrReady = () => globalThis.qrcode ? Promise.resolve() : new Promise((done, failed) => {
  document.head.append(Object.assign(document.createElement("script"), { src: "/vendor/qrcode.min.js", onload: done, onerror: () => failed(new Error("The QR code did not load.")) }));
});
