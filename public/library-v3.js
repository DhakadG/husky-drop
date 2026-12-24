// The owner's library (/library): addresses, loading and paging.
import { api, whenSignedOut } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { address, idForTrash, pairUp, route, summary } from "./library-data-v3.js";
import { withCopies } from "./library-copies-v3.js";
import { drawChanges } from "./library-changes-v3.js";
import { copiesHere, countDuplicates, drawDuplicates } from "./library-duplicates-v3.js";
import { drawFound, PHOTOS_AT_ONCE } from "./library-found-v3.js";
import { drawHidden, folderButton } from "./library-hidden-v3.js";
import { drawPhotos } from "./library-photos-v3.js";
import { hider } from "./library-hidden-data-v3.js";
import { gone, index, openIndex, readFavs, whenChecked, whenIndexed } from "./library-index-v3.js";
import { onlyPicked, paintSelection, select, startSelection } from "./library-select-v3.js";
import { coverLine, drawOrder, guestSort, orderFor, ordering, placed, sortButton, startArrange } from "./library-arrange-v3.js";
import { cantOpen, empty, noFolder, oldNote } from "./library-empty-v3.js";
import { folderFromIndex, recentFromIndex } from "./library-folder-data-v3.js";
import { faces } from "./library-people-v3.js";
import { startViewer, viewerPage, viewerStep, viewing } from "./library-viewer-v3.js";
import { readAsk, writeAsk } from "./library-search-data-v3.js";
import { indexChanged, remember, showAsk, startSearch } from "./library-search-v3.js";
import { SIZES, startBar, startSizes } from "./library-bar-v3.js";
import { paintRefresh, startRefresh } from "./library-refresh-v3.js";
import { startUpload, uploadButton } from "./library-upload-v3.js";
import { bones, contents, folderCard, forgetTiles, layout, photos, resize, steady, trail } from "./library-view-v3.js";
import { ago } from "./admin-data-v3.js";
import { FILE_ORDER, needsAll } from "./share-order-v3.js";
import { paintAvatar } from "./owner-photo-v3.js";
import { play } from "./motion-v3.js";

const LISTS = {
  shared: { name: "Shared with me", line: "Folders other people shared with you. Arukura can open them but not change them." },
  videos: { name: "Videos" },
  timeline: { name: "Timeline" },
  search: { name: "Search" },
  people: { name: "People" },
  favourites: { name: "Favourites" },
  duplicates: { name: "Duplicates" },
  changes: { name: "Changes in Drive" },
  hidden: { name: "Timeline folders" },
  photos: { name: "To Google Photos" },
};
const isFound = (id) => ["timeline", "videos", "search", "people", "favourites", "duplicates", "changes", "hidden", "photos"].includes(id); // answered from the index
const CARDS_AT_ONCE = 4;

// One entry per address, so Back is instant and lands where the page was.
const seen = new Map();
let now = null;

const store = {
  get: (key, fallback) => {
    try {
      return localStorage.getItem(key) || fallback;
    } catch {
      return fallback;
    }
  },
  set: (key, value) => {
    try {
      localStorage.setItem(key, value);
    } catch (error) {
      console.warn("The choice lasts until the page is closed.", error);
    }
  },
};
let size = Object.hasOwn(SIZES, store.get("b3-size", "")) ? store.get("b3-size") : "M";

const isList = (id) => Object.hasOwn(LISTS, id);
const listUrl = (view, cursor = "") => `/api/library/list?${new URLSearchParams({ folder: view.id, order: view.order, ...(cursor ? { cursor } : {}) })}`;

// A page of a folder, with what our own copies know about its videos.
async function list(url) {
  const [page] = await Promise.all([api(url), withCopies([])]);
  await withCopies(page.files);
  return page;
}

// ---- Folder cards: a count and a picture each, a few at a time ----

async function fillCards(view) {
  const next = view.cards.find((c) => !c.asked && !c.folder.locked);
  if (!next || view !== now) return;
  next.asked = true;
  try {
    next.paint(await api(`/api/library/card?folder=${encodeURIComponent(next.folder.id)}`));
  } catch (error) {
    console.warn("No count for a folder card.", error.message);
  }
  return fillCards(view);
}

// ---- Drawing ----

function draw(view) {
  if (view !== now) return;
  if (view.ask) drawIndexed(view);
  else drawFolder(view);
  uploadButton(view);
  $("select").hidden = $("view").hidden || !!view.early; // until Drive has said what is there now
  paintSelection();
  for (let i = 0; i < CARDS_AT_ONCE; i++) fillCards(view);
}

