import {
  $,
  ATTENTION_CAP,
  ATTENTION_STATES,
  DONE_TAIL,
  MAX_ACTIVE,
  MAX_RETRIES,
  MEM_WINDOW,
  attention,
  doneRecent,
  leaving,
  queue,
  sessionId,
  slug,
  st,
  totals,
  uploadingList,
} from "./drop-state.js";
import { setConnection } from "./drop.js";
import { saveResumeRecord, deleteResumeRecord } from "./drop-resume.js";
import { crumb, reportError } from "./drop-report.js";
import { probeOffset, putChunk } from "./drop-put.js";
import { schedulePaint, humanError, errorCode } from "./drop-render.js";
import { sendLive, acquireWakeLock, releaseWakeLock } from "./drop-live.js";
import { V3, toast, sleep } from "./drop-utils.js";
import { toast as undoToast } from "./v3-feedback.js";

// Upload engine: queue, concurrency, chunked resumable PUTs, retries,
// cancel/pause, session minting and completion.
export function toggleQueuePause() {
  st.queuePaused = !st.queuePaused;
  $("pause-all").innerHTML = `${uiIcon(st.queuePaused ? "play" : "pause")}${st.queuePaused ? "Resume" : "Pause"}`;
  crumb(st.queuePaused ? "queue paused" : "queue resumed");
  $("pause-all").classList.toggle("active", st.queuePaused);
  sendLive(true);
  schedulePaint();
  if (!st.queuePaused) pump();
}

// The sender field glows until there is a name to send under; the Drive box
// says which folder the files land in.
export function syncNameStep() {
  const name = $("who").value.trim();
  $("sender")?.classList.toggle("named", !!name);
  const own = st.link?.settings?.perUploaderFolders;
  const folder = $("alias")?.value.trim() || name;
  const path = $("tray-path");
  if (path) path.textContent = own && folder ? `your folder: ${folder}` : "the collector's folder";
}

// Going offline pauses the queue without touching the user's own pause; back
// online re-queues what failed meanwhile and resumes.
export function setNetworkPaused(offline) {
  if (st.networkPaused === offline) return;
  st.networkPaused = offline;
  crumb(offline ? "network offline" : "network back");
  $("offline-notice").classList.toggle("hidden", !offline);
  if (offline) {
    setConnection("offline");
    toast("You're offline", "Uploads pause here and resume on their own.", "warn");
  } else {
    setConnection(st.liveSocket && st.liveSocket.readyState === 1 ? "live" : "secure");
    toast("Back online", "Resuming where you left off.", "ok");
    for (const q of queue) if (q.state === "queued") q.retryAt = 0;
    for (const item of [...uploadingList]) stepBack(item); // requests from before are dead, whatever they say
    // Only what failed: what the guest canceled or what is there already stays out.
    for (const q of [...attention]) if (q.state === "error" || (q.state === "warning" && q.fileId)) retryItem(q);
    pump();
  }
  sendLive(true);
  schedulePaint();
}

export function setState(item, next) {
  if (item.state === next) return;
  const prev = item.state;
  totals[item.state]--;
  if (item.state === "uploading") removeFrom(uploadingList, item);
  if (ATTENTION_STATES.has(item.state)) removeFrom(attention, item);

  item.state = next;
  totals[next]++;
  if (next === "uploading") {
    if (!item.stat) item.stat = "starting";
    uploadingList.push(item);
  } else if (ATTENTION_STATES.has(next)) {
    attention.push(item);
    if (attention.length > ATTENTION_CAP) attention.shift();
  } else if (next === "done") {
    item.stat = "";
    doneRecent.push(item);
    if (doneRecent.length > DONE_TAIL) doneRecent.shift();
    leaving.push(item);
    setTimeout(() => {
      removeFrom(leaving, item);
      schedulePaint();
    }, 1400);
  }
  // The court hooks in here to animate; a bug there must never turn a
  // finished upload into a failed one, so it is fenced off.
  try {
    st.onState?.(item, prev, next);
  } catch (err) {
    reportError("court", err, item.file.name);
  }
  schedulePaint();
}

