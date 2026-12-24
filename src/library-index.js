// The index behind search, filters and the timeline of the owner's library:
// one row for every photo, video and folder that Drive shows the owner.
//
//   R2  library/state.json       { live, next, old, gone, askedAt }
//         live  the finished read that search uses   { run, pages, files, at, base, since }
//         next  the read in progress                 { run, pages, files, startedAt, movedAt, since, phase, token, queue, seen }
//         old   the read before `live`; a page may still be loading it
//         gone  files, folders and shortcuts that left since the last read began { id: time }
//   R2  library/<run>/<n>.json   { folders, files, links: [[file, folder, shortcut]] }: one answer of Drive
//
// Drive lists the whole Drive flat, 1,000 rows a call, so every read starts
// from zero and nothing is merged. What changes after it is followed by
// library-changes.js, which adds pages after the first `base` ones: of two rows
// with one id the later is right. Files inside a folder that somebody else
// shared may be missing from that list, so those folders are walked after it.
// The browser searches: the Worker only stores the pages and hands them out.

import { appLog } from "./applog.js";
import { driveChanges, driveList, FILE_FIELDS, fileRow, FOLDER, folderRow, MEDIA, refusal, SHORTCUT } from "./library-drive.js";
import { hiddenRules } from "./library-hidden.js";

export { takenAt } from "./library-drive.js";
import { unchanged } from "./r2-json.js";
import { chunkBudget } from "./share-index.js";
import { cleanText, json } from "./util.js";

const STATE = "library/state.json";
export const pageKey = (run, n) => `library/${run}/${n}.json`;
export const FIELDS = FILE_FIELDS.replace("rotation,time)", "rotation,time,cameraMake,cameraModel,location)");
const FOLDERS_AT_ONCE = 20; // shared folders in one step, each with its own question
const CHUNK_PAGES = 10; // four requests each, below the 50 of the free plan
const CHUNK_MS = 20_000;
const NIGHT_PAGES = 1000; // about five requests each, below the 10,000 of the paid plan
const NIGHT_MS = 13 * 60_000; // a cron run may last 15 minutes; 76,000 files took 9.5

export async function loadState(env) {
  const obj = await env.MEDIA_BUCKET.get(STATE);
  return { etag: obj?.etag, state: (obj && (await obj.json().catch(() => null))) || {} };
}
// The nightly read and an open page may both work on one read. Only the one
// that saw the latest state may write; the other gets null and stops.
export const saveState = (env, state, etag) => env.MEDIA_BUCKET.put(STATE, JSON.stringify(state), unchanged(etag));

// ---- Rows ----

// "SONY" + "ILCE-7M4", but not "Canon Canon EOS R5".
export function cameraName({ cameraMake = "", cameraModel = "" } = {}) {
  const [make, model] = [cleanText(cameraMake, 40), cleanText(cameraModel, 60)];
  return model.toLowerCase().startsWith(make.toLowerCase().split(" ")[0]) ? model : cleanText(`${make} ${model}`, 80);
}

// Where a photo was taken, to about 100 metres: enough for the map. Only the owner gets these rows.
const placeOf = ({ latitude, longitude } = {}) => (Number.isFinite(latitude) && Number.isFinite(longitude) && (latitude || longitude) ? [latitude, longitude].map((n) => Math.round(n * 1000) / 1000) : 0);

export function mediaRow(f) {
  const img = f.imageMediaMetadata || {};
  const row = { ...fileRow(f), cam: cameraName(img), gps: placeOf(img.location) };
  delete row.link; // the page makes it from the id
  return Object.fromEntries(Object.entries(row).filter(([k, v]) => v || k === "mine")); // thousands of rows: leave out what is empty
}

export function treeRow(f) {
  const { id, name, owner, locked } = folderRow(f);
  return { id, name, in: f.parents?.[0] || "", ...(owner && { owner }), ...(locked && { locked }) };
}

export const linkRow = (f) => f.shortcutDetails?.targetId && f.parents?.[0] && [f.shortcutDetails.targetId, f.parents[0], f.id];

// ---- Reading Drive ----

