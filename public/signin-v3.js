// The owner's sign-in (/admin): a departure board that says where to go, a ticket
// that lets you through, and a signal that shows how far you are.
import { $, h, i3 } from "./admin-dom-v3.js";

const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const still = matchMedia("(prefers-reduced-motion: reduce)");
const DAY = 86_400_000;
const PLACES = [
  ["/library", "Library", "Photos and videos"],
  ["/admin", "Home", "What happens now"],
  ["/admin/links", "Drops", "Links that collect"],
  ["/admin/shares", "Shares", "Albums you gave out"],
  ["/admin/people", "People", "Guests and visits"],
  ["/admin/pipelines", "System", "Jobs and log"],
];

function kept(key, value) {
  try {
    if (value === undefined) return localStorage.getItem(key);
    localStorage.setItem(key, value);
  } catch (error) {
    console.warn("This browser keeps no choices.", error.message);
  }
  return null;
}

// The place on the board that an address belongs to: the longest one that fits.
export function placeOf(address) {
  const [path] = address.split(/[?#]/);
  const fits = PLACES.filter(([to]) => path === to || path.startsWith(`${to}/`));
  return fits.sort((a, b) => b[0].length - a[0].length)[0]?.[0] || "/admin";
}
// Only the owner's own pages, never another site. The server checks it again.
export function ownPage(path) {
  const text = String(path || "");
  const url = text.startsWith("/") && text.length < 3000 && URL.canParse(text, "https://here.invalid") ? new URL(text, "https://here.invalid") : null; // ".." goes before the check
  return url?.host === "here.invalid" && /^\/(admin|library)(?=\/|$)/.test(url.pathname) && !url.pathname.includes("//") ? url.pathname + url.search + url.hash : "";
}
export const greeting = (hour) => (hour < 4 || hour >= 22 ? "Late train?" : hour < 12 ? "Good morning." : hour < 17 ? "Good afternoon." : "Good evening.");
export const countdown = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
// A drop or album address that a guest pasted here by mistake, on this site only.
export function guestPage(text, origin) {
  const url = URL.canParse(text.trim(), origin) ? new URL(text.trim(), origin) : null;
  return url?.origin === origin && /^\/[ds]\/[^/]+/.test(url.pathname) ? url.pathname + url.search + url.hash : "";
}

// ---- The board ----

const LETTERS = "ABCDEFGHIKLMNOPRSTUVY";
async function flip(cells, text, late) {
  const to = [...text.toUpperCase().padEnd(cells.length)];
  if (still.matches) return cells.forEach((cell, i) => (cell.textContent = to[i]));
  const step = (n) => cells.forEach((cell, i) => {
    if (cell.textContent !== to[i] || n < i + 3) cell.textContent = n >= i + 3 ? to[i] : LETTERS[(n * 7 + i * 5 + late) % LETTERS.length];
  });
  for (let n = 0; n <= cells.length + 3; n++) setTimeout(step, late * 70 + n * 55, n);
}

function flaps(size) {
  const cells = Array.from({ length: size }, () => h("i", ""));
  const box = h("span", "si-flaps", ...cells);
  box.setAttribute("aria-hidden", "true");
  return { box, cells };
}

const here = { next: "", picked: "/admin", way: "" };
const target = () => (here.next && placeOf(here.next) === here.picked ? here.next : here.picked);
const nameOf = (to) => PLACES.find(([path]) => path === to)[1];

function pick(to) {
  here.picked = to;
  $("ticket-to").textContent = nameOf(to);
  for (const row of $("board-rows").children) row.lastChild.textContent = row.dataset.to === to ? "Boarding" : row.dataset.note;
}

function drawBoard() {
  const last = kept("a3-went");
  const rows = PLACES.map(([to, name, about], i) => {
    const { box, cells } = flaps(7);
    const input = Object.assign(h("input"), { type: "radio", name: "where", value: to, checked: to === here.picked });
    input.addEventListener("change", () => pick(to));
    const row = h("label", "si-row", input, h("span", "si-track", String(i + 1)), h("span", "a3-sr", name), box, h("span", "si-about", about), h("span", "si-state"));
    row.dataset.to = to;
    row.dataset.note = here.next && placeOf(here.next) === to ? "You were here" : to === last ? "Last time" : "";
    flip(cells, name, i);
    return row;
  });
  $("board-rows").replaceChildren(...rows);
  pick(here.picked);
}

let clock;
function tick() {
  const now = new Date();
  clock ||= flaps(5);
  if (!clock.box.isConnected) $("board-time").replaceChildren(clock.box);
  const text = now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
  [...text].forEach((letter, i) => (clock.cells[i].textContent = letter));
  $("sign-hello").textContent = greeting(now.getHours());
  $("board-date").textContent = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  if (document.body.dataset.screen === "auth") setTimeout(tick, 60_000 - (now % 60_000));
}

// ---- The ticket ----

function signal(state, text) {
  $("signal").dataset.state = state;
  $("signal-say").textContent = text;
}

function notice(kind, icon, text, at = "auth-notice") {
  for (const id of ["auth-notice", "token-notice"]) if (id !== at) $(id).replaceChildren();
  $(at).replaceChildren(...(text ? [h("div", `c-notice is-${kind}`, i3(icon, "c-notice__icon"), h("span", "c-notice__text", text))] : []));
}

const shared = () => $("stay-short").checked;
function stay() {
  const until = new Date(Date.now() + 7 * DAY).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
  $("ticket-until").textContent = shared() ? "Until you close the browser" : `Until ${until}`;
}

function byGoogle() {
  kept("a3-way", "google");
  kept("a3-went", here.picked);
  $("google").disabled = true;
  $("google").classList.add("is-busy");
  signal("wait", "Google is checking your ticket.");
  location.href = `/api/admin/auth/login?${new URLSearchParams({ ui: 3, next: target(), ...(shared() ? { shared: 1 } : {}) })}`;
}

function lock(seconds) {
  const end = Date.now() + seconds * 1000;
  const count = () => {
    const left = Math.ceil((end - Date.now()) / 1000);
    for (const id of ["token", "token-eye", "token-go"]) $(id).disabled = left > 0;
    if (left <= 0) return notice(), signal("stop", "You can try the token again.");
    notice("err", "hourglass", `Too many tries. It opens again in ${countdown(left)}.`, "token-notice");
    return setTimeout(count, 1000);
  };
  signal("wait", "The token is locked for now. Google still works.");
  count();
}

function refused(status, retryAfter) {
  if (status === 429) return lock(retryAfter || 60);
  signal("stop", "That was not the right token.");
  notice("err", "alert", "That token isn’t right.", "token-notice");
  $("token").select();
}

async function leave(onIn) {
  signal("go", `You are in. Next stop: ${nameOf(here.picked)}.`);
  document.querySelector(".a3-auth").classList.add("is-leaving");
  if (!still.matches) await wait(950);
  const to = target();
  document.querySelector(".a3-auth").classList.remove("is-leaving");
  if (to.startsWith("/library")) return location.assign(to);
  history.replaceState(null, "", to);
  return onIn();
}

async function byToken(event, onIn) {
  event.preventDefault();
  const button = $("token-go");
  button.disabled = true;
  notice();
  signal("wait", "Checking your token.");
  let r;
  try {
    r = await fetch("/api/admin/login", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: $("token").value.trim(), shared: shared() }) });
  } catch (error) {
    console.warn("The sign-in did not reach the server.", error.message);
  }
  button.disabled = false;
  if (!r) {
    signal("stop", "No answer from the server.");
    return notice("err", "wifi-off", "Can’t reach the server. Check your connection and try again.");
  }
  if (!r.ok) return refused(r.status, (await r.json().catch(() => ({}))).retryAfter);
  $("token").value = "";
  kept("a3-way", "token");
  kept("a3-went", here.picked);
  return leave(onIn);
}