export function removeFrom(list, item) {
  const i = list.indexOf(item);
  if (i !== -1) list.splice(i, 1);
}

export function setSent(item, value) {
  totals.sent += value - item.sent;
  item.sent = value;
}

function itemWeight(item) {
  return Math.min(item.file.size - item.sent, item.chunk || st.speed.piece());
}

function activeWeight() {
  let w = 0;
  for (const it of uploadingList) w += itemWeight(it);
  return w;
}

export function pump() {
  if (st.queuePaused || st.networkPaused) {
    sendLive(true);
    schedulePaint();
    return;
  }
  // Parallelism is a file count (drop-speed.js finds it). The old
  // byte window was concurrency x chunk, so once chunks grew to 128 MB only
  // two files could run at once and a gigabit link sat half idle.
  const now = Date.now();
  while (st.active < st.speed.lanes) {
    const next = queue.find((q) => q.state === "queued" && !(q.retryAt > now));
    if (!next) break;
    const w = Math.min(next.file.size, st.speed.piece());
    if (st.active > 0 && activeWeight() + w > MEM_WINDOW) break;
    st.active++;
    uploadFile(next).finally(() => {
      st.active--;
      if (st.active === 0 && !queue.some((q) => q.state === "queued")) releaseWakeLock();
      pump();
      schedulePaint();
    });
  }
  startTicking();
  if (st.active > 0) acquireWakeLock();
  armRetry(now);
}

// Once a second the engine hears what moved. A timer of its own: a dead link paints nothing.
let ticker = 0;
let heard = { moved: 0, files: 0 };
let crowded = 0; // seconds with more files on the way than there are lanes
function startTicking() {
  if (!ticker && st.active) ticker = setInterval(tick, 1000);
}
function tick() {
  if (!st.active) {
    clearInterval(ticker);
    ticker = 0;
    return;
  }
  const files = totals.done + totals.warning;
  const now = Date.now();
  const word = st.speed.tick({
    t: now, bytes: st.moved - heard.moved, files: Math.max(0, files - heard.files), limited: st.limited,
    running: st.active, waiting: queue.filter((q) => q.state === "queued" && !(q.retryAt > now)).length,
  });
  heard = { moved: st.moved, files };
  st.limited = false;
  if (word) crumb(`the link is ${word}`);
  // A big piece could take minutes on the new link: the lanes that are too many stop now and go on later.
  crowded = st.active > st.speed.lanes ? crowded + 1 : 0;
  if (word === "slower" || crowded > 15) {
    crowded = 0;
    for (const item of uploadingList.slice(st.speed.lanes)) stepBack(item);
  }
  if (st.active < st.speed.lanes) pump(); // more lanes, or smaller pieces left room for one
  schedulePaint();
}
function stepBack(item) {
  if (!item.xhr) return;
  item.yields = true;
  item.xhr.abort();
}

// Back to the queue without a failure, to go on where Drive is.
function requeue(item, reprobe) {
  item.yields = false;
  item.retryAt = 0;
  item.reprobe = reprobe;
  item.stat = "";
  setState(item, "queued");
}
// The network went away, not the file: that costs no retry, as long as Drive got more since the last time.
function isFree(item, err) {
  if (item.yields || st.networkPaused) return true;
  if (!err.stalled || (item.kept || 0) <= (item.freeAt ?? -1)) return false;
  item.freeAt = item.kept || 0;
  return true;
}

// Nothing moved for any file since this one failed last: the link is dead, not the file. For some
// 15 minutes that costs no retry either, since a phone does not always say that it is offline.
function isSilent(item, err) {
  if (err.answered || err.status) return false;
  item.quiet = st.moved === item.quietAt ? (item.quiet || 0) + 1 : 0;
  item.quietAt = st.moved;
  return item.quiet > 0 && item.quiet < 80;
}