const PHASES = {
  folders: { q: () => `mimeType='${FOLDER}'`, then: "files" },
  // With the shortcuts: a photo is also in the albums that point to it.
  files: { q: () => `(${MEDIA} or mimeType='${SHORTCUT}')`, then: "shared" },
  shared: { q: (id) => `'${id}' in parents and (mimeType='${FOLDER}' or ${MEDIA})`, then: "" },
};

// Folders of other people, once each. They are walked in the last phase.
function noteShared(next, folders) {
  const known = new Set(next.seen);
  const fresh = folders.filter((f) => f.owner && !f.locked && !known.has(f.id)).map((f) => f.id);
  next.seen.push(...fresh);
  next.queue.push(...fresh);
}

function advance(next, token) {
  next.token = token || "";
  if (token) return;
  if (next.phase !== "shared") next.phase = PHASES[next.phase].then;
  if (next.phase === "shared" && !next.queue.length) next.phase = "";
}

const askDrive = (env, q, token) => driveList(env, { pageSize: "1000", q: `${q} and trashed=false`, fields: `nextPageToken,files(${FIELDS})`, ...(token && { pageToken: token }) });

// `item` is the id of a folder, with the place in its list when that has more pages.
async function askShared(env, item) {
  const [id, token] = item.split(" ");
  try {
    const { files, nextPageToken } = await askDrive(env, PHASES.shared.q(id), token);
    return { files, more: nextPageToken ? [`${id} ${nextPageToken}`] : [] };
  } catch (error) {
    if (!error.slow && [403, 404].includes(error.drive)) return {}; // not shared any more
    if (error.drive === 400 && token) return { more: [id] }; // Drive forgot the place
    throw error;
  }
}

// One question for several folders would be cheaper, but Drive then leaves out
// folders that are shared by link, and does not say so.
async function readShared(env, next) {
  const answers = await Promise.all(next.queue.splice(0, chunkBudget(env) > 50 ? FOLDERS_AT_ONCE : 1).map((item) => askShared(env, item)));
  next.queue.push(...answers.flatMap((a) => a.more || []));
  return { files: answers.flatMap((a) => a.files || []) };
}

async function readPage(env, next) {
  const { phase, token } = next;
  const answer = await (phase === "shared" ? readShared(env, next) : askDrive(env, PHASES[phase].q(), token));
  const rows = answer.files || [];
  const folders = rows.filter((f) => f.mimeType === FOLDER).map(treeRow);
  const files = rows.filter((f) => f.mimeType !== FOLDER && f.mimeType !== SHORTCUT).map(mediaRow);
  const links = rows.filter((f) => f.mimeType === SHORTCUT).map(linkRow).filter(Boolean);
  await env.MEDIA_BUCKET.put(pageKey(next.run, next.pages), JSON.stringify({ folders, files, links }), { httpMetadata: { contentType: "application/json" } });
  noteShared(next, folders);
  next.pages += 1;
  next.files += files.length;
  advance(next, answer.nextPageToken);
}

// The place in the list of changes comes first, so nothing that happens during the read is missed.
const begin = async (env) => ({ since: (await driveChanges(env, "/startPageToken")).startPageToken, run: `${Date.now().toString(36)}${crypto.randomUUID().slice(0, 4)}`, pages: 0, files: 0, startedAt: Date.now(), phase: "folders", token: "", queue: [], seen: [] });

function finish(state) {
  const { run, pages, files, startedAt, since } = state.next;
  const gone = Object.fromEntries(Object.entries(state.gone || {}).filter(([, at]) => at >= startedAt)); // this read may have seen those
  return { live: { run, pages, files, at: Date.now(), base: pages, since }, next: null, old: state.live || null, gone };
}

// The index lists a trashed file until the next read, so search has to be told.
export async function noteGone(env, ids, isGone, tries = 4) {
  if (!env.MEDIA_BUCKET) return;
  const { state, etag } = await loadState(env);
  if (!etag) return; // no index yet
  const gone = { ...state.gone };
  for (const id of ids) {
    if (isGone) gone[id] = Date.now();
    else delete gone[id];
  }
  if (await saveState(env, { ...state, gone }, etag)) return;
  if (tries <= 1) throw new Error("the index changed four times in a row");
  await noteGone(env, ids, isGone, tries - 1);
}

