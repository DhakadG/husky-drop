// One piece of a file to Drive, and the question how much Drive has. The browser sends straight to Google.
import { STALL_MS, st, uploadingList } from "./drop-state.js";
import { setSent } from "./drop-queue.js";
import { schedulePaint } from "./drop-render.js";
import { saveResumeRecord } from "./drop-resume.js";

const QUICK_STALL_MS = 6000; // for a lane that was fast, or right after the network changed
const FAST_LANE = 512 * 1024; // bytes a second; below it silence can be a full buffer, not a dead link

// After another network or a sleeping computer: a request that says nothing for some seconds is dead.
export function nudge() {
  for (const item of uploadingList) item.xhr?.nudge?.();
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
      if (xhr.status === 308) {
        const range = xhr.getResponseHeader("Range");
        const next = range ? parseInt(range.split("-").pop(), 10) + 1 : end;
        item.kept = next;
        setSent(item, next);
        resolve(next);
      } else if (xhr.status === 200 || xhr.status === 201) {
        try {
          item.fileId = JSON.parse(xhr.responseText).id;
          saveResumeRecord(item);
        } catch {
          // The file is in Drive; without its ID only the record fails, and the row says so.
        }
        setSent(item, item.file.size);
        resolve(item.file.size);
      } else {
        const err = new Error(`upload HTTP ${xhr.status}`);
        err.limited = xhr.status === 403 || xhr.status === 429;
        if (xhr.status === 400 || xhr.status === 404 || xhr.status === 410) err.dead = true;
        reject(err);
      }
    };
    xhr.onerror = () => {
      clear();
      reject(new Error("network drop"));
    };
    xhr.ontimeout = () => {
      clear();
      reject(new Error("timeout"));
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
      if (xhr.status === 308) {
        const range = xhr.getResponseHeader("Range");
        resolve(range ? parseInt(range.split("-").pop(), 10) + 1 : 0);
      } else if (xhr.status === 200 || xhr.status === 201) {
        try {
          item.fileId = item.fileId || JSON.parse(xhr.responseText).id;
        } catch {
          // As above.
        }
        resolve(item.file.size);
      } else reject(Object.assign(new Error(`probe HTTP ${xhr.status}`), { status: xhr.status, dead: xhr.status === 404 || xhr.status === 410 }));
    };
    xhr.timeout = STALL_MS;
    xhr.ontimeout = () => reject(new Error("probe timeout"));
    xhr.onerror = () => reject(new Error("probe network"));
    xhr.send();
  });
}