// A file whose chunk or session failed waits out its backoff in the queue,
// not in its lane: a file that keeps failing must never hold a lane the rest
// of the queue could use (it once held both of the two lanes left after the
// controller cut back, and 21 good files sat waiting behind it).
export function backoffMs(retries) {
  return Math.min(30000, 1000 * 2 ** retries);
}

function park(item, err) {
  const wait = backoffMs(item.retries);
  item.retryAt = Date.now() + wait;
  item.reprobe = !!item.uri;
  item.stat = `${humanError(err).replace(/ - tap retry$/, "")} · retrying in ${Math.round(wait / 1000)}s`;
  window.dropTrekker?.track("upload_retry", item.file.name, { retry: item.retries, status: err.status || 0, chunk: item.chunk, uploadSessionId: sessionId });
  setState(item, "queued");
}

let retryTimer = 0;
function armRetry(now) {
  let due = Infinity;
  for (const q of queue) if (q.state === "queued" && q.retryAt > now) due = Math.min(due, q.retryAt);
  clearTimeout(retryTimer);
  if (due < Infinity) retryTimer = setTimeout(pump, due - now + 25);
}

// Worth another go: anything a chunk PUT throws (Drive answers rate limits
// with 403 as well as 429/5xx), and session or network failures that are not
// the server saying no (4xx).
export function isTransient(err) {
  if (err.chunk) return true;
  const status = Number(err.status) || 0;
  return !status || status === 408 || status === 429 || status >= 500;
}

async function uploadFile(item) {
  const { run } = item;
  const gone = () => item.run !== run; // canceled, also when it goes again by now
  item.canceled = false;
  item.stat = "";
  setState(item, "uploading");
  window.dropTrekker?.track("upload_start", item.file.name, { size: item.file.size, mime: item.file.type || "", resumed: !!item.resumedUri, uploadSessionId: sessionId });
  schedulePaint();
  try {
    await ensureSession(item);
    if (gone()) return;
    prefetchNextSessions();

    let offset = item.sent;
    if (item.resumedUri) {
      item.stat = "checking previous upload";
      schedulePaint();
      try {
        offset = item.kept = await probeOffset(item);
        setSent(item, offset);
        if (offset > 0) {
          toast("Resuming upload", `${item.file.name} continues from ${fmtBytes(offset)}.`, "ok");
          window.dropTrekker?.track("upload_resumed", item.file.name, { offset, size: item.file.size, uploadSessionId: sessionId });
        }
      } catch {
        item.uri = null;
        setSent(item, 0);
        offset = 0;
        await ensureSession(item);
      }
      item.resumedUri = false;
    } else if (item.reprobe) {
      // Back from a backoff: ask Drive how much it kept. A dead session starts
      // over; anything else (still offline) goes back to waiting.
      item.reprobe = false;
      try {
        offset = item.kept = await probeOffset(item);
        setSent(item, offset);
      } catch (err) {
        if (!err.dead) throw Object.assign(err, { chunk: true });
        item.uri = null;
        setSent(item, 0);
        offset = 0;
        await ensureSession(item);
      }
    }

    while (offset < item.file.size) {
      if (gone()) return;
      try {
        offset = await putChunk(item, offset);
        const milestone = Math.min(100, Math.floor((offset / Math.max(1, item.file.size)) * 4) * 25);
        if (milestone > (item._telemetryMilestone || 0)) {
          item._telemetryMilestone = milestone;
          window.dropTrekker?.track("upload_progress", item.file.name, { percent: milestone, sent: offset, size: item.file.size, chunk: item.chunk, uploadSessionId: sessionId });
        }
        item.retries = 0;
        // Fewer lanes than files on the way: this one waits, and goes on from here.
        if (offset < item.file.size && st.active > st.speed.lanes) return requeue(item, false);
      } catch (err) {
        if (gone()) return;
        st.limited ||= err.limited;
        // A session Drive no longer knows starts over, a few times at most:
        // a link that keeps answering 404 must not spin without a pause.
        if (err.dead && (item.restarts = (item.restarts || 0) + 1) <= 3) {
          item.uri = null;
          setSent(item, 0);
          offset = 0;
          await ensureSession(item);
          continue;
        }
        err.chunk = true;
        throw err;
      }
    }

    setSent(item, item.file.size);
    // Bytes are in Drive; the record is not filed yet. Upload spec §1.3: say
    // "verifying" rather than sitting at 100% or claiming done early.
    item.stat = "verifying";
    schedulePaint();
    window.dropTrekker?.track("upload_bytes_complete", item.file.name, { size: item.file.size, retries: item.retries || 0, uploadSessionId: sessionId });
    await finalizeComplete(item);
  } catch (err) {
    if (gone()) return;
    if (err.chunk && isFree(item, err)) return requeue(item, true);
    if (err.chunk && isSilent(item, err)) {
      requeue(item, true);
      item.stat = "waiting for the network";
      item.retryAt = Date.now() + 3000;
      return;
    }
    if (err.status !== 413 && isTransient(err) && ++item.retries <= MAX_RETRIES) return park(item, err);
    if (err.status === 413) {
      st.queuePaused = true;
      $("pause-all").innerHTML = `${uiIcon("play")}Resume`;
      $("budget-notice").classList.remove("hidden");
    }
    item.stat = humanError(err);
    item.errorCode = errorCode(err);
    item.errorDetail = String(err?.message || err).slice(0, 300);
    setState(item, "error");
    crumb(`upload failed: ${item.file.name} - ${err?.message || err}`);
    reportError("upload", err, item.file.name);
    window.dropTrekker?.track("upload_error", item.file.name, { size: item.file.size, status: err.status || 0, message: String(err.message || err).slice(0, 120), retries: item.retries || 0, uploadSessionId: sessionId });
    toast("Couldn't upload a file", `${item.file.name}: ${humanError(err)}`, "err");
  }
}

