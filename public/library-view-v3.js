// Draws one library folder: trail, cards, photo rows and file list.
import { $, h, i3 } from "./admin-dom-v3.js";
import { address, cardLine, clock, copyNote, crumbs, explain, extension, fileIcon, fileLine, idForTrash, isMedia, isVideo, kindOf, pairUp, thumb, tileState } from "./library-data-v3.js";
import { lengthMark } from "./library-dupe-parts-v3.js";
import { follow } from "./library-index-v3.js";
import { drawFrame, playOnHover } from "./library-player-v3.js";
import { makeCopies } from "./library-copies-v3.js";
import { glide, onScreen, play } from "./motion-v3.js";
import { toast } from "./v3-feedback.js";
import { computeJustifiedRows } from "./share-gallery-layout.js";

const ROWS = { XS: [96, 52], S: [150, 76], M: [215, 100], L: [320, 190], XL: [470, 300] }; // row height: desktop, phone
const GAP = 4;
const phone = matchMedia("(max-width: 767px)");
const set = (el, attrs) => Object.assign(el, attrs);
const go = (id, cls, ...kids) => {
  const a = set(h("a", cls, ...kids), { href: address(id) });
  a.dataset.go = "";
  return a;
};
// Drive opens in its own tab. A file without a link is only named.
const drive = (link, cls, ...kids) => (link ? set(h("a", cls, ...kids), { href: link, target: "_blank", rel: "noopener noreferrer" }) : h("div", cls, ...kids));

export function notice({ tone, icon, text, link, label, act }) {
  const el = h("div", `c-notice is-${tone}`, i3(icon, "c-notice__icon"), h("span", "c-notice__text t-body-small", text));
  if (link) el.append(drive(link, "b3-ask t-label", label));
  if (act) {
    const button = set(h("button", "c-notice__action", act.label), { type: "button" });
    button.addEventListener("click", () => {
      button.disabled = true;
      act.go().catch((error) => {
        console.warn(act.label, error.message);
        button.disabled = false;
        toast("That didn’t work. Try again in a minute.", { kind: "error" });
      });
    });
    el.append(button);
  }
  return el;
}

export function trail(head) {
  const nav = $("crumbs");
  const all = head ? crumbs(head) : [];
  nav.hidden = all.length < 2;
  if (nav.hidden) return;
  nav.classList.toggle("is-mobile", phone.matches);
  const list = h("ol", "");
  nav.replaceChildren(list);
  if (phone.matches) return list.append(h("li", "", go(all.at(-2).id, "", i3("arrow-left"), h("span", "", all.at(-2).name))));
  const li = (kid, first) => h("li", "", ...(first ? [] : [i3("chevron-right", "c-breadcrumb-sep")]), kid);
  const items = all.map((c, i) => li(i === all.length - 1 ? h("span", "", c.name) : go(c.id, "", c.name), !i));
  items.at(-1).lastChild.setAttribute("aria-current", "page");
  if (items.length <= 4) return list.append(...items);
  const dots = set(h("button", "", "…"), { type: "button" });
  dots.setAttribute("aria-label", "Show the folders between");
  dots.addEventListener("click", () => {
    list.replaceChildren(...items);
    items[1].querySelector("a").focus();
  });
  list.append(items[0], li(dots), ...items.slice(-2));
}

function paintCard(el, folder, card) {
  const closed = folder.locked || card?.closed;
  el.classList.toggle("is-no-access", !!closed);
  el.querySelector(".c-folder-card-meta").textContent = cardLine(folder, card);
  const pic = el.querySelector(".c-folder-card-thumb");
  if (closed) {
    pic.replaceChildren(i3("lock"));
    el.removeAttribute("href");
    delete el.dataset.go;
  } else if (card?.cover) {
    const img = set(document.createElement("img"), { alt: "", src: thumb(card.cover) });
    img.addEventListener("error", () => pic.replaceChildren(i3("folder")));
    pic.replaceChildren(img);
  }
}

export function folderCard(folder) {
  const text = h("span", "c-folder-card-text", h("span", "c-folder-card-title t-label", folder.name), h("span", "c-folder-card-meta t-caption"));
  const el = go(folder.id, `c-folder-card ${folder.shortcut ? "is-shortcut" : ""}`, h("span", "c-folder-card-thumb", i3("folder")), text);
  el.title = folder.name;
  if (folder.shortcut) el.append(h("span", "c-folder-card-icon-badge", i3("external")));
  else if (folder.owner) el.append(i3("users", "c-folder-card-shared"));
  el.append(i3("chevron-right", "c-folder-card-chevron"));
  paintCard(el, folder, null);
  return { el, folder, paint: (card) => paintCard(el, folder, card) };
}

