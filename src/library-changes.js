// Follows Drive between two whole reads of the library (library-index.js).
// Drive keeps a list of what changed, and `since` is our place in it. New,
// moved and renamed items become one more page of the live read; deleted and
// trashed ones go to `gone`. Shares have their own place in that list
// (share-changes.js): one reader must not move the other's on.
import { driveChanges, FOLDER, refusal, SHORTCUT } from "./library-drive.js";
import { FIELDS, indexStatus, linkRow, loadState, mediaRow, pageKey, saveState, treeRow } from "./library-index.js";
import { json } from "./util.js";

const PAGES_AT_ONCE = 5; // of 1,000 changes each
const ALONE_MS = 30_000; // one tab asks at a time
const PRESSED_MS = 10_000; // the same for the Refresh button
const STALLED_MS = 60_000;
const READ_AGAIN_MS = 3600_000; // no whole read after whole read when Drive keeps refusing
const PAGES_MAX = 200; // then a whole read tidies up
const ASK = { pageSize: "1000", supportsAllDrives: "true", includeItemsFromAllDrives: "true", includeRemoved: "true", fields: `nextPageToken,newStartPageToken,changes(fileId,removed,file(trashed,explicitlyTrashed,${FIELDS}))` };

async function readChanges(env, since, left = PAGES_AT_ONCE) {
  const answer = await driveChanges(env, "", { ...ASK, pageToken: since });
  const changes = (answer.changes || []).filter((c) => c.fileId);
  if (!answer.nextPageToken) return { changes, since: answer.newStartPageToken || since };
  if (left <= 1) return { changes, since: answer.nextPageToken, more: true };
  const rest = await readChanges(env, answer.nextPageToken, left - 1);
  return { ...rest, changes: [...changes, ...rest.changes] };
}

const isMedia = (f) => /^(image|video)\//.test(f.mimeType || "");
const left = (c) => c.removed || !c.file || c.file.trashed;

// The rows of the changes, and which ids left or came back. Exported for the test.
export function sortChanges(changes, gone, now = Date.now()) {
  const last = [...new Map(changes.map((c) => [c.fileId, c])).values()];
  // Drive also names each file of a trashed folder. The folder is enough, and brings them back with it.
  const ours = last.filter((c) => !(c.file?.trashed && !c.file.explicitlyTrashed)).filter((c) => !c.file || c.file.mimeType === FOLDER || c.file.mimeType === SHORTCUT || isMedia(c.file));
  const here = ours.filter((c) => !left(c)).map((c) => c.file);
  const back = new Set(here.map((f) => f.id));
  const kept = Object.entries(gone).filter(([id]) => !back.has(id));
  return {
    page: { folders: here.filter((f) => f.mimeType === FOLDER).map(treeRow), files: here.filter(isMedia).map(mediaRow), links: here.filter((f) => f.mimeType === SHORTCUT).map(linkRow).filter(Boolean) },
    size: here.length,
    gone: Object.fromEntries([...kept, ...ours.filter(left).map((c) => [c.fileId, now])]),
  };
}

const lost = (error) => [400, 404, 410].includes(error.drive); // Drive forgot our place

// Returns true when there is more to read.
async function follow(env, state, etag) {
  const { live } = state;
  const { changes, since, more } = await readChanges(env, live.since);
  if (since === live.since) return false;
  const { page, size, gone } = sortChanges(changes, state.gone || {});
  if (size) await env.MEDIA_BUCKET.put(pageKey(live.run, live.pages), JSON.stringify(page), { httpMetadata: { contentType: "application/json" } });
  // When somebody else wrote meanwhile, our place did not move: the next call reads the same changes.
  await saveState(env, { ...state, askedAt: 0, gone, live: { ...live, since, pages: live.pages + (size ? 1 : 0) } }, etag);
  return !!more;
}

// Answers like the index status, with `more` when it should be called again at
// once, `read` when only a whole read can help, `lost` when that has to wait, and
// `waited` when Drive was not asked, so nobody takes it for news (with `reading` because a whole read runs).
async function told(env, extra) {
  const answer = await indexStatus(env);
  return json({ ...(await answer.json()), ...extra }, answer.status);
}

const reading = ({ next }, now) => now - (next?.movedAt || 0) < STALLED_MS;
const tooSoon = ({ askedAt = 0 }, now, pressed) => now - askedAt < (pressed ? PRESSED_MS : ALONE_MS);

export async function followDrive(env, pressed = false) {
  if (!env.MEDIA_BUCKET) return indexStatus(env);
  const { state, etag } = await loadState(env);
  const { live } = state;
  const now = Date.now();
  if (!live) return told(env, {});
  if (reading(state, now)) return told(env, { waited: true, reading: true });
  if (tooSoon(state, now, pressed)) return told(env, { waited: true });
  const read = now - live.at > READ_AGAIN_MS;
  if (!live.since || (read && live.pages - live.base >= PAGES_MAX)) return told(env, { read: true });
  const mine = { ...state, askedAt: now };
  const saved = await saveState(env, mine, etag);
  if (!saved) return told(env, { waited: true });
  try {
    return told(env, (await follow(env, mine, saved.etag)) ? { more: true } : {});
  } catch (error) {
    if (lost(error)) console.warn("The library lost its place in Drive's changes.", error.message);
    return lost(error) ? told(env, read ? { read } : { lost: true }) : refusal(error);
  }
}
