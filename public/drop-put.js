// One piece of a file to Drive, and the question how much Drive has. The browser sends straight to Google.
import { STALL_MS, st, uploadingList } from "./drop-state.js";
import { setSent } from "./drop-queue.js";
import { schedulePaint } from "./drop-render.js";
import { crumb } from "./drop-report.js";
import { saveResumeRecord } from "./drop-resume.js";

const QUICK_STALL_MS = 6000; // for a lane that was fast, or right after the network changed
const FAST_LANE = 512 * 1024; // bytes a second; below it silence can be a full buffer, not a dead link

// After another network or a sleeping computer: a request that says nothing for some seconds is dead.
export function nudge() {
  for (const item of uploadingList) item.xhr?.nudge?.();
}

// How many bytes Drive has, by its answer, or -1 when it refused. `unsaid`: what counts when it names no number. With the last byte comes the ID of the file.
function kept(item, xhr, unsaid) {
  if (xhr.status === 308) {
    const range = xhr.getResponseHeader("Range");
    return range ? parseInt(range.split("-").pop(), 10) + 1 : unsaid;
  }
  if (xhr.status !== 200 && xhr.status !== 201) return -1;
  try {
    item.fileId ||= JSON.parse(xhr.responseText).id;
    saveResumeRecord(item);
  } catch {
    crumb(`Drive has ${item.file.name}, but gave no ID`); // then only the record fails, and the row says so
  }
  return item.file.size;
}
function refused({ status }) {
  return Object.assign(new Error(`upload HTTP ${status}`), { answered: true, limited: status === 403 || status === 429, dead: [400, 404, 410].includes(status) });
}

export function putChunk(item, offset) {
  return new Promise((resolve, reject) => {
    item.chunk = st.speed.piece();
    const end = Math.min(offset + item.chunk, item.file.size);
    const xhr = new XMLHttpRequest();
    item.xhr = xhr;
    xhr.open("PUT", item.uri);
    xhr.setRequestHeader("Content-Range", `bytes ${offset}-${end - 1}/${item.file.size}`);
    const clear = () => {
      if (item.xhr === xhr) item.xhr = null;
      clearTimeout(stallTimer);
    };
    let stallTimer = 0;
    let loaded = 0;
    const watch = (ms) => {
      clearTimeout(stallTimer);
      stallTimer = setTimeout(() => xhr.abort(), ms);
    };
    const all = () => loaded >= end - offset; // then it waits for the answer of Drive, which takes its time
    watch(STALL_MS);
    xhr.nudge = () => all() || watch(QUICK_STALL_MS);
    xhr.upload.onprogress = (e) => {
      st.moved += Math.max(0, e.loaded - loaded);
      loaded = e.loaded;
      watch(!all() && st.speed.laneBps > FAST_LANE ? QUICK_STALL_MS : STALL_MS);
      item.stat = "";
      setSent(item, offset + e.loaded);
      schedulePaint();
    };
    xhr.onload = () => {
      clear();
      const next = kept(item, xhr, end);
      if (next < 0) return reject(refused(xhr));
      item.kept = next;
      setSent(item, next);
      resolve(next);
    };
    xhr.onerror = () => {
      clear();
      reject(new Error("network drop"));
    };
    xhr.onabort = () => {
      clear();
      reject(item.canceled ? new Error("canceled") : Object.assign(new Error("stalled"), { stalled: true }));
    };
    xhr.send(item.file.slice(offset, end));
  });
}

export function probeOffset(item) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", item.uri);
    xhr.setRequestHeader("Content-Range", `bytes */${item.file.size}`);
    xhr.onload = () => {
      const has = kept(item, xhr, 0);
      if (has >= 0) return resolve(has);
      reject(Object.assign(new Error(`probe HTTP ${xhr.status}`), { status: xhr.status, dead: xhr.status === 404 || xhr.status === 410 }));
    };
    xhr.timeout = 8000; // a few bytes: on a link that works the answer is there at once
    xhr.ontimeout = () => reject(new Error("probe timeout"));
    xhr.onerror = () => reject(new Error("probe network"));
    xhr.send();
  });
}
