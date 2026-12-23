import { actions, ask, copyBox, linkItems, linkUrl, moreButton } from "./admin-actions-v3.js";
import { api } from "./admin-api-v3.js";
import { ago, failedFiles, linkStatus, named, people } from "./admin-data-v3.js";
import { limits } from "./admin-lists-data-v3.js";
import { $, draw, h, i3, tabs } from "./admin-dom-v3.js";
import { dropForm } from "./admin-form-v3.js";
import { initials } from "./admin-data-v3.js";
import { toast } from "./v3-feedback.js";

// One drop (/admin/links/<slug>?ui=3): facts, totals, who sent what, and the
// upload sessions.

const KEPT = 200; // the server keeps this many of the newest files per drop
const SHOWN = 50; // files listed per person before "Show all"
const view = { q: "", sort: "new", sesQ: "", sesType: "" };
const opened = new Set(); // people and sessions left open, and lists shown in full
let state = null;
let act = null;
let go = null;
let redraw = null;
let slug = "";
let data = null; // { uploads, active }
let sessions = null; // every event, for the failed count
let listed = null; // what the Sessions tab shows
let missing = false;
let failed = false;

// A drop made a moment ago may not be in the overview yet, so its own record stands in.
const link = () => state.overview?.links.find((l) => l.slug === slug) || data?.link;
const date = (at) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: new Date(at).getFullYear() === new Date().getFullYear() ? undefined : "numeric" });
const clock = (at) => new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;

// ---- Loading ----

const sessionPath = (type = "", file = "") => `/api/admin/upload-sessions/${encodeURIComponent(slug)}?${new URLSearchParams({ type, file })}`;

export async function loadDrop(fresh = false) {
  const mine = slug;
  const [detail, all] = await Promise.allSettled([api(`/api/admin/link/${encodeURIComponent(mine)}${fresh ? "?fresh=1" : ""}`), api(sessionPath())]);
  if (mine !== slug) return; // moved on to another drop meanwhile
  missing = detail.reason?.status === 404;
  failed = detail.status === "rejected" && !missing;
  if (detail.value) data = detail.value;
  if (all.value) sessions = all.value.sessions;
  const filtered = view.sesQ || view.sesType;
  if (!filtered) listed = sessions;
  redraw();
  if (filtered) await searchSessions(true);
}

async function searchSessions(quiet = false) {
  const mine = JSON.stringify([slug, view]);
  const found = await api(sessionPath(view.sesType, view.sesQ.trim())).catch(() => null);
  if (mine !== JSON.stringify([slug, view])) return;
  if (!found) return quiet || toast("Couldn’t load the sessions. Try again.", { kind: "error" });
  listed = found.sessions;
  redraw();
}

export function openDrop(nextState, nextSlug, nextRedraw, nextGo) {
  state = nextState;
  redraw = nextRedraw;
  go = nextGo;
  act ??= actions(state, redraw);
  if (nextSlug === slug) return;
  slug = nextSlug;
  loadDrop().catch(() => {});
}

export function leaveDrop() {
  slug = "";
  data = sessions = listed = null;
  missing = failed = false;
  opened.clear();
  for (const id of ["up-list", "ses-list"]) draw($(id), null, () => []); // or the next drop opens on this one's rows
  Object.assign(view, { q: "", sort: "new", sesQ: "", sesType: "" });
  for (const id of ["up-q", "ses-q", "ses-type"]) $(id).value = "";
  $("up-sort").value = "new";
  tab("uploads");
}

// ---- Top of the page ----

function button(cls, icon, text, run) {
  const el = h("button", `c-button ${cls} is-s`, i3(icon), text);
  el.type = "button";
  el.dataset.k = icon;
  el.addEventListener("click", run);
  return el;
}

async function removeDrop() {
  if (await act.remove([link()])) go("/admin/links");
}

