import {
  $,
  queue,
  st,
  totals,
} from "./drop-state.js";
import { sendLive } from "./drop-live.js";
import { icon, toast } from "./drop-utils.js";
import { bytesLeft, sampleEta, smoothEta } from "./drop-eta.js";
import { failedV3, renderUploadV3 } from "./drop-up-v3.js";

// When the page is painted, how fast it goes, and which phase it is in. What the guest sees is in drop-up-v3.js.

export function schedulePaint() {
  if (st.paintScheduled) return;
  st.paintScheduled = true;
  // A hidden tab gets no frames, and the end of an upload must be noticed there too.
  if (document.hidden) setTimeout(flush, 100);
  else requestAnimationFrame(flush);
}

export function flush() {
  st.paintScheduled = false;
  updateSpeed();
  renderUploadV3();
  renderSummary();
  sendLive(false);
}

export function updateSpeed() {
  const now = Date.now();
  if (!st.speedAt) {
    st.speedAt = now;
    st.speedSent = st.moved;
    return;
  }
  const dt = (now - st.speedAt) / 1000;
  if (dt < 1) return;
  const inst = Math.max(0, (st.moved - st.speedSent) / dt);
  st.speedBps = st.speedBps ? st.speedBps * 0.6 + inst * 0.4 : inst;
  const est = sampleEta(st.etaWin, { t: now, sent: st.moved, files: totals.done + totals.warning }, { bytes: bytesLeft(queue), files: totals.queued + totals.checking + totals.uploading });
  st.eta = smoothEta(st.eta, est, dt);
  st.etaAt = now;
  st.speedAt = now;
  st.speedSent = st.moved;
}

export function renderSummary() {
  // Skipped files (already in Drive) never send bytes: count them as landed,
  // not as missing progress.
  const landed = totals.done + totals.warning + totals.skipped;
  const inFlight = totals.queued + totals.checking + totals.uploading;
  const settled = totals.count > 0 && !inFlight;
  const completed = settled && landed === totals.count;
  document.body.dataset.phase = phaseOf(completed);

  $("pause-all").classList.toggle("hidden", !inFlight);
  $("cancel-all").classList.toggle("hidden", !(totals.queued + totals.uploading));
  const failed = failedV3();
  $("retry-all").classList.toggle("hidden", failed === 0);
  $("retry-all").replaceChildren(icon("refresh-cw"), `Retry ${failed} failed`);
  maybeQueueNotice();
}

function phaseOf(completed) {
  if (!totals.count) return "ready";
  if (completed) return "done";
  if (st.networkPaused) return "offline";
  if (!$("budget-notice").classList.contains("hidden")) return "budget";
  if (st.queuePaused) return "paused";
  return totals.error ? "attention" : "uploading";
}

// The row shows what the uploader can act on, never a stack-trace fragment;
// the raw message still goes to the admin via reportError().
// Short codes for the error taxonomy (upload spec §1.4); the plain line
// comes from humanError(), the raw message sits in the row's title.
export function errorCode(err) {
  const status = Number(err?.status) || 0;
  const message = String(err?.message || "");
  if (/stalled/i.test(message)) return "E_STALL";
  if (/timeout/i.test(message)) return "E_TIMEOUT";
  if (!navigator.onLine || /network|offline|failed to fetch|probe/i.test(message)) return "E_NET";
  if (status === 401) return "E_AUTH";
  if (status === 403) return "E_CLOSED";
  if (status === 410) return "E_EXPIRED";
  if (status === 413) return "E_BUDGET";
  if (status === 507) return "E_QUOTA";
  if (status === 400 || status === 404 || /dead|unsupported|corrupt/i.test(message)) return "E_REJECTED";
  if (status >= 500 || /is not defined|TypeError|internal error|KV/i.test(message)) return "E_SERVER";
  return "E_UNKNOWN";
}

export function humanError(err) {
  const status = Number(err?.status) || 0;
  const message = String(err?.message || "");
  if (!navigator.onLine || /network|offline|failed to fetch|probe/i.test(message)) return "Connection dropped - tap retry";
  if (status === 401) return "Sign-in expired - reload the page";
  if (status === 403) return "This link no longer accepts uploads";
  if (status === 410) return "This link has closed";
  if (status === 413) return "Upload budget reached";
  if (status === 507) return "The collector's Drive is full";
  if (status >= 500 || /is not defined|TypeError|internal error|KV/i.test(message)) return "Server hiccup - tap retry";
  if (/too large/i.test(message)) return "File too large for this link";
  return message && message.length < 60 && !/[{}<>]/.test(message) ? message : "Couldn't upload - tap retry";
}

export function maybeQueueNotice() {
  const stateKey = `${totals.done}:${totals.error}:${totals.warning}:${totals.canceled}:${totals.skipped}:${totals.checking}:${totals.count}:${st.active}`;
  if (totals.checking) return;
  if (!totals.count || st.active !== 0 || stateKey === st.lastQueueNotice) return;
  st.lastQueueNotice = stateKey;
  if (queue.some((it) => it.state === "error" && /^E_(CLOSED|EXPIRED)$/.test(it.errorCode))) return; // the notice says it, and Retry cannot help
  if (totals.error) {
    const need = totals.error;
    toast(`${need} file${need === 1 ? "" : "s"} need attention`, "Tap a row's retry button to resend it.", "err");
  } else if (totals.warning) {
    toast("Upload needs verification", "Drive received the files; tap retry to finish the dashboard log.", "warn");
  } else if (totals.done && totals.done + totals.canceled === totals.count) {
    toast("Upload complete", `${totals.done} file${totals.done === 1 ? "" : "s"} saved to Drive.`, "ok");
  }
}
