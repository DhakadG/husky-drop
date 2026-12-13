import { $, MAX_ACTIVE, queue, st, totals } from "./drop-state.js";
import { h, icon, fileFamily } from "./drop-utils.js";

// The Arukura v3 uploading view (drop-v3.html): a progress card with a ring,
// one notice for whatever stopped files, and a Files list with tabs. It reads
// the same queue and totals as the v2 court; drop-render.js calls
// renderUploadV3() in place of the bench and log on the v3 page.

const ROWS = 150; // a list longer than this is a scroll no one reads
const DONE_TAIL = 2; // finished files kept at the bottom of "All"
const RING = 2 * Math.PI * 58; // circumference of the r=58 progress ring

const failed = (it) => it.state === "error" || it.state === "canceled" || it.state === "warning";
const VIEWS = [
  { key: "all", label: "All", count: () => totals.count },
  { key: "sending", label: "Sending", count: () => totals.uploading, has: (it) => it.state === "uploading" },
  { key: "failed", label: "Failed", count: () => totals.error + totals.canceled + totals.warning, has: failed },
  { key: "skipped", label: "Skipped", count: () => totals.skipped, has: (it) => it.state === "skipped", optional: true },
  { key: "done", label: "Done", count: () => totals.done, has: (it) => it.state === "done", newestFirst: true },
];

export function renderUploadV3() {
  $("log").classList.toggle("hidden", !totals.count);
  if (!totals.count) return;
  const who = $("who").value.trim();
  if (who) $("collector-name").textContent = `Sending as ${who}`;
  paintCard();
  paintNotice();
  paintTabs();
  paintList();
}

function paintCard() {
  const landed = totals.done + totals.warning + totals.skipped;
  const frac = totals.bytes ? Math.min(1, totals.sent / totals.bytes) : 0;
  $("up-ring-fill").style.strokeDashoffset = String(RING * (1 - frac));
  $("up-count").textContent = `${landed} of ${totals.count}`;
  const left = totals.bytes - totals.sent;
  let sub;
  if (st.queuePaused) sub = "Paused";
  else if (st.networkPaused) sub = "Waiting for the connection";
  else if (!totals.sent) sub = `Starting · ${fmtBytes(totals.bytes)} to send`;
  else sub = `${fmtBytes(totals.sent)} of ${fmtBytes(totals.bytes)}${st.eta != null && left > 0 ? ` · about ${minutes(st.eta)} left` : ""}`;
  $("up-sub").textContent = sub;
  $("up-speed").lastChild.textContent = st.active && st.speedBps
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
  const big = queue.find((it) => it.state === "error" && /too large/i.test(it.stat || ""));
  let text = "";
  if (code("E_CLOSED") || code("E_EXPIRED")) text = `${owner} closed this link while you were sending. ${landed} file${landed === 1 ? "" : "s"} arrived and are safe.`;
  else if (code("E_QUOTA")) text = `${owner}’s Google Drive is full or disconnected. ${landed} file${landed === 1 ? "" : "s"} arrived; ${rest} are waiting and will retry.`;
  else if (big) {
    const max = st.link?.settings?.maxTransferBytes;
    text = `${big.file.name} is ${fmtBytes(big.file.size)}.${max ? ` This link takes files up to ${fmtBytes(max)}, so it was skipped.` : " It is too large for this link."} The rest are sending.`;
  }
  const note = $("up-notice");
  note.querySelector("span").textContent = text;
  note.classList.toggle("hidden", !text);
}

function view() {
  return VIEWS.find((v) => v.key === st.logFilter) || VIEWS[0];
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
  const v = view();
  let items;
  let hiddenDone = 0;
  if (v.key === "all") {
    items = queue.filter((it) => it.state !== "done").slice(0, ROWS);
    const done = queue.filter((it) => it.state === "done");
    items.push(...done.slice(-DONE_TAIL));
    hiddenDone = Math.max(0, done.length - DONE_TAIL);
  } else {
    items = queue.filter(v.has);
    if (v.newestFirst) items.reverse();
    items = items.slice(0, ROWS);
  }
  reconcile($("list"), items, (item) => item, makeRow, updateRow);
  const more = $("log-more");
  more.classList.toggle("hidden", !hiddenDone);
  more.lastChild.textContent = `${hiddenDone} more finished`;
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
    : s === "error" ? item.stat || "Didn’t send"
    : "";
  el._state.title = s === "error" && item.errorDetail ? `${item.errorCode || "E_UNKNOWN"} · ${item.errorDetail}` : "";
  const act = s === "skipped" ? "Upload anyway" : s === "error" || s === "canceled" || s === "warning" ? "Retry" : "";
  el._act.textContent = act;
  el._act.hidden = !act;
  el._x.hidden = !(s === "queued" || s === "uploading");
}

// Photos the browser can draw get a real thumbnail; the rest get their kind's icon.
function thumb(item) {
  const box = h("span", { class: "d3-thumb", "aria-hidden": "true" });
  const f = item.file;
  if (/^image\/(jpeg|png|webp|gif|avif)$/.test(f.type) && f.size < 25 * 1024 * 1024) {
    const img = h("img", { alt: "", loading: "lazy", decoding: "async" });
    img.src = URL.createObjectURL(f); // ponytail: never revoked; the File already pins the memory
    box.append(img);
  } else box.append(icon(fileFamily(f.name, f.type) === "video" ? "film" : "image"));
  return box;
}