// The notes are drawn with the folder; what the index knows about its copies can come later.
function copyNote() {
  document.getElementById("copies-here")?.remove();
  if (now && !now.ask && !now.list && now.id !== "root") $("notes").append(...copiesHere(now.id, copyNote));
}

function drawFolder(view) {
  $("bones").hidden = true;
  $("stage").replaceChildren();
  folderButton(view.list || view.id === "root" ? null : view.head);
  $("order").hidden = $("order-done").hidden = !ordering(view.head);
  if (!$("order").hidden) return drawOrder(view.head, view.cards, !!view.next);
  const files = view.files.filter(here);
  if (view.sort) files.sort(FILE_ORDER[view.sort]);
  const more = !!view.next;
  contents({ ...view, files }, view.sort === "custom" ? placed(view.cards, view.head) : view.cards, size, () => draw(view));
  copyNote();
  $("sum").textContent = view.list && !files.length ? (view.folders.length || more ? LISTS[view.id].line : "") : [summary({ ...view, files, more }), !view.list && coverLine(view.head)].filter(Boolean).join(" · ");
  $("more").hidden = !more || !!view.early;
  if (view.early && view.error) $("notes").prepend(oldNote(view, () => load(view)));
  sortButton(view.head, view.list || view.early ? "" : view.sort);
  $("sort-box").hidden = view.list || !!view.sort || (!more && view.folders.length + files.length < 2);
  $("view").hidden = $("grid").hidden;
  if (!more && !view.folders.length && !files.length) empty(view);
  else drawRecent(view);
}
const here = (f) => !gone.has(idForTrash(f));

function drawIndexed(view) {
  if (view.id === "changes") return drawChanges(view, () => draw(view));
  if (view.id === "hidden") return drawHidden(view, () => draw(view));
  if (view.id === "photos") return drawPhotos(view, () => draw(view));
  if (view.id === "duplicates") {
    drawDuplicates(view, () => draw(view));
    return countDuplicates();
  }
  drawFound(view, size, () => draw(view));
  $("faces").hidden = view.id !== "people" || !index.data;
  $("faces").replaceChildren(...($("faces").hidden ? [] : faces(view.ask, () => select(true))));
  $("view").hidden = $("months").hidden;
}

function drawRecent(view) {
  // Until the rules are known, nothing shows that they might keep out.
  const known = index.data || index.error;
  const out = hider(index.data?.byId || new Map(), index.status.hidden);
  const recent = known ? (view.recent || []).filter((f) => here(f) && !out.file(f)) : [];
  const show = view.id === "root" && !view.next && !!recent.length && $("grid").hidden;
  $("recent-title").hidden = !show;
  $("cards-title").hidden = !show;
  if (!show) return;
  photos(pairUp(recent), size);
  $("view").hidden = false;
}

function failed(view, error) {
  view.error = error;
  if (noFolder(view)) view.early = false;
  if (view !== now || error.status === 401) return;
  if (view.early) draw(view);
  else cantOpen(view, error, () => load(view));
}

// ---- The line at the top: Drive asked us to wait, or there is no network ----

const WAIT_S = 40;
let waiting = 0;
function banner(tone, icon, text, ...acts) {
  $("banner").replaceChildren(...(text ? [h("div", `c-notice is-${tone}`, i3(icon, "c-notice__icon"), h("span", "c-notice__text t-body-small", text), ...acts)] : []));
}

function waitForDrive(again) {
  clearInterval(waiting);
  let left = WAIT_S;
  const go = Object.assign(h("button", "c-button is-ghost is-s", "Retry now"), { type: "button" });
  const askAgain = () => {
    clearInterval(waiting);
    banner();
    again().catch(console.error); // both callers show their own errors
  };
  go.addEventListener("click", askAgain);
  const say = () => `Google Drive is slowing Arukura down (too many requests). Trying again in ${left} s; what loaded stays.`;
  banner("warn", "clock", say(), go);
  waiting = setInterval(() => {
    left -= 1;
    if (left <= 0) return askAgain();
    $("banner").querySelector(".c-notice__text").textContent = say();
  }, 1000);
}

function network() {
  clearInterval(waiting);
  if (navigator.onLine) return banner();
  banner("warn", "wifi-off", now?.at ? `You’re offline. Loaded ${ago(now.at)}; what you see stays here.` : "You’re offline. What is loaded stays here.");
}
addEventListener("online", network);
addEventListener("offline", network);

