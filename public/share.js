import { computeJustifiedRows, hoverZoomOrigin, positionPreview } from "./share-gallery-layout.js";
import { delayedSkeleton, skelTiles } from "./skeleton.js";
import { createSmartHeaderState } from "./share-smart-header.js";
import { switchGoogleAccount } from "./share-access.js";
import {
  $,
  canHoverPreview,
  allowZip,
  crumbs,
  current,
  fx,
  lightboxItems,
  listingCache,
  meta,
  pin,
  selected,
  setAllowZip,
  setCurrent,
  setLightboxItems,
  setListFetchedAt,
  setMeta,
  setPin,
  setSortMode,
  setViewer,
  slug,
  sortMode,
  uiIcon,
  viewer,
  visibleFiles,
} from "./share-state.js";
import { byPlace, driveOrder, FILE_ORDER, folderSort, needsAll } from "./share-order-v3.js";
import { toast, writeLength } from "./share-utils.js";
import { identify } from "./identity.js";
import { trackEvent, installTracking } from "./share-beacon.js";
import { downloadFile, downloadFormat } from "./share-download.js";
import { cachedJson, rememberJson } from "./share-cache.js";
import { ensureVideoPoster, heatVideoTile, installHoverPreview, probeVideoMetadata, warmVideoTile } from "./share-preview.js";
import { openViewer } from "./share-viewer.js";
import { vs } from "./share-viewer-state.js";
import { iconFor, page as host, thumbUrl } from "./share-urls.js";
import {
  cancelTouchSelection,
  downloadZip,
  installTouchSelection,
  isSelected,
  sel3,
  selectAll,
  toggleSelect,
  updateSelInfo,
} from "./share-select.js";


// Share gallery: Google-sign-in + PIN gate, folder navigation keyed on a
// stable folder id (never on the rotating signed "ls" token), a justified
// (Google-Photos-style) tile layout, a PhotoSwipe + Swiper media viewer,
// scrubbable hover previews, accelerated parallel-range downloads, and a
// batched browsing-analytics beacon.

Object.assign(host, { relayout: scheduleLayout, more: loadNextPage, tools: setGalleryToolsOpen });
host.frame = () => import("./share-viewer-v3.js");
let v3 = null; // share-v3.js, loaded by init()
// Gallery density runs 1-9 in quarter steps; the strip slider stays integer.
const clampTileScale = (value) => {
  const n = Number(value);
  return Math.max(1, Math.min(9, Number.isFinite(n) ? Math.round(n * 4) / 4 : 5));
};
let tileScale = clampTileScale(localStorage.getItem("lhdb_gallery_scale") ?? (localStorage.getItem("lhdb_tile_size") === "compact" ? 3 : localStorage.getItem("lhdb_tile_size") === "large" ? 7 : 5));
let summarySeq = 0;

const cardObserver =
  "IntersectionObserver" in window
    ? new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const file = entry.target._file;
            if (!file) continue;
            if (!/^video\//.test(file.mime)) {
              cardObserver.unobserve(entry.target);
              continue;
            }
            warmVideoTile(file, entry.isIntersecting);
            if (entry.isIntersecting && !file.aspect && !file.thumb) probeVideoMetadata(file);
            // A video with no Drive thumbnail used to stay a blank chip until
            // the pointer landed on it. Pull its own poster as it scrolls near.
            if (entry.isIntersecting && !file.thumb) ensureVideoPoster(file, entry.target);
          }
        },
        { rootMargin: "700px" },
      )
    : null;
// Second, margin-less observer: only tiles really in view buffer ahead.
const hotObserver =
  "IntersectionObserver" in window
    ? new IntersectionObserver((entries) => {
        for (const entry of entries) if (entry.target._file) heatVideoTile(entry.target._file, entry.isIntersecting);
      })
    : null;
const moreObserver =
  "IntersectionObserver" in window
    ? new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            // Speculative: a failure here only means the click fetches again
            // (and shows "Could not load" if it fails too).
            if (entry.isIntersecting && entry.target._folder) prefetchMore(entry.target._folder).catch(() => {});
          }
        },
        { rootMargin: "700px" },
      )
    : null;

init();

async function init() {
  $("ws-state").dataset.state = "checking";
  try {
    v3 = await import("./share-v3.js");
  } catch {
    $("loading").textContent = "Couldn’t load this page. Check your connection and reload.";
    return;
  }
  let r;
  const showGone = () => v3.showGone(r ? r.status : 0, meta);
  try {
    r = await fetch(`/api/share/meta/${encodeURIComponent(slug)}`);
  } catch {
    $("loading").classList.add("hidden");
    return showGone();
  }
  $("loading").classList.add("hidden");
  if (!r.ok) return showGone();
  const loaded = await r.json().catch(() => null);
  if (!loaded) return showGone();
  setMeta(loaded);
  const returnHash = sessionStorage.getItem(`lhdb_sreturn_${slug}`);
  if (returnHash) {
    sessionStorage.removeItem(`lhdb_sreturn_${slug}`);
    const place = new URL(returnHash, location.href);
    const failed = new URLSearchParams(location.search).get("signinError");
    if (failed) place.searchParams.set("signinError", failed);
    if (place.searchParams.get("ui") === "2") return location.replace(place); // sign-in came back without it
    if (location.hash.length <= 1) history.replaceState(null, "", place);
  }
  if (meta.state === "expired") return showGone();
  if (meta.state !== "active") return showGone();
  $("ws-state").dataset.state = "secure";
  document.title = `${meta.label} · Arukura`;
  v3.paintOwner(meta);
  applyTheme(meta.theme || {});
  logOpenOnce();
  identify({ slug, kind: "share", linkedId: meta.viewer?.email || "" });
  setViewer(meta.viewer || null);

  const needsAuth = !!meta.requiresAuth && !viewer;
  if (needsAuth) return showGate(true, !!meta.requiresPin);

  if (meta.requiresPin) {
    if (pin && (await verifyPinValue(pin, true))) return enter();
    return showGate(false, true);
  }
  enter();
}

function applyTheme(theme) {
  v3.paintTheme(theme);
  if (theme.logoUrl) {
    $("link-logo").src = theme.logoUrl;
    $("link-logo").classList.remove("hidden");
  }
}

function logOpenOnce() {
  // A guest who signs in comes back to a second load: it adds the name, not a second open.
  const key = `lhdb_sopen_${slug}`;
  const seen = sessionStorage.getItem(key);
  if (seen === "named" || (seen && !meta.viewer)) return;
  sessionStorage.setItem(key, meta.viewer ? "named" : "1");
  fetch("/api/share/opened", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ slug, again: !!seen }),
  }).catch(() => {});
}

// ---- Gate: Google sign-in + PIN combined on one screen ----

// Signing in leaves the site and comes back to the bare link.
function rememberPlace() {
  const place = location.search + location.hash;
  if (place.length > 1) sessionStorage.setItem(`lhdb_sreturn_${slug}`, place);
}