function blind(el, f, state) {
  const soon = state === "preparing";
  el.classList.add(soon ? "is-preparing-preview" : "is-unsupported");
  const text = soon ? "Preparing" : "No preview";
  el.setAttribute("aria-label", `${tileName(f)}, ${text}`);
  el.append(h("span", "c-photo-tile-message", i3(soon ? "hourglass" : isVideo(f) ? "video" : "image"), h("span", "", text)));
}

// No network when the picture was asked for: say so, and ask again once there is one.
function unsaved(el, img, f) {
  const message = h("span", "c-photo-tile-message", i3("wifi-off"), h("span", "", "Not saved offline"));
  el.append(message);
  addEventListener("online", () => {
    message.remove();
    img.src = thumb(f);
    el.prepend(img);
  }, { once: true });
}

function tileName(f) {
  const name = f.raw ? `${f.name} and ${extension(f.raw.name)}` : f.name;
  return [name, kindOf(f), f.dur ? clock(f.dur) : "", f.link ? "opens in Google Drive" : ""].filter(Boolean).join(", ");
}

const AGAIN_MS = 4000;
function tile(f) {
  const state = tileState(f);
  const el = drive(f.link, `c-photo-tile ${kindOf(f) ? "is-raw-jpg" : isVideo(f) ? "is-video" : ""}`);
  el.title = f.name;
  el.setAttribute("aria-label", tileName(f));
  if (state === "ready") {
    const img = set(document.createElement("img"), { alt: "", loading: "lazy", decoding: "async", src: thumb(f) });
    let tried = false;
    img.addEventListener("error", () => {
      img.remove();
      if (!navigator.onLine) return unsaved(el, img, f);
      if (f.thumb && f.pic) {
        f.thumb = false; // Drive has no picture after all; ours comes next
        img.src = thumb(f);
        return el.prepend(img);
      }
      if (tried || (isVideo(f) && f.copy && !f.thumb)) {
        blind(el, f, "none");
        return drawFrame(el);
      }
      // Deleted in Drive just now, or Drive was busy. Ask what changed, then for the picture once more.
      tried = true;
      follow();
      setTimeout(() => {
        img.src = thumb(f);
        el.prepend(img);
      }, AGAIN_MS + Math.random() * AGAIN_MS);
    });
    el.append(img);
  } else blind(el, f, state);
  if (kindOf(f)) el.append(h("span", "tile-mark is-raw", kindOf(f)));
  else if (f.dur || (isVideo(f) && state === "ready")) el.append(lengthMark(f.dur));
  playOnHover(el, f);
  return el;
}

const fileOf = new WeakMap();
export const fileOfTile = (el) => fileOf.get(el);
const tiles = new Map(); // kept between draws, so a new page never reloads the pictures above it
export function forgetTiles() {
  tiles.clear();
  parts.clear();
}

let shown = []; // the grids on the page: { grid, files }
export const shownFiles = () => shown.flatMap((part) => part.files);
export function layout(size) {
  const seen = shown.find(({ files }) => files.length);
  const width = seen && Math.floor(seen.grid.getBoundingClientRect().width); // clientWidth rounds up: then the last tile of every row wraps
  if (width) for (const part of shown) fit(part, size, width); // all grids are as wide; asking each one would lay out the page for every day
}

function fit({ grid, files }, size, width) {
  const items = files.map((f) => ({ id: f.id, aspect: f.w && f.h ? f.w / f.h : isVideo(f) ? 16 / 9 : 4 / 3 }));
  const rows = computeJustifiedRows(items, { containerWidth: width, gap: GAP, targetHeight: ROWS[size][phone.matches ? 1 : 0] });
  let at = 0;
  for (const row of rows) {
    for (const box of row.items) {
      const el = grid.children[at];
      set(el.style, { width: `${box.width}px`, height: `${box.height}px` });
      sharpen(el, files[at++], Math.max(box.width, box.height));
    }
  }
}

// The normal picture is 512 px. A tile that shows more pixels than that gets the large one.
function sharpen(el, f, side) {
  if (!f.thumb || side * devicePixelRatio <= 660) return;
  const img = el.querySelector("img");
  const large = `${thumb(f)}/max`;
  if (img && !img.src.endsWith(large)) img.src = large;
}

const middle = (el) => {
  const r = el.getBoundingClientRect();
  return r.top + r.height / 2 - innerHeight / 2;
};
const nearest = (els) => [...els].sort((a, b) => Math.abs(middle(a)) - Math.abs(middle(b)))[0];
const around = () => shown.filter(({ grid }) => onScreen(grid.getBoundingClientRect())).flatMap(({ grid }) => [...grid.children]);