export function sessionBody(item) {
  return JSON.stringify({
    linkId: slug,
    pin: st.pin,
    filename: item.file.name,
    size: item.file.size,
    mimeType: item.file.type || "application/octet-stream",
    uploaderName: $("who").value.trim(),
    uploaderAlias: $("alias")?.value.trim() || "",
    sessionId,
    relativePath: st.link.settings?.perUploaderFolders ? "" : item.relativePath || "",
    queueCount: totals.count,
    queueBytes: totals.bytes,
    // The Drive resumable session is CORS-bound to this page's origin; the
    // Worker cannot always see it (wrangler dev rewrites Host and Origin to
    // the configured route), so the browser states it explicitly.
    pageOrigin: location.origin,
  });
}

export async function ensureSession(item) {
  if (item.uri) return;
  const r = await fetch("/api/session", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: sessionBody(item),
    signal: AbortSignal.timeout?.(30000), // a dead link must not keep the lane
  });
  const d = await r.json().catch(() => ({}));
  if (r.status === 429) throw Object.assign(new Error(`locked for ${d.retryAfter || 60}s`), { status: 429 });
  if (!r.ok) {
    const error = new Error(d.error || `session HTTP ${r.status}`);
    error.status = r.status;
    throw error;
  }
  item.uri ||= d.sessionUri; // canceled and gone again: the first answer may be the late one
  window.dropTrekker?.track("upload_session_created", item.file.name, { size: item.file.size, mime: item.file.type || "", uploadSessionId: sessionId });
  saveResumeRecord(item);
}

