import { activity, ago, daily, monthToDate, storage } from "./admin-data-v3.js";
import { allTime } from "./admin-lists-data-v3.js";
import { $, draw, h, i3, s } from "./admin-dom-v3.js";
import { renderLiveNow, spark } from "./admin-live-v3.js";
import { roll } from "./motion-v3.js";
import { jobName } from "./admin-jobs-data-v3.js";

// Home: what is arriving now, how the month is going, and what needs a look.
const DAYS = 30;
const JOBS = "/admin/pipelines?ui=3";

function pills({ live, failed, driveDown, offline }) {
  const running = live.filter((x) => x.state === "uploading").length;
  const out = [h("span", "a3-pill t-caption", h("i", "a3-dot"), driveDown ? "0 live · paused" : `${running} live`)];
  if (offline) out.push(h("span", "a3-pill t-caption", i3("refresh"), "Live updates off, trying again"));
  if (failed?.length) {
    const link = h("a", "a3-pill is-err t-caption", i3("alert"), `${failed.length} job${failed.length === 1 ? "" : "s"} failed`, i3("chevron-right"));
    link.href = JOBS;
    link.dataset.k = "jobs";
    out.push(link);
  }
  return out;
}

function tile(label, short, value, ...rest) {
  const number = h("span", "c-kpi-tile-value", value);
  roll(number, label);
  return h("div", "c-kpi-tile", h("span", "c-kpi-tile-label", h("span", "a3-wide", label), h("span", "a3-phone", short)), number, ...rest);
}

const RETRY = "Couldn’t load. Trying again soon.";

function storageTile(quota) {
  const { value, note, level } = storage(quota);
  const el = tile("Drive storage", "Drive storage", value, h("span", `c-kpi-tile-delta${level ? "" : " is-quiet"}`, ...(level ? [i3("alert")] : []), h("span", "", note)));
  el.classList.add("a3-storage");
  el.classList.toggle("is-alert", !!level);
  return el;
}

function notices(list) {
  return list.map((n) => {
    const link = n.action && h("a", "c-notice__action", n.action);
    if (link) Object.assign(link, { href: "/library/duplicates" }).dataset.k = "copies";
    return h("div", `c-notice is-${n.kind}`, i3(n.icon, "c-notice__icon"), h("span", "c-notice__text", n.text), ...(link ? [link] : []));
  });
}

function tiles({ overview, series, failed, driveDown }) {
  const space = storageTile(overview.quota);
  const problems = [driveDown && "Google Drive is disconnected", ...(failed || []).map((x) => `${jobName(x)} failed`)].filter(Boolean);
  const attention = tile("Needs attention", "Needs attention", problems.length || failed ? String(problems.length) : "–", h("span", "c-kpi-tile-delta", ...(problems.length ? [i3("alert"), Object.assign(h("a", "", problems[0]), { href: JOBS })] : [failed ? "All clear" : "Couldn’t check the jobs"])));
  attention.classList.add("a3-wide");
  attention.classList.toggle("is-alert", problems.length > 0);
  if (!series) {
    const none = () => h("span", "c-kpi-tile-delta a3-wide is-quiet", RETRY);
    return [tile("Delivered this month", "This month", "–", none()), tile("Files this week", "This week", "–", none()), space, attention];
  }
  const month = monthToDate(series);
  const week = daily(series, "files", 7);
  const files = week.reduce((n, p) => n + p.v, 0);
  const today = week.at(-1).v;
  const change = month.change === null ? `Nothing by this day in ${month.name}` : !month.change ? `Same as ${month.name}` : `${Math.abs(month.change)}% ${month.change > 0 ? "more" : "less"} than ${month.name}`;
  const delta = h("span", "c-kpi-tile-delta a3-wide", change);
  delta.classList.toggle("is-quiet", !(month.change > 0));
  return [
    tile("Delivered this month", "This month", fmtBytes(month.bytes), delta),
    tile("Files this week", "This week", files.toLocaleString(), spark(week.map((p) => p.v)), h("span", `c-kpi-tile-delta a3-wide${today ? "" : " is-quiet"}`, today ? `+${today.toLocaleString()} today` : "None today")),
    space,
    attention,
  ];
}

const label = (p) => new Date(`${p.day}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

export function chart(series, metric = "bytes") {
  if (!series) return [h("p", "a3-empty t-body-small", RETRY)];
  const points = daily(series, metric, DAYS);
  const say = (n) => (metric === "bytes" ? fmtBytes(n) : n.toLocaleString());
  const max = Math.max(1, ...points.map((p) => p.v));
  const bars = points.map((p, i) => {
    const height = p.v ? Math.max(3, (108 * p.v) / max) : 2;
    return s("rect", { x: (i * 11.3).toFixed(1), y: (108 - height).toFixed(1), width: 8, height: height.toFixed(1), rx: 1.5, class: i === DAYS - 1 ? "is-today" : "" }, s("title", {}, `${label(p)}: ${say(p.v)}`));
  });
  const most = points.reduce((a, b) => (b.v > a.v ? b : a));
  const text = metric === "bytes" ? `${say(points.at(-1).v)} today · ${say(monthToDate(series).bytes)} this month` : `${say(points.at(-1).v)} today · ${say(points.reduce((n, p) => n + p.v, 0))} in ${DAYS} days`;
  return [s("svg", { viewBox: "0 0 336 108", role: "img", "aria-label": `Per day, last ${DAYS} days. ${text}` }, ...bars), h("p", "a3-chart-days t-caption", h("span", "", label(points[0])), h("span", "", most.v ? `Most: ${say(most.v)} on ${label(most)}` : ""), h("span", "", "Today")), h("p", "a3-chart-note", text)];
}

function activityList({ overview }) {
  const names = new Map([...(overview.links || []).map((x) => [`drop:${x.slug}`, x.label]), ...(overview.shares || []).map((x) => [`share:${x.slug}`, x.label])]);
  return activity(overview.events || [], names).map((e) => {
    const text = h(e.path ? "a" : "span", "", e.times > 1 ? `${e.text} ×${e.times}` : e.text);
    if (e.path) text.href = `${e.path}?ui=3`;
    const row = h("li", e.icon === "alert" ? "is-warn" : "", i3(e.icon), text, h("time", "t-caption", ago(e.at)));
    row.lastChild.dateTime = new Date(e.at).toISOString();
    return row;
  });
}

const fill = (id, kids, empty) => $(id).replaceChildren(...(kids.length ? kids : [h("p", "a3-empty t-body-small", empty)]));

export function renderLive(state) {
  // Kept while nothing changed: the socket redraws every second, and a new link would lose the focus.
  draw($("home-pills"), [state.live.filter((x) => x.state === "uploading").length, state.failed?.length, state.driveDown, state.offline], () => pills(state));
  renderLiveNow(state);
}

export function renderHome(state) {
  const { overview, series } = state;
  const first = !overview.links?.length && !overview.shares?.length && !state.live.length;
  $("home-first").hidden = !first;
  $("home-body").hidden = first;
  $("home-date").hidden = first;
  if (first) return;
  $("home-date").textContent = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "short" }).replace(",", "");
  const list = storage(overview.quota, series && daily(series, "bytes", 1)[0].v).notices;
  draw($("home-notices"), list, () => notices(list));
  $("home-tiles").replaceChildren(...tiles(state));
  $("home-chart").replaceChildren(...chart(series, $("home-metric").value));
  fill("home-activity", activityList(state), "No activity yet.");
  const all = allTime(overview);
  draw($("home-total"), all, () => all.map(([icon, text]) => h("li", "", i3(icon), h("span", "", text))));
  renderLive(state);
}
