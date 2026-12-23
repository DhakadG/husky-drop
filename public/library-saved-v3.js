// What the library looked like last time, kept in this browser, so that it opens
// before the server has answered. Signing out clears it (also in admin.js and admin-v3.js).
export const NAME = "arukura-library";
let out = false; // signed out: a late answer must not bring it back

const quiet = (error) => void console.warn("The library's last state is not used.", error.message);

export async function keep(key, value) {
  if (out) return;
  const cache = await caches.open(NAME);
  await cache.put(`/saved/${key}`, Response.json(value));
  if (out) await caches.delete(NAME);
}
export const save = (key, value) => void keep(key, value).catch(quiet); // private windows may refuse

export async function saved(key) {
  try {
    const answer = await (await caches.open(NAME)).match(`/saved/${key}`);
    return answer ? await answer.json() : null;
  } catch (error) {
    return quiet(error) || null;
  }
}

export function forget() {
  out = true;
  globalThis.caches?.delete(NAME).catch(quiet);
}

// A page of the index, only when this browser has it, however old. Pages never change, so old is right.
const page = (run, n) => fetch(`/api/library/index/${run}/${n}`, { cache: "only-if-cached", mode: "same-origin" }).then((r) => (r.ok ? r.json() : null), () => null);

// All pages of a read, or null when one is missing: then the server is as quick.
export async function savedPages({ run, pages }) {
  const all = await Promise.all(Array.from({ length: pages }, (_, n) => page(run, n)));
  return all.every(Boolean) ? all : null;
}
