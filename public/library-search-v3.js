// The search box with its suggestions, and the filters.
import { $, h, i3 } from "./admin-dom-v3.js";
import { address, clock, isVideo } from "./library-data-v3.js";
import { answer, join, understand } from "./library-ask-v3.js";
import { index, openIndex } from "./library-index-v3.js";
import { askAddress, askName, filterCount, find, readAsk, suggest, tally, thisMonth, TYPES, writeAsk } from "./library-search-data-v3.js";

const RECENT = "b3-recent";
const RECENT_MAX = 5;
const CAMERAS_SHOWN = 8;
const NONE = readAsk("");

let go = () => {}; // opens an address inside the page
let current = () => ({ ask: NONE, folder: "" });

// ---- Past searches: kept in this browser only ----

function recent() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT) || "[]");
    return Array.isArray(list) ? list.filter((text) => typeof text === "string") : [];
  } catch {
    return [];
  }
}

export function remember(ask) {
  const text = writeAsk(ask);
  if (text) keep([text, ...recent().filter((old) => old !== text)].slice(0, RECENT_MAX));
}

function keep(list) {
  try {
    localStorage.setItem(RECENT, JSON.stringify(list));
  } catch (error) {
    console.warn("This search is not kept.", error);
  }
}

// ---- Suggestions ----

const row = (icon, text, side, href) => {
  const a = Object.assign(h("a", "b3-hit", i3(icon), h("span", "b3-hit-name", text), h("span", "t-caption", side)), { href });
  a.dataset.go = "";
  return a;
};
const label = (text, ...kids) => h("div", "b3-hit-label t-caption", h("span", "", text), ...kids);

function drawIdle() {
  const past = recent();
  const forget = Object.assign(h("button", "b3-forget t-caption", "Clear"), { type: "button" });
  forget.setAttribute("aria-label", "Clear recent searches");
  forget.addEventListener("click", () => {
    keep([]);
    $("q").focus();
    draw();
  });
  const tries = [["Videos", "video", { type: ["video"] }], ["This month", "calendar", thisMonth()], ["RAW", "file", { type: ["raw"] }]].map(([text, icon, over]) => {
    const a = Object.assign(h("a", "c-filter-chip", i3(icon), h("span", "", text)), { href: askAddress({ ...NONE, ...over }) });
    a.dataset.go = "";
    return a;
  });
  const list = past.map((text) => row("clock", askName(readAsk(text), index.data), "", askAddress(readAsk(text))));
  $("hits").replaceChildren(...(list.length ? [label("Recent", forget), ...list] : []), label("Try"), h("div", "b3-tries", ...tries));
  $("hits-count").textContent = "";
}

// In a folder the search starts over; on a page of results its filters stay, but not "Show" for what is kept out: no address has that.
const baseAsk = () => (current().folder ? NONE : { ...current().ask, hid: "" });

function drawHits(q) {
  if (!index.data) {
    $("hits").replaceChildren(h("p", "b3-hit-label t-caption", index.error ? "Press Enter to search." : "Reading the search details…"));
    return;
  }
  const { folders, files } = suggest(index.data, q);
  const ask = { ...baseAsk(), q };
  const found = find(index.data, ask); // with the filters that stay on
  const total = found.folders.length + found.files.length;
  const meant = understand(q, index.data);
  const filtered = meant && join(baseAsk(), meant);
  const fits = filtered ? find(index.data, filtered).files : [];
  const n = folders.length + files.length + (fits.length ? 1 : 0);
  const say = n ? `${n} ${n === 1 ? "suggestion" : "suggestions"}` : `No matches for “${q}”`;
  $("hits").replaceChildren(
    ...(fits.length ? [label("With filters"), row("sliders", askName(filtered, index.data), tally(fits), askAddress(filtered))] : []),
    ...(folders.length ? [label("Folders"), ...folders.map((f) => row("folder", f.names.slice(-2).join(" / "), f.line, address(f.id)))] : []),
    ...(files.length ? [label("Files"), ...files.map((f) => row(isVideo(f) ? "video" : "image", f.name, isVideo(f) && f.dur ? clock(f.dur) : fileDay(f), askAddress({ ...NONE, q: f.name })))] : []),
    total ? row("search", `See all ${total.toLocaleString("en")} results for “${q}”`, "", askAddress(ask)) : fits.length ? "" : h("p", "b3-hit-label t-caption", `No matches for “${q}”`),
  );
  $("hits-count").textContent = say;
}
const fileDay = (f) => (f.when ? new Date(f.when).toLocaleDateString("en-GB", { timeZone: "UTC", day: "numeric", month: "short", year: "numeric" }) : "");

function draw() {
  const q = $("q").value.trim();
  if (q) drawHits(q);
  else drawIdle();
}

const phone = matchMedia("(max-width: 767px)");
const isStart = () => phone.matches && document.body.dataset.at === "search";
// On a phone the empty search page is this list, so it stays open there.
function open(wanted) {
  const yes = wanted || isStart();
  $("hits").hidden = !yes;
  $("hits-count").hidden = !yes;
  if (yes) draw();
}

