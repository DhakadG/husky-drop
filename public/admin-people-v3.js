import { ask, fillMenu, moreButton, saveCsv } from "./admin-actions-v3.js";
import { api } from "./admin-api-v3.js";
import { blockPerson } from "./admin-block-v3.js";
import { ago, blockedPeople, csv, facts, isBlocked, joinDays, known, nameOf, oneVisit, peopleRows, short, tomorrow } from "./admin-people-data-v3.js";
import { activityPanel, filtering, fillTools, listed, onlyLink, picked, showTools, tools, wants, wireTools } from "./admin-activity-v3.js";
import { $, draw, h, i3, tabs } from "./admin-dom-v3.js";
import { face } from "./admin-faces-v3.js";
import { loadMatches, matchState, matches, matchesPanel } from "./admin-matches-v3.js";
import { toast } from "./v3-feedback.js";

// People (/admin/people?ui=3): everyone who used a link, what happened, and who is blocked.

const FRESH = 60_000; // the server folds 90 days of events for the list, so it is not asked on every visit
const OLDER = 7; // days per "Load earlier"
const ROWS = 500; // lines in the list; the CSV has all
const guests = { people: null, bans: null, days: [], oldest: "", at: 0, failed: false };
let state = null;
let go = null;
let view = "all"; // the chip on People; Activity keeps its own in tools.chip
let sort = "last";
let q = "";
let on = "people";
let visits = false;

const plural = (n, word) => `${n.toLocaleString()} ${n === 1 ? word : word === "person" ? "people" : `${word}s`}`;
export const personPath = (key) => `/admin/people/${encodeURIComponent(key)}`;
export const placeNames = ({ overview }) => new Map([...(overview?.links || []).map((x) => [`drop:${x.slug}`, x.label]), ...(overview?.shares || []).map((x) => [`share:${x.slug}`, x.label])]);
export const allGuests = () => guests;

// ---- Loading ----

const days = (before, n) => api(`/api/admin/events?before=${before}&days=${n}`);
let asking = null;
// The days on screen are only ever added to, so a deleted person would stay in them.
export const forgetDays = () => Object.assign(guests, { days: [], oldest: "", cleared: (guests.cleared || 0) + 1 });

export function loadGuests(force = false) {
  if (asking && !force) return asking;
  if (!force && guests.people && Date.now() - guests.at < FRESH) return Promise.resolve();
  const mine = (asking = Promise.allSettled([api("/api/admin/people?days=90"), api("/api/admin/bans"), days(tomorrow(), 4)]).then(([people, bans, events]) => {
    if (asking !== mine) return; // a newer load is on its way
    asking = null;
    guests.failed = people.status === "rejected";
    if (bans.value) guests.bans = bans.value.bans || [];
    if (events.value) Object.assign(guests, joinDays(guests, events.value));
    if (people.value) Object.assign(guests, { people: people.value.people || [], at: Date.now() });
  }));
  return mine;
}

async function earlier(n) {
  const { oldest: from, cleared } = guests;
  const more = await days(from, n);
  if (guests.oldest === from && guests.cleared === cleared) Object.assign(guests, { days: [...guests.days, ...more.days], oldest: more.oldest });
}

// The days of the chosen range that are not here yet. The server gives 14 at a time.
const missing = () => (guests.oldest && wants() ? Math.round((Date.parse(guests.oldest) - Date.parse(wants())) / 86400_000) : 0);
let reaching = null; // one at a time; the range may have grown meanwhile
async function reach() {
  if (reaching) await reaching;
  if (missing() < 1) return;
  const from = guests.oldest;
  reaching ||= earlier(Math.min(14, missing())).catch(() => toast("Couldn’t load earlier days. Try again.", { kind: "error" })).finally(() => (reaching = null));
  await reaching;
  if (guests.oldest !== from) await reach();
}

async function older(button) {
  button.disabled = true;
  try {
    await earlier(OLDER);
    tools.days = 0;
    paint();
  } catch {
    toast("Couldn’t load earlier days. Try again.", { kind: "error" });
  } finally {
    button.disabled = false;
  }
}

// ---- Rows ----

const linkTo = (of, slug) => `/admin/${of === "share" ? "shares" : "links"}/${encodeURIComponent(slug)}?ui=3`;
// A failed password or an error does not say which kind of link it was.
const kindOf = (row) => row.of || (state.overview?.shares.some((x) => x.slug === row.slug) && !state.overview.links.some((x) => x.slug === row.slug) ? "share" : "drop");
const exists = (of, slug) => !!slug && !!state.overview?.[of === "share" ? "shares" : "links"].some((x) => x.slug === slug);

