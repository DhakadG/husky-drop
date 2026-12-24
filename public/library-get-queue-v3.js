// The download manager's engine: a queue of files, a few at once, each going on where it stopped.
// No page here; library-get-manager-v3.js draws it.
import { openSink, openSpot } from "./library-get-disk-v3.js";

const STALL_MS = 30_000; // after a change of network a request can hang without an error
const REFUSED = 8; // times that the server may say no in a row; a lost connection may last for hours
const STOPS = { QuotaExceededError: "full", NotAllowedError: "permission", NotFoundError: "folder" };

const wrong = (why, more) => Object.assign(new Error(why), { why, ...more });
const final = (why) => wrong(why, { final: true });

// Ends early when the network is back, or when the file is paused.
function rest(ms, signal) {
  return new Promise((done, stop) => {
    if (signal.aborted) return stop(signal.reason);
    const end = () => {
      clearTimeout(timer);
      removeEventListener("online", end);
      signal.removeEventListener("abort", end);
      signal.aborted ? stop(signal.reason) : done();
    };
    const timer = setTimeout(end, ms);
    addEventListener("online", end);
    signal.addEventListener("abort", end);
  });
}

// What came back must be the bytes that were asked for. Anything else must not reach the file.
async function checked(res, sink, size) {
  if (res.status === 206) {
    const [, from, all] = (/^bytes (\d+)-\d+\/(\d+)$/.exec(res.headers.get("content-range") || "") || []).map(Number);
    if (all !== size) throw all ? final("changed") : wrong("drive", { refused: true });
    if (from !== sink.got) throw wrong("drive", { refused: true });
    return res.body;
  }
  if (res.status === 200) {
    if (Number(res.headers.get("content-length")) !== size) throw res.headers.get("etag") ? final("changed") : wrong("drive", { refused: true });
    if (sink.got) await sink.restart(); // all of it, from the start: the file is another one now
    return res.body;
  }
  if (res.status === 401) throw wrong("signin", { stop: true });
  if (res.status === 416) throw final("changed");
  const { code } = await res.json().catch(() => ({}));
  if (["access", "google", "quota", "abuse"].includes(code)) throw final(code);
  if (code === "disconnected") throw wrong("disconnected", { stop: true });
  throw wrong("drive", { refused: true });
}

