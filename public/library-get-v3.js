// Get a shoot (/library/get): reads a shared Drive folder and lets the owner pick from it.
import { api, whenSignedOut } from "./admin-api-v3.js";
import { $ } from "./admin-dom-v3.js";
import { addItems, filesOf, foldersOf, isHere, newFolder, parseLink, picked, plan, startsOff, tally } from "./library-get-data-v3.js";
import { isCopying, openCopy, startCopies } from "./library-get-copy-v3.js";
import { canSave, getHere, isBusy, startManager } from "./library-get-manager-v3.js";
import { openRclone } from "./library-get-rclone-v3.js";
import { marksOf, shootKept } from "./library-get-store-v3.js";
import { drawTree, drawTypes } from "./library-get-tree-v3.js";
import { toast } from "./v3-feedback.js";

const LANES = 4;
const TRIES = 4;
const CHOICES = "arukura-get-types"; // which file types the owner takes, for the next shoot too
const WORDS = {
  link: "This is not a link to a Google Drive folder or file.",
  access: "Google Drive doesn’t show this to your account. Ask the owner to share it with “Anyone with the link”, or with you.",
  disconnected: "Google Drive is disconnected. Connect it again first.",
};

const choices = JSON.parse(localStorage.getItem(CHOICES) || "{}");
const known = new Set(); // types seen in this shoot
let shoot = null; // { link, name, root, seen, single }
let queue = [];
let busy = 0;

const page = {
  off: new Set(),
  changed: () => paint(),
  setType(ext, on) {
    page.off[on ? "delete" : "add"](ext);
    choices[ext] = !on;
    localStorage.setItem(CHOICES, JSON.stringify(choices));
    paint();
  },
  readAgain(folder) {
    folder.state = "waiting";
    queue.push(folder);
    pump();
    paint();
  },
};

// ---- Reading ----

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
async function askDrive(path, tries = TRIES) {
  try {
    return await api(path);
  } catch (error) {
    const passing = !error.status || error.status === 429 || error.status >= 500;
    if (tries < 2 || !passing || error.code === "disconnected") throw error;
    await wait(1000 * 2 ** (TRIES - tries));
    return askDrive(path, tries - 1);
  }
}
const query = (item, more = {}) => new URLSearchParams({ id: item.id, ...(item.key && { key: item.key }), ...more });

// A folder that broke off goes on at the page it had.
async function readFolder(folder, of) {
  folder.state = "reading";
  const { items, next } = await askDrive(`/api/library/get/list?${query(folder, folder.cursor ? { cursor: folder.cursor } : {})}`);
  if (of !== shoot) return;
  queue.push(...addItems(folder, items, of.seen, of.out));
  folder.cursor = next;
  if (next) return readFolder(folder, of);
  folder.state = "done";
}

function pump() {
  while (busy < LANES && queue.length) {
    const folder = queue.shift();
    const of = shoot;
    busy++;
    readFolder(folder, of)
      .catch((error) => {
        console.warn("A folder was not read.", error.message);
        folder.state = "failed";
      })
      .finally(() => {
        busy--;
        pump();
        paint();
      });
  }
}

// ---- The page ----

function learn(types) {
  for (const type of types) {
    if (known.has(type.ext)) continue;
    known.add(type.ext);
    if (startsOff(type, choices)) page.off.add(type.ext);
  }
}

const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
let folders = 0;
function walkWords(sum) {
  const total = sum.types.reduce((n, t) => n + t.n, 0);
  const seen = `${plural(total, "file")} in ${plural(folders, "folder")}`;
  if (busy || queue.length) return `Reading the folders… ${seen} so far`;
  if (shoot.root.state === "failed") return total ? `${seen}, and the rest couldn’t be read. Read it again.` : "Couldn’t read this folder. Read it again.";
  return total ? seen : "This folder is empty.";
}

let drawing = false;
function paint() {
  if (drawing) return;
  drawing = true;
  requestAnimationFrame(() => {
    drawing = false;
    if (shoot) draw();
  });
}

const unreadOf = (root) => [...foldersOf(root)].filter((f) => f.state === "failed").length;

