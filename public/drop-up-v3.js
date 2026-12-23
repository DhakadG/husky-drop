import { paintAvatar } from "./owner-photo-v3.js";
import { letter } from "./v3-profile.js";
import { $, MAX_ACTIVE, queue, st, totals } from "./drop-state.js";
import { h, icon, fileFamily } from "./drop-utils.js";
import { enter } from "./motion-v3.js";
import { sound } from "./sound-v3.js";
import { paintReceipt, receiptKind } from "./drop-receipt-v3.js";

// The Arukura v3 uploading view (drop-v3.html): a progress card with a train line,
// one notice for whatever stopped files, and a Files list with tabs. It reads
// the same queue and totals as the v2 court; drop-render.js calls
// renderUploadV3() in place of the bench and log on the v3 page.

const ROWS = 150; // a list longer than this is a scroll no one reads
const DONE_TAIL = 2; // finished files kept at the bottom of "All"
const PHONE_ROWS = 3; // unfinished rows a phone shows before "+ N waiting"
const phone = matchMedia("(max-width: 959px)");
let phoneOpen = false; // a phone has no tabs: its summary lines open the whole list in place

// "N more finished" opens Done on a desktop; on a phone it opens or closes the full list.
export function moreV3() {
  if (phone.matches) phoneOpen = !phoneOpen;
  else st.logFilter = "done";
}

// The server answers an oversize file with 413, which the engine files as a
// budget stop; the file's size against the link's limit tells them apart.
export const tooBig = (it) => it.state === "error" && it.file.size > (st.link?.settings?.maxTransferBytes || Infinity);
const failed = (it) => (it.state === "error" && !tooBig(it)) || it.state === "canceled" || it.state === "warning";
const skipped = (it) => it.state === "skipped" || tooBig(it);
// What "Retry N failed" counts on v3: oversize files are skipped, not failed.
export const failedV3 = () => queue.filter(failed).length;
const VIEWS = [
  { key: "all", label: "All", count: () => totals.count },
  { key: "sending", label: "Sending", count: () => totals.uploading, has: (it) => it.state === "uploading" },
  { key: "waiting", label: "Waiting", count: () => totals.queued, has: (it) => it.state === "queued", optional: true },
  { key: "failed", label: "Failed", count: failedV3, has: failed },
  { key: "skipped", label: "Skipped", count: () => queue.filter(skipped).length, has: skipped, optional: true },
  { key: "done", label: "Done", count: () => totals.done, has: (it) => it.state === "done", newestFirst: true },
];

export function renderUploadV3() {
  $("log").classList.toggle("hidden", !totals.count);
  if (!totals.count) return;
  const who = $("who").value.trim();
  const kind = receiptKind();
  if (kind && document.body.dataset.receipt !== kind) sound(kind === "all" ? "done" : "error", true);
  document.body.dataset.receipt = kind;
  if (who) {
    $("collector-name").textContent = `${kind ? "Sent by" : "Sending as"} ${who}`;
    paintAvatar($("ready-avatar"), letter(who), $("who-face").querySelector("img")?.src);
  }
  if (kind) return paintReceipt(kind);
  paintCard();
  paintNotice();
  paintTabs();
  paintList();
}

function paintCard() {
  const landed = totals.done + totals.warning + totals.skipped;
  const bytes = totals.bytes - queue.filter(tooBig).reduce((n, it) => n + it.file.size, 0);
  const frac = bytes ? Math.min(1, totals.sent / bytes) : 0;
  $("up-train").style.setProperty("--at", frac);
  $("up-count").textContent = `${landed} of ${totals.count}`;
  const left = bytes - totals.sent;
  let sub;
  if (st.queuePaused) sub = "Paused";
  else if (st.networkPaused) sub = "Waiting for the connection";
  else if (!totals.sent) sub = `Starting · ${fmtBytes(bytes)} to send`;
  else sub = `${fmtBytes(totals.sent)} of ${fmtBytes(bytes)}${st.eta != null && left > 0 ? ` · about ${minutes(st.eta)} left` : ""}`;
  $("up-sub").textContent = sub;
  const stop = queue.find((it) => it.state === "error" && /^E_(CLOSED|EXPIRED|QUOTA)$/.test(it.errorCode));
  $("up-speed").lastChild.textContent = stop ? (stop.errorCode === "E_QUOTA" ? "Waiting for Drive" : "Stopped")
    : st.active && st.speedBps
    ? `${fmtBytes(st.speedBps)}/s · ${Math.min(st.concurrency, MAX_ACTIVE)} at a time`
    : "Nothing is sending";
}

