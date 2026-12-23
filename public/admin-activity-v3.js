import { choices, feed, NO_FILTER, pick, since, sorted, totals, visits } from "./admin-activity-data-v3.js";
import { ago, dayText } from "./admin-data-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { face } from "./admin-faces-v3.js";

// People > Activity: the filters above the list, the numbers of what they
// leave, and one card per person and day. The flat list is in admin-people-v3.js.
const DAYS = 3;
export const tools = { ...NO_FILTER, days: DAYS, sort: "newest", as: "visits" };
const open = new Set(); // cards the owner opened; a redraw keeps them open
const MOST = 100; // lines in one card
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

export const picked = (events, ctx, q) => pick(events, { ...tools, q }, ctx);
export const listed = (events, ctx) => sorted(feed(events, ctx), tools.sort);
export const filtering = () => tools.chip !== "all" || !!tools.person || !!tools.link;
// The oldest server day that the chosen range touches.
export const wants = () => (tools.days ? new Date(since(tools.days)).toISOString().slice(0, 10) : "");

// What happened with one drop or share, "drop:slug", from its menu.
export const onlyLink = (link) => Object.assign(tools, NO_FILTER, { link, days: 14 });

// ---- Filters ----

const option = (value, text) => Object.assign(h("option", "", text), { value });
function group(label, list) {
  const el = h("optgroup", "", ...list.map(([value, text]) => option(value, text)));
  el.label = label;
  return list.length ? [el] : [];
}

// Written only when the choices changed, so an open list does not close.
let had = "";
export function fillTools(events, ctx) {
  const all = choices(events, ctx);
  const now = JSON.stringify(all);
  const person = $("act-person");
  const link = $("act-link");
  if (now !== had) {
    had = now;
    person.replaceChildren(person.options[0], ...all.people.map(([value, text]) => option(value, text)));
    link.replaceChildren(link.options[0], ...group("Drops", all.drops), ...group("Shares", all.shares));
  }
  // A choice that these days no longer hold stays chosen, and finds nothing.
  for (const [el, value, kind] of [[person, tools.person, "person"], [link, tools.link, "link"]]) {
    if (value && ![...el.options].some((o) => o.value === value)) el.append(option(value, ctx.names?.get(value) || `This ${kind}`));
    el.value = value;
  }
}

function press(box, attr, value) {
  for (const b of box.querySelectorAll(`[data-${attr}]`)) b.setAttribute("aria-pressed", b.dataset[attr] === value);
}

export function showTools() {
  for (const key of ["person", "link", "days", "sort"]) $(`act-${key}`).value = String(tools[key]);
  $("act-clear").hidden = !filtering();
  // On a phone the lists are folded away: the button says how many are set.
  const set = [tools.person, tools.link, tools.days !== DAYS].filter(Boolean).length;
  $("act-more").lastChild.textContent = set ? `Filters · ${set}` : "Filters";
  press($("act-as"), "as", tools.as);
}

export function wireTools(changed, refresh) {
  for (const key of ["person", "link", "days", "sort"]) $(`act-${key}`).addEventListener("change", (event) => {
    tools[key] = key === "days" ? Number(event.target.value) : event.target.value;
    changed();
  });
  $("act-as").addEventListener("click", (event) => {
    const as = event.target.closest("[data-as]")?.dataset.as;
    if (!as) return;
    tools.as = as;
    changed();
  });
  $("act-clear").addEventListener("click", () => {
    Object.assign(tools, { chip: "all", person: "", link: "" });
    changed();
    $($("act-more").offsetParent ? "act-more" : "act-person").focus();
  });
  $("act-more").addEventListener("click", (event) => event.currentTarget.setAttribute("aria-expanded", String(event.currentTarget.ariaExpanded !== "true")));
  $("act-refresh").addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    await refresh();
    button.disabled = false;
    button.focus();
  });
}

// ---- Numbers ----

function strip(events) {
  const t = totals(events);
  const stat = (icon, value, text, cls = "") => h("li", cls, i3(icon), h("b", "", value.toLocaleString()), h("span", "", text));
  const many = (n, one, more = `${one}s`) => (n === 1 ? one : more);
  return h("ul", "p3-stats", stat("users", t.people, many(t.people, "person", "people")), stat("eye", t.opens, many(t.opens, "open")), stat("upload", t.files, `${many(t.files, "file")} sent${t.bytes ? `, ${fmtBytes(t.bytes)}` : ""}`), stat("images", t.views, many(t.views, "file viewed", "files viewed")), stat("download", t.downloads, many(t.downloads, "download")), stat("alert", t.problems, many(t.problems, "problem"), t.problems ? "is-warn" : ""));
}

