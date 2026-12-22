import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { pickFolder } from "./admin-folders-v3.js";
import { MAX_DAYS, blank, dayValue, fromLink, problems, toBody } from "./admin-form-data-v3.js";
import { initials } from "./admin-home-v3.js";
import { toast } from "./v3-feedback.js";

// The drop form. One form serves both the New drop page and the Settings tab
// of a drop; mountForm() moves it and fills it.

const DRAFT = "a3-draft";
let link = null; // the drop being changed, null for a new one
let owner = () => ""; // known once the overview has loaded
let saved = null; // told about a finished save
let jumped = 0; // the last parts cannot scroll to the top, so a click wins over the scroll position
let start = null; // the values the form opened with

// ---- Building ----

function control(tag, name, attrs = {}) {
  const el = h(tag, "t-body");
  Object.assign(el, { id: `f-${name}`, name, ...attrs });
  el.setAttribute("aria-describedby", `f-${name}-err f-${name}-hint`);
  return el;
}

function field(label, el, { icon, hint = "", after = [] } = {}) {
  const title = h("label", "t-label", label);
  title.htmlFor = el.id;
  const err = h("p", "a3-err t-caption");
  err.id = `${el.id}-err`;
  const note = h("p", "a3-hint t-caption", hint);
  note.id = `${el.id}-hint`;
  const box = h("div", "d3-field", title, h("div", "d3-input", ...(icon ? [i3(icon)] : []), el, ...after), err, note);
  box.dataset.field = el.name;
  return box;
}

const text = (name, label, attrs, more) => field(label, control("input", name, { type: "text", autocomplete: "off", ...attrs }), more);
const number = (name, label, unit, hint) => text(name, label, { type: "number", min: "0", step: "any", inputMode: "decimal", placeholder: "No limit" }, { hint, after: unit ? [h("span", "a3-suffix t-body-small", unit)] : [] });

function toggle(name, label) {
  const input = Object.assign(h("input"), { type: "checkbox", name, id: `f-${name}` });
  input.setAttribute("role", "switch");
  const row = h("label", "a3-switch t-body-small", h("span", "", label), h("span", "c-switch", input, h("span", "c-switch-track")));
  row.dataset.field = name;
  return row;
}

function access() {
  const option = ([value, icon, label, rest = ""]) => h("label", "", Object.assign(h("input"), { type: "radio", name: "access", value }), i3(icon), h("span", "", label, h("span", "a3-rest", rest)));
  const set = h("fieldset", "a3-seg a3-access", h("legend", "a3-sr", "Who can open the drop"), ...[["anyone", "globe", "Anyone"], ["pin", "key", "Password"], ["google", "user", "Google", " sign-in"]].map(option));
  return set;
}

function password() {
  const eye = h("button", "d3-eye", i3("eye"));
  eye.type = "button";
  eye.setAttribute("aria-label", "Show the password");
  eye.setAttribute("aria-pressed", "false");
  const box = text("pin", "Password", { type: "password", autocomplete: "new-password", maxLength: 80 }, { icon: "key", hint: "Guests type this once per device.", after: [eye] });
  eye.addEventListener("click", () => {
    const input = $("f-pin");
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    eye.setAttribute("aria-pressed", show);
    eye.replaceChildren(i3(show ? "eye-off" : "eye"));
  });
  return box;
}

function folder() {
  const open = control("button", "folder", { type: "button" });
  open.append(h("span", "", ""));
  const box = field("Drive folder", open, { icon: "drive", after: [i3("chevron-right")] });
  box.append(...["folderId", "folderName"].map((name) => Object.assign(h("input"), { type: "hidden", name })));
  open.addEventListener("click", async () => {
    const picked = await pickFolder({ automatic: !link });
    if (!picked) return;
    form.elements.folderId.value = picked.id;
    form.elements.folderName.value = picked.name;
    changed();
  });
  return box;
}

function speed() {
  const select = control("select", "speed");
  for (const [value, label] of [["auto", "Automatic"], ["steady", "Steady, for weak connections"], ["balanced", "Balanced"], ["fast", "Fast"], ["maximum", "Maximum"], ["custom", "As set now"]]) select.append(Object.assign(h("option", "", label), { value }));
  return field("Upload speed", select, { hint: "How many files a guest sends at once." });
}

const url = (name, label) => text(name, label, { type: "url", placeholder: "https://" });
const colour = (name, label) => text(name, label, { type: "color" });

