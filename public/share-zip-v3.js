// The v3 gallery's select mode and ZIP downloads (share-v3.html). share-select.js
// keeps the selection itself; this adds the "all" scope, the dock and the ZIP
// job. The job lives here, not in a folder view, so browsing never stops it.
// Nothing here touches the DOM at import: share-v3-test reads the pure parts.
import { chooseMany } from "./choose-many-v3.js";
import { h, i3, settle as settleSearch } from "./share-tools-v3.js";
import { withClips } from "./share-viewer-parts-v3.js";

const $ = (id) => document.getElementById(id);
const GONE = new Set([404, 410]); // the ticket expired
const POLL_MS = 2000; // each poll reads the ticket from KV
const START_MS = 2 * 60000; // a phone may be asking where to save the file
const QUIET_MS = 5 * 60000;

// ---- Pure ----

// What a status answer means for the job. `s` is null when nobody answered.
export function judge(job, s, now) {
  const state = s?.state;
  if (state === "done" || state === "short" || state === "failed") return state;
  if (state === "cancelled") return "failed"; // Cancel here ends the job at once, so this is a lost connection
  if (state === "gone" || (state === "waiting" && job.seen)) return "lost";
  if (state === "running" && (!job.seen || s.sent !== job.sent)) {
    Object.assign(job, { seen: true, sent: s.sent, total: s.total, at: now });
    return "running";
  }
  if (now - job.at > (job.seen ? QUIET_MS : START_MS)) return job.seen ? "lost" : "failed";
  return job.seen ? "running" : "waiting";
}

export const percent = (job) => (job.total > 0 ? Math.min(100, Math.floor((job.sent / job.total) * 100)) : 0);

export function totals(sel, selected, summary) {
  const chosen = [...(sel.all ? sel.except : selected).values()];
  const picked = withClips(chosen);
  const bytes = picked.reduce((n, f) => n + f.size, 0);
  if (!sel.all) return { n: chosen.length, bytes };
  return { n: Math.max(0, summary.files - picked.length), bytes: Math.max(0, summary.bytes - bytes) };
}

// ---- State ----

let api = null;
let job = null; // the one ZIP being prepared
let note = null; // a dock message with one action
let pick = null; // "By folder": the folders still to download
let painted = "";
let said = "";

const base = () => api.current()?.base || api.current();
const summary = () => base()?.summary;
const count = (n) => n.toLocaleString("en-GB");
const files = (n) => `${count(n)} file${n === 1 ? "" : "s"}`;

// The server's "all" knows no filter, search or favourites, so those select what is shown.
const canAll = () => summary()?.files > 0 && api.filter() === "all" && !api.current().base;

function button(cls, action, ...kids) {
  const el = h("button", cls, ...kids);
  el.type = "button";
  el.addEventListener("click", action);
  return el;
}

function closeButton(label, action) {
  const el = button("c-icon-button", action, i3("close"));
  el.setAttribute("aria-label", label);
  return el;
}

// ---- Select mode ----

let many = { forget() {} }; // Shift and dragging with the mouse
// A finger that holds and drags is in share-select.js, for both designs.
const chooseTiles = () => chooseMany({
  area: document.querySelector("main"),
  tile: ".g-card",
  keyOf: (el) => el._file?.id,
  has: (el) => api.isSelected(el._file.id),
  set(pairs) {
    api.sel.paint = () => {}; // once for all of them
    for (const [el, yes] of pairs) if (api.isSelected(el._file.id) !== yes) api.toggle(el._file, el);
    api.sel.paint = paint;
    paint();
  },
  ready: () => api.allowZip() && (api.sel.on || api.selected.size > 0),
  begin: () => api.allowZip(), // the first photo turns it on
});

function drop() {
  many.forget();
  Object.assign(api.sel, { all: false });
  api.sel.except.clear();
  api.selected.clear();
}

function repaintTiles() {
  document.querySelectorAll(".g-card").forEach((el) => el._file && el.classList.toggle("selected", api.isSelected(el._file.id)));
  paint();
}

