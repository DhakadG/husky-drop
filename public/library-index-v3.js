// Loads the index of the whole Drive into the page, has it read again, and follows what changes in Drive.
import { api } from "./admin-api-v3.js";
import { changes, headline } from "./library-changes-data-v3.js";
import { newerCopies, savedCopies, withCopies } from "./library-copies-v3.js";
import { save, saved, savedPages } from "./library-saved-v3.js";
import { buildIndex, withPeople } from "./library-search-data-v3.js";

// state: "off" (not asked for yet), "loading", "reading" (Drive is being read) or "ready".
// `sure` is the data once the server has answered. Until then `data` can be what this browser
// kept from last time: fine to look at, not to say which copies can go.
let old = false;
export const index = { state: "off", status: { live: null, next: null }, data: null, get sure() { return old ? null : this.data; }, error: null, news: "", checked: { at: 0, error: null, news: "" } }; // `news`: what changed in Drive while the page was open
let run = "";
let pages = [];
let drawn = ""; // what `data` was made of
let people = null; // null until the tags were read
let dates; // of the videos
export const favs = new Set(); // file ids
const build = (skip) => (index.data = { ...withPeople(buildIndex(pages, skip, gone, index.status.hidden, dates), people || []), favs });
const SLOW_MS = 60_000;
// Files moved to the trash from this page or since the last read, and when we heard of it.
export const gone = new Map();
const back = new Map(); // put back from this page, and when
const remember = () => index.status.live && save("status", { ...index.status, gone: [...gone.keys()] });
export function hide(ids, yes) {
  for (const id of ids) {
    (yes ? gone : back).set(id, Date.now());
    (yes ? back : gone).delete(id);
  }
  remember();
  if (index.data) build(index.status.skip);
}
export function setPeople(list) {
  people = list;
  if (index.data) index.data = withPeople(index.data, people);
  changed();
}
// Videos, and photos whose date the owner filled in, move to their day when this comes. Search works without it.
export async function readDates() {
  try {
    const now = { local: {}, utc: {}, ...(await api("/api/library/dates")) };
    if (JSON.stringify(now) === JSON.stringify(dates)) return;
    dates = now;
    save("dates", now);
    if (index.data) build(index.status.skip);
    changed();
  } catch (error) {
    console.warn("The dates of videos did not load.", error.message);
  }
}
// What stays out of the timeline, as the server just saved it.
export function setRules(hidden) {
  index.status.hidden = hidden;
  remember();
  drawn = "";
  if (index.data) build(index.status.skip);
  changed();
}
export function setFavs(ids) {
  favs.known = true;
  favs.clear();
  for (const id of ids) favs.add(id);
  changed();
}
export const readFavs = () => api("/api/library/favourites").then((r) => favs.known || setFavs(r.files), (error) => console.warn("The favourites did not load.", error.message));
// Search works without the tags, so their trouble stays out of its way.
const readPeople = () => api("/api/library/people").then((r) => people || setPeople(r.people), (error) => console.warn("The people did not load.", error.message));
// The server moved tags and favourites to another file.
export async function readTagsAgain() {
  people = null;
  favs.known = false;
  await Promise.all([readPeople(), readFavs()]);
}
let changed = () => {};
export const whenIndexed = (fn) => (changed = fn);

function set(now) {
  Object.assign(index, now);
  changed();
}

const drawnOf = (read, hidden) => [read.run, read.pages, ...gone.keys(), JSON.stringify(hidden)].join();

async function loadPages({ live, next, skip, hidden, gone: lately = [] }, asked) {
  // The server knows what was in the trash when we asked. A file put back in Drive shows again.
  for (const [id, at] of gone) if (at < asked) gone.delete(id);
  for (const id of lately) if (!(back.get(id) >= asked)) gone.set(id, gone.get(id) || 0);
  const read = live || next;
  if (!read) return;
  const state = drawnOf(read, hidden);
  const more = pages.length && (await newerCopies(pages.flatMap((page) => page.files)));
  if (state === drawn && !more) return; // tens of thousands of rows: sorted only when something changed
  const kept = read.run === run ? pages : [];
  const missing = Array.from({ length: read.pages - kept.length }, (_, i) => api(`/api/library/index/${read.run}/${kept.length + i}`));
  const added = await Promise.all(missing);
  await withCopies(added.flatMap((page) => page.files));
  [run, pages, drawn] = [read.run, [...kept, ...added], state];
  build(skip);
}

