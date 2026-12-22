// The Duplicates page: groups of copies, one group side by side, and the trash.
import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { clock, count, isVideo, thumb } from "./library-data-v3.js";
import { arrange, duplicates, freeable } from "./library-duplicates-data-v3.js";
import { button, drawNotes, indexFailed, stage } from "./library-found-v3.js";
import { hide, index, readTagsAgain } from "./library-index-v3.js";
import { putBack } from "./library-select-v3.js";
import { bones } from "./library-view-v3.js";
import { confirmDialog, toast } from "./v3-feedback.js";

const AT_ONCE = 4; // as in src/library-duplicates.js
const GROUPS_AT_ONCE = 40;
const chosen = { sort: "size", type: "" };
const keepers = new Map(); // group -> the copy the owner chose to keep
let apart = null; // groups that are no duplicates; null until they were read
let memo = {};
let redraw = () => {};
let moving = false;

function groupsNow() {
  if (memo.data !== index.data || memo.apart !== apart) memo = { data: index.data, apart, groups: duplicates(index.data, apart || new Set(), keepers) };
  return memo.groups;
}
const fresh = () => {
  memo = {};
  redraw();
};

// Told of each change of the index: the number in the rail.
export function countDuplicates() {
  if (!index.data) return;
  if (!apart) return readApart().catch(console.error);
  const n = freeable(groupsNow()).groups.length;
  $("dupes-count").hidden = !n;
  $("dupes-count").textContent = n.toLocaleString("en");
}

async function readApart() {
  if (readApart.asked) return;
  readApart.asked = true;
  const { keys } = await api("/api/library/duplicates").catch((error) => {
    console.warn("The groups that were set apart did not load.", error.message);
    return { keys: [] };
  });
  apart = new Set(keys);
  countDuplicates();
  redraw();
}

async function setApart(group, yes) {
  try {
    const { keys } = await api("/api/library/duplicates", "POST", { key: group.key, apart: yes });
    apart = new Set(keys);
    countDuplicates();
    fresh();
    if (yes) toast(`${group.name} is not listed any more`, { action: "Undo", onAction: () => setApart(group, false) });
  } catch (error) {
    toast(`That was not saved: ${error.message}.`, { kind: "error" });
  }
}

// ---- To the trash: one group after the other ----

async function trashGroups(jobs, done = [], stayed = 0) {
  if (!jobs.length) return { done, stayed };
  const [{ keep, ids }, ...rest] = jobs;
  $("sum").textContent = `Moving copies to the Drive trash. ${rest.length + 1} to go.`;
  const r = await api("/api/library/duplicates/trash", "POST", { keep, ids }).catch((error) => {
    console.warn("A group of copies stayed.", error.message);
    return { done: [], failed: ids };
  });
  return trashGroups(rest, [...done, ...r.done], stayed + r.failed.length);
}

async function trashExtra(groups) {
  const jobs = groups.flatMap(({ keep, extra }) => Array.from({ length: Math.ceil(extra.length / AT_ONCE) }, (_, i) => ({ keep: keep.id, ids: extra.slice(i * AT_ONCE, (i + 1) * AT_ONCE).map((f) => f.id) })));
  const n = groups.reduce((sum, g) => sum + g.extra.length, 0);
  if (moving || !n) return;
  $("trash-title").textContent = `Move ${count(n, "copy", "copies")} to the Drive trash?`;
  $("trash-body").textContent = "One copy of each file stays. Albums that show a trashed copy switch to the one that stays; other shared folders lose it. Google Drive deletes trash for good after 30 days.";
  if (!(await confirmDialog($("trash-box")))) return;
  moving = true;
  redraw();
  const { done, stayed } = await trashGroups(jobs);
  moving = false;
  hide(done, true);
  countDuplicates();
  fresh();
  if (done.length) readTagsAgain().catch(console.error); // the kept copies took them over
  if (stayed) toast(`${count(stayed, "copy", "copies")} stayed. They changed, or Google Drive did not move them.`, { kind: "error", ms: 10_000 });
  if (done.length) toast(`${count(done.length, "copy", "copies")} moved to Drive trash`, { kind: "undo", onAction: () => putBack(done), ms: 8000 });
}

// ---- Drawing ----

const added = (f) => (f.added ? `Added ${new Date(f.added).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}` : "");
const label = (kind, icon, text) => h("span", `b3-dupe-label is-${kind} t-caption`, i3(icon), text);
function role(group, f) {
  if (!group.keep) return label("other", "image", "Different file");
  if (!f.mine) return label("other", "lock", "Can’t trash");
  if (f !== group.keep) return label("trash", "trash", "Trash");
  return label("keep", "check", f === group.copies[0] ? "Keep (oldest)" : "Keep");
}

function picture(f) {
  const box = h("span", "b3-dupe-picture", f.thumb || f.pic ? Object.assign(h("img"), { src: thumb(f), alt: "", loading: "lazy" }) : i3(isVideo(f) ? "video" : "image"));
  if (f.dur) box.append(h("span", "c-photo-tile-badge", i3("play"), clock(f.dur)));
  return box;
}

const trashButton = (group) => Object.assign(button("c-button is-secondary is-s", () => trashExtra([group]), i3("trash"), `Trash ${count(group.extra.length, "copy", "copies")}`), { disabled: moving });
const apartButton = (group, text) => button("c-button is-secondary is-s", () => setApart(group, true), text);

