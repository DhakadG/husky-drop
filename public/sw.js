/* global importScripts, clients, offlineKeys */
// The service worker of saved albums. It is registered for /s/ only, and only
// after a guest saves an album. Pages, scripts and listings come from the network
// first: the saved copy answers only when the network does not.
importScripts("/sw-keys.js");
const K = offlineKeys;
const POSTS = new Set(["/api/share/list", "/api/share/summary", "/api/share/stats", "/api/share/verify"]);

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(clients.claim()));

const answer = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });

// The saved copy of an album, or null. A copy past the album's last day is deleted.
async function copyOf(slug) {
  const name = K.cacheName(slug);
  if (!slug || !(await caches.has(name))) return null;
  const cache = await caches.open(name);
  const status = await cache.match(K.STATUS).then((hit) => hit?.json());
  if (status && !(status.expiresAt && status.expiresAt < Date.now())) return { cache, status };
  await caches.delete(name);
  return null;
}

async function part(response, header) {
  const blob = await response.blob();
  const at = K.range(header, blob.size);
  if (!at) return new Response(null, { status: 416, headers: { "content-range": `bytes */${blob.size}` } });
  const [first, last] = at;
  return new Response(blob.slice(first, last + 1, blob.type), {
    status: 206,
    headers: { "content-type": blob.type, "content-length": String(last - first + 1), "content-range": `bytes ${first}-${last}/${blob.size}`, "accept-ranges": "bytes" },
  });
}

// A photo or video of one version never changes, so the saved file is as good as the network's.
async function media(request, slug) {
  const copy = await copyOf(slug);
  const hits = copy ? await Promise.all(K.urlKeys(request.url).map((key) => copy.cache.match(key))) : [];
  const hit = hits.find(Boolean);
  if (!hit) return fetch(request);
  const header = request.headers.get("range");
  return header ? part(hit, header) : hit;
}

async function meta(request, slug) {
  try {
    const response = await fetch(request);
    const copy = await copyOf(slug);
    if (copy) {
      const data = await response.clone().json().catch(() => null);
      if (K.ended(response.status, data, copy.status)) await caches.delete(K.cacheName(slug));
    }
    return response;
  } catch (error) {
    const hit = await (await copyOf(slug))?.cache.match(K.urlKey(request.url));
    if (!hit) throw error;
    return answer({ ...(await hit.json()), offline: true });
  }
}

// The owner changed the PIN: the one of the copy is refused, or another one opens the album.
async function dropOldPin(slug, pin, opened) {
  const copy = await copyOf(slug);
  if (copy?.status.lock && ((await K.digest(slug, pin)) === copy.status.lock) !== opened) await caches.delete(K.cacheName(slug));
}

async function answerPost(request, slug) {
  const { pathname } = new URL(request.url);
  const body = await request.clone().json().catch(() => ({}));
  try {
    const response = await fetch(request);
    if ([200, 401].includes(response.status) && pathname.endsWith("/verify")) await dropOldPin(slug, body.pin || "", response.ok);
    return response;
  } catch (error) {
    const copy = await copyOf(slug);
    if (!copy || body.pageToken) throw error; // the copy holds whole folders, not pages
    if (pathname.endsWith("/verify")) return (await K.digest(slug, body.pin || "")) === copy.status.lock ? answer({ ok: true }) : answer({ error: "wrong pin" }, 401);
    const hit = await copy.cache.match(K.postKey(pathname, body));
    if (!hit) throw error;
    return hit;
  }
}

async function file(request, slug, key) {
  try {
    return await fetch(request);
  } catch (error) {
    const hit = await (await copyOf(slug))?.cache.match(key);
    if (!hit) throw error;
    return hit;
  }
}

// Signing out ends every saved album on this device.
async function logout(request) {
  const response = await fetch(request);
  if (response.ok) await Promise.all((await caches.keys()).filter((name) => name.startsWith(K.PREFIX)).map((name) => caches.delete(name)));
  return response;
}

function handler(request, url) {
  if (request.cache === "reload") return null; // the saver
  const { pathname } = url;
  if (request.method === "POST") return pathname === "/api/auth/logout" ? logout : POSTS.has(pathname) ? answerPost : null;
  if (request.method !== "GET" || /^\/api\/share\/(dl|zip)\//.test(pathname) || request.destination === "document" && !K.slugOf(url)) return null;
  if (pathname.startsWith("/api/share/meta/")) return meta;
  if (pathname.startsWith("/api/")) return media;
  return (req, slug) => file(req, slug, request.mode === "navigate" ? K.PAGE : K.urlKey(req.url));
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  const run = url.origin === location.origin && handler(request, url);
  if (!run) return; // downloads and other sites go past
  const slug = request.mode === "navigate" ? Promise.resolve(K.slugOf(url)) : clients.get(event.clientId).then((client) => (client ? K.slugOf(client.url) : ""));
  event.respondWith(slug.then((name) => run(request, name)));
});
