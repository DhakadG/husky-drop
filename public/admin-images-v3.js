import { ask } from "./admin-actions-v3.js";
import { api } from "./admin-api-v3.js";
import { $, draw, h, i3 } from "./admin-dom-v3.js";
import { pickFolder } from "./admin-folders-v3.js";
import { MOST_FOLDERS, PRESETS, SWITCHES, cfgOf, cfgOfRule, folderIdOf, impact, kinds, optionsOf, presetOf, problem } from "./admin-images-data-v3.js";
import { loadImageJobs, renderImageJobs, saveRule } from "./admin-images-jobs-v3.js";
import { TYPE_LABELS, summarize, trialCandidates } from "./admin-images-plan.js";
import { openTrial } from "./admin-images-trial-v3.js";
import { toast } from "./v3-feedback.js";

// System, Image archive (/admin/images): smaller versions of big photos.
// Choosing a folder reads its list of files, then every change shows what would happen. Nothing is written before Start.

const form = $("images-form");
const roots = new Map(); // folder id -> name
const left = new Set(); // folders inside them that are left out
let scan = null; // { rows, folders, doneSet, … }
let version = 0; // of the scan: its rows are too many to compare
let scanning = false;
let trouble = "";
let albums = null;
let rule = null; // the rule that is being changed

const cfg = () => cfgOf(new FormData(form));

// ---- Folders ----

async function look() {
  const mine = ++version;
  scan = null;
  trouble = "";
  scanning = roots.size > 0;
  renderImages();
  if (!scanning) return;
  try {
    const found = await api("/api/admin/images/scan", "POST", { folderIds: [...roots.keys()], recursive: true });
    if (mine === version) scan = { ...found, doneSet: new Set(found.doneBefore) };
  } catch (error) {
    if (mine === version) trouble = error.message || "Drive did not answer.";
  }
  if (mine !== version) return; // the folders changed meanwhile
  scanning = false;
  renderImages();
}

function add(id, name) {
  if (roots.has(id)) return toast("That folder is chosen already.", { kind: "info" });
  if (roots.size === MOST_FOLDERS) return toast(`Choose ${MOST_FOLDERS} folders at most.`, { kind: "error" });
  roots.set(id, name);
  $("images-form").classList.remove("is-adding");
  void look();
}

function drop(id) {
  roots.delete(id);
  left.clear();
  void look();
}

async function pasted(input) {
  const id = folderIdOf(input.value);
  if (!id) return toast("That is not a link to a Drive folder.", { kind: "error" });
  try {
    const { breadcrumbs } = await api(`/api/admin/drive/folders?parent=${encodeURIComponent(id)}`);
    input.value = "";
    add(id, breadcrumbs.at(-1).name);
  } catch {
    toast("Couldn’t open that folder. Check that your Drive can see it.", { kind: "error" });
  }
}

async function loadAlbums() {
  if (albums) return;
  try {
    const { shares = [], links = [] } = await api("/api/admin/images/sources");
    albums = [["Shares", "share", shares.flatMap((s) => s.folders.map((f) => ({ ...f, label: f.name === s.label ? f.name : `${s.label}: ${f.name}` })))], ["Drops", "inbox", links.map((l) => ({ ...l.folder, label: l.label }))]].filter(([, , list]) => list.length);
  } catch {
    albums = null; // the folder picker still works
  }
  $("images-album").append(...(albums || []).map(([label, icon, list]) => Object.assign(h("optgroup", "", ...list.map((f) => Object.assign(h("option", "", i3(icon), f.label), { value: f.id }))), { label })));
  $("images-album").hidden = !albums?.length;
}

const albumName = (id) => (albums || []).flatMap(([, , list]) => list).find((f) => f.id === id)?.name;

function takeOut(id, name) {
  const button = h("button", "m3-x", i3("close"));
  button.type = "button";
  button.dataset.k = `drop-${id}`;
  button.setAttribute("aria-label", `Take out ${name}`);
  button.addEventListener("click", () => drop(id));
  return button;
}
const rootRow = ([id, name]) => h("li", "", i3("folder"), h("span", "t-body-small", name), takeOut(id, name));

function treeRow(f, p) {
  const input = Object.assign(h("input"), { type: "checkbox", checked: !left.has(f.id) });
  input.dataset.k = `in-${f.id}`;
  input.setAttribute("aria-label", `Use ${f.name}`);
  input.addEventListener("change", () => {
    if (input.checked) left.delete(f.id);
    else left.add(f.id);
    renderImages();
  });
  const name = h("span", "m3-name t-body-small", i3("folder"), h("span", "", f.name));
  const out = roots.has(f.id) ? takeOut(f.id, f.name) : h("span");
  const li = h("li", "m3-tree-row", h("label", "c-checkbox a3-check", input), name, h("span", "t-caption", p.images ? `${kinds(p.types)} · ${fmtBytes(p.bytes)}` : "No photos"), h("span", "t-caption m3-pick", left.has(f.id) ? "Left out" : [p.picked && `${p.picked.toLocaleString()} to do`, p.done && `${p.done.toLocaleString()} done before`].filter(Boolean).join(" · ")), out);
  li.style.paddingLeft = `${Math.min(f.depth, 6) * 20}px`;
  return li;
}

