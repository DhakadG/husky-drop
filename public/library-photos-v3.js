// "To Google Photos": what of a folder would go, in which albums, and what stays out.
// The owner looks through it, leaves things out and starts it.
import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { address, count } from "./library-data-v3.js";
import { button, drawNotes, indexFailed } from "./library-found-v3.js";
import { totals } from "./library-hidden-data-v3.js";
import { index } from "./library-index-v3.js";
import { ALBUM_MAX, albums, bytes, dateless, sortOut } from "./library-photos-data-v3.js";
import { alsoElsewhere, notGoing, unsure } from "./library-photos-out-v3.js";
import { choice, go, going, leave, look, lookButton, opened, row, save, section, tile } from "./library-photos-parts-v3.js";
import { albumNames, openRuns, runs, startButtons } from "./library-photos-run-v3.js";
import { bones } from "./library-view-v3.js";

const BY = [["one", "images", "One album"], ["folder", "folder", "One for each subfolder"], ["camera", "camera", "One for each camera"]];
let room = null; // free bytes of the Google account, for Drive and Photos together

async function readRoom(view) {
  if (readRoom.asked) return;
  readRoom.asked = true;
  const { quota } = await api("/api/library/home").catch(() => ({}));
  if (!quota?.limit) return;
  room = quota.limit - quota.usage;
  view.redraw();
}

// ---- Drawing ----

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

const over = (view, a) => a.files.length > ALBUM_MAX && going(view, a.files).length > ALBUM_MAX;

// The album of a group: the owner may type a name, or pick an album that this app made before.
const nameKey = (view, a) => `${view.pick.by} ${a.key}`;
const named = (view, list) => list.map((a) => {
  const own = (view.pick.names[nameKey(view, a)] || "").trim();
  const there = albumNames().find((name) => name.toLowerCase() === own.toLowerCase());
  return { ...a, was: a.name, name: there || own || a.name, own: !!own && own !== a.name, there: !!there };
});

function nameField(view, a) {
  const key = nameKey(view, a);
  const input = Object.assign(h("input", ""), { type: "text", maxLength: 200, autocomplete: "off", value: view.pick.names[key] ?? a.was, placeholder: a.was });
  input.setAttribute("list", "their-albums");
  input.dataset.file = `name ${key}`;
  input.addEventListener("input", () => { // kept at once: the page is drawn again while a job runs
    if (input.value.trim()) view.pick.names[key] = input.value;
    else delete view.pick.names[key];
    save(view);
  });
  input.addEventListener("change", view.redraw);
  return h("div", "b3-send-into", h("label", "d3-field", h("span", "t-label", "Album in Google Photos"), h("span", "d3-input", input)), h("p", "t-caption", i3(a.there ? "check-circle" : "info"), a.there ? "This album is there already. The photos are added to it." : "A name that is not there yet makes a new album. Only albums that Arukura made can be added to."));
}
const theirAlbums = () => Object.assign(h("datalist", "", ...albumNames().map((value) => Object.assign(h("option"), { value }))), { id: "their-albums" });

function album(view, a) {
  const goes = going(view, a.files);
  const input = Object.assign(h("input", ""), { type: "checkbox", checked: goes.length > 0, indeterminate: goes.length > 0 && goes.length < a.files.length });
  input.setAttribute("aria-label", `Send ${a.name}`);
  input.addEventListener("change", () => leave(view, a.files, goes.length > 0));
  const full = over(view, a) ? [h("p", "t-caption b3-send-warn", i3("alert"), `An album holds ${ALBUM_MAX.toLocaleString("en")} items. Split this one, or leave more out.`)] : [];
  const left = a.files.length - goes.length;
  const text = `${count(goes.length, "item")} · ${fmtBytes(bytes(goes))}${left ? ` · ${left.toLocaleString("en")} left out` : ""}`;
  const key = `album ${a.key}`;
  const into = `into ${a.key}`;
  const change = button("c-button is-ghost is-s", () => {
    view.open.has(into) ? view.open.delete(into) : view.open.set(into, 1);
    view.redraw();
  }, i3("edit"), "Album");
  change.setAttribute("aria-expanded", String(view.open.has(into)));
  change.setAttribute("aria-label", `Choose the album for ${a.was}`);
  return h("section", "b3-dupe", h("header", "", h("label", "b3-send-album", h("span", "c-checkbox", input), h("span", "b3-file-text", h("span", "t-label", a.name), h("span", "t-caption", a.own ? `From ${a.was} · ${text}` : text))), change, lookButton(view, key, a.name)), ...full, ...(view.open.has(into) ? [nameField(view, a)] : []), ...opened(view, key, a.files, (f) => tile(view, f)));
}

const notice = (icon, text, ...act) => h("p", "c-notice is-neutral t-body-small", i3(icon, "c-notice__icon"), h("span", "c-notice__text", text), ...act);
// Opens the group of files without a date and goes there.
const seeDates = (view) => button("c-button is-secondary is-s", () => {
  look(view, "maybe nodate");
  view.redraw();
  $("dupes").querySelector("[data-file='look maybe nodate']")?.closest("li").scrollIntoView({ block: "start" });
}, i3("eye"), "See which");

function warnings(view, goes) {
  const size = bytes(goes);
  const blank = dateless(goes).length;
  const notes = [];
  if (room !== null && size > room) notes.push(notice("alert", `This needs ${fmtBytes(size)} and your Google account has ${fmtBytes(room)} free. Drive and Photos share that space.`));
  if (blank) notes.push(notice("calendar", `${count(blank, "photo")} ${blank === 1 ? "has" : "have"} no date inside. Google Photos would show ${blank === 1 ? "it" : "them"} on the day of the upload.`, seeDates(view)));
  return notes;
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
  view.pick ||= choice(view.group);
  if (view.of !== data) Object.assign(view, { of: data, places: new Map(data.folders.map((f) => [f.id, f.names.join(" / ")])), sorted: sortOut(data, view.group, view.pick.first) });
  const { files } = view.sorted;
  view.pick.by ||= files.some((f) => f.under) ? "folder" : "one";
  view.open ||= new Map();
  const goes = going(view, files);
  const list = named(view, albums(data, view.group, files, view.pick.by));
  const used = list.filter((a) => going(view, a.files).length).length;
  const name = data.byId.get(view.group)?.name || "This folder";
  $("sum").textContent = `${count(goes.length, "item")} · ${fmtBytes(bytes(goes))} at most · ${count(used, "album")}`;
  const parts = [];
  up(view.group, name);
  if (!files.length) parts.push(h("p", "t-body-small", "Nothing here can go to Google Photos."));
  else parts.push(h("div", "b3-send-top", ways(view), ...startButtons(view.group, name, list.map((a) => ({ ...a, files: going(view, a.files) })).filter((a) => a.files.length), list.some((a) => over(view, a)))), ...warnings(view, goes), ...runs(3));
  parts.push(...unsure(view, files), h("h2", "t-label b3-send-goes", "What goes"), ...list.map((a) => album(view, a)), theirAlbums(), ...notGoing(view, view.sorted), ...alsoElsewhere(view, view.sorted));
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
