// The v3 gallery's View panel and album search (share-v3.html). share.js keeps
// the engine; this drives its controls and paints results through render().
// Nothing here touches the DOM at import: share-v3-test reads the pure parts.

import { dragSheet, glide } from "./motion-v3.js";

const $ = (id) => document.getElementById(id);
const PHONE = "(max-width: 640px)";

// ---- Nodes ----

export function h(tag, cls, ...kids) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  el.append(...kids);
  return el;
}

export function i3(name, cls = "") {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", `ico3 ${cls}`.trim());
  svg.setAttribute("aria-hidden", "true");
  const use = document.createElementNS(NS, "use");
  use.setAttribute("href", `/icons-v3.svg#${name}`);
  svg.append(use);
  return svg;
}

// ---- Pure ----

export function hintText(q, total, shown, inFolder = false) {
  if (!total) return `No matches for “${q}”`;
  if (total > shown) return `${shown} of ${total} matches`;
  return `${total} match${total === 1 ? "" : "es"}${inFolder ? " in this folder" : ""}`;
}

export function updatedText(at, now = Date.now()) {
  const day = (t) => new Date(t).setHours(0, 0, 0, 0);
  const days = Math.round((day(now) - day(at)) / 86400000); // round: a DST day is 23 or 25 h
  if (days < 1) return "updated today";
  if (days === 1) return "updated yesterday";
  if (days < 30) return `updated ${days} days ago`;
  return `updated ${new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}`;
}

export const nearestSize = (step) => (step < 4 ? 3 : step <= 6 ? 5 : 7);

export function matchesName(name, q) {
  const norm = (s) => String(s ?? "").normalize("NFKC").toLowerCase();
  const n = norm(name);
  return norm(q).split(/\s+/).every((w) => n.includes(w));
}

// ---- View panel ----

const check = (name, value) => {
  const radio = document.querySelector(`input[name="${name}"][value="${value}"]`);
  if (radio) radio.checked = true;
};

// The Files segment exists only for folders that hold other files (or while it is the stored choice).
export function syncShow(other) {
  $("v3-show-other").hidden = !(other > 0) && $("filter").value !== "other";
}

export function drive(id, value, type = "change") {
  $(id).value = value;
  $(id).dispatchEvent(new Event(type));
}

export function installView() {
  const filter = $("filter");
  const range = $("tile-size-range");
  const syncFilter = () => {
    check("g3-show", filter.value);
    if (filter.value === "other") $("v3-show-other").hidden = false;
  };
  const syncSize = () => check("g3-size", nearestSize(Number(range.value)));
  syncFilter();
  syncSize();
  filter.addEventListener("change", syncFilter);
  range.addEventListener("input", syncSize);
  $("v3-show").addEventListener("change", (e) => drive("filter", e.target.value));
  $("v3-size").addEventListener("change", (e) => {
    const land = glide(document.querySelectorAll(".g-card"));
    drive("tile-size-range", e.target.value, "input");
    requestAnimationFrame(land); // after the layout, which waits for the same frame
  });

  const names = $("v3-names");
  const paintNames = () => document.body.classList.toggle("show-names", names.value === "on");
  names.value = localStorage.getItem("lhdb_file_names") === "1" ? "on" : "off";
  paintNames();
  names.addEventListener("change", () => {
    localStorage.setItem("lhdb_file_names", names.value === "on" ? "1" : "0");
    paintNames();
  });

  // A stored Subtle/Medium/Large from the v2 menu reads as On and stays until touched.
  $("v3-zoom").value = $("hover-zoom").value === "off" ? "off" : "auto";
  $("v3-zoom").addEventListener("change", () => drive("hover-zoom", $("v3-zoom").value));

  $("view-scrim").addEventListener("click", () => $("gallery-tools-close").click());
  dragSheet($("gallery-tools-sheet"), $("gallery-tools-sheet").querySelector("header"), () => $("gallery-tools-close").click());
  // The phone sheet covers the page, so Tab stays inside it.
  $("gallery-tools-sheet").addEventListener("keydown", (e) => {
    if (e.key !== "Tab" || !matchMedia(PHONE).matches) return;
    const stops = [...e.currentTarget.querySelectorAll("button, select, input:checked")].filter((el) => el.offsetParent);
    const edge = e.shiftKey ? stops[0] : stops.at(-1);
    if (document.activeElement !== edge) return;
    e.preventDefault();
    (e.shiftKey ? stops.at(-1) : stops[0]).focus();
  });
}

// ---- Search ----

let api = null;
let timer = 0;
let seq = 0;
let ctrl = null;
let order = "";
let trail = []; // the path to the found folder being opened

