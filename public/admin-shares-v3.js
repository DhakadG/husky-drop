import { SHARE, actions, linkItems, moreButton, noteLine } from "./admin-actions-v3.js";
import { api } from "./admin-api-v3.js";
import { linkStatus, noRows } from "./admin-data-v3.js";
import { $, draw, h, i3 } from "./admin-dom-v3.js";
import { shareNotes } from "./admin-lists-data-v3.js";

// The shares list (/admin/shares?ui=3).

let state = null;
let act = null;
let q = "";
let filter = "all";

// ---- Pictures ----

// Asked for once a row is on screen.
const covers = new Map();
const cover = (slug) => {
  if (!covers.has(slug)) covers.set(slug, api(`/api/admin/shares/${encodeURIComponent(slug)}/cover`).then((d) => d.cover, () => "").then((src) => {
    if (!src) covers.delete(slug); // there may be one after the next index run
    return src;
  }));
  return covers.get(slug);
};

// A picture, or the folder icon under it when there is none or it fails.
export const forgetCover = (slug) => covers.delete(slug);
export function picture(src) {
  const img = h("img");
  Object.assign(img, { alt: "", loading: "lazy", decoding: "async", src });
  img.addEventListener("error", () => img.remove());
  return img;
}
const seen = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) {
    if (!isIntersecting) continue;
    seen.unobserve(target);
    cover(target.dataset.slug).then((src) => src && target.append(picture(src))).catch(() => {});
  }
});
function tile(slug) {
  const el = h("span", "a3-tile", i3("folder"));
  el.dataset.slug = slug;
  seen.observe(el);
  return el;
}

// ---- Rows ----

export const inDrive = (x) => ({ ...x, folderId: x.folderIds[0] }); // for the shared menu

export function shareAccess(x) {
  if (x.mode === "redirect") return ["drive", "Drive link"];
  if (x.requireAuth) return ["user", x.hasPin ? "Google and password" : "Google"];
  return x.hasPin ? ["lock", "Password"] : ["link", "Link"];
}
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
export const fileCount = (x) => (x.index?.files == null ? "–" : x.index.files.toLocaleString());

function row(x) {
  const status = linkStatus(x);
  const [icon, access] = shareAccess(x);
  const name = h("a", "a3-name t-label", x.label);
  name.href = `/admin/shares/${encodeURIComponent(x.slug)}?ui=3`;
  name.dataset.k = `name-${x.slug}`;
  const more = moreButton(`Actions for ${x.label}`, () => linkItems(inDrive(state.overview.shares.find((s) => s.slug === x.slug) || x), act));
  more.dataset.k = `more-${x.slug}`;
  return h("tr", "",
    h("td", "a3-main-cell", h("span", "a3-with-tile", tile(x.slug), h("span", "a3-names", name, h("span", "a3-path t-caption", `/s/${x.slug}`), noteLine(shareNotes(x))))),
    h("td", "a3-state", h("span", `c-status is-${status.group} t-caption`, status.text)),
    h("td", x.index?.files == null ? "num is-none" : "num", fileCount(x), h("span", "a3-unit", x.index?.files === 1 ? " file" : " files")),
    h("td", "num", x.stats.opens.toLocaleString(), h("span", "a3-unit", x.stats.opens === 1 ? " open" : " opens")),
    h("td", "a3-access-cell", h("span", "a3-fact", i3(icon), h("span", "", access))),
    h("td", "a3-act", more));
}

function none() {
  if (!state.overview.shares.length) return [h("span", "a3-first-icon", i3("share")), h("h2", "t-heading", "Create your first share"), h("p", "t-body-small", "A share is a link guests use to see a Drive folder as a gallery."), Object.assign(h("a", "c-button is-primary", "New share"), { href: "/admin/create/share?ui=3" })];
  const { title, body } = noRows(filter, q, "share");
  const all = h("button", "c-button is-secondary", "Show all shares");
  all.type = "button";
  all.addEventListener("click", () => {
    q = $("shares-q").value = "";
    filter = "all";
    document.querySelector("#shares-filter [value=all]").checked = true;
    paint();
    $("shares-q").focus();
  });
  return [h("span", "a3-first-icon", i3("search")), h("h2", "t-heading", title), h("p", "t-body-small", body), all];
}

function paint() {
  const all = state.overview.shares;
  const find = q.trim().toLowerCase();
  const rows = all.filter((x) => (filter === "all" || linkStatus(x).group === filter) && `${x.label} ${x.slug} ${(x.folderNames || []).join(" ")}`.toLowerCase().includes(find));
  $("shares-loading").hidden = true;
  $("shares-table").hidden = !rows.length;
  $("shares-filter").hidden = !all.length;
  $("shares-none").hidden = rows.length > 0;
  $("shares-q").closest(".c-search-field").classList.toggle("is-few", all.length < 9 && !q);
  if (!rows.length) draw($("shares-none"), [q, filter, all.length], none);
  draw($("shares-rows"), rows.map((x) => [x.slug, x.label, x.state, x.index?.files, x.stats.opens, x.hasPin, x.requireAuth, x.mode, shareNotes(x)]), () => rows.map(row));
  $("shares-count").textContent = rows.length === all.length ? plural(all.length, "share") : `${rows.length} of ${plural(all.length, "share")}`;
}

export function renderShares(next, redraw) {
  state = next;
  act ??= actions(state, redraw, SHARE);
  paint();
}

$("shares-q").addEventListener("input", (event) => {
  q = event.target.value;
  if (state?.overview) paint();
});
$("shares-filter").addEventListener("change", (event) => {
  filter = event.target.value;
  if (state?.overview) paint();
});
