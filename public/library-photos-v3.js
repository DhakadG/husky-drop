// "To Google Photos": what of a folder would go, in which albums, and what stays out.
// The owner looks through it, leaves things out and starts it.
import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { address, count } from "./library-data-v3.js";
import { picture } from "./library-dupe-parts-v3.js";
import { button, drawNotes, indexFailed } from "./library-found-v3.js";
import { totals } from "./library-hidden-data-v3.js";
import { index } from "./library-index-v3.js";
import { ALBUM_MAX, albums, bytes, dateless, maybes, sortOut } from "./library-photos-data-v3.js";
import { openRuns, runs, startButtons } from "./library-photos-run-v3.js";
import { bones } from "./library-view-v3.js";

const TILES_AT_ONCE = 60;
const BY = [["one", "images", "One album"], ["folder", "folder", "One for each subfolder"], ["camera", "camera", "One for each camera"]];
const OUT = {
  hidden: ["eye-off", "Kept out of the timeline"],
  raw: ["raw", "RAW files"],
  copies: ["copy", "Second copies of the same file"],
  kind: ["file", "Formats Google Photos does not take"],
  large: ["archive", "Larger than Google Photos takes"],
};
const KEY = "b3-photos-";
let room = null; // free bytes of the Google account, for Drive and Photos together

// ---- What the owner left out, kept on this device until it is sent ----

function choice(folder) {
  try {
    const { off = [], by = "" } = JSON.parse(localStorage.getItem(KEY + folder)) || {};
    return { off: new Set(off), by };
  } catch {
    return { off: new Set(), by: "" };
  }
}
function keep(folder, { off, by }) {
  try {
    localStorage.setItem(KEY + folder, JSON.stringify({ off: [...off], by }));
  } catch (error) {
    console.warn("The choice lasts until the page is closed.", error);
  }
}
function leave(view, files, yes) {
  for (const f of files) yes ? view.pick.off.add(f.id) : view.pick.off.delete(f.id);
  keep(view.group, view.pick);
  view.redraw();
}

async function readRoom(view) {
  if (readRoom.asked) return;
  readRoom.asked = true;
  const { quota } = await api("/api/library/home").catch(() => ({}));
  if (!quota?.limit) return;
  room = quota.limit - quota.usage;
  view.redraw();
}

// ---- Drawing ----

const row = (icon, title, text, ...acts) => h("li", "", h("div", "b3-tree-row", i3(icon), h("span", "b3-file-text", h("span", "t-label", title), h("span", "t-caption", text)), ...acts));
const section = (title, text, ...rows) => h("section", "b3-dupe b3-tree", h("div", "", h("h2", "t-label", title), h("p", "t-caption", text)), h("ul", "", ...rows));
const go = (href, cls, ...kids) => {
  const a = Object.assign(h("a", cls, ...kids), { href });
  a.dataset.go = "";
  return a;
};

function ways(view) {
  return h("div", "b3-acts", ...BY.map(([by, icon, text]) => {
    const on = view.pick.by === by;
    const b = button(`c-filter-chip${on ? " is-on" : ""}`, () => {
      view.pick.by = by;
      view.open.clear();
      leave(view, [], false);
    }, i3(on ? "check" : icon), text);
    b.setAttribute("aria-pressed", String(on));
    return b;
  }));
}

function tile(view, f) {
  const off = view.pick.off.has(f.id);
  const b = button(`b3-send${off ? " is-off" : ""}`, () => {
    leave(view, [f], !off);
  }, picture(f), h("span", "b3-send-mark", i3(off ? "close" : "check")));
  b.dataset.file = f.id;
  b.setAttribute("aria-pressed", String(!off));
  b.setAttribute("aria-label", f.name);
  b.title = f.name;
  return h("li", "", b);
}

const over = (view, a) => a.files.length > ALBUM_MAX && a.files.filter((f) => !view.pick.off.has(f.id)).length > ALBUM_MAX;

