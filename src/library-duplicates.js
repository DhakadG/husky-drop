// Copies of one file in the owner's Drive. The page finds them in the search
// index; here nothing goes to the trash before Drive itself has said, just now,
// that the copy that stays is there and holds the same bytes.
import { coreName, sameShot, smaller } from "../public/library-versions-data-v3.js";
import { driveMeta, driveTrash, FILE_FIELDS, fileRow, FOLDER, refusal, validId } from "./library-drive.js";
import { shareFavourite } from "./library-favourites.js";
import { noteGone } from "./library-index.js";
import { shareTags } from "./library-people.js";
import { onTheWay } from "./photos-jobs.js";
import { readJson, updateJson } from "./r2-json.js";
import { foldersShowing, switchInAlbums } from "./share-album.js";
import { cleanText, json } from "./util.js";

const APART = "library/apart.json"; // { keys: [] }: groups the owner said are no duplicates
const APART_MAX = 5000;
const AT_ONCE = 4; // a copy in two albums takes eight requests to Drive, and one call may make 50
const FIELDS = `${FILE_FIELDS},trashed`;

const stays = (f) => !!f.md5Checksum && !f.trashed && f.ownedByMe !== false;

const sameBytes = (copy, keep) => copy.md5Checksum === keep.md5Checksum && copy.size === keep.size;
// Another size or format of one photo. Without the owner's own pick only a clearly smaller one may go.
function versionOf(picked) {
  return (copy, keep) => {
    const [a, b] = [fileRow(copy), fileRow(keep)];
    return sameShot(a, b) && (picked || smaller(a, b));
  };
}

// `same` is how a copy must match the file that stays: sameBytes, or versionOf().
function whyNot(copy, keep, same) {
  if (copy.error) return copy.error.slow ? "slow" : "access";
  if (copy.mimeType === FOLDER || !same(copy, keep)) return "changed";
  return copy.ownedByMe === false ? "owner" : "";
}

async function trashCopy(env, copy, keep, has, same) {
  const why = whyNot(copy, keep, same);
  if (why) return { id: copy.id, why };
  try {
    // First the albums: a copy must not go while one of them still shows it.
    await switchInAlbums(env, copy, keep, has);
    await driveTrash(env, copy.id, true);
    return { id: copy.id };
  } catch (error) {
    console.warn("library duplicates", error.message);
    return { id: copy.id, why: error.slow ? "slow" : "drive" };
  }
}

// One after the other: two copies in one album must not both add the kept one.
async function trashNext(env, [copy, ...rest], keep, has, same) {
  return copy ? [await trashCopy(env, copy, keep, has, same), ...(await trashNext(env, rest, keep, has, same))] : [];
}

// Two tabs that keep different copies would trash both, so one clean-up of a file runs at a time.
async function alone(env, what, work) {
  if (!env.MEDIA_BUCKET || !what) return work();
  const key = `library/cleaning/${what}.json`; // { until: time }
  const now = Date.now();
  if (!(await updateJson(env, key, { until: 0 }, ({ until }) => (until > now ? null : { until: now + 60_000 })))) return json({ error: "another tab is moving copies. Try again in a minute", code: "busy" }, 409);
  try {
    return await work();
  } finally {
    await env.MEDIA_BUCKET.delete(key).catch((error) => console.warn("The clean-up lock ends on its own.", error.message));
  }
}

// { keep: fileId, ids: [fileId], version, picked }: `version` when the files are other sizes of `keep`,
// `picked` when the owner chose `keep` by hand
export async function trashCopies(request, env) {
  const body = await request.json().catch(() => ({}));
  const ids = [...new Set(Array.isArray(body.ids) ? body.ids : [])].filter((id) => typeof id === "string" && validId(id) && id !== body.keep);
  if (typeof body.keep !== "string" || !validId(body.keep) || !ids.length || ids.length > AT_ONCE) return json({ error: `name the copy to keep and 1 to ${AT_ONCE} others` }, 400);
  if (await onTheWay(env, ids)) return json({ error: "a copy is on its way to Google Photos. Try again when that is done", code: "sending" }, 409);
  try {
    const { md5Checksum, name } = await driveMeta(env, body.keep, FIELDS);
    // Versions have different checksums, but one name: two tabs that keep different ones meet at the same lock.
    const lock = body.version === true ? `v-${encodeURIComponent(coreName(name || "")).slice(0, 300)}` : md5Checksum;
    return await alone(env, lock, () => cleanUp(env, body.keep, ids, body.version === true ? versionOf(body.picked === true) : sameBytes));
  } catch (error) {
    return refusal(error);
  }
}

async function cleanUp(env, keepId, ids, same) {
  const [keep, ...copies] = await Promise.all([driveMeta(env, keepId, FIELDS), ...ids.map((id) => driveMeta(env, id, FIELDS).catch((error) => ({ id, error })))]);
  if (!stays(keep)) return json({ error: "the copy to keep is not there any more", code: "changed" }, 409);
  const going = copies.filter((c) => !whyNot(c, keep, same)).map((c) => c.id);
  if (env.MEDIA_BUCKET) await Promise.all([shareTags(env, going, keep.id), shareFavourite(env, going, keep.id)]);
  const results = await trashNext(env, copies, keep, await foldersShowing(env, keep.id), same);
  const done = results.filter((r) => !r.why).map((r) => r.id);
  if (done.length) await noteGone(env, done, true).catch((error) => console.warn("The library index was not told.", error.message));
  return json({ done, failed: results.filter((r) => r.why) });
}

const off = () => json({ error: "this needs the media bucket", code: "off" }, 503);
export const listApart = async (env) => (env.MEDIA_BUCKET ? json((await readJson(env, APART, { keys: [] })).value) : off());

// The same group with other bytes, because a date was written into all of its copies.
export const moveApart = (env, from, to) => updateJson(env, APART, { keys: [] }, ({ keys }) => (keys.includes(from) && !keys.includes(to) ? { keys: [...keys, to].slice(-APART_MAX) } : null));

// { key, apart: true or false }
export async function setApart(request, env) {
  if (!env.MEDIA_BUCKET) return off();
  const body = await request.json().catch(() => ({}));
  const key = cleanText(body.key || "", 260);
  if (!key) return json({ error: "which group?" }, 400);
  const saved = await updateJson(env, APART, { keys: [] }, ({ keys }) => ({ keys: [...keys.filter((k) => k !== key), ...(body.apart ? [key] : [])].slice(-APART_MAX) }));
  return saved ? json(saved) : json({ error: "another tab is saving too. Try again" }, 409);
}
