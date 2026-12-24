import { ask } from "./admin-actions-v3.js";
import { api } from "./admin-api-v3.js";
import { blockPerson } from "./admin-block-v3.js";
import { device, feed, ownDevices, told } from "./admin-activity-data-v3.js";
import { deviceItem, usedItem } from "./admin-activity-v3.js";
import { ago, blockTargets, joined, nameOf, short, stillOpen } from "./admin-people-data-v3.js";
import { $, draw, h, i3 } from "./admin-dom-v3.js";
import { face } from "./admin-faces-v3.js";
import { join, split } from "./admin-matches-v3.js";
import { allGuests, forgetDays, loadGuests, personPath, placeNames } from "./admin-people-v3.js";
import { toast } from "./v3-feedback.js";

// One guest (/admin/people/<key>?ui=3).

let state = null;
let go = null;
let key = "";
let data = null; // { events, sessions }
let trouble = false;
let asked = 0;

export async function loadPerson(force = false) {
  const mine = ++asked;
  const [, found] = await Promise.allSettled([loadGuests(force), api(`/api/admin/people/${encodeURIComponent(key)}`)]);
  if (mine !== asked) return; // moved on or asked again meanwhile
  trouble = found.status === "rejected" || !allGuests().people;
  if (found.value) data = found.value;
  paint();
}

export function openPerson(next, nextKey, _redraw, nextGo) {
  state = next;
  go = nextGo;
  if (nextKey === key) return;
  key = nextKey;
  data = null;
  trouble = false;
  loadPerson().catch(() => {});
}

export function leavePerson() {
  asked++;
  key = "";
  data = null;
}

export function renderPerson(next) {
  state = next;
  paint();
}

const person = () => allGuests().people?.find((p) => p.key === key);

function tile(label, value, cls = "") {
  return h("div", `c-kpi-tile ${cls}`.trim(), h("span", "c-kpi-tile-label", label), h("span", "c-kpi-tile-value", value));
}

const JOIN = { uploads: " to ", downloads: " from ", opens: " ", views: " in " };
function row(e) {
  const text = [[e.what, e.where].filter(Boolean).join(e.kind === "problems" ? " · " : JOIN[e.kind]), e.note].filter(Boolean).join(" · ");
  const time = h("time", "t-caption", ago(e.at));
  Object.assign(time, { dateTime: new Date(e.at).toISOString(), title: new Date(e.at).toLocaleString("en-GB") });
  return h("li", e.icon === "alert" ? "is-warn" : "", i3(e.icon), h("span", "", `${text}${e.times > 1 ? ` ×${e.times}` : ""}${e.on ? " · " : ""}`, h("span", "p3-on", e.on)), time);
}

const matching = (target) => (allGuests().bans || []).filter((b) => target.items.some((x) => x.kind === b.kind && x.value === b.value));

async function unblock(p, bans) {
  // Everything saved in the same block goes, also a device this page no longer finds.
  const blocks = new Set(bans.filter((b) => b.who).map((b) => `${b.at}\n${b.who}`));
  const items = allGuests().bans.filter((b) => bans.includes(b) || blocks.has(`${b.at}\n${b.who}`)).map(({ kind, value }) => ({ kind, value }));
  if (!(await ask({ title: `Unblock ${nameOf(p)}?`, body: "They can open your drops and galleries again. It can take up to 30 seconds.", ok: "Unblock" }))) return;
  try {
    await api("/api/admin/bans", "DELETE", { items });
    toast(`${nameOf(p)} is unblocked`);
    await loadPerson(true);
  } catch {
    toast(`Couldn’t unblock ${nameOf(p)}. Try again.`, { kind: "error" });
  }
}

// What a delete leaves is said before it, because there is no Undo.
async function forget() {
  const gone = key; // the page can move on to somebody else while the question is open
  const p = person() || { emails: key.startsWith("email:") ? [key.slice(6)] : [], names: [], places: [] };
  const target = blockTargets(key, p.emails, data);
  const kept = matching(target).length ? " They stay blocked, and the block keeps their address and devices." : "";
  const body = `Everything Arukura knows about them goes, in every drop and share. There is no Undo.${kept} Files they sent stay in your Drive with the name they typed. Older backups in your Drive can still hold the data. If they come back, a new record starts.`;
  if (!(await ask({ title: `Delete the data of ${nameOf(p)}?`, body, ok: "Delete data" })) || key !== gone) return;
  const button = $("person-forget");
  button.disabled = true;
  try {
    await api("/api/admin/people/forget", "POST", { key: gone });
    forgetDays();
    await loadGuests(true);
    toast(`The data of ${nameOf(p)} is deleted`);
    if (key === gone) go("/admin/people");
  } catch {
    toast(`Not everything of ${nameOf(p)} is deleted. Press Delete data again.`, { kind: "error" });
  } finally {
    button.disabled = false;
  }
}

