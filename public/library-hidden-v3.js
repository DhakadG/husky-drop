// Keeping folders and photos out of the timeline: the button on a folder, the
// action for chosen photos, and the page with all of it.
import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { address, count, filesOf } from "./library-data-v3.js";
import { button, drawNotes, indexFailed } from "./library-found-v3.js";
import { hider, NO_RULES, ruleFor, shoots, totals } from "./library-hidden-data-v3.js";
import { index, setRules } from "./library-index-v3.js";
import { bones } from "./library-view-v3.js";
import { toast } from "./v3-feedback.js";

const rules = () => index.status.hidden || NO_RULES;
const nameOf = (id) => index.sure?.byId.get(id)?.name || "This folder";

// ---- Saving ----

const save = (body) => api("/api/library/hidden", "POST", body).then(setRules);
const failed = (error) => toast(`That was not saved: ${error.message}.`, { kind: "error" });

async function setFolder(id, as) {
  const was = rules().folders[id] || "";
  if (was === as) return;
  try {
    await save({ folders: [id], as });
    const out = hider(index.sure?.byId || new Map(), rules()).folder(id);
    toast(`${nameOf(id)} is ${out ? "kept out of" : "in"} the timeline`, { action: "Undo", onAction: () => save({ folders: [id], as: was }).catch(failed) });
  } catch (error) {
    failed(error);
  }
}

export const areHidden = (files) => files.length > 0 && files.every((f) => f.hid);

// A photo that only its folder keeps out needs a rule of its own to show.
export async function hidePhotos(files, yes, onDone) {
  const all = filesOf(files);
  const byId = index.sure?.byId || new Map();
  const { folder } = hider(byId, rules());
  const ids = (out) => all.filter((f) => !!folder(f.in) === out).map((f) => f.id);
  const jobs = [[ids(yes), ""], [ids(!yes), yes ? "hide" : "show"]].filter(([list]) => list.length);
  const before = Map.groupBy(all.map((f) => f.id), (id) => rules().files[id] || "");
  try {
    await jobs.reduce((done, [list, as]) => done.then(() => save({ files: list, as })), Promise.resolve());
    onDone();
    const undo = () => [...before].reduce((done, [as, list]) => done.then(() => save({ files: list, as })), Promise.resolve()).catch(failed);
    toast(`${count(files.length, "photo")} ${yes ? "kept out of" : "back in"} the timeline`, { action: "Undo", onAction: undo });
  } catch (error) {
    failed(error);
  }
}

// ---- The button on a folder's page ----

let here = null; // the folder on the page
export function folderButton(head) {
  here = head;
  $("keep-out").hidden = $("to-photos").hidden = !head || !index.sure;
  if ($("keep-out").hidden) return;
  const by = hider(index.sure.byId, rules()).folder(head.id);
  $("to-photos").href = `${address("photos")}?group=${head.id}`;
  const own = rules().folders[head.id] || "";
  $("keep-out").classList.toggle("is-on", !!by);
  $("keep-out").replaceChildren(i3(by ? "eye-off" : "images"), h("span", "", by ? "Not in timeline" : "In timeline"));
  const pick = (as, icon, text, on) => {
    const b = button("c-menu__item", () => {
      $("keep-out-menu").hidePopover();
      setFolder(here.id, as);
    }, i3(on ? "check" : icon), h("span", "", text));
    b.setAttribute("role", "menuitemradio");
    b.setAttribute("aria-checked", String(on));
    return b;
  };
  const above = by && by !== head.id ? [h("p", "t-caption b3-menu-note", `Kept out by ${nameOf(by)}`)] : [];
  $("keep-out-menu").replaceChildren(...above,
    pick(ruleFor(index.sure.byId, rules(), head.id, true), "images", "Show in the timeline", !by),
    pick("all", "eye-off", "Keep out, with all subfolders", by === head.id && own === "all"),
    pick("only", "folder", "Keep out only what is right here", own === "only"));
}

// ---- The page ----

