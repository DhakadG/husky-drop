// What arrived since the guest's last visit: "New" on a tile, a line above the
// album that opens all of it, and a divider when the album is sorted by date added.
// The last visit is kept in this browser, in the server's time.
import { meta, pin, slug } from "./share-state.js";
import { h, reset as leaveSearch } from "./share-tools-v3.js";
import { nextVisit, pairLive } from "./share-viewer-parts-v3.js";

const $ = (id) => document.getElementById(id);
const KEY = `lhdb_visit:${slug}`;
const BATCH = 200; // what one answer of the server holds
const day = (at) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

let api = null;
let base = 0; // the visit before this one; 0 on the first
let began = false;
let found = null; // { files, total } of the whole album

function readVisit() {
  try {
    const was = JSON.parse(localStorage.getItem(KEY));
    return Number.isFinite(was?.seen + was?.at + was?.base) ? was : null;
  } catch {
    return null; // a full or closed storage: every visit is the first
  }
}
function keepVisit(visit) {
  try {
    localStorage.setItem(KEY, JSON.stringify(visit));
  } catch (error) {
    console.warn("This visit is not kept, so nothing will be marked as new.", error);
  }
}

export const isNew = (file) => base > 0 && file.added > base;
export const badge = () => {
  const dot = h("span", "g-new tile-mark is-new");
  dot.setAttribute("role", "img");
  dot.setAttribute("aria-label", "New since your last visit");
  return dot;
};

// How many files stand before the divider. 0: no divider, also when all of them are new.
export function cut(files, sort) {
  if (!base || sort !== "added") return 0;
  const n = files.findIndex((file) => !isNew(file));
  return Math.max(0, n);
}
export const divider = () => h("p", "g3-seen t-caption", `Seen on ${day(base)}`);

// Files added to the whole album after `since`, newest first. Null when the album is not read yet.
export async function addedSince(since, from = 0) {
  const r = await fetch("/api/share/search", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ slug, pin, since, from }),
  }).catch(() => null);
  const answer = r?.ok ? await r.json().catch(() => null) : null;
  return answer?.indexed ? answer : null;
}

// ---- The line above the album ----

const viewing = () => !!api.current()?.fresh;
const album = () => api.current()?.base || api.current();

async function showNew() {
  const from = album();
  const button = $("new-open");
  button.disabled = true;
  const files = await wholeList(found.files);
  button.disabled = false;
  if (album() !== from) return; // another folder opened meanwhile
  if (!files) return api.toast("Couldn’t open the new photos", "Check your connection and try again.", "err");
  leaveSearch();
  api.leaveAll();
  api.setCurrent({ base: from, fresh: true, folders: [{ index: 0, files, subfolders: [], nextPageToken: "" }] });
  api.render();
}

async function wholeList(files) {
  if (files.length >= found.total) return files;
  const page = await addedSince(base, files.length);
  return page?.files.length ? wholeList([...files, ...page.files]) : null;
}

function showAll() {
  api.setCurrent(album());
  api.render();
}

export function sync() {
  if (!api) return;
  const line = $("new-line");
  line.hidden = !found?.total || !!album()?.folders[0]?.fid; // the count is for the album, not for a folder in it
  if (line.hidden) return;
  // A Live Photo is two files and one tile.
  const n = found.total > found.files.length ? `${BATCH}+` : pairLive(found.files).length.toLocaleString("en-GB");
  $("new-text").textContent = `${n} new since your last visit on ${day(base)}.`;
  $("new-open").textContent = viewing() ? "Show all" : "Show new";
}

// A listing is on the page, so the gates are passed and this counts as a visit.
export async function arrived({ now }) {
  if (meta.newBadges === false) return;
  const visit = meta.offline || !now ? readVisit() : nextVisit(readVisit(), now);
  if (!visit) return;
  base = visit.base;
  if (meta.offline || !now) return;
  keepVisit(visit);
  if (began || !base) return;
  began = true;
  found = await addedSince(base);
  sync();
}

export function install(engine) {
  api = engine;
  $("new-open").addEventListener("click", () => (viewing() ? showAll() : void showNew()));
}
