import { ask } from "./admin-actions-v3.js";
import { api } from "./admin-api-v3.js";
import { $ } from "./admin-dom-v3.js";
import { openPhotos } from "./admin-photos-v3.js";
import { forget } from "./library-saved-v3.js";
import { setShareDefaults } from "./admin-share-form-v3.js";
import { paintAvatar, squareJpeg } from "./owner-photo-v3.js";
import { toast } from "./v3-feedback.js";

// System, Settings (/admin/settings?ui=3): what guests see of the owner, and how new shares start.

const form = $("settings-form");
const TEXT = ["name", "contact"];
const FLAGS = ["allowZip", "showLocation", "dark", "newBadges", "albumMail"];
let saved = null;
let photo = ""; // a new picture that is not saved yet
let photoAt = 0;
let trouble = false;
let busy = false;
let savedAt = 0;
let reads = 0; // only the last request of each kind counts
let picks = 0;
let picking = false; // a photo is being read
let shell = { state: null, redraw: () => {} };

// ponytail: KV may serve the old record for a minute after a save, so the answer to
// the save counts until then. A page reloaded inside that minute can still show the old one.
const recent = () => Date.now() - savedAt < 75_000;
export function keepSaved(overview) {
  if (saved && recent()) Object.assign(overview, { ownerName: saved.name, settings: saved });
  return overview;
}

const read = () => ({ ...Object.fromEntries(TEXT.map((k) => [k, form.elements[k].value.trim()])), ...Object.fromEntries(FLAGS.map((k) => [k, form.elements[k].checked])), photoAt });
const shown = (s) => ({ ...s, contact: s.contact.replace(/^mailto:/, "") });
const dirty = () => !!saved && (!!photo || Object.entries(read()).some(([k, v]) => v !== shown(saved)[k]));

// The same record steers the look of the admin and new share forms.
export function applySettings(s) {
  setShareDefaults({ allowZip: s.allowZip, showLocation: s.showLocation });
  try {
    localStorage.setItem("a3-dark", s.dark ? "1" : "0");
  } catch (error) {
    console.warn("The dark choice lasts until this page closes.", error);
  }
  dispatchEvent(new Event("a3-theme"));
}

function fill(next) {
  saved = next;
  photo = "";
  photoAt = next.photoAt;
  for (const k of TEXT) form.elements[k].value = shown(next)[k];
  for (const k of FLAGS) form.elements[k].checked = next[k];
}

export function openSettings(state, redraw) {
  shell = { state, redraw };
  openPhotos();
  if (!saved || !recent()) void loadSettings();
}

async function loadSettings() {
  const mine = ++reads;
  try {
    const next = await api("/api/admin/settings");
    if (mine !== reads) return;
    trouble = false;
    if (!dirty() && !busy) fill(next); // typed text wins over a refresh
  } catch {
    if (mine !== reads) return;
    trouble = true;
  }
  renderSettings();
}

export function renderSettings(state) {
  if (state) $("settings-drive").hidden = !state.driveDown;
  $("settings-loading").hidden = !!saved || trouble;
  $("settings-none").hidden = !!saved || !trouble;
  form.hidden = !saved;
  if (!saved) return;
  const name = form.elements.name.value.trim();
  paintAvatar($("settings-photo"), (name || "?").charAt(0).toUpperCase(), photo || (photoAt && `/api/owner/photo?v=${photoAt}`));
  $("settings-photo-off").hidden = !photo && !photoAt;
  $("settings-contact-hint").textContent = `Shown on expired and paused pages as “Message ${name || "the owner"}”.`;
  $("settings-save").disabled = busy || picking || !dirty();
}

function wrong(text = "") {
  $("settings-contact-err").textContent = text;
  form.elements.contact.toggleAttribute("aria-invalid", !!text);
  if (text) form.elements.contact.focus();
}

async function pick(file) {
  if (!file) return;
  const mine = ++picks;
  picking = true;
  renderSettings();
  try {
    const picture = await squareJpeg(file);
    if (mine !== picks) return;
    photo = picture;
  } catch {
    if (mine === picks) toast("This browser can’t read that picture. Try a JPEG or PNG.", { kind: "error" });
  }
  if (mine === picks) picking = false;
  renderSettings();
}

async function save() {
  wrong();
  busy = true;
  form.inert = true; // what is typed during a save would be lost
  renderSettings();
  try {
    const next = await api("/api/admin/settings", "PUT", { ...read(), ...(photo && { photo }) });
    reads++; // an answer still on its way is older than this one
    fill(next);
    applySettings(next);
    savedAt = Date.now();
    if (shell.state?.overview) keepSaved(shell.state.overview);
    toast("Saved. Guests see it within about a minute.");
  } catch (error) {
    if (error.status === 400 && /contact/.test(error.message)) setTimeout(() => wrong("Use an email address or a link that starts with https://."));
    else toast(error.status === 400 ? `Not saved: ${error.message}` : "Couldn’t save. What you typed is still here.", { kind: "error" });
  }
  busy = false;
  form.inert = false;
  renderSettings();
  shell.redraw();
}

async function signOutEverywhere(button) {
  const body = `Every browser and phone where you are signed in as the owner must sign in again, this one too. It takes up to two minutes. The admin token stays the same, and guests notice nothing.${dirty() ? " What you changed here and did not save is lost." : ""}`;
  if (!(await ask({ title: "Sign out everywhere?", body, ok: "Sign out everywhere" }))) return;
  button.disabled = true;
  try {
    await api("/api/admin/sign-out-everywhere", "POST");
    forget();
    saved = null; // the question already said that unsaved changes are lost
    location.reload();
  } catch (error) {
    button.disabled = false;
    if (error.status !== 401) toast("Couldn’t sign out everywhere. Try again.", { kind: "error" });
  }
}
$("settings-out").addEventListener("click", (event) => void signOutEverywhere(event.currentTarget));

form.addEventListener("submit", (event) => {
  event.preventDefault();
  if (dirty() && !busy && !picking) void save();
});
form.addEventListener("input", (event) => {
  if (event.target.name === "contact") wrong();
  renderSettings();
});
$("settings-photo-pick").addEventListener("click", () => $("settings-file").click());
$("settings-file").addEventListener("change", (event) => {
  void pick(event.target.files[0]);
  event.target.value = "";
});
$("settings-photo-off").addEventListener("click", () => {
  picks++;
  picking = false;
  photo = "";
  photoAt = 0;
  renderSettings();
});
$("settings-retry").addEventListener("click", () => void loadSettings());
addEventListener("beforeunload", (event) => dirty() && event.preventDefault());