function draw() {
  learn(tally(shoot.root, page.off).types);
  const sum = tally(shoot.root, page.off);
  folders = shoot.seen.size;
  $("walk").textContent = walkWords(sum);
  drawTypes($("types"), sum.types, page);
  $("types-say").textContent = [sum.left && `${plural(sum.left, "file")} left out by type.`, sum.no && `${plural(sum.no, "file")} can’t be downloaded.`].filter(Boolean).join(" ");
  drawTree($("tree"), shoot.root, page);
  $("bar").hidden = !sum.types.length;
  $("chosen").textContent = sum.n ? `${plural(sum.n, "file")} · ${fmtBytes(sum.bytes)}` : "Nothing chosen";
  const reading = !!(busy || queue.length);
  const here = picked(shoot.root, page.off).filter((f) => isHere(f, shoot.marks)).length;
  const unread = unreadOf(shoot.root);
  $("chosen-more").textContent = reading ? "still reading" : [unread && `${plural(unread, "folder")} could not be read`, here && `${here.toLocaleString()} of them you have`].filter(Boolean).join(" · ");
  $("again-box").hidden = reading || !here;
  for (const id of ["rclone", "copy", "download"]) $(id).disabled = !sum.n || reading; // a list made now would miss files
}

async function begin(link, item) {
  const [marks, before] = await Promise.all([marksOf(item.id), shootKept(item.id)]);
  const root = newFolder(item.folder ? item : { id: "", name: item.name });
  queue = item.folder ? [root] : [];
  shoot = { link, name: item.name, root, seen: new Set([item.id]), single: !item.folder, marks, out: new Set(before?.out) };
  if (!item.folder) addItems(root, [item], shoot.seen, shoot.out);
  page.off.clear();
  known.clear();
  $("shoot").hidden = false;
  $("shoot-name").textContent = item.name;
  document.title = `${item.name} · Arukura`;
  pump();
  paint();
}

let opens = 0;
async function openShoot(link) {
  const mine = ++opens; // a slow answer must not replace a later link
  const say = $("link-say");
  const button = $("link-form").querySelector("button");
  say.textContent = "";
  button.disabled = true;
  try {
    const { item } = await askDrive(`/api/library/get/open?${query(link)}`);
    if (mine !== opens) return;
    history.replaceState(null, "", `#${[link.id, link.key].filter(Boolean).join("/")}`); // a reload opens it again
    await begin({ ...link, id: item.id, key: item.key || link.key }, item);
  } catch (error) {
    if (mine === opens) say.textContent = WORDS[error.code] || "Google Drive didn’t answer. Try again.";
  } finally {
    if (mine === opens) button.disabled = false;
  }
}

$("link-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const link = parseLink($("link").value);
  if (link) openShoot(link);
  else $("link-say").textContent = WORDS.link;
});
$("link").addEventListener("paste", () => setTimeout(() => parseLink($("link").value) && $("link-form").requestSubmit()));
$("again").addEventListener("click", () => openShoot(shoot.link));
async function download() {
  if (!canSave) return $("other-box").showModal();
  const { link, name, root } = shoot;
  const out = [...filesOf(root)].filter((f) => !f.on && !f.no).map((f) => f.id);
  try {
    await getHere({ id: root.id || root.files[0].id, link, name, single: shoot.single, unread: unreadOf(root), out, files: plan(root, page.off), again: $("get-again").checked });
    if (shoot) shoot.marks = await marksOf(root.id || root.files[0].id);
    paint();
  } catch (error) {
    console.warn("The download did not start.", error);
    toast("The browser can’t save there. Choose another folder.", { kind: "error" });
  }
}
$("download").addEventListener("click", download);
$("copy").addEventListener("click", () => openCopy({ ...shoot, unread: unreadOf(shoot.root) }, picked(shoot.root, page.off)));
$("rclone").addEventListener("click", () => openRclone({ ...shoot, files: picked(shoot.root, page.off) }));

addEventListener("hashchange", () => location.hash.length > 1 && openHash());

whenSignedOut(() => !isBusy() && !isCopying() && location.replace(`/admin?${new URLSearchParams({ ended: 1, next: location.pathname + location.hash })}`));
function openHash() {
  const [id, key = ""] = location.hash.slice(1).split("/");
  if (!parseLink(id)) return false;
  $("link").value = `https://drive.google.com/drive/folders/${id}${key ? `?resourcekey=${key}` : ""}`;
  openShoot({ id, key });
  return true;
}
startManager();
startCopies();
if (!openHash()) {
  $("link").focus();
  api("/api/library/home").catch((error) => console.warn("Google Drive did not answer.", error.message)); // asks for the sign-in now, not after the link
}