export function showGate(needsAuth, needsPin) {
  const gate = $("gate");
  gate.classList.remove("hidden");
  fx.fadeIn(gate);
  $("gate-label").textContent = needsAuth ? "Sign in to continue" : meta.label;
  $("gate-signed-out").classList.toggle("hidden", !needsAuth);
  $("gate-signed-in").classList.toggle("hidden", !viewer);
  if (viewer) {
    const avatar = $("viewer-avatar");
    if (viewer.picture) {
      avatar.src = viewer.picture;
      avatar.classList.remove("hidden");
    } else {
      avatar.classList.add("hidden");
    }
    $("viewer-name").textContent = viewer.name || "";
    $("viewer-email").textContent = viewer.email || "";
  }
  $("gate-pin").classList.toggle("hidden", !needsPin);
  $("pin").inputMode = meta?.pinDigits === false ? "text" : "numeric";
  $("pin-go").classList.toggle("hidden", !needsPin || needsAuth);
  v3.paintGate(meta, needsAuth, needsPin);
  const startGoogleSignIn = () => {
    // The OAuth round trip lands on /s/:slug; keep the folder path so the
    // viewer comes back to the folder they were sent to.
    rememberPlace();
    location.href = `/api/auth/login?slug=${encodeURIComponent(slug)}`;
  };
  $("google-signin").onclick = startGoogleSignIn;
  const switchAccount = $("switch-google-account");
  switchAccount.onclick = () =>
    void switchGoogleAccount({
      button: switchAccount,
      error: $("gate-err"),
      logout: () => fetch("/api/auth/logout", { method: "POST" }),
      navigate: startGoogleSignIn,
    });
  $("pin-go").onclick = tryPin;
  $("pin")?.addEventListener("keydown", (e) => e.key === "Enter" && tryPin());
  handleSigninError();
}

function shakeGate() {
  if (!matchMedia("(prefers-reduced-motion: reduce)").matches) $("gate").querySelector(".d3-card").animate({ translate: ["0", "-6px", "6px", "-6px", "6px", "0"] }, 360);
}

function handleSigninError() {
  const q = new URLSearchParams(location.search);
  const err = q.get("signinError");
  if (!err) return;
  $("gate-err").textContent = err;
  shakeGate();
  q.delete("signinError");
  const clean = location.pathname + (q.toString() ? `?${q}` : "") + location.hash;
  history.replaceState(null, "", clean);
}

async function tryPin() {
  const candidate = $("pin").value.trim();
  if (!candidate) return;
  if (!(await verifyPinValue(candidate))) return;
  setPin(candidate);
  sessionStorage.setItem(`lhdb_spin_${slug}`, pin);
  $("gate").classList.add("hidden");
  enter();
}

async function verifyPinValue(candidate, silent = false) {
  if (!silent) $("gate-err").textContent = "";
  const r = await fetch("/api/share/verify", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ slug, pin: candidate }),
  }).catch(() => null);
  if (r?.ok) return true;
  // Offline is worth saying even for the silent stored-PIN check: the gate
  // would otherwise appear with no reason. A wrong stored PIN stays silent.
  if (!r) {
    $("gate-err").textContent = "Can't reach the server. Check your connection and try again.";
    return false;
  }
  if (silent) return false;
  const d = await r.json().catch(() => ({}));
  if (r.status === 401 && d.authRequired) {
    $("gate-err").textContent = "Please sign in with Google first.";
  } else if (r.status === 429) {
    v3.lockGate(d.retryAfter || 60);
  } else {
    $("gate-err").textContent = /^wrong/i.test(d.error || "") ? v3.wrongPin(meta) : d.error || "Wrong password.";
  }
  $("pin").select(); // the next try replaces this one
  shakeGate();
  return false;
}

function enter() {
  if (meta.mode === "redirect") return doRedirect();
  showGallery();
}

async function doRedirect() {
  $("redirect-panel").classList.remove("hidden");
  $("redirect-label").textContent = meta.label;
  const r = await fetch("/api/share/redirect", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ slug, pin }),
  }).catch(() => null);
  const d = r ? await r.json().catch(() => ({})) : { error: "Can't reach the server. Check your connection and reload." };
  if (!r?.ok || !d.urls?.length) {
    $("redirect-label").textContent = d.error || "Could not open this share.";
    return;
  }
  const box = $("redirect-links");
  box.innerHTML = "";
  d.urls.forEach((url, i) => {
    const a = document.createElement("a");
    a.className = "c-button is-primary";
    a.href = url;
    a.rel = "noreferrer";
    a.textContent = d.urls.length === 1 ? "Open the folder in Google Drive" : `Open folder ${i + 1} in Google Drive`;
    box.appendChild(a);
  });
  if (d.urls.length === 1) location.href = d.urls[0];
}

// The owner's order comes first. A choice made in this album replaces it, one made
// in another album does not.
function useOwnerSort(sortEl) {
  if (meta.sort !== "custom") sortEl.querySelector("[value=custom]")?.remove();
  if (!meta.sort) return;
  const own = localStorage.getItem(`lhdb_sort:${slug}`);
  setSortMode([...sortEl.options].some((o) => o.value === own) ? own : meta.sort);
}

async function showGallery() {
  $("main").classList.remove("hidden");
  $("label").textContent = meta.label;
  void v3.offline.begin();
  $("select-all").addEventListener("click", () => v3.zip.selectAll());
  $("select-none").addEventListener("click", () => v3.zip.clear());
  $("zip-btn").addEventListener("click", downloadZip);
  $("mobile-clear")?.addEventListener("click", () => selectAll(false));
  $("mobile-zip")?.addEventListener("click", downloadZip);
  const sortEl = $("sort");
  useOwnerSort(sortEl);
  sortEl.value = sortMode;
  sortEl.addEventListener("change", () => {
    const before = listOrder();
    setSortMode(sortEl.value);
    localStorage.setItem(meta.sort ? `lhdb_sort:${slug}` : "lhdb_sort", sortMode);
    // A paged folder is reloaded in the new order; a fully loaded one is
    // simply re-sorted in place.
    if (before !== listOrder() && (current?.folders || []).some((f) => f.nextPageToken) && crumbs.length) navigate(crumbs[crumbs.length - 1], { push: false, fromHistory: true });
    else {
      render();
      loadWhole().catch(console.error);
    }
  });
  installTileSizeControl();
  installDownloadFormatControl();
  installFilterControl();
  installGalleryTools();
  installV3Tools();
  // The page can get narrower without a window resize (a scrollbar, a zoom step): rows that are too wide wrap.
  let wide = 0;
  new ResizeObserver(([entry]) => {
    const width = Math.floor(entry.contentRect.width);
    if (width !== wide) scheduleLayout();
    wide = width;
  }).observe(document.querySelector("main"));
  window.addEventListener("blur", cancelTouchSelection);
  document.addEventListener("visibilitychange", () => document.hidden && cancelTouchSelection());
  window.addEventListener("popstate", onPopState);
  installTracking();
  crumbs.push({ fid: "", name: meta.label, token: "" });
  // A reload or a shared deep link carries the folder path in the hash;
  // walk it down from the root before the first paint instead of always
  // landing on the root and forgetting where the viewer was.
  const fids = location.hash.slice(1).split("/").filter(Boolean);
  loadFolderStats();
  await openAlbum(fids);
  await openItem();
  installSmartGalleryHeader();
}

// The photo a link names, once its folder is on the page.
async function openItem() {
  const linked = new URL(location.href).searchParams.has("item");
  if (!linked) return;
  const gone = () => toast("That photo is not here any more", "It may have been moved or removed. Here is the rest of the album.", "info");
  await import("./share-viewer-v3.js").then((m) => m.openLinked(gone)).catch(() => toast("That photo could not be opened", "Check your connection, then tap it in the album.", "error"));
}

