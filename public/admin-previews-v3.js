import { chooseMany } from "./choose-many-v3.js";
import { ask } from "./admin-actions-v3.js";
import { api } from "./admin-api-v3.js";
import { $, draw, h, i3 } from "./admin-dom-v3.js";
import { ago } from "./admin-people-data-v3.js";
import { MOST, albums, failedRows, howMany, lead, liveView, runs, started, totals } from "./admin-previews-data-v3.js";
import { toast } from "./v3-feedback.js";

// System, Video previews (/admin/previews): which videos have a small copy for guests, and the button to make the rest.

const RUN = "/api/admin/previews/run";
const seen = { data: null, folders: null, notes: "", failed: false, reading: false };
const picked = new Set();
let live = null; // the socket reports every step of a run
let view = "all";
let q = "";
let asked = 0;
let timer = 0;

const open = () => !$("previews-view").hidden && document.body.dataset.screen !== "auth";
const running = () => !!(live?.active || seen.data?.active);

export async function loadPreviews() {
  clearTimeout(timer);
  const mine = ++asked;
  const [got] = await Promise.allSettled([api("/api/admin/previews/overview")]);
  if (mine !== asked) return;
  seen.failed = got.status === "rejected";
  if (got.value) {
    seen.data = got.value;
    seen.folders = got.value.folders || seen.folders;
    live = got.value.live || live;
  }
  if (!open()) return;
  renderPreviews();
  if (!seen.folders && !seen.failed && !seen.reading) void readDrive(false);
  clearTimeout(timer);
  timer = setTimeout(() => open() && !document.hidden && loadPreviews(), running() ? 20_000 : 60_000);
}

// The server keeps the list of folders; only this asks Drive for it again.
async function readDrive(fresh) {
  seen.reading = true;
  renderPreviews();
  try {
    const d = await api(`/api/admin/previews/coverage${fresh ? "?fresh=1" : ""}`);
    seen.folders = d.folders;
    if (seen.data) Object.assign(seen.data, { totals: d.totals, failed: d.failed, orphans: d.orphans });
    seen.notes = [d.unreadable?.length && `Couldn’t read ${d.unreadable.join(", ")}.`, d.tooDeep && `${d.tooDeep} folders are too deep to be looked at.`].filter(Boolean).join(" ");
    if (fresh) toast("The folders are up to date");
  } catch {
    toast("Drive took too long to answer. Try again in a minute.", { kind: "error" });
  }
  seen.reading = false;
  renderPreviews();
}

// "previews:live" while a run goes, and once in the snapshot when the socket opens.
export function previewsMessage(msg) {
  const next = msg.type === "previews:live" ? msg.live : msg.previewsLive;
  if (!next) return;
  const ended = live?.active && !next.active;
  live = next;
  if (!open()) return;
  renderPreviews();
  if (ended) loadPreviews().catch(() => {});
}

// ---- Buttons ----

function button(cls, icon, text, run, label = text) {
  const el = h("button", `c-button is-s ${cls}`, i3(icon), h("span", "", text));
  el.type = "button";
  el.dataset.k = label;
  el.setAttribute("aria-label", label);
  el.addEventListener("click", async () => {
    el.disabled = true;
    await run();
    el.disabled = false;
  });
  return el;
}

// What the owner typed. An empty field leaves the number to the server.
const typed = () => Object.fromEntries([["limit", "previews-most"], ["shards", "previews-shards"]].filter(([, id]) => $(id).value).map(([key, id]) => [key, Number($(id).value)]));

async function startRun(body, forget) {
  if (!body.fileIds && !$("previews-numbers").reportValidity()) return false;
  try {
    if (forget) await api("/api/admin/previews/retry", "POST", forget);
    // Without a number the server makes 40. It fills a run up with whatever waits, so the number is what was asked for.
    const { ok, text } = started(await api(RUN, "POST", { limit: howMany(body, seen), ...(!body.fileIds && typed()), ...body }));
    toast(text, ok ? {} : { kind: "error" });
    return ok;
  } catch (error) {
    toast(error.message || "Couldn’t start. Try again.", { kind: "error" });
    return false;
  } finally {
    await loadPreviews();
  }
}

async function stop() {
  if (!(await ask({ title: "Stop making previews?", body: "Previews that are finished stay. The videos that are left wait for the next run.", ok: "Stop" }))) return;
  try {
    const d = await api("/api/admin/previews/cancel", "POST", {});
    toast(d.cancelled ? "Stopping. What is finished stays." : "Nothing is running now.", { kind: "info" });
  } catch (error) {
    toast(error.message, { kind: "error" });
  }
  await loadPreviews();
}

