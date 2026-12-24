// Selecting photos in the library, and what can be done with them.
import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { MAX_DAYS } from "./admin-form-data-v3.js";
import { count, filesOf, idForTrash } from "./library-data-v3.js";
import { chooseMany } from "./choose-many-v3.js";
import { openAlbum, startAlbum } from "./library-album-v3.js";
import { coverItems } from "./library-arrange-v3.js";
import { areFavs, favourite } from "./library-favourites-v3.js";
import { areHidden, hidePhotos } from "./library-hidden-v3.js";
import { gone, hide } from "./library-index-v3.js";
import { openTags, startTags, untag } from "./library-people-v3.js";
import { whileChoosing } from "./library-player-v3.js";
import { fileOfTile } from "./library-view-v3.js";
import { confirmDialog, toast } from "./v3-feedback.js";

const TRASH_AT_ONCE = 20; // as in src/library-files.js
const ZIP_MAX = 1000;
const DAYS_OPEN = 14;
const picked = new Map(); // id -> file, as the tile shows it
let on = false;
let many = { forget() {} }; // Shift and dragging
let page = { redraw() {}, folder: () => null, name: () => "", person: () => null };

export const selecting = () => on;
whileChoosing(selecting);
const tiles = () => [...document.querySelectorAll("#grid:not([hidden]) .c-photo-tile, #months:not([hidden]) .c-photo-tile")];

// ---- Marking tiles ----

function mark(el) {
  const file = fileOfTile(el);
  const yes = on && picked.has(idForTrash(file));
  el.classList.toggle("b3-on", yes);
  if (on) {
    el.setAttribute("role", "checkbox");
    el.setAttribute("aria-checked", String(yes));
  } else {
    el.removeAttribute("role");
    el.removeAttribute("aria-checked");
  }
  const tick = el.querySelector(".b3-tick");
  if (yes && !tick) el.append(h("span", "b3-tick", i3("check")));
  if (!yes) tick?.remove();
}

// Called after each drawing too: new tiles join, and the line below the title changes.
export function paintSelection() {
  if (!on && $("pick-bar").hidden) return;
  for (const id of picked.keys()) if (gone.has(id)) picked.delete(id); // deleted in Drive meanwhile
  tiles().forEach(mark);
  const files = filesOf([...picked.values()]);
  $("pick-bar").hidden = !on;
  $("select").hidden = on;
  $("select-off").hidden = !on;
  $("pick-text").textContent = files.length ? `${count(picked.size, "selected", "selected")} · ${fmtBytes(files.reduce((n, f) => n + (f.size || 0), 0))}` : `Choose photos. ${matchMedia("(pointer: coarse)").matches ? "Hold one and drag for many" : "Shift or drag for many"}`;
  $("pick-get").disabled = !files.length;
  $("pick-trash").disabled = !files.length;
  $("pick-album").disabled = !files.length;
  $("pick-collect").hidden = !page.folder();
  $("pick-tag").disabled = $("pick-untag").disabled = $("pick-fav").disabled = $("pick-hide").disabled = !files.length;
  $("pick-hide-text").textContent = areHidden([...picked.values()]) ? "Show in timeline" : "Keep out of timeline";
  $("pick-fav-text").textContent = areFavs([...picked.values()]) ? "Remove from favourites" : "Add to favourites";
  coverItems(onlyPicked());
  $("pick-untag").hidden = !page.person();
  $("pick-untag-text").textContent = `Not ${page.person()?.name}`;
}

export const onlyPicked = () => (picked.size === 1 ? filesOf([...picked.values()])[0] : null);

export function select(yes) {
  if (on === yes) return;
  on = yes;
  if (!yes) many.forget(); // a finger that turns it on is still down
  picked.clear();
  tiles().forEach(mark);
  $("pick-bar").hidden = !yes;
  paintSelection();
  $("select").hidden = yes || !tiles().length;
  $("select-off").hidden = !yes;
}

function set(el, yes) {
  const file = fileOfTile(el);
  if (yes) picked.set(idForTrash(file), file);
  else picked.delete(idForTrash(file));
}

