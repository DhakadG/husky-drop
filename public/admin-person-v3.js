import { ask } from "./admin-actions-v3.js";
import { api } from "./admin-api-v3.js";
import { blockPerson } from "./admin-block-v3.js";
import { ago, blockTargets, feed, nameOf, short } from "./admin-people-data-v3.js";
import { $, draw, h, i3 } from "./admin-dom-v3.js";
import { face } from "./admin-faces-v3.js";
import { allGuests, loadGuests, placeNames } from "./admin-people-v3.js";
import { toast } from "./v3-feedback.js";

// One guest (/admin/people/<key>?ui=3).

let state = null;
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

export function openPerson(next, nextKey) {
  state = next;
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

function row(e) {
  const text = e.icon === "upload" ? `${e.what} to ${e.where}` : e.icon === "alert" || !e.where ? [e.what, e.where].filter(Boolean).join(" · ") : e.icon === "download" ? `${e.what} from ${e.where}` : `${e.of === "drop" ? "Opened" : "Viewed"} ${e.where}`;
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

function acts(p, target, bans) {
  if (!target.items.length) return [];
  const button = h("button", `c-button ${bans.length ? "is-secondary" : "p3-block"}`, i3(bans.length ? "check" : "ban"), h("span", "", bans.length ? "Unblock" : "Block"));
  button.type = "button";
  button.dataset.k = "block";
  button.addEventListener("click", () => void (bans.length ? unblock(p, bans) : blockPerson(p, () => loadPerson(true), data)));
  return [button];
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
    ...(bans.length ? [h("span", "c-status is-ended t-caption", `Blocked since ${short(bans[0].at)}`)] : []),
    ...names.map((text) => h("span", "t-body-small", text)),
    ...(target.items.length ? [] : [h("span", "t-body-small", "Only a typed name is known, so this guest can’t be blocked.")]),
  ];
}

function paint() {
  if ($("person-view").hidden) return;
  const p = person();
  const ready = p && data;
  const bad = !ready && (trouble || !!data);
  $("person-loading").hidden = !!ready || bad;
  $("person-none").hidden = !bad;
  $("person-body").hidden = $("person-acts").hidden = !ready;
  $("person-title").textContent = p ? nameOf(p) : "Person";
  if (p) draw($("person-face"), [key], () => [face(nameOf(p), p.emails[0], "is-40")]);
  $("person-face").hidden = !p;
  if (bad) return draw($("person-none"), [key, trouble], lost);
  if (!ready) return;
  document.title = `${nameOf(p)} · Arukura`;
  const target = blockTargets(key, p.emails, data);
  const bans = matching(target);
  draw($("person-acts"), [key, target.items, bans], () => acts(p, target, bans));
  draw($("person-sub"), [key, p.names, target.items.length, bans], () => sub(p, target, bans));
  draw($("person-tiles"), [key, p.uploads, p.shareOpens, target.devices.length, p.first], () => [tile("Uploads", `${p.uploads.toLocaleString()} ${p.uploads === 1 ? "file" : "files"}`), tile("Views", p.shareOpens.toLocaleString()), tile("Devices", String(target.devices.length + target.shared)), tile("First seen", short(p.first), "a3-wide")]);
  const rows = feed(data.events, { names: placeNames(state) });
  draw($("person-events"), [rows, Math.floor(Date.now() / 60_000)], () => (rows.length ? rows.map(row) : [h("li", "a3-empty", "Nothing but short visits.")]));
}