// Draws again when the files changed. The photo in the middle stays there, though new ones come in above it.
export function steady(redraw) {
  const still = scrollY > 0 && nearest(around().filter((el) => onScreen(el.getBoundingClientRect())));
  if (!still) return redraw();
  const { id } = fileOf.get(still);
  const was = middle(still);
  redraw();
  const same = still.isConnected ? still : [...tiles.values()].find((el) => el.isConnected && fileOf.get(el).id === id);
  if (same) scrollBy({ top: middle(same) - was, behavior: "instant" });
}

// A new size: the photo in the middle of the window stays there, and the ones around it glide to their places.
export function resize(size) {
  const near = around();
  const before = new Set(near.filter((el) => onScreen(el.getBoundingClientRect())));
  const still = nearest(before);
  const was = still && middle(still);
  const land = glide(before, 320);
  layout(size);
  if (still && scrollY > 0) scrollBy({ top: middle(still) - was, behavior: "instant" });
  land();
  for (const el of near) if (!before.has(el) && onScreen(el.getBoundingClientRect())) play(el, [{ opacity: 0, transform: "scale(.95)" }, {}], { duration: 240, delay: 80, fill: "backwards" });
}

// Adds at the end where it can, so the page does not jump while it grows.
function sync(parent, els) {
  const same = parent.children.length <= els.length && [...parent.children].every((el, i) => el === els[i]);
  if (same) parent.append(...els.slice(parent.children.length));
  else parent.replaceChildren(...els);
}

function fill(grid, files) {
  const els = files.map((f) => {
    const key = [idForTrash(f), f.rev, f.name, f.thumb, f.pic, f.wait, f.raw && idForTrash(f.raw)].join(" ");
    if (!tiles.has(key)) tiles.set(key, tile(f));
    fileOf.set(tiles.get(key), f);
    return tiles.get(key);
  });
  sync(grid, els);
  return { grid, files };
}

export function photos(files, size) {
  $("grid").hidden = !files.length;
  shown = [fill($("grid"), files)];
  layout(size);
}

const parts = new Map(); // one section for each day or month
export function dateGrids(groups, size) {
  const made = groups.map(({ name, files }) => {
    if (!parts.has(name)) parts.set(name, h("section", "b3-month", h("h2", "t-label", name), h("div", "b3-grid")));
    return { el: parts.get(name), files };
  });
  sync($("months"), made.map((m) => m.el));
  $("months").hidden = false; // a hidden grid has no width
  shown = made.map((m) => fill(m.el.lastChild, m.files));
  layout(size);
}

export function fileRows(files) {
  $("files").hidden = !files.length;
  $("files").replaceChildren(...files.map((f) => h("li", "", drive(f.link, "b3-file", h("span", "b3-file-icon", i3(fileIcon(f))), h("span", "b3-file-text", h("span", "t-label", f.name), h("span", "t-caption", fileLine(f, fmtBytes))), ...(f.link ? [i3("external")] : [])))));
}

// Everything under the title, from what is loaded so far.
export function contents({ head, folders, files }, cards, size, again) {
  const list = pairUp(files);
  $("cards").hidden = !folders.length;
  $("cards").replaceChildren(...cards.map((c) => c.el));
  photos(list.filter(isMedia), size);
  fileRows(list.filter((f) => !isMedia(f)));
  const locked = folders.find((f) => f.locked);
  const text = locked && `You can’t open ${locked.name}. ${locked.owner ? `Drive says it belongs to ${locked.owner} and isn’t shared with you.` : "Drive says it isn’t shared with you."}`;
  const videos = copyNote(list);
  if (videos?.ask) videos.act = { label: "Make previews", go: () => makeCopies(videos.ask).then(again) };
  const notes = [explain(list), videos, locked && { tone: "warn", icon: "lock", text, link: locked.link, label: "Ask in Drive" }];
  $("notes").replaceChildren(...notes.filter(Boolean).map(notice));
  $("title").textContent = head.name;
}

export function bones(withCards) {
  const card = () => h("span", "c-folder-card is-loading", h("span", "c-folder-card-thumb"), h("span", "c-folder-card-lines", h("span", "c-folder-card-line"), h("span", "c-folder-card-line")));
  const wide = matchMedia("(min-width: 768px)").matches;
  const rows = wide ? [[70, 45, 62, 56, 60], [62, 85, 40, 92], [52, 70, 88, 45]] : [[60, 40], [50, 45], [48, 52], [70, 30]];
  const row = (widths) => h("span", "b3-bone-row", ...widths.map((w) => set(h("i", "d3-bone"), { style: `flex-grow: ${w}` })));
  $("bones").replaceChildren(h("span", "b3-sr", "Loading…"), ...(withCards ? [h("i", "d3-bone is-title"), h("i", "d3-bone is-line"), h("span", "b3-cards", card(), card(), card())] : []), h("span", "b3-bone-rows", ...rows.map(row)));
}
