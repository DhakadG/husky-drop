import { paintAvatar } from "./owner-photo-v3.js";
import { editProfile, letter, readProfile } from "./v3-profile.js";
import { $, st } from "./drop-state.js";
import { V3 } from "./drop-utils.js";
import { ICON3 } from "./drop-icons-v3.js";
import { filesFromDrop } from "./drop-walk.js";
import { reportDetail } from "./drop-report.js";
import { installReport } from "./report-v3.js";
import { addFiles, pickerGate } from "./drop.js";
import { schedulePaint } from "./drop-render.js";
import { moreV3 } from "./drop-up-v3.js";
export { paintStation } from "./link-theme-v3.js";
import { retryReceipt, saveReceipt } from "./drop-receipt-v3.js";

// The Arukura v3 gate and ready screen (drop-v3.html). drop.js still owns the
// flow; this module supplies the v3 markup for the gate body, the owner strip,
// the offline banner, and files that arrive before the guest can send them:
// dropped on the gate (held until unlock) or before a name is typed (kept
// until there is one). Nothing here runs on drop.html.

const held = [];
const owner = () => st.link?.ownerName || "";
const i3 = (name) => `<svg class="ico3" aria-hidden="true"><use href="/icons-v3.svg#${ICON3[name] || name}"></use></svg>`;
const plural = (n) => `${n} file${n === 1 ? "" : "s"}`;

if (V3) install();

const BOARD = "Drop photos and videos here";

function install() {
  // Bare uiIcon() calls in the engine render the v3 sprite on this page; a
  // name without a v3 twin keeps the v2 sprite.
  const v2 = window.uiIcon;
  window.uiIcon = (name, cls = "ico") => {
    if (!ICON3[name]) return v2(name, cls);
    const c = cls === "ico" ? "ico3" : `ico3 ${cls}`;
    return `<svg class="${c}" aria-hidden="true"><use href="/icons-v3.svg#${ICON3[name]}"></use></svg>`;
  };

  // A file dropped anywhere is ours, never the browser's (it used to replace
  // the page with the photo while the gate was up).
  const hasFiles = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
  addEventListener("dragover", (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
    $("zone").classList.add("is-over");
    const n = e.dataTransfer.items.length;
    $("board-title").textContent = n ? `Let go to add ${n === 1 ? "it" : `all ${n}`}` : BOARD;
  });
  const leave = () => {
    $("zone").classList.remove("is-over");
    $("board-title").textContent = BOARD;
  };
  addEventListener("dragleave", (e) => { if (e.relatedTarget === null) leave(); });
  addEventListener("drop", async (e) => {
    if (!hasFiles(e)) return;
    e.preventDefault();
    leave();
    hold(await filesFromDrop(e.dataTransfer));
  });

  const offline = (on) => $("gate-offline").classList.toggle("hidden", !on);
  addEventListener("offline", () => offline(true));
  addEventListener("online", () => offline(false));
  offline(!navigator.onLine);
  for (const b of document.querySelectorAll(".d3-offline .c-banner__close")) b.addEventListener("click", () => b.parentElement.classList.add("hidden"));

  // Held files go once the name is finished (blur or Enter), not on the
  // first keystroke: the name labels the Drive folder.
  $("who").addEventListener("change", release);
  $("who").addEventListener("keydown", (e) => e.key === "Enter" && release());
  installReport(reportDetail);
  for (const id of ["log-more", "up-waiting"]) {
    $(id).addEventListener("click", () => {
      moreV3();
      schedulePaint();
    });
  }
  $("resume-pick").addEventListener("click", () => pickerGate() && $("picker").click());
  $("receipt-retry").addEventListener("click", () => {
    retryReceipt();
    schedulePaint();
  });
  $("receipt-more").addEventListener("click", () => $("add-more").click());
  $("receipt-save").addEventListener("click", saveReceipt);
}

// Files that came in before they could go: hold them, say so, send them as
// soon as the gate opens and a name is there.
function hold(files) {
  // Only a gate that can still open holds files: loading, password, or the
  // ready screen. Closed links and the Google round trip would lose them.
  if (!$("state3").classList.contains("hidden")) return;
  const state = $("gate").classList.contains("hidden") ? "ready" : $("gate").dataset.state;
  if (!files?.length || !["loading", "pin", "ready"].includes(state)) return;
  held.push(...files);
  release();
}

