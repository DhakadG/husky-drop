// Copies of one file in the owner's Drive. The page finds them in the search
// index; here nothing goes to the trash before Drive itself has said, just now,
// that the copy that stays is there and holds the same bytes.
import { driveMeta, driveTrash, FOLDER, refusal, validId } from "./library-drive.js";
import { shareFavourite } from "./library-favourites.js";
import { noteGone } from "./library-index.js";
import { shareTags } from "./library-people.js";
import { readJson, updateJson } from "./r2-json.js";
import { foldersShowing, switchInAlbums } from "./share-album.js";
import { cleanText, json } from "./util.js";

const APART = "library/apart.json"; // { keys: [] }: groups the owner said are no duplicates
const APART_MAX = 5000;
const AT_ONCE = 4; // a copy in two albums takes eight requests to Drive, and one call may make 50
const FIELDS = "id,name,size,mimeType,md5Checksum,trashed,ownedByMe";

const stays = (f) => !!f.md5Checksum && !f.trashed && f.ownedByMe !== false;

function whyNot(copy, keep) {
  if (copy.error) return copy.error.slow ? "slow" : "access";
  if (copy.mimeType === FOLDER || copy.md5Checksum !== keep.md5Checksum || copy.size !== keep.size) return "changed";
  return copy.ownedByMe === false ? "owner" : "";
}

async function trashCopy(env, copy, keep, has) {
  const why = whyNot(copy, keep);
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
async function trashNext(env, [copy, ...rest], keep, has) {
  return copy ? [await trashCopy(env, copy, keep, has), ...(await trashNext(env, rest, keep, has))] : [];
}

// { keep: fileId, ids: [fileId] }
export async function trashCopies(request, env) {
  const body = await request.json().catch(() => ({}));
  const ids = [...new Set(Array.isArray(body.ids) ? body.ids : [])].filter((id) => typeof id === "string" && validId(id) && id !== body.keep);
  if (typeof body.keep !== "string" || !validId(body.keep) || !ids.length || ids.length > AT_ONCE) return json({ error: `name the copy to keep and 1 to ${AT_ONCE} others` }, 400);
  try {
    const [keep, ...copies] = await Promise.all([driveMeta(env, body.keep, FIELDS), ...ids.map((id) => driveMeta(env, id, FIELDS).catch((error) => ({ id, error })))]);
    if (!stays(keep)) return json({ error: "the copy to keep is not there any more", code: "changed" }, 409);
    const going = copies.filter((c) => !whyNot(c, keep)).map((c) => c.id);
    if (env.MEDIA_BUCKET) await Promise.all([shareTags(env, going, keep.id), shareFavourite(env, going, keep.id)]);
    const results = await trashNext(env, copies, keep, await foldersShowing(env, keep.id));
    const done = results.filter((r) => !r.why).map((r) => r.id);
    if (done.length) await noteGone(env, done, true).catch((error) => console.warn("The library index was not told.", error.message));
    return json({ done, failed: results.filter((r) => r.why) });
  } catch (error) {
    return refusal(error);
  }
}

const off = () => json({ error: "this needs the media bucket", code: "off" }, 503);
export const listApart = async (env) => (env.MEDIA_BUCKET ? json((await readJson(env, APART, { keys: [] })).value) : off());

// { key, apart: true or false }
export async function setApart(request, env) {
  if (!env.MEDIA_BUCKET) return off();
  const body = await request.json().catch(() => ({}));
  const key = cleanText(body.key || "", 260);
  if (!key) return json({ error: "which group?" }, 400);
  const saved = await updateJson(env, APART, { keys: [] }, ({ keys }) => ({ keys: [...keys.filter((k) => k !== key), ...(body.apart ? [key] : [])].slice(-APART_MAX) }));
  return saved ? json(saved) : json({ error: "another tab is saving too. Try again" }, 409);
}