function installV3Tools() {
  v3.tools.installView();
  v3.tools.installSearch({
    slug,
    block: v3.block,
    blockButton: v3.blockButton,
    pin: () => pin,
    current: () => current,
    setCurrent,
    render: () => render(),
    listOrder,
    reload: () => navigate(crumbs[crumbs.length - 1], { push: false, fromHistory: true }),
    openHash: () => onPopState(),
  });
  v3.comments.install({
    slug, toast, pin: () => pin, owner: () => meta.ownerName, profile: (edit) => v3.profileOf(meta.viewer, edit),
    signIn: () => {
      rememberPlace();
      location.href = `/api/auth/login?slug=${encodeURIComponent(slug)}`;
    },
  });
  v3.fresh.install({
    toast,
    current: () => current,
    setCurrent,
    render: () => render(),
    leaveAll: () => v3.zip.moved(),
  });
  v3.favs.install({
    slug,
    visible: visibleFiles,
    toast,
    pin: () => pin,
    owner: () => meta.ownerName,
    current: () => current,
    setCurrent,
    render: () => render(),
    listOrder,
    reload: () => navigate(crumbs[crumbs.length - 1], { push: false, fromHistory: true }),
    leaveAll: () => v3.zip.moved(),
  });
  v3.zip.install({
    picks: () => v3.favs.shown(),
    slug,
    sel: sel3,
    selected,
    isSelected,
    toggle: toggleSelect,
    visible: visibleFiles,
    toast,
    pin: () => pin,
    allowZip: () => allowZip,
    current: () => current,
    here: () => crumbs.at(-1),
    stats: () => folderStats,
    filter: () => filterMode,
    format: downloadFormat,
    closeView: () => setGalleryToolsOpen(false),
    open: (sub) => navigate({ fid: sub.fid, name: sub.name, token: sub.ls }, { push: true }),
    track: (type, data) => trackEvent(type, meta?.label || slug, data),
  });
  if (viewer) v3.paintAccount(viewer, (button, error) => void switchGoogleAccount({
    button,
    error,
    logout: () => fetch("/api/auth/logout", { method: "POST" }),
    navigate: () => {
      rememberPlace();
      location.href = `/api/auth/login?slug=${encodeURIComponent(slug)}`;
    },
  }));
}

async function openAlbum(fids) {
  await navigate(crumbs[0], { push: false, fromHistory: fids.length > 0, quiet: fids.length > 0 });
  await restorePath(fids);
}

// Folders come first in a listing, so one that is not on the page is on the next few.
async function findFolder(fid, pages = 10) {
  const sub = (current?.folders || []).flatMap((f) => f.subfolders || []).find((s) => s.fid === fid) || v3.tools.pathStep(fid);
  const folder = (current?.folders || []).find((f) => f.nextPageToken && f.subfolders?.length);
  if (sub || !folder || !pages) return sub;
  const page = await prefetchMore(folder); // a failure is not "no such folder"
  if (!page) return null;
  addPage(folder, page);
  return findFolder(fid, pages - 1);
}

const openAgain = (fids) => {
  crumbs.splice(1); // or navigate() skips the folder already last in the trail
  setCurrent(null); // or a second failure restores the path from an old listing
  return openAlbum(fids).then(openItem);
};

async function restorePath(fids) {
  if (!current) return; // the root never loaded: an error is showing, not an empty album
  for (const [i, fid] of fids.entries()) {
    const sub = await findFolder(fid).catch(() => false);
    if (sub === false) return v3.showLoadError($("folders"), () => openAgain(fids)); // the address stays
    if (!sub) {
      // Stale or foreign path: stay where we got to and fix the URL.
      history.replaceState(null, "", crumbs.length > 1 ? `#${crumbs.slice(1).map((c) => c.fid).join("/")}` : location.pathname + location.search);
      render();
      loadSummary();
      return;
    }
    await navigate({ fid: sub.fid, name: sub.name, token: sub.ls }, { push: true, fromHistory: true, quiet: i < fids.length - 1 });
    // v3: the folder did not load and navigate() showed the error block; keep it and the hash for Retry.
    if (crumbs.at(-1)?.fid !== fid) return;
  }
  // Belt and braces: the URL always reflects the crumbs we ended up on.
  const path = crumbs.slice(1).map((c) => c.fid).join("/");
  if (fids.length && location.hash.slice(1) !== path) history.replaceState({ fid: crumbs.at(-1)?.fid || "" }, "", path ? `#${path}` : location.pathname + location.search);
}

// ---- Navigation core (stable fid, dedupe, browser history) ----

// Sorts Drive can apply to the whole folder (see LIST_ORDER on the Worker).
const listOrder = () => driveOrder(sortMode);

async function fetchListing(token) {
  const body = { slug, pin, ...(listOrder() ? { order: listOrder() } : {}) };
  if (token) body.folderToken = token;
  const r = await fetch("/api/share/list", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) {
    const d = await r.json().catch(() => ({}));
    const err = new Error(d.error || `HTTP ${r.status}`);
    err.status = r.status;
    err.authRequired = !!d.authRequired;
    throw err;
  }
  return r.json();
}

