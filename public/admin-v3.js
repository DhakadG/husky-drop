import { failedJobs, mergeLive } from "./admin-data-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { initials, renderHome, renderLive } from "./admin-home-v3.js";

// The v3 admin shell (/admin?ui=3): sign-in, navigation, the live socket and
// the polling. Each screen has its own module; only Home exists so far, and
// the other sections open their v2 pages.
// series and failed stay null until loaded, so "could not check" never reads as "nothing".
const state = { overview: null, series: null, live: [], failed: null, driveDown: false };
const POLL_MS = 60_000; // the overview walks every link in KV; live rows come over the socket
const SLOW_EVERY = 5; // charts and jobs, in polls
let on = false;
let polls = 0;
let socket = null;
let retryMs = 1000;
let bannerClosed = false;

const get = async (path) => {
  const r = await fetch(path);
  if (r.status === 401) signedOut("warn", "clock", "You were signed out. Sign in to carry on.");
  if (!r.ok) throw new Error(`${path} ${r.status}`);
  return r.json();
};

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
  $("rail-avatar").textContent = initials(who).slice(0, 1);
  $("rail-name").textContent = who;
  $("rail-drive").textContent = driveDown ? "Drive disconnected" : "Drive connected";
  $("rail-drive").parentElement.classList.toggle("is-err", driveDown);
  $("drive-banner").hidden = !driveDown || bannerClosed;
  if (!driveDown) bannerClosed = false;
  const live = state.live.some((x) => x.state === "uploading");
  for (const dot of document.querySelectorAll("[data-dot]")) dot.hidden = !(dot.dataset.dot === "home" ? live && !driveDown : failed?.length || driveDown);
}

function render() {
  if (!state.overview) return;
  renderShell();
  renderHome(state);
}

async function refresh() {
  const slow = polls++ % SLOW_EVERY === 0;
  const [overview, series, pipelines] = await Promise.allSettled([
    get("/api/admin/overview"),
    (slow || !state.series) && get("/api/admin/timeseries?days=62"),
    (slow || !state.failed) && get("/api/admin/pipelines"),
  ]);
  if (!on) return;
  if (overview.status === "fulfilled") {
    state.overview = overview.value;
    state.driveDown = !!overview.value.driveDown;
    state.live = overview.value.active || [];
  }
  if (series.value) state.series = series.value.rows || [];
  if (pipelines.value) state.failed = failedJobs(pipelines.value);
  $("home-error").hidden = !!state.overview;
  $("home-loading").hidden = true;
  render();
}

function connect() {
  if (!on || (socket && socket.readyState <= 1)) return;
  const mine = new WebSocket(`${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/api/admin/live`);
  socket = mine;
  mine.onopen = () => (retryMs = 1000);
  mine.onclose = () => {
    if (socket !== mine || !on) return;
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
    state.live = mergeLive(state.live, msg);
    if (!state.overview || $("home-body").hidden) return render();
    renderShell();
    renderLive(state);
  };
}

function start() {
  on = true;
  polls = 0;
  document.body.dataset.screen = "home";
  notice();
  connect();
  return refresh();
}

$("google").addEventListener("click", () => (location.href = "/api/admin/auth/login?ui=3"));
$("token-form").addEventListener("submit", useToken);
$("banner-close").addEventListener("click", () => {
  bannerClosed = true;
  $("drive-banner").hidden = true;
});
$("banner-check").addEventListener("click", refresh);
$("home-retry").addEventListener("click", () => {
  polls = 0;
  return refresh();
});
$("logout").addEventListener("click", async () => {
  await fetch("/api/admin/logout", { method: "POST" }).catch(() => {});
  location.reload();
});
$("report-btn").addEventListener("click", (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  fetch("/api/client-error", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "manual-report", message: "Admin sign-in", url: location.pathname }) })
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); button.textContent = "Report sent"; })
    .catch(() => { button.disabled = false; button.textContent = "Couldn’t send. Try again"; });
});
setInterval(() => on && !document.hidden && refresh(), POLL_MS);
document.addEventListener("visibilitychange", () => on && !document.hidden && refresh());

signinError();
const signedIn = await fetch("/api/admin/me").then((r) => r.ok, () => false);
if (signedIn) await start();
else document.body.dataset.screen = "auth";