const SECTIONS = [
  ["basics", "Basics", "file-text", () => [text("label", "Title", { maxLength: 80, placeholder: "What are guests sending?" }), folder(), text("closes", "Closes on", { type: "date" }, { icon: "calendar", hint: `Open through this day, at most ${MAX_DAYS} days ahead. Leave it empty to keep the drop open.` })]],
  ["access", "Access", "lock", () => [access(), toggle("both", "Ask for a password too"), password()]],
  ["limits", "Limits", "hourglass", () => [number("total", "Total size", "GB", "The drop pauses at this size. Files already sent stay."), number("file", "Biggest single file", "GB"), number("maxFiles", "Number of files"), number("maxSessions", "Number of visits that send files")]],
  ["look", "Appearance", "image", () => [text("welcome", "Message to guests", { maxLength: 180, placeholder: "Send the full-resolution photos and videos here." }),
    h("details", "a3-more-fields", h("summary", "t-label", "Logo, colours and promotion", i3("chevron-down")), h("div", "a3-grid", url("logoUrl", "Logo address"), url("backgroundUrl", "Background image address"), colour("accentColor", "Accent colour"), colour("backgroundColor", "Background colour"), text("promoTitle", "Promotion title", { maxLength: 80 }), text("promoText", "Promotion text", { maxLength: 180 }), text("ctaLabel", "Button label", { maxLength: 40 }), url("ctaUrl", "Button address"), url("videoUrl", "YouTube or Vimeo address")))]],
  ["notify", "Notifications", "mail", () => [toggle("finish", "E-mail me when someone finishes sending"), toggle("start", "E-mail me when someone starts sending")]],
  ["advanced", "Advanced", "sliders", () => [text("slug", "Link address", { maxLength: 60, placeholder: "Made for you if empty" }, { hint: "The last part of the link. It can’t be changed later." }), speed(), toggle("perUploaderFolders", "Make a folder for each guest"), toggle("createShare", "Also make a gallery link for this folder")]],
];

const nav = h("nav", "a3-form-nav");
nav.setAttribute("aria-label", "Parts of the form");
const alertBox = h("div", "a3-form-alert");
const save = h("button", "c-button is-primary", i3("check"), h("span", "", "Save changes"));
const form = h("form", "a3-form", nav, h("div", "a3-form-main", alertBox, ...SECTIONS.map(([id, title, , build]) => {
  const box = h("section", "a3-panel a3-form-part", h("h2", "t-heading", title), ...build());
  box.id = `part-${id}`;
  return box;
}), h("div", "a3-form-foot", save)), h("aside", "a3-guest"));
form.id = "drop-form";
form.noValidate = true;
for (const [id, title, icon] of SECTIONS) {
  const jump = h("button", "", i3(icon), h("span", "", title), h("i", "a3-dot"));
  jump.type = "button";
  jump.dataset.part = id;
  jump.addEventListener("click", () => {
    $(`part-${id}`).scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    current(id);
    jumped = Date.now();
  });
  nav.append(jump);
}

// ---- Values ----

function read() {
  const out = {};
  for (const [k, v] of Object.entries(blank())) out[k] = typeof v === "boolean" ? form.elements[k].checked : form.elements[k].value;
  return out;
}

function fill(values) {
  for (const [k, v] of Object.entries(values)) {
    if (typeof v === "boolean") form.elements[k].checked = v;
    else form.elements[k].value = v;
  }
}

const same = (a, b) => JSON.stringify({ ...a, pin: "" }) === JSON.stringify({ ...b, pin: "" });

// What was typed survives a sign-in, which reloads the page. The password is never stored.
// A browser that blocks storage loses only the draft; the form still works.
function stored(use) {
  try {
    return use(sessionStorage);
  } catch (error) {
    console.warn("no draft", error.message);
    return null;
  }
}
const draft = () => stored((box) => JSON.parse(box.getItem(DRAFT)));
export const hasDraft = () => draft()?.slug === "";
export const dropDraft = () => stored((box) => box.removeItem(DRAFT));

function keep(values) {
  if (same(values, start)) dropDraft();
  else stored((box) => box.setItem(DRAFT, JSON.stringify({ slug: link?.slug || "", values: { ...values, pin: "" } })));
}

// ---- Painting ----

function current(id) {
  for (const b of nav.children) b.toggleAttribute("aria-current", b.dataset.part === id);
}

function note(kind, icon, message, action, run) {
  const kids = [i3(icon, "c-notice__icon"), h("span", "c-notice__text", message)];
  if (action) {
    const b = h("button", "c-notice__action", action);
    b.type = "button";
    b.addEventListener("click", run);
    kids.push(b);
  }
  const box = h("div", `c-notice is-${kind}`, ...kids);
  box.setAttribute("role", kind === "err" ? "alert" : "status");
  alertBox.replaceChildren(box);
}

