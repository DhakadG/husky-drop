// Files from a browser to Drive: how much at once, one piece of a file, and the question how much
// Drive has. The browser sends straight to Google. The guest's page and the owner's library share it.
// `on` is what the page does with the news: { speed, moved(bytes), sent(item, bytes), named(item), unnamed(item) }.
import { Speed } from "./drop-speed.js";

export const IS_MOBILE = /android|iphone|ipad|ipod/i.test(navigator.userAgent);
export const MAX_ACTIVE = IS_MOBILE ? 8 : 12; // hard cap on parallel files
// Bytes allowed in flight at once - a memory cap, not a speed knob. Phones
// cannot hold twelve 128 MB chunks; desktops on gigabit can.
export const MEM_WINDOW = IS_MOBILE ? 256 * 1024 * 1024 : 2 * 1024 ** 3;
const MAX_PIECE = (IS_MOBILE ? 64 : 256) * 1024 * 1024;
export const newSpeed = () => new Speed({ max: MAX_ACTIVE, memory: MEM_WINDOW, largest: MAX_PIECE, slow: /2g/.test(navigator.connection?.effectiveType || "") });

const STALL_MS = 20000; // abort a chunk when no progress for this long (upload spec §1.3: 15-20 s)
const QUICK_STALL_MS = 6000; // for a lane that was fast, or right after the network changed
const FAST_LANE = 512 * 1024; // bytes a second; below it silence can be a full buffer, not a dead link

// How many bytes Drive has, by its answer, or -1 when it refused. `unsaid`: what counts when it names no number. With the last byte comes the ID of the file.
function kept(item, xhr, unsaid, on) {
  if (xhr.status === 308) {
    const range = xhr.getResponseHeader("Range");
    return range ? parseInt(range.split("-").pop(), 10) + 1 : unsaid;
  }
  if (xhr.status !== 200 && xhr.status !== 201) return -1;
  try {
    item.fileId ||= JSON.parse(xhr.responseText).id;
    on.named(item);
  } catch {
    on.unnamed(item);
  }
  return item.file.size;
}
function refused({ status }) {
  return Object.assign(new Error(`upload HTTP ${status}`), { answered: true, limited: status === 403 || status === 429, dead: [400, 404, 410].includes(status) });
}

export function putChunk(item, offset, on) {
  return new Promise((resolve, reject) => {
    item.chunk = on.speed.piece();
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
      on.moved(Math.max(0, e.loaded - loaded));
      loaded = e.loaded;
      watch(!all() && on.speed.laneBps > FAST_LANE ? QUICK_STALL_MS : STALL_MS);
      on.sent(item, offset + e.loaded);
    };
    xhr.onload = () => {
      clear();
      const next = kept(item, xhr, end, on);
      if (next < 0) return reject(refused(xhr));
      item.kept = next;
      on.sent(item, next);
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

export function probeOffset(item, on) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", item.uri);
    xhr.setRequestHeader("Content-Range", `bytes */${item.file.size}`);
    xhr.onload = () => {
      const has = kept(item, xhr, 0, on);
      if (has >= 0) return resolve(has);
      reject(Object.assign(new Error(`probe HTTP ${xhr.status}`), { status: xhr.status, dead: xhr.status === 404 || xhr.status === 410 }));
    };
    xhr.timeout = 8000; // a few bytes: on a link that works the answer is there at once
    xhr.ontimeout = () => reject(new Error("probe timeout"));
    xhr.onerror = () => reject(new Error("probe network"));
    xhr.send();
  });
}
