import { api } from "./admin-api-v3.js";
import { $, draw, h, i3 } from "./admin-dom-v3.js";
import { albumRows, busyLine, isBusy, jobName, jobRows, outcome, pageRows, runRows, totals } from "./admin-jobs-data-v3.js";
import { ago } from "./admin-people-data-v3.js";
import { ask } from "./admin-actions-v3.js";
import { showLog } from "./admin-log-v3.js";
import { toast } from "./v3-feedback.js";

// System, Jobs (/admin/pipelines?ui=3): what runs in the background, and the button for it.

const STARTING_MS = 30_000; // GitHub shows a new run only after some seconds
const DONE = { Cancel: "cancelled", Pause: "paused", Stop: "stopped", Resume: "resumed" };
const opened = new Set(); // whose past runs are open
const starting = new Map(); // row id -> when its button was pressed
let state = null;
let redraw = () => {};
let go = null;
let timer = 0;
let asked = 0;

const open = () => !$("jobs-view").hidden && document.body.dataset.screen !== "auth";

function again(ms) {
  timer = setTimeout(() => open() && (document.hidden ? again(ms) : loadJobs()), ms);
}

// The other pages ask every few minutes. This one asks more often while it is open.
export async function loadJobs() {
  clearTimeout(timer);
  const mine = ++asked;
  const [got] = await Promise.allSettled([api("/api/admin/pipelines")]);
  if (mine !== asked) return; // a newer request answers for this one
  state.jobsFailed = got.status === "rejected";
  if (got.value) state.jobs = got.value;
  if (!open()) return;
  redraw();
  clearTimeout(timer);
  again(starting.size || isBusy(jobRows(state.jobs)) ? 10_000 : 30_000);
}

export function openJobs(next, nextRedraw, nextGo) {
  state = next;
  redraw = nextRedraw;
  go = nextGo;
  loadJobs().catch(() => {});
}

// The bucket is swept a page at a time; each answer says where the next one starts.
async function sweep(path, tell, sum = { cursor: null, scannedSoFar: 0, removedSoFar: 0 }) {
  const r = await api(path, "POST", sum);
  const next = { cursor: r.cursor, scannedSoFar: sum.scannedSoFar + r.scanned, removedSoFar: sum.removedSoFar + r.removed };
  tell(`${next.scannedSoFar.toLocaleString()} checked`);
  return r.cursor ? sweep(path, tell, next) : { ok: true, text: `Old previews: ${next.removedSoFar.toLocaleString()} removed` };
}

async function run(row, [, label, path, body], button) {
  const sweeping = row.id === "cleanup";
  if (sweeping && !(await ask({ title: "Remove old previews?", body: "This removes small preview copies that no open album uses. Your files in Google Drive stay as they are, and a preview is made again when it is needed.", ok: "Remove previews" }))) return;
  if (label === "Cancel" && !(await ask({ title: `Cancel “${jobName(row)}”?`, body: row.id === "archive" ? "It has not started, so no photo was changed." : "What is finished stays. The rest waits for the next run.", ok: "Cancel the run" }))) return;
  button.disabled = true;
  try {
    const { ok, text } = sweeping ? await sweep(path, (text) => (button.lastChild.textContent = text)) : outcome(await api(path, "POST", body), path);
    if (ok && ["Run now", "Retry now", "Retry failed", "Read now", "Continue"].includes(label)) starting.set(row.id, Date.now());
    if (sweeping) button.lastChild.textContent = label;
    if (text || ok) toast(text || `${jobName(row)}: ${DONE[label] || "started"}`, ok ? {} : { kind: "error" });
  } catch (error) {
    toast(`${jobName(row)}: ${error.message || "that didn’t work"}`, { kind: "error" });
  }
  button.disabled = false;
  await loadJobs();
}

function actionButton(row, action) {
  const [icon, label, , , main] = action;
  const button = h("button", `c-button is-s ${main ? "is-primary" : "is-secondary"}`, i3(icon), h("span", "", label));
  button.type = "button";
  button.dataset.k = `${row.id}-${label}`;
  button.setAttribute("aria-label", `${label}: ${jobName(row)}`);
  button.addEventListener("click", () => void run(row, action, button));
  return button;
}

function links(row) {
  const out = [];
  if (row.log) {
    const button = h("button", "j3-link t-caption", "View in log");
    button.type = "button";
    button.addEventListener("click", () => {
      showLog({ area: row.log, level: "error" });
      go("/admin/logs");
    });
    out.push(button);
  }
  if (row.url) {
    const away = row.url.startsWith("https://github.com/");
    if (away || row.url.startsWith("/")) out.push(Object.assign(h("a", "j3-link t-caption", away ? "Open on GitHub" : `Open ${row.name.toLowerCase()}`), { href: row.url, ...(away && { target: "_blank", rel: "noopener" }) }));
  }
  return out;
}

