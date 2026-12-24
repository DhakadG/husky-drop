import { $, queue, st, totals } from "./drop-state.js";
import { h, icon, fileFamily } from "./drop-utils.js";
import { drawable, thumb, tookV3, tooBig } from "./drop-up-v3.js";
import { retryItem } from "./drop-queue.js";

// The Arukura v3 receipt (drop-v3.html): once nothing is left to send, the
// upload view gives way to "all arrived", "some arrived" or "none arrived".
// The engine has no partial "done" phase (a settled queue with errors stays
// "attention"), so the receipt is worked out here from the queue. Files the
// guest canceled do not count: they chose not to send them. The list of files
// stays beside the receipt, with a Retry or "Upload anyway" on each row.

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const landedState = (it) => it.state === "done" || it.state === "warning" || it.state === "skipped";

function sorted() {
  const kept = queue.filter((it) => it.state !== "canceled");
  return {
    kept,
    landed: kept.filter(landedState),
    // A "warning" file is in Drive but its log did not record; Retry finishes
    // that without sending the bytes again.
    retry: kept.filter((it) => (it.state === "error" && !tooBig(it)) || it.state === "warning"),
    failed: kept.filter((it) => it.state === "error" && !tooBig(it)),
    late: kept.filter((it) => it.state === "warning"),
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
  const { kept, landed, retry, failed, big, skipped } = sorted();
  const n = kept.length;
  const arrived = landed.length - skipped.length; // skipped files were already there: told apart below

  $("receipt-badge").replaceChildren(icon(kind === "all" ? "check" : kind === "some" ? "triangle-alert" : "x"));
  $("receipt-badge").className = `d3-receipt-badge is-${kind}`;
  paintStack();

  let title;
  let sub;
  if (kind === "all") {
    title = n === 1 ? `Your file is in ${owner}’s Drive` : `All ${n} files are in ${owner}’s Drive`;
    const sent = landed.filter((it) => it.state !== "skipped").reduce((b, it) => b + it.file.size, 0);
    const was = skipped.length ? ` ${plural(skipped.length, "was", "were")} already there.` : "";
    const videos = landed.some((it) => fileFamily(it.file.name, it.file.type) === "video") ? " Videos in a shared album get a streaming copy overnight, so they play at once." : "";
    sub = `${sent ? `${fmtBytes(sent)} · sent in ${tookV3()}.` : ""}${was} You can close this page.${videos}`.trim();
  } else {
    const was = skipped.length ? `${plural(skipped.length, "was", "were")} already in Drive. ` : "";
    const large = big.length ? `${plural(big.length, "was", "were")} too large for this link. ` : "";
    const shut = failed.some((it) => /^E_(CLOSED|EXPIRED)$/.test(it.errorCode));
    const again = shut ? `The link closed before ${plural(failed.length, "file", "files")} could go. Ask ${owner} to open it again, then retry.` : failed.length ? `${plural(failed.length, "file needs", "files need")} a retry before you close this tab.` : "";
    if (kind === "some") {
      title = `${arrived} of ${plural(n, "file", "files")} arrived`;
      sub = `${was}${large}${again}`.trim();
    } else {
      title = n === 1 ? "Your file didn’t arrive" : `None of your ${n} files arrived`;
      sub = `${large}No file finished sending. Nothing was saved in ${owner}’s Drive.`;
    }
  }
  const stopped = queue.length - n;
  $("receipt-title").textContent = title;
  $("receipt-sub").textContent = `${sub}${stopped ? ` You canceled ${plural(stopped, "file", "files")}.` : ""}`;

  const r = retry.length;
  $("receipt-retry").lastChild.textContent = kind === "none" && r > 1 && r === n ? `Try all ${r} again` : `Retry ${plural(r, "file", "files")}`;
  $("receipt-retry").classList.toggle("hidden", !r);
  const more = $("receipt-more");
  more.classList.toggle("hidden", queue.some((it) => /^E_(CLOSED|EXPIRED|QUOTA)$/.test(it.errorCode) && it.state === "error") || !$("budget-notice").classList.contains("hidden"));
  more.classList.toggle("is-primary", !r);
  more.classList.toggle("is-secondary", !!r);
  $("receipt-save").classList.toggle("hidden", kind === "none");
}

// Up to four of the guest's own photos, fanned out; an empty stack keeps the
// frame. Rebuilt when the set of photos changes (a new batch, a cancel).
function paintStack() {
  const stack = $("receipt-stack");
  const pics = queue.filter((it) => it.state !== "canceled" && drawable(it.file)).slice(-4);
  const key = pics.map((it) => it.file.name).join("/");
  if (stack.dataset.key === key) return;
  stack.querySelectorAll(".d3-thumb").forEach((el) => el.remove());
  stack.dataset.key = key;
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
