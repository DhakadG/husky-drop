import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";

// Pick a Drive folder: walk down, step back through the path, or make a new one.
// Resolves to { id, name }, to an empty id for "make one for me", or to null.

const PATH = "/api/admin/drive/folders";
let here = null; // { id, name }; the top of My Drive cannot be chosen
let visit = 0;
let session = 0; // each opening of the dialog

function row(folder) {
  const b = h("button", "a3-folder t-body-small", i3("folder"), h("span", "", folder.name), i3("chevron-right"));
  b.type = "button";
  b.addEventListener("click", () => walk(folder.id));
  return h("li", "", b);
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
  if (again) {
    const b = h("button", "c-button is-secondary is-s", "Try again");
    b.type = "button";
    b.addEventListener("click", again);
    kids.push(b);
  }
  $("folders-list").replaceChildren(h("li", "a3-folder-note", ...kids));
}

async function walk(id) {
  const mine = ++visit;
  $("folders-ok").disabled = true;
  say("Loading…");
  try {
    const found = await api(`${PATH}?parent=${encodeURIComponent(id)}`);
    if (mine !== visit) return;
    here = found.breadcrumbs.at(-1);
    $("folders-path").replaceChildren(...found.breadcrumbs.map(crumb));
    if (found.folders.length) $("folders-list").replaceChildren(...found.folders.map(row));
    else say("No folders in here.");
    $("folders-ok").disabled = here.id === "root";
    if (!$("folders").contains(document.activeElement) || document.activeElement === $("folders")) $("folders-list").focus();
    $("folders-ok").textContent = here.id === "root" ? "Open a folder to choose it" : `Choose ${here.name}`;
  } catch {
    if (mine === visit) say("Couldn’t read Drive.", () => walk(id));
  }
}

$("folders-new").addEventListener("submit", async (event) => {
  event.preventDefault();
  const input = $("folders-name");
  const name = input.value.trim();
  const button = event.submitter;
  if (!name || !here) return input.focus();
  const mine = session;
  if (button) button.disabled = true;
  $("folders-err").textContent = "";
  try {
    const { folder } = await api(PATH, "POST", { name, parentId: here.id });
    if (mine !== session) return; // closed meanwhile, perhaps open again elsewhere
    input.value = "";
    await walk(folder.id);
  } catch {
    if (mine === session) $("folders-err").textContent = "Couldn’t make the folder. Try again.";
  } finally {
    if (button && mine === session) button.disabled = false;
  }
});

export function pickFolder({ automatic = false } = {}) {
  const dialog = $("folders");
  session += 1;
  $("folders-new").querySelector("[type=submit]").disabled = false;
  here = null;
  $("folders-auto").hidden = !automatic;
  $("folders-err").textContent = $("folders-name").value = "";
  dialog.returnValue = "";
  dialog.showModal();
  walk("root").catch(() => {});
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => {
      visit += 1;
      if (dialog.returnValue === "auto") resolve({ id: "", name: "" });
      else resolve(dialog.returnValue === "ok" && here ? { id: here.id, name: here.name } : null);
    }, { once: true });
  });
}
