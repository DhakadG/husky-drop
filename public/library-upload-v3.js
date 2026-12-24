// The Upload button of the library: which folder, which files, and the card that says how it goes.
import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { mimeFor, sift } from "./drop-kinds.js";
import { count, idForTrash } from "./library-data-v3.js";
import { button } from "./library-found-v3.js";
import { checkDrive, gone, index } from "./library-index-v3.js";
import { goOn, items, send, sending, stop, whenSending } from "./library-send-v3.js";

const card = $("uploads");
const input = $("upload-files");
let view = null;
let to = null; // the folder of the next files
let left = []; // what was not sent, and why
let bps = 0;
let last = { t: 0, sent: 0 };
let awake = null;
let again = async () => {};

// Only the owner's own folders. Pages without a folder ask for one.
const target = () => (view?.head?.canAdd && !view.head.owner && view.id !== "root" && !view.list ? { id: view.id, name: view.head.name } : null);
const asks = () => ["root", "timeline", "videos", "favourites"].includes(view?.id);
export function uploadButton(now) {
  view = now;
  const folder = target();
  $("upload").hidden = !folder && !asks();
  $("upload").setAttribute("aria-label", folder ? `Upload to ${folder.name}` : "Upload to a folder");
  $("upload").popoverTargetElement = folder ? null : $("upload-menu"); // the browser opens it, under the button
}

function choose(folder) {
  to = folder;
  input.value = "";
  input.click();
}

async function menu() {
  const box = $("upload-menu");
  const item = (icon, text, run) => {
    const b = button("c-menu__item", run, i3(icon), h("span", "", text));
    b.setAttribute("role", "menuitem");
    return b;
  };
  const other = item("search", "Open another folder", () => {
    box.hidePopover();
    $("title").closest("body").querySelector('a[href="/library"]')?.click();
  });
  box.replaceChildren(h("p", "t-caption b3-menu-note", "Upload to"), other);
  const { folders = [] } = await api("/api/library/home").catch(() => ({}));
  const rows = folders.map((f) => item("folder", f.name, () => {
    box.hidePopover();
    choose(f);
  }));
  box.firstChild.after(...rows);
  if (box.matches(":popover-open")) (rows[0] || other).focus();
}

// The files of the folder: what the page shows, and what the index knows of the rest.
const here = (id) => [...(view?.id === id ? view.files : []), ...(index.data?.files || []).filter((f) => f.in === id)].filter((f) => !gone.has(idForTrash(f)));

async function picked() {
  const files = [...input.files];
  if (!files.length || !to) return;
  const folder = to;
  const { quota } = await api("/api/library/home").catch(() => ({}));
  const coming = items.filter((i) => i.to.id === folder.id && i.state !== "done").map((i) => i.file);
  const found = sift(files, { here: [...here(folder.id), ...coming], free: quota?.limit ? Math.max(0, quota.limit - quota.usage) : null });
  if (!sending()) left = [];
  left.push(...found.left);
  if (!sending()) last = { t: 0, sent: 0 };
  send(found.go.map((file) => ({ file, mime: mimeFor(file.name, file.type) })), folder);
  say();
  stayAwake();
}
async function stayAwake() {
  if (sending()) awake ||= await navigator.wakeLock?.request("screen").catch(() => null);
}
const more = () => {
  goOn();
  stayAwake();
};

// ---- The card ----

const total = (list, of) => list.reduce((n, i) => n + of(i), 0);
const names = () => {
  const all = [...new Map(items.map((i) => [i.to.id, i.to.name])).values()];
  return all.length === 1 ? all[0] : count(all.length, "folder");
};
const minutes = (secs) => (secs < 60 ? "less than a minute left" : secs < 5400 ? `about ${Math.round(secs / 60)} min left` : `about ${Math.round(secs / 3600)} h left`);

function pace(sent) {
  const t = Date.now();
  if (!last.t) last = { t, sent };
  const secs = (t - last.t) / 1000;
  if (secs < 1) return;
  const now = Math.max(0, sent - last.sent) / secs;
  bps = bps ? bps * 0.8 + now * 0.2 : now;
  last = { t, sent };
}