export function release() {
  if (!held.length) return;
  if (!$("gate").classList.contains("hidden")) {
    const note = $("gate-held");
    note.querySelector("span").textContent = `${plural(held.length)} ${held.length === 1 ? "is" : "are"} waiting. They start sending as soon as you unlock.`;
    note.classList.remove("hidden");
    return;
  }
  if (!$("who").value.trim()) return needName();
  $("zone-notice").classList.add("hidden");
  localStorage.setItem("lhdb_name", $("who").value.trim());
  addFiles(held.splice(0));
}

// The name is what labels the Drive folder; ask for it on the tray itself.
export function needName() {
  const who = owner() || "the collector";
  const kept = held.length ? ` Your ${plural(held.length)} ${held.length === 1 ? "is" : "are"} kept.` : "";
  const note = $("zone-notice");
  note.querySelector("span").textContent = `Add your name first, so ${who} knows who sent them.${kept}`;
  note.classList.remove("hidden");
  $("who").focus();
}

// A signed-in guest sends under the name and photo of their profile.
function paintMe(mine) {
  if (!mine) return;
  st.link.viewer.name = mine.name;
  $("who").value = mine.name;
  $("who-hint").textContent = "";
  $("who-me").classList.remove("hidden");
  paintAvatar($("who-face"), letter(mine.name), mine.photo);
}

export function showMe() {
  if (!st.link.viewer) return;
  $("who-edit").onclick = () => void editProfile().then(paintMe);
  void readProfile().then(paintMe);
}

// Owner strip, "until" chip and headline, for both the gate and the ready screen.
export function paintOwner() {
  const l = st.link;
  if (!l) return;
  const initial = (owner() || l.label || "?").trim().charAt(0).toUpperCase();
  $("gate-owner").classList.remove("hidden");
  $("gate-label").textContent = l.label;
  for (const id of ["gate-avatar", "ready-avatar"]) paintAvatar($(id), initial, l.ownerPhoto);
  $("ready-avatar").classList.toggle("hidden", !!l.theme?.logoUrl);
  const until = l.expiresAt ? `until ${new Date(l.expiresAt).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}` : "";
  for (const id of ["gate-until", "ready-until"]) {
    $(id).querySelector("span").textContent = until;
    $(id).classList.toggle("hidden", !until);
  }
  const collecting = owner() ? `${owner()} is collecting photos` : "Collecting photos";
  $("gate-collecting").textContent = collecting;
  $("collector-name").textContent = collecting;
  $("headline").textContent = owner() ? `Send ${owner()} your photos` : "Send your photos";
  $("drive-line").querySelector("span").textContent = owner() ? `Full quality, straight to ${owner()}’s Google Drive` : "Full quality, straight to Google Drive";
  $("who").placeholder = owner() ? `So ${owner()} knows who sent them` : "So they know who sent them";
  const welcome = l.theme?.welcome || "";
  $("welcome").classList.toggle("hidden", !welcome);
}

// Gate bodies. Every value that reaches HTML here is static or escaped.
export function pinBody(digits) {
  const word = digits ? "Code" : "Password";
  return `<label class="d3-field"><span class="t-label">${word}</span><span class="d3-input"><input id="pin" class="t-body" type="password" inputmode="${digits ? "numeric" : "text"}" autocomplete="one-time-code" autocapitalize="off" spellcheck="false" placeholder="${word}" aria-describedby="gate-err" /><button class="d3-eye" id="pin-eye" type="button" aria-label="show ${word.toLowerCase()}" aria-pressed="false">${i3("eye")}</button></span></label>`
    + `<div class="d3-gate-actions"><button class="c-button is-primary d3-wide" id="pin-go" type="button">Unlock drop</button><p class="t-caption d3-caption">Files you drop on this page wait here until it’s unlocked.</p>${owner() ? `<p class="t-body-small d3-ask">No ${word.toLowerCase()}? Ask ${esc(owner())}.</p>` : ""}</div>`;
}

export function pinSub(digits) {
  return `Enter the ${digits ? "code" : "password"} ${owner() || "the collector"} sent with the link.`;
}

export function signinBody() {
  return `<div class="d3-gate-actions"><button class="c-button is-secondary d3-wide" id="auth-go" type="button">${window.uiIcon("google-g", "ico-brand")}Continue with Google</button><p class="t-caption d3-caption">We only read your name and email. Nothing is posted or shared.</p></div>`;
}

export function cookiesBlocked() {
  $("gate-cookies").classList.toggle("hidden", navigator.cookieEnabled);
}