function click(event) {
  const el = on && event.target.closest(".c-photo-tile");
  if (!el || !fileOfTile(el)) return;
  event.preventDefault();
  set(el, !picked.has(idForTrash(fileOfTile(el))));
  paintSelection();
}

// ---- Download ----

export const follow = (href, name = "") => Object.assign(document.createElement("a"), { href, download: name }).click();

async function save(files) {
  if (files.length > ZIP_MAX) return toast(`One ZIP holds up to ${ZIP_MAX.toLocaleString("en")} files. Choose fewer.`, { kind: "error" });
  if (files.length === 1) return follow(`/api/library/file/${encodeURIComponent(files[0].id)}`, files[0].name);
  $("pick-get").disabled = true;
  try {
    const { url } = await api("/api/library/zip", "POST", { name: page.name(), files: files.map(({ id, name, size }) => ({ id, name, size })) });
    follow(url);
    toast(`Your ZIP with ${files.length} files is on its way.`);
  } catch (error) {
    toast(`The ZIP did not start: ${error.message}.`, { kind: "error" });
  }
  $("pick-get").disabled = !picked.size;
}

// ---- Trash ----

async function send(path, ids, done = [], failed = []) {
  if (!ids.length) return { done, failed };
  const now = ids.slice(0, TRASH_AT_ONCE);
  const r = await api(`/api/library/${path}`, "POST", { ids: now }).catch((error) => {
    console.warn("A group of files was not answered.", error.message);
    return { done: [], failed: now.map((id) => ({ id, why: "drive" })) };
  });
  return send(path, ids.slice(TRASH_AT_ONCE), [...done, ...r.done], [...failed, ...r.failed]);
}

export async function putBack(ids) {
  const { done, failed } = await send("restore", ids);
  hide(done, false);
  page.redraw();
  if (failed.length) toast(`${count(failed.length, "file")} could not be put back. Look in the Drive trash.`, { kind: "error", ms: 10_000 });
}

async function trash() {
  const files = filesOf([...picked.values()]);
  const mine = files.filter((f) => f.mine);
  const others = files.length - mine.length;
  const rest = others ? ` ${count(others, "file")} of other people ${others === 1 ? "stays" : "stay"} where ${others === 1 ? "it is" : "they are"}.` : "";
  if (!mine.length) return toast("These files belong to other people, so you can’t move them to the trash.", { kind: "error" });
  $("trash-title").textContent = `Move ${count(mine.length, "file")} to the Drive trash?`;
  $("trash-body").textContent = `${mine.length === 1 ? "It also disappears" : "They also disappear"} from your shares. Google Drive deletes trash for good after 30 days; until then you can restore it there.${rest}`;
  if (!(await confirmDialog($("trash-box")))) return;
  $("pick-trash").disabled = true;
  $("pick-text").textContent = `Moving ${count(mine.length, "file")}…`;
  const { done, failed } = await send("trash", mine.map(idForTrash));
  hide(done, true);
  select(false);
  page.redraw();
  if (failed.length) toast(`${count(failed.length, "file")} stayed: Google Drive did not move ${failed.length === 1 ? "it" : "them"}.`, { kind: "error", ms: 10_000 });
  if (done.length) toast(`${count(done.length, "file")} moved to Drive trash`, { kind: "undo", onAction: () => putBack(done), ms: 8000 });
}

// ---- A drop link into this folder ----

const dayText = (date) => new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);

let into = null; // the folder of the open Collect dialog, a new object each time
export function openCollect() {
  const folder = page.folder();
  if (!folder) return;
  into = { ...folder };
  $("collect-title").textContent = `Collect into ${folder.name}`;
  $("collect-name").value = folder.name.slice(0, 80);
  $("collect-day").min = dayText(new Date());
  $("collect-day").max = dayText(new Date(Date.now() + MAX_DAYS * 86400_000));
  $("collect-day").value = dayText(new Date(Date.now() + DAYS_OPEN * 86400_000));
  $("collect-err").textContent = "";
  $("collect-go").disabled = false;
  $("collect-form").hidden = false;
  $("collect-done").hidden = true;
  $("collect-box").showModal();
  $("collect-name").focus();
}