// files: [{ id, name, dirs, size, rev, url }], with state "queued" or "done". marks: Map of id to what was written down.
export function createQueue({ dir, files, marks, note, changed = () => {}, stopped = () => {}, checkpoint, stallMs = STALL_MS, backoff = (n) => Math.min(30_000, 1000 * 2 ** n) }) {
  const active = new Set();
  const queue = { files, lanes: 3, rate: 0, running: false, moved: 0, why: "" };
  let next = 0; // when the speed limit lets the next bytes in
  let idle = [];

  const slow = async (bytes, signal) => {
    if (!queue.rate) return;
    next = Math.max(Date.now(), next) + (bytes / queue.rate) * 1000;
    const ms = next - Date.now();
    if (ms > 20) await rest(ms, signal);
  };

  async function fetchInto(f, sink) {
    const hung = new AbortController();
    const signal = AbortSignal.any([f.abort.signal, hung.signal]);
    let last = Date.now();
    const watch = setInterval(() => {
      if (sink.busy) last = Date.now();
      else if (Date.now() - last > stallMs) hung.abort(wrong("stalled"));
    }, stallMs / 6);
    try {
      const res = await fetch(f.url, { signal, cache: "no-store", headers: { range: `bytes=${sink.got}-`, ...(sink.got && f.etag && { "if-range": f.etag }) } });
      const body = await checked(res, sink, f.size);
      const etag = res.headers.get("etag") || "";
      if (etag !== f.etag) await f.write({ rev: f.rev, name: f.as, etag }); // after a reload too, the rest must be of the same file
      f.etag = etag;
      f.waiting = false;
      await body.pipeTo(new WritableStream({
        async write(chunk) {
          last = Date.now();
          await sink.add(chunk).catch((error) => {
            throw Object.assign(error, { disk: true }); // trying the network again would not help
          });
          f.got = sink.got;
          queue.moved += chunk.byteLength;
          changed();
          await slow(chunk.byteLength, signal);
          last = Date.now();
        },
      }), { signal });
    } finally {
      clearInterval(watch);
    }
    if (sink.got < f.size) throw wrong("drive", { refused: true }); // it ended early
  }

  async function bytes(f, sink, tries = 0) {
    const before = sink.got;
    try {
      await fetchInto(f, sink);
    } catch (error) {
      const again = sink.got > before ? 0 : tries + 1;
      if (f.abort.signal.aborted || error.final || error.stop || error.disk || (error.refused && again >= REFUSED)) throw error;
      f.waiting = true;
      changed();
      await rest(backoff(again), f.abort.signal);
      return bytes(f, sink, again);
    }
  }

  async function take(f) {
    const write = async (mark) => {
      marks.set(f.id, mark);
      await note(f.id, mark);
    };
    const spot = await openSpot(dir, f, marks.get(f.id), write);
    Object.assign(f, { write, as: spot.name, etag: marks.get(f.id)?.etag || "" });
    f.got = spot.have;
    if (spot.handle && (spot.have < f.size || !f.size)) {
      const sink = await openSink(spot.handle, spot.have, f.size, checkpoint);
      try {
        if (f.size) await bytes(f, sink);
      } catch (error) {
        await sink.close().catch((e) => console.warn("The last part was not kept.", e.message));
        f.got = sink.saved;
        throw error;
      }
      await sink.close();
      if ((await spot.handle.getFile()).size !== f.size) throw final("disk");
    }
    await write({ rev: f.rev, name: spot.name, done: true });
  }

  function broke(f, error) {
    if (f.abort.signal.aborted) return void (f.state = f.skip ? "skipped" : "queued");
    const why = error.stop ? error.why : STOPS[error.name];
    if (why) {
      f.state = "queued";
      return queue.pause(why);
    }
    f.state = "failed";
    f.why = error.name === "NoModificationAllowedError" ? "inuse" : error.why || "disk";
    console.warn("A file did not arrive.", f.name, error.message);
  }

  function start(f) {
    Object.assign(f, { state: "going", why: "", waiting: false, abort: new AbortController() });
    active.add(f);
    take(f)
      .then(() => Object.assign(f, { state: "done", got: f.size }), (error) => broke(f, error))
      .finally(() => {
        f.waiting = false;
        active.delete(f);
        fill();
        changed(true);
      });
  }

  function fill() {
    while (queue.running && active.size < queue.lanes) {
      const f = files.find((one) => one.state === "queued");
      if (!f) break;
      start(f);
    }
    if (active.size) return;
    const over = queue.running;
    queue.running = false;
    for (const done of idle.splice(0)) done();
    if (over) stopped("end");
  }

  queue.go = () => {
    Object.assign(queue, { running: true, why: "" });
    fill();
    changed(true);
  };
  // Resolves when what is here has been written to the disk.
  queue.pause = (why = "") => {
    const was = queue.running;
    Object.assign(queue, { running: false, why });
    for (const f of active) f.abort.abort(wrong("paused"));
    changed(true);
    if (was && why) stopped(why);
    return active.size ? new Promise((done) => idle.push(done)) : Promise.resolve();
  };
  queue.setLanes = (n) => {
    queue.lanes = n;
    if (queue.running) fill();
  };
  queue.first = (f) => {
    files.splice(files.indexOf(f), 1);
    files.unshift(f);
    changed(true);
  };
  queue.skip = (f) => {
    f.skip = true;
    if (active.has(f)) f.abort.abort(wrong("paused"));
    else f.state = "skipped";
    changed(true);
  };
  queue.retry = (list) => {
    for (const f of list) Object.assign(f, { state: "queued", why: "", skip: false });
    changed(true);
    if (queue.running) fill();
  };
  return queue;
}