function card(group) {
  const others = [...new Set(group.copies.map((f) => f.owner).filter(Boolean))];
  const line = group.keep ? `${count(group.copies.length, "copy", "copies")} · ${group.extra.length ? `${fmtBytes(group.size)} each` : `one belongs to ${others[0]}`}` : "Same name and size, different checksum";
  const name = group.keep ? Object.assign(h("a", "", group.name), { href: `/library/duplicates?group=${encodeURIComponent(group.key)}` }) : h("span", "", group.name);
  if (group.keep) name.dataset.go = "";
  const act = group.extra.length ? trashButton(group) : group.keep ? apartButton(group, "Keep both") : apartButton(group, "Not duplicates");
  const el = h("section", "b3-dupe", h("header", "", h("div", "", h("h2", "t-label", name), h("p", "t-caption", line)), act), h("ul", "", ...group.copies.map((f) => h("li", "", picture(f), h("span", "t-caption", f.place), role(group, f)))));
  if (others.length) el.append(h("p", "c-notice is-neutral t-body-small", i3("lock", "c-notice__icon"), h("span", "c-notice__text", `You can only trash files you own. To remove the copy of ${others.join(" and ")}, ask them.`)));
  return el;
}

function side(group, f) {
  const keeping = f === group.keep;
  const choose = button(`c-button ${keeping ? "is-subtle" : "is-secondary"} is-s`, () => {
    keepers.set(group.key, f.id);
    fresh();
  }, ...(keeping ? [i3("check"), "Keeping"] : ["Keep this"]));
  choose.setAttribute("aria-pressed", String(keeping));
  choose.disabled = moving;
  const open = Object.assign(h("a", "", picture(f)), { href: f.link || `https://drive.google.com/file/d/${encodeURIComponent(f.id)}/view`, target: "_blank", rel: "noopener" });
  open.setAttribute("aria-label", `Open ${f.name} from ${f.place} in Google Drive`);
  return h("li", "b3-dupe", open, h("span", "t-label", f.place), h("span", "t-caption", [added(f), f.owner && `by ${f.owner}`, fmtBytes(f.size)].filter(Boolean).join(" · ")), f.mine ? choose : role(group, f));
}

function drawSides(group) {
  $("sum").textContent = `${group.name} · ${count(group.copies.length, "copy", "copies")}`;
  const back = Object.assign(h("a", "c-button is-ghost is-s", i3("arrow-left"), "All duplicates"), { href: "/library/duplicates" });
  back.dataset.go = "";
  $("dupes").replaceChildren(
    h("div", "b3-acts", back, ...(group.extra.length ? [trashButton(group)] : []), apartButton(group, "Keep all copies")),
    h("ul", "b3-sides", ...group.copies.map((f) => side(group, f))),
    h("p", "t-caption", "Same checksum: the bytes are identical. Albums that show a trashed copy switch to the kept one."),
  );
}

function drawKinds() {
  const chip = (icon, text, pressed, act) => {
    const b = button(`c-filter-chip ${pressed ? "is-on" : ""}`, act, i3(icon), h("span", "", text));
    if (pressed !== null) b.setAttribute("aria-pressed", String(pressed));
    return b;
  };
  const type = (value) => () => {
    chosen.type = chosen.type === value ? "" : value;
    redraw();
  };
  const order = () => {
    chosen.sort = chosen.sort === "size" ? "new" : "size";
    redraw();
  };
  $("chips").replaceChildren(chip("sort", chosen.sort === "size" ? "Largest first" : "Newest first", null, order), chip("image", "Photos", chosen.type === "photo", type("photo")), chip("video", "Videos", chosen.type === "video", type("video")));
  $("chips").hidden = false;
}

function drawGroups(view, groups) {
  const { groups: open, bytes } = freeable(groups);
  const shown = arrange(groups, chosen);
  const files = index.data.all.length.toLocaleString("en");
  if (!groups.length) {
    const day = new Date(index.status.live?.at || Date.now()).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
    $("sum").textContent = `Checked ${files} files on ${day}`;
    return stage("copy", "No duplicates", "Every photo and video in your Drive is there once. Arukura checks again each night.", Object.assign(h("a", "c-button is-secondary", "Back to the timeline"), { href: "/library/timeline" }));
  }
  drawKinds();
  if (!moving) $("sum").textContent = open.length ? `${count(open.length, "group")} · ${fmtBytes(bytes)} you could free · exact copies only (same Drive checksum)` : "Nothing to free";
  const now = shown.slice(0, view.groups);
  $("dupes").replaceChildren(...now.map(card));
  if (shown.length > now.length) $("dupes").append(button("c-button is-secondary", () => {
    view.groups += GROUPS_AT_ONCE;
    redraw();
  }, `Show more of ${count(shown.length, "group")}`));
  const extra = freeable(shown);
  if (extra.groups.length > 1) $("dupes").append(Object.assign(button("c-button is-danger", () => trashExtra(extra.groups), i3("trash"), `Trash all extra copies (${fmtBytes(extra.bytes)})`), { disabled: moving }));
  if (!shown.length) $("dupes").append(h("p", "t-body-small", `No ${chosen.type === "video" ? "videos" : "photos"} are there twice.`));
}

export function drawDuplicates(view, again) {
  redraw = again;
  view.groups ||= GROUPS_AT_ONCE;
  $("title").textContent = "Duplicates";
  $("bones").hidden = true;
  $("dupes").hidden = false;
  $("dupes").replaceChildren();
  $("stage").replaceChildren();
  $("chips").hidden = true;
  drawNotes();
  if (!index.data && index.error) return indexFailed();
  if (!index.data || !apart) {
    $("sum").textContent = "Comparing the checksums of your files";
    bones(false);
    $("bones").hidden = false;
    return;
  }
  const groups = groupsNow();
  const group = groups.find((g) => g.keep && g.key === view.group);
  if (group) drawSides(group);
  else drawGroups(view, groups);
}