function anyOpen(target, bans) {
  const { emails, devices } = stillOpen(target, bans);
  return emails.length + devices.length > 0;
}

function acts(p, target, bans) {
  if (!target.items.length) return [];
  const button = (k, look, icon, text, go) => {
    const el = h("button", `c-button ${look}`, i3(icon), h("span", "", text));
    Object.assign(el, { type: "button" }).dataset.k = k;
    el.addEventListener("click", () => void go());
    return el;
  };
  return [
    ...(bans.length ? [button("unblock", "is-secondary", "check", "Unblock", () => unblock(p, bans))] : []),
    ...(anyOpen(target, bans) ? [button("block", "p3-block", "ban", bans.length ? "Block more" : "Block", () => blockPerson(p, () => loadPerson(true), data))] : []),
  ];
}

function lost() {
  const button = h(trouble ? "button" : "a", "c-button is-secondary", trouble ? "Try again" : "All people");
  if (trouble) {
    button.type = "button";
    button.addEventListener("click", () => loadPerson(true).catch(() => {}));
  } else button.href = "/admin/people?ui=3";
  return [h("span", "a3-first-icon", i3(trouble ? "alert" : "search")), h("h2", "t-heading", trouble ? "Couldn’t load this person" : "No activity in the last 90 days"), h("p", "t-body-small", trouble ? "Check your connection and try again." : "Older visits are deleted, so there is nothing to show."), button];
}

function sub(p, target, bans) {
  const names = p.emails[0] && p.names.length ? [`Also goes by ${p.names.slice(0, 3).join(", ")}`] : [];
  return [
    ...(bans.length ? [h("span", "c-status is-ended t-caption", `${anyOpen(target, bans) ? "Partly blocked" : "Blocked"} since ${short(bans[0].at)}`)] : []),
    ...names.map((text) => h("span", "t-body-small", text)),
    ...(p.places.length ? [h("span", "p3-place t-body-small", i3("map-pin"), p.places.slice(0, 3).join(" · "))] : []),
    h("span", "p3-place t-body-small", i3("clock"), `First seen ${short(p.first)}, last ${ago(p.last)}`),
    ...(target.items.length ? [] : [h("span", "t-body-small", "Only a typed name is known, so this guest can’t be blocked.")]),
  ];
}

// ---- The same person twice ----

async function take(p, x, button) {
  const mine = key;
  button.disabled = true;
  const saved = await split(x.key, x.text, () => loadPerson(true), p.emails[0]);
  // A name that only this account ever typed is joined by the server itself.
  if (saved && key === mine && x.name && person()?.aliases.includes(x.key)) toast(`Only ${nameOf(p)} has used the name ${x.text}, so it stays joined.`, { kind: "info" });
  button.disabled = false;
}

function joinedChip(p, x) {
  const button = h("button", "p3-off", i3("close"));
  button.type = "button";
  button.setAttribute("aria-label", `Separate ${x.text} from ${nameOf(p)}`);
  button.addEventListener("click", () => void take(p, x, button));
  return h("li", "", i3(x.icon), h("span", "t-body-small", x.text), button);
}

