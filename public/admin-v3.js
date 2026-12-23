import { api, whenSignedOut } from "./admin-api-v3.js";
import { createDone, hasDraft, openCreate, repaintCreate, unfinished } from "./admin-create-v3.js";
import { initials, mergeLive } from "./admin-data-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { leaveDrop, loadDrop, openDrop, renderDrop } from "./admin-drop-v3.js";
import { renderDrops, resetDrops } from "./admin-drops-v3.js";
import { failedJobs } from "./admin-jobs-data-v3.js";
import { openJobs, renderJobs } from "./admin-jobs-v3.js";
import { loadAlerts, loadLog, onRead, renderLog, unread } from "./admin-log-v3.js";
import { applySettings, keepSaved, openSettings, renderSettings } from "./admin-settings-v3.js";
import { paintAvatar } from "./owner-photo-v3.js";
import { loadGuests, openPeople, renderPeople } from "./admin-people-v3.js";
import { leavePerson, openPerson, renderPerson } from "./admin-person-v3.js";
import { openImages, renderImages } from "./admin-images-v3.js";
import { openPreviews, previewsMessage, renderPreviews } from "./admin-previews-v3.js";
import { leaveShare, loadShare, openShare, renderShare } from "./admin-share-v3.js";
import { renderShares } from "./admin-shares-v3.js";
import { renderHome, renderLive } from "./admin-home-v3.js";
import { installReport } from "./report-v3.js";
import { toast } from "./v3-feedback.js";
import { showHide } from "./v3-inputs.js";
import { enter } from "./motion-v3.js";

// The v3 admin shell (/admin): sign-in, navigation, the live socket and
// the polling. Each screen has its own module; sections without one yet open
// their v2 pages.
// series and failed stay null until loaded, so "could not check" never reads as "nothing".
const state = { overview: null, series: null, live: [], jobs: null, failed: null, driveDown: false, failedLoad: false };
const POLL_MS = 60_000; // the overview walks every link in KV; live rows come over the socket
const SLOW_EVERY = 5; // charts and jobs, in polls
let on = false;
let polls = 0;
let socket = null;
let retryMs = 1000;
let bannerClosed = false;

whenSignedOut(() => signedOut("warn", "clock", "You were signed out. Sign in to carry on."));

// ---- Routes ----

// The v2 addresses, so old links and bookmarks keep working.
const VIEWS = {
  home: { nav: "/admin", title: "Home", render: renderHome },
  drops: { nav: "/admin/links", title: "Drops", render: renderDrops },
  create: { nav: "/admin/links", title: "New drop", render: repaintCreate },
  drop: { nav: "/admin/links", title: "Drop", render: renderDrop },
  shares: { nav: "/admin/shares", title: "Shares", render: renderShares },
  share: { nav: "/admin/shares", title: "Share", render: renderShare },
  people: { nav: "/admin/people", title: "People", render: renderPeople },
  person: { nav: "/admin/people", title: "Person", render: renderPerson },
  jobs: { nav: "/admin/pipelines", title: "System", render: renderJobs },
  images: { nav: "/admin/pipelines", title: "Image archive", render: renderImages },
  previews: { nav: "/admin/pipelines", title: "Video previews", render: renderPreviews },
  log: { nav: "/admin/pipelines", title: "Log", render: renderLog },
  settings: { nav: "/admin/pipelines", title: "Settings", render: renderSettings },
};
const LISTS = { links: ["drops", "drop"], shares: ["shares", "share"], people: ["people", "person"] };
const OPEN = { drop: openDrop, share: openShare, person: openPerson };
const LEAVE = { drop: leaveDrop, share: leaveShare, person: leavePerson };
function match(path) {
  if (/^\/admin(\/live)?\/?$/.test(path)) return { view: "home" }; // e-mails link to /admin/live
  if (/^\/admin\/create\/?$/.test(path)) return { view: "create", of: "drop" };
  if (/^\/admin\/create\/share\/?$/.test(path)) return { view: "create", of: "share", nav: "/admin/shares", title: "New share" };
  if (/^\/admin\/pipelines\/?$/.test(path)) return { view: "jobs" };
  if (/^\/admin\/images\/?$/.test(path)) return { view: "images" };
  if (/^\/admin\/previews\/?$/.test(path)) return { view: "previews" };
  if (/^\/admin\/activity\/?$/.test(path)) return { view: "people", tab: "activity" };
  if (/^\/admin\/logs\/?$/.test(path)) return { view: "log" };
  if (/^\/admin\/settings\/?$/.test(path)) return { view: "settings" };
  const [, list, slug] = path.match(/^\/admin\/(links|shares|people)(?:\/([^/]+))?\/?$/) || [];
  if (!list) return null;
  return slug ? { view: LISTS[list][1], slug: decodeURIComponent(slug) } : { view: LISTS[list][0] };
}
let route = { view: "home" };

