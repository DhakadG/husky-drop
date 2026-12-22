// "Your profile": the name and photo other people see beside a like, a comment
// or an upload. For guests who signed in with Google. Used by galleries and drops.
import { h, i3 } from "./share-tools-v3.js";
import { paintAvatar, squareJpeg } from "./owner-photo-v3.js";
import { toast } from "./v3-feedback.js";

const send = (body) => fetch("/api/profile", body ? { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : {})
  .then(async (res) => ({ ok: res.ok, status: res.status, ...(await res.json().catch(() => ({}))) }), () => ({ ok: false, status: 0 }));

// null when nobody is signed in or there is no network.
export async function readProfile() {
  const mine = await send();
  return mine.ok && mine.email ? mine : null;
}

export const letter = (name) => (name.trim()[0] || "?").toUpperCase();

function press(cls, label, action, icon) {
  const button = h("button", `c-button ${cls}`, ...(icon ? [i3(icon)] : []), label);
  button.type = "button";
  button.addEventListener("click", action);
  return button;
}

function frame(form, title) {
  const dialog = h("dialog", "c-dialog u3-profile", form);
  dialog.setAttribute("aria-labelledby", title.id);
  // Inside the photo viewer when it is open: it pulls the focus back from anything outside.
  const viewer = document.querySelector(".pswp");
  if (viewer) dialog.dataset.theme = "light"; // like the comments it opens from
  (viewer || document.body).append(dialog);
  for (const type of ["keydown", "wheel", "pointerdown", "click"]) dialog.addEventListener(type, (event) => event.stopPropagation());
  return dialog;
}

// Shows the dialog until it is saved or closed.
function saving(dialog, { form, input, error, save }, chosen) {
  dialog.showModal();
  return new Promise((done) => {
    let saved = null;
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      if (!input.value.trim()) return input.focus();
      const photo = chosen();
      save.disabled = true;
      const answer = await send({ name: input.value.trim(), ...(photo !== undefined && { photo }) });
      save.disabled = false;
      if (!answer.ok) return void (error.textContent = answer.error || "Couldn’t save. Check your connection and try again.");
      saved = answer;
      dialog.close();
    });
    dialog.addEventListener("close", () => {
      dialog.remove();
      done(saved);
    });
  });
}

function parts(mine) {
  const input = Object.assign(h("input", "t-body"), { type: "text", maxLength: 60, autocomplete: "name", value: mine.name });
  const file = Object.assign(h("input"), { type: "file", accept: "image/*", hidden: true });
  file.setAttribute("aria-label", "Photo");
  const face = h("span", "c-avatar u3-face");
  face.setAttribute("aria-hidden", "true");
  const error = h("p", "d3-field-err t-caption");
  error.setAttribute("role", "alert");
  const title = h("h2", "c-dialog__title t-heading", "Your profile");
  title.id = "profile-title";
  return { input, file, face, error, title };
}

// Resolves to the saved profile, or null when it was closed.
export async function editProfile() {
  const mine = await readProfile();
  if (!mine) return toast("Couldn’t load your profile. Try again.", { kind: "error" }), null;
  let photo; // undefined: as it was; "google"; "": none; or a new picture
  const { input, file, face, error, title } = parts(mine);
  const paint = () => {
    const shown = photo === undefined ? mine.photo : photo;
    paintAvatar(face, shown === "google" ? "G" : letter(input.value || mine.name), shown === "google" ? "" : shown);
    remove.hidden = !shown;
    google.hidden = !mine.google || photo === "google";
  };
  const choose = (next) => {
    photo = next;
    error.textContent = "";
    paint();
  };
  const upload = press("is-secondary is-s", "Upload photo", () => file.click(), "upload");
  const google = press("is-ghost is-s", "Use Google photo", () => choose("google"), "user");
  const remove = press("is-ghost is-s", "Remove", () => choose(""), "trash");
  file.addEventListener("change", async () => {
    const next = file.files[0] && (await squareJpeg(file.files[0]).catch(() => null));
    if (next) choose(next);
    else if (file.files[0]) error.textContent = "This browser can’t read that picture. Try a JPEG or PNG.";
    file.value = "";
  });
  input.addEventListener("input", paint);
  const save = h("button", "c-button is-primary", "Save");
  save.type = "submit";
  const form = h("form", "u3-form", title, h("p", "c-dialog__body t-body-small", "Shown beside your likes, comments and uploads."),
    h("div", "u3-photo", face, h("div", "u3-photo-acts", upload, google, remove), file),
    h("label", "d3-field", h("span", "t-label", "Name"), h("span", "d3-input", i3("user"), input)),
    h("p", "t-caption u3-mail", `Signed in as ${mine.email}. Only the owner sees this address.`), error,
    h("div", "c-dialog__actions", press("is-secondary", "Cancel", () => dialog.close()), save));
  form.noValidate = true;
  const dialog = frame(form, title);
  paint();
  return saving(dialog, { form, input, error, save }, () => photo);
}
