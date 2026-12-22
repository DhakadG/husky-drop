// How guests see a shared folder: its cover, the order of its photos and of its folders.
import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { driveOrder } from "./share-order-v3.js";
import { toast } from "./v3-feedback.js";

const NAMES = { taken: "Date taken", "taken-old": "Date taken", added: "Date added", name: "Name", custom: "Custom order" };
let shares = [];
let asked = null;
let page = { head: () => null, folders: () => [], again() {}, go() {} };

const path = (head) => (head.id === "root" ? [] : [...head.above.map((f) => f.id), head.id]);
const rootOf = (share, head) => path(head).find((id) => share.folderIds.includes(id));
const sharesOf = (head) => shares.filter((s) => s.mode === "gallery" && !s.archived && rootOf(s, head));
export const isShared = (head) => !!head && sharesOf(head).length > 0;

// The order guests see in this folder, "" when it is not shared.
export async function guestSort(head) {
  if (!path(head).length) return "";
  asked ||= api("/api/admin/shares").then((r) => (shares = r.shares), (error) => {
    asked = null;
    console.warn("The shares did not load, so the album tools stay away.", error.message);
  });
  await asked;
  return isShared(head) ? sharesOf(head)[0].sort || "name" : "";
}
export const orderFor = (sort) => driveOrder(sort) || "name";

export function coverLine(head) {
  if (!isShared(head)) return "";
  const [share] = sharesOf(head);
  return `Shared as an album · cover: ${share.covers[rootOf(share, head)] ? "chosen" : "automatic"}`;
}

// The answer is what counts from here on: a second read of the share may be a minute old.
async function arrangeShares(head, change) {
  const answers = await Promise.allSettled(sharesOf(head).map((s) => api(`/api/admin/shares/${encodeURIComponent(s.slug)}`, "PATCH", change(s))));
  const saved = answers.filter((a) => a.value).map((a) => a.value);
  shares = shares.map((s) => saved.find((x) => x.slug === s.slug) || s);
  const refused = answers.find((a) => a.reason);
  if (refused) throw saved.length ? new Error(`${saved.length} of ${answers.length} shares took it, then ${refused.reason.message}`) : refused.reason;
}
const notSaved = (error) => toast(`That was not saved: ${error.message}.`, { kind: "error" });

// ---- Covers ----

const folderOf = { "pick-cover": rootOf, "pick-folder-cover": (share, head) => head.id };
const isCover = (key, head, file) => sharesOf(head).every((s) => s.covers[folderOf[key](s, head)] === file.id);

// `file` is the only one selected, or null.
export function coverItems(file) {
  const head = page.head();
  const can = !!file?.thumb && isShared(head);
  $("pick-cover").hidden = !can;
  $("pick-folder-cover").hidden = !can || sharesOf(head).every((s) => rootOf(s, head) === head.id);
  if (!can) return;
  for (const [key, what] of [["pick-cover", "album"], ["pick-folder-cover", "folder"]]) $(key).lastElementChild.textContent = isCover(key, head, file) ? `Use the automatic ${what} cover` : `Set as ${what} cover`;
}

async function setCover(key, file) {
  const head = page.head();
  const clear = isCover(key, head, file);
  try {
    await arrangeShares(head, (s) => {
      const covers = { ...s.covers, [folderOf[key](s, head)]: file.id };
      if (clear) delete covers[folderOf[key](s, head)];
      return { covers };
    });
    toast(clear ? "The cover is automatic again" : "Cover set. Guests see it in a minute.");
    page.again();
  } catch (error) {
    notSaved(error);
  }
}

// ---- The order of the photos ----

export function sortButton(head, sort) {
  $("arrange").hidden = !sort;
  if (!sort) return;
  $("arrange-text").textContent = NAMES[sort];
  $("arrange").setAttribute("aria-label", `Order for guests: ${NAMES[sort]}. Change it`);
}

function openSort() {
  const now = sharesOf(page.head())[0].sort || "name";
  for (const radio of document.querySelectorAll("[name=arrange-by]")) {
    radio.checked = radio.value === now;
    if (radio.value === "custom") radio.disabled = page.folders().length < 2;
  }
  $("arrange-box").showModal();
}

async function chooseSort(sort) {
  $("arrange-box").close();
  if (sort === "custom") return page.go(`${location.pathname}?order`);
  try {
    await arrangeShares(page.head(), () => ({ sort }));
    page.again(true);
  } catch (error) {
    notSaved(error);
  }
}

// ---- The order of the folders ----