function pickAccount(p, accounts) {
  const select = h("select", "a3-select", Object.assign(h("option", "", "Choose their account"), { value: "" }), ...accounts.map((email) => h("option", "", email)));
  select.id = "same-as";
  const label = Object.assign(h("label", "t-label", "Is this someone you know?"), { htmlFor: "same-as" });
  const button = h("button", "c-button is-secondary", i3("users"), h("span", "", "Same person"));
  button.type = "button";
  button.disabled = true;
  select.addEventListener("change", () => (button.disabled = !select.value));
  button.addEventListener("click", async () => {
    button.disabled = select.disabled = true;
    const from = p.key;
    const email = select.value;
    let undone = false;
    const back = async () => {
      undone = true;
      await loadGuests(true);
      if (key === `email:${email}`) go(personPath(from));
    };
    // The visit is now part of the account, so this page would be empty.
    const after = async () => {
      await loadGuests(true);
      if (key === from && !undone) go(personPath(`email:${email}`));
    };
    if (!(await join(from, nameOf(p), email, after, back))) button.disabled = select.disabled = false;
  });
  return [label, h("p", "t-body-small", "Join this guest with an account that signed in. Their files stay where they are, and you can undo it."), h("div", "p3-pick", select, button)];
}

function same(p, accounts) {
  if (!p.emails[0]) return pickAccount(p, accounts);
  return [h("h2", "t-label", "Also this person"), h("ul", "p3-joined", ...joined(p).map((x) => joinedChip(p, x)))];
}

function numbers(p) {
  const n = (v) => (v || 0).toLocaleString();
  const errors = tile("Errors", n(p.errors));
  errors.classList.toggle("is-alert", p.errors > 0);
  return [tile("Files sent", n(p.uploads)), tile("Data sent", fmtBytes(p.bytes || 0)), tile("Opens", n(p.dropOpens + p.shareOpens)), tile("Files viewed", n(p.looked)), tile("Downloads", n(p.downloads)), errors];
}

const fillList = (id, list, empty) => draw($(id), [key, list, Math.floor(Date.now() / 60_000)], () => (list.length ? list.map((x) => (id === "person-devices" ? deviceItem(x) : usedItem(x, id === "person-shares" ? "share" : "drop"))) : [h("li", "a3-empty", empty)]));
function used(p, target, names) {
  fillList("person-devices", ownDevices(data.sessions, target.devices).map((s) => device(s, names)), "No device details yet. They are saved from the next visit on.");
  $("person-shared").hidden = !target.shared;
  $("person-shared").textContent = `${target.shared === 1 ? "1 more device is" : `${target.shared} more devices are`} also used by another account.`;
  const last = (list) => [...list].sort((a, b) => b.last - a.last);
  fillList("person-drops", last(p.links), "No drop so far.");
  fillList("person-shares", last(p.shares), "No share so far.");
}

function paint() {
  if ($("person-view").hidden) return;
  const p = person();
  const ready = p && data;
  const bad = !ready && (trouble || !!data);
  $("person-loading").hidden = !!ready || bad;
  $("person-none").hidden = !bad;
  $("person-body").hidden = $("person-acts").hidden = !ready;
  $("person-end").hidden = trouble || !data; // older visits are gone, but not the name, comments and favourites
  $("person-title").textContent = p ? nameOf(p) : "Person";
  if (p) draw($("person-face"), [key], () => [face(nameOf(p), p.emails[0], "is-40")]);
  $("person-face").hidden = !p;
  if (bad) return draw($("person-none"), [key, trouble], lost);
  if (!ready) return;
  document.title = `${nameOf(p)} · Arukura`;
  const target = blockTargets(key, p.emails, data);
  const bans = matching(target);
  draw($("person-acts"), [key, target.items, bans], () => acts(p, target, bans));
  draw($("person-sub"), [key, p.names, p.places, p.last, target.items.length, bans, Math.floor(Date.now() / 60_000)], () => sub(p, target, bans));
  draw($("person-tiles"), [key, p.uploads, p.bytes, p.dropOpens, p.shareOpens, p.looked, p.downloads, p.errors], () => numbers(p));
  const accounts = p.emails[0] ? [] : allGuests().people.flatMap((x) => x.emails.slice(0, 1)).sort();
  $("person-same").hidden = !accounts.length && !(p.emails[0] && p.aliases?.length);
  draw($("person-same"), [key, p.aliases, accounts], () => same(p, accounts));
  const names = placeNames(state);
  used(p, target, names);
  const rows = feed(told(data.events).filter((e) => !/^(link|share)(new|edit|del)$|^(filedel|livedismiss)$/.test(e.t)), { names });
  draw($("person-events"), [rows, Math.floor(Date.now() / 60_000)], () => (rows.length ? rows.map(row) : [h("li", "a3-empty", "Nothing but short visits.")]));
}

$("person-forget").addEventListener("click", () => void forget());