function enter() {
  api.closeView();
  settleSearch();
  api.sel.on = true;
  note = null;
  repaintTiles();
  $("select-exit").focus({ preventScroll: true });
  // Bring the photos up under the bar, as if the album head were gone.
  const gap = (document.querySelector(".g-card")?.getBoundingClientRect().top || 0) - $("select-bar").offsetHeight - 8;
  if (gap > 0) window.scrollBy({ top: gap, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
}

function leave() {
  const focused = $("select-bar").contains(document.activeElement) || $("zip-dock").contains(document.activeElement);
  drop();
  api.sel.on = false;
  repaintTiles();
  if (focused) $("select-toggle").focus({ preventScroll: true });
}

function selectShown(except = new Set()) {
  drop();
  for (const file of api.visible.values()) if (!except.has(file.id)) api.selected.set(file.id, file);
}

export function selectAll() {
  if (canAll()) {
    drop();
    api.sel.all = true;
  } else {
    selectShown();
    if (api.current()?.folders.some((f) => f.nextPageToken)) api.toast("Selected the files loaded so far", "This folder has more. Scroll to load them, then select all again.");
  }
  repaintTiles();
}

export function clear() {
  drop();
  repaintTiles();
}

// Another folder opened: "all" meant the one before. Picked files stay picked.
export function moved() {
  if (!api) return;
  many.forget();
  api.sel.all = false;
  api.sel.except.clear();
  if (!job) pick = null;
  if (!note?.keep) note = null;
}

// ---- The ZIP job ----

const here = () => api.here()?.token || undefined;

function downloadSelection() {
  if (api.sel.all) return start({ all: true, folderToken: here(), except: withClips([...api.sel.except.values()]).map((f) => f.id) });
  startFiles([...api.selected.values()]);
}

function startFiles(files) {
  const picked = withClips(files).filter((f) => !f.downloadBlocked);
  if (!picked.length) return api.toast("Download blocked", "These files are not safe to share publicly.", "warn");
  start({ files: picked.map((f) => ({ dl: f.dl, name: f.name, size: f.size, mime: f.mime })) });
}

// `origin` is the first request, made from `listing`: a retry whose ticket has expired starts over from it.
async function start(body, origin = body, listing = base()) {
  if (job) return;
  const mine = { sent: 0, total: 0, seen: false, at: Date.now(), origin, listing, ctrl: new AbortController() };
  job = mine;
  note = null;
  api.track("zip_requested", { selected: body.files?.length || 0 });
  paint();
  const { status, d } = await ticket(body, mine.ctrl.signal);
  if (job !== mine) return; // cancelled
  if (status === 200) return run(mine, d);
  job = null;
  if (body.retry && GONE.has(status)) return start(origin, origin, listing);
  refused(status, d, body, mine);
  paint();
}

// status 0: offline or cancelled.
function ticket(body, signal) {
  return fetch("/api/share/zip-ticket", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ slug: api.slug, pin: api.pin(), track: true, format: api.format(), ...body }),
    signal,
  }).then(async (r) => ({ status: r.status, d: await r.json().catch(() => ({})) }), () => ({ status: 0, d: {} }));
}

function refused(status, d, body, { origin, listing }) {
  if (status === 413) return overCap(body, d, listing);
  if (body.all && listing === base() && (status === 409 || status === 400)) return notCounted(body);
  api.track("zip_failed", { message: String(d.error || "offline").slice(0, 120) });
  if (d.error && status !== 500) api.toast(status === 451 ? "Download blocked" : "Could not make the ZIP", d.error, "err");
  failed("The ZIP did not start.", () => start(body, origin, listing));
}

function run(mine, d) {
  Object.assign(mine, { ticket: d.ticket, total: d.bytes, at: Date.now() });
  if (d.blocked?.length) api.toast("Skipped blocked files", `${files(d.blocked.length)} left out as unsafe to share.`, "warn");
  if (d.complete === false) api.toast("Some files may be missing", "This album is still being counted.", "warn");
  const a = h("a", "");
  a.href = d.url;
  a.download = "";
  document.body.append(a);
  a.click();
  a.remove();
  api.track("zip_started", { count: d.count, bytes: d.bytes });
  if (!pick) drop();
  if (!pick) api.sel.on = false;
  repaintTiles();
  setTimeout(poll, POLL_MS, mine);
}

