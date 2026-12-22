import { paintAvatar } from "./owner-photo-v3.js";
import { showState, stateKind } from "./state-v3.js";
import * as tools from "./share-tools-v3.js";
import { h, i3 } from "./share-tools-v3.js";

import * as zip from "./share-zip-v3.js";
import { editProfile, letter, readProfile } from "./v3-profile.js";
import * as favs from "./share-favs-v3.js";
import { startSlideshow } from "./share-slideshow-v3.js";
import * as live from "./share-live-v3.js";
import * as fresh from "./share-new-v3.js";
import * as offline from "./share-offline-v3.js";
import * as comments from "./share-comments-v3.js";

export { comments, favs, fresh, live, offline, tools, zip };
export { pairLive } from "./share-viewer-parts-v3.js";

// The Arukura v3 gallery (share-v3.html). share.js still owns the flow; this
// module paints the v3 owner line, gate, album head, folder cards and the
// loading, empty and error blocks. share.js imports it on the v3 page only.

const $ = (id) => document.getElementById(id);
$("play-all").addEventListener("click", () => startSlideshow());
const plural = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;
export const until = (meta) => (meta.expiresAt ? `until ${new Date(meta.expiresAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "");
const secret = (meta) => (meta.pinDigits === false ? "password" : "PIN");

function report(event) {
  const button = event.currentTarget; // the footer link, or the button on a state page
  const label = button.querySelector("span") || button;
  button.disabled = true;
  fetch("/api/client-error", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ linkId: location.pathname.split("/")[2] || "", name: "manual-report", message: document.title, url: location.pathname }),
  })
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); label.textContent = "Report sent"; })
    .catch(() => { button.disabled = false; label.textContent = "Couldn’t send. Try again"; });
}
$("report-btn").addEventListener("click", report);

const noNetwork = (on) => $("offline-note").classList.toggle("hidden", !on);
addEventListener("offline", () => noNetwork(true));
addEventListener("online", () => {
  const text = $("offline-text");
  const said = text.textContent;
  if ($("offline-note").classList.contains("hidden") || said === "Back online") return;
  text.textContent = "Back online";
  setTimeout(() => { text.textContent = said; if (navigator.onLine) noNetwork(false); }, 2000);
});
noNetwork(!navigator.onLine);
$("offline-close").addEventListener("click", () => noNetwork(false));

let locked = 0;
const syncUnlock = () => { $("pin-go").disabled = locked > 0 || !$("pin").value.trim(); };
$("pin").addEventListener("input", syncUnlock);
$("pin-eye").addEventListener("click", () => {
  const show = $("pin").type === "password";
  $("pin").type = show ? "text" : "password";
  $("pin-eye").setAttribute("aria-pressed", String(show));
  $("pin-eye").replaceChildren(i3(show ? "eye-off" : "eye"));
});

export function showGone(status, meta) {
  for (const id of ["loading", "gate", "main"]) $(id).classList.add("hidden");
  // 200 with no readable body is our fault, not a link that can open.
  showState(stateKind(status, meta) || "error", meta, { report, share: true });
}

export function paintOwner(meta) {
  if (meta.offline) { // sw.js answered from the copy on this device
    $("offline-text").textContent = "You’re offline. This is the copy saved on this device.";
    noNetwork(true);
  }
  const initial = (meta.ownerName || meta.label || "?").trim().charAt(0).toUpperCase();
  for (const el of document.querySelectorAll(".g3-initial")) paintAvatar(el, initial, meta.ownerPhoto);
  for (const el of document.querySelectorAll(".g3-album")) el.textContent = meta.label;
  for (const el of document.querySelectorAll(".g3-shared")) el.textContent = meta.ownerName ? `Shared by ${meta.ownerName}` : "Shared with you";
  paintHead(meta, [meta]); // so the album has its name while the first listing loads
  for (const el of document.querySelectorAll(".g3-until")) {
    el.querySelector("span").textContent = until(meta);
    el.classList.toggle("hidden", !until(meta));
  }
}

export function paintGate(meta, needsAuth, needsPin) {
  const word = secret(meta);
  $("gate-label").textContent = needsAuth ? "Sign in to see the photos" : `Enter the ${word}`;
  $("pin-word").textContent = word === "PIN" ? "PIN" : "Password";
  $("pin-eye").setAttribute("aria-label", `show ${word}`);
  // Sign-in comes first; the PIN is asked for once the visitor is back.
  $("gate-pin").classList.toggle("hidden", !needsPin || needsAuth);
  $("gate-ask").textContent = `Need the ${word}? Ask ${meta.ownerName || "whoever sent the link"}.`;
  $("gate-ask").classList.toggle("hidden", !needsPin || needsAuth);
  $("gate-icon").replaceChildren(i3(needsAuth ? "user" : "lock"));
  syncUnlock();
}

export const wrongPin = (meta) => `That ${secret(meta)} didn’t match. Check it and try again.`;

// A lockout is a wait, not an error: amber clock in the badge and the notice.
function paintLock(on) {
  const note = $("gate-note");
  note.classList.toggle("is-err", !on);
  note.classList.toggle("is-warn", on);
  note.querySelector("svg").replaceWith(i3(on ? "clock" : "alert", "c-notice__icon"));
  $("gate-icon").replaceChildren(i3(on ? "clock" : "lock"));
  $("gate-icon").classList.toggle("is-warn", on);
}

export function lockGate(seconds) {
  const end = Date.now() + seconds * 1000;
  clearInterval(locked);
  $("pin").value = "";
  $("pin").disabled = $("pin-eye").disabled = true;
  paintLock(true);
  const tick = () => {
    const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    $("gate-err").textContent = left ? `Too many tries. Try again in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}.` : "";
    if (left) return;
    clearInterval(locked);
    locked = 0;
    $("pin").disabled = $("pin-eye").disabled = false;
    paintLock(false);
    syncUnlock();
  };
  locked = setInterval(tick, 1000);
  syncUnlock();
  tick();
}

// ---- Album ----

export function paintHead(meta, crumbs, goTo) {
  const deep = crumbs.length > 1;
  $("label").textContent = crumbs.at(-1)?.name || meta.label;
  $("owner-line").textContent = [meta.ownerName, crumbs.length > 2 && meta.label, until(meta)].filter(Boolean).join(" · ");
  const back = $("crumbs");
  back.classList.toggle("hidden", !deep);
  back.replaceChildren();
  if (!deep) return;
  const button = h("button", "g3-back t-label", i3("arrow-left"), h("span", "", crumbs.at(-2).name));
  button.type = "button";
  button.addEventListener("click", () => goTo(crumbs.length - 2));
  back.append(button);
}

export function paintMeta(el, summary, loaded, bytes, newest) {
  const other = summary ? summary.files - (summary.images || 0) - (summary.videos || 0) : 0;
  const parts = summary
    ? [
        summary.images && ["image", summary.images, plural(summary.images, "photo")],
        summary.videos && ["video", summary.videos, plural(summary.videos, "video")],
        other > 0 && ["file", other, plural(other, "other file")],
      ].filter(Boolean)
    : loaded ? [["image", `${loaded} shown`, `${loaded} shown, counting the rest`]] : [];
  el.replaceChildren(...parts.map(([icon, n, label]) => {
    const count = h("span", "", n.toLocaleString());
    count.setAttribute("aria-hidden", "true");
    const part = h("span", "", i3(icon), count, h("span", "d3-pill", label));
    part.title = label;
    return part;
  }));
  if (parts.length) el.append(h("span", "", fmtBytes(bytes)));
  if (parts.length && newest) el.lastElementChild.append(` · ${tools.updatedText(newest)}`);
  if (summary) tools.syncShow(other);
}

export function paintFolder(el, stats) {
  el.className = "c-folder-card";
  const line = h("span", "c-folder-card-meta t-caption");
  el.replaceChildren(
    h("span", "c-folder-card-thumb", i3("folder")),
    h("span", "c-folder-card-text", h("span", "c-folder-card-title t-label", el.dataset.name), line),
    i3("chevron-right", "c-folder-card-chevron"),
  );
  if (!stats) return line.remove();
  const files = stats.files || 0;
  line.textContent = !files && stats.folders ? plural(stats.folders, "folder")
    : files && files === stats.videos ? plural(files, "video")
    : files ? plural(files, "item") : "Empty";
  if (!stats.cover) return;
  const img = new Image();
  img.alt = "";
  img.decoding = "async";
  img.referrerPolicy = "no-referrer";
  img.onload = () => el.querySelector(".c-folder-card-thumb").replaceChildren(img);
  img.src = stats.cover;
}

const ROWS = [[140, 90, 122], [110, 120, 122], [170, 186], [120, 150, 90]];
export const SKELETON = `<div class="g3-skeleton"><div class="is-folders">${'<span class="d3-bone"></span>'.repeat(3)}</div>${ROWS.map((row) => `<div>${row.map((w) => `<span class="d3-bone" style="flex:${w}"></span>`).join("")}</div>`).join("")}</div>`;

// A file with no thumbnail (or one that failed): icon, type and name.
export function noPreview(file, kind) {
  if (file.thumb && offline.away()) return h("div", "file-ico g3-nopreview o3-lost", i3("wifi-off"), h("span", "", "Not saved offline"));
  const ext = /\.([a-z0-9]{1,5})$/i.exec(file.name)?.[1].toUpperCase() || kind;
  return h(
    "div", "file-ico g3-nopreview",
    i3(/^video\//.test(file.mime) ? "video" : "file-text"),
    h("span", "", ext),
    h("b", "", `${file.name} · ${fmtBytes(file.size)}`),
  );
}

// After every drawing of a listing.
export function painted(current) {
  live.sync(current);
  fresh.sync();
  offline.sync();
}

// One edit at a time, and its result everywhere the guest's name stands.
export async function profileOf(viewer, edit) {
  const saved = await edit();
  if (!saved) return null;
  viewer.name = saved.name;
  $("account-name").textContent = `Signed in as ${saved.name}`;
  paintAvatar($("account-face"), letter(saved.name), saved.photo);
  return saved;
}

export function paintAccount(viewer, switchAccount) {
  const face = (mine) => paintAvatar($("account-face"), letter(mine.name || viewer.email), mine.photo);
  face(viewer);
  readProfile().then((mine) => mine && face(mine));
  $("account-edit").onclick = () => profileOf(viewer, editProfile);
  $("account-line").hidden = false;
  $("account-name").textContent = `Signed in as ${viewer.name || viewer.email}`;
  $("account-switch").onclick = () => switchAccount($("account-switch"), $("account-err"));
}

export function block(host, art, title, body, button) {
  const img = h("img", "c-empty-block-art s3-art");
  img.alt = "";
  img.src = `/art-v3/${art}.svg`;
  host.replaceChildren(h("div", "c-empty-block g3-block", img, h("h2", "c-empty-block-title t-heading", title), h("p", "c-empty-block-body t-body-small", body), ...(button ? [button] : [])));
}

export function blockButton(action, ...kids) {
  const button = h("button", "c-button is-secondary", ...kids);
  button.type = "button";
  button.addEventListener("click", action);
  return button;
}

export function showEmpty(host, meta, crumbs, goTo) {
  const who = meta.ownerName ? `${meta.ownerName} hasn’t` : "Nobody has";
  block(host, "empty-folder", "Nothing in this folder yet", `${who} added files here.`, crumbs.length > 1 && blockButton(() => goTo(0), h("span", "", "Back to album")));
}

export function showLoadError(host, reload) {
  block(host, "offline", "Couldn’t load this page", "Check your connection and try again.", blockButton(() => {
    host.replaceChildren();
    reload();
  }, h("span", "", "Retry")));
}
