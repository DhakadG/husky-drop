import { pickFolder } from "./admin-folders-v3.js";
import { blank, fromLink, problems, toBody } from "./admin-form-data-v3.js";
import { guestCard, makeForm } from "./admin-forms-v3.js";
import { h, i3 } from "./admin-dom-v3.js";

// The drop form: New drop, and the Settings tab of a drop.

function folder(ui, { form, link, changed }) {
  const open = ui.control("button", "folder", { type: "button" });
  open.append(h("span", "", ""));
  const box = ui.field("Drive folder", open, { icon: "drive", after: [i3("chevron-right")] });
  box.append(...["folderId", "folderName"].map((name) => Object.assign(h("input"), { type: "hidden", name })));
  open.addEventListener("click", async () => {
    const picked = await pickFolder({ automatic: !link() });
    if (!picked) return;
    form().elements.folderId.value = picked.id;
    form().elements.folderName.value = picked.name;
    changed();
  });
  return box;
}

const SPEEDS = [["auto", "Automatic"], ["steady", "Steady, for weak connections"], ["balanced", "Balanced"], ["fast", "Fast"], ["maximum", "Maximum"], ["custom", "As set now"]];

function sections(ui, tools) {
  const { text, toggle, url, colour } = ui;
  const number = (name, label, icon, unit, hint) => text(name, label, { type: "number", min: "0", step: "any", inputMode: "decimal", placeholder: "No limit" }, { icon, hint, after: unit ? [h("span", "a3-suffix t-body-small", unit)] : [] });
  return [
    ["basics", "Basics", "file-text", [text("label", "Title", { maxLength: 80, placeholder: "What are guests sending?" }), folder(ui, tools), ui.closes("drop")]],
    ["access", "Access", "lock", [ui.access("Who can open the drop"), toggle("both", "Ask for a password too", { icon: "key" }), ui.password()]],
    ["limits", "Limits", "hourglass", [number("total", "Total size", "drive", "GB", "The drop pauses at this size. Files already sent stay."), number("file", "Biggest single file", "file", "GB"), number("maxFiles", "Number of files", "hash"), number("maxSessions", "Number of visits that send files", "users")]],
    ["look", "Appearance", "image", [text("welcome", "Message to guests", { maxLength: 180, placeholder: "Send the full-resolution photos and videos here." }),
      h("details", "a3-more-fields", h("summary", "t-label", "Logo, colours and promotion", i3("chevron-down")), h("div", "a3-grid", url("logoUrl", "Logo address", "image"), url("backgroundUrl", "Background image address", "wallpaper"), colour("accentColor", "Accent colour"), colour("backgroundColor", "Background colour"), text("promoTitle", "Promotion title", { maxLength: 80 }), text("promoText", "Promotion text", { maxLength: 180 }), text("ctaLabel", "Button label", { maxLength: 40 }), url("ctaUrl", "Button address", "external"), url("videoUrl", "YouTube or Vimeo address", "video")))]],
    ["notify", "Notifications", "mail", [toggle("finish", "E-mail me when someone finishes sending", { icon: "check-circle" }), toggle("start", "E-mail me when someone starts sending", { icon: "upload" })]],
    ["advanced", "Advanced", "sliders", [ui.slug(), ui.select("speed", "Upload speed", SPEEDS, { icon: "gauge", hint: "How many files a guest sends at once." }), toggle("perUploaderFolders", "Make a folder for each guest", { icon: "folder-plus" }), toggle("createShare", "Also make a gallery link for this folder", { icon: "images" })]],
  ];
}

const GUEST = { anyone: ["Send your photos", "Choose files"], pin: ["This drop is locked", "Unlock drop"], google: ["Sign in to send files", "Continue with Google"] };

export const dropForm = makeForm({
  id: "drop-form", prefix: "f", word: "drop", base: "/api/admin/links", newOnly: ["slug", "createShare"],
  sections, blank, from: fromLink, problems, toBody,
  paint(v, { form, link }) {
    form.elements.folder.firstChild.textContent = v.folderName || (v.folderId ? "Drive folder" : link ? "Being made" : "New folder named after the drop");
    form.elements.speed.querySelector("[value=custom]").hidden = !link || fromLink(link).speed !== "custom";
  },
  guest(v, name) {
    const [title, action] = GUEST[v.access];
    return guestCard({ look: "is-station", name: name || v.label || "?", label: v.label, title, action, locked: v.access === "pin", caption: name ? `${name} is collecting photos` : "Collecting photos" });
  },
});
