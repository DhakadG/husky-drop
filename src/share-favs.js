// Guest favourites: one small list per guest and share in R2. A guest is the
// Google account where the share asks for one, and the device everywhere else.
// `mail` is for the owner and for the photo beside a like; guests never get it.
// File ids come from guests, so nothing is signed or shown before it is found in the share's own index.
import { cleanText, deviceIdFrom, json, sha256 } from "./util.js";
import { getViewer } from "./auth.js";
import { gatePin, rateLimitRemote } from "./store.js";
import { loadActiveShare, requireViewer } from "./share.js";
import { listAll } from "./backup.js";
import { readJson, updateJson } from "./r2-json.js";
import { sharedIndex, signFiles } from "./share-search.js";
import { thumb } from "./share-detail.js";
import { validId } from "./library-drive.js";

const MAX = 2000; // favourites of one guest
const BATCH = 200;
// ponytail: the owner sees the 200 guests who picked last; page the tab if a share ever has more
const GUESTS = 200;
const COVERS = 4;
const EMPTY = { name: "", since: 0, ids: [] };
const prefix = (slug) => `favs/${slug}/`;
const idsFrom = (list) => (Array.isArray(list) ? list : []).slice(0, BATCH).filter((id) => typeof id === "string" && validId(id));

export async function guestOf(request, env, share, signedIn, typed = "") {
  const viewer = signedIn || (await getViewer(request, env));
  // Not whoever happens to be signed in: the list would vanish when that session ends.
  const id = signedIn ? `mail:${signedIn.email.toLowerCase()}` : deviceIdFrom(request);
  return { key: id && `${prefix(share.slug)}${(await sha256(id)).slice(0, 40)}.json`, name: cleanText(viewer?.name || typed, 80), mail: viewer?.email || "" };
}

async function change(env, { key, name, mail }, on, off) {
  let full = false;
  const saved = await updateJson(env, key, EMPTY, (was) => {
    const ids = new Set(was.ids);
    for (const id of off) ids.delete(id);
    for (const id of on) ids.add(id);
    full = ids.size > MAX;
    return full ? null : { name: name || was.name, mail: mail || was.mail || "", since: was.since || Date.now(), ids: [...ids] };
  });
  if (full) return json({ error: `You can pick up to ${MAX.toLocaleString("en-GB")} favourites.` }, 409);
  return saved ? json({ on: true }) : json({ error: "The favourites were not saved. Tap the heart again." }, 503);
}

// What the guest picked and can still see. `from` asks for the files too, a page at a time.
async function picked(env, share, ids, from) {
  const index = ids.length ? await sharedIndex(env, share) : null;
  if (!index) return { on: true, ids, indexed: false };
  const mine = new Set(ids);
  const rows = index.rows.filter((f) => mine.has(f.id) && index.shared.has(f.f)).sort((x, y) => y.t - x.t);
  const answer = { on: true, ids: rows.map((f) => f.id), indexed: true };
  if (from >= 0) answer.files = await signFiles(env, share, index, rows.slice(from, from + BATCH));
  return answer;
}

// The share a guest may use now, and the account it asked for.
export async function openedShare(request, env, b) {
  const { share, error } = await loadActiveShare(env, cleanText(b.slug || "", 60));
  if (error) return { error };
  const gate = await requireViewer(request, env, share);
  if (gate.error) return gate;
  return { share, viewer: gate.viewer, error: await gatePin(request, env, share, b.pin, "share:", `share-${share.slug}`) };
}

// POST /api/share/favs {slug, pin, name?, on?, off?, from?}
export async function shareFavs(request, env) {
  const b = await request.json().catch(() => ({}));
  const { share, viewer, error } = await openedShare(request, env, b);
  if (error) return error;
  if (share.likes === false || share.mode === "redirect") return json({ on: false });
  const guest = await guestOf(request, env, share, viewer, b.name);
  if (!guest.key) return json({ on: false }); // no cookies: nothing to keep a list under
  const [on, off] = [idsFrom(b.on), idsFrom(b.off)];
  if (!on.length && !off.length) return json(await picked(env, share, (await readJson(env, guest.key, EMPTY)).value.ids, Number.isInteger(b.from) ? b.from : -1));
  const rate = await rateLimitRemote(env, `favs:${request.headers.get("cf-connecting-ip") || "local"}`, 60, 60);
  if (!rate.allowed) return json({ error: "slow down", retryAfter: rate.retryAfter }, 429);
  return change(env, guest, on, off);
}