function album(view, a) {
  const goes = a.files.filter((f) => !view.pick.off.has(f.id));
  const open = view.open.get(a.key) || 0;
  const input = Object.assign(h("input", ""), { type: "checkbox", checked: goes.length > 0, indeterminate: goes.length > 0 && goes.length < a.files.length });
  input.setAttribute("aria-label", `Send ${a.name}`);
  input.addEventListener("change", () => leave(view, a.files, goes.length > 0));
  const look = button("c-button is-secondary is-s", () => {
    open ? view.open.delete(a.key) : view.open.set(a.key, TILES_AT_ONCE);
    view.redraw();
  }, i3(open ? "chevron-down" : "eye"), open ? "Close" : "Look through");
  look.setAttribute("aria-expanded", String(!!open));
  look.dataset.file = `album ${a.key}`;
  look.setAttribute("aria-label", `${open ? "Close" : "Look through"} ${a.name}`);
  const full = over(view, a) ? [h("p", "t-caption b3-send-warn", i3("alert"), `An album holds ${ALBUM_MAX.toLocaleString("en")} items. Split this one, or leave more out.`)] : [];
  const left = a.files.length - goes.length;
  const box = h("section", "b3-dupe", h("header", "", h("label", "b3-send-album", h("span", "c-checkbox", input), h("span", "b3-file-text", h("span", "t-label", a.name), h("span", "t-caption", `${count(goes.length, "item")} · ${fmtBytes(bytes(goes))}${left ? ` · ${left.toLocaleString("en")} left out` : ""}`))), look), ...full);
  if (open) box.append(h("ul", "b3-send-tiles", ...a.files.slice(0, open).map((f) => tile(view, f))));
  if (open && open < a.files.length) box.append(button("c-button is-ghost is-s", () => {
    view.open.set(a.key, open + TILES_AT_ONCE * 2);
    view.redraw();
  }, `Show more of ${a.files.length.toLocaleString("en")}`));
  return box;
}

function maybe(view, m) {
  const goes = m.files.filter((f) => !view.pick.off.has(f.id));
  const act = button(`c-button is-s ${goes.length ? "is-secondary" : "is-ghost"}`, () => leave(view, m.files, goes.length > 0), i3(goes.length ? "close" : "retry"), goes.length ? "Leave out" : "Put back");
  act.setAttribute("aria-label", `${goes.length ? "Leave out" : "Put back"}: ${m.name}`);
  return row(m.icon, m.name, `${count(m.files.length, "file")} · ${fmtBytes(bytes(m.files))}${goes.length ? "" : " · left out"}`, act);
}

function outLines({ out, alone }) {
  return Object.entries(OUT).filter(([why]) => out[why].length).map(([why, [icon, name]]) => {
    const note = why === "raw" && alone ? ` · ${alone.toLocaleString("en")} of them have no photo beside them` : "";
    return row(icon, name, `${count(out[why].length, "file")}${note}`);
  });
}

function warnings(goes) {
  const size = bytes(goes);
  const blank = dateless(goes).length;
  const notes = [];
  if (room !== null && size > room) notes.push(["alert", `This needs ${fmtBytes(size)} and your Google account has ${fmtBytes(room)} free. Drive and Photos share that space.`]);
  if (blank) notes.push(["calendar", `${count(blank, "photo")} ${blank === 1 ? "has" : "have"} no date inside. Google Photos would show ${blank === 1 ? "it" : "them"} on the day of the upload.`]);
  return notes.map(([icon, text]) => h("p", "c-notice is-neutral t-body-small", i3(icon, "c-notice__icon"), h("span", "c-notice__text", text)));
}

