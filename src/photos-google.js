// What the upload to Google Photos asks of Google, and the ledger of what was made.
// Nobody can delete through the API, so an item is noted before Google is asked for
// it, and after a lost answer the album is read before anything is asked again.
import { photosToken } from "./photos-auth.js";
import { readJson } from "./r2-json.js";

const API = "https://photoslibrary.googleapis.com/v1/";
const SENT = "library/photos/sent/"; // <checksum>-<bytes>: { state: "creating" | "made", item, name, album, at }
const ITEM = "library/photos/item/"; // <item>: the other way round
const WAIT_MS = 45_000;

// `lost`: Google may have done it although no answer came.
const refused = (status, code, lost = false) => Object.assign(new Error(`Google Photos said ${status || "nothing"}`), { status, code, lost });

// `count.n` adds up the requests of the day.
export async function ask(env, path, body, count) {
  const headers = { authorization: `Bearer ${await photosToken(env)}`, "content-type": "application/json" };
  count.n += 1;
  const r = await fetch(API + path, { method: body ? "POST" : "GET", headers, ...(body && { body: JSON.stringify(body) }), signal: AbortSignal.timeout(WAIT_MS) }).catch(() => null);
  if (!r) throw refused(0, "away", true);
  const data = await r.json().catch(() => null);
  if (r.ok && data) return data;
  if (r.status === 429) throw refused(429, "busy");
  if (r.status === 401 || r.status === 403) throw refused(r.status, "permission");
  throw refused(r.status, r.status < 500 && !r.ok ? "refused" : "away", r.ok || r.status >= 500);
}

// The runner sends the bytes to this address itself. It holds no key to anything else.
export async function openUpload(env, { size, mime }) {
  const r = await fetch(`${API}uploads`, {
    method: "POST",
    headers: { authorization: `Bearer ${await photosToken(env)}`, "content-length": "0", "x-goog-upload-command": "start", "x-goog-upload-protocol": "resumable", "x-goog-upload-content-type": mime, "x-goog-upload-raw-size": String(size) },
  });
  const url = r.headers.get("x-goog-upload-url");
  if (!r.ok || !url) throw refused(r.status, r.status === 429 ? "busy" : r.status === 401 || r.status === 403 ? "permission" : "away");
  return { url, step: Number(r.headers.get("x-goog-upload-chunk-granularity")) || 262_144 };
}

// ---- The ledger ----

const read = async (env, key) => (await readJson(env, key, null)).value;
const write = (env, key, value) => env.MEDIA_BUCKET.put(key, JSON.stringify(value));
export const noted = (env, key) => read(env, SENT + key);

async function made(env, { key, name }, item) {
  await write(env, SENT + key, { state: "made", item, name, at: Date.now() });
  await write(env, ITEM + item, { key });
}

// ---- Albums ----

// An album with this title that the app made and does not know: its answer was lost.
async function findAlbum(env, title, known, count, page = "") {
  const r = await ask(env, `albums?pageSize=50&excludeNonAppCreatedData=true${page && `&pageToken=${encodeURIComponent(page)}`}`, null, count);
  const album = (r.albums || []).find((a) => a.title === title && !known.has(a.id));
  if (album || !r.nextPageToken) return album?.id || "";
  return findAlbum(env, title, known, count, r.nextPageToken);
}
export async function makeAlbum(env, { title, asked, known }, count) {
  const lost = asked && (await findAlbum(env, title, known, count));
  return lost || (await ask(env, "albums", { album: { title } }, count)).id;
}
export const albumGone = (env, id, count) => ask(env, `albums/${id}`, null, count).then(() => false, (error) => error.status === 404);

// ---- Items ----

// Which of `files` are in the album already, although nothing here says so.
async function findMade(env, album, files, count, page = "") {
  const r = await ask(env, "mediaItems:search", { albumId: album, pageSize: 100, ...(page && { pageToken: page }) }, count);
  const names = new Set(files.map((f) => f.name));
  const alike = (r.mediaItems || []).filter((m) => names.has(m.filename));
  const known = await Promise.all(alike.map((m) => read(env, ITEM + m.id)));
  const free = alike.filter((_, i) => !known[i]);
  const found = [];
  for (const f of files) {
    const at = free.findIndex((m) => m.filename === f.name);
    if (at >= 0) found.push([f, free.splice(at, 1)[0].id]);
  }
  await Promise.all(found.map(([f, id]) => made(env, f, id)));
  const rest = files.filter((f) => !found.some(([g]) => g === f));
  if (rest.length && r.nextPageToken) return [...found, ...(await findMade(env, album, rest, count, r.nextPageToken))];
  return found;
}

// Makes items of the uploads, at most 50. `files`: [{ key, name, words, token }].
// Returns { done, had: [[file, item]], failed }. Throws when all of it has to be asked again.
export async function makeItems(env, album, files, count) {
  const notes = await Promise.all(files.map((f) => noted(env, f.key)));
  const had = files.map((f, i) => [f, notes[i]?.item]).filter(([, item]) => item);
  // Asked for once without an answer: look where it was to go, which can be another album.
  const unsure = Map.groupBy(files.filter((_, i) => notes[i]?.state === "creating"), (f) => notes[files.indexOf(f)].album);
  const looked = await Promise.all([...unsure].map(async ([where, list]) => [where, await findMade(env, where, list, count)]));
  const found = looked.flatMap(([where, list]) => (where === album ? list : []));
  had.push(...looked.flatMap(([where, list]) => (where === album ? [] : list)));
  const done = new Set([...had, ...found].map(([f]) => f));
  const rest = files.filter((f) => !done.has(f));
  if (!rest.length) return { done: found.length, had, failed: [] };
  await Promise.all(rest.map((f) => write(env, SENT + f.key, { state: "creating", name: f.name, album, at: Date.now() })));
  const forget = (list) => Promise.all(list.map((f) => env.MEDIA_BUCKET.delete(SENT + f.key)));
  const answer = await ask(env, "mediaItems:batchCreate", {
    albumId: album,
    newMediaItems: rest.map((f) => ({ ...(f.words && { description: f.words }), simpleMediaItem: { uploadToken: f.token, fileName: f.name } })),
  }, count).catch(async (error) => {
    if (!error.lost) await forget(rest); // refused as a whole: nothing was made
    throw error;
  });
  const items = new Map((answer.newMediaItemResults || []).map((r) => [r.uploadToken, r.mediaItem?.id]));
  const failed = rest.filter((f) => !items.get(f.token));
  await Promise.all(rest.filter((f) => items.get(f.token)).map((f) => made(env, f, items.get(f.token))));
  await forget(failed);
  return { done: found.length + rest.length - failed.length, had, failed };
}

// Items from an earlier run go into this album too. One that the owner deleted in
// Google Photos fails the whole call, so then each is asked alone. Returns the lost ones.
export async function addItems(env, album, ids, count) {
  const add = (list) => ask(env, `albums/${album}:batchAddMediaItems`, { mediaItemIds: list }, count);
  if (!ids.length) return [];
  try {
    await add(ids);
    return [];
  } catch (error) {
    if (error.code !== "refused") throw error;
    if (ids.length === 1) return ids;
  }
  const [half, rest] = [ids.slice(0, ids.length >> 1), ids.slice(ids.length >> 1)];
  return [...(await addItems(env, album, half, count)), ...(await addItems(env, album, rest, count))];
}