// The library as this browser saw it last, while the server is still thinking.
async function openSaved() {
  const status = await saved("status");
  const all = status?.live && (await savedPages(status.live));
  if (!all) return;
  await savedCopies(all.flatMap((page) => page.files));
  for (const id of status.gone) gone.set(id, 0);
  index.status = status;
  dates ??= (await saved("dates")) || undefined;
  [run, pages, drawn, old] = [status.live.run, all, drawnOf(status.live, status.hidden), true];
  build(status.skip);
}

// The files as the read before this one found them, for the page of changes. What was followed after it is a change.
let before = {};
export async function readBefore() {
  const { old, skip } = index.status;
  if (!old || before.run === old.run) return before.data || null;
  const all = await Promise.all(Array.from({ length: old.base || old.pages }, (_, i) => api(`/api/library/index/${old.run}/${i}`)));
  before = { run: old.run, data: buildIndex(all, skip) };
  return before.data;
}

async function take(ask, asked = Date.now()) {
  const status = await ask;
  index.status = status;
  await loadPages(status, asked);
  old = false;
  remember();
  return status;
}

async function readOn() {
  await take(api("/api/library/index", "POST"));
  if (!index.status.next) return;
  changed();
  await readOn();
}

async function guard(state, work) {
  set({ state, error: null });
  try {
    await work();
    set({ state: "ready" });
  } catch (error) {
    console.warn("The search details did not load.", error.message);
    set({ state: "ready", error });
    // Drive asked for a pause: go on where the read stopped, unless the owner did so before.
    if (error.code === "slow") setTimeout(() => index.error === error && guard(state, work), SLOW_MS);
  }
}

export const readDrive = () => (index.state === "reading" ? null : guard("reading", readOn));

// The first visit to search or the timeline starts the first read.
let opening = null;
export function openIndex() {
  if (!people) readPeople().catch(console.error);
  if (index.state === "off") readDates();
  if (index.state === "off" || (index.error && !index.sure && index.state === "ready")) opening = openNow();
  return opening;
}
async function openNow() {
  index.state = "loading";
  const asked = Date.now(); // what goes to the trash from here on is news to that answer
  const answer = api("/api/library/index");
  answer.catch(() => {}); // told below
  if (!index.data) await openSaved().catch((error) => console.warn("The library's last state did not open.", error.message));
  await guard("loading", async () => {
    await take(answer, asked).catch((error) => {
      if (error.code !== "replaced") throw error;
      return take(api("/api/library/index")); // a newer read finished in between
    });
  });
  if (!index.error && !index.status.live) await readDrive();
  else follow();
}

// ---- Drive, followed while the page is open ----

const EVERY_MS = 60_000;
let asking = null;

// Says in words what changed. null: the server did not ask Drive this time.
async function askDrive(now, was = index.data) {
  const unsure = old;
  const status = await take(api(`/api/library/index/changes${now}`, "POST"));
  if (unsure) set({ error: null }); // the first answer had failed
  if (status.read) return void readDrive();
  if (status.more) return askDrive(now, was);
  if (status.lost) throw Object.assign(new Error("Drive forgot our place in its changes"), { code: "lost" });
  if (index.data === was) return status.waited ? null : "";
  const news = headline(changes(was, index.data));
  index.news = news || index.news;
  changed();
  return news;
}

// One at a time. `now` is the owner's own press, which the server lets through sooner.
export function checkDrive(now = "") {
  asking ??= askDrive(now).then(
    (news) => {
      if (news === null && index.checked.error) return; // still not answered
      index.checked = { at: Date.now(), error: null, news: news || "" };
    },
    (error) => {
      console.warn("Drive did not say what changed.", error.message);
      index.checked = { ...index.checked, error, news: "" };
    },
  ).finally(() => {
    asking = null;
    onChecked();
  });
  return asking;
}
let onChecked = () => {};
export const whenChecked = (fn) => (onChecked = fn);

export async function follow() {
  if (!asking && !document.hidden && index.state === "ready" && index.data) await checkDrive();
}
setInterval(follow, EVERY_MS);
document.addEventListener("visibilitychange", follow);