function who(name, key, sure, { warn, sub = "", blocked }) {
  const photo = face(sure ? name : "", key?.startsWith("email:") ? key.slice(6) : "", `is-32${warn ? " is-warn" : ""}`);
  const label = h(key ? "a" : "span", "a3-name t-label", name);
  if (key) Object.assign(label, { href: `${personPath(key)}?ui=3` });
  const named = blocked ? h("span", "p3-named", label, h("span", "p3-tag t-caption", i3("ban"), blocked === "all" ? "Blocked" : "Partly blocked")) : label;
  return h("td", "p3-who", h("span", "a3-with-tile", photo, sub || blocked ? h("span", "a3-names", named, h("small", "p3-facts t-caption", sub)) : label));
}

function where(row, label) {
  const of = kindOf(row);
  if (!label) return h("td", "p3-where");
  const link = exists(of, row.slug);
  const el = h(link ? "a" : "span", "a3-fact", i3(of === "share" ? "share" : "inbox"), h("span", "", label));
  if (link) el.href = linkTo(of, row.slug);
  return h("td", "p3-where", el);
}

function when(at) {
  const time = h("time", "", ago(at));
  Object.assign(time, { dateTime: new Date(at).toISOString(), title: new Date(at).toLocaleString("en-GB") });
  return h("td", "p3-when", time);
}

function menu(name, key, row, p) {
  const button = moreButton(`Actions for ${name}`, () => []);
  button.addEventListener("click", () => fillMenu(button, [
    key && ["user", "Open profile", () => go(personPath(key))],
    exists(kindOf(row), row.slug) && [kindOf(row) === "share" ? "share" : "inbox", `Open ${kindOf(row)}`, () => go(linkTo(kindOf(row), row.slug).split("?")[0])],
    p && ["ban", "Block…", () => void blockPerson(p, () => loadGuests(true).then(paint)), "is-destructive"],
  ]));
  return h("td", "a3-act", ...(key || row.slug ? [button] : []));
}

function what(row, times = 1) {
  const text = times > 1 ? `${row.what} ×${times}` : row.what;
  const cell = h("td", `p3-what${row.icon === "alert" ? " is-warn" : ""}`, h("span", "a3-fact", i3(row.icon), h("span", "", text)));
  cell.title = text; // a long file name is cut off
  return cell;
}
const placeOf = (row) => row.label || placeNames(state).get(`${kindOf(row)}:${row.slug}`) || row.slug;

function personRow(row) {
  const name = nameOf(row.p);
  return h("tr", "", who(name, row.p.key, known(row.p), { warn: row.icon === "alert", sub: facts(row.p), blocked: isBlocked(row.p, guests.bans) }), what(row), where(row, placeOf(row)), when(row.at), menu(name, row.p.key, row, row.p));
}
function eventRow(row) {
  const p = guests.people?.find((x) => x.key === row.key);
  const key = p ? row.key : "";
  return h("tr", "", who(row.who, key, !row.who.startsWith("Unknown"), { warn: row.icon === "alert", sub: [row.on, row.note].filter(Boolean).join(" · ") }), what(row, row.times), where(row, row.where), when(row.at), menu(row.who, key, row, p));
}

function blockedRow(g) {
  const button = h("button", "c-button is-secondary is-s", "Unblock");
  button.type = "button";
  button.setAttribute("aria-label", `Unblock ${g.who}`);
  button.addEventListener("click", () => void unblock(g, button));
  const face = h("span", "c-avatar is-32 p3-ban", i3("ban"));
  return h("tr", "", h("td", "p3-who", h("span", "a3-with-tile", face, h("span", "a3-name t-label", g.who))), h("td", "p3-covers", g.covers), Object.assign(h("td", "p3-reason", g.reason || "–"), { title: g.reason }), h("td", "p3-when", short(g.at)), h("td", "p3-un", button));
}

async function unblock(g, button) {
  if (!(await ask({ title: `Unblock ${g.who}?`, body: `They can open your drops and galleries again. This covers ${g.covers}, and can take up to 30 seconds.`, ok: "Unblock" }))) return;
  button.disabled = true;
  try {
    await api("/api/admin/bans", "DELETE", { items: g.items });
    toast(`${g.who} is unblocked`);
    await loadGuests(true);
  } catch {
    toast(`Couldn’t unblock ${g.who}. Try again.`, { kind: "error" });
    button.disabled = false;
  }
  paint();
}

