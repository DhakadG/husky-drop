// What the owner can change in the admin without a deploy: the name, contact
// link and photo guests see, and how new shares start.
//
// KV  settings:owner        { name, contact, photoAt, allowZip, showLocation, dark, newBadges, albumMail }
//     settings:photo:<at>   the photo, a small base64 JPEG. A new photo gets a
//                           new key, so its address can be cached for good.
//
// KV serves a changed record everywhere after about a minute.

import { cleanText, json } from "./util.js";

const KEY = "settings:owner";
const photoKey = (at) => `settings:photo:${at}`;
const PHOTO_CHARS = 200_000; // the admin sends 256 x 256, about 30,000

export const savedSettings = (env) => env.KV.get(KEY, "json").then((saved) => withDefaults(saved || {}, env));

// Guests still get their page when KV fails. The settings page must not: it would
// show the defaults, and the next save would write them over the real record.
export const ownerSettings = (env) => savedSettings(env).catch(() => withDefaults({}, env));
export const adminSettings = async (env) => json(await savedSettings(env));

function withDefaults(saved, env) {
  return {
    name: saved.name || cleanText(env.OWNER_DISPLAY_NAME || "", 60),
    contact: saved.contact || "",
    photoAt: saved.photoAt || 0,
    allowZip: saved.allowZip !== false,
    showLocation: saved.showLocation === true,
    dark: saved.dark === true,
    newBadges: saved.newBadges !== false,
    albumMail: saved.albumMail === true, // e-mail to guests: only when the owner asks for it
  };
}

// The part guests may see. The contact link only goes out with a link that cannot open.
export async function ownerForGuests(env, closed) {
  const { name, contact, photoAt, newBadges } = await ownerSettings(env);
  return {
    ownerName: name,
    ...(!newBadges && { newBadges }),
    ...(photoAt && { ownerPhoto: `/api/owner/photo?v=${photoAt}` }),
    ...(closed && contact && { ownerContact: contact }),
  };
}

// "lena@example.com", "mailto:..." or "https://...". Anything else, such as
// "javascript:", would run or mislead on a guest's page.
export function contactLink(value) {
  const text = String(value || "").trim();
  if (!text) return "";
  const mail = text.replace(/^mailto:/i, "");
  if (/^[^\s@/?&#:<>"]+@[^\s@/?&#:<>"]+\.[^\s@/?&#:<>"]+$/.test(mail) && mail.length <= 200) return `mailto:${mail}`;
  if (!/^https:\/\//i.test(text) || text.length > 300 || !URL.canParse(text)) return null;
  const url = new URL(text);
  return url.username || url.password ? null : url.href;
}

export function photoData(value) {
  const [, data] = /^data:image\/jpeg;base64,(\/9j\/[A-Za-z0-9+/]+={0,2})$/.exec(typeof value === "string" && value.length <= PHOTO_CHARS ? value : "") || [];
  return data && data.length % 4 === 0 ? data : null; // atob() refuses other lengths
}

// Another tab may have replaced the photo this one still names. Then the current one stays.
async function keptPhoto(env, at, current) {
  if (!Number.isSafeInteger(at) || at <= 0) return 0;
  // KV may still show us the photo before: a newer one that is there counts.
  return at > current && (await env.KV.get(photoKey(at))) ? at : current;
}

// PUT /api/admin/settings. `photo` is a new picture, `photoAt` 0 removes it.
export async function saveSettings(request, env) {
  const b = await request.json().catch(() => null);
  if (!b || typeof b !== "object") return json({ error: "invalid JSON" }, 400);
  const contact = contactLink(b.contact);
  if (contact === null) return json({ error: "the contact link must be an email address or start with https://", field: "contact" }, 400);
  const photo = b.photo ? photoData(b.photo) : "";
  if (photo === null) return json({ error: "the photo must be a small JPEG", field: "photo" }, 400);
  const before = (await ownerSettings(env)).photoAt;
  const old = await keptPhoto(env, b.photoAt, before);
  const saved = {
    name: cleanText(b.name || "", 60),
    contact,
    photoAt: photo ? Date.now() : old,
    allowZip: b.allowZip !== false,
    showLocation: b.showLocation === true,
    dark: b.dark === true,
    newBadges: b.newBadges !== false,
    albumMail: b.albumMail === true,
  };
  if (photo) await env.KV.put(photoKey(saved.photoAt), photo);
  await env.KV.put(KEY, JSON.stringify(saved));
  // The save counts even when the old photo cannot be removed.
  if (before && before !== saved.photoAt) await env.KV.delete(photoKey(before)).catch((error) => console.warn("The old owner photo stays in KV.", error));
  return json({ ...saved, name: saved.name || cleanText(env.OWNER_DISPLAY_NAME || "", 60) });
}

export async function ownerPhoto(env, url) {
  const at = Number(url.searchParams.get("v"));
  const data = Number.isSafeInteger(at) && at > 0 ? await env.KV.get(photoKey(at)) : null;
  if (!data) return json({ error: "no photo" }, 404);
  return new Response(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), {
    headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=31536000, immutable", "x-content-type-options": "nosniff" },
  });
}