async function newestLists(env, slug) {
  const { objects } = await env.MEDIA_BUCKET.list({ prefix: prefix(slug), limit: 1000 });
  const last = objects.sort((x, y) => y.uploaded - x.uploaded).slice(0, GUESTS);
  return Promise.all(last.map(async ({ key }) => ({ key, ...(await readJson(env, key, EMPTY)).value })));
}

// The other guests who picked a photo, newest first. The page adds the guest's own heart, which it knows sooner.
const counted = new Map(); // ponytail: per-isolate, a minute old at most; a stored count if shares get very busy
export async function otherLikes(env, slug, id, mine) {
  let hit = counted.get(slug);
  if (!hit || Date.now() - hit.at > 60_000) {
    // Awaited first: a request must not wait for the reads of another one.
    hit = { at: Date.now(), lists: await newestLists(env, slug) };
    if (counted.size > 50) counted.clear();
    counted.set(slug, hit);
  }
  return hit.lists.filter((guest) => guest.key !== mine && guest.ids.includes(id));
}

// ---- The owner ----

async function listsOf(env, slug) {
  const lists = await newestLists(env, slug);
  // Numbered in the order they came, so a guest without a name keeps the number.
  return lists.sort((x, y) => x.since - y.since).map((guest, i) => ({ ...guest, name: guest.name || `Guest ${i + 1}` }));
}

export async function sharePicks(env, slug) {
  const share = await env.KV.get(`share:${slug}`, "json");
  if (!share) return json({ error: "share not found" }, 404);
  const lists = (await listsOf(env, slug)).filter((guest) => guest.ids.length);
  const index = lists.length ? await sharedIndex(env, share) : null;
  if (!index) return json({ indexed: !lists.length, guests: [] });
  const rows = new Map(index.rows.filter((f) => index.shared.has(f.f)).map((f) => [f.id, f]));
  const guests = lists.map(({ name, mail, ids }) => {
    const files = ids.map((id) => rows.get(id)).filter(Boolean);
    const covers = files.filter((f) => f.th).slice(-COVERS).map(thumb);
    return { name, email: mail || "", covers, files: files.map((f) => ({ id: f.id, name: f.n })) };
  });
  return json({ indexed: true, guests: guests.filter((g) => g.files.length).sort((x, y) => y.files.length - x.files.length) });
}

// With the share, or a new one at the same address would start with these picks.
export async function dropFavs(env, slug) {
  const { objects, truncated } = await env.MEDIA_BUCKET.list({ prefix: prefix(slug), limit: 1000 });
  if (objects.length) await env.MEDIA_BUCKET.delete(objects.map((o) => o.key));
  if (truncated) await dropFavs(env, slug);
}

// The lists of one guest in every share: under the account, under a device, and those of a device where the account was signed in.
export async function dropGuestFavs(env, { email, dids }) {
  const names = new Set(await Promise.all([...(email ? [`mail:${email}`] : []), ...dids].map(async (id) => `${(await sha256(id)).slice(0, 40)}.json`)));
  const keys = (await listAll(env.MEDIA_BUCKET, { prefix: "favs/" })).map((o) => o.key);
  const theirs = await Promise.all(keys.map(async (key) => {
    const named = names.has(key.slice(key.lastIndexOf("/") + 1));
    if (!named && !email) return false;
    // An account in the list says more than the device: somebody else can have used it.
    const mail = (await readJson(env, key, EMPTY)).value.mail?.toLowerCase();
    return mail ? mail === email : named;
  }));
  const gone = keys.filter((_, i) => theirs[i]);
  await Promise.all(gone.map((key) => env.MEDIA_BUCKET.delete(key)));
  return gone.length;
}