async function sync() {
  toast("Reading the Drive folder…", { kind: "info" });
  await loadDrop(true);
  const read = !failed && data?.synced;
  toast(read ? "Up to date with Drive" : "Couldn’t read the folder. Try again.", { kind: read ? "done" : "error" });
}

function topButtons(l) {
  const preview = h("a", "c-button is-secondary is-s a3-wide", i3("external"), "Preview");
  Object.assign(preview, { href: `/d/${encodeURIComponent(slug)}?ui=3`, target: "_blank", rel: "noopener" });
  // An ended drop takes no files, so there is nothing to pause.
  const pause = l.state === "expired" ? "" : l.disabled ? button("is-secondary a3-wide", "play", "Resume", () => act.resume([link()])) : button("is-secondary a3-wide", "pause", "Pause", () => act.pause([link()]));
  const more = moreButton("More actions", () => linkItems(link(), act, {
    first: [["external", "Preview", `${linkUrl(slug)}?ui=3`]],
    middle: [["refresh", "Sync from Drive", () => sync().catch(() => {})], ["settings", "Settings", () => tab("settings", true)]],
    remove: () => removeDrop().catch(() => {}),
  }));
  more.dataset.k = "more";
  return l.archived ? [preview, more] : [preview, pause, more];
}

// Drive was away when the drop was made. The first upload makes the folder too; this is for not waiting.
async function makeFolder(event) {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const made = await api(`/api/admin/links/${encodeURIComponent(slug)}/folder`, "POST");
    Object.assign(link(), made, { folderPending: false });
    toast("The folder is in your Drive");
    redraw();
  } catch (error) {
    toast(error.message, { kind: "error" });
  }
  button.disabled = false;
}

function facts(l) {
  const status = linkStatus(l);
  const fact = (icon, text) => h("span", "a3-fact t-caption", i3(icon), h("span", "", text));
  const closes = !l.expiresAt ? "No closing date" : `${l.expiresAt < Date.now() ? "Closed" : "Closes"} ${date(l.expiresAt)}`;
  const access = [l.requireAuth && "Google sign-in", l.hasPin && "Password"].filter(Boolean).join(" and ") || "Anyone with the link";
  let folder = fact("drive", l.folderName || "Drive folder");
  if (l.folderId) {
    const a = h("a", folder.className, ...folder.childNodes);
    Object.assign(a, { href: `https://drive.google.com/drive/folders/${encodeURIComponent(l.folderId)}`, target: "_blank", rel: "noopener" });
    folder = a;
  } else {
    folder = h("button", folder.className, i3("folder-plus"), h("span", "", "No folder yet. Make it now"));
    folder.type = "button";
    folder.dataset.k = "folder";
    folder.addEventListener("click", makeFolder);
  }
  return [
    h("span", `c-status is-${status.group} t-caption`, status.text),
    copyBox(linkUrl(slug)),
    h("div", "a3-fact-list", fact("clock", closes), fact(l.hasPin || l.requireAuth ? "lock" : "globe", access), folder),
  ];
}

const limit = (x) => h("li", "", h("span", "", x.name), Object.assign(h("progress", "j3-bar"), { max: 1, value: x.part, ariaLabel: x.name }), h("span", "num", x.text));

const stat = (label, value, note = "", cls = "") => h("div", `c-kpi-tile ${cls}`.trim(), h("p", "c-kpi-tile-label", label), h("p", "c-kpi-tile-value", value), ...(note ? [h("p", "a3-stat-note t-caption", note)] : []));

function stats(l, wrong) {
  const senders = new Set((data?.uploads || []).map((u) => u.u.toLowerCase())).size;
  return [
    stat("Files", l.stats.files.toLocaleString()),
    stat("Size", fmtBytes(l.stats.bytes)),
    stat("Opens", l.stats.opens.toLocaleString()),
    stat("Upload visits", l.stats.sessions.toLocaleString()),
    stat("People", data ? `${senders}${data.uploads.length >= KEPT ? "+" : ""}` : "–"),
    stat("Failed", sessions && data ? String(wrong.length) : "–", "", wrong.length ? "is-wrong" : ""),
  ];
}

