// The download manager on /library/get: starts a shoot's queue, shows how it goes, and lists the
// earlier shoots. The queue itself is library-get-queue-v3.js.
import { $, draw, h, i3 } from "./admin-dom-v3.js";
import { diskName, ICON, kindOf } from "./library-get-data-v3.js";
import { Queue } from "./library-get-queue-v3.js";
import { dropMarks, dropShoot, keepMark, keepShoot, marksOf, shootKept, shootsKept } from "./library-get-store-v3.js";
import { confirmDialog, toast } from "./v3-feedback.js";

export const canSave = "showDirectoryPicker" in window;
const PREFS = "arukura-get-speed";
const ROWS = 100;
const WHY = {
  changed: "It changed in Drive. Read the shoot again",
  access: "No longer shared with you",
  google: "A Google file, nothing to download",
  quota: "Google has stopped downloads of this file for today",
  abuse: "Google flags this file as harmful",
  drive: "Google Drive doesn’t answer",
  inuse: "Another program is using the file",
  disk: "The disk refused it",
};
const STOPPED = {
  full: "The disk is full. Make room, then go on.",
  permission: "The browser may no longer write to the folder. Go on, and allow it.",
  folder: "The folder on your disk is gone. Plug the drive in again, then go on.",
  signin: "Your sign-in ran out. Sign in in another tab, then go on here.",
  disconnected: "Google Drive is disconnected. Connect it again, then go on.",
  busy: "This shoot is downloading in another tab.",
};

let now = null; // { shoot, queue, let go of the lock }
let filter = "all";
let speed = { t: 0, moved: 0, bps: 0 };
let awake = null;

const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
const prefs = () => ({ lanes: 3, rate: 0, ...JSON.parse(localStorage.getItem(PREFS) || "{}") });
const minutes = (s) => (s < 60 ? "less than a minute left" : s < 5400 ? `about ${Math.round(s / 60)} min left` : `about ${(s / 3600).toFixed(1)} h left`);
const button = (cls, icon, text, run) => {
  const b = Object.assign(h("button", cls, i3(icon), ...(text ? [text] : [])), { type: "button" });
  b.addEventListener("click", run);
  return b;
};
const iconButton = (icon, label, run) => {
  const b = button("c-icon-button", icon, "", run);
  b.setAttribute("aria-label", label);
  b.title = label;
  return b;
};

// ---- Numbers ----

function count(files) {
  const sum = { n: files.length, bytes: 0, got: 0, going: 0, queued: 0, done: 0, failed: 0, skipped: 0 };
  for (const f of files) {
    sum[f.state]++;
    if (f.state === "skipped") continue;
    sum.bytes += f.size;
    sum.got += f.state === "done" ? f.size : f.got || 0;
  }
  return sum;
}

function pace() {
  const t = Date.now();
  const secs = (t - speed.t) / 1000;
  if (secs < 1) return;
  const last = Math.max(0, now.queue.moved - speed.moved) / secs;
  speed = { t, moved: now.queue.moved, bps: speed.bps ? speed.bps * 0.7 + last * 0.3 : last };
}

function line(sum) {
  const { queue } = now;
  const left = `${sum.done.toLocaleString()} of ${plural(sum.n - sum.skipped, "file")} · ${fmtBytes(sum.got)} of ${fmtBytes(sum.bytes)}`;
  if (queue.why) return STOPPED[queue.why] || "Stopped.";
  const unread = now.shoot.unread ? `${left} · ${plural(now.shoot.unread, "folder")} of the shoot could not be read. Read it again, then download.` : left;
  if (!queue.running) return sum.going ? "Saving what is here…" : unread;
  if (!navigator.onLine || [...queue.files].some((f) => f.state === "going") && queue.files.filter((f) => f.state === "going").every((f) => f.waiting)) return `${left} · Waiting for the connection. It goes on by itself.`;
  return [left, speed.bps > 1 && `${fmtBytes(speed.bps)}/s`, speed.bps > 1 && minutes((sum.bytes - sum.got) / speed.bps)].filter(Boolean).join(" · ");
}

// ---- Rows ----

const STATE = { going: "Downloading", queued: "Waiting", done: "Done", failed: "Didn’t arrive", skipped: "Skipped" };
function rowWords(f) {
  if (f.state === "failed") return `${WHY[f.why] || WHY.disk}.`;
  if (f.state === "going") return f.waiting ? "Waiting for the connection" : `${fmtBytes(f.got || 0)} of ${fmtBytes(f.size)}`;
  if (f.state === "queued" && f.got) return `${fmtBytes(f.got)} of ${fmtBytes(f.size)} is here`;
  return `${STATE[f.state]} · ${fmtBytes(f.size)}`;
}

