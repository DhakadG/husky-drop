// Which date a photo without one may have, and why. Only offered: the owner confirms each. No DOM.
// All times are the clock where the photo was taken, held as if it were UTC, like `taken`.
import { isVideo } from "./library-data-v3.js";
import { sameBytes } from "./library-photos-data-v3.js";

const WRITE_MAX = 40 * 1024 ** 2; // as src/photos-dates.js has it
const DAY = 86400_000;
const MOST = 0.8; // of the dated photos in the folder have to be from one day
const TIMED = /(?<!\d)((?:19|20)\d\d)[-_.]?(0[1-9]|1[0-2])[-_.]?(0[1-9]|[12]\d|3[01])(?!\d)(?:[-_ .T]+(?:at )?([01]\d|2[0-3])[-_.:]?([0-5]\d)[-_.:]?([0-5]\d))?/;

export const missesDate = (f) => !f.taken;
export const missesCamera = (f) => !f.cam;
// Why nothing can be written into this file, or "".
export function fixed(f) {
  if (isVideo(f)) return "Dates of videos can’t be written yet.";
  if (!/\.(jpe?g|png|tiff?|hei[cf])$/i.test(f.name)) return "Nothing can be written into this kind of file.";
  return f.size > WRITE_MAX ? "It is over 40 MB, which is too large to write into." : "";
}

export const toField = (ms) => new Date(ms).toISOString().slice(0, 19);
export function fromField(text) {
  const full = /^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(text) ? `${text}:00` : text; // the field leaves out ":00"
  const at = Date.parse(`${full}Z`);
  return at > 0 && at < Date.now() + DAY ? full : "";
}
const say = (ms, options) => new Date(ms).toLocaleString("en-GB", { timeZone: "UTC", ...options });
export const dayText = (ms) => say(ms, { day: "numeric", month: "short", year: "numeric" });
export const timeText = (ms) => `${dayText(ms)}, ${say(ms, { hour: "2-digit", minute: "2-digit" })}`;

function fromName({ name }) {
  const found = name.match(TIMED);
  if (!found) return null;
  const [, y, m, d, hh = "12", mm = "00", ss = "00"] = found;
  const at = Date.parse(`${y}-${m}-${d}T${hh}:${mm}:${ss}Z`);
  if (!(at > Date.UTC(1990, 0) && at < Date.now() + DAY) || new Date(at).getUTCDate() !== Number(d)) return null;
  if (/-wa\d+|whatsapp/i.test(name)) return { at, why: "The day it was sent on WhatsApp, from its name" };
  if (/^pxl_/i.test(name)) return { at, why: "From its name. Pixel phones write UTC there, so the hour can be off" };
  return { at, why: found[4] ? "From its name" : "From its name, which has no time" };
}

const dayOf = (f) => Math.floor(f.taken / DAY);
const series = (f) => f.name.replace(/\d+\D*$/, "").toLowerCase(); // "img_" of IMG_1234.jpg
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });

function between(f, dated) {
  const row = dated.filter((o) => series(o) === series(f));
  const after = row.findIndex((o) => byName(o, f) > 0);
  if (after < 1) return null;
  const [a, b] = [row[after - 1], row[after]];
  if (dayOf(a) === dayOf(b)) return { at: Math.round((a.taken + b.taken) / 2000) * 1000, why: `Between ${a.name} and ${b.name} of that day` };
  const [from, to] = [a.taken, b.taken].sort((x, y) => x - y);
  return { hint: `The photos beside it are from ${dayText(from)} and ${dayText(to)}` };
}

function ofFolder(dated) {
  if (dated.length < 3) return null;
  const [top] = [...Map.groupBy(dated, dayOf).values()].sort((a, b) => b.length - a.length);
  const times = top.map((f) => f.taken).sort((a, b) => a - b);
  if (top.length >= dated.length * MOST) return { at: times[times.length >> 1], why: `${top.length} of ${dated.length} dated photos in this folder are from that day` };
  const all = dated.map((f) => f.taken);
  return { hint: `The photos in this folder are from ${dayText(Math.min(...all))} to ${dayText(Math.max(...all))}` };
}

// suggest(f) -> { at, why }, or { hint } when the photos around it do not agree, or {}.
export function suggester({ all }) {
  const folders = new Map();
  const datedIn = (id) => {
    if (!folders.has(id)) folders.set(id, all.filter((f) => f.in === id && f.taken).sort(byName));
    return folders.get(id);
  };
  return (f) => {
    const named = fromName(f);
    if (named) return named;
    const dated = datedIn(f.in);
    const [near, folder] = [between(f, dated), ofFolder(dated)];
    return [near, folder].find((s) => s?.at) || near || folder || {};
  };
}

// ---- What the owner filled in: { <file id>: { taken, make, model, job } } ----

const NONE = { state: "none" };
// "open" until it is written. `jobs`: the date jobs, to tell what became of it.
export function stateOf(f, edit, jobs = []) {
  if (!edit) return NONE;
  const job = jobs.find((j) => j.id === edit.job);
  const why = job?.fails.find(([id]) => id === f.id)?.[1];
  if (why) return { state: "failed", why };
  if (job?.status === "running") return { state: "running" };
  const misses = (edit.taken && missesDate(f)) || ((edit.make || edit.model) && missesCamera(f));
  return { state: !misses || job?.status === "done" ? "written" : "open" };
}

// For the server. Exact copies get the same, so that they stay copies.
export function editsFor({ all }, files, set) {
  const same = Map.groupBy(all.filter((f) => f.mine), sameBytes);
  return files.map((f) => {
    const { taken, make, model } = set[f.id];
    const copies = f.rev.startsWith("m") ? [] : same.get(sameBytes(f)) || [];
    return { ids: [...new Set([f, ...copies].map((c) => c.id))], ...(taken && { taken }), ...(make && { make }), ...(model && { model }) };
  });
}
