// Names of what a saved album keeps on the device. The page (share-offline-save-v3.js)
// writes under them and the service worker (sw.js) reads: both load this file.
globalThis.offlineKeys = (() => {
  const PREFIX = "arukura-offline-";
  const HOME = "https://offline.arukura.local";
  const MEDIA = /^\/api\/share\/media\/[^/]+\/([^/]+)\/([^/]+)\/([^/]+)\//;
  const BIGGER = ["thumb-lo", "thumb-md", "thumb-hi"];

  // The signed folder token is made again for each listing. The folder id in it stays.
  function folderOf(token) {
    if (!token) return "";
    try {
      return atob(token.split(".")[0].replace(/-/g, "+").replace(/_/g, "/")).split(".")[2] || token;
    } catch {
      return token;
    }
  }

  // Media is named by file, version and size: the signature in its address can change.
  function urlKey(url) {
    const { pathname, searchParams } = new URL(url, HOME);
    const media = MEDIA.exec(pathname);
    if (media) return `${HOME}/media/${media[1]}/${media[3]}/${media[2]}`;
    searchParams.delete("inline");
    const rest = pathname.startsWith("/api/") ? searchParams.toString() : ""; // pages and scripts have one copy
    return `${HOME}${pathname}${rest ? `?${rest}` : ""}`;
  }

  // Only the two larger sizes are saved. They stand in for the smallest one.
  function urlKeys(url) {
    const key = urlKey(url);
    const at = BIGGER.indexOf(key.split("/").pop());
    return at < 0 || !key.startsWith(`${HOME}/media/`) ? [key] : BIGGER.slice(at).map((size) => key.replace(/[^/]+$/, size));
  }

  // "bytes=a-b" of a file of `size` bytes: [first, last], or null when it asks for nothing real.
  function range(value, size) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(value || "");
    if (!m || (!m[1] && !m[2])) return null;
    const first = m[1] ? Number(m[1]) : Math.max(0, size - Number(m[2]));
    const last = m[1] && m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    return first <= last && first < size ? [first, last] : null;
  }

  // True when the server's answer about an album ends the saved copy: it closed, it
  // got a PIN after the save, or this device is no longer signed in as the person who saved it.
  function ended(status, meta, saved) {
    if ([403, 404, 410].includes(status)) return true;
    if (status !== 200 || !meta) return false;
    return meta.state !== "active" || (!!meta.requiresPin && !saved.lock) || (!!meta.requiresAuth && (!meta.viewer || meta.viewer.email !== saved.viewer));
  }

  async function digest(slug, pin) {
    const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${slug}\n${pin}`));
    return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  return {
    PREFIX, digest, ended, folderOf, range, urlKey, urlKeys,
    cacheName: (slug) => PREFIX + slug,
    slugOf: (url) => /^\/s\/([^/]+)/.exec(new URL(url, HOME).pathname)?.[1] || "",
    postKey: (path, body) => `${HOME}${path}/${folderOf(body?.folderToken)}`,
    STATUS: `${HOME}/status`,
    PAGE: `${HOME}/page`,
  };
})();