// ---- Cards ----

const clock = (at) => new Date(at).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
function line(r) {
  const time = h("time", "t-caption", clock(r.at));
  time.dateTime = new Date(r.at).toISOString();
  const more = [r.where, r.on, r.note].filter(Boolean).join(" · ");
  return h("li", r.icon === "alert" ? "is-warn" : "", time, i3(r.icon), h("span", "", r.times > 1 ? `${r.what} ×${r.times}` : r.what, h("small", "", more)));
}

function card(v, pathOf) {
  const el = h("details", "p3-visit");
  el.open = open.has(v.id);
  el.addEventListener("toggle", () => (el.open ? open.add(v.id) : open.delete(v.id)));
  const range = clock(v.from) === clock(v.to) ? clock(v.to) : `${clock(v.from)} to ${clock(v.to)}`;
  const text = h("span", "p3-visit-text", h("b", "t-label", v.who), h("small", "", [v.did, v.places.slice(0, 2).join(", "), v.places.length > 2 && `${v.places.length - 2} more`].filter(Boolean).join(" · ")));
  const summary = h("summary", "", face(v.who.startsWith("Unknown") ? "" : v.who, v.key.startsWith("email:") ? v.key.slice(6) : "", "is-32"), text, ...(v.problems ? [h("span", "p3-visit-bad t-caption", i3("alert"), plural(v.problems, "problem"))] : []), h("time", "t-caption", range), i3("chevron-down", "p3-visit-turn"));
  summary.dataset.k = v.id;
  const rest = v.rows.length - MOST;
  const foot = [];
  if (rest > 0) foot.push(h("span", "", `${rest.toLocaleString()} more. The list shows all of them.`));
  if (v.page) foot.push(Object.assign(h("a", "", "Open profile"), { href: `${pathOf(v.key)}?ui=3` }));
  el.append(summary, h("ul", "p3-lines", ...v.rows.slice(0, MOST).map(line)), ...(foot.length ? [h("p", "p3-visit-foot t-caption", ...foot)] : []));
  return el;
}

const dayKey = (at) => new Date(at - new Date(at).getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
function cards(events, ctx, pathOf) {
  return visits(events, tools.sort, ctx).map((d) => {
    const guests = d.cards.filter((c) => c.who !== "You").length;
    const name = dayText(d.day, Date.parse(dayKey(Date.now())));
    return h("section", "p3-day", h("h2", "t-label", name, h("span", "t-caption", guests ? `${guests.toLocaleString()} ${guests === 1 ? "visitor" : "visitors"}` : "")), ...d.cards.map((v) => card(v, pathOf)));
  });
}

export function activityPanel(events, ctx, { table, none, pathOf }) {
  if (!events.length) return [none];
  return [strip(events), ...(tools.as === "list" ? [table()] : cards(events, ctx, pathOf))];
}

// ---- One person: devices, and the links they used ----

export function deviceItem(d) {
  const facts = d.facts.map(([icon, label, value]) => h("div", "", h("dt", "", i3(icon), label), h("dd", "", value)));
  const risks = d.risks.map((text) => h("span", "p3-risk t-caption", i3("alert"), text));
  return h("li", "", h("div", "p3-device-head", i3("smartphone"), h("div", "", h("b", "t-label", d.title), h("small", "", [d.browser, plural(d.visits, "visit"), d.last && `last ${ago(d.last)}`].filter(Boolean).join(" · "))), h("span", "p3-risks", ...risks)), ...(facts.length ? [h("dl", "", ...facts)] : []));
}

export function usedItem(x, of) {
  const name = Object.assign(h("a", "", x.label || x.slug), { href: `/admin/${of === "share" ? "shares" : "links"}/${encodeURIComponent(x.slug)}?ui=3` });
  const time = h("time", "t-caption", ago(x.last));
  time.dateTime = new Date(x.last).toISOString();
  return h("li", "", i3(of === "share" ? "share" : "inbox"), h("span", "", name, h("small", "", of === "share" ? "" : x.files ? `${plural(x.files, "file")} · ${fmtBytes(x.bytes || 0)}` : "Sent nothing")), time);
}