const minutes = (sec) => (sec < 90 ? "1 min" : sec < 5400 ? `${Math.round(sec / 60)} min` : `${Math.round(sec / 3600)} h`);

// One notice for what stopped files. Budget keeps its own element because
// the engine shows and hides it; the rest come from the files' errors.
function paintNotice() {
  const owner = st.link?.ownerName || "the collector";
  const landed = totals.done + totals.warning;
  const rest = totals.count - landed - totals.skipped;
  const budget = $("budget-notice");
  if (!budget.classList.contains("hidden")) {
    budget.querySelector("span").textContent = `This drop is full. ${landed} file${landed === 1 ? "" : "s"} arrived; the other ${rest} weren’t sent. Tell ${owner} so they can raise the limit.`;
  }
  const code = (c) => queue.find((it) => it.state === "error" && it.errorCode === c);
  const big = queue.find(tooBig);
  // ponytail: the engine still pauses the queue on that 413; only the wrong notice is hidden here
  if (big && !queue.some((it) => it.errorCode === "E_BUDGET" && !tooBig(it))) budget.classList.add("hidden");
  let text = "";
  let kind = "is-err";
  let ico = "alert";
  if (code("E_CLOSED") || code("E_EXPIRED")) {
    text = `${owner} closed this link while you were sending. ${landed} file${landed === 1 ? "" : "s"} arrived and are safe.`;
    kind = "is-neutral";
    ico = "lock";
  } else if (code("E_QUOTA")) {
    text = `${owner}’s Google Drive is full or disconnected. ${landed} file${landed === 1 ? "" : "s"} arrived; ${rest} are waiting and will retry.`;
    ico = "drive";
  } else if (big) text = `${big.file.name} is ${fmtBytes(big.file.size)}. This link takes files up to ${fmtBytes(st.link.settings.maxTransferBytes)}, so it was skipped. ${st.queuePaused ? "Press Resume to send the rest." : "The rest are sending."}`;
  const note = $("up-notice");
  note.querySelector("span").textContent = text;
  note.className = `c-notice ${kind} d3-up${text ? "" : " hidden"}`;
  note.querySelector("use").setAttribute("href", `/icons-v3.svg#${ico}`);
}

function view() {
  return VIEWS.find((v) => v.key === st.logFilter && !(v.optional && !v.count())) || VIEWS[0]; // a tab that emptied is hidden
}

function paintTabs() {
  const host = $("log-filters");
  if (!host.children.length) {
    for (const v of VIEWS) host.append(h("button", { class: "d3-tab", type: "button", role: "tab", "data-filter": v.key }, h("span", {}, v.label), " ", h("b", {})));
  }
  const on = view();
  VIEWS.forEach((v, i) => {
    const tab = host.children[i];
    const n = v.count();
    tab.hidden = v.optional && !n;
    tab.lastChild.textContent = String(n);
    tab.setAttribute("aria-selected", String(v === on));
  });
}

