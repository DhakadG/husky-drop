import { SHARE, actions, copyBox, linkItems, linkUrl, merge, moreButton } from "./admin-actions-v3.js";
import { api } from "./admin-api-v3.js";
import { loadComments, renderComments } from "./admin-comments-v3.js";
import { ago, linkStatus } from "./admin-data-v3.js";
import { $, draw, h, i3, tabs } from "./admin-dom-v3.js";
import { face } from "./admin-faces-v3.js";
import { shareNotes } from "./admin-lists-data-v3.js";
import { loadPicks, renderPicks } from "./admin-picks-v3.js";
import { shareForm } from "./admin-share-form-v3.js";
import { fileCount, forgetCover, inDrive, picture, shareAccess } from "./admin-shares-v3.js";
import { toast } from "./v3-feedback.js";

// One share (/admin/shares/<slug>?ui=3): what is in it and who looked.

let state = null;
let act = null;
let go = null;
let redraw = null;
let slug = "";
let data = null; // { share, folders, viewers }
let trouble = ""; // "missing" or "failed"

// A share made a moment ago may not be in the overview yet, so its own record stands in.
const share = () => state.overview?.shares.find((x) => x.slug === slug) || data?.share;
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
const drive = (id) => `https://drive.google.com/drive/folders/${encodeURIComponent(id)}`;
const tab = tabs($("share-tabs"), (name) => name === "options" && options());

function options() {
  const of = slug;
  shareForm.mount($("panel-options"), { link: share(), owner: () => state.overview?.ownerName || "", saved: (answer, v, body) => {
    const here = of === slug; // the owner may have opened another page meanwhile
    const row = state.overview?.shares.find((x) => x.slug === of) || (here && share());
    if (row) Object.assign(row, merge(row, answer));
    if (body.folders) forgetCover(of);
    if (here) options();
    changed();
    if (here && (body.folders || body.mode)) loadShare().catch(() => {});
    toast("Saved");
  } });
}

export async function loadShare() {
  const mine = slug;
  const [found] = await Promise.allSettled([api(`/api/admin/shares/${encodeURIComponent(mine)}`), loadPicks(mine), loadComments(mine, () => redraw())]);
  if (mine !== slug) return; // moved on to another share meanwhile
  trouble = found.status === "fulfilled" ? "" : found.reason?.status === 404 ? "missing" : "failed";
  if (found.value) data = found.value;
  redraw();
}

// A share that is not in the overview yet is shown from its own record, so read that again.
function changed() {
  if (slug && !state.overview?.shares.some((x) => x.slug === slug)) loadShare().catch(() => {});
  redraw();
}

export function openShare(nextState, nextSlug, nextRedraw, nextGo) {
  state = nextState;
  redraw = nextRedraw;
  go = nextGo;
  act ??= actions(state, changed, SHARE);
  if (nextSlug === slug) return;
  slug = nextSlug;
  loadShare().catch(() => {});
}

export function leaveShare() {
  slug = trouble = "";
  data = null;
  tab("contents");
}

// ---- Top of the page ----

async function readAgain() {
  try {
    const { started } = await api("/api/admin/share-index/run", "POST", { slug });
    toast(started ? "Reading the Drive folder. New files show up here when it is done." : "The folder is already being read.", { kind: "info" });
  } catch {
    toast("Couldn’t start reading the folder. Try again.", { kind: "error" });
  }
}

function topButtons(x) {
  const preview = h("a", "c-button is-secondary is-s a3-wide", i3("external"), "Preview");
  Object.assign(preview, { href: `/s/${encodeURIComponent(slug)}?ui=3`, target: "_blank", rel: "noopener" });
  const more = moreButton("More actions", () => linkItems(inDrive(share()), act, {
    first: [["external", "Preview", `${linkUrl(slug, SHARE)}?ui=3`]],
    middle: [x.mode === "gallery" && ["refresh", "Sync from Drive", () => readAgain().catch(() => {})], ["settings", "Settings", () => tab("options", true)]].filter(Boolean),
    remove: () => act.remove([share()]).then((gone) => gone && go("/admin/shares")).catch(() => {}),
  }));
  more.dataset.k = "more";
  return [preview, more];
}

