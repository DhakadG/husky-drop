import { api } from "./admin-api-v3.js";
import { $, draw, h, i3 } from "./admin-dom-v3.js";
import { isBusy, jobName, jobRows, outcome } from "./admin-jobs-data-v3.js";
import { showLog } from "./admin-log-v3.js";
import { toast } from "./v3-feedback.js";

// System, Jobs (/admin/pipelines?ui=3): what runs in the background, and the button for it.

const STARTING_MS = 30_000; // GitHub shows a new run only after some seconds
const DONE = { Cancel: "cancelled", Pause: "paused", Resume: "resumed" };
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

async function run(row, [, label, path, body], button) {
  button.disabled = true;
  try {
    const { ok, text } = outcome(await api(path, "POST", body));
    if (ok && ["Run now", "Retry now", "Retry failed"].includes(label)) starting.set(row.id, Date.now());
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
    if (away || row.url.startsWith("/")) out.push(Object.assign(h("a", "j3-link t-caption", away ? "Open on GitHub" : "Open"), { href: row.url, ...(away && { target: "_blank", rel: "noopener" }) }));
  }
  return out;
}

function bar(row) {
  const el = h("progress", "j3-bar");
  Object.assign(el, { max: 1, value: row.done });
  el.setAttribute("aria-label", `${jobName(row)}: ${Math.round(row.done * 100)}%`);
  return el;
}

function jobRow(row) {
  const wait = starting.has(row.id) && !["running", "queued"].includes(row.state);
  const status = h("span", `j3-status t-caption is-${wait ? "queued" : row.state}`, wait ? "Starting…" : row.status);
  const name = h("div", "j3-name", h("h2", "t-label", row.name, ...(row.of ? [h("span", "j3-of", h("i", "", " · "), row.of)] : [])), status);
  const more = h("div", "j3-more", ...(row.done != null ? [bar(row)] : []), h("p", "t-body-small", wait ? "It can take a minute to show up here." : row.detail), ...links(row));
  return h("li", `j3-row is-${row.state}`, h("span", "j3-tile", i3(row.icon)), name, more, h("div", "j3-acts", ...(wait ? [] : row.actions.map((a) => actionButton(row, a)))));
}

function foot(p) {
  const feed = p.changes?.checkedAt ? `Drive was last checked for changes at ${new Date(p.changes.checkedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.` : "Drive has not been checked for changes yet.";
  return [h("span", "", feed), Object.assign(h("a", "j3-link", "Runs, clean-up and details"), { href: "/admin/pipelines" })]; // v2 page
}

export function renderJobs(next) {
  state = next;
  for (const [id, at] of starting) if (Date.now() - at > STARTING_MS) starting.delete(id);
  const down = state.failedLoad || state.jobsFailed;
  const word = down ? "Can’t reach the Worker" : `Worker online · Drive ${state.driveDown ? "disconnected" : "connected"}`;
  $("jobs-online").textContent = word;
  $("jobs-online").className = `c-status t-caption ${down || state.driveDown ? "is-failed" : "is-open"}`;
  const p = state.jobs;
  $("jobs-loading").hidden = !!p || state.jobsFailed;
  $("jobs-none").hidden = !!p || !state.jobsFailed;
  $("jobs-list").hidden = $("jobs-foot").hidden = !p;
  if (!p) return;
  const rows = jobRows(p);
  draw($("jobs-list"), [rows, [...starting.keys()]], () => rows.map(jobRow));
  draw($("jobs-foot"), p.changes?.checkedAt, () => foot(p));
}

for (const id of ["jobs-refresh", "jobs-retry"]) $(id).addEventListener("click", () => loadJobs().catch(() => {}));
