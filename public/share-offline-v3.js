// "Save offline" on the gallery: the button, its dialog, the progress line and
// what the page says about the copy. share-offline-save-v3.js does the saving.
import { allowZip, current, meta } from "./share-state.js";
import { trackEvent } from "./share-beacon.js";
import { forget, planSave, readStatus, refreshPage, save, savedVideos, works } from "./share-offline-save-v3.js";
import { addedSince } from "./share-new-v3.js";
import { h, i3 } from "./share-tools-v3.js";
import { render } from "./share.js";

const $ = (id) => document.getElementById(id);
const count = (n) => n.toLocaleString("en-GB");
const day = (at) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const some = (n, one) => `${count(n)} ${one}${n === 1 ? "" : "s"}`;
const about = (bytes) => (bytes < 1e9 ? `${Math.max(1, Math.round(bytes / 1e6))}\u00a0MB` : `${(bytes / 1e9).toFixed(1)}\u00a0GB`);
const link = navigator.connection; // only phones say if this is Wi-Fi
const knowsWifi = !!link?.type && link.type !== "unknown";
const onWifi = () => ["wifi", "ethernet"].includes(link?.type);
const REFRESH_MS = 6000;
performance.setResourceTimingBufferSize(10_000); // the saver reads its scripts there, and 250 thumbnails fill the default

let status = null; // of the copy on this device
let job = null; // the save that runs now
let line = null; // { kind, icon, text, action } under the album head
let keptVideo = null;
let noWifi = false; // the reason why the last save left the videos out

export const away = () => !!meta?.offline || !navigator.onLine;

function press(cls, label, action, icon) {
  const el = h("button", `c-button ${cls}`, ...(icon ? [i3(icon)] : []), label);
  el.type = "button";
  el.addEventListener("click", action);
  return el;
}

// ---- The button and the line ----

function word() {
  if (job) return ["hourglass", `Saving ${Math.floor((job.done / Math.max(1, job.total)) * 100)}%`];
  if (status?.complete) return line?.stale ? ["refresh", "Update offline copy"] : ["check-circle", "Saved offline"];
  return ["smartphone", "Save offline"];
}

// Changes only text and numbers: a new Pause button for each file could not be pressed.
function progress() {
  const box = $("offline-box");
  const said = `${count(job.done)} of ${count(job.total)} items, ${about(job.bytes)}`;
  if (job.total && !box.querySelector(".o3-now")) {
    const now = h("span", "o3-now");
    now.setAttribute("aria-live", "off"); // not read out for each file
    box.querySelector(".c-notice__text").replaceChildren("Saving for offline: ", now, ". Keep this tab open.");
  }
  if (job.total) box.querySelector(".o3-now").textContent = said;
  Object.assign(box.querySelector("progress"), { max: Math.max(1, job.total), value: job.done });
  const [icon, text] = word();
  $("offline-btn").replaceChildren(i3(icon), h("span", "", text));
  $("offline-btn").setAttribute("aria-label", text);
}

function paint() {
  const button = $("offline-btn");
  button.hidden = !allowZip && !status; // no downloads: no copy either
  const [icon, text] = word();
  button.replaceChildren(i3(icon), h("span", "", text));
  button.setAttribute("aria-label", text); // a phone shows only the icon
  const box = $("offline-box");
  box.hidden = !line;
  if (!line) return;
  box.className = `c-notice o3-box is-${line.kind}`;
  const icon3 = i3(line.icon);
  icon3.classList.add("c-notice__icon");
  const parts = [icon3, h("span", "c-notice__text t-body-small", line.text)];
  if (line.action) parts.push(press("is-ghost is-s", line.action[0], line.action[1]));
  if (job) {
    const bar = h("progress", "o3-bar");
    bar.setAttribute("aria-label", "Saved so far");
    parts.push(bar);
  }
  box.replaceChildren(...parts);
  if (job) progress();
}
function tell(kind, icon, text, action = null, more = {}) {
  line = { kind, icon, text, action, ...more };
  paint();
}

const NO_PLACE = "This browser can’t keep files here, for example in a private window, so saving offline is off.";

function savedLine() {
  const left = status.left ? ` ${some(status.left, "video preview")} ${noWifi ? "skipped because this device is not on Wi-Fi" : "not saved"}.` : "";
  const missed = status.missed ? ` ${some(status.missed, "file")} could not be saved.` : "";
  if (!left && !missed) {
    line = null;
    return paint();
  }
  tell(missed ? "warn" : "ok", missed ? "alert" : "check-circle", `${some(status.photos, "photo")} saved.${left}${missed}`, status.left ? ["Save videos", () => void run(null, true)] : ["Try again", () => void run(null, status.withVideos)]);
}

// ---- One save ----

function failed(error, videos) {
  const { done = 0, total = 0 } = job;
  const again = ["Continue", () => void run(null, videos)];
  job = null;
  if (error.name === "AbortError") return tell("neutral", "pause", `Paused. ${count(done)} of ${count(total)} items saved.`, again);
  if (error.name === "NoWorker") return tell("warn", "alert", NO_PLACE);
  if (error.name === "QuotaExceededError") {
    return tell("warn", "alert", `This device ran out of space after ${some(done, "item")}. Free up space${videos ? ", or save without video previews" : ", then continue"}.`, videos ? ["Save photos only", () => void run(null, false)] : again);
  }
  tell("warn", "wifi-off", total ? `The connection stopped after ${some(done, "item")}. What is saved stays.` : "The album didn’t load. Check your connection.", again);
}