function showProblems(found) {
  for (const box of form.querySelectorAll("[data-field]")) {
    const err = box.querySelector(".a3-err");
    if (!err) continue;
    const message = found[box.dataset.field] || "";
    err.replaceChildren(...(message ? [i3("alert"), message] : []));
    box.classList.toggle("is-wrong", !!message);
    $(`f-${box.dataset.field}`).setAttribute("aria-invalid", !!message);
  }
  for (const b of nav.children) b.classList.toggle("is-wrong", !!$(`part-${b.dataset.part}`).querySelector(".is-wrong"));
  const first = form.querySelector(".is-wrong[data-field]");
  if (!first) return;
  first.closest("details")?.setAttribute("open", "");
  $(`f-${first.dataset.field}`).focus();
}

const GUEST = { anyone: ["Send your photos", "Choose files"], pin: ["This drop is locked", "Unlock drop"], google: ["Sign in to send files", "Continue with Google"] };
function guest(v) {
  const name = owner();
  const [title, action] = GUEST[v.access];
  const box = h("div", "a3-guest-card", h("div", "a3-guest-owner", h("span", "c-avatar", initials(name || v.label || "?").charAt(0)), h("span", "", h("b", "t-label", v.label.trim() || "Your title"), h("span", "t-caption", name ? `${name} is collecting photos` : "Collecting photos"))),
    h("b", "t-heading", title), ...(v.access === "pin" ? [h("i", "a3-guest-input")] : []), h("i", "a3-guest-button t-label", action));
  box.setAttribute("aria-hidden", "true");
  form.lastElementChild.replaceChildren(h("p", "t-caption", "Guests see"), box);
}

function paint(v) {
  form.querySelector("[data-field=both]").hidden = v.access !== "google";
  form.querySelector("[data-field=pin]").hidden = v.access === "anyone" || (v.access === "google" && !v.both);
  $("f-pin").placeholder = link?.hasPin ? "Leave empty to keep the current one" : "";
  $("f-folder").firstChild.textContent = v.folderName || (v.folderId ? "Drive folder" : link ? "Being made" : "New folder named after the drop");
  guest(v);
}

export const repaint = () => paint(read());

function changed() {
  const v = read();
  paint(v);
  keep(v);
}

// ---- Opening and saving ----

export function mountForm(slot, options) {
  ({ link = null, owner, saved } = options);
  slot.append(form);
  form.classList.toggle("is-edit", !!link);
  for (const name of ["slug", "createShare"]) form.querySelector(`[data-field=${name}]`).hidden = !!link;
  save.lastChild.textContent = link ? "Save changes" : "Create drop link";
  start = link ? fromLink(link) : blank();
  form.elements.speed.querySelector("[value=custom]").hidden = start.speed !== "custom";
  Object.assign($("f-closes"), { min: dayValue(Date.now()), max: dayValue(Date.now() + MAX_DAYS * 86400_000) });
  const old = draft();
  const mine = old?.slug === (link?.slug || "");
  showProblems({});
  alertBox.replaceChildren();
  fill(start);
  start = read();
  if (mine) fill(old.values);
  if (mine) note("neutral", "info", "What you typed earlier is still here. A password has to be typed again.", "Start over", () => { dropDraft(); mountForm(slot, options); });
  current("basics");
  repaint();
}

const busy = (on) => {
  for (const b of document.querySelectorAll('#drop-form [type=submit], [form="drop-form"]')) b.disabled = on;
};

async function submit() {
  const v = read();
  const wrong = problems(v, link);
  showProblems(wrong);
  if (Object.keys(wrong).length) return;
  const body = toBody(v, link, link && start);
  if (!Object.keys(body).length) return toast("Nothing was changed.");
  alertBox.replaceChildren();
  busy(true);
  try {
    const answer = link ? await api(`/api/admin/links/${encodeURIComponent(link.slug)}`, "PATCH", body) : await api("/api/admin/links", "POST", body);
    dropDraft();
    saved(answer, v);
  } catch (error) {
    if (error.status === 409) showProblems({ slug: "Another drop already uses this address." });
    else {
      note("err", "alert", error.status === 400 ? `Not saved: ${error.message}.` : "Couldn’t save. What you typed is still here.");
      alertBox.scrollIntoView({ block: "center" });
    }
  } finally {
    busy(false);
  }
}

// The part at the top of the window is the current one.
const watch = new IntersectionObserver((seen) => {
  const top = seen.filter((x) => x.isIntersecting).at(-1);
  if (top && Date.now() - jumped > 1000) current(top.target.id.slice(5));
}, { rootMargin: "-104px 0px -70% 0px" });
for (const part of form.querySelectorAll(".a3-form-part")) watch.observe(part);

form.addEventListener("submit", (event) => {
  event.preventDefault();
  submit().catch(() => {});
});
form.addEventListener("input", changed);
form.addEventListener("focusin", (event) => {
  const part = event.target.closest(".a3-form-part");
  if (part) current(part.id.slice(5));
});
