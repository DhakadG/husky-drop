import { ask } from "./admin-actions-v3.js";
import { api } from "./admin-api-v3.js";
import { $, draw, h, i3 } from "./admin-dom-v3.js";
import { isLive, itemRows, jobView, ruleView } from "./admin-images-data-v3.js";
import { toast } from "./v3-feedback.js";

// The jobs and the rules of the image archive.

const JOBS = "/api/admin/images/jobs";
const RULES = "/api/admin/images/rules";
const SHOWN = 200; // rows of one job's list of files
let jobs = null;
let rules = null;
let github = true;
let failed = false;
let edit = () => {};
let asked = 0;
let timer = 0;
const busy = new Map(); // job id -> what is going on with it here

const open = () => !$("images-view").hidden && document.body.dataset.screen !== "auth";

export async function loadImageJobs() {
  clearTimeout(timer);
  const mine = ++asked;
  const [found, saved] = await Promise.allSettled([api(JOBS), api(RULES)]);
  if (mine !== asked) return;
  failed = found.status === "rejected";
  if (found.value) {
    jobs = found.value.jobs;
    github = found.value.dispatchConfigured;
  }
  if (saved.value) rules = saved.value.rules;
  if (!open()) return;
  renderImageJobs(edit);
  clearTimeout(timer);
  timer = setTimeout(() => open() && !document.hidden && loadImageJobs(), jobs?.some(isLive) ? 10_000 : 60_000);
}

// ---- Jobs ----

// Undo and moving work on some files per call. A round that gets no further ends it, so it cannot go round for ever.
async function rounds(id, path, body, last = Infinity) {
  const d = await api(path, "POST", body);
  busy.set(id, `${d.remaining.toLocaleString()} to go`);
  renderImageJobs(edit);
  return d.remaining && d.remaining < last ? rounds(id, path, body, d.remaining) : d;
}

const SURE = {
  cancel: () => ({ title: "Cancel this job?", body: "Photos that are done stay as they are. You can still undo them later.", ok: "Cancel the job" }),
  undo: (v) => ({ title: "Undo this job?", body: v.mode === "copy" ? "The small copies go to the trash of your Drive. Originals were never touched." : "Originals move back to their folders. The small ones go to the trash of your Drive.", ok: "Undo" }),
  "to-archive": () => ({ title: "Put the originals away?", body: "Originals move to the folder _archive, and the small ones take their place. You can turn this around.", ok: "Put away" }),
  "to-copy": () => ({ title: "Put the originals back?", body: "Originals move back to their folders, and the small ones go to the folder _compressed.", ok: "Put back" }),
};

async function act(v, kind) {
  if (SURE[kind] && !(await ask(SURE[kind](v)))) return;
  const path = `${JOBS}/${encodeURIComponent(v.id)}`;
  busy.set(v.id, "Working…");
  renderImageJobs(edit);
  try {
    toast(await changeJob(v, kind, path));
  } catch (error) {
    toast(`${v.name}: ${error.message || "that didn’t work"}`, { kind: "error" });
  }
  busy.delete(v.id);
  await loadImageJobs();
  renderImageJobs(edit);
}

const WORDS = { start: "started", pause: "pauses after the current files", resume: "goes on", cancel: "cancelled" };
async function changeJob(v, kind, path) {
  if (kind === "undo") {
    const d = await rounds(v.id, `${path}/undo`, {});
    const stuck = (d.failed || 0) + (d.remaining || 0);
    return stuck ? `${stuck} photos couldn’t be undone. See the list, then try Undo again.` : `${v.name}: undone`;
  }
  if (kind.startsWith("to-")) {
    const d = await rounds(v.id, `${path}/convert`, { to: kind.slice(3) });
    const stuck = (d.job?.items || []).filter((i) => i.convertError).length;
    if (d.remaining) return `${d.remaining} photos are left. Press the button again to go on.`;
    return stuck ? `${stuck} photos couldn’t be moved. See the list of photos.` : `${v.name}: moved`;
  }
  const d = await api(`${path}/${kind}`, "POST", {});
  return d.dispatched === false && d.reason ? d.reason : `${v.name}: ${WORDS[kind]}`;
}

const QUIET = ["cancel", "undo"]; // no first choice
function button(v, [icon, label, kind, main]) {
  const cls = main ? "is-primary" : QUIET.includes(kind) ? "is-ghost" : "is-secondary";
  const el = h("button", `c-button is-s ${cls}`, i3(icon), h("span", "", label));
  el.type = "button";
  el.dataset.k = `${v.id}-${kind}`;
  el.setAttribute("aria-label", `${label}: ${v.name}`);
  el.addEventListener("click", () => void act(v, kind));
  return el;
}