function tree(sum) {
  if (scanning) return [h("li", "t-body-small", "Reading the list of photos. Nothing is downloaded.")];
  if (trouble) {
    const again = h("button", "c-button is-secondary is-s", i3("refresh"), h("span", "", "Try again"));
    again.type = "button";
    again.addEventListener("click", look);
    return [h("li", "t-body-small", `Couldn’t read the folders: ${trouble} `, again)];
  }
  const cap = scan.capped ? [h("li", "t-body-small m3-warn", i3("alert"), `Only the first ${scan.rows.length.toLocaleString()} photos were read. Choose smaller folders to reach the rest.`)] : [];
  return [...cap, ...scan.folders.map((f, i) => treeRow(f, sum.perFolder[i]))];
}

// ---- What will happen ----

const NOTES = {
  copy: "Originals stay where they are. The small ones go into a folder named _compressed.",
  archive: "The small ones take the place of the originals, which move to a folder named _archive.",
};

function button(cls, icon, text, run) {
  const el = h("button", `c-button ${cls}`, i3(icon), h("span", "", text));
  el.type = "button";
  el.dataset.k = text;
  el.addEventListener("click", async () => {
    el.disabled = true;
    await run();
    el.disabled = false;
  });
  return el;
}

const more = (title, rows) => h("details", "m3-more", h("summary", "t-body-small", h("span", "", title), i3("chevron-down")), h("ul", "", ...rows.map(([text, value]) => h("li", "t-caption", h("span", "", text), h("b", "", value)))));

function impactPanel(sum, c, wrong) {
  if (!sum) return [h("h2", "t-heading", "What will happen"), h("p", "t-body-small", scanning ? "Reading your folders…" : "Choose a folder, and this shows how much smaller its photos get. Nothing changes before you start.")];
  const v = impact(sum, c);
  if (wrong) return [h("h2", "t-heading", "What will happen"), h("p", "m3-warn t-body-small", i3("alert"), wrong)];
  const why = more(`${v.leftCount.toLocaleString()} left alone`, v.left.map(([text, n]) => [text, n.toLocaleString()]));
  if (!sum.files) return [h("h2", "t-heading", "Nothing to do"), h("p", "t-body-small", "No photo in these folders would get smaller with these settings."), why];
  const bar = Object.assign(h("progress", "j3-bar"), { max: 1, value: v.share });
  bar.setAttribute("aria-label", v.smaller);
  const fact = (icon, text) => h("li", "t-body-small", i3(icon), h("span", "", text));
  return [
    h("h2", "t-heading", v.title), h("p", "m3-sizes", h("span", "", fmtBytes(v.from)), i3("arrow-right"), h("b", "", `about ${fmtBytes(v.to)}`)), bar,
    h("ul", "m3-facts", fact("arrow-down-wide-narrow", v.smaller), fact("clock", v.time), fact(c.mode === "copy" ? "images" : "archive", NOTES[c.mode]), fact("drive", `Drive keeps both, so it fills by about ${fmtBytes(v.to)}.`)),
    more("By kind of file", v.types), more("The largest", v.largest),
    ...(v.leftCount ? [why] : []),
    h("div", "m3-go", button("is-primary", "play", "Start", start), button("is-secondary", "eye", "Try one photo", async () => openTrial(trialCandidates(scan, c, left), c))),
  ];
}

const checked = (c) => problem(c, [...roots.keys()], [...left]);

async function start() {
  const c = cfg();
  const n = summarize(scan, c, left).files;
  const back = c.mode === "copy" ? "Undo removes the copies again." : "Undo moves the originals back.";
  if (!(await ask({ title: `Make ${n.toLocaleString()} ${n === 1 ? "photo" : "photos"} smaller?`, body: `${NOTES[c.mode]} ${back}`, ok: "Start" }))) return;
  try {
    const { job } = await api("/api/admin/images/plan", "POST", optionsOf(c, [...roots.keys()], [...left]));
    const path = `/api/admin/images/jobs/${encodeURIComponent(job.id)}`;
    if (!job.fileCount) {
      await api(`${path}/cancel`, "POST", {});
      toast("Nothing to do: these photos are done or small already.", { kind: "info" });
    } else {
      const d = await api(`${path}/start`, "POST", { notify: c.notify });
      toast(d.dispatched ? "Started. The first photos take a minute or two." : d.reason || "Saved, but it didn’t start.", { kind: d.dispatched ? "done" : "info" });
    }
    void look(); // what is done now is no longer offered
  } catch (error) {
    toast(`Couldn’t start: ${error.message}`, { kind: "error" });
  }
  await loadImageJobs();
  $("images-jobs-title").scrollIntoView({ block: "center" });
}