async function run(planned, videos) {
  if (job) return;
  const stop = new AbortController();
  const mine = { signal: stop.signal, done: 0, total: 0, bytes: 0, onStep: () => job === mine && progress() }; // a download can end after the save did
  job = mine;
  tell("accent", "download", "Saving for offline: reading the album.", ["Pause", () => stop.abort()]);
  try {
    status = await save(planned || await planSave(), videos, mine);
    job = null;
    keptVideo = await savedVideos();
    savedLine();
    trackEvent("offline_saved", meta.label, { items: status.items, bytes: status.bytes });
  } catch (error) {
    stop.abort(); // the other downloads of this save
    failed(error, videos);
    status = await readStatus().catch(() => null);
    paint();
  }
}

// ---- The dialog ----

function frame(title, ...kids) {
  const head = h("h2", "c-dialog__title t-heading", title);
  head.id = "o3-title";
  const dialog = h("dialog", "c-dialog o3-dialog", head, ...kids);
  dialog.setAttribute("aria-labelledby", head.id);
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}
const actions = (...buttons) => h("div", "c-dialog__actions", ...buttons);

function toggle(icon, text, on) {
  const input = Object.assign(h("input"), { type: "checkbox", checked: on });
  input.setAttribute("role", "switch");
  return { input, row: h("label", "o3-row", i3(icon), h("span", "t-body-small", text), h("span", "c-switch", input, h("span", "c-switch-track"))) };
}

async function offer() {
  const body = h("p", "c-dialog__body t-body-small", "Reading the album…");
  body.setAttribute("role", "status");
  const dialog = frame("Save this album offline", body);
  const cancel = press("is-ghost", "Cancel", () => dialog.close());
  dialog.append(actions(cancel));
  const planned = await planSave().catch(() => null);
  if (!dialog.open) return;
  if (!planned) return body.replaceChildren("The album didn’t load. Check your connection and try again.");
  const videos = toggle("video", "Include videos (smaller copies)", planned.videos.length > 0);
  const wifi = toggle("wifi", "Videos only on Wi-Fi", true);
  const bytes = () => planned.photoBytes + (videos.input.checked ? planned.videoBytes : 0);
  const go = press("is-primary", "", () => {
    dialog.close();
    noWifi = videos.input.checked && knowsWifi && wifi.input.checked && !onWifi();
    void run(planned, videos.input.checked && !noWifi);
  });
  const size = () => {
    body.replaceChildren(`Keeps ${some(planned.photos, "photo")}${planned.videos.length ? ` and ${some(planned.videos.length, "video preview")}` : ""} on this device for when you have no signal. About ${about(bytes())}.`);
    go.replaceChildren(i3("download"), `Save ${about(bytes())}`);
  };
  videos.input.addEventListener("change", size);
  size();
  body.after(...(planned.videos.length ? [videos.row] : []), ...(knowsWifi ? [wifi.row] : []));
  cancel.after(go);
}

function manage() {
  const dialog = frame("Saved on this device",
    h("p", "c-dialog__body t-body-small", `${some(status.photos, "photo")}${status.videos ? ` and ${some(status.videos, "video preview")}` : ""}, ${about(status.bytes)}, saved on ${day(status.at)}. The copy goes away when the album closes.`));
  const wipe = press("is-ghost", "Remove", () => {
    dialog.close();
    void forget();
    status = line = keptVideo = null;
    paint();
  }, "trash");
  const update = press("is-secondary", "Update", () => {
    dialog.close();
    void run(null, status.withVideos);
  }, "refresh");
  update.disabled = away();
  dialog.append(actions(wipe, update, press("is-primary", "Done", () => dialog.close())));
}

// ---- For the page ----

// Tiles whose video is not on the device say so while there is no network.
export function sync() {
  if (status && !allowZip && !away() && !job) { // the owner turned downloads off
    void forget();
    status = line = keptVideo = null;
  }
  if (!job) paint();
  for (const card of document.querySelectorAll(".video-card")) {
    const missing = away() && !!status && !keptVideo?.(card._file);
    const label = card.querySelector(".o3-missing");
    if (missing && !label) card.append(h("span", "o3-missing t-caption", i3("wifi-off"), "Not saved offline"));
    else if (!missing) label?.remove();
  }
}

// The server's totals for the whole album, against the ones that were saved.
export async function compare(summary) {
  if (!status?.complete || job || away() || (summary.files === status.files && summary.bytes === status.total)) return;
  const added = (await addedSince(status.at))?.total;
  if (!status || job) return;
  const what = added ? `${meta.ownerName || "The owner"} added ${some(added, "item")} since then.` : "The album has changed since then.";
  tell("accent", "refresh", `Your offline copy is from ${day(status.at)}. ${what}`, ["Update", () => void run(null, status.withVideos)], { stale: true });
}

export async function begin() {
  $("offline-btn").addEventListener("click", () => {
    if (job) return;
    if (!works()) return tell("warn", "alert", NO_PLACE);
    if (status?.complete) return manage();
    void offer();
  });
  addEventListener("online", () => document.querySelector(".o3-lost, .o3-missing") && current && render());
  addEventListener("offline", sync);
  status = await readStatus().catch(() => null);
  if (status) keptVideo = await savedVideos();
  if (status && !status.complete) tell("neutral", "pause", "Saving this album stopped before the end.", ["Continue", () => void run(null, status.withVideos)]);
  else if (status) savedLine();
  sync();
  if (status && !away()) setTimeout(() => refreshPage().catch(() => {}), REFRESH_MS); // the next visit tries again
}