const DAY = { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" };
const link = (f) => {
  const a = Object.assign(h("a", "t-label", f.name), { href: address(f.id) });
  a.dataset.go = "";
  return a;
};

function toggle(f, on) {
  const input = Object.assign(h("input", ""), { type: "checkbox", checked: on });
  input.setAttribute("role", "switch");
  input.setAttribute("aria-label", `${f.name} in the timeline`);
  input.addEventListener("change", () => setFolder(f.id, ruleFor(index.sure.byId, rules(), f.id, input.checked)));
  return h("label", "c-switch", input, h("span", "c-switch-track"));
}

function line({ n, out }) {
  return `${count(n, "file")}${out && out < n ? ` · ${out.toLocaleString("en")} kept out` : ""}`;
}

function branch(f, tree, view) {
  const on = !tree.rule.folder(f.id);
  const kids = tree.below.get(f.id) || [];
  const open = view.open.has(f.id);
  const more = kids.length ? button("c-icon-button", () => {
    if (!view.open.delete(f.id)) view.open.add(f.id);
    view.redraw();
  }, i3(open ? "chevron-down" : "chevron-right")) : h("span", "b3-tree-gap");
  if (kids.length) {
    more.setAttribute("aria-expanded", String(open));
    more.setAttribute("aria-label", `Subfolders of ${f.name}`);
  }
  const row = h("div", `b3-tree-row${on ? "" : " is-out"}`, more, i3(on ? "folder" : "eye-off"), h("span", "b3-file-text", link(f), h("span", "t-caption", line(tree.sums.get(f.id)))), toggle(f, on));
  return h("li", "", row, ...(open ? [h("ul", "", ...kids.map((k) => branch(k, tree, view)))] : []));
}

function suggestion(f, sums) {
  const s = sums.get(f.id);
  const [from, to] = [s.from, s.to].map((at) => new Date(at).toLocaleDateString("en-GB", DAY));
  const words = `${count(s.n, "file")}, ${Math.round((100 * s.raw) / s.n)}% RAW · ${from === to ? from : `${from} – ${to}`}`;
  return h("li", "", h("div", "b3-tree-row", i3("camera"), h("span", "b3-file-text", link(f), h("span", "t-caption", words)),
    button("c-button is-ghost is-s", () => setFolder(f.id, "show"), "It’s mine"), button("c-button is-secondary is-s", () => setFolder(f.id, "all"), i3("eye-off"), "Keep out")));
}

const section = (title, text, ...rows) => h("section", "b3-dupe b3-tree", h("div", "", h("h2", "t-label", title), h("p", "t-caption", text)), h("ul", "", ...rows));

let memo = {};
function treeNow() {
  if (memo.data === index.sure) return memo;
  const sums = totals(index.sure);
  const full = index.sure.folders.filter((f) => sums.get(f.id)).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  const known = new Set(full.map((f) => f.id));
  const below = Map.groupBy(full, (f) => (known.has(f.in) ? f.in : ""));
  return (memo = { data: index.sure, sums, below, rule: hider(index.sure.byId, rules()), guesses: shoots(index.sure, sums, rules()) });
}

export function drawHidden(view, redraw) {
  view.redraw = redraw;
  $("title").textContent = "Timeline folders";
  $("bones").hidden = $("chips").hidden = true;
  $("dupes").hidden = false;
  $("dupes").replaceChildren();
  $("stage").replaceChildren();
  drawNotes();
  if (!index.sure && index.error) return indexFailed();
  if (!index.sure) {
    $("sum").textContent = "Reading the list of your folders";
    bones(false);
    $("bones").hidden = false;
    return;
  }
  const tree = treeNow();
  const top = tree.below.get("") || [];
  view.open ||= new Set(top.length < 4 ? top.map((f) => f.id) : []);
  const out = index.sure.all.filter((f) => f.hid).length;
  const single = Object.entries(rules().files).filter(([, as]) => as === "hide").map(([id]) => id);
  $("sum").textContent = out ? `${count(out, "file")} kept out. They stay in Drive, in Folders and in search.` : "Everything is in the timeline. What you switch off here stays in Drive, in Folders and in search.";
  const parts = [];
  if (tree.guesses.length) parts.push(section("These look like a shoot", "Many photos, a good part of them RAW, all within three days. Nothing is kept out until you say so.", ...tree.guesses.slice(0, 8).map((f) => suggestion(f, tree.sums))));
  if (single.length) parts.push(h("div", "b3-acts", h("span", "t-body-small", `${count(single.length, "single file")} kept out on their own`), button("c-button is-secondary is-s", () => save({ files: single.slice(0, 2000), as: "" }).catch(failed), "Show them again")));
  parts.push(section("Your folders", "A folder that is off keeps its subfolders out too, unless you switch one on. New files follow their folder.", ...top.map((f) => branch(f, tree, view))));
  $("dupes").replaceChildren(...parts);
}