// A video that was given up is left out until its tries are cleared.
const retry = (...ids) => startRun({ fileIds: ids }, { fileIds: ids });

// The next Shift starts anew too.
function pickNone() {
  picked.clear();
  many.forget();
}

async function runPicked() {
  if (await startRun({ folderIds: [...picked] })) pickNone();
  renderPreviews();
}

// ---- Folders ----

function tick(ids, on) {
  for (const id of ids) {
    if (on) picked.add(id);
    else picked.delete(id);
  }
  renderPreviews();
}

function check(label, ids, key) {
  const input = h("input");
  const n = ids.filter((id) => picked.has(id)).length;
  Object.assign(input, { type: "checkbox", checked: n === ids.length, indeterminate: n > 0 && n < ids.length });
  input.dataset.k = key;
  input.setAttribute("aria-label", label);
  input.addEventListener("change", () => tick(ids, input.checked));
  return h("label", "c-checkbox a3-check", input);
}

function bar(value, label) {
  const el = Object.assign(h("progress", "j3-bar"), { max: 1, value });
  el.setAttribute("aria-label", label);
  return el;
}

function folderRow(r) {
  const box = r.open ? check(`Choose ${r.name}`, [r.id], r.id) : h("span", "m3-ok", i3("check"));
  return h("li", "m3-row", box, h("span", "m3-name t-body-small", i3("folder"), h("span", "", r.name)), bar(r.ready / r.videos, `${r.name}: ${r.status}`), h("span", `j3-status t-caption is-${r.state}`, r.status));
}

const closed = new Map(); // album -> closed by hand
function album(a) {
  const ids = a.rows.filter((r) => r.open).map((r) => r.id);
  const details = h("details", "m3-album");
  details.open = closed.has(a.slug) ? !closed.get(a.slug) : a.open || !!q;
  const summary = h("summary", "", h("span", "t-label", a.label), h("span", "t-caption", a.status), i3("chevron-down"));
  summary.dataset.k = `album-${a.slug}`;
  summary.addEventListener("click", () => closed.set(a.slug, details.open));
  details.append(summary, h("ul", "", ...a.rows.map(folderRow)));
  return h("li", "", ids.length ? check(`Choose every waiting folder of ${a.label}`, ids, `all-${a.slug}`) : h("span", "m3-ok", i3("check")), details);
}

function folders() {
  if (!seen.folders) return [h("li", "j3-line t-body-small", seen.reading ? "Reading your folders in Drive. This can take a minute." : "The folders couldn’t be read.")];
  const list = albums(seen.folders, { view, q });
  if (list.length) return list.map(album);
  return [h("li", "j3-line t-body-small", seen.folders.some((f) => f.videos) ? "Nothing matches. Try another word, or choose All." : "Your open albums have no videos.")];
}

// ---- The rest ----

const itemRow = (i) => h("li", i.ok ? "" : "is-failed", i3(i.ok ? "check" : "alert"), h("span", "t-body-small", i.name), h("span", "t-caption", i.note));
function livePanel(v) {
  const file = (w) => h("li", "", i3("video"), h("div", "", h("span", "m3-file t-body-small", w.name), h("span", "t-caption", `${w.stage} · ${w.size}`), bar(w.done, `${w.name}: ${Math.round(w.done * 100)}%`)));
  const away = Object.assign(h("a", "j3-link t-caption", "Open on GitHub"), { href: v.url, target: "_blank", rel: "noopener" });
  const ended = v.ended.length ? [h("h3", "t-label", "Just finished"), h("ul", "m3-ended", ...v.ended.map(itemRow))] : [];
  return [h("div", "m3-live-head", h("h2", "t-heading", `Making previews · ${v.title}`), h("span", "t-body-small", v.facts), ...(v.url ? [away] : []), stopButton()), bar(v.done, "All videos of this run"), h("ul", "m3-now", ...v.now.map(file)), ...ended];
}

function failedRow(f) {
  return h("li", "j3-line", h("div", "", h("span", "a3-name t-label", f.name), h("span", "j3-status t-caption is-failed", f.why), h("span", "t-caption", f.note)), button("is-secondary", "refresh", "Try again", () => retry(f.id), `Try again: ${f.name}`));
}