// ---- Uploads ----

// The server asks Drive for each thumbnail address, so only rows on screen ask.
const thumbs = new Map();
const thumb = (id) => {
  if (!thumbs.has(id)) thumbs.set(id, api(`/api/admin/thumb/${encodeURIComponent(id)}`).then((m) => m.thumbnailLink || "", () => ""));
  return thumbs.get(id);
};
const seen = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) {
    if (!isIntersecting) continue;
    seen.unobserve(target);
    for (const cell of target.children) {
      thumb(cell.dataset.file).then((src) => {
        if (!/^(https:|\/)/.test(src)) return cell.remove();
        const img = h("img");
        Object.assign(img, { alt: "", referrerPolicy: "no-referrer", src });
        img.addEventListener("error", () => cell.remove());
        return cell.append(img);
      }).catch(() => {});
    }
  }
});

function thumbStrip(files) {
  const strip = h("span", "a3-thumbs");
  strip.append(...files.filter((u) => u.f && /^(image|video)\//.test(u.m || "")).slice(0, 4).map((u) => {
    const cell = h("i");
    cell.dataset.file = u.f;
    return cell;
  }));
  if (strip.childElementCount) seen.observe(strip);
  return strip;
}

async function removeFile(u) {
  const sure = await ask({ title: `Move “${u.n}” to the Drive trash?`, body: "It leaves this drop. You can get it back from the trash in Drive for 30 days.", ok: "Move to trash" });
  if (!sure) return;
  try {
    await api(`/api/admin/uploads/${encodeURIComponent(slug)}/${encodeURIComponent(u.f)}`, "DELETE");
    toast("Moved to the Drive trash");
    await loadDrop();
  } catch {
    toast(`Couldn’t remove ${u.n}. Try again.`, { kind: "error" });
  }
}

function fileRow(u) {
  const name = h(u.f ? "a" : "span", "a3-file-name", u.n);
  if (u.f) Object.assign(name, { href: `https://drive.google.com/file/d/${encodeURIComponent(u.f)}/view`, target: "_blank", rel: "noopener" });
  const li = h("li", "", name, h("span", "num", fmtBytes(u.s)), h("time", "", clock(u.at)));
  if (u.f) {
    const bin = h("button", "c-icon-button", i3("trash"));
    bin.type = "button";
    bin.setAttribute("aria-label", `Move ${u.n} to the Drive trash`);
    bin.addEventListener("click", () => removeFile(u).catch(() => {}));
    li.append(bin);
  }
  return li;
}

// A row that opens. What is open stays open when the list is drawn again.
function fold(key, open, summary, body) {
  const el = h("details", "a3-fold", summary);
  summary.dataset.k = key;
  const build = () => el.childElementCount === 1 && el.append(...body());
  el.open = open || opened.has(key);
  if (el.open) build();
  el.addEventListener("toggle", () => {
    if (el.open) opened.add(key);
    else opened.delete(key);
    if (el.open) build();
  });
  return el;
}

const failedPill = (n) => h("span", "a3-pill is-bad t-caption", i3("alert"), `${n} failed`);

// How much of everything here one guest sent. Not shown when it is all of it.
function partOf(bytes) {
  const all = data.uploads.reduce((n, u) => n + (u.s || 0), 0);
  return bytes && bytes < all ? ` · ${Math.max(1, Math.round((100 * bytes) / all))}%` : "";
}