// The page is drawn again after each choice and while a job runs. The keyboard
// stays on the same control: by its file or album, else by its words.
function focused(box) {
  const at = box.contains(document.activeElement) && document.activeElement;
  if (!at) return () => {};
  const same = (el) => (at.dataset.file ? el.dataset.file === at.dataset.file : !el.dataset.file && el.ariaLabel === at.ariaLabel && el.textContent === at.textContent && el.value === at.value);
  return () => [...box.querySelectorAll(at.localName)].find(same)?.focus({ preventScroll: true });
}

// The way back to the folder, above the title. Written once: the page is drawn again during a job.
function up(id, name) {
  const nav = $("crumbs");
  nav.hidden = !id;
  if (!id || (nav.dataset.up === id && nav.textContent === name)) return;
  nav.dataset.up = id;
  nav.classList.add("is-mobile");
  nav.replaceChildren(h("ol", "", h("li", "", go(address(id), "", i3("arrow-left"), h("span", "", name)))));
}

function drawFolder(view) {
  const data = index.sure;
  if (view.of !== data) Object.assign(view, { of: data, sorted: sortOut(data, view.group) });
  const { files, out } = view.sorted;
  view.pick ||= choice(view.group);
  view.pick.by ||= files.some((f) => f.under) ? "folder" : "one";
  view.open ||= new Map();
  const goes = files.filter((f) => !view.pick.off.has(f.id));
  const list = albums(data, view.group, files, view.pick.by);
  const used = list.filter((a) => a.files.some((f) => !view.pick.off.has(f.id))).length;
  const name = data.byId.get(view.group)?.name || "This folder";
  $("sum").textContent = `${count(goes.length, "item")} · ${fmtBytes(bytes(goes))} at most · ${count(used, "album")}`;
  const parts = [];
  up(view.group, name);
  if (!files.length) parts.push(h("p", "t-body-small", "Nothing here can go to Google Photos."));
  else parts.push(h("div", "b3-send-top", ways(view), ...startButtons(view.group, name, list.map((a) => ({ ...a, files: a.files.filter((f) => !view.pick.off.has(f.id)) })).filter((a) => a.files.length), list.some((a) => over(view, a)))), ...warnings(goes), ...runs(3));
  const unsure = maybes(files);
  if (unsure.length) parts.push(section("Maybe not these", "They go too, unless you leave them out.", ...unsure.map((m) => maybe(view, m))));
  parts.push(h("h2", "t-label b3-send-goes", "What goes"), ...list.map((a) => album(view, a)));
  const lines = outLines({ out, alone: view.sorted.alone });
  if (lines.length) parts.push(section("Stays out", "These are never sent.", ...lines));
  const back = focused($("dupes"));
  $("dupes").replaceChildren(...parts);
  back();
  readRoom(view).catch(console.error);
}

function drawChoice() {
  up("");
  const sums = totals(index.sure); // with the subfolders: a trip often has its photos one level down
  const goes = (f) => (sums.get(f.id)?.n || 0) - (sums.get(f.id)?.out || 0);
  const top = index.sure.folders.filter((f) => f.names.length === 1 && goes(f)).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  $("sum").textContent = "Choose a folder. You see what would go, and leave out what you don’t want, before anything is sent.";
  $("dupes").replaceChildren(...runs(), section("Your folders", "Only folders with something in the timeline. For a subfolder, open it under Folders and press To Google Photos.", ...top.map((f) => row("folder", f.name, count(goes(f), "item"), go(`${address("photos")}?group=${f.id}`, "c-button is-secondary is-s", "Look")))));
}

export function drawPhotos(view, redraw) {
  view.redraw = redraw;
  $("title").textContent = "To Google Photos";
  $("bones").hidden = $("chips").hidden = true;
  $("dupes").hidden = false;
  $("stage").replaceChildren();
  drawNotes();
  openRuns(redraw);
  if (index.sure) return view.group ? drawFolder(view) : drawChoice();
  $("dupes").replaceChildren();
  if (index.error) return indexFailed();
  $("sum").textContent = "Reading the list of your files";
  bones(false);
  $("bones").hidden = false;
}
