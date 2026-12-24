// Draws the timeline and search results: chips, notices, months of photos.
import { $, h, i3 } from "./admin-dom-v3.js";
import { favs, index, openIndex, readDrive } from "./library-index-v3.js";
import { count, join } from "./library-data-v3.js";
import { drawDay } from "./library-day-v3.js";
import { askAddress, chips, days, filterCount, find, folderLine, indexNote, months, readAsk, tally, writeAsk } from "./library-search-data-v3.js";
import { bones, folderCard, dateGrids } from "./library-view-v3.js";

const FOLDERS_SHOWN = 12;
export const PHOTOS_AT_ONCE = 200;
export const button = (cls, act, ...kids) => {
  const b = Object.assign(h("button", cls, ...kids), { type: "button" });
  b.addEventListener("click", act);
  return b;
};
const link = (cls, ask, ...kids) => {
  const a = Object.assign(h("a", cls, ...kids), { href: askAddress(ask) });
  a.dataset.go = "";
  return a;
};

function drawChips(ask) {
  const on = chips(ask, index.data).map((c) => {
    const a = link("c-filter-chip is-removable is-on", c.without, i3(c.icon), h("span", "", c.text), i3("close", "c-filter-chip-close"));
    a.setAttribute("aria-label", `Remove the filter ${c.text}`);
    return a;
  });
  // Without filters the chips are the way to them.
  const offers = [["calendar", "Date"], ["camera", "Camera"], ["user", "People"], ["file", "Type"]].map(([icon, text]) => Object.assign(h("button", "c-filter-chip", i3(icon), h("span", "", text)), { type: "button", value: text }));
  const show = on.length ? on : ask.q ? offers : [];
  $("chips").hidden = !show.length;
  $("chips").replaceChildren(...show);
}

export function drawNotes() {
  const { state, status, error } = index;
  const kids = [];
  const n = indexNote(status, state) || (error && { tone: "warn", icon: "alert", text: "The search details did not load again.", act: "Try again" });
  const why = error?.code === "slow" ? " Google Drive asked us to slow down, so wait a minute first." : "";
  if (n && index.data) kids.push(note({ ...n, text: n.text + why }));
  else if (n && !error) kids.push(note(n));
  if (index.news) kids.push(newsNote());
  if (n?.part != null) {
    const bar = Object.assign(h("progress", "c-rail-storage-bar"), { value: n.part, max: 1 });
    bar.setAttribute("aria-label", "Files read");
    kids.push(bar);
  }
  $("notes").replaceChildren(...kids);
}

function newsNote() {
  const see = Object.assign(h("a", "c-button is-ghost is-s", "See changes"), { href: "/library/changes" });
  see.dataset.go = "";
  return h("div", "c-notice is-neutral", i3("activity", "c-notice__icon"), h("span", "c-notice__text t-body-small", `Updated from Google Drive: ${index.news}.`), see);
}

function note({ tone, icon, text, act }) {
  return h("div", `c-notice is-${tone}`, i3(icon, "c-notice__icon"), h("span", "c-notice__text t-body-small", text), ...(act ? [button("c-button is-ghost is-s", readDrive, act)] : []));
}

// Kept out by the owner's own rules: said on every list that leaves something out.
function outNote(view, n, redraw) {
  const flip = button("c-button is-ghost is-s", () => {
    view.ask = { ...view.ask, hid: view.ask.hid ? "" : "1" };
    redraw();
  }, view.ask.hid ? "Hide them again" : "Show");
  const choose = Object.assign(h("a", "c-button is-ghost is-s", "Choose folders"), { href: "/library/hidden" });
  choose.dataset.go = "";
  return h("div", "c-notice is-neutral", i3("eye-off", "c-notice__icon"), h("span", "c-notice__text t-body-small", `${count(n, "photo or video", "photos and videos")} kept out of the timeline${view.ask.hid ? ", shown here for now" : ""}.`), flip, choose);
}

export function stage(icon, title, body, ...acts) {
  $("stage").replaceChildren(h("section", "c-empty-block", h("span", "b3-art", i3(icon)), h("h2", "c-empty-block-title t-heading", title), h("p", "c-empty-block-body t-body-small", body), h("div", "b3-acts", ...acts)));
}