async function loadSummary() {
  const seq = ++summarySeq;
  const here = crumbs[crumbs.length - 1];
  const body = { slug, pin };
  if (here?.token) body.folderToken = here.token;
  try {
    const r = await fetch("/api/share/summary", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (!r.ok) return;
    const d = await r.json();
    if (seq !== summarySeq || !current) return;
    ((current.base) || current).summary = d;
    if (!here?.token) v3.offline.compare(d).catch(console.error);
    renderMeta();
    refreshLoadMoreCopy();
  } catch {
    // Exact counts are a progressive enhancement; listing still works.
  }
}

let navigating = false;
// Latest request wins: a navigation asked for while one is loading marks that
// one stale (it skips its crumb, history and paint) and runs when it settles.
// Dropping it left the URL on the parent after Back while the child painted.
let navSeq = 0;
let navPending = null;

// Fetches a listing for the given fid, using (and repairing) the cache.
// When a cached signed token has expired, the parent listing is re-fetched
// to mint a fresh one for the same fid before retrying once.
const LISTING_TTL_MS = 5 * 60000;

function keepListing(fid, d, token) {
  listingCache.set(fid, { d, token, at: Date.now() });
  rememberJson("listing", `${slug}/${fid}`, { d, token });
}

async function resolveListing(entry) {
  // A listing in another order is a different listing.
  const key = listOrder() ? `${entry.fid}~${listOrder()}` : entry.fid;
  const cached = listingCache.get(key);
  if (cached && Date.now() - cached.at < LISTING_TTL_MS) return cached.d;
  // L0: a listing this browser fetched a moment ago (its signed tokens are
  // minted for 15 min, so a 5 min old copy is still fully usable).
  const stored = await cachedJson("listing", `${slug}/${key}`, LISTING_TTL_MS);
  if (stored?.data?.d) {
    listingCache.set(key, { d: stored.data.d, token: stored.data.token, at: stored.at });
    if (stored.data.token) entry.token = stored.data.token;
    return stored.data.d;
  }
  try {
    const d = await fetchListing(entry.token);
    keepListing(key, d, entry.token);
    return d;
  } catch (err) {
    if (err.status !== 403 || !entry.fid) throw err;
    // The "ls" token for this folder expired. Re-list the parent (which we
    // do have a live token for) to mint a fresh one for the same fid.
    const parent = crumbs[crumbs.length - 2] || crumbs[0];
    const parentListing = await fetchListing(parent.token);
    keepListing(parent.fid, parentListing, parent.token);
    const fresh = (parentListing.folders || []).flatMap((f) => f.subfolders || []).find((s) => s.fid === entry.fid);
    if (!fresh) throw err;
    entry.token = fresh.ls;
    const d = await fetchListing(fresh.ls);
    keepListing(entry.fid, d, fresh.ls);
    return d;
  }
}

// quiet: an intermediate hop while restoring a deep link - keep the crumb,
// skip the paint, the summary call and the analytics event.
export async function navigate(entry, { push = true, fromHistory = false, quiet = false } = {}) {
  cancelTouchSelection();
  setGalleryToolsOpen(false);
  v3.tools.stop();
  if (navigating) {
    navSeq += 1;
    navPending?.resolve();
    return new Promise((resolve) => {
      navPending = { entry, opts: { push, fromHistory, quiet }, resolve };
    });
  }
  const fid = entry.fid || "";
  if (push && crumbs.length && crumbs[crumbs.length - 1].fid === fid) return;
  navigating = true;
  const mySeq = ++navSeq;
  const host = $("folders");
  // Cached listings paint immediately; only a fetch slow enough to notice
  // gets a skeleton.
  const done = delayedSkeleton(host, v3.SKELETON);
  try {
    const d = await resolveListing(entry);
    if (mySeq !== navSeq) return;
    if (push) {
      const dupAt = crumbs.findIndex((c) => c.fid === fid);
      if (dupAt >= 0) crumbs.splice(dupAt + 1);
      else crumbs.push({ fid, name: entry.name, token: entry.token });
    }
    if (!fromHistory) {
      const path = crumbs
        .map((c) => c.fid)
        .filter(Boolean)
        .join("/");
      history.pushState({ fid }, "", path ? `#${path}` : location.pathname + location.search);
    }
    setListFetchedAt(Date.now());
    setCurrent(d);
    current.summary = null;
    setAllowZip(d.allowZip !== false);
    v3.tools.reset();
    v3.zip.moved();
    v3.favs.arrived().catch(console.error);
    v3.comments.arrived();
    v3.fresh.arrived(d).catch(console.error);
    if (quiet) return;
    render();
    loadWhole().catch(console.error);
    loadSummary();
    trackEvent("nav", entry.name || meta.label);
  } catch (err) {
    if (err.authRequired) {
      setViewer(null);
      $("main").classList.add("hidden");
      showGate(true, !!meta.requiresPin);
    } else if (!host.querySelector(".gallery-folder")) {
      // Nothing painted (first load, or a deep link whose folder failed): a toast would leave a blank page.
      const fids = location.hash.slice(1).split("/").filter(Boolean);
      done();
      v3.showLoadError(host, () => {
        if (current && !quiet) return navigate(entry, { push, fromHistory }).then(openItem); // the folder that failed
        return openAgain(fids);
      });
    } else {
      toast("Could not open folder", String(err.message || err).slice(0, 80), "err");
    }
  } finally {
    done();
    navigating = false;
    host.removeAttribute("aria-busy");
    if (navPending) {
      const next = navPending;
      navPending = null;
      navigate(next.entry, next.opts).then(next.resolve, next.resolve);
    }
  }
}

async function onPopState(event) {
  if (event && vs.v3?.popItem()) return; // a search result is a new folder, not a step back
  const fids = (location.hash.slice(1) || "").split("/").filter(Boolean);
  const targetFid = fids.at(-1) || "";
  const idx = crumbs.findIndex((c) => c.fid === targetFid);
  if (idx < 0) {
    // Forward/back into a folder the crumbs no longer hold (we went up via a
    // breadcrumb, then back): rebuild the path from the root listing.
    crumbs.splice(1);
    await navigate(crumbs[0], { push: false, fromHistory: true, quiet: fids.length > 0 });
    return restorePath(fids);
  }
  const target = crumbs[idx];
  crumbs.splice(idx + 1);
  navigate(target, { push: false, fromHistory: true });
}

function goToCrumb(index) {
  if (index < 0 || index >= crumbs.length - 1) return;
  // Do NOT trim crumbs here first: navigate()'s own dedupe check compares
  // the target against the *current last* crumb, and only trims down to
  // the target once the fetch succeeds. Pre-trimming made that check see
  // the target as already-current (since it had just become the last
  // crumb) and return immediately without ever navigating - clicking a
  // breadcrumb silently did nothing, while browser back/forward (which
  // calls navigate with push:false, skipping that check) worked fine.
  navigate(crumbs[index], { push: true });
}

function renderCrumbs() {
  return v3.paintHead(meta, crumbs, goToCrumb);
}

// ---- Rendering ----

function sortFiles(files) {
  const arr = v3.pairLive(files).filter((f) => filterMode === "all" || (filterMode === "live" ? f._clip : fileKind(f) === filterMode));
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });
  const kindRank = { photos: { photos: 0, videos: 1, other: 2 }, videos: { videos: 0, photos: 1, other: 2 } };
  if (sortMode === "new") arr.sort((a, b) => b.at - a.at || byName(a, b));
  else if (sortMode === "old") arr.sort((a, b) => a.at - b.at || byName(a, b));
  else if (sortMode === "size") arr.sort((a, b) => b.size - a.size || byName(a, b));
  else if (FILE_ORDER[sortMode]) arr.sort(FILE_ORDER[sortMode]);
  else if (sortMode === "type") arr.sort((a, b) => a.mime.localeCompare(b.mime) || byName(a, b));
  else if (kindRank[sortMode]) arr.sort((a, b) => kindRank[sortMode][fileKind(a)] - kindRank[sortMode][fileKind(b)] || b.at - a.at || byName(a, b));
  else arr.sort(byName);
  return arr;
}

// Folders sort on their stats (loose-ends spec §5) when they have any; a
// folder without stats sorts as if empty, after the ones with numbers.
function sortFolders(subs) {
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });
  const st = (sub) => folderStats?.[sub.fid] || null;
  const num = (sub, key) => st(sub)?.[key] || 0;
  const arr = [...subs].filter(folderPassesFilter);
  const by = folderSort(sortMode);
  if (by === "custom") arr.sort(byPlace);
  else if (by === "new") arr.sort((a, b) => num(b, "newest") - num(a, "newest") || byName(a, b));
  else if (by === "old") arr.sort((a, b) => (num(a, "oldest") || Infinity) - (num(b, "oldest") || Infinity) || byName(a, b));
  else if (sortMode === "size") arr.sort((a, b) => num(b, "bytes") - num(a, "bytes") || byName(a, b));
  else if (sortMode === "photos") arr.sort((a, b) => num(b, "photos") - num(a, "photos") || byName(a, b));
  else if (sortMode === "videos") arr.sort((a, b) => num(b, "videos") - num(a, "videos") || byName(a, b));
  else arr.sort(byName);
  return arr;
}

export function render(revealOnlyIds = null) {
  cancelTouchSelection();
  renderCrumbs();
  renderMeta();
  const host = $("folders");
  // The observers hold their targets; detached tiles stayed referenced.
  for (const el of host.querySelectorAll(".g-card, .load-more-card")) {
    cardObserver?.unobserve(el);
    hotObserver?.unobserve(el);
    moreObserver?.unobserve(el);
  }
  host.innerHTML = "";
  visibleFiles.clear();
  setLightboxItems([]);
  const folders = current?.folders || [];
  if (current?.search && !folders.some((f) => sortFiles(f.files).length || sortFolders(f.subfolders).length)) {
    v3.tools.showNone(host);
    updateSelInfo();
    return;
  }
  if (!folders.length || folders.every((f) => !f.files.length && !f.subfolders?.length && !f.nextPageToken)) {
    v3.showEmpty(host, meta, crumbs, goToCrumb);
    updateSelInfo();
    return;
  }
  const revealTargets = [];
  const newRevealTargets = [];
  for (const folder of folders) {
    const section = document.createElement("section");
    section.className = "gallery-folder";
    if (folders.length > 1 && folder.name) {
      const head = document.createElement("div");
      head.className = "section-subtitle";
      head.textContent = `${folder.name} - ${folder.files.length} file${folder.files.length === 1 ? "" : "s"}`;
      section.appendChild(head);
    }
    // Folders always render before files within a listing.
    const subs = sortFolders(folder.subfolders || []);
    if (subs.length) {
      const row = document.createElement("div");
      row.className = "folder-row";
      for (const sub of subs) {
        const fc = folderCard(sub);
        row.appendChild(fc);
        revealTargets.push(fc);
      }
      section.appendChild(row);
    }
    const files = sortFiles(folder.files || []);
    const grid = document.createElement("div");
    grid.className = "justified";
    // v3, by date added: what is new since the last visit has its own rows.
    const cut = v3.fresh.cut(files, sortMode);
    const top = cut ? grid.cloneNode() : grid;
    if (cut) {
      top._files = files.slice(0, cut);
      section.append(top, v3.fresh.divider());
    }
    grid._files = files.slice(cut);
    folder._grid = grid;
    folder._cut = cut;
    files.forEach((file, i) => {
      file._renderIndex = i;
      const el = card(file);
      file._el = el;
      visibleFiles.set(file.id, file);
      (i < cut ? top : grid).appendChild(el);
      revealTargets.push(el);
      if (revealOnlyIds?.has(file.id)) newRevealTargets.push(el);
      if (isViewable(file)) {
        file._lbIndex = lightboxItems.length;
        lightboxItems.push(file);
      }
    });
    section.appendChild(grid);
    if (folder.nextPageToken) {
      const more = loadMoreButton(folder);
      section.appendChild(more);
    }
    host.appendChild(section);
  }
  // A share whose root holds only folders looked empty at first glance.
  if (!current.search && !folders.some((f) => f.files.length) && folders.some((f) => f.subfolders?.length)) {
    const hint = document.createElement("div");
    hint.className = "empty folder-hint";
    hint.innerHTML = `${uiIcon("folder-open")}<span>Everything is inside the folder${folders.reduce((n, f) => n + (f.subfolders?.length || 0), 0) === 1 ? "" : "s"} above - open one to browse.</span>`;
    host.appendChild(hint);
  }
  updateSelInfo();
  v3.painted(current);
  scheduleLayout();
  fx.reveal(revealOnlyIds ? newRevealTargets : revealTargets);
  if (!revealOnlyIds) warmVisible();
}