export function prefetchNextSessions() {
  let spare = 0;
  for (const q of queue) {
    if (q.state === "queued" && q.uri) spare++;
  }
  // Keep a Drive session ready for every slot that could open next, so a
  // small file never sits in an active slot waiting on the Worker round-trip.
  let want = MAX_ACTIVE - spare;
  if (want <= 0) return;
  for (const next of queue) {
    if (want <= 0) break;
    if (next.state !== "queued" || next.uri || next._prefetching) continue;
    want--;
    next._prefetching = true;
    fetch("/api/session", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: sessionBody(next),
    })
      .then((r) => r.json())
      .then((d) => {
        if (d.sessionUri) {
          next.uri ||= d.sessionUri; // the file may have started with one of its own by now
          saveResumeRecord(next);
        }
      })
      .catch(() => {})
      .finally(() => {
        next._prefetching = false;
      });
  }
}

// The bytes are already in Drive by now; this only files the record. Retry
// transient failures so one flaky moment does not park the file in "warning"
// and leave the whole queue reading "Uploading" forever.
async function finalizeComplete(item, attempt = 0) {
  const r = await fetch("/api/complete", {
    method: "POST",
    signal: AbortSignal.timeout?.(30000),
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      linkId: slug,
      filename: item.file.name,
      size: item.file.size,
      mimeType: item.file.type,
      uploader: $("who").value.trim(),
      fileId: item.fileId || "",
      sessionId,
      lastModified: item.file.lastModified || 0,
    }),
  }).catch(() => null);
  if (r?.ok) {
    window.dropTrekker?.track("upload_complete", item.file.name, { size: item.file.size, mime: item.file.type || "", fileId: item.fileId || "", uploadSessionId: sessionId });
    item.stat = "";
    if (item.state !== "done") {
      setState(item, "done");
      sendLive(true);
    } else schedulePaint();
    deleteResumeRecord(item);
    return;
  }
  // 4xx means the record itself is wrong (size mismatch, wrong link); only
  // network failures and 5xx are worth another go.
  if ((!r || r.status >= 500) && attempt < 4) {
    // The bytes are in; nothing left needs bandwidth, so the lane goes back
    // to the queue while this retries.
    sleep(1000 * 2 ** attempt).then(() => finalizeComplete(item, attempt + 1));
    return;
  }
  item.stat = "Drive saved - log delayed";
  setState(item, "warning");
}

export function retryItem(item) {
  if (!ATTENTION_STATES.has(item.state)) return;
  item.canceled = false;
  item.retries = 0;
  item.restarts = 0;
  item.retryAt = 0;
  item.reprobe = !!item.uri; // the browser sent more than Drive kept
  if (item.state === "skipped") {
    // "Upload anyway" for a preflight duplicate.
    item.duplicateOf = "";
    item.stat = "";
    setState(item, "queued");
    pump();
    return;
  }
  if (item.fileId) {
    item.stat = "verifying";
    setState(item, "uploading");
    finalizeComplete(item);
  } else {
    item.stat = "";
    setState(item, "queued");
    pump();
  }
}

export function cancelItem(item) {
  if (item.state === "done" || item.state === "canceled") return;
  item.canceled = true;
  item.run = (item.run || 0) + 1;
  try {
    item.xhr?.abort();
  } catch {}
  item.xhr = null;
  item.stat = "canceled";
  setState(item, "canceled");
}

export function retryAll() {
  let n = 0;
  for (const it of queue) {
    if (ATTENTION_STATES.has(it.state)) {
      retryItem(it);
      n++;
    }
  }
  if (n) toast("Retrying", `${n} file${n === 1 ? "" : "s"} re-queued.`, "ok");
}

export function cancelAll() {
  const stopped = queue.filter((it) => it.state === "queued" || it.state === "uploading");
  stopped.forEach(cancelItem);
  if (!stopped.length) return;
  const words = `${stopped.length} file${stopped.length === 1 ? "" : "s"} canceled`;
  if (!V3) return toast("Canceled", words, "warn");
  undoToast(words, { kind: "undo", ms: 8000, onAction: () => stopped.forEach(retryItem) });
}
