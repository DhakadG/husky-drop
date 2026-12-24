// Comments on the photos of a share: one list per share in R2. Off unless the
// owner turned them on. A guest gets names and words only; who wrote what
// (account, device) is for the owner, who can hide, delete and block.
import { cleanText, deviceIdFrom, extractClientInfo, fpFrom, json } from "./util.js";
import { getViewer } from "./auth.js";
import { guestProfile, peopleOf } from "./profiles.js";
import { rateLimitRemote } from "./store.js";
import { listAll } from "./backup.js";
import { readJson, updateJson } from "./r2-json.js";
import { sharedIndex } from "./share-search.js";
import { guestOf, openedShare, otherLikes } from "./share-favs.js";
import { thumb } from "./share-detail.js";
import { validId } from "./library-drive.js";

// ponytail: every comment of a share is in one object; split it by photo if a share ever needs more
const MAX = 1000;
const LENGTH = 500;
const FACES = 5; // photos beside the like button
const EMPTY = { list: [] };
const keyOf = (slug) => `comments/${slug}.json`;
const LINK = /https?:|www\.|\b[\w-]+(?:\.|\s+dot\s+)(?:com|net|org|info|ru|xyz|top|shop|site|online|biz|io|me|cc)\b/i;

const writer = (request, viewer) => ({ email: (viewer?.email || "").toLowerCase(), did: deviceIdFrom(request), fp: fpFrom(request) });
const same = (a, b) => (a.email || b.email ? a.email === b.email : !!a.did && a.did === b.did);

// Names and photos as they are now; the stored name is for guests without an account.
async function forGuests(env, list, likers, me) {
  const people = await peopleOf(env, [...likers.map((g) => g.mail), ...list.map((c) => c.who.email).reverse()]);
  const person = (email, name) => ({ name, photo: "", ...people.get(email) });
  return {
    comments: list.map(({ id, name, text, at, who }) => ({ id, text, at, mine: same(who, me), ...person(who.email, name) })),
    faces: likers.map((g) => person(g.mail, g.name)),
  };
}

function draft(b, viewer) {
  const { id, text, name } = b.add || {};
  const comment = { id: String(id || ""), file: b.file, name: cleanText(viewer?.name || name || "", 60), text: cleanText(text || "", LENGTH), at: Date.now() };
  return /^[\w-]{8,40}$/.test(comment.id) && comment.name && comment.text ? comment : null;
}

async function add(request, env, share, comment, who) {
  const rate = await rateLimitRemote(env, `comments:${request.headers.get("cf-connecting-ip") || "local"}`, 10, 60);
  if (!rate.allowed) return { error: json({ error: "slow down", retryAfter: rate.retryAfter }, 429) };
  const index = await sharedIndex(env, share);
  const row = index?.rows.find((f) => f.id === comment.file && index.shared.has(f.f));
  if (index && !row) return { error: json({ error: "This photo is not in the album any more." }, 404) };
  let full = false;
  const saved = await updateJson(env, keyOf(share.slug), EMPTY, ({ list }) => {
    if (list.some((c) => c.id === comment.id)) return null; // sent twice: the first one arrived
    full = list.length >= MAX;
    return full ? null : { list: [...list, { ...comment, fileName: row?.n || "", flag: LINK.test(comment.text), loc: extractClientInfo(request)?.l || "", who }] };
  }).catch(() => false);
  if (full) return { error: json({ error: "This album can’t take more comments." }, 409) };
  return saved === false ? { error: json({ error: "The comment was not saved." }, 503) } : {};
}

async function post(request, env, share, b, viewer) {
  const me = writer(request, viewer);
  if (!me.email && !me.did) return json({ error: "Allow cookies to comment." }, 400);
  const comment = draft(b, viewer);
  if (!comment) return json({ error: "Type your name and a comment." }, 400);
  return (await add(request, env, share, comment, me)).error;
}

// POST /api/share/comments {slug, pin, file, add?: {id, name, text}}
export async function shareComments(request, env) {
  const b = await request.json().catch(() => ({}));
  const { share, viewer: asked, error } = await openedShare(request, env, b); // `asked` only where the share needs the account
  if (error) return error;
  if (typeof b.file !== "string" || !validId(b.file)) return json({ error: "file required" }, 400);
  const on = share.comments === true && share.mode !== "redirect";
  const viewer = asked || (await getViewer(request, env));
  const refused = b.add && on && (await post(request, env, share, b, viewer));
  if (refused) return refused;
  const guest = share.likes === false ? null : await guestOf(request, env, share, asked);
  const [others, { value }, me] = await Promise.all([guest && otherLikes(env, share.slug, b.file, guest.key), on ? readJson(env, keyOf(share.slug), EMPTY) : { value: EMPTY }, guestProfile(request, env)]);
  const shown = value.list.filter((c) => c.file === b.file && !c.hidden);
  const likers = on ? (others || []).filter((g) => g.name).slice(0, FACES) : [];
  return json({ on, likes: others && others.length, me: me && { name: me.name, photo: me.photo }, ...(await forGuests(env, shown, likers, writer(request, viewer))) });
}

// ---- The owner ----

export async function adminComments(env, slug) {
  const share = await env.KV.get(`share:${slug}`, "json");
  if (!share) return json({ error: "share not found" }, 404);
  const { list } = (await readJson(env, keyOf(slug), EMPTY)).value;
  const index = list.length ? await sharedIndex(env, share) : null;
  const rows = new Map((index?.rows || []).map((f) => [f.id, f]));
  const picture = (id) => (rows.get(id)?.th ? thumb(rows.get(id)) : "");
  return json({ comments: list.map((c) => ({ ...c, picture: picture(c.file) })).reverse() });
}

// POST /api/admin/shares/:slug/comments {id, do: "hide" | "show" | "delete"}
export async function moderateComment(request, env, slug) {
  const b = await request.json().catch(() => ({}));
  if (!["hide", "show", "delete"].includes(b.do)) return json({ error: "hide, show or delete" }, 400);
  let found = false;
  const saved = await updateJson(env, keyOf(slug), EMPTY, ({ list }) => {
    found = list.some((c) => c.id === b.id);
    if (!found) return null;
    return { list: b.do === "delete" ? list.filter((c) => c.id !== b.id) : list.map((c) => (c.id === b.id ? { ...c, hidden: b.do === "hide" } : c)) };
  }).catch(() => false);
  if (saved === false) return json({ error: "Not saved. Try again." }, 503);
  return found ? json({ ok: true }) : json({ error: "comment not found" }, 404);
}

// With the share, or a new one at the same address would start with these comments.
export const dropComments = async (env, slug) => env.MEDIA_BUCKET.delete(keyOf(slug));

// What one guest wrote, in every share.
export async function dropGuestComments(env, { email, dids, fps }) {
  const theirs = ({ who }) => (who.email ? who.email === email : dids.has(who.did) || fps.has(who.fp));
  const keys = (await listAll(env.MEDIA_BUCKET, { prefix: "comments/" })).map((o) => o.key);
  const counts = await Promise.all(keys.map(async (key) => {
    let gone = 0;
    const saved = await updateJson(env, key, EMPTY, ({ list }) => {
      gone = list.filter(theirs).length;
      return gone ? { list: list.filter((c) => !theirs(c)) } : null;
    });
    if (saved === false) throw new Error("a comment was not deleted");
    return gone;
  }));
  return counts.reduce((sum, n) => sum + n, 0);
}