function actions(f) {
  const { queue } = now;
  if (f.state === "failed" || f.state === "skipped") return [iconButton("retry", `Try ${f.name} again`, () => again([f]))];
  if (f.state === "queued") return [iconButton("arrow-up", `Get ${f.name} next`, () => queue.putFirst(f)), iconButton("close", `Skip ${f.name}`, () => queue.leaveOut(f))];
  return f.state === "going" ? [iconButton("close", `Skip ${f.name}`, () => queue.leaveOut(f))] : [];
}

const rows = new Map(); // file id to its row, so that a button keeps the focus while the numbers run
function rowOf(f) {
  let row = rows.get(f.id);
  if (!row) {
    const el = h("li", "g3-job", i3(ICON[kindOf(f)]), h("div", "g3-job-text", h("span", "g3-name", f.name), h("span", "t-caption"), h("progress", "g3-meter")), h("div", "g3-job-acts"));
    el.title = [...f.dirs, f.name].join(" / ");
    row = { el, say: el.querySelector(".t-caption"), meter: el.querySelector("progress"), acts: el.lastChild };
    row.meter.setAttribute("aria-label", f.name);
    rows.set(f.id, row);
  }
  row.el.dataset.state = f.state;
  row.say.textContent = rowWords(f);
  row.meter.hidden = f.state !== "going" && !(f.state === "queued" && f.got);
  row.meter.max = f.size || 1;
  row.meter.value = f.got || 0;
  if (row.state !== f.state) row.acts.replaceChildren(...actions(f));
  row.state = f.state;
  return row.el;
}

const FIRST = { going: 0, failed: 1, queued: 2, skipped: 3, done: 4 };
function shown() {
  const list = now.queue.files.filter((f) => filter === "all" || f.state === filter);
  return filter === "all" ? list.toSorted((a, b) => FIRST[a.state] - FIRST[b.state]) : list;
}

function drawRows() {
  const list = shown();
  const want = list.slice(0, ROWS).map(rowOf);
  const box = $("jobs");
  if (want.length !== box.children.length || want.some((el, i) => box.children[i] !== el)) {
    const at = document.activeElement;
    box.replaceChildren(...want);
    if (box.contains(at)) at.focus();
  }
  $("jobs-more").textContent = list.length > ROWS ? `and ${plural(list.length - ROWS, "more file")}` : list.length ? "" : "No files here.";
}

function drawTabs(sum) {
  const tabs = [["all", "All", sum.n, "list"], ["going", "Now", sum.going, "download"], ["queued", "Waiting", sum.queued, "hourglass"], ["done", "Done", sum.done, "check-circle"], ["failed", "Failed", sum.failed, "alert"], ["skipped", "Skipped", sum.skipped, "close"]];
  if (filter !== "all" && !sum[filter]) filter = "all";
  draw($("job-tabs"), [filter, ...tabs.map((t) => t[2])], () => tabs.filter(([key, , n]) => key === "all" || n).map(([key, text, n, icon]) => {
    const chip = button("c-filter-chip", icon, `${text} ${n.toLocaleString()}`, () => {
      filter = key;
      paint(true);
    });
    chip.setAttribute("aria-pressed", String(filter === key));
    chip.dataset.k = key;
    return chip;
  }));
}

// ---- The card ----

let timer = 0;
function paint(soon) {
  if (timer && !soon) return;
  clearTimeout(timer);
  timer = setTimeout(() => {
    timer = 0;
    if (now) show();
  }, soon ? 0 : 500);
}

function title(sum) {
  if (now.queue.running) return `Getting ${now.shoot.name}`;
  if (sum.done + sum.skipped === sum.n) return `${now.shoot.name} is here${now.shoot.unread ? ", but not all" : ""}`;
  return `${now.shoot.name} ${sum.failed && !sum.queued ? "is not complete" : "is paused"}`;
}

function show() {
  if (now.queue.running) pace();
  const sum = count(now.queue.files);
  $("manager").hidden = false;
  $("m-name").textContent = title(sum);
  $("m-line").textContent = line(sum);
  $("m-line").classList.toggle("is-bad", !!now.queue.why);
  $("m-meter").max = sum.bytes || 1;
  $("m-meter").value = sum.got;
  const open = sum.queued + sum.going;
  $("m-go").hidden = now.queue.running || !open;
  $("m-go").disabled = !now.queue.running && !!sum.going; // still writing
  $("m-pause").hidden = !now.queue.running;
  $("m-retry").hidden = !sum.failed;
  $("m-close").hidden = now.queue.running || !!sum.going;
  drawTabs(sum);
  drawRows();
  if (now.queue.running) document.title = `${Math.floor((sum.got / (sum.bytes || 1)) * 100)}% · ${now.shoot.name}`;
}