// ---- Page ----

const events = () => guests.days.flatMap((d) => d.events);
const about = () => ({ names: placeNames(state), people: new Map((guests.people || []).map((p) => [p.key, p])) });
function rowsOf(tab) {
  if (tab === "blocked") return blockedPeople(guests.bans || []);
  if (tab === "activity") return listed(picked(events(), about(), q), about());
  return peopleRows((guests.people || []).filter((p) => visits || !oneVisit(p)), { view, q, sort });
}

const EMPTY = {
  people: ["users", "No one yet", "Guests show up here after they open a drop or a share."],
  activity: ["activity", "Nothing in these days", "Load earlier days to look further back."],
  blocked: ["check-circle", "No one is blocked", "You can block someone from their profile."],
};
function none(tab) {
  const looking = tab !== "blocked" && (q.trim() || (tab === "activity" ? filtering() : view !== "all"));
  const [icon, title, body] = looking ? ["search", "Nothing matches", tab === "activity" ? "Try another word, other filters or more days." : "Try another word, or choose All."] : EMPTY[tab];
  return [h("span", "a3-first-icon", i3(icon)), h("h2", "t-heading", title), h("p", "t-body-small", body)];
}

function button(text, run) {
  const el = h("button", "c-button is-ghost is-s", text);
  el.type = "button";
  el.addEventListener("click", () => run(el));
  return el;
}

function foot(tab, rows) {
  if (tab === "activity") {
    const full = guests.days.some((d) => d.full);
    return [h("span", "", `Loaded since ${guests.oldest ? short(Date.parse(guests.oldest)) : "today"}.${full ? ` Of a busy day, only the newest events are here.` : ""}`), button("Load earlier", older)];
  }
  if (tab === "blocked" || !guests.people.length) return [];
  const once = guests.people.filter(oneVisit).length;
  const google = guests.people.filter((p) => p.emails.length).length;
  const bytes = guests.people.reduce((n, p) => n + (p.bytes || 0), 0);
  const blocked = blockedPeople(guests.bans || []).length;
  const facts = [`${plural(rows.length, "person")} in the last 90 days`, google && `${google.toLocaleString()} signed in with Google`, bytes && `${fmtBytes(bytes)} sent`, blocked && `${blocked.toLocaleString()} blocked`].filter(Boolean);
  return [h("span", "", facts.join(" · ")), ...(once ? [button(visits ? "Hide one-time visits" : `Show ${plural(once, "one-time visit")}`, () => { visits = !visits; paint(); })] : [])];
}

const HEADS = { people: ["Who", "What", "Where", "When"], activity: ["Who", "What", "Where", "When"], blocked: ["Who", "Blocked by", "Reason", "Since"] };
const ROW = { people: personRow, activity: eventRow, blocked: blockedRow };

function table(tab, rows) {
  const title = h("caption", "a3-sr", tab[0].toUpperCase() + tab.slice(1));
  const heads = HEADS[tab].map((text) => Object.assign(h("th", `is-${text.split(" ")[0].toLowerCase()}`, text), { scope: "col" }));
  return h("table", `a3-table p3-table is-${tab}`, title, h("thead", "", h("tr", "", ...heads, h("th", "a3-act", h("span", "a3-sr", "Actions")))), h("tbody", "", ...rows.map(ROW[tab])));
}

const again = () => loadGuests(true).then(paint);

function activity() {
  const found = picked(events(), about(), q);
  const rows = () => listed(found, about());
  const parts = { table: () => table("activity", rows().slice(0, ROWS)), none: h("div", "a3-first", ...none("activity")), pathOf: personPath };
  const more = tools.as === "list" && rows().length - ROWS;
  return [...activityPanel(found, about(), parts), h("div", "p3-foot t-caption", ...(more > 0 ? [h("span", "", `${more.toLocaleString()} more lines. Choose fewer days or a filter, or export them all.`)] : []), ...foot("activity"))];
}