// Arrow keys walk from the box through the list and back.
function walk(event) {
  if (event.key === "Escape" && !$("hits").hidden) {
    event.preventDefault();
    $("q").focus();
    return open(false);
  }
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  if ($("hits").hidden) open(true);
  const stops = [$("q"), ...$("hits").querySelectorAll("a, button")];
  stops[(stops.indexOf(document.activeElement) + step + stops.length) % stops.length].focus();
}

// ---- Filters ----

let draft = NONE;
let allCameras = false;

function pick(key, value, icon, text) {
  const on = draft[key].includes(value);
  const b = Object.assign(h("button", "c-filter-chip", i3(icon), h("span", "", text)), { type: "button" });
  b.setAttribute("aria-pressed", String(on));
  b.addEventListener("click", () => {
    const now = !draft[key].includes(value);
    b.setAttribute("aria-pressed", String(now));
    change({ [key]: now ? [...draft[key], value] : draft[key].filter((v) => v !== value) });
  });
  return b;
}

function change(over) {
  draft = { ...draft, ...over };
  const { files } = index.data ? find(index.data, draft) : { files: null };
  $("f-show").textContent = files ? `Show ${tally(files)}` : "Show photos";
}

function drawFilters() {
  $("f-from").value = draft.from;
  $("f-to").value = draft.to;
  $("f-fav").checked = !!draft.fav;
  const cameras = [...new Set([...draft.cam, ...(index.data?.cameras || [])])];
  const shown = allCameras ? cameras : cameras.slice(0, Math.max(CAMERAS_SHOWN, draft.cam.length));
  const rest = Object.assign(h("button", "c-button is-ghost is-s", `${cameras.length - shown.length} more`), { type: "button" });
  rest.addEventListener("click", () => {
    allCameras = true;
    drawFilters();
    $("f-cams").children[shown.length].focus();
  });
  $("f-cams").replaceChildren(...shown.map((c) => pick("cam", c, "camera", c)), ...(shown.length < cameras.length ? [rest] : []));
  if (!cameras.length) $("f-cams").textContent = index.data ? "No photo names its camera." : "The cameras show once Drive is read.";
  $("f-who").replaceChildren(...(index.data?.people || []).map((p) => pick("who", p.id, "user", p.name)));
  if (!index.data?.people.length) $("f-who").textContent = "Nobody is tagged yet. Select photos and choose Tag people.";
  $("f-types").replaceChildren(...Object.entries(TYPES).map(([value, [text, icon]]) => pick("type", value, icon, text)));
  change({});
}

function openFilters(section) {
  const { ask, folder } = current();
  draft = folder ? { ...NONE, in: folder } : ask;
  allCameras = false;
  drawFilters();
  $("filter-box").showModal();
  const first = { Camera: $("f-cams"), People: $("f-who"), Type: $("f-types") }[section]?.querySelector("button");
  first?.focus();
  openIndex();
}

export function indexChanged() {
  if (!$("hits").hidden) draw();
  if ($("filter-box").open) drawFilters();
}

// What the box and the buttons say on this address.
export function showAsk(ask) {
  if (document.activeElement !== $("q") || $("hits").hidden) $("q").value = ask.q;
  open(false);
  const n = filterCount(ask);
  $("filters-text").textContent = n ? `Filters · ${n}` : "Filters";
  $("filters").setAttribute("aria-label", n ? `Filters, ${n} on` : "Filters");
}

export function startSearch(options) {
  ({ go, current } = options);
  $("q").addEventListener("focus", () => {
    open(true);
    openIndex();
  });
  $("q").addEventListener("input", () => open(true));
  $("find").addEventListener("keydown", walk);
  $("find").addEventListener("submit", (event) => {
    event.preventDefault();
    const q = $("q").value.trim();
    open(false);
    $("q").blur();
    go(askAddress(answer(q, index.data, baseAsk())));
  });
  $("find").addEventListener("focusout", (event) => {
    if (event.relatedTarget && !$("find").contains(event.relatedTarget)) open(false);
  });
  document.addEventListener("pointerdown", (event) => !$("find").contains(event.target) && open(false));
  $("hits").addEventListener("click", (event) => event.target.closest("a") && open(false));
  $("q-clear").addEventListener("click", () => {
    $("q").value = "";
    $("q").focus();
    open(true);
  });
  $("filters").addEventListener("click", () => openFilters(""));
  $("chips").addEventListener("click", (event) => {
    const chip = event.target.closest("button");
    if (chip?.value) openFilters(chip.value); // the Duplicates page has chips of its own here
  });
  for (const [id, key] of [["f-from", "from"], ["f-to", "to"]]) $(id).addEventListener("change", () => change({ [key]: $(id).value }));
  $("f-fav").addEventListener("change", () => change({ fav: $("f-fav").checked ? "1" : "" }));
  $("f-clear").addEventListener("click", () => {
    draft = { ...NONE, q: draft.q };
    drawFilters();
  });
  $("filter-box").addEventListener("click", (event) => event.target === $("filter-box") && $("filter-box").close());
  $("filter-form").addEventListener("submit", (event) => {
    if (event.submitter?.value === "show") go(askAddress(draft));
  });
}