// ---- Rules ----

function fill(c) {
  for (const el of form.elements) {
    const value = c[el.name];
    if (el.name === "types") el.checked = value.has(el.value);
    if (el.type === "radio" && value) el.checked = el.value === value;
    if (SWITCHES.includes(el.name)) el.checked = value;
    if (["number", "range", "text", "select-one"].includes(el.type) && value !== undefined) el.value = value;
  }
}

export function editRule(r) {
  rule = r;
  roots.clear();
  left.clear();
  for (const id of r.options.folderIds) roots.set(id, albumName(id) || "A folder in Drive");
  for (const id of r.options.excludeFolderIds || []) left.add(id);
  fill(cfgOfRule(r));
  $("rule-name").value = r.name;
  $("rule-every").value = r.every;
  $("images-rule").open = true;
  void look();
  scrollTo({ top: 0 });
}

$("rule-save").addEventListener("click", async (event) => {
  const c = cfg();
  const wrong = checked(c);
  if (wrong) return toast(wrong, { kind: "error" });
  const el = event.currentTarget;
  el.disabled = true;
  const name = $("rule-name").value.trim() || [...roots.values()].join(", ").slice(0, 80);
  if (await saveRule({ ...(rule && { id: rule.id, enabled: rule.enabled }), name, every: $("rule-every").value, options: optionsOf(c, [...roots.keys()], [...left]), notify: c.notify })) stopEditing();
  el.disabled = false;
});
function stopEditing() {
  rule = null;
  $("rule-name").value = "";
  $("images-rule").open = false;
  renderImages();
}
$("rule-stop").addEventListener("click", stopEditing);

// ---- Page ----

export function renderImages() {
  const c = cfg();
  const sum = scan && summarize(scan, c, left);
  const wrong = checked(c);
  const preset = presetOf(c);
  const key = [version, scanning, trouble, !!scan, [...left], { ...c, types: [...c.types] }];
  for (const el of form.elements.preset) {
    el.checked = el.value === preset;
    el.closest("label").querySelector("em").textContent = scan ? `About ${fmtBytes(summarize(scan, { ...c, ...PRESETS[el.value] }, left).est)}` : "";
  }
  for (const el of form.elements.types) el.nextSibling.textContent = [TYPE_LABELS[el.value], sum?.byType[el.value]?.count.toLocaleString()].filter(Boolean).join(" · ");
  $("images-own").textContent = preset ? "" : "Your own settings";
  $("images-quality").textContent = c.quality;
  $("images-speed").textContent = `${c.parallel} at a time`;
  $("images-exclude-err").textContent = c.exclude && !c.excludeRe ? "This is not a valid pattern." : "";
  $("rule-save-text").textContent = rule ? "Save changes" : "Save the rule";
  $("rule-stop").hidden = !rule;
  $("images-form").classList.toggle("has-roots", roots.size > 0);
  $("images-tree").hidden = !roots.size;
  // The list below has the folders that were read. The others stay here, so they can be taken out.
  const unread = [...roots].filter(([id]) => !scan?.folders.some((f) => f.id === id));
  $("images-roots").hidden = !unread.length;
  draw($("images-roots"), unread, () => unread.map(rootRow));
  $("images-next").hidden = !sum?.files || !!wrong;
  if (sum) $("images-next").firstChild.textContent = `${impact(sum, c).title}, about ${fmtBytes(sum.est)}`;
  if (roots.size) draw($("images-tree"), key, () => tree(sum));
  draw($("images-impact"), [key, wrong], () => impactPanel(sum, c, wrong));
  renderImageJobs(editRule);
}

export function openImages() {
  loadAlbums().catch(() => {});
  loadImageJobs().catch(() => {});
}

form.addEventListener("input", (event) => {
  if (event.target.name === "preset") fill({ ...cfg(), ...PRESETS[event.target.value] });
  if (!event.target.closest("[data-aside]")) renderImages();
});
form.addEventListener("submit", (event) => event.preventDefault());
$("images-next").lastChild.addEventListener("click", () => $("images-impact").scrollIntoView({ block: "center" }));
$("images-another").addEventListener("click", () => {
  $("images-form").classList.add("is-adding");
  $("images-pick").focus();
});
$("images-pick").addEventListener("click", async () => {
  const found = await pickFolder();
  if (found?.id) add(found.id, found.name);
});
$("images-album").addEventListener("change", (event) => {
  const id = event.target.value;
  event.target.value = "";
  if (id) add(id, albumName(id));
});
$("images-link").addEventListener("keydown", (event) => {
  if (event.key === "Enter") void pasted(event.target);
});
$("images-link").addEventListener("paste", (event) => setTimeout(() => folderIdOf(event.target.value) && pasted(event.target)));