async function poll(mine) {
  // No answer is null: judge() gives up after a while.
  const s = await fetch(`/api/share/zip-status/${mine.ticket}`, { signal: AbortSignal.timeout(10_000) })
    .then((r) => (r.ok ? r.json() : GONE.has(r.status) ? { state: "gone" } : null))
    .catch(() => null);
  if (job !== mine) return;
  const verdict = judge(mine, s, Date.now());
  if (verdict === "running" || verdict === "waiting") {
    setTimeout(poll, POLL_MS, mine);
    return paint();
  }
  job = null;
  settle(mine, verdict, s);
  paint();
}

function settle(mine, verdict, s) {
  const again = () => start({ retry: mine.ticket }, mine.origin, mine.listing);
  if (verdict === "short") failed(`ZIP finished. ${files(s.missingCount)} missing.`, again);
  // A browser throws a broken ZIP away, so Retry sends every file and no count is shown.
  else if (verdict === "failed") failed(s && s.state !== "waiting" ? "ZIP stopped before the end." : "The ZIP did not start.", again);
  else if (verdict === "lost") api.toast("Check your downloads", "We lost track of this ZIP. It may still be downloading.");
  else {
    if (pick) pick.done.add(mine.origin);
    api.toast("ZIP ready", "It is in your downloads.", "ok");
  }
}

function cancel() {
  const { ticket, ctrl } = job;
  ctrl.abort();
  job = null;
  if (ticket) fetch(`/api/share/zip-cancel/${ticket}`, { method: "POST" }).catch(() => {});
  paint();
}

function failed(text, action) {
  note = { cls: "is-failed", icon: "x-circle", text, label: "Retry", glyph: "retry", action, keep: true };
}

// ---- Too many files, or no index ----

// `listing` is the folder the request was made from: the visitor may have moved on.
function overCap(body, d, listing) {
  const inside = pick?.items.find((i) => i.body === body);
  const folders = listing?.folders || [];
  const subs = body.all && !inside ? folders.flatMap((f) => f.subfolders || []) : [];
  note = {
    cls: "is-over-cap",
    icon: "alert",
    text: `${files(d.count || 0)}. Downloads hold ${count(d.limit || 1000)}.`,
  };
  if (inside?.sub) {
    Object.assign(note, { label: "Open folder", action: () => { pick = null; note = null; api.open(inside.sub); } });
  } else if (subs.length) {
    const request = (extra) => ({ all: true, except: body.except, ...extra });
    const items = subs.map((sub) => ({ sub, name: sub.name, n: api.stats()?.[sub.fid]?.files, body: request({ folderToken: sub.ls }) }));
    if (folders.some((f) => f.files.length)) items.push({ name: "Files outside folders", body: request({ folderToken: body.folderToken, direct: true }) });
    Object.assign(note, { label: "By folder", action: () => { note = null; pick = { items, done: new Set() }; paint(); } });
  }
}

// The server has no file list for this album yet: offer what is on the page.
function notCounted(body) {
  selectShown(new Set(body.except));
  api.sel.on = true;
  repaintTiles();
  api.toast("Selected the files loaded so far", "This album is still being counted, so it cannot be downloaded in one go yet.");
}

// ---- Paint ----

function row(cls, ...kids) {
  return h("div", `c-selection-dock ${cls}`, ...kids);
}

function ring() {
  const NS = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("class", "c-selection-dock-ring");
  svg.setAttribute("viewBox", "0 0 28 28");
  svg.setAttribute("aria-hidden", "true");
  for (const part of ["track", "fill"]) {
    const c = document.createElementNS(NS, "circle");
    for (const [k, v] of Object.entries({ class: `c-selection-dock-ring-${part}`, cx: 14, cy: 14, r: 12, pathLength: 100 })) c.setAttribute(k, v);
    svg.append(c);
  }
  svg.lastChild.setAttribute("transform", "rotate(-90 14 14)");
  return svg;
}

function pickList() {
  return h("ul", "g3-pick", ...pick.items.map((item) => {
    const got = pick.done.has(item.body);
    const el = button("g3-pick-row", () => start(item.body), i3(item.sub ? "folder" : "image"), h("span", "", item.name), h("small", "", got ? "Downloaded" : item.n ? files(item.n) : ""), i3(got ? "check" : "download"));
    return h("li", "", el);
  }));
}

