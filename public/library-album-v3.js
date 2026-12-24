// Sharing picked photos as an album: Drive gets a folder of shortcuts, and a
// share link opens it. The photos stay where they are.
import { api } from "./admin-api-v3.js";
import { $ } from "./admin-dom-v3.js";
import { count, filesOf, isVideo } from "./library-data-v3.js";
import { DAYS_OPEN } from "./admin-form-data-v3.js";
import { drawQr, qrReady } from "./qr-v3.js";
import { toast } from "./v3-feedback.js";

const ADD_AT_ONCE = 20; // as in src/share-album.js
const MAX = 1000;
let photos = [];
let pin = "";
let made = null; // { folder, left }: a second try goes on where the first one stopped
let finished = () => {};

// Six digits, each equally likely.
export function newPin(random = (n) => crypto.getRandomValues(new Uint32Array(n))) {
  const [value] = random(1);
  return value < 4_294_000_000 ? String(value % 1_000_000).padStart(6, "0") : newPin(random);
}

export function albumShare({ name, folder, access, pin: code, hide, closes }, now = Date.now()) {
  return { label: name, folders: [folder], mode: "gallery", requireAuth: access === "google", showLocation: !hide, expiresAt: closes ? now + DAYS_OPEN * 86400_000 : null, ...(access === "pin" && { pin: code }) };
}

export function openAlbum(files, onDone) {
  if (filesOf(files).length > MAX) return toast(`An album holds up to ${MAX.toLocaleString("en")} files. Choose fewer.`, { kind: "error" });
  photos = files;
  finished = onDone;
  made = null;
  pin = newPin();
  $("album-title").textContent = `Share ${count(files.length, files.some(isVideo) ? "item" : "photo")} as an album`;
  $("album-form").reset();
  $("album-pin").textContent = `PIN ${pin}`;
  $("album-err").textContent = "";
  $("album-form").hidden = false;
  $("album-done").hidden = true;
  $("album-box").showModal();
  $("album-name").focus();
}

async function addPhotos() {
  if (!made.left.length) return;
  const now = made.left.slice(0, ADD_AT_ONCE);
  $("album-go-text").textContent = `Adding ${made.all - made.left.length} of ${made.all}`;
  const { failed } = await api("/api/library/album/add", "POST", { folder: made.folder, files: now.map(({ id, name }) => ({ id, name })) });
  made.left = made.left.slice(now.length);
  made.failed.push(...now.filter((f) => failed.includes(f.id)));
  await addPhotos();
}

async function buildAlbum(name) {
  if (!made) {
    const { folder } = await api("/api/library/album", "POST", { name });
    const left = filesOf(photos);
    made = { folder, left, all: left.length, failed: [] };
  }
  await addPhotos();
  if (!made.failed.length) return;
  const missing = made.failed;
  if (missing.length === made.all) made.left = missing;
  // Asked once: the next press shares the album without them.
  made.failed = [];
  throw new Error(missing.length === made.all ? "Drive did not add the photos. Try again" : `${count(missing.length, "file")} could not be added. Press again to share the album without them`);
}

async function shareAlbum(event) {
  event.preventDefault();
  const name = $("album-name").value.trim();
  const access = $("album-form").elements.access.value;
  $("album-go").disabled = true;
  $("album-err").textContent = "";
  try {
    await buildAlbum(name);
    $("album-go-text").textContent = "Creating the link";
    const { url } = await api("/api/admin/shares", "POST", albumShare({ name, folder: made.folder, access, pin, hide: $("album-hide").checked, closes: $("album-closes").checked }));
    $("album-link").value = new URL(url, location.origin).href;
    $("album-note").textContent = { pin: `Guests need the PIN ${pin}. Write it down: it is not shown again.`, google: "Guests sign in with Google first.", anyone: "Anyone with the link can open it." }[access];
    $("album-qr").replaceChildren();
    qrReady().then(() => $("album-qr").replaceChildren(drawQr($("album-link").value, name).svg)).catch(console.error); // the link is there without it
    $("album-form").hidden = true;
    $("album-done").hidden = false;
    $("album-copy").focus();
    finished();
  } catch (error) {
    $("album-err").textContent = `${error.message}.`;
  }
  $("album-go").disabled = false;
  $("album-go-text").textContent = "Create share link";
}

async function copyLink() {
  const withPin = $("album-form").elements.access.value === "pin" ? `\nPIN: ${pin}` : "";
  try {
    await navigator.clipboard.writeText($("album-link").value + withPin);
    toast(withPin ? "Link and PIN copied" : "Link copied");
  } catch {
    $("album-link").select(); // the browser refused: the owner can copy it by hand
  }
}

export function startAlbum() {
  $("album-form").addEventListener("submit", shareAlbum);
  $("album-copy").addEventListener("click", copyLink);
  // Closing half way would leave an album without a link.
  $("album-box").addEventListener("cancel", (event) => $("album-go").disabled && event.preventDefault());
  for (const id of ["album-close", "album-cancel", "album-end"]) $(id).addEventListener("click", () => $("album-go").disabled || $("album-box").close());
}