function show(focus) {
  const next = match(location.pathname);
  // No v3 screen yet: the same address with ui=2 is the v2 page.
  if (!next) return location.replace(`${location.pathname}?ui=2`);
  if (route.slug && (next.slug !== route.slug || next.view !== route.view)) LEAVE[route.view]();
  if (next.view !== "drops") resetDrops();
  route = next;
  for (const page of document.querySelectorAll("[data-view]")) page.hidden = page.dataset.view !== route.view;
  for (const a of document.querySelectorAll(".c-rail-link, .c-tab-bar a")) {
    if (new URL(a.href).pathname === (route.nav || VIEWS[route.view].nav)) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
  document.title = `${route.title || VIEWS[route.view].title} · Arukura`;
  if (route.view === "create") openCreate(route.of, () => state.overview?.ownerName || "", () => refresh().catch(() => {}));
  if (route.slug) OPEN[route.view](state, route.slug, redraw, go);
  if (route.view === "people") openPeople(state, go, route.tab);
  if (route.view === "jobs") openJobs(state, redraw, go);
  if (route.view === "images") openImages();
  if (route.view === "previews") openPreviews();
  if (route.view === "log") loadLog();
  if (route.view === "settings") openSettings(state, redraw);
  render();
  if (!focus) return;
  scrollTo(0, 0);
  const page = document.querySelector(`[data-view="${route.view}"]`);
  for (const part of page.children) if (!part.hidden) enter(part);
  page.querySelector("h1").focus({ preventScroll: true });
}

function go(path, hash = "") {
  history.pushState(null, "", path + location.search + hash);
  show(true);
}

document.addEventListener("click", (event) => {
  const a = event.target.closest?.("a[href]");
  if (!a || a.target || event.defaultPrevented || event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const url = new URL(a.href);
  if (url.origin !== location.origin || url.searchParams.get("ui") !== "3" || !match(url.pathname)) return;
  event.preventDefault();
  go(url.pathname, url.hash);
});
addEventListener("popstate", () => on && show(true));

// ---- Sign-in ----

function notice(kind, icon, text) {
  $("auth-notice").replaceChildren(...(text ? [h("div", `c-notice is-${kind}`, i3(icon, "c-notice__icon"), h("span", "c-notice__text", text))] : []));
}

function signedOut(kind, icon, text) {
  on = false;
  socket?.close();
  document.body.dataset.screen = "auth";
  notice(kind, icon, text);
}

async function useToken(event) {
  event.preventDefault();
  const button = $("token-go");
  button.disabled = true;
  notice();
  try {
    const r = await fetch("/api/admin/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: $("token").value.trim() }) });
    const d = await r.json().catch(() => ({}));
    if (r.ok) {
      $("token").value = "";
      return start();
    }
    notice("err", "alert", r.status === 429 ? `Too many tries. Wait ${d.retryAfter || 60} seconds.` : "That token isn’t right.");
  } catch {
    notice("err", "alert", "Can’t reach the server. Check your connection and try again.");
  } finally {
    button.disabled = false;
  }
}

// Google sends the owner back with a reason in the address. The page picks
// its own words, so a crafted link cannot put text on the sign-in card.
function signinError() {
  const q = new URLSearchParams(location.search);
  const reason = q.get("adminSigninError");
  if (!reason) return;
  q.delete("adminSigninError");
  history.replaceState(null, "", `${location.pathname}?${q}`);
  notice("err", "alert", /unauthorized/.test(reason) ? "That Google account isn’t the owner. Choose the owner’s account." : "Sign-in didn’t finish. Try again.");
}

// ---- Shell ----

function renderShell() {
  const { overview, driveDown, failed } = state;
  const who = overview.ownerName || "Owner";
  const { photoAt } = overview.settings || {};
  paintAvatar($("rail-avatar"), initials(who).slice(0, 1), photoAt && `/api/owner/photo?v=${photoAt}`);
  $("rail-name").textContent = who;
  $("rail-drive").textContent = driveDown ? "Drive disconnected" : "Drive connected";
  $("rail-drive").parentElement.classList.toggle("is-err", driveDown);
  $("drive-banner").hidden = !driveDown || bannerClosed;
  if (!driveDown) bannerClosed = false;
  const live = state.live.filter((x) => x.state === "uploading").length;
  const errors = unread().length;
  const news = errors ? `${errors} unread ${errors === 1 ? "error" : "errors"}` : "";
  const wrong = [driveDown && "Drive is disconnected", failed?.length && "A job failed", news].filter(Boolean).join(". ");
  const dots = { home: [driveDown ? 0 : live, `${live} sending files now`], system: [errors, wrong], log: [errors, news] };
  for (const dot of document.querySelectorAll("[data-dot]")) {
    const [n, title] = dots[dot.dataset.dot];
    dot.hidden = !n && !(dot.dataset.dot === "system" && wrong);
    dot.classList.toggle("is-count", n > 0);
    dot.firstChild.textContent = n > 99 ? "99+" : n || "";
    dot.title = title;
  }
}
onRead(() => state.overview && renderShell());

function render() {
  const { view } = route;
  const failed = !state.overview && state.failedLoad;
  $("load-error").hidden = !failed;
  document.body.classList.toggle("is-failed", failed); // no placeholders next to the message
  if (state.jobs) state.failed = failedJobs(state.jobs);
  if (!state.overview) return;
  $("home-loading").hidden = true;
  renderShell();
  VIEWS[view].render(state, redraw);
}
const redraw = () => render();

// Once per visit: KV may serve an older record for a minute after a save.
let looked = false;
function firstLook(settings) {
  if (looked || !settings) return;
  looked = true;
  applySettings(settings);
  // The form opened before its defaults were known. A draft keeps what was typed.
  if (route.view === "create" && !createDone() && !hasDraft(route.of)) show();
}

async function refresh() {
  const again = polls > 0; // a page that just opened has asked for its own things already
  const slow = polls++ % SLOW_EVERY === 0;
  const [overview, series, pipelines] = await Promise.allSettled([
    api("/api/admin/overview"),
    (slow || !state.series) && api("/api/admin/timeseries?days=62"),
    (slow || !state.failed) && (again || route.view !== "jobs") && api("/api/admin/pipelines"),
    again && route.view === "drop" && loadDrop(),
    again && route.view === "share" && loadShare(),
    route.view === "people" && slow && loadGuests(),
    again && route.view === "log" && loadLog(),
    (slow || route.view === "log") && loadAlerts(),
  ]);
  if (!on) return;
  if (overview.status === "fulfilled") {
    state.overview = keepSaved(overview.value);
    firstLook(state.overview.settings);
    state.driveDown = !!overview.value.driveDown;
    state.live = overview.value.active || [];
    state.recent = overview.value.recent || [];
  }
  if (series.value) state.series = series.value.rows || [];
  if (pipelines.value) state.jobs = pipelines.value;
  state.failedLoad = overview.status === "rejected";
  render();
}

function connect() {
  if (!on || (socket && socket.readyState <= 1)) return;
  const mine = new WebSocket(`${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/api/admin/live`);
  socket = mine;
  mine.onopen = () => {
    retryMs = 1000;
    state.offline = false;
  };
  mine.onclose = () => {
    if (socket !== mine || !on) return;
    state.offline = retryMs > 1000; // one short break is normal
    setTimeout(connect, retryMs);
    retryMs = Math.min(30_000, retryMs * 2);
  };
  mine.onmessage = (event) => {
    let msg;
    try {
      msg = JSON.parse(event.data);
    } catch {
      return;
    }
    previewsMessage(msg);
    if (msg.type === "previews:live") return;
    state.live = mergeLive(state.live, msg);
    if (msg.recent) state.recent = msg.recent;
    if (!state.overview || route.view !== "home" || $("home-body").hidden) return render();
    renderShell();
    renderLive(state);
  };
}

let started = false;
function start() {
  on = true;
  polls = started ? SLOW_EVERY : 0; // after a new sign-in the open page is read again
  started = true;
  document.body.dataset.screen = "app";
  notice();
  show();
  const of = route.view === "home" && unfinished();
  if (of) toast(`You have an unfinished ${of}.`, { kind: "info", action: "Open", onAction: () => go(of === "share" ? "/admin/create/share" : "/admin/create"), ms: 12_000 });
  connect();
  return refresh();
}

$("google").addEventListener("click", () => (location.href = "/api/admin/auth/login?ui=3"));
$("token-form").addEventListener("submit", useToken);
showHide($("token-eye"), () => $("token"));
$("banner-close").addEventListener("click", () => {
  bannerClosed = true;
  $("drive-banner").hidden = true;
});
$("home-metric").addEventListener("change", render);
$("banner-check").addEventListener("click", refresh);
$("load-retry").addEventListener("click", () => {
  polls = SLOW_EVERY; // everything again, the open page too
  return refresh();
});
for (const id of ["logout", "logout-phone"]) $(id).addEventListener("click", async () => {
  await fetch("/api/admin/logout", { method: "POST" }).catch(() => {});
  await globalThis.caches?.delete("arukura-library").catch(() => {}); // library-saved-v3.js
  location.reload();
});
installReport();
setInterval(() => on && !document.hidden && refresh(), POLL_MS);
document.addEventListener("visibilitychange", () => on && !document.hidden && refresh());

signinError();
const signedIn = await fetch("/api/admin/me").then((r) => r.ok, () => false);
if (!match(location.pathname)) location.replace(`${location.pathname}?ui=2`); // before the sign-in, so the old page asks for it
else if (signedIn) await start();
else document.body.dataset.screen = "auth";