// [icon, title, line, buttons]
function words(by, sent, all) {
  const done = by.done?.length || 0;
  const failed = by.failed?.length || 0;
  const close = ["Close", () => { items.length = 0; left = []; paint(); }];
  if (sending()) {
    const line = navigator.onLine ? [`${fmtBytes(sent)} of ${fmtBytes(all)}`, bps && minutes((all - sent) / bps)].filter(Boolean).join(" · ") : "You’re offline. It goes on by itself.";
    return ["upload", `Sending ${Math.min(done + 1, items.length)} of ${items.length} to ${names()}`, line, [["Stop", stop]]];
  }
  if (by.stopped) return ["pause", "Stopped", `${done} of ${count(items.length, "file")} arrived. What Drive has already stays.`, [["Go on", more], close]];
  if (failed) return ["alert", `${count(failed, "file")} didn’t arrive`, `${by.failed[0].file.name}: ${by.failed[0].why}.${done ? ` The other ${done} are in ${names()}.` : ""}`, [["Try again", more], close]];
  if (done) return ["check-circle", `${count(done, "file")} ${done === 1 ? "is" : "are"} in ${names()}`, "Google Drive may need a minute to make the pictures.", [close]];
  return ["info", "Nothing to send", "", [close]];
}

// Made once and changed in place: a button that is replaced between press and release gets no click.
const parts = { icon: h("span"), title: h("p", "t-label"), line: h("p", "t-caption"), acts: h("div", "b3-up-acts"), bar: h("progress", "c-rail-storage-bar"), out: h("details", "", h("summary", "t-caption"), h("ul", "t-caption")) };
parts.bar.setAttribute("aria-label", "Sent");
card.append(parts.icon, h("div", "", parts.title, parts.line), parts.acts, parts.bar, parts.out);
let drawn = "";

function paintActs(acts) {
  const labels = acts.map(([text]) => text).join();
  if (labels === drawn) return;
  drawn = labels;
  const focus = parts.acts.contains(document.activeElement);
  parts.acts.replaceChildren(...acts.map(([text, run], i) => button(`c-button is-s ${i || text === "Close" || text === "Stop" ? "is-ghost" : "is-secondary"}`, run, text)));
  if (focus) parts.acts.querySelector("button").focus();
}

function paintLeft() {
  const [sum, list] = parts.out.children;
  parts.out.hidden = !left.length;
  if (list.childElementCount === Math.min(200, left.length)) return;
  if (!list.childElementCount) parts.out.open = !items.length;
  sum.textContent = `${count(left.length, "file")} left out`;
  list.replaceChildren(...left.slice(0, 200).map((f) => h("li", "", h("b", "", f.name), ` ${f.why}`)));
}

function paint() {
  card.hidden = !items.length && !left.length;
  paintLeft();
  if (card.hidden) return;
  const by = Object.groupBy(items, (i) => i.state);
  const sent = total(items, (i) => (i.state === "done" ? i.file.size : i.sent));
  const all = total(items, (i) => i.file.size);
  if (sending()) pace(sent);
  const [icon, title, line, acts] = words(by, sent, all);
  card.classList.toggle("is-warn", !sending() && !!by.failed);
  parts.icon.replaceChildren(i3(icon));
  parts.title.textContent = title;
  parts.line.textContent = line;
  Object.assign(parts.bar, { max: all || 1, value: sent, hidden: !sending() && !by.stopped });
  paintActs(acts);
}
const say = () => ($("upload-say").textContent = card.hidden ? "" : parts.title.textContent); // for a screen reader: the start and the end, not each file

async function ended() {
  bps = 0;
  awake?.release();
  awake = null;
  paint();
  say();
  if (items.some((i) => i.state === "done")) await Promise.all([again(), checkDrive("?now=1")]).catch((error) => console.warn("The folder shows the new files later.", error.message));
}

export function startUpload(loadAgain) {
  again = loadAgain;
  whenSending(paint, ended);
  $("upload").addEventListener("click", () => target() && choose(target()));
  $("upload-menu").addEventListener("toggle", (event) => event.newState === "open" && menu());
  input.addEventListener("change", picked);
  addEventListener("beforeunload", (event) => sending() && event.preventDefault());
}