// Ask the Worker to pre-warm this folder's heavy on-demand tiers (thumb-hi,
// preview-webp) into the edge cache, so opening a photo is instant. The Worker
// pulls them from Drive - the viewer's bandwidth is not spent, so we only skip
// on explicit data-saver / very slow links (out of courtesy for the tiny POST),
// and fire once per folder.
let _warmedFolder = "";
function warmVisible() {
  try {
    const conn = navigator.connection;
    if (conn && (conn.saveData || /2g/.test(conn.effectiveType || ""))) return;
    const key = location.hash || "root";
    if (key === _warmedFolder) return;
    _warmedFolder = key;
    const urls = [];
    for (const file of visibleFiles.values()) {
      if (file.thumbs?.max) urls.push(file.thumbs.max);
      if (file.previewImageUrl) urls.push(file.previewImageUrl);
      if (urls.length >= 15) break;
    }
    if (!urls.length) return;
    fetch("/api/share/warm", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug, pin, urls }), keepalive: true }).catch(() => {});
  } catch {
    /* warming is best-effort */
  }
}

function loadMoreButton(folder) {
  const more = document.createElement("button");
  more.className = "load-more-card";
  more.type = "button";
  more._folder = folder;
  more.innerHTML = `
    <span class="load-more-main">Load next files</span>
    <span class="load-more-sub"></span>
    <i aria-hidden="true"></i>`;
  more.addEventListener("click", () => loadMore(folder, more));
  updateLoadMoreCopy(more, folder);
  moreObserver?.observe(more);
  return more;
}

export function refreshLoadMoreCopy() {
  document.querySelectorAll(".load-more-card").forEach((button) => {
    if (button._folder) updateLoadMoreCopy(button, button._folder);
  });
}

function updateLoadMoreCopy(button, folder, state = "") {
  const loaded = (folder.files || []).length;
  // The summary counts subfolders and the other folders too, so it fits only a folder that stands alone.
  const alone = current?.folders?.length === 1 && !folder.subfolders?.length;
  const total = (alone && current.summary?.files) || 0;
  const remaining = total ? Math.max(0, total - loaded) : 0;
  const next = Math.min(200, remaining || 200);
  button.classList.toggle("loading", state === "loading");
  button.classList.toggle("error", state === "error");
  button.querySelector(".load-more-main").textContent = state === "loading" ? "Loading more files..." : state === "error" ? "Could not load. Try again" : `Load next ${next}`;
  button.querySelector(".load-more-sub").textContent = total ? `${loaded} of ${total} shown` : `${loaded} shown`;
}

function addPage(folder, page) {
  folder._prefetch = null;
  folder._prefetchPromise = null;
  folder.files.push(...page.files);
  for (const sub of page.subfolders || []) {
    if (!folder.subfolders.some((s) => s.fid === sub.fid)) folder.subfolders.push(sub);
  }
  folder.nextPageToken = page.nextPageToken;
}

function loadMore(folder, button) {
  folder._more = nextPage(folder, button);
  return folder._more;
}

async function nextPage(folder, button) {
  button.disabled = true;
  updateLoadMoreCopy(button, folder, "loading");
  // Tiles in the space the next page will fill, so the page does not sit
  // still while 200 more files are fetched.
  const pending = document.createElement("div");
  pending.className = "load-more-pending";
  pending.innerHTML = skelTiles(8);
  button.insertAdjacentElement("beforebegin", pending);
  try {
    const page = await prefetchMore(folder);
    if (!page) throw new Error("No page returned");
    const newIds = new Set((page.files || []).map((file) => file.id));
    addPage(folder, page);
    if (!appendPage(folder, button, page)) render(newIds);
    return true;
  } catch {
    button.disabled = false;
    updateLoadMoreCopy(button, folder, "error");
  } finally {
    pending.remove();
  }
}

// "Load next" used to rebuild every tile of the folder (1,000 by page five)
// and jump the scroll position. When the new page only extends what is on
// screen - one folder in view (lightbox order), no new subfolders, and the
// sort puts the new files after the loaded ones - its tiles are appended.
function appendPage(folder, button, page) {
  const grid = folder._grid;
  if (!grid?.isConnected || (current?.folders || []).length !== 1 || (page.subfolders || []).length) return false;
  const sorted = sortFiles(folder.files);
  const cut = folder._cut || 0;
  if (v3.fresh.cut(sorted, sortMode) !== cut) return false; // the divider comes in
  const all = sorted.slice(cut);
  const old = grid._files || [];
  if (all.length < old.length || old.some((f, i) => all[i] !== f || (f._clip && !f._el.querySelector(".g-live")))) return false;
  const reveal = [];
  for (const file of all.slice(old.length)) {
    file._renderIndex = cut + grid.children.length;
    const el = card(file);
    file._el = el;
    visibleFiles.set(file.id, file);
    grid.appendChild(el);
    reveal.push(el);
    if (isViewable(file)) {
      file._lbIndex = lightboxItems.length;
      lightboxItems.push(file);
    }
  }
  grid._files = all;
  if (!folder.nextPageToken) {
    moreObserver?.unobserve(button);
    button.remove();
  } else {
    button.disabled = false;
    updateLoadMoreCopy(button, folder);
  }
  renderMeta();
  updateSelInfo();
  v3.painted(current);
  scheduleLayout();
  fx.reveal(reveal);
  return true;
}

// The viewer calls this near the end of the loaded files: the same path as
// the "Load next" button (appends when it can), so the grid stays in step.
export function loadNextPage(folder) {
  const button = [...document.querySelectorAll(".load-more-card")].find((b) => b._folder === folder);
  if (!button) return null;
  return button.disabled ? folder._more : loadMore(folder, button);
}

// Sorting by the time taken needs every file: the pages come one after the other
// and each photo goes to its place.
async function loadWhole() {
  const folder = needsAll(sortMode) && (current?.folders || []).find((f) => f.nextPageToken);
  const going = folder && loadNextPage(folder); // null once the visitor went to another folder
  if (going && (await going)) await loadWhole();
}

