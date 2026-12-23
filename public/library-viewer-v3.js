// Photos and videos of the library, one at a time: opening one, and its address.
// The viewer is the albums' (share-viewer.js); library-frame-v3.js has the
// library's bars and panels for it, and loads with the first photo.
import { $ } from "./admin-dom-v3.js";
import { selecting } from "./library-select-v3.js";
import { handOver, playable } from "./library-player-v3.js";
import { fileOfTile, shownFiles } from "./library-view-v3.js";
import { setLightboxItems } from "./share-state.js";
import { page as host } from "./share-urls.js";
import { vs } from "./share-viewer-state.js";

let open = null; // the open viewer
let opening = false;
let leave = null; // closes it without a step in the history
let stay = null; // takes back a leave() that came while it still opened
let timer = 0;
const WARM_MS = 3000; // after the page has its photos
let under = null; // the address of the page it lies on
export const viewing = () => !!open || opening;
export let page = { title: () => "", more: async () => {}, rest: () => false };
host.frame = () => import("./library-frame-v3.js");

// ---- The address: ?item= over the page's own, so Back closes the viewer ----

function address(id) {
  const url = new URL(location.href);
  if (id) url.searchParams.set("item", id);
  else url.searchParams.delete("item");
  return url.pathname + url.search;
}

// True when a history step only opened or closed the viewer.
export function viewerStep() {
  if (under === null || under !== address()) {
    leave?.();
    return false;
  }
  if (history.state?.viewer) openItem();
  else leave?.();
  return true;
}

// The page changed: call it after the new one is drawn. A link to a photo opens it.
export function viewerPage() {
  under = null;
  const linked = new URLSearchParams(location.search).get("item");
  if (!linked) return;
  if (!history.state?.viewer) {
    history.replaceState(null, "", address());
    if (find(linked) >= 0) history.pushState({ viewer: true }, "", address(linked));
  }
  openItem(linked);
}

const find = (id) => shownFiles().findIndex((f) => f.id === id);
function openItem(id = new URLSearchParams(location.search).get("item")) {
  const at = find(id);
  if (at >= 0) return void openAt(at).catch(console.error);
  history.replaceState(null, "", address()); // gone, or further down than what is loaded
}

// ---- Opening ----

// The viewer's own code, once. Fetched ahead, so that the first tap opens as fast as the next.
const code = () => Promise.all([import("./share-viewer.js"), host.frame()]).then(async ([viewer]) => (await viewer.loadPswp(), viewer));

async function openAt(at) {
  if (open) {
    stay();
    return void open.goTo(at);
  }
  if (opening) return;
  opening = true;
  try {
    const here = address();
    const { openViewer } = await code();
    if (here !== address()) return; // the owner went elsewhere meanwhile
    under = here;
    setLightboxItems(shownFiles().map((f) => playable(f)));
    await openViewer(at);
    open = vs.pswp;
    let stepped = false; // closed by Back, so the address is right already
    leave = () => (stepped = true) && open.close();
    stay = () => (stepped = open.stay()); // false
    open.on("destroy", () => {
      clearTimeout(timer);
      open = leave = null;
      if (!stepped && history.state?.viewer) history.back();
    });
  } finally {
    opening = false;
  }
}

// The address follows the photo.
export function atItem(id) {
  clearTimeout(timer);
  // Safari throws after 100 history calls in 30 s, and holding an arrow key gets there.
  timer = setTimeout(() => history.state?.viewer && history.replaceState(history.state, "", address(id)), 300);
}

function click(event) {
  const el = event.target.closest(".c-photo-tile");
  if (!el || selecting() || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || (event.shiftKey && !el.classList.contains("scrubbing")) || event.altKey) return;
  event.preventDefault();
  const { id } = fileOfTile(el);
  const release = handOver(el);
  openAt(find(id)).finally(release).then(() => !open || history.state?.viewer || history.pushState({ viewer: true }, "", address(id)), (error) => {
    console.warn("The viewer did not load.", error.message);
    if (el.href) window.open(el.href, "_blank", "noopener"); // Drive shows it too
  });
}

export function startViewer(options) {
  page = options;
  for (const id of ["grid", "months"]) $(id).addEventListener("click", click);
  setTimeout(() => code().catch((error) => console.warn("The viewer loads on the first tap.", error.message)), WARM_MS);
}
