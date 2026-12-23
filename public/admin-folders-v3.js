import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { folderIdOf } from "./admin-images-data-v3.js";

// Pick a Drive folder: walk down, step back through the path, paste its link,
// take one used lately, or make a new one. One opening can also pick several.

const PATH = "/api/admin/drive/folders";
let here = null; // { id, name }; the top of My Drive cannot be chosen
let above = ""; // the folder one step up
let visit = 0;
let session = 0; // each opening of the dialog
let most = 0; // how many can be picked: 0 is one, and the dialog closes
const basket = new Map();

// ---- Used lately ----

// ponytail: kept in this browser, under the name the old pages use.
const RECENT = "lhdb_recent_folders";
const KEPT = 6;
function recent() {
  try {
    const list = JSON.parse(localStorage.getItem(RECENT) || "[]");
    return Array.isArray(list) ? list.filter((f) => f?.id && f.name) : [];
  } catch {
    return [];
  }
}

function remember(chosen) {
  const ids = chosen.map((f) => f.id);
  try {
    localStorage.setItem(RECENT, JSON.stringify([...chosen, ...recent().filter((f) => !ids.includes(f.id))].slice(0, KEPT)));
  } catch (error) {
    console.warn("folders not remembered", error.message);
  }
}

function recentChip(folder) {
  const chip = h("button", "c-filter-chip", i3("clock"), h("span", "", folder.name));
  chip.type = "button";
  chip.addEventListener("click", () => walk(folder.id));
  return chip;
}

// ---- Rows ----

function button(cls, text, run) {
  const b = h("button", cls, text);
  b.type = "button";
  b.addEventListener("click", () => run(b));
  return b;
}

function toggle(folder, b) {
  if (basket.has(folder.id)) basket.delete(folder.id);
  else if (basket.size < most) basket.set(folder.id, folder);
  else {
    $("folders-err").textContent = `No more folders fit: ${most} at most here.`;
    return;
  }
  $("folders-err").textContent = "";
  mark(b, basket.has(folder.id));
  foot();
}

function mark(b, on) {
  b.textContent = on ? "Added" : "Add";
  b.setAttribute("aria-pressed", on);
}

function row(folder) {
  const open = h("button", "a3-folder t-body-small", i3("folder"), h("span", "", folder.name), i3("chevron-right"));
  open.type = "button";
  open.addEventListener("click", () => walk(folder.id));
  const take = button("c-button is-ghost is-s", "Choose", (b) => {
    if (most) return toggle(folder, b);
    here = folder;
    return $("folders").close("ok");
  });
  take.setAttribute("aria-label", `${most ? "Add" : "Choose"} ${folder.name}`);
  if (most) mark(take, basket.has(folder.id));
  return h("li", "a3-folder-row", open, take);
}

function crumb(folder, i, all) {
  const last = i === all.length - 1;
  const b = h(last ? "span" : "button", "t-caption", folder.name);
  if (last) b.setAttribute("aria-current", "location");
  else {
    b.type = "button";
    b.addEventListener("click", () => walk(folder.id));
  }
  return h("li", "", b);
}

function say(message, again) {
  const kids = [h("p", "a3-empty t-body-small", message)];
  if (again) kids.push(button("c-button is-secondary is-s", "Try again", again));
  $("folders-list").replaceChildren(h("li", "a3-folder-note", ...kids));
}

// What the main button does now: add the picked ones, or take the open folder.
function foot() {
  const ok = $("folders-ok");
  const top = !here || here.id === "root";
  ok.disabled = top && !basket.size;
  ok.hidden = ok.disabled && most > 0; // each row has its own Add
  if (basket.size) ok.textContent = `Add ${basket.size} ${basket.size === 1 ? "folder" : "folders"}`;
  else ok.textContent = top ? "Open a folder to choose it" : `Choose ${here.name}`;
}

async function walk(id) {
  const mine = ++visit;
  $("folders-ok").disabled = $("folders-up").disabled = true;
  $("folders-err").textContent = "";
  say("Loading…");
  try {
    const found = await api(`${PATH}?parent=${encodeURIComponent(id)}`);
    if (mine !== visit) return;
    here = found.breadcrumbs.at(-1);
    above = found.breadcrumbs.at(-2)?.id || "";
    $("folders-up").disabled = !above;
    $("folders-path").replaceChildren(...found.breadcrumbs.map(crumb));
    if (found.folders.length) $("folders-list").replaceChildren(...found.folders.map(row));
    else say("No folders in here.");
    foot();
    if (!$("folders").contains(document.activeElement) || document.activeElement === $("folders")) $("folders-list").focus();
  } catch (error) {
    if (mine !== visit) return;
    foot();
    if (error.status === 400) say(error.message, () => walk("root"));
    else say("Couldn’t read Drive.", () => walk(id));
  }
}

// ---- Typing ----

function pasted(final) {
  const input = $("folders-link");
  const id = folderIdOf(input.value);
  if (id) {
    input.value = "";
    walk(id);
  } else if (final) $("folders-err").textContent = "That is not a link to a Drive folder. Open the folder in Drive and copy its address.";
}
$("folders-paste").addEventListener("submit", (event) => {
  event.preventDefault();
  if ($("folders-link").value.trim()) pasted(true);
});
$("folders-link").addEventListener("paste", () => setTimeout(() => pasted(true)));
$("folders-up").addEventListener("click", () => above && walk(above));

$("folders-new").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = $("folders-name");
  const name = input.value.trim();
  const send = event.submitter;
  if (!name || !here) return input.focus();
  const mine = session;
  if (send) send.disabled = true;
  $("folders-err").textContent = "";
  try {
    const { folder } = await api(PATH, "POST", { name, parentId: here.id });
    if (mine !== session) return; // closed meanwhile, perhaps open again elsewhere
    input.value = "";
    await walk(folder.id);
  } catch {
    if (mine === session) $("folders-err").textContent = "Couldn’t make the folder. Try again.";
  } finally {
    if (send && mine === session) send.disabled = false;
  }
});

// ---- Opening ----

// Resolves to the picked folders, to "auto" for "make one for me", or to null.
function open(automatic, many) {
  const dialog = $("folders");
  session += 1;
  most = many;
  basket.clear();
  here = null;
  $("folders-new").querySelector("[type=submit]").disabled = false;
  $("folders-auto").hidden = !automatic;
  $("folders-err").textContent = $("folders-name").value = $("folders-link").value = "";
  const used = recent();
  $("folders-recent").hidden = !used.length;
  $("folders-recent").replaceChildren(...used.map(recentChip));
  dialog.returnValue = "";
  dialog.showModal();
  walk("root");
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      visit += 1;
      if (dialog.returnValue === "auto") return resolve("auto");
      const chosen = basket.size ? [...basket.values()] : [here].filter(Boolean);
      if (dialog.returnValue !== "ok" || !chosen.length) return resolve(null);
      const plain = chosen.map(({ id, name }) => ({ id, name }));
      remember(plain);
      return resolve(plain);
    }, { once: true });
  });
}

// One folder: { id, name }, with an empty id for "make one for me", or null.
export async function pickFolder({ automatic = false } = {}) {
  const found = await open(automatic, 0);
  return found === "auto" ? { id: "", name: "" } : found && found[0];
}

// Up to `room` folders, or null.
export const pickFolders = (room) => open(false, room);
