// Drop page shared state. Collections and constants are exported directly
// (mutated in place); scalars that get reassigned live on `st` so every
// module sees the same value.

import { IS_MOBILE, MAX_ACTIVE, MEM_WINDOW, newSpeed } from "./drop-drive.js";

export const $ = (id) => document.getElementById(id);
export const slug = location.pathname.split("/").filter(Boolean).pop();
// Kept in sessionStorage so the Google sign-in round trip (a full reload)
// continues the same visit instead of starting a second one.
export const sessionId = (() => {
  const k = `hd_sid:${slug}`;
  let v = "";
  try {
    v = sessionStorage.getItem(k) || "";
  } catch {}
  if (!v) {
    v = crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    try {
      sessionStorage.setItem(k, v);
    } catch {}
  }
  return v;
})();


export const queue = [];
export const MAX_RETRIES = 8;
export { IS_MOBILE, MAX_ACTIVE, MEM_WINDOW };
export const ATTENTION_STATES = new Set(["error", "warning", "canceled", "skipped"]);

export const totals = {
  count: 0,
  bytes: 0,
  sent: 0,
  queued: 0,
  checking: 0,
  skipped: 0,
  uploading: 0,
  done: 0,
  error: 0,
  warning: 0,
  canceled: 0,
};

export const ATTENTION_CAP = 200;
export const DONE_TAIL = 40;
export const MAX_VISIBLE = 60;
export const uploadingList = [];
export const attention = [];
export const doneRecent = [];
export const leaving = []; // just-finished rows that fade in place before dropping to the done tail


export const RESUME_DB = "husky-drop";
export const RESUME_STORE = "pending";
export const RESUME_MAX_AGE = 6 * 86400 * 1000;
export let resumeRecords = new Map(); // matchKey -> record



export const st = {
  link: null,
  pin: sessionStorage.getItem(`lhdb_pin_${slug}`) || "",
  speed: newSpeed(), // how many files at once
  moved: 0, // bytes that really went, without what a resumed file had already
  limited: false, // Drive said "too many" since the last tick
  active: 0,
  wakeLock: null,
  liveSocket: null,
  lastLiveSend: 0,
  lastQueueNotice: "",
  liveReconnectDelay: 1000,
  liveConnectedOnce: false,
  lastClientError: "",
  errorReports: 0,
  queuePaused: false,
  logFilter: "", // log view picked by the sender; "" lets the page choose
  tailNote: null,
  paintScheduled: false,
  speedBps: 0,
  speedAt: 0,
  speedSent: 0,
  speedHist: [], // last ~24 s of throughput, for the scoreboard sparkline
  etaWin: [], // drop-eta.js samples
  eta: null, // seconds left as of etaAt
  etaAt: 0,
  startedAt: 0,
  finishedAt: 0,
  onState: null, // (item, prev, next) => void; the bench shoots verified files from it
  resumeDb: null,
  networkPaused: false,
};