export const ordering = (head) => new URLSearchParams(location.search).has("order") && isShared(head);

export function placed(cards, head) {
  const order = isShared(head) ? sharesOf(head)[0].order : [];
  const at = (c) => (order.indexOf(c.folder.id) + 1 || 1e9);
  return [...cards].sort((a, b) => at(a) - at(b)); // the rest stay by name, as they came
}

const rows = () => [...$("order-list").children];
function number() {
  rows().forEach((li, i) => (li.lastElementChild.textContent = i + 1));
}

function moveRow(li, to) {
  const all = rows();
  const from = all.indexOf(li);
  if (to < 0 || to >= all.length || to === from) return;
  // The others move around it: a row that is taken out loses the pointer and the focus.
  if (to > from) li.before(...all.slice(from + 1, to + 1));
  else li.after(...all.slice(to, from));
  number();
  $("order-say").textContent = `${li.dataset.name}, ${to + 1} of ${all.length}`;
}

function drag(event) {
  const li = event.target.closest(".b3-order li");
  if (!li || !event.target.closest(".b3-grip")) return;
  const grip = event.target.closest(".b3-grip");
  grip.setPointerCapture(event.pointerId);
  li.classList.add("is-moving");
  const move = ({ clientY }) => {
    const over = rows().findIndex((el) => el !== li && clientY > el.getBoundingClientRect().top && clientY < el.getBoundingClientRect().bottom);
    if (over >= 0) moveRow(li, over);
  };
  grip.addEventListener("pointermove", move);
  grip.addEventListener("lostpointercapture", () => {
    grip.removeEventListener("pointermove", move);
    li.classList.remove("is-moving");
  }, { once: true });
}

function press(event) {
  const step = { ArrowUp: -1, ArrowDown: 1 }[event.key];
  const li = event.target.closest(".b3-grip")?.closest("li");
  if (!step || !li) return;
  event.preventDefault();
  moveRow(li, rows().indexOf(li) + step);
}

// The cards of the folder view are used again here, but do not open anything.
export function drawOrder(head, cards, more) {
  $("order-done").disabled = more; // saving now would leave folders out
  $("title").textContent = `${head.name} · order`;
  $("sum").textContent = "Drag to set the order guests see. New folders go to the end.";
  $("order-list").replaceChildren(...placed(cards, head).map(({ el, folder }) => {
    const grip = Object.assign(h("button", "c-icon-button b3-grip", i3("list")), { type: "button" });
    grip.setAttribute("aria-label", `Move ${folder.name}. Use the arrow keys`);
    const li = h("li", "", grip, h("span", "b3-order-card", el), h("span", "t-body-small"));
    li.lastElementChild.previousElementSibling.inert = true;
    Object.assign(li.dataset, { id: folder.id, name: folder.name });
    return li;
  }));
  number();
}

async function saveOrder() {
  const ids = rows().map((li) => li.dataset.id);
  $("order-done").disabled = true;
  try {
    // Folders of other levels keep their places.
    await arrangeShares(page.head(), (s) => ({ sort: "custom", order: [...s.order.filter((id) => !ids.includes(id)), ...ids] }));
    page.again(true, location.pathname);
  } catch (error) {
    notSaved(error);
  }
  $("order-done").disabled = false;
}

// The arrow keys walk through the choices; Enter or the space bar takes one.
function sortKeys(event) {
  const box = $("arrange-box");
  box.dataset.keys = event.key?.startsWith("Arrow") ? "yes" : "";
  if (event.key !== "Enter" || event.target.name !== "arrange-by") return;
  event.preventDefault();
  chooseSort(event.target.value);
}

export function startArrange(options) {
  page = options;
  $("arrange").addEventListener("click", openSort);
  $("arrange-close").addEventListener("click", () => $("arrange-box").close());
  $("arrange-box").addEventListener("keydown", sortKeys);
  $("arrange-box").addEventListener("pointerdown", sortKeys);
  $("arrange-box").addEventListener("change", (event) => $("arrange-box").dataset.keys || chooseSort(event.target.value));
  $("arrange-box").addEventListener("click", (event) => event.target === $("arrange-box") && $("arrange-box").close());
  $("order-list").addEventListener("pointerdown", drag);
  $("order-list").addEventListener("keydown", press);
  $("order-done").addEventListener("click", saveOrder);
  for (const key of Object.keys(folderOf)) $(key).addEventListener("click", () => {
    $("pick-menu").hidePopover();
    setCover(key, options.picked());
  });
}