export async function prefetchMore(folder) {
  if (folder._prefetch) return folder._prefetch;
  if (folder._prefetchPromise) return folder._prefetchPromise;
  if (!folder.nextPageToken) return null;
  folder._prefetchPromise = fetchMorePage(folder)
    .then((page) => {
      folder._prefetch = page;
      return page;
    })
    .finally(() => {
      folder._prefetchPromise = null;
    });
  return folder._prefetchPromise;
}

async function fetchMorePage(folder) {
  const here = crumbs[crumbs.length - 1];
  const body = { slug, pin, pageToken: folder.nextPageToken, ...(listOrder() ? { order: listOrder() } : {}) };
  if (here.token) body.folderToken = here.token;
  else body.folderIndex = folder.index;
  const r = await fetch("/api/share/list", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error("load failed");
  const d = await r.json();
  return (d.folders || [])[0] || null;
}

export function renderMeta() {
  const el = $("meta");
  el.innerHTML = "";
  // v3 search paints results over the folder; the head keeps describing the folder.
  const live = current?.base || current;
  const folders = live?.folders || [];
  const loadedCount = folders.reduce((t, f) => t + f.files.length, 0);
  const subCount = folders.reduce((t, f) => t + (f.subfolders?.length || 0), 0);
  const loadedBytes = folders.reduce((t, f) => t + f.files.reduce((x, y) => x + y.size, 0), 0);
  const summary = live?.summary;
  const folderCount = summary?.folders ?? subCount;
  const bytes = summary?.bytes ?? loadedBytes;
  const newest = crumbs.length > 1
    ? folderStats?.[crumbs.at(-1).fid]?.newest
    : Math.max(0, ...folders.flatMap((f) => f.subfolders || []).map((s) => folderStats?.[s.fid]?.newest || 0));
  v3.paintMeta(el, summary, { loaded: loadedCount, folders: folderCount, bytes, newest });
  v3.favs.paint();
  return updateSelInfo(); // the summary sizes the "All" button
}

// How far a tile grows when hovered. Zoom only earns its keep when tiles are
// small: at the densest setting a tile has room to grow and needs the detail,
// at the largest it already fills the row and growing it just shoves the grid
// about. So the chosen strength is scaled down as tiles get bigger, and even
// "large" on the biggest tiles settles near 1.
const BAR = ".d3-top"; // sticks to the top; on a phone it hides while scrolling down
const ZOOM_STRENGTH = { off: 0, s: 0.14, m: 0.3, l: 0.52, auto: 0.34 };
let hoverZoomPref = localStorage.getItem("lhdb_hover_zoom") || "auto";

export function applyHoverZoom() {
  const density = 1 - (clampTileScale(tileScale) - 1) / 8; // 1 = densest, 0 = largest
  const zoom = 1 + (ZOOM_STRENGTH[hoverZoomPref] ?? ZOOM_STRENGTH.auto) * density;
  document.documentElement.style.setProperty("--hover-zoom", zoom.toFixed(3));
}

function clampHoverZoom(fig) {
  const zoom = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--hover-zoom")) || 1;
  // Obstacles: the sticky toolbar (when stuck it covers the top of the
  // grid) and the phone selection bar at the bottom.
  const bounds = {};
  const toolbar = document.querySelector(BAR);
  if (toolbar) {
    const t = toolbar.getBoundingClientRect();
    if (t.bottom > 0 && t.top <= (parseFloat(getComputedStyle(toolbar).top) || 0) + 1) bounds.top = t.bottom + 8;
  }
  const bar = document.querySelector(".mobile-select-bar");
  if (bar && getComputedStyle(bar).display !== "none") bounds.bottom = bar.getBoundingClientRect().top - 8;
  const origin = hoverZoomOrigin(fig.getBoundingClientRect(), zoom, window.innerWidth, window.innerHeight, 8, bounds);
  if (origin) fig.style.transformOrigin = origin;
  else fig.style.removeProperty("transform-origin");
}

function installHoverZoomControl() {
  const select = $("hover-zoom");
  if (!select) return;
  select.value = hoverZoomPref;
  select.addEventListener("change", () => {
    hoverZoomPref = select.value;
    localStorage.setItem("lhdb_hover_zoom", hoverZoomPref);
    applyHoverZoom();
    trackEvent("layout", `hover zoom ${hoverZoomPref}`, { control: "hover-zoom" });
  });
  applyHoverZoom();
}

// Filter (loose-ends spec §5): files by kind; folders by whether the stats
// say they hold that kind (unknown stats keep the folder visible).
let filterMode = localStorage.getItem("lhdb_filter") || "all";
const fileKind = (file) => (/^image\//.test(file.mime) ? "photos" : /^video\//.test(file.mime) ? "videos" : "other");
function folderPassesFilter(sub) {
  if (filterMode === "all") return true;
  const s = folderStats?.[sub.fid];
  if (!s) return true;
  if (filterMode === "photos" || filterMode === "live") return s.photos > 0;
  if (filterMode === "videos") return s.videos > 0;
  return s.files - s.photos - s.videos > 0;
}
function installFilterControl() {
  const select = $("filter");
  if (!select) return;
  select.value = ["all", "photos", "live", "videos", "other"].includes(filterMode) ? filterMode : "all";
  select.addEventListener("change", () => {
    filterMode = select.value;
    localStorage.setItem("lhdb_filter", filterMode);
    trackEvent("layout", `filter ${filterMode}`, { control: "filter" });
    render();
  });
}

function installDownloadFormatControl() {
  const select = $("dl-format");
  if (!select) return;
  select.value = localStorage.getItem("lhdb_dl_format") === "webp" ? "webp" : "original";
  select.addEventListener("change", () => {
    localStorage.setItem("lhdb_dl_format", select.value);
    trackEvent("layout", `download ${select.value}`, { control: "dl-format" });
  });
}

function installTileSizeControl() {
  const control = $("tile-size");
  const range = $("tile-size-range");
  if (!control || !range) return;
  const apply = (next, report = false) => {
    tileScale = clampTileScale(next);
    range.value = String(tileScale);
    const label = sizeDescription(tileScale);
    range.setAttribute("aria-valuetext", label);
    control.querySelector(".size-control-value").textContent = label;
    control.style.setProperty("--size-progress", `${((tileScale - 1) / 8) * 100}%`);
    control.style.setProperty("--size-frac", String((tileScale - 1) / 8));
    localStorage.setItem("lhdb_gallery_scale", String(tileScale));
    applyHoverZoom();
    scheduleLayout();
    range.dispatchEvent(new Event("sized")); // also after the wheel and the double click
    if (report) trackEvent("layout", label, { control: "tile-size", step: tileScale });
  };
  range.addEventListener("input", () => apply(range.value, true));
  // Wheel over the slider nudges a quarter step; double-click resets.
  control.addEventListener("wheel", (e) => {
    e.preventDefault();
    apply(tileScale + (e.deltaY < 0 ? 0.25 : -0.25), true);
  }, { passive: false });
  control.addEventListener("dblclick", () => apply(5, true));
  apply(tileScale);
  installHoverZoomControl();
}

const galleryToolsMedia = matchMedia("(max-width: 640px)");
let galleryToolsInstalled = false;
let smartGalleryHeaderInstalled = false;
let refreshSmartGalleryHeader = () => {};

export function setGalleryToolsOpen(open) {
  const sheet = $("gallery-tools-sheet");
  const toggle = $("gallery-tools-toggle");
  if (!sheet || !toggle) return;
  const wasOpen = !sheet.hidden;
  sheet.hidden = !open;
  toggle.setAttribute("aria-expanded", String(open));
  document.body.classList.toggle("gallery-tools-open", open);
  if (open) refreshSmartGalleryHeader();
  if (open) sheet.querySelector("input:checked")?.focus();
  else if (wasOpen) (toggle.offsetParent ? toggle : $("view-top"))?.focus({ preventScroll: true });
}

function installSmartGalleryHeader() {
  if (smartGalleryHeaderInstalled) return;
  const toolbar = document.querySelector(BAR);
  if (!toolbar) return;
  smartGalleryHeaderInstalled = true;
  const media = matchMedia("(max-width: 640px)");
  const state = createSmartHeaderState();
  let frame = 0;

  const refresh = () => {
    frame = 0;
    const y = Math.max(0, window.scrollY || 0);
    const top = parseFloat(getComputedStyle(toolbar).top) || 0;
    const stuck = y > 0 && toolbar.getBoundingClientRect().top <= top + 1;
    const locked = document.body.classList.contains("gallery-tools-open") || toolbar.contains(document.activeElement);
    const hidden = state.update({ y, stuck, enabled: media.matches, locked });
    toolbar.classList.toggle("is-scroll-hidden", hidden);
  };

  const schedule = () => {
    if (frame) return;
    frame = requestAnimationFrame(refresh);
  };

  const onBreakpointChange = () => {
    if (!media.matches) {
      state.reset(window.scrollY);
      toolbar.classList.remove("is-scroll-hidden");
    }
    schedule();
  };

  refreshSmartGalleryHeader = () => {
    state.reset(window.scrollY);
    toolbar.classList.remove("is-scroll-hidden");
    schedule();
  };
  window.addEventListener("scroll", schedule, { passive: true });
  document.addEventListener("focusin", schedule);
  if (media.addEventListener) media.addEventListener("change", onBreakpointChange);
  else media.addListener(onBreakpointChange);
  refresh();
}

function syncGalleryToolsPlacement() {
  const sort = $("sort");
  const toolbar = sort?.closest(".toolbar-tools");
  const sortControl = sort?.closest(".sort-control") || sort;
  const slot = $("gallery-tools-slot");
  if (!toolbar || !slot) return;
  if (galleryToolsMedia.matches) {
    slot.append($("tile-size"), $("select-all"), $("select-none"));
    return;
  }
  setGalleryToolsOpen(false);
  toolbar.insertBefore($("tile-size"), sortControl);
  toolbar.insertBefore($("select-all"), $("sel-info"));
  toolbar.insertBefore($("select-none"), $("sel-info"));
}

function installGalleryTools() {
  if (galleryToolsInstalled) return syncGalleryToolsPlacement();
  galleryToolsInstalled = true;
  $("gallery-tools-toggle").addEventListener("click", () => setGalleryToolsOpen($("gallery-tools-sheet").hidden));
  $("gallery-tools-close").addEventListener("click", () => setGalleryToolsOpen(false));
  const onBreakpointChange = () => syncGalleryToolsPlacement();
  if (galleryToolsMedia.addEventListener) galleryToolsMedia.addEventListener("change", onBreakpointChange);
  else galleryToolsMedia.addListener(onBreakpointChange);
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !$("gallery-tools-sheet").hidden) setGalleryToolsOpen(false);
  });
  document.addEventListener("pointerdown", (event) => {
    const sheet = $("gallery-tools-sheet");
    if (sheet.hidden || sheet.contains(event.target) || $("gallery-tools-toggle").contains(event.target)) return;
    // v3 closes on the scrim's click, or the tap falls through to the tile below.
    if (event.target.id === "view-scrim") return;
    setGalleryToolsOpen(false);
  });
  syncGalleryToolsPlacement();
}


