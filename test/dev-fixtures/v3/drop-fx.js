// Fixture only (served by dev-fixture-server for /d/<slug>?fx=<state>): fakes
// an upload in one state so the v3 uploading screens can be screenshotted.
// It fills the real queue and totals and lets the real renderer paint.
import { queue, st, totals } from "/drop-state.js";
import { schedulePaint } from "/drop-render.js";
import { toggleQueuePause } from "/drop-queue.js";

const fx = new URLSearchParams(location.search).get("fx");
const MB = 1024 * 1024;
const until = () => new Promise((r) => { const t = setInterval(() => { if (!document.getElementById("main").classList.contains("hidden")) { clearInterval(t); r(); } }, 50); });

const png = await (await fetch("/api/fixtures/media/landscape-image")).blob().catch(() => null);
// Rows that are painted get a real image File (padded to its size); the rest
// are plain objects, so 40 files do not cost 40 real buffers.
const file = (name, size, real) => {
  const type = /\.mov$|\.mp4$/i.test(name) ? "video/quicktime" : /\.jpe?g$/i.test(name) ? "image/jpeg" : /\.png$/i.test(name) ? "image/png" : "image/heic";
  if (real && png && type.startsWith("image/") && size < 25 * MB) return new File([png, new Uint8Array(Math.max(0, size - png.size))], name, { type: png.type });
  return { name, size, type, lastModified: 0 };
};
const item = (name, size, state, extra = {}, real = true) => ({ file: file(name, size, real), relativePath: "", sent: state === "done" ? size : 0, state, retries: 0, uri: null, fileId: "", stat: "", ...extra });

await until();
document.getElementById("who").value = "Priya Sharma";
document.getElementById("toasts").hidden = true;

const sending = fx !== "queued";
const rows = [
  item("VID_0318.MOV", 812 * MB, sending ? "uploading" : "queued"),
  item("IMG_2041.HEIC", 4.2 * MB, sending ? "uploading" : "queued"),
  item("DJI_0284.MP4", 1100 * MB, "queued"),
  item("IMG_2043.DNG", 24.8 * MB, "queued"),
  item("IMG_2044.JPG", 3.6 * MB, "queued"),
];
for (const r of rows) if (r.state === "uploading") r.sent = Math.floor(r.file.size * 0.64);
if (fx === "duplicate") Object.assign(rows[1], { state: "skipped", sent: 0, stat: "in Drive since 2 Dec" });
if (fx === "oversize") rows.splice(2, 0, item("DJI_0300.MP4", 24 * 1024 * MB, "error", { stat: "File too large for this link", errorCode: "E_REJECTED" }));
if (fx === "closed" || fx === "drive") {
  const code = fx === "closed" ? "E_EXPIRED" : "E_QUOTA";
  for (const r of rows.slice(2)) Object.assign(r, { state: "error", errorCode: code, stat: fx === "closed" ? "This link has closed" : "The collector's Drive is full" });
}
const waiting = Array.from({ length: 33 - rows.length }, (_, i) => item(`IMG_${2050 + i}.JPG`, 4.1 * MB, fx === "queued" ? "queued" : "done", {}, i >= 33 - rows.length - 2));
queue.push(...(fx === "queued" ? [...rows, ...waiting] : [...waiting, ...rows]));
while (queue.length < 40) queue.push(item(`IMG_${2100 + queue.length}.JPG`, 4.1 * MB, "queued", {}, false));

for (const k of ["count", "checking", "queued", "uploading", "done", "error", "warning", "skipped", "canceled", "bytes", "sent"]) totals[k] = 0;
for (const it of queue) {
  totals.count++;
  totals[{ uploading: "uploading", queued: "queued", done: "done", error: "error", skipped: "skipped" }[it.state]]++;
  totals.bytes += it.file.size;
  totals.sent += it.sent;
}
st.startedAt = Date.now() - 60000;
if (fx !== "queued") {
  st.active = totals.uploading;
  st.speedBps = 14.2 * MB;
  st.eta = 180;
  st.etaAt = Date.now();
}
if (fx === "queued") totals.sent = 0;
if (fx === "limit") document.getElementById("budget-notice").classList.remove("hidden");
if (fx === "resume") document.getElementById("resume-banner").classList.remove("hidden");
if (fx === "paused") {
  st.active = 0;
  st.speedBps = 0;
  toggleQueuePause();
}
schedulePaint();
