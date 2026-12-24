import { saveCsv } from "./admin-actions-v3.js";
import { api } from "./admin-api-v3.js";
import { $, draw, h, i3 } from "./admin-dom-v3.js";
import { between, byArea, joinLog, logText, pretty, unreadOf } from "./admin-jobs-data-v3.js";
import { csv } from "./admin-people-data-v3.js";
import { toast } from "./v3-feedback.js";

// System, Log (/admin/logs?ui=3): what the Worker and its jobs wrote down, newest first.

const PAGE = 100;
const LEVELS = { info: "Info", warn: "Warn", error: "Error" };
const filter = { level: "", area: "" };
let rows = [];
let more = false;
let loaded = false;
let trouble = ""; // "" | "new" | "old"
let asked = 0;

// ---- Read and unread ----

// ponytail: kept in this browser only, under the name the old pages use. Another device has its own.
const READ_KEY = "hd_log_read";
const MOST_READ = 800;
let errors = []; // the newest ones, whatever the filter shows
// A browser that blocks storage forgets the marks when the page closes.
const stored = (fn) => {
  try {
    return fn(localStorage);
  } catch (error) {
    console.warn("read marks not kept", error.message);
    return null;
  }
};
let readIds = new Set(stored((box) => JSON.parse(box.getItem(READ_KEY))));

function markRead(ids) {
  readIds = new Set([...readIds, ...ids].slice(-MOST_READ));
  stored((box) => box.setItem(READ_KEY, JSON.stringify([...readIds])));
}
export const unread = () => unreadOf(errors, readIds, Date.now());
export async function loadAlerts() {
  errors = (await api(`/api/admin/logs?level=error&limit=${PAGE}`)).rows || [];
}


const ask = (before = 0) => api(`/api/admin/logs?${new URLSearchParams({ limit: PAGE, ...filter, before })}`).then((d) => d.rows || []);

export async function loadLog() {
  const mine = ++asked;
  try {
    const fresh = await ask();
    if (mine !== asked) return; // another filter was chosen meanwhile
    const joined = joinLog(rows, fresh);
    if (!loaded || joined === fresh) more = fresh.length === PAGE;
    rows = joined;
    loaded = true;
    trouble = "";
  } catch {
    if (mine === asked) trouble = "new";
  }
  renderLog();
}

async function older() {
  const mine = asked;
  $("log-older").disabled = $("log-again").disabled = true;
  try {
    const old = await ask(rows.at(-1).id);
    if (mine === asked) {
      rows = [...rows, ...old];
      more = old.length === PAGE;
      trouble = "";
    }
  } catch {
    if (mine === asked) trouble = "old";
  }
  $("log-older").disabled = $("log-again").disabled = false;
  renderLog();
}

export function showLog(next) { // the page loads the rows when it opens
  Object.assign(filter, next);
  const area = $("log-area");
  if (filter.area && areaName(filter.area) === filter.area) area.add(new Option(filter.area, filter.area)); // else the list would fall back to Everything
  area.value = filter.area;
  for (const chip of $("log-chips").children) chip.setAttribute("aria-pressed", chip.dataset.level === filter.level);
  rows = [];
  more = false;
  loaded = false;
  trouble = "";
  stopPicking();
  renderLog();
}