const READY = "The signal is red until you sign in.";
function net() {
  const off = !navigator.onLine;
  $("google").disabled = off;
  if (off) signal("stop", "You are offline. The line opens when the connection is back.");
  else if ($("signal").dataset.state === "stop") signal("stop", READY);
}

// Google sends the owner back with a reason in the address. The page picks
// its own words, so a crafted link cannot put text on the ticket.
function comeBack() {
  const q = new URLSearchParams(location.search);
  const reason = q.get("adminSigninError") || (q.has("ended") ? "ended" : "");
  const next = ownPage(q.get("next"));
  if (q.has("shared")) $("stay-short").checked = true; // chosen before the way through Google
  for (const key of ["adminSigninError", "ended", "next", "shared"]) q.delete(key);
  const at = `${location.pathname}${q.size ? `?${q}` : ""}${location.hash}`;
  here.next = next || (location.pathname === "/admin" ? "" : at);
  history.replaceState(null, "", at);
  if (!reason) return;
  if (reason === "ended") return notice("info", "clock", "Your ticket ran out. Sign in to go on where you were.");
  const other = /unauthorized/.test(reason);
  notice("err", "alert", other ? "That Google account isn’t the owner. Choose the owner’s account." : "Sign-in didn’t finish. Try again.");
  signal("stop", other ? "Wrong account. Google lets you choose another one." : "The train did not leave. Try again.");
}

export function askSignIn(onIn, ended) {
  signal("stop", READY);
  if (ended) here.next = location.pathname + location.search + location.hash;
  else comeBack();
  const last = kept("a3-went");
  here.picked = here.next ? placeOf(here.next) : PLACES.some(([to]) => to === last) ? last : "/admin";
  document.body.dataset.screen = "auth";
  if (ended) notice("info", "clock", "Your ticket ran out. Sign in to go on where you were.");
  $("google").classList.remove("is-busy");
  $("way-google").hidden = kept("a3-way") !== "google";
  $("token-box").open = kept("a3-way") === "token";
  drawBoard();
  tick();
  stay();
  if (!navigator.onLine) net();
  $("google").onclick = byGoogle;
  $("token-form").onsubmit = (event) => byToken(event, onIn);
}

export function installSignIn() {
  for (const id of ["stay-long", "stay-short"]) $(id).addEventListener("change", stay);
  for (const name of ["online", "offline"]) addEventListener(name, net);
  addEventListener("pageshow", (event) => event.persisted && location.reload()); // back from Google
  $("token").addEventListener("keyup", (event) => ($("caps").hidden = !event.getModifierState?.("CapsLock")));
  $("guest-form").addEventListener("submit", (event) => {
    event.preventDefault();
    const to = guestPage($("guest-link").value, location.origin);
    $("guest-say").textContent = to ? "" : "That is not a drop or album link from here.";
    if (to) location.assign(to);
  });
}
