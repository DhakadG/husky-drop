import { ask } from "./admin-actions-v3.js";
import { h, i3 } from "./admin-dom-v3.js";
import { pickFolders } from "./admin-folders-v3.js";
import { blankShare, fromShare, shareBody, shareProblems } from "./admin-form-data-v3.js";
import { guestCard, makeForm } from "./admin-forms-v3.js";

// The share form: New share, and the Settings tab of a share.

const MAX_FOLDERS = 10; // the server's limit
const chosen = (form) => JSON.parse(form.elements.folders.value || "[]");

// A share can show several folders. The list is kept as JSON in a hidden field,
// so reading, drafts and the changed check work as for any other field.
function folders(ui, { form, changed }) {
  const add = h("button", "c-button is-secondary is-s", i3("plus"), "Add folders");
  add.type = "button";
  add.id = "s-folders";
  add.setAttribute("aria-describedby", "s-folders-err");
  const err = h("p", "a3-err t-caption");
  err.id = "s-folders-err";
  const box = h("div", "d3-field a3-folder-field", h("span", "t-label", "Drive folders"), h("ul", "a3-folder-list"), add, err, Object.assign(h("input"), { type: "hidden", name: "folders" }));
  box.dataset.field = "folders";
  const set = (list) => {
    form().elements.folders.value = JSON.stringify(list);
    changed();
  };
  add.addEventListener("click", async () => {
    const picked = await pickFolders(MAX_FOLDERS - chosen(form()).length);
    const list = chosen(form());
    if (picked) set([...list, ...picked.filter((p) => !list.some((f) => f.id === p.id))]);
  });
  box.addEventListener("click", (event) => {
    const gone = event.target.closest("[data-id]");
    if (!gone) return;
    set(chosen(form()).filter((f) => f.id !== gone.dataset.id));
    add.focus();
  });
  return box;
}

function folderRow({ id, name }) {
  const remove = h("button", "c-icon-button is-s", i3("close"));
  remove.type = "button";
  remove.dataset.id = id;
  remove.setAttribute("aria-label", `Remove ${name}`);
  return h("li", "", i3("folder"), h("span", "t-body", name), remove);
}

function sections(ui, tools) {
  const { text, toggle, url, colour } = ui;
  return [
    ["basics", "Basics", "file-text", [text("label", "Title", { maxLength: 80, placeholder: "What is in the gallery?" }), folders(ui, tools), ui.closes("share")]],
    ["access", "Access", "lock", [ui.access("Who can open the share"), toggle("both", "Ask for a password too", { icon: "key" }), ui.password()]],
    ["privacy", "Guests", "users", [
      toggle("allowZip", "Allow ZIP downloads", { icon: "download", hint: "Guests can save the gallery, or a selection, as one ZIP. Single files can always be saved." }),
      toggle("likes", "Likes and favourites", { icon: "heart", hint: "Guests can heart photos; you see their picks." }),
      toggle("comments", "Comments", { icon: "message", hint: "Guests add their name to comment. You can hide or delete." }),
      toggle("showLocation", "Show photo location", { icon: "map-pin", hint: "In a photo’s info panel. Originals that guests save still contain it." }),
      toggle("emailOnFirst", "Email me on first view", { icon: "mail", hint: "Once per guest who signs in with Google." })]],
    ["look", "Appearance", "image", [h("div", "a3-grid", url("logoUrl", "Logo address", "image"), url("backgroundUrl", "Background image address", "wallpaper"), colour("accentColor", "Accent colour"), colour("backgroundColor", "Background colour"))]],
    ["advanced", "Advanced", "sliders", [ui.slug(),
      ui.select("schedule", "Read the whole folder again", [["", "Default"], ["daily", "Every day"], ["weekly", "Every week"], ["monthly", "Every month"]], { icon: "refresh", hint: "Changes in Drive are usually picked up sooner." }),
      toggle("drive", "Open Google Drive instead of a gallery", { icon: "drive", hint: "Guests go to the folder itself." })]],
  ];
}

const GUEST = { anyone: ["The photos are ready", "Open gallery"], pin: ["This gallery is locked", "Unlock gallery"], google: ["Sign in to see the photos", "Continue with Google"] };

let defaults = {}; // from the settings, once they are known
export const setShareDefaults = (next) => (defaults = next);

export const shareForm = makeForm({
  id: "share-form", prefix: "s", word: "share", base: "/api/admin/shares", newOnly: ["slug"],
  sections, blank: () => ({ ...blankShare(), ...defaults }), from: fromShare, problems: shareProblems, toBody: shareBody,
  paint(v, { form, show }) {
    const list = chosen(form);
    form.querySelector(".a3-folder-list").replaceChildren(...list.map(folderRow));
    form.querySelector("#s-folders").hidden = list.length >= MAX_FOLDERS;
    for (const name of ["allowZip", "likes", "comments", "showLocation", "schedule"]) show(name, !v.drive);
  },
  guest(v, name) {
    const [title, action] = GUEST[v.access];
    return guestCard({ name: name || v.label || "?", label: v.label, title, action, locked: v.access === "pin", caption: name ? `${name} is sharing photos` : "Sharing photos" });
  },
  // Drive itself knows nothing of the password or the sign-in.
  agree(body, v) {
    if (!v.drive || !(body.mode || body.folders)) return true;
    return ask({ title: "Open the folder to everyone?", body: "Google Drive will let anyone who has the folder’s address see its files. A password or sign-in only protects this link, not the folder.", ok: "Open the folder" });
  },
});