function sizeDescription(step) {
  return ["Maximum density", "High density", "Dense", "Compact", "Balanced", "Spacious", "Large tiles", "Detail view", "Maximum detail"][Math.round(step) - 1];
}

// Folder tiles (spec §2.1). With stats from the share-index blob a tile
// shows the newest photo, counts, size and last change; without them (never
// indexed, or a folder the walk has not reached yet) it stays icon + name.
// Names are set with textContent only - they come from Drive and are not
// trusted.
let folderStats = null; // fid -> { files, photos, videos, bytes, newest, cover }
let folderStatsSeq = 0;

async function loadFolderStats() {
  const seq = ++folderStatsSeq;
  try {
    const cached = await cachedJson("stats", slug, 60_000);
    let d = cached?.data;
    if (!d) {
      const r = await fetch("/api/share/stats", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ slug, pin }) });
      if (!r.ok) return;
      d = await r.json();
      rememberJson("stats", slug, d);
    }
    if (seq !== folderStatsSeq || !d?.indexed) return;
    folderStats = d.folders || {};
    document.querySelectorAll("#folders [data-fid]").forEach((el) => decorateFolderCard(el, folderStats[el.dataset.fid]));
    if (current) renderMeta(); // "updated ..." comes from the stats
    // Stats change folder order for every mode except name: re-render.
    if ((sortMode !== "name" || filterMode !== "all") && current) render();
  } catch {
    // Stats are a progressive enhancement; the icon tile is the baseline.
  }
}

function fmtAgo(ms) {
  const diff = Date.now() - ms;
  const d = Math.floor(diff / 86400e3);
  if (d >= 365) return `${Math.floor(d / 365)} y ago`;
  if (d >= 30) return `${Math.floor(d / 30)} mo ago`;
  if (d >= 1) return `${d} d ago`;
  const h = Math.floor(diff / 3600e3);
  return h >= 1 ? `${h} h ago` : "just now";
}

function decorateFolderCard(el, stats) {
  return v3.paintFolder(el, stats);
}

// Hover card (loose-ends spec §5): everything the stats know about a folder,
// positioned with the measure-then-flip-or-clamp rule from §3.3. One shared
// element; closes on leave, scroll or Escape. Mouse only.
let hoverCard = null;
let hoverTimer = 0;
function folderHoverCard() {
  if (hoverCard) return hoverCard;
  hoverCard = document.createElement("div");
  hoverCard.className = "folder-hover";
  hoverCard.setAttribute("role", "tooltip");
  hoverCard.hidden = true;
  document.body.appendChild(hoverCard);
  const hide = () => hideFolderHover();
  window.addEventListener("scroll", hide, { passive: true });
  window.addEventListener("resize", hide);
  document.addEventListener("keydown", (e) => e.key === "Escape" && hide());
  return hoverCard;
}
function hideFolderHover() {
  clearTimeout(hoverTimer);
  hoverTimer = 0;
  if (hoverCard) hoverCard.hidden = true;
}
function showFolderHover(el, sub) {
  const s = folderStats?.[sub.fid];
  if (!s || !(s.files || s.folders)) return;
  const card = folderHoverCard();
  const other = Math.max(0, s.files - s.photos - s.videos);
  const range = s.oldest && s.newest ? `${new Date(s.oldest).toLocaleDateString(undefined, { year: "numeric", month: "short" })} – ${new Date(s.newest).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })}` : "";
  card.replaceChildren();
  if (s.cover) {
    const img = document.createElement("img");
    img.src = s.cover;
    img.alt = "";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    card.appendChild(img);
  }
  const body = document.createElement("div");
  const title = document.createElement("b");
  title.textContent = sub.name;
  body.appendChild(title);
  const rows = [
    [`${s.files} file${s.files === 1 ? "" : "s"}`, fmtBytes(s.bytes || 0)],
    s.photos ? ["Photos", String(s.photos)] : null,
    s.videos ? ["Videos", String(s.videos)] : null,
    other ? ["Other files", String(other)] : null,
    s.folders ? ["Subfolders", String(s.folders)] : null,
    range ? ["Taken", range] : null,
    s.newest ? ["Modified", fmtAgo(s.newest)] : null,
  ].filter(Boolean);
  const dl = document.createElement("dl");
  for (const [k, v] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = k;
    const dd = document.createElement("dd");
    dd.textContent = v;
    dl.append(dt, dd);
  }
  body.appendChild(dl);
  const hint = document.createElement("small");
  hint.textContent = "Click to open";
  body.appendChild(hint);
  card.appendChild(body);
  // First frame hidden but laid out, so the measurement is real (§0.1).
  card.hidden = false;
  card.style.visibility = "hidden";
  const { left, top } = positionPreview(card.getBoundingClientRect(), el.getBoundingClientRect(), window.innerWidth, window.innerHeight);
  card.style.left = `${left}px`;
  card.style.top = `${top}px`;
  card.style.visibility = "";
}
function installFolderHover(el, sub) {
  if (!canHoverPreview) return;
  el.addEventListener("pointerenter", (e) => {
    if (e.pointerType !== "mouse") return;
    clearTimeout(hoverTimer);
    hoverTimer = setTimeout(() => showFolderHover(el, sub), 380);
  });
  el.addEventListener("pointerleave", hideFolderHover);
  el.addEventListener("click", hideFolderHover);
}