function bar(row) {
  const el = h("progress", "j3-bar");
  Object.assign(el, { max: 1, value: row.done });
  el.setAttribute("aria-label", `${jobName(row)}: ${Math.round(row.done * 100)}%`);
  return el;
}

function past(row) {
  if (!row.past?.length) return [];
  const head = h("summary", "j3-link t-caption", "Past runs");
  head.dataset.k = `past-${row.id}`;
  const list = h("details", "j3-past", head, h("ul", "", ...row.past.map((text) => h("li", "t-caption", text))));
  list.open = opened.has(row.id);
  list.addEventListener("toggle", () => (list.open ? opened.add(row.id) : opened.delete(row.id)));
  return [list];
}

function jobRow(row) {
  const wait = starting.has(row.id) && !["running", "queued"].includes(row.state);
  const status = h("span", `j3-status t-caption is-${wait ? "queued" : row.state}`, wait ? "Starting…" : row.status);
  const name = h("div", "j3-name", h("h2", "t-label", row.name, ...(row.of ? [h("span", "j3-of", h("i", "", " · "), row.of)] : [])), status);
  const more = h("div", "j3-more", ...(row.done != null ? [bar(row)] : []), h("p", "t-body-small", wait ? "It can take a minute to show up here." : row.detail), ...links(row), ...past(row));
  return h("li", `j3-row is-${row.state}`, h("span", "j3-tile", i3(row.icon)), name, more, h("div", "j3-acts", ...(wait ? [] : row.actions.map((a) => actionButton(row, a)))));
}

function albumRow(row) {
  const wait = starting.has(row.id) && row.state !== "running";
  const name = Object.assign(h("a", "a3-name t-label", row.of), { href: `/admin/shares/${row.slug}?ui=3` });
  const status = h("span", `j3-status t-caption is-${wait ? "queued" : row.state}`, wait ? "Starting…" : row.status);
  const more = row.state === "idle" ? [] : [h("p", "t-caption", row.detail, ...links(row).flatMap((a) => [" ", a]))];
  return h("li", "j3-line", h("div", "", name, status, ...more), h("span", "j3-num t-caption", `${row.files.toLocaleString()} files`), h("div", "j3-acts", ...(wait ? [] : row.actions.map((a) => actionButton(row, a)))));
}

function runRow(row) {
  const away = Object.assign(h("a", "j3-link t-caption", "Open"), { href: row.url, target: "_blank", rel: "noopener" });
  away.setAttribute("aria-label", `Open this ${row.name} run on GitHub`);
  return h("li", "j3-line", h("div", "", h("span", "t-label", row.name), h("span", `j3-status t-caption is-${row.state}`, row.status)), h("span", "j3-num t-caption", `${row.how} · ${ago(row.at)}`), away);
}

const totalTile = ([label, n]) => h("div", "c-kpi-tile", h("span", "c-kpi-tile-label", label), h("span", "c-kpi-tile-value", n.toLocaleString()));

function fillLists(p) {
  const albums = albumRows(p);
  const runs = runRows(p);
  draw($("jobs-totals"), totals(p), () => totals(p).map(totalTile));
  draw($("jobs-albums"), [albums, [...starting.keys()]], () => (albums.rows.length ? albums.rows.map(albumRow) : [h("li", "j3-line t-body-small", "No open albums.")]));
  $("jobs-ended").textContent = albums.ended ? `${albums.ended} ended ${albums.ended === 1 ? "album is" : "albums are"} not read any more.` : "";
  draw($("jobs-runs"), runs, () => (runs.length ? runs.map(runRow) : [h("li", "j3-line t-body-small", p.github?.configured ? "No runs yet." : "Shown once a GitHub token is set.")]));
}

export function renderJobs(next) {
  state = next;
  for (const [id, at] of starting) if (Date.now() - at > STARTING_MS) starting.delete(id);
  const p = state.jobs;
  // An answer from this page is newer than a failed load of the overview.
  const down = state.jobsFailed || (state.failedLoad && !p);
  const word = down ? "Can’t reach the Worker" : `Worker online · Drive ${state.driveDown ? "disconnected" : "connected"}${p ? ` · ${busyLine(p)}` : ""}`;
  $("jobs-online").textContent = word;
  $("jobs-online").className = `c-status t-caption ${down || state.driveDown ? "is-failed" : "is-open"}`;
  $("jobs-loading").hidden = !!p || state.jobsFailed;
  $("jobs-none").hidden = !!p || !state.jobsFailed;
  $("jobs-totals").hidden = $("jobs-body").hidden = !p;
  if (!p) return;
  const rows = pageRows(p);
  draw($("jobs-list"), [rows, [...starting.keys()]], () => rows.map(jobRow));
  fillLists(p);
}

for (const id of ["jobs-refresh", "jobs-retry"]) $(id).addEventListener("click", () => loadJobs().catch(() => {}));