function cancel() {
  clearTimeout(timer);
  ctrl?.abort();
  seq += 1;
}

function setOpen(open) {
  $("search-field").classList.toggle("is-open", open);
  $("search-toggle").setAttribute("aria-expanded", String(open));
}

function say(text) {
  $("search-hint").textContent = text;
}

// Back to the folder the results were painted over.
function restore() {
  const base = api.current()?.base;
  if (!base) return;
  api.setCurrent(base);
  // A new server sort order during the search: the loaded pages are in the old one.
  api.render(); // first, so a reload that fails leaves the folder and not the results
  if (order !== api.listOrder() && base.folders.some((f) => f.nextPageToken)) api.reload();
}

function clear() {
  cancel();
  $("search-input").value = "";
  say("");
  restore();
}

// A folder loaded: whatever was typed belonged to the one before.
export function reset() {
  if (!api) return;
  cancel();
  $("search-input").value = "";
  say("");
  setOpen(false);
  $("search-field").hidden = $("search-toggle").hidden = false;
}

export const stop = () => api && cancel();

// Select mode hides the field: a search still on its way must not change the tiles under it.
export function settle() {
  cancel();
  $("search-input").value = api.current()?.search || "";
}

// A folder on a page of its parent that is not loaded: the search result knows it.
export const pathStep = (fid) => trail.find((c) => c.fid === fid);

function show(q, files, subfolders, total, inFolder) {
  const current = api.current();
  const base = current?.base || current;
  if (!base) return;
  if (!current.base) order = api.listOrder();
  api.setCurrent({ base, search: q, folders: [{ index: 0, files, subfolders, nextPageToken: "" }] });
  api.render();
  say(hintText(q, total, files.length + subfolders.length, inFolder));
}

function local(q) {
  const current = api.current();
  const folders = (current?.base || current)?.folders || [];
  const files = folders.flatMap((f) => f.files).filter((f) => matchesName(f.name, q));
  const subs = folders.flatMap((f) => f.subfolders || []).filter((s) => matchesName(s.name, q));
  show(q, files, subs, files.length + subs.length, true);
}

async function run(q) {
  const mine = ++seq;
  ctrl = new AbortController();
  // Offline or aborted is null: the sequence check below drops an abort.
  const found = await fetch("/api/share/search", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ slug: api.slug, pin: api.pin(), q }),
    signal: ctrl.signal,
  }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  if (mine !== seq) return;
  if (!found?.indexed) return local(q);
  show(q, found.files, found.folders, found.total + found.folders.length);
}

// render()'s empty case while searching; the head above stays.
export function showNone(host) {
  const q = api.current().search;
  const hidden = api.current().folders.some((f) => f.files.length || f.subfolders.length);
  api.block(host, "no-results", `No matches for “${q}”`, "Try a shorter word or clear the filter.", api.blockButton(() => {
    clear();
    setOpen(false);
    if (hidden && $("filter").value !== "all") drive("filter", "all");
    $(matchMedia(PHONE).matches ? "search-toggle" : "search-input").focus(); // this button is gone
  }, h("span", "", "Clear search")));
  host.firstElementChild.classList.add("g3-none");
}

// A folder from the results: put its whole path in the URL and let Back's own
// walk rebuild the breadcrumb, so Back returns to where the search started.
export function openFound(path) {
  reset();
  trail = path;
  $("folders").replaceChildren();
  const hash = `#${path.map((c) => c.fid).join("/")}`;
  if (location.hash !== hash) history.pushState({ fid: path.at(-1).fid }, "", hash);
  api.openHash();
}

export function installSearch(engine) {
  api = engine;
  const field = $("search-field");
  const input = $("search-input");
  const toggle = $("search-toggle");
  const phone = matchMedia(PHONE);
  const place = () => {
    if (phone.matches) document.querySelector("#main .g3-head").after(field);
    else toggle.before(field);
  };
  place();
  phone.addEventListener("change", place);
  toggle.addEventListener("click", () => {
    const open = !field.classList.contains("is-open");
    setOpen(open);
    if (open) input.focus();
    else clear();
  });
  input.addEventListener("input", () => {
    cancel();
    const q = input.value.trim();
    if (q.length < 2) {
      say("");
      return restore();
    }
    timer = setTimeout(run, 300, q);
  });
  input.addEventListener("keydown", (e) => {
    if (e.key !== "Escape") return;
    e.preventDefault();
    clear();
    if (!phone.matches) return;
    setOpen(false);
    toggle.focus();
  });
  $("search-clear").addEventListener("click", () => {
    clear();
    input.focus();
  });
}
