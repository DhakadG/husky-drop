import { showState, stateKind } from "./state-v3.js";
import * as tools from "./share-tools-v3.js";

export { tools };

// The Arukura v3 gallery (share-v3.html). share.js still owns the flow; this
// module paints the v3 owner line, gate, album head, folder cards and the
// loading, empty and error blocks. share.js imports it on the v3 page only.

const $ = (id) => document.getElementById(id);
const i3 = (name, cls = "") => `<svg class="ico3 ${cls}" aria-hidden="true"><use href="/icons-v3.svg#${name}"></use></svg>`;
const plural = (n, one) => `${n.toLocaleString()} ${one}${n === 1 ? "" : "s"}`;
const until = (meta) => (meta.expiresAt ? `until ${new Date(meta.expiresAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "");
const secret = (meta) => (meta.pinDigits === false ? "password" : "PIN");

function report() {
  const button = $("report-btn");
  button.disabled = true;
  fetch("/api/client-error", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ linkId: location.pathname.split("/")[2] || "", name: "manual-report", message: document.title, url: location.pathname }),
  })
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); button.textContent = "Report sent"; })
    .catch(() => { button.disabled = false; button.textContent = "Couldn’t send. Try again"; });
}
$("report-btn").addEventListener("click", report);

const offline = (on) => $("offline-note").classList.toggle("hidden", !on);
addEventListener("offline", () => offline(true));
addEventListener("online", () => offline(false));
offline(!navigator.onLine);
$("offline-close").addEventListener("click", () => offline(false));

let locked = 0;
const syncUnlock = () => { $("pin-go").disabled = locked > 0 || !$("pin").value.trim(); };
$("pin").addEventListener("input", syncUnlock);
$("pin-eye").addEventListener("click", () => {
  const show = $("pin").type === "password";
  $("pin").type = show ? "text" : "password";
  $("pin-eye").setAttribute("aria-pressed", String(show));
  $("pin-eye").innerHTML = i3(show ? "eye-off" : "eye");
});

export function showGone(status, meta) {
  for (const id of ["loading", "gate", "main"]) $(id).classList.add("hidden");
  // 200 with no readable body is our fault, not a link that can open.
  showState(stateKind(status, meta) || "error", meta, { report, share: true });
}

export function paintOwner(meta) {
  const initial = (meta.ownerName || meta.label || "?").trim().charAt(0).toUpperCase();
  for (const el of document.querySelectorAll(".g3-initial")) el.textContent = initial;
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
  syncUnlock();
}

export const wrongPin = (meta) => `That ${secret(meta)} didn’t match. Check it and try again.`;

export function lockGate(seconds) {
  const end = Date.now() + seconds * 1000;
  clearInterval(locked);
  $("pin").value = "";
  $("pin").disabled = $("pin-eye").disabled = true;
  const tick = () => {
    const left = Math.max(0, Math.ceil((end - Date.now()) / 1000));
    $("gate-err").textContent = left ? `Too many tries. Try again in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}.` : "";
    if (left) return;
    clearInterval(locked);
    locked = 0;
    $("pin").disabled = $("pin-eye").disabled = false;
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
  back.innerHTML = "";
  if (!deep) return;
  const button = document.createElement("button");
  button.type = "button";
  button.className = "g3-back t-label";
  button.innerHTML = `${i3("arrow-left")}<span></span>`;
  button.querySelector("span").textContent = crumbs.at(-2).name;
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
  el.innerHTML = parts.map(([icon, n, label]) => `<span title="${label}">${i3(icon)}<span aria-hidden="true">${n.toLocaleString()}</span><span class="d3-pill">${label}</span></span>`).join("");
  if (parts.length) el.insertAdjacentHTML("beforeend", `<span>${fmtBytes(bytes)}</span>`);
  if (parts.length && newest) el.lastElementChild.append(` · ${tools.updatedText(newest)}`);
  if (summary) tools.syncShow(other);
}

export function paintFolder(el, stats) {
  el.className = "c-folder-card";
  el.innerHTML = `<span class="c-folder-card-thumb">${i3("folder")}</span><span class="c-folder-card-text"><span class="c-folder-card-title t-label"></span><span class="c-folder-card-meta t-caption"></span></span>${i3("chevron-right", "c-folder-card-chevron")}`;
  el.querySelector(".c-folder-card-title").textContent = el.dataset.name;
  const line = el.querySelector(".c-folder-card-meta");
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
export const SKELETON = `<div class="g3-skeleton">${ROWS.map((row) => `<div>${row.map((w) => `<span class="d3-bone" style="flex:${w}"></span>`).join("")}</div>`).join("")}</div>`;

// A file with no thumbnail (or one that failed): icon, type and name.
export function noPreview(file, kind) {
  const ext = /\.([a-z0-9]{1,5})$/i.exec(file.name)?.[1].toUpperCase() || kind;
  return tools.h(
    "div", "file-ico g3-nopreview",
    tools.i3(/^video\//.test(file.mime) ? "video" : "file-text"),
    tools.h("span", "", ext),
    tools.h("b", "", `${file.name} · ${fmtBytes(file.size)}`),
  );
}

export function paintAccount(viewer, switchAccount) {
  $("account-line").hidden = false;
  $("account-name").textContent = `Signed in as ${viewer.name || viewer.email}`;
  $("account-switch").onclick = () => switchAccount($("account-switch"), $("account-err"));
}

export function block(host, art, title, body, icon, label, action) {
  host.innerHTML = `<div class="c-empty-block g3-block"><img class="c-empty-block-art s3-art" alt="" src="/art-v3/${art}.svg"><h2 class="c-empty-block-title t-heading"></h2><p class="c-empty-block-body t-body-small"></p><button type="button" class="c-button is-secondary">${icon ? i3(icon) : ""}<span></span></button></div>`;
  host.querySelector("h2").textContent = title;
  host.querySelector("p").textContent = body;
  const button = host.querySelector("button");
  button.querySelector("span").textContent = label;
  if (action) button.addEventListener("click", action);
  else button.remove();
}

export function showEmpty(host, meta, crumbs, goTo) {
  const who = meta.ownerName ? `${meta.ownerName} hasn’t` : "Nobody has";
  block(host, "empty-folder", "Nothing in this folder yet", `${who} added files here.`, "", "Back to album", crumbs.length > 1 && (() => goTo(0)));
}

export function showLoadError(host, reload) {
  block(host, navigator.onLine ? "drive-off" : "offline", "Couldn’t load this page", "Check your connection and try again.", "retry", "Retry", () => {
    host.innerHTML = SKELETON;
    reload();
  });
}