function facts(x) {
  const status = linkStatus(x);
  const [icon, access] = shareAccess(x);
  const fact = (name, text) => h("span", "a3-fact t-caption", i3(name), h("span", "", text));
  const closes = x.expiresAt ? `${x.expiresAt < Date.now() ? "Closed" : "Closes"} ${new Date(x.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : "No closing date";
  return [h("span", `c-status is-${status.group} t-caption`, status.text), copyBox(linkUrl(slug, SHARE)), h("div", "a3-fact-list", fact("clock", closes), fact(icon, access), fact("eye", plural(x.stats.opens, "open")), ...shareNotes({ ...x, expiresAt: 0 }).map(([i, text]) => fact(i, text)))];
}

// ---- Files ----

const what = (f) => (f.videos === f.files ? plural(f.files, "video") : plural(f.files, "item"));

function previews(f) {
  const n = (count, word) => (count ? [`${count.toLocaleString()} ${word}`] : []);
  return [...n(f.pending, "preparing"), ...n(f.failed, "without a preview")].map((text) => ` · ${text}`).join("");
}

function card(f) {
  const rest = previews(f);
  const icon = f.pending ? "hourglass" : f.failed ? "alert" : "check-circle";
  const el = h("a", "a3-folder-card",
    h("span", "a3-covers", ...f.covers.map(picture), ...(f.covers.length ? [] : [i3("folder")])),
    h("b", "t-label", f.name),
    h("span", `a3-ready t-caption${rest ? " is-waiting" : ""}`, i3(icon), h("span", "", what(f), h("span", "a3-wide-only", rest ? "" : " · Previews ready"), rest)),
    i3("chevron-right", "a3-go"));
  return Object.assign(el, { href: drive(f.id), target: "_blank", rel: "noopener" });
}

function empty(x) {
  const say = (icon, title, body) => [h("div", "a3-first", h("span", "a3-first-icon", i3(icon)), h("h2", "t-heading", title), h("p", "t-body-small", body))];
  if (x.mode === "redirect") return say("drive", "This share opens Google Drive", "Guests go straight to the folder, so there is no gallery to show here.");
  if (x.index?.last?.status === "failed") return say("alert", "The folder couldn’t be read", "Open the menu and choose Sync from Drive to try again.");
  if (data.folders) return say("folder", "No files yet", "Files show up here after the folder is read again.");
  if (x.index?.active) return say("hourglass", "Reading the folder", "The files show up here when it is done.");
  return say("folder", "The folder hasn’t been read yet", "Open the menu and choose Sync from Drive to read it now.");
}

// ---- Viewers ----

function viewer(v) {
  const name = v.name || v.email;
  return h("li", "a3-viewer", face(name, v.email), h("span", "a3-who", h("b", "t-label", name), h("span", "t-body-small", v.name ? v.email : "")), h("time", "t-caption", v.at ? ago(v.at) : ""));
}

function viewers(x) {
  const list = data.viewers;
  const note = x.requireAuth ? "" : "Guests who don’t sign in with Google are counted in the opens, but not listed.";
  if (list.length) return [h("ul", "a3-people a3-viewers", ...list.map(viewer)), ...(note ? [h("p", "a3-empty t-caption", note)] : [])];
  return [h("div", "a3-first", h("span", "a3-first-icon", i3("users")), h("h2", "t-heading", "No one to list yet"), h("p", "t-body-small", note || "Guests show up here after they open the gallery."))];
}

// ---- Page ----

function lost() {
  const gone = trouble === "missing";
  const button = h(gone ? "a" : "button", "c-button is-secondary", gone ? "All shares" : "Try again");
  if (gone) button.href = "/admin/shares?ui=3";
  else {
    button.type = "button";
    button.addEventListener("click", () => loadShare().catch(() => {}));
  }
  return [h("span", "a3-first-icon", i3(gone ? "search" : "alert")), h("h2", "t-heading", gone ? "This share doesn’t exist" : "Couldn’t load this share"), h("p", "t-body-small", gone ? "It may have been deleted, or the address has a typo." : "Check your connection and try again."), button];
}

export function renderShare() {
  const x = share();
  const bad = trouble === "missing" || (trouble && !data);
  const ready = !bad && x && data;
  $("share-loading").hidden = bad || !!ready;
  $("share-none").hidden = !bad;
  $("share-body").hidden = $("share-acts").hidden = !ready;
  $("share-title").textContent = (!bad && x?.label) || "Share";
  if (bad) return draw($("share-none"), [slug, trouble], lost);
  if (!ready) return;
  document.title = `${x.label} · Arukura`;
  draw($("share-acts"), [slug, x.mode], () => topButtons(x));
  draw($("share-facts"), [slug, x.state, x.expiresAt, x.hasPin, x.requireAuth, x.mode, x.stats.opens, shareNotes(x)], () => facts(x));
  $("share-files").textContent = fileCount(x);
  $("share-files").hidden = x.index?.files == null;
  const { folders } = data;
  draw($("panel-contents"), [slug, folders, x.mode, x.index?.last?.status, x.index?.active?.id], () => (x.mode === "gallery" && folders?.length ? [h("div", "a3-folder-cards", ...folders.map(card))] : empty(x)));
  renderPicks(x);
  renderComments(x);
  draw($("panel-viewers"), [slug, data.viewers.map((v) => [v.email, v.name, v.at && ago(v.at)]), x.requireAuth], () => viewers(x));
}
