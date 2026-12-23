import { actions, linkItems, moreButton, noteLine } from "./admin-actions-v3.js";
import { dropRows, noRows } from "./admin-data-v3.js";
import { $, draw, h, i3 } from "./admin-dom-v3.js";

// The drops list (/admin/links?ui=3): filter, search, sort, bulk actions.

const view = { filter: "all", q: "", sort: "last", asc: false };
const picked = new Set();
let picking = false;
let state = null;
let act = null;

const COLUMNS = [["name", "Name"], ["", "Status"], ["files", "Files", "num"], ["size", "Size", "num"], ["last", "Last activity"]];

function check(label, on, change, key) {
  const input = h("input");
  Object.assign(input, { type: "checkbox", checked: on });
  input.dataset.k = key;
  input.setAttribute("aria-label", label);
  input.addEventListener("change", () => change(input.checked));
  return h("label", "c-checkbox a3-check", input);
}

function pick(slug, on) {
  if (on) picked.add(slug);
  else picked.delete(slug);
  paint();
}

function stopPicking() {
  picking = false;
  picked.clear();
}

function head(rows) {
  const cells = COLUMNS.map(([key, text, cls = ""]) => {
    const th = h("th", cls);
    th.scope = "col";
    if (!key) return th.append(text), th;
    const on = view.sort === key;
    const button = h("button", "a3-sort", text, ...(on ? [i3("chevron-down", view.asc ? "is-up" : "")] : []));
    button.type = "button";
    button.dataset.k = `sort-${key}`;
    button.addEventListener("click", () => {
      Object.assign(view, { sort: key, asc: on ? !view.asc : key === "name" });
      paint();
    });
    if (on) th.setAttribute("aria-sort", view.asc ? "ascending" : "descending");
    th.append(button);
    return th;
  });
  const all = rows.length > 0 && rows.every((r) => picked.has(r.slug));
  const first = picking ? [h("th", "a3-pick", check("Select all", all, (on) => {
    for (const r of rows) on ? picked.add(r.slug) : picked.delete(r.slug);
    paint();
  }, "all"))] : [];
  return [...first, ...cells, h("th", "a3-act", h("span", "a3-sr", "Actions"))];
}

function row(r) {
  const link = () => state.overview.links.find((l) => l.slug === r.slug) || r;
  const name = h("a", "a3-name t-label", r.label);
  name.href = `/admin/links/${encodeURIComponent(r.slug)}?ui=3`;
  name.dataset.k = `name-${r.slug}`;
  const more = moreButton(`Actions for ${r.label}`, () => linkItems(link(), act, { first: [["check", "Select", () => {
    picking = true;
    pick(r.slug, true);
  }]] }));
  more.dataset.k = `more-${r.slug}`;
  const tr = h("tr", picked.has(r.slug) ? "is-picked" : "",
    ...(picking ? [h("td", "a3-pick", check(`Select ${r.label}`, picked.has(r.slug), (on) => pick(r.slug, on), `pick-${r.slug}`))] : []),
    h("td", "a3-main-cell", name, ...(r.sending ? [h("span", "c-status is-live t-caption", `${r.sending} live`)] : []), h("span", "a3-path t-caption", `/d/${r.slug}`), noteLine(r.notes)),
    h("td", "a3-state", h("span", `c-status is-${r.status.group} t-caption`, r.status.text)),
    h("td", "num", r.files.toLocaleString(), h("span", "a3-unit", r.files === 1 ? " file" : " files")),
    h("td", "num", fmtBytes(r.bytes)),
    h("td", "a3-last", r.last.text),
    h("td", "a3-act", more));
  return tr;
}

function none() {
  const first = !state.overview.links.length;
  const { title, body } = first ? { title: "Create your first drop", body: "A drop is a link guests use to send you files." } : noRows(view.filter, view.q);
  const button = h(first ? "a" : "button", `c-button ${first ? "is-primary" : "is-secondary"}`, first ? "New drop" : "Show all drops");
  if (first) button.href = "/admin/create?ui=3";
  else {
    button.type = "button";
    button.addEventListener("click", () => {
      Object.assign(view, { filter: "all", q: "" });
      $("drops-q").value = "";
      document.querySelector("#drops-filter [value=all]").checked = true;
      paint();
      $("drops-q").focus();
    });
  }
  return [h("span", "a3-first-icon", i3(first ? "folder-plus" : "search")), h("h2", "t-heading", title), h("p", "t-body-small", body), button];
}

function paint() {
  const all = state.overview.links.length;
  const rows = dropRows(state, view);
  for (const slug of picked) if (!rows.some((r) => r.slug === slug)) picked.delete(slug); // never act on a row that is out of sight
  $("drops-loading").hidden = true;
  $("drops-table").hidden = !rows.length;
  $("drops-none").hidden = rows.length > 0;
  $("drops-filter").hidden = !all;
  $("drops-q").closest(".c-search-field").classList.toggle("is-few", all < 9 && !view.q);
  if (!rows.length) draw($("drops-none"), [view, all], none);
  const marks = [picking, [...picked]];
  draw($("drops-head"), [view, marks, rows.map((r) => r.slug)], () => head(rows));
  draw($("drops-rows"), [rows, marks], () => rows.map(row));
  $("drops-count").textContent = `${rows.length === all ? "" : `${rows.length} of `}${all} ${all === 1 ? "drop" : "drops"}`;
  $("drops-bulk").hidden = !picking;
  $("bulk-count").textContent = `${picked.size} selected`;
  for (const b of document.querySelectorAll("[data-bulk]")) b.disabled = !picked.size;
}

export function renderDrops(next, redraw) {
  state = next;
  act ??= actions(state, redraw);
  paint();
}

export function resetDrops() {
  stopPicking();
}

$("drops-filter").addEventListener("change", (event) => {
  view.filter = event.target.value;
  if (state) paint();
});
$("drops-q").addEventListener("input", (event) => {
  view.q = event.target.value;
  if (state) paint();
});
$("drops-bulk").addEventListener("click", async (event) => {
  const button = event.target.closest("button");
  if (!button) return;
  if (button.id !== "bulk-stop") {
    const links = state.overview.links.filter((l) => picked.has(l.slug));
    if ((await act[button.dataset.bulk](links)) === false) return; // the delete was cancelled
  }
  stopPicking();
  paint();
});