const dayOf = (at) => new Date(at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

const areaName = (area) => [...$("log-area").options].find((o) => o.value === area)?.text || area;

// ---- Picking ----

let picking = false;
let last = 0; // the row picked last, for Shift
const picked = new Set();

function stopPicking() {
  picking = false;
  last = 0;
  picked.clear();
}

function pick(event, id) {
  const ids = event.shiftKey ? between(rows.map((r) => r.id), last, id) : [id];
  for (const x of ids) event.target.checked ? picked.add(x) : picked.delete(x);
  last = id;
  renderLog();
}

function box(r) {
  const input = h("input");
  Object.assign(input, { type: "checkbox", checked: picked.has(r.id) });
  input.dataset.k = `pick-${r.id}`;
  input.setAttribute("aria-label", `Select ${r.message}`);
  input.addEventListener("click", (event) => pick(event, r.id));
  return h("label", "c-checkbox l3-check", input);
}

function line(r) {
  const time = h("time", "l3-time", new Date(r.at).toLocaleTimeString("en-GB"));
  time.dateTime = new Date(r.at).toISOString();
  const parts = [time, h("span", `l3-level is-${r.level}`, LEVELS[r.level] || r.level), h("span", "l3-text", r.message, h("span", "l3-area", h("i", "", " · "), areaName(r.area)))];
  const cls = ["l3-row", picking && "is-picking", picked.has(r.id) && "is-picked", r.level === "error" && readIds.has(r.id) && "is-read"].filter(Boolean).join(" ");
  const first = picking ? [box(r)] : [];
  if (!r.detail) return h("li", cls, ...first, h("div", "l3-line", ...parts));
  const more = h("details", "", h("summary", "l3-line", ...parts, i3("chevron-down")), h("pre", "l3-detail", pretty(r.detail)));
  more.dataset.k = r.id;
  more.firstChild.dataset.k = `row-${r.id}`;
  return h("li", cls, ...first, more);
}

function days() {
  const out = [];
  let day = "";
  for (const r of rows) {
    if (dayOf(r.at) !== day) out.push(h("li", "l3-day t-caption", (day = dayOf(r.at))));
    out.push(line(r));
  }
  return out;
}

function alertStrip(list) {
  const text = `${list.length === PAGE ? `${PAGE}+` : list.length} unread ${list.length === 1 ? "error" : "errors"} since yesterday`;
  const chips = byArea(list).map(([area, n]) => {
    const chip = h("button", "c-filter-chip", areaName(area), " ", h("b", "", n), i3("chevron-right"));
    chip.type = "button";
    chip.dataset.area = chip.dataset.k = area;
    chip.setAttribute("aria-label", `${areaName(area)} ${n}, show them`);
    return chip;
  });
  const all = h("button", "c-button is-ghost is-s", i3("check"), "Mark all read");
  all.type = "button";
  all.dataset.k = "all-read";
  return [i3("x-circle", "l3-alerts-icon"), h("p", "t-label", text), h("div", "p3-chips", ...chips), all];
}

export function renderLog() {
  if ($("log-view").hidden) return;
  const news = unread();
  $("log-alerts").hidden = !news.length;
  draw($("log-alerts"), news.map((r) => r.id), () => alertStrip(news));
  $("log-pick").disabled = !rows.length;
  $("log-pick").setAttribute("aria-pressed", picking);
  $("log-bulk").hidden = !picking;
  $("log-count").textContent = `${picked.size} selected`;
  for (const b of $("log-bulk").querySelectorAll("[data-log=copy], [data-log=read]")) b.disabled = !picked.size;
  $("log-loading").hidden = loaded || !!trouble;
  $("log-list").hidden = !rows.length;
  $("log-none").hidden = !loaded || !!rows.length;
  $("log-older").hidden = !more || trouble === "old";
  $("log-trouble").hidden = !trouble;
  $("log-csv").disabled = !rows.length;
  $("log-trouble-text").textContent = trouble === "old" ? "Couldn’t load older entries." : "Couldn’t load the newest entries.";
  const wasOpen = new Set([...$("log-list").querySelectorAll("details[open]")].map((x) => x.dataset.k));
  draw($("log-list"), [picking, [...picked], rows.map((r) => [r.id, readIds.has(r.id)])], days);
  for (const x of $("log-list").querySelectorAll("details")) if (wasOpen.has(x.dataset.k)) x.open = true;
}

$("log-older").addEventListener("click", older);
$("log-again").addEventListener("click", () => (trouble === "old" ? older() : loadLog()));
$("log-chips").addEventListener("click", (event) => {
  const chip = event.target.closest("[data-level]");
  if (!chip) return;
  showLog({ level: chip.dataset.level });
  loadLog();
});
$("log-area").addEventListener("change", (event) => {
  showLog({ area: event.target.value });
  loadLog();
});
$("log-csv").addEventListener("click", () => saveCsv("log", csv(["Time", "Level", "Area", "Message", "Detail"], rows.map((r) => [new Date(r.at).toISOString(), r.level, r.area, r.message, r.detail]))));

// ---- What the buttons do ----

let changed = () => {}; // the nav shows the unread count too
export const onRead = (fn) => (changed = fn);

function setRead(ids) {
  markRead(ids);
  changed();
}

const BULK = {
  all: () => rows.forEach((r) => picked.add(r.id)),
  copy: async () => {
    const text = rows.filter((r) => picked.has(r.id)).map(logText).join("\n");
    const ok = await navigator.clipboard.writeText(text).then(() => true, () => false);
    toast(ok ? `${picked.size} ${picked.size === 1 ? "entry" : "entries"} copied` : "Couldn’t copy. Try again.", ok ? {} : { kind: "error" });
  },
  read: () => {
    setRead(rows.filter((r) => picked.has(r.id) && r.level === "error").map((r) => r.id));
    stopPicking();
  },
  stop: () => {
    stopPicking();
    $("log-pick").focus();
  },
};
$("log-bulk").addEventListener("click", async (event) => {
  const run = BULK[event.target.closest("[data-log]")?.dataset.log];
  if (!run) return;
  await run();
  renderLog();
});
$("log-pick").addEventListener("click", () => {
  if (picking) stopPicking();
  else picking = true;
  renderLog();
});
$("log-alerts").addEventListener("click", (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.dataset.area) {
    showLog({ area: button.dataset.area, level: "error" });
    loadLog();
    return;
  }
  setRead(unread().map((r) => r.id));
  renderLog();
  $("log-pick").focus();
});