// ---- Loading ----

function clear(view) {
  for (const id of ["upload", "this-day", "cards", "grid", "months", "faces", "dupes", "chips", "clear-all", "files", "more", "recent-title", "cards-title", "sort-box", "view", "select", "order", "order-done", "arrange", "keep-out", "to-photos"]) $(id).hidden = true;
  $("notes").replaceChildren();
  $("stage").replaceChildren();
  $("title").textContent = view.head?.name || "";
  $("sum").textContent = "";
  trail(view.head);
  bones(!isList(view.id));
  $("bones").hidden = false;
}

// A shared folder has the order its guests see. Whether it is shared shows only with
// the answer, so a long folder is asked for again when the order differs.
async function firstPage(view) {
  const page = await list(listUrl(view));
  view.sort = view.list ? "" : await guestSort(page.folder);
  if (!view.sort || !page.next || orderFor(view.sort) === view.order) return page;
  view.order = orderFor(view.sort);
  return list(listUrl(view));
}

function take(view, page) {
  const card = (f) => view.cards.find((c) => c.folder.id === f.id && c.folder.name === f.name) || folderCard(f);
  Object.assign(view, { head: page.folder || view.head, folders: page.folders, files: page.files, at: Date.now(), next: page.next, cards: page.folders.map(card), loaded: true, early: false });
}

// The folder as the index knows it, until Drive answers.
async function openEarly(view) {
  if (!index.data || view.loaded || view.early || view.list || noFolder(view)) return;
  const head = folderFromIndex(index.data, view.id, view.order)?.folder;
  if (!head || ordering(head)) return;
  const sort = await guestSort(head);
  if (view.loaded || view.early || view !== now || noFolder(view)) return;
  view.sort = sort;
  take(view, folderFromIndex(index.data, view.id, sort ? orderFor(sort) : view.order, sort));
  if (view.id === "root") view.recent = recentFromIndex(index.data);
  Object.assign(view, { loaded: false, early: true, at: index.status.live?.at });
  named(view);
  draw(view);
}

function named(view) {
  if (view !== now) return;
  trail(view.head);
  document.title = `${view.head.name} · Arukura`;
}

// Reads on until the page is as long as what is shown now, so that it never shrinks under the hand.
async function asLong(view, page) {
  if (!page.next || page.files.length + page.folders.length >= view.files.length + view.folders.length) return page;
  const next = await list(listUrl(view, page.next));
  return asLong(view, { ...page, folders: [...page.folders, ...next.folders], files: [...page.files, ...next.files], next: next.next });
}

// The open folder once more, as far as it was loaded, while the old one stays on the page.
async function loadAgain() {
  const view = now;
  for (const [key, other] of seen) if (other !== view && !other.ask) seen.delete(key);
  if (!view || view.ask || ordering(view.head)) return;
  if (!view.loaded) {
    await load(view);
    if (view.error) throw Object.assign(view.error, { seen: view.at });
    return;
  }
  let page = null;
  try {
    page = await asLong(view, await firstPage(view));
  } catch (error) {
    if (error.code === "access") {
      view.loaded = false;
      return failed(view, error); // deleted: its own page says so
    }
    throw Object.assign(error, { seen: view.at });
  }
  const recent = view.recent && (await list("/api/library/list?folder=recent").catch(() => null));
  take(view, page);
  if (recent) view.recent = recent.files;
  for (const c of view.cards) c.asked = false; // its count can be another one now
  if (view === now) steady(() => draw(view));
}

async function load(view) {
  view.error = null;
  if (!view.early) {
    clear(view);
    openEarly(view).catch((error) => console.warn("The folder waits for Drive.", error.message));
  }
  try {
    // The week's photos are an extra: without them the folders still show.
    const recent = view.id === "root" ? list("/api/library/list?folder=recent").then((r) => r.files, () => []) : null;
    take(view, await asLong(view, await firstPage(view)));
    named(view);
    if (view === now) steady(() => draw(view));
    if (recent) view.recent = await recent;
    if (recent) draw(view);
  } catch (error) {
    failed(view, error);
    if (view === now && error.code === "slow") waitForDrive(() => load(view));
  }
}

function more(view, page) {
  view.folders.push(...page.folders);
  view.files.push(...page.files);
  view.cards.push(...page.folders.map(folderCard));
  view.next = page.next;
}

