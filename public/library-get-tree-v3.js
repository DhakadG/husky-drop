// Draws the folders and files of a shared link, each with a tick box. A folder's rows are made when
// it is opened: a shoot has thousands of files.
import { h, i3 } from "./admin-dom-v3.js";
import { extOf, ICON, kindOf, tick } from "./library-get-data-v3.js";

const AT_ONCE = 200;
const WHY = { google: "Google file, nothing to download", owner: "The owner has switched downloads off", gone: "Shortcut to something that isn’t shared" };
const files = (n) => `${n.toLocaleString()} ${n === 1 ? "file" : "files"}`;

function box(name, change) {
  const input = Object.assign(h("input", "g3-check"), { type: "checkbox" });
  input.setAttribute("aria-label", name);
  input.addEventListener("change", () => change(input.checked));
  return input;
}

function fileRow(f, page) {
  const check = box(f.name, (on) => {
    f.on = on;
    page.changed();
  });
  check.disabled = !!f.no;
  const li = h("li", "g3-file", h("label", "g3-row", check, i3(ICON[kindOf(f)]), h("span", "g3-name", f.name), h("span", "t-caption", f.no ? WHY[f.no] : fmtBytes(f.size))));
  if (!f.no && !("showDirectoryPicker" in window)) li.append(single(f));
  f.paint = () => {
    const out = page.off.has(extOf(f.name));
    check.checked = f.on && !out;
    check.disabled = !!f.no || out;
    li.classList.toggle("is-out", out || !!f.no);
  };
  f.paint();
  return li;
}

// Where the browser cannot save a folder, it can still save a file.
function single(f) {
  const a = Object.assign(h("a", "c-icon-button", i3("download")), { href: `/api/library/get/file/${encodeURIComponent(f.id)}${f.key ? `?key=${encodeURIComponent(f.key)}` : ""}`, download: f.name });
  a.setAttribute("aria-label", `Download ${f.name}`);
  return a;
}

function moreFiles(folder, page) {
  const from = folder.shown;
  folder.shown = Math.min(folder.files.length, from + AT_ONCE);
  folder.more.before(...folder.files.slice(from, folder.shown).map((f) => fileRow(f, page)));
}

// Adds the rows that are not there yet: folders above files, as Drive has them.
function fill(folder, page) {
  if (!folder.more) {
    const more = Object.assign(h("button", "c-button is-ghost is-s"), { type: "button" });
    more.addEventListener("click", () => {
      moreFiles(folder, page);
      fill(folder, page);
    });
    folder.shown = 0;
    folder.more = h("li", "g3-more", more);
    folder.list.append(folder.more);
  }
  const first = folder.list.querySelector(":scope > .g3-file") || folder.more;
  for (const child of folder.folders) if (!child.row) first.before(folderRow(child, page));
  if (folder.shown < AT_ONCE) moreFiles(folder, page);
  folder.more.hidden = folder.shown >= folder.files.length;
  folder.more.firstChild.textContent = `Show ${files(Math.min(AT_ONCE, folder.files.length - folder.shown))} more`;
}

function folderRow(folder, page) {
  folder.list = h("ul", "g3-kids");
  folder.list.hidden = true;
  folder.list.id = `in-${folder.id}`;
  folder.box = box(`All of ${folder.name}`, (on) => {
    tick(folder, on);
    page.changed();
  });
  folder.say = h("span", "t-caption");
  const open = Object.assign(h("button", "g3-open", i3("chevron-right"), i3("folder"), h("span", "g3-name", folder.name)), { type: "button" });
  open.setAttribute("aria-expanded", "false");
  open.setAttribute("aria-controls", folder.list.id);
  open.addEventListener("click", () => {
    folder.list.hidden = !folder.list.hidden;
    open.setAttribute("aria-expanded", String(!folder.list.hidden));
    if (!folder.list.hidden) paintFolder(folder, page); // choices may have changed while it was closed
  });
  folder.retry = Object.assign(h("button", "c-button is-ghost is-s", i3("retry"), "Try again"), { type: "button", hidden: true });
  folder.retry.addEventListener("click", () => page.readAgain(folder));
  folder.row = h("li", "g3-folder", h("div", "g3-row", folder.box, open, folder.say, folder.retry), folder.list);
  paintFolder(folder, page);
  return folder.row;
}

function words(folder) {
  const { n, all, bytes } = folder.sum || { n: 0, all: 0, bytes: 0 };
  if (folder.state === "failed") return "Couldn’t read this folder";
  if (!all) return folder.state === "done" ? "Nothing to take" : "Reading…";
  return `${n === all ? files(all) : `${n.toLocaleString()} of ${files(all)}`} · ${fmtBytes(bytes)}`;
}

function paintFolder(folder, page) {
  const { n, all } = folder.sum || { n: 0, all: 0 };
  folder.box.checked = all ? n === all : folder.want;
  folder.box.indeterminate = n > 0 && n < all;
  folder.say.textContent = words(folder);
  folder.retry.hidden = folder.state !== "failed";
  if (folder.list.hidden) return;
  fill(folder, page);
  for (const child of folder.folders) paintFolder(child, page);
  for (const f of folder.files) f.paint?.();
}

// `page`: { off, changed(), readAgain(folder) }.
export function drawTree(list, root, page) {
  if (root.list !== list) {
    list.replaceChildren();
    root.list = list;
  }
  fill(root, page);
  for (const child of root.folders) paintFolder(child, page);
  for (const f of root.files) f.paint?.();
}

export function drawTypes(box, types, page) {
  const chips = types.filter((t) => t.n).map((t) => {
    const on = !page.off.has(t.ext);
    const chip = Object.assign(h("button", "c-filter-chip", i3(ICON[t.kind]), h("span", "", t.ext ? t.ext.toUpperCase() : "No ending"), h("span", "g3-count", `${t.n.toLocaleString()} · ${fmtBytes(t.bytes)}`)), { type: "button" });
    chip.setAttribute("aria-pressed", String(on));
    chip.dataset.k = t.ext;
    chip.addEventListener("click", () => page.setType(t.ext, !on));
    return chip;
  });
  const at = box.contains(document.activeElement) ? document.activeElement.dataset.k : null;
  box.replaceChildren(...chips);
  if (at !== null) chips.find((c) => c.dataset.k === at)?.focus();
}