function runRow(r) {
  const head = h("summary", "j3-line", h("div", "", h("span", `j3-status t-label is-${r.state}`, r.status), h("span", "t-caption", [r.how, r.facts].filter(Boolean).join(" · "))), h("span", "j3-num t-caption", ago(r.at)), i3("chevron-down"));
  head.dataset.k = `run-${r.id}`;
  if (!r.items.length) {
    head.lastChild.remove();
    return h("li", "", h("div", "j3-line", ...head.childNodes));
  }
  const again = r.again.length ? [button("is-secondary", "refresh", "Try the failed ones again", () => retry(...r.again), `Try the failed ones again: ${r.status}, ${ago(r.at)}`)] : [];
  return h("li", "", h("details", "m3-run", head, h("ul", "", ...r.items.map(itemRow)), ...again));
}

const tile = ([label, value, bad]) => h("div", `c-kpi-tile${bad ? " is-wrong" : ""}`, h("span", "c-kpi-tile-label", label), h("span", "c-kpi-tile-value", value));

const stopButton = () => button("is-secondary", "close", "Stop", stop, "Stop making previews");
function headButtons({ totals: t }) {
  if (running()) return live?.active ? [] : [stopButton()];
  return t.pending ? [button("is-primary", "play", "Make all now", () => startRun({}), "Make all now: every waiting preview")] : [];
}

function paintBulk() {
  const n = picked.size;
  $("previews-bulk").hidden = !n;
  $("previews-picked").textContent = n > MOST ? `${n} chosen, ${MOST} at most` : `${n} ${n === 1 ? "folder" : "folders"} chosen`;
  $("previews-go").disabled = n > MOST;
}

export function renderPreviews() {
  const d = seen.data;
  $("previews-loading").hidden = !!d || seen.failed;
  $("previews-none").hidden = !!d || !seen.failed;
  $("previews-body").hidden = !d;
  if (!d) return;
  const v = liveView(live);
  const bad = failedRows(d.failed);
  const past = runs(d.runs);
  const minute = Math.floor(Date.now() / 60_000);
  draw($("previews-acts"), [running(), !!v, d.totals.pending], () => headButtons(d));
  draw($("previews-totals"), d.totals, () => totals(d.totals).map(tile));
  $("previews-live").hidden = !v;
  if (v) draw($("previews-live"), v, () => livePanel(v));
  $("previews-next").textContent = lead(d);
  draw($("previews-folders"), [seen.folders, seen.reading, view, q, [...picked]], folders);
  $("previews-fresh").disabled = seen.reading;
  $("previews-notes").textContent = seen.notes;
  $("previews-bad").hidden = !bad.length;
  draw($("previews-failed"), [bad, minute], () => bad.map(failedRow));
  draw($("previews-runs"), [past, minute], () => (past.length ? past.map(runRow) : [h("li", "j3-line t-body-small", "No runs yet.")]));
  paintBulk();
}

export function openPreviews() {
  pickNone();
  loadPreviews().catch(() => {});
}

// Shift, or the mouse over the rows of the open albums.
const boxOf = (row) => row.querySelector("input");
const many = chooseMany({
  area: $("previews-folders"),
  tile: ".m3-row",
  keyOf: (row) => boxOf(row)?.dataset.k,
  has: (row) => picked.has(boxOf(row).dataset.k),
  set(pairs) {
    for (const [row, yes] of pairs) picked[yes ? "add" : "delete"](boxOf(row).dataset.k);
    renderPreviews();
  },
});
$("previews-numbers").addEventListener("submit", (event) => event.preventDefault());
$("previews-retry").addEventListener("click", () => loadPreviews());
$("previews-fresh").addEventListener("click", () => readDrive(true));
$("previews-all").addEventListener("click", async (event) => {
  event.currentTarget.disabled = true;
  await startRun({ retryFailed: true, fileIds: failedRows(seen.data.failed).map((f) => f.id) });
  $("previews-all").disabled = false;
});
$("previews-go").addEventListener("click", runPicked);
$("previews-stop").addEventListener("click", () => {
  pickNone();
  renderPreviews();
});
$("previews-chips").addEventListener("click", (event) => {
  const chip = event.target.closest("[data-chip]");
  if (!chip) return;
  view = chip.dataset.chip;
  for (const c of $("previews-chips").children) c.setAttribute("aria-pressed", c === chip);
  renderPreviews();
});
$("previews-q").addEventListener("input", (event) => {
  q = event.target.value;
  renderPreviews();
});
