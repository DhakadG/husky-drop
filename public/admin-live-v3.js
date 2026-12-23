import { api } from "./admin-api-v3.js";
import { ago, finishedLine, initials, liveOrder, liveRow, liveSum } from "./admin-data-v3.js";
import { $, draw, h, i3, s } from "./admin-dom-v3.js";
import { toast } from "./v3-feedback.js";

// Home: who is sending right now, and what finished in the last hour.
// The socket sends a change every second or so. Rows are kept and written in
// place, so an open file list stays open and a link keeps the keyboard focus.

const drop = (slug) => `/admin/links/${encodeURIComponent(slug)}?ui=3`;
const rows = new Map();

function track(label) {
  const el = h("span", "c-live-session-track", h("span", "c-live-session-fill"));
  el.setAttribute("role", "progressbar");
  if (label) el.setAttribute("aria-label", label);
  return el;
}
function progress(el, pct) {
  el.style.setProperty("--progress", `${pct}%`);
  el.setAttribute("aria-valuenow", pct);
}

export function spark(values, cls = "chart-svg") {
  const max = Math.max(1, ...values);
  const xy = values.map((v, i) => `${(2 + (i * 176) / (values.length - 1)).toFixed(1)},${(26 - (24 * v) / max).toFixed(1)}`);
  return s("svg", { class: cls, viewBox: "0 0 180 28", "aria-hidden": "true" }, s("polyline", { points: xy.join(" ") }));
}

// An upload whose guest is gone stays in the list until it times out.
function dismiss(x, state) {
  const el = h("button", "c-button is-ghost is-s", "Take off the list");
  el.type = "button";
  el.addEventListener("click", async () => {
    el.disabled = true;
    try {
      await api("/api/admin/live/close", "POST", { id: x.id, slug: x.slug });
      state.live = state.live.filter((l) => l.id !== x.id);
      renderLiveNow(state);
    } catch {
      el.disabled = false;
      toast("Couldn’t take it off the list. Try again.", { kind: "error" });
    }
  });
  return el;
}

function makeRow(x, state) {
  const [name, pct, status, pill] = ["name", "pct", "status", "pill"].map((part) => h("span", `c-live-session-${part}`));
  const avatar = h("span", "c-live-session-avatar");
  avatar.setAttribute("aria-hidden", "true");
  const dest = h("a", "c-live-session-dest");
  dest.href = drop(x.slug);
  const folder = h("a", "c-icon-button is-s", i3("drive"));
  Object.assign(folder, { target: "_blank", rel: "noopener", title: "Open the folder in Google Drive" });
  folder.setAttribute("aria-label", folder.title);
  const speed = h("span", "a3-live-speed");
  const files = h("details", "a3-live-files", h("summary", "t-caption", h("span", ""), i3("chevron-down")), h("ul", ""));
  files.open = true;
  const bar = track();
  const off = dismiss(x, state);
  const body = h("div", "c-live-session-body", h("div", "c-live-session-head", name, dest, pct), bar, h("div", "a3-live-line", status, speed), files, off);
  return { el: h("div", "c-live-session", avatar, body, h("div", "a3-live-side", pill, folder)), avatar, name, dest, pct, bar, status, speed, files, pill, folder, off };
}

function fileRow(f) {
  const pct = f.size ? Math.min(100, Math.round((100 * f.sent) / f.size)) : 0;
  const bar = track(f.name);
  progress(bar, pct);
  return h("li", f.state === "error" ? "is-err" : "", h("span", "a3-live-file", f.name), h("span", "t-caption", `${fmtBytes(f.sent)} of ${fmtBytes(f.size)}`), bar);
}

function writeFiles(row, now) {
  row.files.hidden = now.stale || !now.queue;
  row.files.querySelector("summary span").textContent = now.queue;
  row.files.querySelector("ul").replaceChildren(...now.files.map(fileRow));
}

function writeRow(row, x, state) {
  const who = x.uploader || "Guest";
  const where = x.label || x.slug;
  const now = liveRow(x, Date.now(), state.driveDown);
  const link = state.overview?.links?.find((l) => l.slug === x.slug);
  row.avatar.textContent = initials(who);
  row.name.textContent = who;
  row.dest.textContent = `→ ${where}`;
  row.pct.textContent = `${x.pct || 0}%`;
  row.status.textContent = now.status;
  row.pill.textContent = now.pill;
  row.el.classList.toggle("is-stale", now.stale);
  row.bar.setAttribute("aria-label", `${who} to ${where}`);
  progress(row.bar, x.pct || 0);
  row.folder.hidden = !link?.folderId;
  if (link?.folderId) row.folder.href = `https://drive.google.com/drive/folders/${encodeURIComponent(link.folderId)}`;
  const hist = now.stale ? [] : (x.speedHist || []).map((p) => p.bps);
  row.speed.replaceChildren(...(hist.length > 1 ? [spark(hist, "")] : []));
  row.speed.title = "Speed in the last minute";
  writeFiles(row, now);
  row.off.hidden = !["stale", "error"].includes(x.state);
}

function liveList(state) {
  const listed = liveOrder(state.live);
  for (const id of rows.keys()) if (!listed.some((x) => x.id === id)) rows.delete(id);
  return listed.map((x) => {
    if (!rows.has(x.id)) rows.set(x.id, makeRow(x, state));
    const row = rows.get(x.id);
    writeRow(row, x, state);
    return row.el;
  });
}

function doneRow(x) {
  const link = h("a", "", x.label || x.slug);
  link.href = drop(x.slug);
  const time = h("time", "t-caption", ago(x.endedAt));
  time.dateTime = new Date(x.endedAt).toISOString();
  return h("li", x.stopped ? "is-warn" : "", i3(x.stopped ? "alert" : "check-circle"), h("span", "", h("b", "", x.uploader || "Guest"), " → ", link, h("small", "", finishedLine(x))), time);
}

function none(recent) {
  const last = recent.find((x) => !x.stopped);
  return h("p", "a3-empty t-body-small", last ? `Nobody is sending files right now. Last: ${last.uploader || "a guest"} to ${last.label || last.slug}, ${finishedLine(last)}, ${ago(last.endedAt)}.` : "Nobody is sending files right now.");
}

export function renderLiveNow(state) {
  const recent = state.recent || [];
  const list = liveList(state);
  const box = $("home-live");
  const shown = list.length ? list : [none(recent)];
  // Moving a row takes the focus off it, so they move only when one came or went.
  if (!list.length || shown.length !== box.children.length || shown.some((el, i) => el !== box.children[i])) box.replaceChildren(...shown);
  $("home-live-sum").textContent = liveSum(state.live, state.driveDown);
  const hour = recent.filter((x) => Date.now() - x.endedAt < 3600_000);
  $("home-done").hidden = !hour.length;
  draw($("home-done-list"), [hour, Math.floor(Date.now() / 60_000)], () => hour.map(doneRow));
}