async function loadMore() {
  const view = now;
  if (!view?.next || view.busy || view.early) return;
  if (view.ask) {
    view.limit += PHOTOS_AT_ONCE;
    draw(view);
    return watch();
  }
  view.busy = true;
  const button = $("more-go");
  button.disabled = true;
  button.textContent = "Loading…";
  try {
    const from = view.next;
    const page = await list(listUrl(view, from));
    if (view.next === from) more(view, page); // or Refresh made a new list meanwhile
    view.stuck = false;
    draw(view);
  } catch (error) {
    console.warn("The next page did not load.", error.message);
    view.stuck = true; // scrolling must not ask again on its own
    if (view === now && error.code === "slow") waitForDrive(loadMore);
  }
  view.busy = false;
  if (view !== now) return;
  button.disabled = false;
  button.textContent = view.stuck ? "That didn’t load. Try again" : "Load more";
  if (view.next && !view.stuck) watch(); // the button may still be on screen
}

const edge = new IntersectionObserver((entries) => entries.some((e) => e.isIntersecting) && !now?.stuck && loadMore(), { rootMargin: "600px" });
function watch() {
  // The time taken and the order of the folders need the whole list.
  if (now?.next && (needsAll(now.sort) || ordering(now.head)) && !now.stuck) return loadMore();
  edge.unobserve($("more"));
  edge.observe($("more"));
}

// ---- Addresses ----