function panel(tab) {
  if (tab === "matches") return matchesPanel(guests.people, again, paint);
  if (tab === "activity" && guests.oldest) return activity();
  const rows = rowsOf(tab);
  const missing = (tab === "blocked" && !guests.bans) || (tab === "activity" && !guests.oldest);
  const note = tab === "blocked" ? [h("p", "p3-note t-body-small", i3("info"), h("span", "", "Blocked people can’t open any drop or gallery with the accounts and devices below. Changes can take up to 30 seconds."))] : [];
  if (missing) return [h("p", "a3-empty t-body-small", "Couldn’t load this. Trying again soon.")];
  return [...note, rows.length ? table(tab, rows) : h("div", "a3-first", ...none(tab)), h("div", "p3-foot t-caption", ...foot(tab, rows))];
}

function paint() {
  if ($("people-view").hidden) return;
  const ready = !!guests.people;
  $("people-loading").hidden = ready || guests.failed;
  $("people-none").hidden = ready || !guests.failed;
  $("people-body").hidden = !ready;
  $("people-csv").disabled = !ready;
  $("people-csv").hidden = on === "matches";
  if (!ready) return;
  $("people-count").textContent = guests.people.filter((p) => !oneVisit(p)).length.toLocaleString();
  $("people-matches").textContent = matches()?.length || "";
  const acts = on === "activity";
  $("people-chips").hidden = $("people-q").closest(".c-search-field").hidden = ["blocked", "matches"].includes(on);
  $("act-tools").hidden = !acts;
  $("people-sort").hidden = on !== "people";
  for (const c of $("people-chips").children) {
    c.hidden = !!c.dataset.on && c.dataset.on !== on;
    c.setAttribute("aria-pressed", c.dataset.chip === (acts ? tools.chip : view));
  }
  if (acts) {
    fillTools(events(), about());
    showTools();
  }
  draw($(`panel-${on}`), [guests.at, guests.oldest, guests.bans, guests.days.length, view, sort, q, visits, on === "activity" && tools, on === "matches" && matchState(), Math.floor(Date.now() / 60_000), [...placeNames(state)]], () => panel(on));
}

export function renderPeople(next) {
  state = next;
  paint();
}

// /admin/activity and #activity open that tab, and #drop:slug or #share:slug what happened with that link.
function openTab(first) {
  const wanted = decodeURIComponent(location.hash.slice(1));
  const link = /^(drop|share):./.test(wanted);
  if (link) onlyLink(wanted);
  if (link || wanted === "activity" || first) tab("activity");
}

export function openPeople(next, nextGo, first) {
  state = next;
  go = nextGo;
  openTab(first);
  loadGuests().then(reach).then(paint);
  loadMatches().then(paint); // on its own, so a failure does not hide the guests
}

// ---- Export ----

const sheets = {
  people: (r) => [nameOf(r.p), r.p.emails.join(" "), r.p.names.join(" "), r.what, placeOf(r), new Date(r.at).toISOString(), r.p.uploads, r.p.shareOpens, r.p.places.join("; ")],
  activity: (r) => [r.who, r.times > 1 ? `${r.what} ×${r.times}` : r.what, r.where, new Date(r.at).toISOString(), r.on, r.e.e, r.of, r.e.t, r.e.f, r.e.m, r.e.n || "", r.e.b || ""],
  blocked: (g) => [g.who, g.covers, g.reason, new Date(g.at).toISOString()],
};
const COLUMNS = { people: ["Who", "Email", "Names", "What", "Where", "When", "Files sent", "Views", "Places"], activity: ["Who", "What", "Where", "When", "Device", "Email", "Kind", "Type", "File", "Message", "Count", "Bytes"], blocked: ["Who", "Blocked by", "Reason", "Since"] };

$("people-csv").addEventListener("click", () => saveCsv(on, csv(COLUMNS[on], rowsOf(on).map(sheets[on]))));

const tab = tabs($("people-tabs"), (name) => {
  on = name;
  paint();
});
$("people-chips").addEventListener("click", (event) => {
  const chip = event.target.closest("[data-chip]");
  if (!chip) return;
  if (on === "activity") tools.chip = chip.dataset.chip;
  else view = chip.dataset.chip;
  paint();
});
$("people-sort").addEventListener("change", (event) => {
  sort = event.target.value;
  paint();
});
wireTools(() => {
  paint();
  reach().then(paint);
}, () => loadGuests(true).then(reach).then(paint));
$("people-q").addEventListener("input", (event) => {
  q = event.target.value;
  paint();
});
$("people-retry").addEventListener("click", () => {
  guests.failed = false;
  paint();
  loadGuests(true).then(paint);
});