async function fillItems(list, id) {
  list.replaceChildren(h("li", "t-caption", "Loading…"));
  try {
    const rows = itemRows((await api(`${JOBS}/${encodeURIComponent(id)}/items`)).items);
    const more = rows.length > SHOWN ? [h("li", "t-caption", `and ${(rows.length - SHOWN).toLocaleString()} more`)] : [];
    list.replaceChildren(...rows.slice(0, SHOWN).map((r) => h("li", r.bad ? "is-failed" : "", i3(r.bad ? "alert" : r.ok ? "check" : "info"), h("span", "t-body-small", r.name), h("span", "t-caption", r.note))), ...more);
    if (!rows.length) list.replaceChildren(h("li", "t-caption", "No photo is done yet."));
  } catch {
    list.replaceChildren(h("li", "t-caption", "Couldn’t load the list. Close it and try again."));
  }
}

function files(id) {
  const list = h("ul");
  const el = h("details", "m3-run m3-more", h("summary", "t-caption", h("span", "", "Photos"), i3("chevron-down")), list);
  el.addEventListener("toggle", () => el.open && fillItems(list, id));
  return el;
}

function jobRow(v) {
  const doing = busy.get(v.id);
  const bar = v.done == null ? [] : [Object.assign(h("progress", "j3-bar"), { max: 1, value: v.done })];
  if (bar[0]) bar[0].setAttribute("aria-label", `${v.name}: ${Math.round(v.done * 100)}%`);
  const away = (href, icon, text) => Object.assign(h("a", "c-button is-ghost is-s", i3(icon), h("span", "", text)), { href, target: "_blank", rel: "noopener" });
  const out = [...(v.out ? [away(v.out, "external", "Open in Drive")] : []), ...v.logs.map((url) => away(url, "file-text", "Runner log"))];
  return h("li", "m3-job", h("div", "", h("h3", "t-label", v.name), h("span", `j3-status t-caption is-${v.state}`, doing || v.status)), ...bar, h("p", "t-caption", v.facts), h("p", "t-caption", v.how), h("div", "m3-acts", ...(doing ? [] : v.acts.map((a) => button(v, a))), ...out), files(v.id));
}

// ---- Rules ----

export async function saveRule(body) {
  try {
    await api(RULES, "POST", body);
    toast(`Rule “${body.name}” is saved`);
    await loadImageJobs();
    return true;
  } catch (error) {
    toast(`Couldn’t save the rule: ${error.message}`, { kind: "error" });
    return false;
  }
}

async function ruleCall(call, done) {
  try {
    toast(done(await call()));
  } catch (error) {
    toast(error.message || "That didn’t work. Try again.", { kind: "error" });
  }
  await loadImageJobs();
  renderImageJobs(edit);
}

async function removeRule(v) {
  if (!(await ask({ title: `Delete the rule “${v.name}”?`, body: "Photos it made smaller stay as they are.", ok: "Delete the rule" }))) return;
  await ruleCall(() => api(`${RULES}/${encodeURIComponent(v.id)}`, "DELETE"), () => "Rule deleted");
}

function ruleRow(r) {
  const v = ruleView(r);
  const input = Object.assign(h("input"), { type: "checkbox", checked: v.on, disabled: v.replaces && !v.on });
  input.setAttribute("role", "switch");
  input.setAttribute("aria-label", `Rule ${v.name}`);
  input.dataset.k = `on-${v.id}`;
  input.addEventListener("change", () => void ruleCall(() => api(RULES, "POST", { id: v.id, enabled: input.checked }), () => (v.on ? "Rule is off" : "Rule is on")));
  const small = (icon, label, run, cls = "is-secondary") => {
    const el = h("button", `c-button ${cls} is-s`, i3(icon), h("span", "", label));
    el.type = "button";
    el.dataset.k = `${v.id}-${label}`;
    el.setAttribute("aria-label", `${label}: ${v.name}`);
    el.addEventListener("click", run);
    return el;
  };
  const runNow = async () => (await ask({ title: `Run “${v.name}” now?`, body: `${v.what}. It starts at once. You can undo the job afterwards.`, ok: "Run now" })) && ruleCall(() => api(`${RULES}/${encodeURIComponent(v.id)}/run`, "POST", {}), (d) => (d.jobId ? "Started as a job" : d.reason || "Nothing to do"));
  const acts = [...(v.replaces ? [] : [small("play", "Run now", runNow), small("edit", "Change", () => edit(r))]), small("trash", "Delete", () => void removeRule(v), "is-ghost")];
  return h("li", "m3-job", h("div", "", h("h3", "t-label", v.name), h("label", "c-switch", input, h("span", "c-switch-track"))), h("p", "t-caption", v.what), h("p", "t-caption", v.last), h("div", "m3-acts", ...acts));
}

export function renderImageJobs(nextEdit) {
  edit = nextEdit;
  const views = (jobs || []).map((j) => jobView(j));
  const none = (text) => [h("li", "j3-line t-body-small", text)];
  $("images-github").hidden = github;
  draw($("images-jobs"), [views, [...busy], failed && !jobs], () => (views.length ? views.map(jobRow) : none(jobs ? "No jobs yet." : failed ? "Couldn’t load the jobs. Trying again soon." : "Loading…")));
  draw($("images-rules"), [rules, Math.floor(Date.now() / 60_000)], () => (rules?.length ? rules.map(ruleRow) : none(rules ? "No rules yet." : "Loading…")));
}