function nothing({ id, ask }) {
  if (index.state === "reading") return bones(false), ($("bones").hidden = false);
  if (id === "favourites" && !favs.known) return stage("alert", "Can’t load your favourites", "Reload the page to try again.");
  if (id === "favourites") return stage("heart", "No favourites yet", "Tap the heart on an open photo, or select photos and choose Add to favourites.");
  if (id === "videos") return stage("video", "No videos yet", "Videos anywhere in your Drive show here.");
  if (!writeAsk(ask)) return stage("images", "No photos yet", "Photos and videos anywhere in your Drive show here by month.");
  const filters = chips(ask, index.data).map((c) => c.text).join(", ");
  const body = ask.q && filters ? `Nothing named “${ask.q}” with the filters ${filters}. Try a shorter word or clear the filters.` : ask.q ? "File names, folders, dates and cameras are searched; text inside photos isn’t. Try a shorter word." : "Nothing in your Drive fits these filters.";
  const acts = [];
  if (filters) acts.push(link("c-button is-secondary", { ...ask, from: "", to: "", cam: [], type: [], who: [], fav: "", in: "" }, "Clear filters"));
  if (ask.q) acts.push(link("c-button is-secondary", { ...ask, q: "" }, "Clear search"));
  stage("search", ask.q ? `No matches for “${ask.q}”` : "No matches", body, ...acts);
}

// Pages that are a filter themselves, so they show no chips.
const OWN = {
  people: () => ["People", "Tags are yours only. Guests never see them."],
  favourites: (files) => ["Favourites", files.length ? tally(files) : ""],
  videos: (files) => ["Videos", files.length ? tally(files) : ""],
};

function heading({ id, ask }, { folders, files }) {
  if (OWN[id]) return OWN[id](files);
  if (!folders.length && !files.length) return [ask.q ? `Results for “${ask.q}”` : id === "timeline" ? "Timeline" : "Filters", ""];
  const all = join([folders.length ? count(folders.length, "folder") : "", tally(files)]);
  if (ask.q) return [`Results for “${ask.q}”`, all];
  if (filterCount(ask)) return [all, folderLine(files, index.data)];
  return [id === "timeline" ? "Timeline" : "All photos", all];
}

export function indexFailed() {
  const { code } = index.error;
  const body = code === "disconnected" ? "Google Drive is disconnected. Settings in the admin shows how to connect it again." : code === "slow" ? "Google Drive asked us to slow down. Try again in a minute." : code === "off" ? "Search needs the media bucket (R2), which this server does not have." : "Check your connection and try again.";
  stage("alert", "Can’t load the search details", body, button("c-button is-secondary", openIndex, i3("retry"), "Try again"));
}

const cardsOf = (view, folders) => folders.slice(0, view.allFolders ? undefined : FOLDERS_SHOWN).map((f) => {
  view.made ||= new Map();
  if (view.made.get(f.id)?.folder.name !== f.name) view.made.set(f.id, folderCard(f));
  return view.made.get(f.id);
});

// Returns nothing; `view.next` says that scrolling can show more.
export function drawFound(view, size, redraw) {
  const { ask } = view;
  $("bones").hidden = true;
  $("stage").replaceChildren();
  drawNotes();
  const own = !!OWN[view.id];
  drawChips(own ? readAsk("") : ask);
  $("clear-all").hidden = own || !filterCount(ask);
  $("clear-all").href = askAddress({ ...ask, from: "", to: "", cam: [], type: [], who: [], fav: "", in: "" });
  if (!index.data) {
    $("title").textContent = ask.q ? `Results for “${ask.q}”` : OWN[view.id]?.([])[0] || "Timeline";
    if (index.error) return indexFailed();
    bones(false);
    $("bones").hidden = false;
    return;
  }
  const found = find(index.data, ask);
  const files = found.files.slice(0, view.limit);
  view.next = found.files.length > files.length;
  view.cards = cardsOf(view, found.folders);
  $("cards").replaceChildren(...view.cards.map((c) => c.el));
  if (found.folders.length > view.cards.length) $("cards").append(button("c-button is-ghost", () => {
    view.allFolders = true;
    redraw();
  }, `Show all ${found.folders.length} folders`));
  $("cards").hidden = !view.cards.length;
  [$("title").textContent, $("sum").textContent] = heading(view, found);
  if (found.out) $("notes").append(outNote(view, found.out, redraw));
  dateGrids(view.id === "timeline" ? days(files) : months(files), size);
  $("months").hidden = !files.length;
  drawDay(view.id === "timeline" && !!files.length);
  $("more").hidden = !view.next;
  if (!found.files.length && !found.folders.length) return nothing(view);
  if (index.state !== "reading" || index.status.live) return;
  bones(false); // more photos are on their way
  $("bones").hidden = false;
}
