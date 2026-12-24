// A guest's own name and photo. They start as those of the Google account; the
// guest can change both, and signing in again never undoes a change.
//
// KV  profile:<id>  { email, name, at, google, ownName, ownPhoto }, in the metadata too, so
//                   that one list has them all for the owner
//     face:<id>     the photo, a small base64 JPEG or PNG, with { at } as metadata
//
// <id> is keyed with the signing secret: guests see it in photo addresses, and
// it must not tell them the account.
import { cleanText, json } from "./util.js";
import { getViewer, signedId, viewerCookie } from "./auth.js";
import { rateLimitRemote } from "./store.js";
import { photoData } from "./settings.js";

const MAX_BYTES = 150_000;
const PEOPLE = 40; // names looked up for one answer
const key = (id) => `profile:${id}`;
const faceKey = (id) => `face:${id}`;
const profileId = (env, email) => signedId(env, `profile:${email.toLowerCase()}`);
const photoOf = (id, p) => (p.at ? `/api/face/${id}?v=${p.at}` : "");
const read = (env, id) => env.KV.get(key(id), "json");
const write = (env, id, p) => env.KV.put(key(id), JSON.stringify(p), { metadata: p });

// Copied once and served from here: a Google address would tell Google who looks at the album.
async function googlePhoto(url) {
  const path = /^https:\/\/lh\d\.googleusercontent\.com\/([\w./=-]+)$/.exec(url)?.[1];
  if (!path) return "";
  const photo = path.replace(/=s\d+(-c)?$/, "=s256-c");
  try {
    const res = await fetch(`https://lh3.googleusercontent.com/${photo}`, { redirect: "manual", signal: AbortSignal.timeout(4000) });
    const bytes = res.ok ? new Uint8Array(await res.arrayBuffer()) : [];
    const image = (bytes[0] === 0xff && bytes[1] === 0xd8) || (bytes[0] === 0x89 && bytes[1] === 0x50);
    if (!image || bytes.length > MAX_BYTES) return "";
    return btoa(Array.from(bytes, (n) => String.fromCharCode(n)).join(""));
  } catch (error) {
    console.warn("The Google photo was not copied.", error.message);
    return "";
  }
}

async function withPhoto(env, id, profile, data) {
  const at = data ? Date.now() : 0;
  if (data) await env.KV.put(faceKey(id), data, { metadata: { at } });
  else await env.KV.delete(faceKey(id));
  return { ...profile, at };
}

// At each sign-in, and for a session from before there were profiles.
export async function syncProfile(env, viewer) {
  const id = await profileId(env, viewer.email);
  const old = await read(env, id);
  const google = viewer.picture || "";
  let next = { ownName: false, ownPhoto: false, at: 0, ...old, email: viewer.email };
  if (!next.ownName) next.name = viewer.name;
  if (!next.ownPhoto && google !== (old?.google || "")) {
    const data = await googlePhoto(google);
    if (data || !google) next = { ...(await withPhoto(env, id, next, data)), google };
  }
  if (JSON.stringify(next) !== JSON.stringify(old)) await write(env, id, next);
  return { id, profile: next };
}

async function mine(env, viewer) {
  const id = await profileId(env, viewer.email);
  const profile = await read(env, id);
  return profile ? { id, profile } : syncProfile(env, viewer);
}

const answer = (viewer, id, p) => ({ email: viewer.email, name: p.name, photo: photoOf(id, p), google: !!viewer.picture });

// The guest who asks, as others see them. null without a sign-in.
export async function guestProfile(request, env) {
  const viewer = await getViewer(request, env);
  if (!viewer) return null;
  const { id, profile } = await mine(env, viewer);
  return answer(viewer, id, profile);
}

// Current names and photos for accounts, without the accounts: Map of email -> { name, photo }.
export async function peopleOf(env, emails) {
  const some = [...new Set(emails.filter(Boolean))].slice(0, PEOPLE);
  const found = await Promise.all(some.map(async (email) => {
    const id = await profileId(env, email);
    const p = await read(env, id);
    return [email, p && { name: p.name, photo: photoOf(id, p) }];
  }));
  return new Map(found.filter(([, p]) => p));
}

async function changed(env, id, viewer, profile, b) {
  const name = cleanText(b.name || "", 60);
  const next = { ...profile, name: name || profile.name, ownName: profile.ownName || (!!name && name !== profile.name) };
  if (b.photo === undefined) return next;
  if (b.photo === "google") {
    const data = await googlePhoto(viewer.picture);
    return data ? { ...(await withPhoto(env, id, next, data)), google: viewer.picture, ownPhoto: false } : null;
  }
  return { ...(await withPhoto(env, id, next, b.photo && photoData(b.photo))), ownPhoto: true };
}

// GET and PUT /api/profile {name, photo?}. `photo` is a small JPEG, "google", or "" to have none.
export async function profileApi(request, env) {
  const viewer = await getViewer(request, env);
  if (request.method === "GET") return json(viewer ? await guestProfile(request, env) : { email: "" });
  if (!viewer) return json({ error: "sign-in required", authRequired: true }, 401);
  const rate = await rateLimitRemote(env, `profile:${request.headers.get("cf-connecting-ip") || "local"}`, 10, 60);
  if (!rate.allowed) return json({ error: "slow down", retryAfter: rate.retryAfter }, 429);
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return json({ error: "invalid JSON" }, 400);
  if (b.photo && b.photo !== "google" && !photoData(b.photo)) return json({ error: "The photo must be a small JPEG." }, 400);
  const { id, profile } = await mine(env, viewer);
  const next = await changed(env, id, viewer, profile, b);
  if (!next) return json({ error: "Google did not send the photo. Try again later." }, 502);
  await write(env, id, next);
  // The name travels in the cookie, so every page that greets the guest has the new one.
  return json(answer(viewer, id, next), 200, { "set-cookie": await viewerCookie(env, { ...viewer, name: next.name }) });
}

// GET /api/face/<id>?v=<at>
export async function faceImage(env, url) {
  const id = url.pathname.slice("/api/face/".length);
  const { value, metadata } = /^[\w-]{20,64}$/.test(id) ? await env.KV.getWithMetadata(faceKey(id)) : {};
  // Another version may still be on its way through KV; it must not be cached under this address.
  if (!value || String(metadata?.at) !== url.searchParams.get("v")) return json({ error: "no photo" }, 404);
  return new Response(Uint8Array.from(atob(value), (c) => c.charCodeAt(0)), {
    headers: { "content-type": value.startsWith("iVBOR") ? "image/png" : "image/jpeg", "cache-control": "private, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
}

async function allProfiles(env, cursor, before = []) {
  const page = await env.KV.list({ prefix: "profile:", cursor });
  const all = [...before, ...page.keys];
  return page.list_complete ? all : allProfiles(env, page.cursor, all);
}

// GET /api/admin/profiles: { people: { <email>: { name, photo } } }
export async function adminProfiles(env) {
  const keys = await allProfiles(env);
  return json({ people: Object.fromEntries(keys.filter((k) => k.metadata?.email).map(({ name, metadata }) => [metadata.email.toLowerCase(), { name: metadata.name, photo: photoOf(name.slice("profile:".length), metadata) }])) });
}

export async function dropProfile(env, email) {
  const id = await profileId(env, email);
  await Promise.all([env.KV.delete(key(id)), env.KV.delete(faceKey(id))]);
}