// The dock shows one thing: the running ZIP, a message, the folder list or the selection.
function dock() {
  const label = (cls, text) => h("span", `${cls} c-selection-dock-label`, text);
  if (job) return ["job", [row("is-preparing", ring(), label("t-numeric", ""), button("c-button is-secondary", cancel, "Cancel"))]];
  if (note) {
    const act = note.action ? [button("c-button is-primary", note.action, ...(note.glyph ? [i3(note.glyph)] : []), note.label)] : [];
    const close = closeButton("Dismiss", () => { note = null; paint(); });
    return [note.text, [row(note.cls, h("span", "c-selection-dock-icon", i3(note.icon)), label("t-body-small", note.text), ...act, close)]];
  }
  if (pick) {
    const text = "Download by folder";
    return [`pick ${pick.done.size}`, [pickList(), row("is-selected", closeButton("Close", () => { pick = null; paint(); }), label("t-label", text))], text];
  }
  const { n, bytes } = totals(api.sel, api.selected, summary());
  if (!api.sel.on || !n) return ["", []];
  const text = `${count(n)} selected · ${fmtBytes(bytes)}`;
  return [text, [row("is-selected", closeButton("Clear selection", clear), label("t-numeric", text), button("c-button is-primary", downloadSelection, i3("download"), "Download"))]];
}

export function paint() {
  document.body.classList.toggle("selecting", api.sel.on);
  paintButtons(summary());
  paintDock();
}

function paintButtons(s) {
  const { sel, selected } = api;
  $("select-bar").hidden = !sel.on;
  $("select-title").textContent = $("label").textContent;
  const zip = api.allowZip() && !!base()?.folders.some((f) => f.files.length || f.subfolders?.length);
  $("select-toggle").hidden = !zip;
  const picks = api.picks();
  const all = picks ? { files: picks.length, bytes: picks.reduce((n, f) => n + f.size, 0) } : s;
  $("zip-all").hidden = !zip || !(all?.files > 0);
  $("zip-all").disabled = !!job;
  if (all) $("zip-all-text").textContent = `All · ${fmtBytes(all.bytes)}`;
  const full = sel.all ? !sel.except.size : selected.size > 0 && selected.size >= (canAll() ? s.files : api.visible.size);
  $("select-all").hidden = full;
  $("select-none").hidden = !full;
}

function paintDock() {
  const [key, nodes, spoken = key] = dock();
  const box = $("zip-dock");
  if (key !== painted) {
    const focused = box.contains(document.activeElement);
    box.replaceChildren(...nodes);
    box.hidden = !nodes.length;
    if (focused) (box.querySelector("button") || $(api.sel.on ? "select-exit" : "select-toggle")).focus({ preventScroll: true });
    painted = key;
  }
  if (job) {
    const p = percent(job);
    box.querySelector(".c-selection-dock-label").textContent = job.seen ? `Preparing ZIP · ${p}% · ${fmtBytes(job.sent)}` : "Preparing ZIP";
    box.querySelector(".c-selection-dock-ring-fill").setAttribute("stroke-dasharray", `${p} 100`);
  }
  // Progress is not read out: only a change of what the dock is about.
  const text = job ? "Preparing ZIP" : spoken;
  if (text !== said) $("zip-say").textContent = said = text;
}

export function install(engine) {
  api = engine;
  api.sel.paint = paint;
  many = chooseTiles();
  const phone = matchMedia("(max-width: 640px)");
  const place = () => (phone.matches ? $("gallery-tools-toggle").before($("zip-all")) : $("select-toggle").after($("zip-all")));
  place();
  phone.addEventListener("change", place);
  document.body.classList.toggle("no-zip", !api.allowZip());
  $("select-toggle").addEventListener("click", enter);
  $("select-exit").addEventListener("click", leave);
  $("zip-all").addEventListener("click", () => (api.picks() ? startFiles(api.picks()) : start({ all: true, folderToken: here() })));
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && api.sel.on && !e.defaultPrevented) leave();
  });
  paint();
}
