// When videos were taken. Drive does not say it, so a nightly runner
// (scripts/video-dates.mjs) reads it from the files and stores it here. Also the
// dates of photos that the owner filled in (photos-dates.js).
import { readJson, updateJson } from "./r2-json.js";
import { json } from "./util.js";

// Each file by its content, "<rev>-<size>": copies share a date, and a changed file is read again.
//   local  the time on the clock where it was taken, as `taken` of a photo; 0: the file has no date
//   utc    a moment, when the file does not say which time zone that was in
const DATES = "library/video-dates.json";
const EMPTY = { local: {}, utc: {} };
const AT_ONCE = 500;
const EARLIEST = Date.UTC(1990, 0);
const KEY = /^[a-z0-9]{1,24}-\d{1,15}$/i;

const off = () => json({ error: "dates need the media bucket", code: "off" }, 503);
const good = (body, kind) => Object.entries(body[kind] || {}).filter(([key, ms]) => KEY.test(key) && Number.isSafeInteger(ms) && ((kind === "local" && ms === 0) || (ms >= EARLIEST && ms < Date.now() + 2 * 86400_000)));

export const listDates = async (env) => (env.MEDIA_BUCKET ? json((await readJson(env, DATES, EMPTY)).value) : off());

// A date that the owner filled in, for each of these contents.
export const setDate = (env, keys, ms) => updateJson(env, DATES, EMPTY, (old) => ({ ...old, local: { ...old.local, ...Object.fromEntries(keys.map((key) => [key, ms])) } }), 8);

// { local: { key: ms }, utc: { key: ms } }
export async function saveDates(request, env) {
  if (!env.MEDIA_BUCKET) return off();
  const body = (await request.json().catch(() => null)) || {};
  const [local, utc] = [good(body, "local"), good(body, "utc")];
  const n = local.length + utc.length;
  if (!n || n > AT_ONCE) return json({ error: `name 1 to ${AT_ONCE} dates` }, 400);
  const saved = await updateJson(env, DATES, EMPTY, (old) => ({ local: { ...old.local, ...Object.fromEntries(local) }, utc: { ...old.utc, ...Object.fromEntries(utc) } }));
  return saved ? json({ saved: n }) : json({ error: "somebody else is saving too. Try again" }, 409);
}