function folderCard(sub) {
  const el = document.createElement("button");
  el.type = "button";
  el.className = "folder-card";
  el.dataset.fid = sub.fid;
  el.dataset.name = sub.name;
  installFolderHover(el, sub);
  v3.paintFolder(el);
  // Only v3 search results carry a path: they can be anywhere in the album.
  el.addEventListener("click", () => (sub.path ? v3.tools.openFound(sub.path) : navigate({ fid: sub.fid, name: sub.name, token: sub.ls }, { push: true })));
  if (folderStats) decorateFolderCard(el, folderStats[sub.fid]);
  return el;
}

// ---- Cards ----

export function isViewable(file) {
  return (/^image\//.test(file.mime) && file.thumb) || /^video\//.test(file.mime);
}

export function card(file) {
  const fig = document.createElement("figure");
  fig._file = file;
  const media = /^(image|video)\//.test(file.mime) && file.thumb;
  const isVideo = /^video\//.test(file.mime);
  const blocked = !!file.downloadBlocked;
  fig.className = `g-card${media ? "" : " plain"}${isVideo ? " video-card" : ""}${blocked ? " download-blocked" : ""}`;
  const dur = isVideo ? `<span class="g-dur">video</span>` : "";
  fig.innerHTML = `
    <button class="g-check" type="button" aria-label="select ${escAttr(file.name)}">
      ${uiIcon("check")}
    </button>
    <a class="g-dl${blocked ? " blocked" : ""}" href="${escAttr(file.dl)}" download aria-label="${blocked ? "download blocked for" : "download"} ${escAttr(file.name)}" title="${blocked ? escAttr(file.downloadBlockReason || "Download blocked") : ""}">
      ${uiIcon("download")}
    </a>
    ${dur}
    <figcaption><b>${esc(file.name)}</b><span>${fmtBytes(file.size)}</span></figcaption>`;
  if (isVideo && file.dur) writeLength(fig.querySelector(".g-dur"), file.dur);

  if (file.thumb) {
    const mediaBox = document.createElement("div");
    mediaBox.className = "g-media";
    const img = document.createElement("img");
    img.draggable = false;
    img.loading = file._renderIndex < 18 ? "eager" : "lazy";
    img.decoding = "async";
    img.fetchPriority = file._renderIndex < 8 ? "high" : "auto";
    img.referrerPolicy = "no-referrer";
    img.alt = file.name;
    img.sizes = "(max-width: 640px) 48vw, (max-width: 1280px) 24vw, 320px";
    if (!/^data:/i.test(file.thumb)) {
      img.srcset = [320, 512, 768, 1024].map((s) => `${thumbUrl(file, s)} ${s}w`).join(", ");
    }
    img.src = thumbUrl(file, 512);
    img.onload = () => {
      if (!file.aspect && img.naturalWidth && img.naturalHeight) {
        file.aspect = img.naturalWidth / img.naturalHeight;
        scheduleLayout();
      }
    };
    img.onerror = () => {
      fig.classList.add("plain");
      mediaBox.replaceWith(plainIcon(file));
    };
    mediaBox.appendChild(img);
    fig.prepend(mediaBox);
  } else {
    fig.prepend(plainIcon(file));
  }

  const check = fig.querySelector(".g-check");
  check.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleSelect(file, fig);
  });
  fig.querySelector(".g-dl").addEventListener("click", (e) => {
    e.preventDefault();
    e.stopPropagation();
    downloadFile(file);
  });
  fig.append(v3.favs.heart("", file));
  if (v3.fresh.isNew(file)) fig.append(v3.fresh.badge());
  if (file._clip) fig.append(v3.live.badge());
  fig.tabIndex = 0;
  fig.setAttribute("aria-label", `${file._lbIndex != null || media ? "Open" : "Download"} ${file.name}`);
  fig.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target === fig) fig.click(); });
  fig.addEventListener("click", () => {
    if (sel3.on || selected.size) return toggleSelect(file, fig);
    // The viewer module loads on first use; on a dropped connection say so.
    if (file._lbIndex != null) {
      openViewer(file._lbIndex, fig).catch((error) => {
        const network = /dynamically imported module|Importing a module script failed|Failed to fetch|Load failed|NetworkError/i.test(String(error?.message || error));
        toast("Could not open the viewer", network ? "Check your connection and try again." : "Please try again.", "err");
        // Anything else is a bug: hand it to the page's crash reporter.
        if (!network) globalThis.reportError?.(error);
      });
    }
    else downloadFile(file);
  });
  if (allowZip) installTouchSelection(fig, file); // v3 selects only to download
  installHoverPreview(fig, file);
  fig.addEventListener("pointerenter", () => clampHoverZoom(fig));
  if (cardObserver) cardObserver.observe(fig);
  if (hotObserver && /^video\//.test(file.mime)) hotObserver.observe(fig);
  fig.classList.toggle("selected", isSelected(file.id));
  return fig;
}

function plainIcon(file) {
  return v3.noPreview(file, iconFor(file.mime));
}

// ---- Justified layout (Google-Photos style rows, no cropping) ----

let layoutScheduled = false;
function scheduleLayout() {
  if (layoutScheduled) return;
  layoutScheduled = true;
  requestAnimationFrame(() => {
    layoutScheduled = false;
    document.querySelectorAll(".justified").forEach(layoutGallery);
  });
}

function aspectOf(file) {
  const a = file.aspect || (file.w && file.h ? file.w / file.h : 4 / 3);
  return Math.min(2.8, Math.max(0.45, a));
}

function layoutGallery(grid) {
  const files = grid._files || [];
  const W = Math.floor(grid.getBoundingClientRect().width);
  if (!W || !files.length) return;
  const stops = [0.52, 0.62, 0.72, 0.84, 1, 1.18, 1.36, 1.58, 1.82];
  const lo = Math.min(8, Math.floor(tileScale) - 1);
  const base = stops[lo] + (stops[Math.min(8, lo + 1)] - stops[lo]) * (tileScale - 1 - lo);
  const target = Math.round((W < 640 ? 118 : 200) * base);
  const planned = computeJustifiedRows(
    files.map((file) => ({ id: file.id, aspect: aspectOf(file) })),
    {
      containerWidth: W,
      gap: matchMedia("(max-width: 640px)").matches ? 3 : 4,
      targetHeight: target,
      maxItems: W <= 640 ? 3 : Infinity,
      wideThreshold: W <= 640 ? 2.2 : Infinity,
    },
  );
  const byId = new Map(files.map((file) => [file.id, file]));
  for (const row of planned) {
    for (const item of row.items) {
      const el = byId.get(item.id)?._el;
      if (!el) continue;
      el.style.width = `${item.width}px`;
      el.style.height = `${item.height}px`;
    }
  }
}