function person(p) {
  const key = `who-${p.name}`;
  const chips = [];
  if (p.live) chips.push(h("span", "c-status is-live t-caption", `${p.live.done} of ${p.live.count}`));
  if (p.failed.length) chips.push(failedPill(p.failed.length));
  const summary = h("summary", "", h("span", "c-avatar", initials(p.name)),
    h("span", "a3-who", h("b", "t-label", p.name), h("span", `t-body-small${p.failed.length ? " is-bad" : ""}`, `${plural(p.files.length, "file")} · ${fmtBytes(p.bytes)}${partOf(p.bytes)}`)),
    thumbStrip(p.files), ...chips, i3("chevron-down"));
  return fold(key, !!view.q.trim(), summary, () => {
    const list = h("ul", "a3-files");
    const wrong = p.failed.map((f) => h("li", "is-bad", h("span", "a3-file-name", f.name), h("span", "", f.why || "Didn’t arrive")));
    const all = opened.has(`all-${key}`) ? p.files : p.files.slice(0, SHOWN);
    list.append(...wrong, ...all.map(fileRow));
    if (all.length === p.files.length) return [list];
    const more = h("button", "c-button is-secondary is-s", `Show all ${p.files.length}`);
    more.type = "button";
    more.addEventListener("click", () => {
      opened.add(`all-${key}`);
      list.append(...p.files.slice(SHOWN).map(fileRow));
      more.remove();
    });
    return [list, more];
  });
}

function uploads(l, live, wrong) {
  if (!data) return;
  const rows = people(data.uploads, live, wrong, view);
  $("up-tools").hidden = data.uploads.length < 9;
  const note = data.uploads.length >= KEPT ? `The newest ${KEPT} files are listed here. All of them are in Drive.` : "";
  $("up-note").textContent = note;
  const empty = view.q.trim() ? `Nothing matches “${view.q.trim()}”.` : l.stats.files ? "The list of files is not here any more. Choose Sync from Drive in the menu above to bring it back." : "No files yet. Files show here as soon as a guest sends them.";
  // Progress ticks must not rebuild every row: only what the rows show counts.
  const key = rows.map((r) => ({ ...r, live: r.live && [r.live.done, r.live.count] }));
  draw($("up-list"), [slug, key, view.q], () => (rows.length ? rows.map(person) : [h("p", "a3-empty a3-pad t-body-small", empty)]));
}

// ---- Sessions ----

const EVENT = (e) => [e.t.replaceAll("_", " "), e.name, e.data?.status && `HTTP ${e.data.status}`, e.data?.message, e.data?.percent != null && `${e.data.percent}%`, e.data?.retry && `retry ${e.data.retry}`].filter(Boolean).join(" · ");
const tone = (t) => (/error|fail/.test(t) ? "is-bad" : /retry|offline|stall|skipped/.test(t) ? "is-warn" : "");

function session(x) {
  const summary = h("summary", "", h("span", "c-avatar", initials(x.viewer || "anonymous")),
    h("span", "a3-who", h("b", "t-label", x.viewer || "anonymous"), h("span", "t-body-small", `${clock(x.startedAt || x.lastAt)} · ${plural(x.files, "file")}`)),
    ...(x.errors ? [h("span", "a3-pill is-bad t-caption", plural(x.errors, "problem"))] : []), h("span", "a3-wide t-caption", plural(x.events.length, "event")), i3("chevron-down"));
  return fold(`ses-${x.sessionId}`, false, summary, () => [h("ul", "a3-files", ...x.events.map((e) => h("li", tone(e.t), h("span", "a3-file-name", EVENT(e)), h("time", "", clock(e.at)))))]);
}

// An upload whose guest is gone stays in the live list until it times out.
function stuck(x) {
  const close = h("button", "c-button is-secondary is-s", "Take off the live list");
  close.type = "button";
  close.addEventListener("click", async () => {
    close.disabled = true;
    try {
      await api("/api/admin/live/close", "POST", { id: x.id, slug });
      state.live = state.live.filter((s) => s.id !== x.id);
      redraw();
    } catch {
      close.disabled = false;
      toast("Couldn’t take it off the list. Try again.", { kind: "error" });
    }
  });
  return h("div", "a3-stuck", h("span", "c-avatar", initials(x.uploader)), h("span", "a3-who", h("b", "t-label", x.uploader), h("span", "t-body-small", `${x.done} of ${x.count} files · last update ${ago(x.lastSeen)}`)), close);
}