// ---- Start and stop ----

// One tab for each shoot: two would write to the same files.
function lock(id) {
  return new Promise((done, bad) => {
    navigator.locks.request(`arukura-get-${id}`, { ifAvailable: true }, (held) => (held ? new Promise((free) => done(free)) : done(null))).catch(bad);
  });
}

async function mayWrite(dir) {
  const how = { mode: "readwrite" };
  return (await dir.queryPermission?.(how) ?? "granted") === "granted" || (await dir.requestPermission(how)) === "granted";
}

async function stayAwake(on) {
  if (!on) {
    await awake?.release().catch(() => {});
    awake = null;
  } else if (!awake) awake = await navigator.wakeLock?.request("screen").catch(() => null);
}

async function ended(why) {
  await now.queue.pause(now.queue.why); // the files that were on their way are closed first
  stayAwake(false);
  now.unlock?.();
  now.unlock = null;
  const sum = count(now.queue.files);
  document.title = "Get a shoot · Arukura";
  await saveShoot(sum);
  if (why === "paused") return;
  if (why !== "end") return toast(STOPPED[why] || "The download stopped.", { kind: "error" });
  toast(sum.failed ? `${plural(sum.failed, "file")} didn’t arrive` : title(sum), { kind: sum.failed || now.shoot.unread ? "error" : "done" });
}

const saveShoot = async (sum) => {
  Object.assign(now.shoot, { at: Date.now(), of: sum.n - sum.skipped, bytes: sum.bytes });
  await keepShoot(now.shoot).catch((error) => console.warn("This shoot is not remembered.", error.message));
  await drawShoots();
};

async function goOn() {
  if (!(await mayWrite(now.shoot.dir))) return stop("permission");
  now.unlock ||= await lock(now.shoot.id);
  if (!now.unlock) return stop("busy");
  speed = { t: Date.now(), moved: now.queue.moved, bps: 0 };
  now.queue.go();
  stayAwake(true);
}
function again(files) {
  now.queue.putBack(files);
  if (!now.queue.running) return goOn();
}
function stop(why) {
  now.queue.why = why;
  paint(true);
}

const address = (f) => `/api/library/get/file/${encodeURIComponent(f.id)}${f.key ? `?key=${encodeURIComponent(f.key)}` : ""}`;

// shoot: { id, link, name, dir, files: [{ id, key, name, dirs, size, rev }] }
async function load(shoot) {
  const marks = await marksOf(shoot.id);
  const { lanes, rate } = prefs();
  const files = shoot.files.map((f) => {
    const mark = marks.get(f.id);
    return { ...f, url: address(f), got: 0, state: mark?.done && mark.rev === f.rev ? "done" : "queued" };
  });
  rows.clear();
  filter = "all";
  const queue = new Queue({ dir: shoot.dir, files, marks, note: (id, mark) => keepMark(shoot.id, id, mark), changed: paint, stopped: ended });
  Object.assign(queue, { lanes, rate });
  now = { shoot, queue, unlock: null };
  paint(true);
}

export const isBusy = () => !!now && (now.queue.running || now.queue.files.some((f) => f.state === "going"));

// What we wrote about a file holds for the folder it went to. In another one, only "you have it" still
// counts. "Again" in the same folder keeps the name, so that our own file is written anew.
async function freshMarks(plan, same) {
  const marks = await marksOf(plan.id);
  const known = plan.files.filter((f) => marks.has(f.id));
  const here = (f) => marks.get(f.id).done && marks.get(f.id).rev === f.rev && !plan.again;
  if (!same) return dropMarks(plan.id, known.filter((f) => !here(f)).map((f) => f.id));
  if (plan.again) await Promise.all(known.map((f) => keepMark(plan.id, f.id, { rev: "", name: marks.get(f.id).name })));
}

// A shoot gets a folder of its own in the chosen one, unless that is the one already.
function inside(plan, dir) {
  const top = diskName(plan.name);
  return plan.single || dir.name === top ? "" : top;
}