// "All" lists what still needs the guest (sending, failed, skipped, waiting)
// in queue order, then the last few finished; the rest fold into "N more
// finished", which opens the Done tab.
function paintList() {
  const v = phone.matches ? VIEWS[0] : view();
  const open = phone.matches && phoneOpen;
  let items;
  let hiddenDone = 0;
  let waiting = 0;
  if (v.key === "all") {
    items = queue.filter((it) => it.state !== "done").slice(0, ROWS);
    if (phone.matches && !open) {
      waiting = Math.max(0, items.length - PHONE_ROWS);
      items = items.slice(0, PHONE_ROWS);
    }
    const done = queue.filter((it) => it.state === "done");
    const tail = open ? Math.min(done.length, ROWS) : phone.matches ? 0 : DONE_TAIL;
    if (tail) items.push(...done.slice(-tail));
    hiddenDone = Math.max(0, done.length - tail);
  } else {
    items = queue.filter(v.has);
    if (v.newestFirst) items.reverse();
    items = items.slice(0, ROWS);
  }
  reconcile($("list"), items, (item) => item, makeRow, updateRow);
  const more = $("log-more");
  more.classList.toggle("hidden", !hiddenDone && !open);
  more.classList.toggle("is-open", open);
  more.querySelector("span").textContent = open ? "Show less" : `${hiddenDone}${phone.matches ? "" : " more"} finished`;
  $("up-waiting").classList.toggle("hidden", !waiting);
  $("up-waiting").lastChild.textContent = `+ ${waiting} more`;
}

function makeRow(item) {
  const name = item.relativePath || item.file.name;
  const row = h(
    "div",
    { class: "file-row" },
    thumb(item),
    h("div", { class: "d3-file-main" }, h("div", { class: "d3-file-name t-body", title: name }, name), h("div", { class: "d3-file-meta t-caption" }), h("i", { class: "d3-file-bar", "aria-hidden": "true" }, h("b"))),
    h("div", { class: "d3-file-state t-body-small" }),
    h("button", { class: "d3-file-act t-body-small", "data-act": "retry", type: "button" }),
    h("button", { class: "d3-file-x", "data-act": "cancel", type: "button", "aria-label": `Cancel ${name}` }, icon("x")),
  );
  row._item = item;
  row._meta = row.querySelector(".d3-file-meta");
  row._bar = row.querySelector(".d3-file-bar b");
  row._state = row.querySelector(".d3-file-state");
  row._act = row.querySelector("[data-act='retry']");
  row._x = row.querySelector("[data-act='cancel']");
  enter(row);
  return row;
}

function updateRow(el, item) {
  const s = item.state;
  el.className = `file-row is-${s}`;
  const since = s === "skipped" && item.stat ? ` · ${item.stat}` : "";
  el._meta.textContent = `${fmtBytes(item.file.size)}${since}`;
  const pct = item.file.size ? Math.floor((item.sent / item.file.size) * 100) : 0;
  el._bar.style.width = `${pct}%`;
  el._state.textContent = s === "uploading" ? (item.stat === "verifying" ? "Checking" : `${pct}%`)
    : s === "queued" ? "Waiting"
    : s === "checking" ? "Checking"
    : s === "done" ? "Done"
    : s === "warning" ? "Saved, log delayed"
    : s === "canceled" ? "Canceled"
    : tooBig(item) ? "Too large for this link"
    : s === "error" ? item.stat || "Didn’t send"
    : "";
  el._state.title = s === "error" && item.errorDetail ? `${item.errorCode || "E_UNKNOWN"} · ${item.errorDetail}` : "";
  const act = s === "skipped" ? "Upload anyway" : tooBig(item) ? "" : s === "error" || s === "canceled" || s === "warning" ? "Retry" : "";
  el._act.textContent = act;
  el._act.hidden = !act;
  el._x.hidden = !(s === "queued" || s === "uploading");
}

// Photos the browser can draw cheaply get a real thumbnail; HEIC, big files and
// videos get their kind's icon.
export const drawable = (f) => f instanceof Blob && /^image\/(jpeg|png|webp|gif|avif)$/.test(f.type) && f.size < 25 * 1024 * 1024;

export function thumb(item) {
  const box = h("span", { class: "d3-thumb", "aria-hidden": "true" });
  const f = item.file;
  if (drawable(f)) {
    const img = h("img", { alt: "", loading: "lazy", decoding: "async" });
    img.src = URL.createObjectURL(f); // ponytail: never revoked; the File already pins the memory
    box.append(img);
  } else box.append(icon(fileFamily(f.name, f.type) === "video" ? "film" : "image"));
  return box;
}