function mark(id) {
  const top = now.head?.top === "shared" ? "shared" : "root";
  const section = address(isList(id) ? id : top);
  for (const a of document.querySelectorAll(".c-library-rail a, .c-library-tab-bar a")) {
    const href = a.getAttribute("href");
    if (!a.closest("li, .c-library-tab-bar")) continue; // the brand is not a section
    if (href === section || href === address(id)) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  // On a phone the other pages are inside More.
  $("more-open").ariaCurrent = [...$("more-box").querySelectorAll("a")].some((a) => [section, address(id)].includes(a.getAttribute("href"))) ? "page" : null;
}

// The view of an address, made once and kept for Back.
function viewOf(id) {
  const order = $("sort").value;
  const ask = isFound(id) ? readAsk({ timeline: "", videos: "type=video", favourites: "fav=1" }[id] ?? location.search) : null;
  const list = isList(id);
  const group = (["duplicates", "photos"].includes(id) && new URLSearchParams(location.search).get("group")) || "";
  const key = `${id} ${group} ${ask ? writeAsk(ask) : list ? "" : order}`;
  if (!seen.has(key)) seen.set(key, { id, order, list, head: list ? { id, name: LISTS[id].name } : null, folders: [], files: [], cards: [], next: "", scroll: 0, ...(ask && { ask, group, limit: PHOTOS_AT_ONCE, loaded: true }) });
  return seen.get(key);
}

function tellSearch({ id, ask }) {
  document.body.dataset.at = id !== "search" ? "" : writeAsk(ask) ? "found" : "search";
  showAsk(ask || readAsk(""));
  if (!ask) return openIndex(); // the rules of the timeline, and what a folder is
  if (!["favourites", "videos"].includes(id)) remember(ask);
  openIndex();
}

let linked = false; // the address may name a photo that is not on the page yet
async function show({ focus = false } = {}) {
  const id = route(location.pathname);
  if (!id) return location.replace("/library");
  if (now) now.scroll = now.top || 0;
  select(false);
  now = viewOf(id);
  if (focus) play(document.querySelector(".b3-main"), [{ opacity: 0 }, {}]); // another place, never the same one redrawn
  network();
  tellSearch(now);
  forgetTiles();
  $("more-go").textContent = "Load more";
  $("more-go").disabled = false;
  mark(id);
  const wait = !now.loaded;
  if (!wait) {
    clear(now);
    document.title = `${now.head.name} · Arukura`;
    draw(now);
    scrollTo(0, focus ? 0 : now.scroll);
  } else {
    scrollTo(0, 0);
    const view = now;
    await load(view);
    if (view !== now) return; // the owner has moved on
    mark(id);
  }
  if (focus) $(document.body.dataset.at === "search" ? "q" : "title").focus({ preventScroll: true });
  linked = !!now.ask && !index.sure && new URLSearchParams(location.search).has("item"); // the newest photos come with the server's answer
  if (!linked && !(wait && viewing())) viewerPage(); // a photo opened while Drive was still thinking stays open
  watch();
}

document.addEventListener("click", (event) => {
  const a = event.target.closest("a[data-go]");
  if (!a || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  goTo(a.getAttribute("href"));
});
function goTo(href) {
  if (href !== location.pathname + location.search) history.pushState(null, "", href);
  $("more-box").close();
  show({ focus: true });
}
history.scrollRestoration = "manual";
addEventListener("popstate", () => viewerStep() || show());
addEventListener("scroll", () => now && (now.top = scrollY), { passive: true });

$("more-go").addEventListener("click", () => {
  if (now) now.stuck = false;
  loadMore();
});
$("sort").value = ["new", "old", "size"].includes(store.get("b3-sort")) ? store.get("b3-sort") : "name";
$("sort").addEventListener("change", () => {
  store.set("b3-sort", $("sort").value);
  show();
});
startSizes(size, (next) => {
  size = next;
  store.set("b3-size", size);
  resize(size);
});
startBar();
startRefresh(loadAgain);
startUpload(loadAgain);
whenChecked(paintRefresh);
let wide = 0;
new ResizeObserver(([entry]) => {
  const width = Math.floor(entry.contentRect.width);
  if (width === wide) return;
  wide = width;
  layout(size);
  if (now?.loaded && now.head) trail(now.head);
}).observe($("title").closest("main"));

// ---- The rail ----

function rail(d) {
  $("rail-name").textContent = d.name || "Owner";
  paintAvatar($("rail-avatar"), (d.name || "O")[0].toUpperCase(), d.photo);
  $("rail-folders").replaceChildren(...d.folders.map((f) => {
    const a = Object.assign(h("a", "c-rail-sublink", i3("folder"), h("span", "", f.name)), { href: address(f.id), title: f.name });
    a.dataset.go = "";
    return h("li", "", a);
  }));
  $("rail-storage").hidden = !d.quota;
  if (!d.quota) return mark(now?.id);
  const used = `${fmtBytes(d.quota.usage)}${d.quota.limit ? ` of ${fmtBytes(d.quota.limit)}` : ""} used`;
  const bar = Object.assign(h("progress", "c-rail-storage-bar", used), { value: d.quota.usage, max: d.quota.limit });
  bar.setAttribute("aria-label", "Drive storage");
  $("more-storage").textContent = used;
  $("rail-storage").replaceChildren(h("div", "c-rail-storage-head", i3("drive"), h("span", "", "Drive storage")), ...(d.quota.limit ? [bar] : []), h("span", "c-rail-storage-meta", used));
  mark(now?.id);
}

$("more-open").addEventListener("click", () => $("more-box").showModal());
$("more-box").addEventListener("click", (event) => event.target === $("more-box") && $("more-box").close());
// On a phone a sheet also closes when its top is pulled down, by the same button.
for (const head of document.querySelectorAll(".b3-sheet-head")) {
  let from = Infinity;
  head.addEventListener("pointerdown", (event) => (from = event.pointerType === "touch" ? event.clientY : Infinity));
  head.addEventListener("touchend", (event) => event.changedTouches[0].clientY - from > 40 && head.querySelector("button").click());
}
startSelection({ redraw: () => draw(now), folder: () => (now?.head?.canAdd ? now.head : null), name: () => now?.head?.name || $("title").textContent, person: () => (now?.ask?.who.length === 1 && index.data?.people.find((p) => p.id === now.ask.who[0])) || null });
startArrange({
  head: () => (now && !now.list ? now.head : null),
  folders: () => now.folders,
  picked: onlyPicked,
  go: goTo,
  again(all, href) {
    if (!all) return draw(now);
    seen.clear();
    if (href) history.replaceState(null, "", href);
    return show();
  },
});
startViewer({ title: () => $("title").textContent, more: loadMore, rest: () => !!now?.next && !now.early });
startSearch({ go: goTo, current: () => ({ ask: now?.ask || readAsk(""), folder: now && !now.list && now.id !== "root" ? now.id : "" }) });
readFavs().catch(console.error);
whenIndexed(() => {
  indexChanged();
  paintRefresh();
  countDuplicates();
  if (now?.ask && index.state !== "off") steady(() => draw(now));
  else if (now && !now.loaded) openEarly(now).catch((error) => console.warn("The folder waits for Drive.", error.message));
  else if (now) now.id === "root" ? drawRecent(now) : folderButton(now.list ? null : now.head);
  copyNote();
  if (!linked || !(index.sure || (index.error && index.data))) return;
  linked = false;
  if (!viewing()) viewerPage();
});

whenSignedOut(() => location.replace(`/admin?${new URLSearchParams({ ended: 1, next: location.pathname + location.search + location.hash })}`));
show();
api("/api/library/home").then(rail, (error) => console.warn("The side bar stays short.", error.message));