async function collect(event) {
  event.preventDefault();
  const folder = into;
  const day = $("collect-day").value;
  $("collect-go").disabled = true;
  $("collect-err").textContent = "";
  try {
    const made = await api("/api/admin/links", "POST", { label: $("collect-name").value.trim(), folderId: folder.id, folderName: folder.name, expiresAt: day ? new Date(`${day}T23:59:59`).getTime() : null, settings: { perUploaderFolders: true } });
    if (into !== folder) return;
    $("collect-link").value = new URL(made.url, location.origin).href;
    $("collect-form").hidden = true;
    $("collect-done").hidden = false;
    $("collect-copy").focus();
  } catch (error) {
    if (into === folder) $("collect-err").textContent = `The link was not made: ${error.message}.`;
  }
  if (into === folder) $("collect-go").disabled = false;
}

// The full form fills itself from the draft it keeps in this tab.
function moreOptions() {
  const folder = into;
  const values = { label: $("collect-name").value.trim(), folderId: folder.id, folderName: folder.name, closes: $("collect-day").value, perUploaderFolders: true };
  try {
    sessionStorage.setItem("a3-draft-drop", JSON.stringify({ slug: "", values }));
  } catch (error) {
    console.warn("The form starts empty.", error.message);
  }
}

async function copy() {
  try {
    await navigator.clipboard.writeText($("collect-link").value);
    toast("Link copied");
  } catch {
    $("collect-link").select(); // the browser refused: the owner can copy it by hand
  }
}

export function startSelection(options) {
  page = options;
  $("select").addEventListener("click", () => select(true));
  $("select-off").addEventListener("click", () => select(false));
  $("pick-off").addEventListener("click", () => select(false));
  many = chooseMany({
    area: $("grid").parentElement,
    tile: ".c-photo-tile",
    keyOf: (el) => fileOfTile(el) && idForTrash(fileOfTile(el)),
    has: (el) => picked.has(idForTrash(fileOfTile(el))),
    set(pairs) {
      for (const [el, yes] of pairs) set(el, yes);
      paintSelection();
    },
    ready: selecting,
    begin: () => (select(true), true),
    touch: true,
  });
  $("months").addEventListener("click", click);
  $("grid").addEventListener("click", click);
  // A checkbox answers to the space bar; a link does not.
  document.addEventListener("keydown", (event) => {
    if (!on || document.querySelector("dialog[open]")) return;
    if (event.key === "Escape") select(false);
    if (event.key !== " " || !event.target.classList?.contains("c-photo-tile")) return;
    event.preventDefault();
    event.target.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, shiftKey: event.shiftKey }));
  });
  $("pick-get").addEventListener("click", () => save(filesOf([...picked.values()])));
  $("pick-trash").addEventListener("click", () => {
    $("pick-menu").hidePopover();
    trash();
  });
  $("pick-album").addEventListener("click", () => {
    $("pick-menu").hidePopover();
    openAlbum([...picked.values()], () => select(false));
  });
  startAlbum();
  $("pick-tag").addEventListener("click", () => {
    $("pick-menu").hidePopover();
    openTags([...picked.values()], () => select(false));
  });
  $("pick-hide").addEventListener("click", () => {
    $("pick-menu").hidePopover();
    const files = [...picked.values()];
    hidePhotos(files, !areHidden(files), () => select(false));
  });
  $("pick-fav").addEventListener("click", () => {
    $("pick-menu").hidePopover();
    const files = [...picked.values()];
    favourite(files, !areFavs(files), () => select(false)).catch(console.error);
  });
  $("pick-untag").addEventListener("click", () => {
    $("pick-menu").hidePopover();
    untag([...picked.values()], page.person(), () => select(false)).catch(console.error);
  });
  startTags();
  $("pick-collect").addEventListener("click", () => {
    $("pick-menu").hidePopover();
    openCollect();
  });
  $("collect-form").addEventListener("submit", collect);
  $("collect-options").addEventListener("click", moreOptions);
  $("collect-copy").addEventListener("click", copy);
  for (const id of ["collect-close", "collect-end"]) $(id).addEventListener("click", () => $("collect-box").close());
}
