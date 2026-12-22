import { saveCsv } from "./admin-actions-v3.js";
import { api } from "./admin-api-v3.js";
import { $, draw, h, i3 } from "./admin-dom-v3.js";
import { joinLog, pretty } from "./admin-jobs-data-v3.js";
import { csv } from "./admin-people-data-v3.js";

// System, Log (/admin/logs?ui=3): what the Worker and its jobs wrote down, newest first.

const PAGE = 100;
const LEVELS = { info: "Info", warn: "Warn", error: "Error" };
const filter = { level: "", area: "" };
let rows = [];
let more = false;
let loaded = false;
let trouble = ""; // "" | "new" | "old"
let asked = 0;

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

function choose(next) {
  Object.assign(filter, next);
  Object.assign($("log-area"), { value: filter.area });
  for (const chip of $("log-chips").children) chip.setAttribute("aria-pressed", chip.dataset.level === filter.level);
  rows = [];
  more = false;
  loaded = false;
  trouble = "";
  renderLog();
}
export const showLog = choose; // the page loads it when it opens

const dayOf = (at) => new Date(at).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });

const areaName = (area) => [...$("log-area").options].find((o) => o.value === area)?.text || area;

function line(r) {
  const time = h("time", "l3-time", new Date(r.at).toLocaleTimeString("en-GB"));
  time.dateTime = new Date(r.at).toISOString();
  const parts = [time, h("span", `l3-level is-${r.level}`, LEVELS[r.level] || r.level), h("span", "l3-text", r.message, h("span", "l3-area", h("i", "", " · "), areaName(r.area)))];
  if (!r.detail) return h("li", "l3-row", h("div", "l3-line", ...parts));
  const box = h("details", "", h("summary", "l3-line", ...parts, i3("chevron-down")), h("pre", "l3-detail", pretty(r.detail)));
  box.dataset.k = r.id;
  return h("li", "l3-row", box);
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

export function renderLog() {
  if ($("log-view").hidden) return;
  $("log-loading").hidden = loaded || !!trouble;
  $("log-list").hidden = !rows.length;
  $("log-none").hidden = !loaded || !!rows.length;
  $("log-older").hidden = !more || trouble === "old";
  $("log-trouble").hidden = !trouble;
  $("log-csv").disabled = !rows.length;
  $("log-trouble-text").textContent = trouble === "old" ? "Couldn’t load older entries." : "Couldn’t load the newest entries.";
  const wasOpen = new Set([...$("log-list").querySelectorAll("details[open]")].map((x) => x.dataset.k));
  draw($("log-list"), rows.map((r) => r.id), days);
  for (const x of $("log-list").querySelectorAll("details")) if (wasOpen.has(x.dataset.k)) x.open = true;
}

$("log-older").addEventListener("click", older);
$("log-again").addEventListener("click", () => (trouble === "old" ? older() : loadLog()));
$("log-chips").addEventListener("click", (event) => {
  const chip = event.target.closest("[data-level]");
  if (!chip) return;
  choose({ level: chip.dataset.level });
  loadLog();
});
$("log-area").addEventListener("change", (event) => {
  choose({ area: event.target.value });
  loadLog();
});
$("log-csv").addEventListener("click", () => saveCsv("log", csv(["Time", "Level", "Area", "Message", "Detail"], rows.map((r) => [new Date(r.at).toISOString(), r.level, r.area, r.message, r.detail]))));
