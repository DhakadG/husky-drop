// Favourites in the v3 gallery (share-v3.html): a heart on every photo, and the
// guest's picks shown over the album. The list lives on the server, so the
// owner sees it and it is there on the next visit.
// Nothing here touches the DOM at import: the viewer loads it as well.
import { h, i3, reset as leaveSearch } from "./share-tools-v3.js";

const $ = (id) => document.getElementById(id);
const PAUSE_MS = 1000; // a run of taps is one request, and R2 takes one write a second for a list
const BATCH = 200;

let api = null;
let on = false; // the share takes favourites and this browser can keep them
let asked = false;
let sending = false;
let timer = 0;
let order = ""; // the list order the album under the picks was loaded in
const mine = new Set(); // what the hearts show
let saved = new Set(); // what the server has
const queue = new Map(); // file id -> picked, not sent yet

export const enabled = () => on;
export const has = (id) => mine.has(id);
const guestName = () => {
  try {
    return localStorage.getItem("lhdb_name") || ""; // typed for a comment or a drop
  } catch {
    return "";
  }
};
const viewing = () => !!api.current()?.favs;

const post = (body) => fetch("/api/share/favs", {
  method: "POST",
  keepalive: true, // the last taps still arrive when the page closes
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ slug: api.slug, pin: api.pin(), ...body }),
}).then(async (r) => ({ ok: r.ok, ...(await r.json().catch(() => ({}))) }));

// ---- Hearts ----

function press(button, file) {
  const picked = mine.has(file.id);
  button.setAttribute("aria-pressed", String(picked));
  return button;
}

// A heart for one file: on its tile, and in the viewer's bar.
export function heart(cls, file) {
  const button = h("button", `g3-heart ${cls}`.trim(), i3("heart"));
  button.type = "button";
  button.setAttribute("aria-label", `Favourite ${file.name}`);
  button.addEventListener("click", (event) => {
    event.stopPropagation();
    flip(button._file);
  });
  return showHeart(button, file);
}

export function showHeart(button, file) {
  button._file = file;
  button.setAttribute("aria-label", `Favourite ${file.name}`);
  return press(button, file);
}

function mark(id, picked) {
  if (picked) mine.add(id);
  else mine.delete(id);
  for (const button of document.querySelectorAll(".g3-heart")) if (button._file.id === id) press(button, button._file);
  paint();
  dispatchEvent(new Event("g3-fav")); // the comments drawer counts it
}

export function flip(file) {
  const picked = !mine.has(file.id);
  queue.set(file.id, picked);
  mark(file.id, picked);
  schedule();
}

function schedule() {
  clearTimeout(timer);
  timer = setTimeout(flush, PAUSE_MS);
}

async function flush() {
  clearTimeout(timer);
  if (sending || !queue.size) return;
  sending = true;
  const batch = [...queue].slice(0, BATCH);
  for (const [id] of batch) queue.delete(id);
  const of = (picked) => batch.filter((entry) => entry[1] === picked).map(([id]) => id);
  const answer = await post({ on: of(true), off: of(false), name: guestName() }).catch(() => ({}));
  sending = false;
  settle(batch, answer);
  if (queue.size) schedule();
}

function settle(batch, answer) {
  if (answer.ok && answer.on) {
    for (const [id, picked] of batch) (picked ? saved.add(id) : saved.delete(id));
    return;
  }
  // Tapped again meanwhile: that tap is still to be sent, so it stays.
  for (const [id] of batch) if (!queue.has(id)) mark(id, saved.has(id));
  api.toast("Couldn’t save your favourites", answer.error && answer.error !== "slow down" ? answer.error : "Check your connection and tap the heart again.", "err");
}

// ---- The picks over the album ----

const base = () => api.current()?.base || api.current();

// Favourites from other folders and later pages are not on the page, so the server gives them.
async function allFiles(from = 0) {
  const page = await post({ from });
  if (!page.ok) throw new Error("the favourites did not load");
  if (!page.indexed) return [...new Map([...api.visible.values()].filter((f) => mine.has(f.id)).map((f) => [f.id, f])).values()];
  const files = page.files || [];
  return files.length < BATCH ? files : [...files, ...(await allFiles(from + BATCH))];
}

async function open() {
  const button = $("fav-toggle");
  button.disabled = true;
  const album = base();
  await flush();
  const files = await allFiles().catch(() => null);
  button.disabled = false;
  if (base() !== album) return; // another folder opened meanwhile
  if (!files) return api.toast("Couldn’t open your favourites", "Check your connection and try again.", "err");
  if (!files.length) return api.toast("Your favourites aren’t ready yet", "The album is still being read. Try again in a few minutes.");
  leaveSearch();
  api.leaveAll();
  order = api.listOrder();
  // Not queued ones: a heart tapped while this loaded counts.
  api.setCurrent({ base: album, favs: true, folders: [{ index: 0, files: files.filter((f) => mine.has(f.id)), subfolders: [], nextPageToken: "" }] });
  api.render();
  window.scrollTo({ top: 0 });
}

function close() {
  const focused = $("fav-chip").contains(document.activeElement);
  const album = base();
  api.setCurrent(album);
  api.render();
  // Sorted anew meanwhile: the loaded pages are in the old order.
  if (order !== api.listOrder() && album.folders.some((f) => f.nextPageToken)) api.reload();
  if (focused) $("fav-toggle").focus();
}

// The picks on the page, for "All". Null while the album is shown.
export const shown = () => (viewing() ? api.current().folders[0].files.filter((f) => mine.has(f.id)) : null);

// ---- Page ----

export function paint() {
  if (!api || !on) return;
  const n = mine.size;
  const open = viewing();
  const button = $("fav-toggle");
  button.hidden = !n && !open;
  button.classList.toggle("is-primary", open);
  button.setAttribute("aria-pressed", String(open));
  const count = n.toLocaleString("en-GB"); // a phone shows the heart and the number
  $("fav-text").replaceChildren(...(open ? ["Favourites"] : [count, h("span", "g3-favword", ` favourite${n === 1 ? "" : "s"}`)]));
  $("fav-chip").hidden = !open;
  $("fav-chip-text").textContent = `Favourites · ${n.toLocaleString("en-GB")}`;
}

// The album is on the page, so the gate is passed. Asked once: the list is the same in every folder.
export async function arrived() {
  if (asked) return;
  asked = true;
  const answer = await post({}).catch(() => ({}));
  if (!answer.ok) asked = false; // the next folder asks again
  if (!answer.on) return;
  on = true;
  saved = new Set(answer.ids);
  for (const id of answer.ids) if (!queue.has(id)) mine.add(id);
  document.body.classList.add("has-favs");
  const owner = api.owner();
  $("fav-hint").replaceChildren(i3("heart"), `Tap the heart on any photo. ${owner || "The owner"} sees which ones you picked.`);
  $("fav-hint").hidden = false;
  for (const heartButton of document.querySelectorAll(".g3-heart")) press(heartButton, heartButton._file);
  paint();
}

export function install(engine) {
  api = engine;
  $("fav-toggle").addEventListener("click", () => (viewing() ? close() : open().catch(console.error)));
  $("fav-chip").addEventListener("click", close);
  addEventListener("pagehide", () => void flush());
}
