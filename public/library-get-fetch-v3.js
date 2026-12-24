// Gets one file whole, however often the line drops. `run` is the queue it belongs to.
import { openSink, openSpot } from "./library-get-disk-v3.js";

const REFUSED = 8; // times that the server may say no in a row; a lost connection may last for hours
const LASTING = new Set(["access", "google", "quota", "abuse"]);

export const wrong = (why, more) => Object.assign(new Error(why), { why, ...more });
const final = (why) => wrong(why, { final: true });
const refused = () => wrong("drive", { refused: true });

// Ends early when the network is back, or when the file is paused.
export function rest(ms, signal) {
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

function rightPart(res, sink, size) {
  const [, from, all] = (/^bytes (\d+)-\d+\/(\d+)$/.exec(res.headers.get("content-range") || "") || []).map(Number);
  if (all && all !== size) throw final("changed");
  if (!all || from !== sink.got) throw refused();
}
// All of it, from the start: the file is another one now, or the server knows no ranges.
async function rightWhole(res, sink, size) {
  if (Number(res.headers.get("content-length")) !== size) throw res.headers.get("etag") ? final("changed") : refused();
  if (sink.got) await sink.restart();
}
async function whyNot(res) {
  if (res.status === 401) return wrong("signin", { stop: true });
  if (res.status === 416) return final("changed");
  const { code } = await res.json().catch(() => ({}));
  if (LASTING.has(code)) return final(code);
  return code === "disconnected" ? wrong(code, { stop: true }) : refused();
}
// What came back must be the bytes that were asked for. Anything else must not reach the file.
async function rightBytes(res, sink, size) {
  if (res.status === 206) return rightPart(res, sink, size);
  if (res.status === 200) return rightWhole(res, sink, size);
  throw await whyNot(res);
}

// After a reload too, the rest must be of the same file, so the ETag is written down before its bytes.
async function keepTag(f, etag) {
  if (etag !== f.etag) await f.write({ rev: f.rev, name: f.as, etag });
  f.etag = etag;
}

async function fetchInto(run, f, sink) {
  const hung = new AbortController();
  const signal = AbortSignal.any([f.abort.signal, hung.signal]);
  let last = Date.now();
  const watch = setInterval(() => {
    if (sink.busy) last = Date.now(); // a slow disk is no stalled network
    else if (Date.now() - last > run.stallMs) hung.abort(wrong("stalled"));
  }, run.stallMs / 6);
  const write = async (chunk) => {
    last = Date.now();
    await sink.add(chunk).catch((error) => {
      throw Object.assign(error, { disk: true }); // trying the network again would not help
    });
    f.got = sink.got;
    run.count(chunk.byteLength);
    await run.slow(chunk.byteLength, signal);
    last = Date.now();
  };
  try {
    const res = await fetch(f.url, { signal, cache: "no-store", headers: { range: `bytes=${sink.got}-`, ...(sink.got && f.etag && { "if-range": f.etag }) } });
    await rightBytes(res, sink, f.size);
    await keepTag(f, res.headers.get("etag") || "");
    f.waiting = false;
    await res.body.pipeTo(new WritableStream({ write }), { signal });
  } finally {
    clearInterval(watch);
  }
  if (sink.got < f.size) throw refused(); // it ended early
}

const isOver = (f, error, tries) => f.abort.signal.aborted || error.final || error.stop || error.disk || (error.refused && tries >= REFUSED);

async function allBytes(run, f, sink, tries = 0) {
  const before = sink.got;
  try {
    await fetchInto(run, f, sink);
  } catch (error) {
    const again = sink.got > before ? 0 : tries + 1;
    if (isOver(f, error, again)) throw error;
    f.waiting = true;
    run.changed();
    await rest(run.backoff(again), f.abort.signal);
    return allBytes(run, f, sink, again);
  }
}

async function fillSpot(run, f, spot) {
  const sink = await openSink(spot.handle, spot.have, f.size, run.checkpoint);
  try {
    if (f.size) await allBytes(run, f, sink);
  } catch (error) {
    await sink.close().catch((e) => console.warn("The last part was not kept.", e.message));
    f.got = sink.saved;
    throw error;
  }
  await sink.close();
  if ((await spot.handle.getFile()).size !== f.size) throw final("disk");
}

export async function getWhole(run, f) {
  const { dir, marks, note } = run;
  f.write = async (mark) => {
    marks.set(f.id, mark);
    await note(f.id, mark);
  };
  const spot = await openSpot(dir, f, marks.get(f.id), f.write);
  Object.assign(f, { got: spot.have, as: spot.name, etag: marks.get(f.id)?.etag || "" });
  if (spot.have < f.size || !f.size) await fillSpot(run, f, spot);
  await f.write({ rev: f.rev, name: spot.name, done: true });
}
