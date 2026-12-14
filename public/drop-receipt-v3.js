import { $, queue, st, totals } from "./drop-state.js";
import { h, icon } from "./drop-utils.js";
import { thumb } from "./drop-up-v3.js";

// The Arukura v3 receipt (drop-v3.html): once nothing is left to send, the
// upload view gives way to "all arrived", "some arrived" or "none arrived".
// The engine has no partial "done" phase (a settled queue with errors stays
// "attention"), so the receipt is worked out here from the queue.

const ROWS = 3; // failed files listed one by one; more than this become one summary row
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// "all" | "some" | "none" once the queue has settled, else "".
export function receiptKind() {
  const inFlight = totals.queued + totals.checking + totals.uploading;
  if (!totals.count || inFlight) return "";
  const landed = totals.done + totals.warning + totals.skipped;
  return landed === totals.count ? "all" : landed ? "some" : "none";
}

export function paintReceipt(kind) {
  const owner = st.link?.ownerName || "the collector";
  const failed = queue.filter((it) => it.state === "error" || it.state === "canceled");
  const skipped = queue.filter((it) => it.state === "skipped");
  const arrived = totals.done + totals.warning; // skipped files were already there: told apart below

  $("receipt-badge").replaceChildren(icon(kind === "all" ? "check" : kind === "some" ? "triangle-alert" : "x"));
  $("receipt-badge").className = `d3-receipt-badge is-${kind}`;
  paintStack();

  let title;
  let sub;
  if (kind === "all") {
    title = totals.count === 1 ? `Your file is in ${owner}’s Drive` : `All ${totals.count} files are in ${owner}’s Drive`;
    sub = `${fmtBytes(totals.bytes)} · sent just now. You can close this page.`;
  } else if (kind === "some") {
    title = `${arrived} of ${plural(totals.count, "file", "files")} arrived`;
    const was = skipped.length ? `${plural(skipped.length, "was", "were")} already in Drive. ` : "";
    sub = `${was}${plural(failed.length, "file needs", "files need")} a retry before you close this tab.`;
  } else {
    title = totals.count === 1 ? "Your file didn’t arrive" : `None of your ${totals.count} files arrived`;
    sub = `No file finished sending. Nothing was saved in ${owner}’s Drive.`;
  }
  $("receipt-title").textContent = title;
  $("receipt-sub").textContent = sub;

  const card = $("receipt-card");
  card.classList.toggle("hidden", kind === "all");
  if (kind !== "all") {
    const rows = failed.length > ROWS
      ? [failRow(failed[0], `${plural(failed.length, "file", "files")} · ${fmtBytes(failed.reduce((n, it) => n + it.file.size, 0))}`)]
      : failed.map((it) => failRow(it, `${it.file.name} · ${fmtBytes(it.file.size)}`));
    for (const it of skipped.slice(0, ROWS)) {
      rows.push(h("p", { class: "d3-receipt-note t-body-small" }, icon("info"), h("span", {}, `${it.file.name} was already in Drive · skipped`)));
    }
    card.replaceChildren(...rows);
  }

  const n = failed.length;
  $("receipt-retry").lastChild.textContent = kind === "none" && n > 1 ? `Try all ${n} again` : `Retry ${plural(n, "file", "files")}`;
  $("receipt-retry").classList.toggle("hidden", kind === "all");
  $("receipt-more").classList.toggle("hidden", kind !== "all");
  $("receipt-save").classList.toggle("hidden", kind !== "all");
}

function failRow(it, label) {
  return h("div", { class: "d3-receipt-row" }, thumb(it), h("div", {}, h("p", { class: "t-body" }, label), h("p", { class: "t-body-small d3-receipt-err" }, (it.stat || "Didn’t send").replace(/ - tap retry$/, ""))));
}

// Up to four of the guest's own photos, fanned out; an empty stack keeps the frame.
function paintStack() {
  const stack = $("receipt-stack");
  if (stack.dataset.n) return;
  const pics = queue.filter((it) => it.file instanceof Blob && /^image\//.test(it.file.type)).slice(-4);
  stack.dataset.n = String(pics.length);
  stack.prepend(...pics.map((it) => thumb(it)));
}

// A plain-text list of what arrived, saved by the browser; nothing is sent anywhere.
export function saveReceipt() {
  const owner = st.link?.ownerName || "the collector";
  const who = $("who").value.trim();
  const landed = queue.filter((it) => ["done", "warning", "skipped"].includes(it.state));
  const text = [
    `${st.link?.label || "Drop"} · ${owner}’s Google Drive`,
    `${who ? `Sent by ${who}, ` : ""}${new Date().toLocaleString()}`,
    `${landed.length} of ${totals.count} files arrived (${fmtBytes(landed.reduce((n, it) => n + it.file.size, 0))})`,
    "",
    ...landed.map((it) => `${it.relativePath || it.file.name}${it.state === "skipped" ? " (already in Drive)" : ""}`),
  ].join("\n");
  const a = h("a", { href: URL.createObjectURL(new Blob([text], { type: "text/plain" })), download: "arukura-receipt.txt" });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