// Called by a click: only then may a page ask for a folder.
export async function getHere(plan) {
  if (isBusy()) return toast("Pause the download that is running first.", { kind: "error" });
  const before = await shootKept(plan.id);
  const dir = await showDirectoryPicker({ id: "arukura-shoots", mode: "readwrite", startIn: before?.dir || "videos" }).catch((error) => {
    if (error.name === "AbortError") return null;
    throw error;
  });
  if (!dir) return;
  navigator.storage?.persist?.().catch(() => {});
  const same = !!before && (await before.dir.isSameEntry(dir));
  const top = same ? before.top : inside(plan, dir);
  const files = top ? plan.files.map((f) => ({ ...f, dirs: [top, ...f.dirs] })) : plan.files;
  const shoot = { id: plan.id, link: plan.link, name: plan.name, out: plan.out, files, dir, top, unread: plan.unread, folder: [dir.name, top].filter(Boolean).join(" / "), at: Date.now() };
  await freshMarks(plan, same);
  await keepShoot(shoot);
  await load(shoot);
  await goOn();
  $("manager").scrollIntoView({ block: "start", behavior: "smooth" });
  $("m-name").focus({ preventScroll: true });
}

// ---- Earlier shoots ----

function shootRow(shoot) {
  const whole = shoot.done >= shoot.of;
  const el = h("li", "g3-job", i3(whole ? "check-circle" : "pause"), h("div", "g3-job-text", h("span", "g3-name", shoot.name), h("span", "t-caption", `${whole ? "All" : `${shoot.done.toLocaleString()} of`} ${plural(shoot.of, "file")} in “${shoot.folder}” · ${new Date(shoot.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}`)));
  const acts = h("div", "g3-job-acts");
  if (!whole) acts.append(button("c-button is-secondary is-s", "play", "Go on", () => resume(shoot.id)));
  const again = Object.assign(h("a", "c-button is-ghost is-s", i3("refresh"), "What’s new"), { href: `#${[shoot.link.id, shoot.link.key].filter(Boolean).join("/")}` });
  again.addEventListener("click", () => location.href === again.href && dispatchEvent(new Event("hashchange"))); // it is open already: read it once more
  acts.append(again, iconButton("trash", `Forget ${shoot.name}`, () => forget(shoot)));
  el.append(acts);
  return el;
}

async function resume(id) {
  if (isBusy()) return toast("Pause the download that is running first.", { kind: "error" });
  await load(await shootKept(id));
  await goOn();
  $("m-name").focus();
}

async function forget(shoot) {
  $("forget-title").textContent = `Forget “${shoot.name}”?`;
  if (!(await confirmDialog($("forget-box")))) return;
  if (now?.shoot.id === shoot.id) {
    if (isBusy()) return toast("Pause it first.", { kind: "error" });
    now = null;
    $("manager").hidden = true;
  }
  await dropShoot(shoot.id);
  await drawShoots();
}

export async function drawShoots() {
  const all = await shootsKept();
  const others = await Promise.all(all.filter((s) => s.id !== now?.shoot.id).map(async (s) => {
    const marks = await marksOf(s.id); // counted, because a closed tab wrote no sum
    return { ...s, of: s.of ?? s.files.length, done: s.files.filter((f) => marks.get(f.id)?.done && marks.get(f.id).rev === f.rev).length };
  }));
  $("shoots").hidden = !others.length;
  $("shoots-list").replaceChildren(...others.map(shootRow));
}

export function startManager() {
  const { lanes, rate } = prefs();
  $("m-lanes").value = String(lanes);
  $("m-rate").value = String(rate);
  const keep = () => {
    const next = { lanes: Number($("m-lanes").value), rate: Number($("m-rate").value) };
    localStorage.setItem(PREFS, JSON.stringify(next));
    if (!now) return;
    now.queue.rate = next.rate;
    now.queue.setLanes(next.lanes);
  };
  $("m-lanes").addEventListener("change", keep);
  $("m-rate").addEventListener("change", keep);
  $("m-go").addEventListener("click", goOn);
  $("m-pause").addEventListener("click", async () => {
    await now.queue.pause();
    await ended("paused");
  });
  $("m-retry").addEventListener("click", () => again(now.queue.files.filter((f) => f.state === "failed")));
  $("m-close").addEventListener("click", () => {
    now = null;
    $("manager").hidden = true;
    drawShoots();
  });
  addEventListener("beforeunload", (event) => isBusy() && event.preventDefault());
  document.addEventListener("visibilitychange", () => !document.hidden && now?.queue.running && stayAwake(true));
  setInterval(() => now?.queue.running && paint(), 1000);
  drawShoots();
}