const dropPages = (env, read) => read && env.MEDIA_BUCKET.delete(Array.from({ length: Math.min(read.pages, 1000) }, (_, n) => pageKey(read.run, n))).catch((error) => console.warn("Old library pages stay in R2.", error));

// What a refused page means for the read: true when it can go on.
async function recover(env, state, error) {
  const { next } = state;
  if (error.drive !== 400 || !next.token) return false;
  // Drive forgets where a list stopped after some hours. Start over then.
  state.next = await begin(env);
  return true;
}

// One step: a page of Drive, stored and counted. Returns the new state, or null
// when somebody else moved on meanwhile.
async function step(env) {
  const { state, etag } = await loadState(env);
  state.next ||= await begin(env);
  const reading = state.next;
  try {
    await readPage(env, state.next);
  } catch (error) {
    if (!(await recover(env, state, error))) throw error;
  }
  state.next.movedAt = Date.now();
  if (state.next.phase) {
    if (!(await saveState(env, state, etag))) return null;
    if (state.next !== reading) await dropPages(env, reading); // only now: somebody else may have finished it
    return state;
  }
  const done = finish(state);
  if (!(await saveState(env, done, etag))) return null;
  await dropPages(env, state.old);
  return done;
}

// `tries` is how often somebody else may write in between before this gives up.
async function steps(env, left, until, tries = 0) {
  const state = await step(env);
  const { next } = state || (tries ? (await loadState(env)).state : {});
  if (!next || left <= 1 || Date.now() > until) return;
  await steps(env, left - 1, until, state ? tries : tries - 1);
}

// ---- Routes and the nightly read ----

const publicRead = (read, before) => read && { run: read.run, pages: read.pages, files: read.files, ...(read.at && { at: read.at }), ...(read.base && { base: read.base }), ...(read.phase && { phase: read.phase }), ...(before && { of: before }) };

// `skip` names the folders the app itself fills with previews.
export async function indexStatus(env) {
  if (!env.MEDIA_BUCKET) return json({ error: "search needs the media bucket", code: "off" }, 503);
  const [{ state }, hidden, ...skip] = await Promise.all([loadState(env), hiddenRules(env), env.KV.get("previews:folder"), env.KV.get("share-previews:folder")]);
  return json({ live: publicRead(state.live) || null, next: publicRead(state.next, state.live?.files) || null, old: publicRead(state.old) || null, skip: skip.filter(Boolean), gone: Object.keys(state.gone || {}), hidden });
}

// Reads on for up to 20 seconds. The page repeats this until `next` is gone.
export async function readOn(env) {
  if (!env.MEDIA_BUCKET) return indexStatus(env);
  try {
    await steps(env, CHUNK_PAGES, Date.now() + CHUNK_MS);
  } catch (error) {
    return refusal(error);
  }
  return indexStatus(env);
}

export async function indexPage(env, [run, n]) {
  if (!/^[a-z0-9]{6,20}$/.test(run || "") || !/^\d{1,4}$/.test(n || "")) return json({ error: "not found" }, 404);
  const obj = await env.MEDIA_BUCKET?.get(pageKey(run, Number(n)));
  if (!obj) return json({ error: "this read was replaced", code: "replaced" }, 404);
  return new Response(obj.body, { headers: { "content-type": "application/json", "cache-control": "private, max-age=86400, immutable", "x-content-type-options": "nosniff" } });
}

// Only for an owner who has used search before.
export async function readNightly(env, ctx) {
  if (!env.MEDIA_BUCKET || !env.GOOGLE_CLIENT_ID) return;
  const { state } = await loadState(env);
  if (!state.live) return;
  await steps(env, chunkBudget(env) > 50 ? NIGHT_PAGES : CHUNK_PAGES - 2, Date.now() + NIGHT_MS, 5).catch((error) => appLog(env, ctx, { level: "warn", area: "library", message: `The nightly library read stopped: ${error.message}` }));
}