function sessionList(live) {
  if (!listed) return;
  const old = view.sesQ || view.sesType ? [] : live.filter((x) => x.state !== "uploading");
  const empty = view.sesQ || view.sesType ? "Nothing matches." : "No upload sessions yet.";
  const rows = named(listed, data?.uploads || [], live);
  draw($("ses-list"), [old.map((x) => [x.id, ago(x.lastSeen)]), rows], () => (old.length + rows.length ? [...old.map(stuck), ...rows.map(session)] : [h("p", "a3-empty a3-pad t-body-small", empty)]));
}

// ---- Page ----

function gone() {
  const back = h("a", "c-button is-secondary", "All drops");
  back.href = "/admin/links?ui=3";
  return [h("span", "a3-first-icon", i3("search")), h("h2", "t-heading", "This drop doesn’t exist"), h("p", "t-body-small", "It may have been deleted, or the address has a typo."), back];
}

function retry() {
  const again = h("button", "c-notice__action", "Try again");
  again.type = "button";
  again.addEventListener("click", () => loadDrop().catch(() => {}));
  return h("div", "c-notice is-err", i3("alert", "c-notice__icon"), h("span", "c-notice__text", "Couldn’t load the uploads."), again);
}

export function renderDrop() {
  const l = link();
  const lost = missing || (!l && failed);
  $("drop-loading").hidden = !!l || lost;
  $("drop-none").hidden = !lost;
  $("drop-body").hidden = $("drop-acts").hidden = lost || !l;
  if (lost || !l) {
    $("drop-title").textContent = "Drop";
    return lost && draw($("drop-none"), [slug, missing], () => (missing ? gone() : [retry()]));
  }
  document.title = `${l.label} · Arukura`;
  $("drop-title").textContent = l.label;
  const live = state.live.filter((s) => s.slug === slug);
  const wrong = failedFiles(sessions || [], data?.uploads || [], live);
  draw($("drop-acts"), [slug, l.disabled, l.archived], () => topButtons(l));
  draw($("drop-facts"), [slug, l.state, l.expiresAt, l.hasPin, l.requireAuth, l.folderId, l.folderName, l.folderPending], () => facts(l));
  const why = l.disabled && l.disabledReason && l.disabledReason !== "paused by admin" ? `Paused: ${l.disabledReason}` : "";
  draw($("drop-notice"), [why, failed], () => [...(why ? [h("div", "c-notice is-warn", i3("alert", "c-notice__icon"), h("span", "c-notice__text", why))] : []), ...(failed ? [retry()] : [])]);
  draw($("drop-limits"), limits(l), () => limits(l).map(limit));
  draw($("drop-stats"), [l.stats, l.settings, data?.uploads.length, sessions && wrong.length], () => stats(l, wrong));
  $("drop-files").textContent = l.stats.files.toLocaleString();
  uploads(l, live.filter((x) => x.state === "uploading"), wrong);
  sessionList(live);
}

const owner = () => state.overview?.ownerName || "";
function settings() {
  const of = slug;
  dropForm.mount($("panel-settings"), { link: link(), owner, saved: (answer) => {
    const row = state.overview?.links.find((l) => l.slug === of) || (of === slug && link());
    if (row) Object.assign(row, answer);
    if (of === slug) settings();
    redraw();
    toast("Saved");
  } });
}

const tab = tabs($("drop-tabs"), (name) => name === "settings" && settings());

$("up-q").addEventListener("input", (event) => {
  view.q = event.target.value;
  redraw?.();
});
$("up-sort").addEventListener("change", (event) => {
  view.sort = event.target.value;
  redraw?.();
});
let typing = 0;
$("ses-q").addEventListener("input", (event) => {
  view.sesQ = event.target.value;
  clearTimeout(typing);
  typing = setTimeout(() => searchSessions().catch(() => {}), 300);
});
$("ses-type").addEventListener("change", (event) => {
  view.sesType = event.target.value;
  searchSessions().catch(() => {});
});
