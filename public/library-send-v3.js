// The owner's files on their way to Drive: a short queue on the engine of the guest's page.
import { api } from "./admin-api-v3.js";
import { newSpeed, probeOffset, putChunk } from "./drop-drive.js";

export const items = []; // state: waiting, going, done, failed or stopped
const TRIES = 8; // without one piece that arrives
const ANSWER_MS = 30_000;
const speed = newSpeed();
const tally = { moved: 0, files: 0, limited: false };
let active = 0;
let timer = 0;
let told = { paint() {}, end() {} };
export const whenSending = (paint, end) => (told = { paint, end });
export const sending = () => items.some((i) => i.state === "waiting" || i.state === "going");

const on = {
  speed,
  moved: (bytes) => (tally.moved += bytes),
  sent: (item, bytes) => (item.sent = bytes),
  named() {},
  unnamed() {},
};

// A dead link must not keep the lane, and what the server refuses for good is not asked again.
async function session(item) {
  const { file, to, mime } = item;
  const late = new Promise((_, no) => setTimeout(no, ANSWER_MS, new Error("no answer")));
  const ask = api("/api/library/upload", "POST", { folder: to.id, name: file.name, size: file.size, mime, made: file.lastModified, pageOrigin: location.origin });
  try {
    const { sessionUri } = await Promise.race([ask, late]);
    item.uri ||= sessionUri; // stopped and gone again: the first answer may be the late one
  } catch (error) {
    error.final = error.status === 507 || (error.status >= 400 && error.status < 500 && ![408, 429].includes(error.status));
    throw error;
  }
}

// Piece after piece, until Drive has it all or the owner stops it.
async function pieces(item, at, off) {
  if (off() || at >= item.file.size) return;
  const next = await putChunk(item, at, on);
  item.tries = 0;
  return pieces(item, next, off);
}

async function deliver(item, off) {
  if (!item.uri) await session(item);
  if (off()) return;
  const at = item.asks ? await probeOffset(item, on) : 0;
  item.asks = true; // from here on Drive says how much it kept
  item.sent = at;
  return pieces(item, at, off);
}

function trouble(item, error) {
  tally.limited ||= !!error.limited;
  if (error.dead && item.starts++ < 3) {
    Object.assign(item, { uri: "", asks: false, sent: 0 });
  } else if (error.final || (navigator.onLine && ++item.tries > TRIES)) {
    console.warn("A file did not reach Drive.", error.message);
    return Object.assign(item, { state: "failed", why: error.code === "full" ? "Google Drive is full" : error.code === "access" ? "this folder takes no files" : "Drive did not take it" });
  }
  return Object.assign(item, { state: "waiting", from: Date.now() + Math.min(30, 2 ** item.tries) * 1000 });
}

async function start(item) {
  const run = ++item.run;
  const off = () => item.run !== run;
  item.state = "going";
  active++;
  try {
    await deliver(item, off);
    if (off()) return;
    item.state = "done";
    tally.files++;
  } catch (error) {
    if (!off()) trouble(item, error);
  } finally {
    active--;
    pump();
  }
}

function pump() {
  const t = Date.now();
  for (const item of items.filter((i) => i.state === "waiting" && i.from <= t).slice(0, Math.max(0, speed.lanes - active))) start(item).catch(console.error);
  told.paint();
  if (sending()) return void (timer ||= setInterval(tick, 1000));
  if (!timer) return;
  clearInterval(timer);
  timer = 0;
  told.end();
}

function tick() {
  const { moved: bytes, files, limited } = tally;
  Object.assign(tally, { moved: 0, files: 0, limited: false });
  speed.tick({ t: Date.now(), bytes, files, limited, running: active, waiting: items.filter((i) => i.state === "waiting").length });
  pump();
}

export function send(files, to) {
  if (!sending()) items.splice(0, items.length, ...items.filter((i) => i.state !== "done"));
  items.push(...files.map(({ file, mime }) => ({ file, mime, to, state: "waiting", sent: 0, uri: "", asks: false, from: 0, tries: 0, starts: 0, run: 0 })));
  pump();
}
export function stop() {
  for (const item of items.filter((i) => i.state === "waiting" || i.state === "going")) {
    item.run++;
    item.state = "stopped";
    item.xhr?.abort();
  }
  pump();
}
// What was stopped or failed goes on from what Drive kept.
export function goOn() {
  for (const item of items.filter((i) => i.state === "failed" || i.state === "stopped")) Object.assign(item, { state: "waiting", from: 0, tries: 0, starts: 0 });
  pump();
}

addEventListener("online", () => {
  for (const item of items) {
    item.from = 0;
    item.xhr?.nudge?.();
  }
  if (timer) pump();
});
