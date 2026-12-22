// The owner's own favourites, one R2 object. Only the owner ever gets them:
// what guests pick in a share is in share-favs.js.
import { validId } from "./library-drive.js";
import { readJson, updateJson } from "./r2-json.js";
import { json } from "./util.js";

const FAVS = "library/favourites.json"; // { files: [fileId] }
const EMPTY = { files: [] };
const MAX = 20_000;
const AT_ONCE = 2000; // 1,000 tiles, each with a RAW file

const idsOf = (list) => [...new Set(Array.isArray(list) ? list : [])].filter((id) => typeof id === "string" && validId(id));
const off = () => json({ error: "favourites need the media bucket", code: "off" }, 503);

export const listFavourites = async (env) => (env.MEDIA_BUCKET ? json((await readJson(env, FAVS, EMPTY)).value) : off());

// { add: [fileId], remove: [fileId] }
export async function setFavourites(request, env) {
  if (!env.MEDIA_BUCKET) return off();
  const body = await request.json().catch(() => ({}));
  const [add, remove] = [idsOf(body.add), idsOf(body.remove)];
  if (!(add.length + remove.length) || add.length + remove.length > AT_ONCE) return json({ error: `name 1 to ${AT_ONCE} files` }, 400);
  const saved = await updateJson(env, FAVS, EMPTY, ({ files }) => {
    const next = [...new Set([...files, ...add])].filter((id) => !remove.includes(id));
    return next.length > MAX ? null : { files: next };
  });
  if (saved) return json(saved);
  return saved === false ? json({ error: "another tab is saving too. Try again" }, 409) : json({ error: `up to ${MAX.toLocaleString("en")} favourites` }, 400);
}

// The copy that stays is a favourite when one of the copies that go is.
export async function shareFavourite(env, from, to) {
  const saved = await updateJson(env, FAVS, EMPTY, ({ files }) => (!files.includes(to) && files.some((id) => from.includes(id)) ? { files: [...files, to] } : null));
  if (saved === false) throw new Error("the favourite did not move");
}
