import { $, queue, st, totals } from "./drop-state.js";
import { h, icon } from "./drop-utils.js";
import { drawable, thumb, tooBig } from "./drop-up-v3.js";
import { retryItem } from "./drop-queue.js";

// The Arukura v3 receipt (drop-v3.html): once nothing is left to send, the
// upload view gives way to "all arrived", "some arrived" or "none arrived".
// The engine has no partial "done" phase (a settled queue with errors stays
// "attention"), so the receipt is worked out here from the queue. Files the
// guest canceled are left out: they chose not to send them.

const ROWS = 3; // failed files listed one by one; more than this become one summary row
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const landedState = (it) => it.state === "done" || it.state === "warning" || it.state === "skipped";

function sorted() {
  const kept = queue.filter((it) => it.state !== "canceled");
  return {
    kept,
    landed: kept.filter(landedState),
    retry: kept.filter((it) => it.state === "error" && !tooBig(it)),
    big: kept.filter(tooBig),
    skipped: kept.filter((it) => it.state === "skipped"),
  };
}

// "all" | "some" | "none" once the queue has settled, else "".
export function receiptKind() {
  if (!totals.count || totals.queued + totals.checking + totals.uploading) return "";
  const { kept, landed } = sorted();
  if (!kept.length) return "";
  return landed.length === kept.length ? "all" : landed.length ? "some" : "none";
}

export function paintReceipt(kind) {
  const owner = st.link?.ownerName || "the collector";
  const { kept, landed, retry, big, skipped } = sorted();
  const n = kept.length;
  const arrived = landed.length - skipped.length; // skipped files were already there: told apart below

  $("receipt-badge").replaceChildren(icon(kind === "all" ? "check" : kind === "some" ? "triangle-alert" : "x"));
  $("receipt-badge").className = `d3-receipt-badge is-${kind}`;
  paintStack();

  let title;
  let sub;
  if (kind === "all") {
    title = n === 1 ? `Your file is in ${owner}’s Drive` : `All ${n} files are in ${owner}’s Drive`;
    sub = `${fmtBytes(landed.reduce((b, it) => b + it.file.size, 0))} · sent just now. You can close this page.`;
  } else {
    const was = skipped.length ? `${plural(skipped.length, "was", "were")} already in Drive. ` : "";
    const large = big.length ? `${plural(big.length, "was", "were")} too large for this link. ` : "";
    const again = retry.length ? `${plural(retry.length, "file needs", "files need")} a retry before you close this tab.` : "";
    if (kind === "some") {
      title = `${arrived} of ${plural(n, "file", "files")} arrived`;
      sub = `${was}${large}${again}`.trim();
    } else {
      title = n === 1 ? "Your file didn’t arrive" : `None of your ${n} files arrived`;
      sub = `${large}No file finished sending. Nothing was saved in ${owner}’s Drive.`;
    }
  }
  $("receipt-title").textContent = title;
  $("receipt-sub").textContent = sub;

  const card = $("receipt-card");
  card.classList.toggle("hidden", kind === "all");
  if (kind !== "all") {
    const rows = retry.length > ROWS
      ? [failRow(retry[0], `${plural(retry.length, "file", "files")} · ${fmtBytes(retry.reduce((b, it) => b + it.file.size, 0))}`)]
      : retry.map((it) => failRow(it, `${it.file.name} · ${fmtBytes(it.file.size)}`));
    for (const it of big.slice(0, ROWS)) rows.push(note(`${it.file.name} is too large for this link · skipped`));
    for (const it of skipped.slice(0, ROWS)) rows.push(note(`${it.file.name} was already in Drive · skipped`));
    card.replaceChildren(...rows);
  }

  const r = retry.length;
  $("receipt-retry").lastChild.textContent = kind === "none" && r > 1 && r === n ? `Try all ${r} again` : `Retry ${plural(r, "file", "files")}`;
  $("receipt-retry").classList.toggle("hidden", !r);
  $("receipt-more").classList.toggle("hidden", kind !== "all");
  $("receipt-save").classList.toggle("hidden", kind !== "all");
}

const note = (text) => h("p", { class: "d3-receipt-note t-body-small" }, icon("info"), h("span", {}, text));

function failRow(it, label) {
  return h("div", { class: "d3-receipt-row" }, thumb(it), h("div", {}, h("p", { class: "t-body" }, label), h("p", { class: "t-body-small d3-receipt-err" }, (it.stat || "Didn’t send").replace(/ - tap retry$/, ""))));
}

// Up to four of the guest's own photos, fanned out; an empty stack keeps the
// frame. Rebuilt when the queue grows (a second batch brings new photos).
function paintStack() {
  const stack = $("receipt-stack");
  if (stack.dataset.q === String(queue.length)) return;
  const pics = queue.filter((it) => drawable(it.file)).slice(-4);
  stack.querySelectorAll(".d3-thumb").forEach((el) => el.remove());
  stack.dataset.q = String(queue.length);
  stack.dataset.n = String(pics.length);
  stack.prepend(...pics.map((it) => thumb(it)));
}

// Retry re-queues only what can still arrive: an oversize file would be refused again.
export function retryReceipt() {
  for (const it of sorted().retry) retryItem(it);
}

// A plain-text list of what arrived, saved by the browser; nothing is sent anywhere.
export function saveReceipt() {
  const owner = st.link?.ownerName || "the collector";
  const who = $("who").value.trim();
  const { kept, landed } = sorted();
  const text = [
    `${st.link?.label || "Drop"} · ${owner}’s Google Drive`,
    `${who ? `Sent by ${who}, ` : ""}${new Date().toLocaleString()}`,
    `${landed.length} of ${kept.length} files arrived (${fmtBytes(landed.reduce((b, it) => b + it.file.size, 0))})`,
    "",
    ...landed.map((it) => `${it.relativePath || it.file.name}${it.state === "skipped" ? " (already in Drive)" : ""}`),
  ].join("\n");
  const a = h("a", { href: URL.createObjectURL(new Blob([text], { type: "text/plain" })), download: "arukura-receipt.txt" });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
