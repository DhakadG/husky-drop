// "Copy to my Drive" on /library/get: Google copies the chosen files, the page asks for them in small
// batches. Asking again copies only what is not there yet, so that is also how to go on tomorrow.
import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { pickFolder } from "./admin-folders-v3.js";
import { batches } from "./library-get-data-v3.js";
import { toast } from "./v3-feedback.js";

const WAITS = [5, 15, 30, 60, 120]; // seconds, when Google says "too fast"
const STOPPED = {
  slow: "Google takes no more copies for now. That can be its limit of 750 GB a day. Copy again tomorrow: what is there is skipped.",
  full: "Your Google Drive is full. Make room, then copy again.",
  signin: "Your sign-in ran out. Sign in in another tab, then copy again.",
  drive: "Google Drive doesn’t answer. Copy again later: what is there is skipped.",
};
const WHY = { owner: "The owner doesn’t allow copies", access: "No longer shared with you", drive: "Google Drive didn’t take it" };
const NAMED = 100;
let job = null; // { shoot, files, to, still, sum, lost, stop }

const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
const halt = (why) => Object.assign(new Error(why), { why });
const wait = (s) => new Promise((done) => {
  job.wake = done; // "Stop" does not wait
  setTimeout(done, s * 1000);
});
export const isCopying = () => !!job?.running;

// What the shoot has and the copy does not. Somebody may delete the original on the strength of this.
const missing = () => [job.shoot.unread && `${plural(job.shoot.unread, "folder")} of the shoot could not be read`, job.still && `${plural(job.still, "file")} the owner doesn’t let anyone copy`].filter(Boolean);
const whole = () => !job.why && !job.lost.length && !missing().length;

function paintLost() {
  $("c-lost").replaceChildren(...job.lost.slice(0, NAMED).map(({ name, why }) => h("li", "g3-job", i3("alert"), h("div", "g3-job-text", h("span", "g3-name", name), h("span", "t-caption", `${WHY[why] || WHY.drive}.`)))));
}

function paint() {
  const { sum, files, to, running, why } = job;
  const seen = sum.done + sum.there + sum.failed;
  $("copying").hidden = false;
  $("c-name").textContent = running ? `Copying to ${to.name}` : why ? "Copying stopped" : !whole() ? "Copied, but not all" : `${job.shoot.name} is in your Drive`;
  $("c-line").textContent = [STOPPED[why], `${seen.toLocaleString()} of ${plural(files.length, "file")}`, sum.there && `${sum.there.toLocaleString()} there already`, sum.failed && `${sum.failed.toLocaleString()} not copied`, ...(running ? [] : missing()), sum.slow && running && "Google asks us to wait. It goes on by itself."].filter(Boolean).join(" · ");
  $("c-line").classList.toggle("is-bad", !!why && why !== "stop");
  $("c-meter").max = files.length;
  $("c-meter").value = seen;
  $("c-stop").hidden = !running;
  $("c-close").hidden = running;
  paintLost();
}

// One request, asked again when Google is busy. Nothing is made twice.
async function askWorker(path, body, tries = 0) {
  if (job.stop) throw halt("stop");
  try {
    return await api(path, "POST", body);
  } catch (error) {
    if (error.status === 401) throw halt("signin");
    if (tries >= WAITS.length || (error.status >= 400 && error.status < 500 && error.status !== 429)) throw halt("drive");
    await wait(WAITS[tries]);
    return askWorker(path, body, tries + 1);
  }
}

async function copyBatch(to, files, tries = 0) {
  const { done, there, failed } = await askWorker("/api/library/get/copy", { in: to, files });
  job.sum.done += done.length;
  job.sum.there += there.length;
  if (failed.some((f) => f.why === "full")) throw halt("full");
  const slow = new Set(failed.filter((f) => f.why === "slow" || (f.why === "drive" && tries < 2)).map((f) => f.id));
  const names = new Map(files.map((f) => [f.id, f.name]));
  job.lost.push(...failed.filter((f) => !slow.has(f.id)).map((f) => ({ name: names.get(f.id), why: f.why })));
  job.sum.failed = job.lost.length;
  job.sum.slow = slow.size > 0;
  paint();
  if (!slow.size) return;
  if (tries >= WAITS.length) throw halt("slow");
  await wait(WAITS[tries]);
  return copyBatch(to, files.filter((f) => slow.has(f.id)), tries + 1);
}

// One after another: Google's limit is on the account, more at once only gets more refusals.
const inTurn = (list, run) => list.reduce((before, one) => before.then(() => run(one)), Promise.resolve());

async function copyAll({ shoot, to, files, hide }) {
  const made = new Map(); // folder of the shoot to its copy; parents come first in the list
  const top = shoot.single ? to.id : (await askWorker("/api/library/get/folder", { in: to.id, name: shoot.name, src: shoot.root.id })).id;
  made.set(shoot.root, top);
  if (hide && !shoot.single) await askWorker("/api/library/hidden", { folders: [top], as: "all" });
  await inTurn(batches(shoot.root, files), async ({ folder, parent, batch }) => {
    if (!made.has(folder)) made.set(folder, (await askWorker("/api/library/get/folder", { in: made.get(parent), name: folder.name, src: folder.id })).id);
    if (batch.length) await copyBatch(made.get(folder), batch);
  });
}

async function startCopy(next) {
  job = { ...next, running: true, stop: false, why: "", lost: [], sum: { done: 0, there: 0, failed: 0, slow: false } };
  paint();
  $("copying").scrollIntoView({ block: "start", behavior: "smooth" });
  try {
    await copyAll(job);
  } catch (error) {
    job.why = STOPPED[error.why] || error.why === "stop" ? error.why : "drive";
    console.warn("Copying stopped.", error.message);
  }
  job.running = false;
  paint();
  if (!job.why) toast(whole() ? `${job.shoot.name} is in your Drive` : "Copied, but not all", { kind: whole() ? "done" : "error" });
}

// ---- Before it starts ----

let asked = null; // { shoot, files, to }
const free = (quota) => (quota?.limit ? Math.max(0, quota.limit - quota.usage) : Infinity);

async function chooseFolder() {
  const to = await pickFolder();
  if (!to) return;
  asked.to = to;
  $("copy-to").textContent = to.name;
  $("copy-go").disabled = !asked.files.length;
}

// shoot: { name, root, single }, files: the chosen ones as Drive listed them.
export async function openCopy(shoot, files) {
  if (isCopying()) return toast("Another shoot is being copied. Wait for it, or stop it.", { kind: "error" });
  const can = files.filter((f) => !f.still);
  const bytes = can.reduce((n, f) => n + f.size, 0);
  asked = { shoot, files: can, to: null, still: files.length - can.length };
  $("copy-what").textContent = `${plural(can.length, "file")} · ${fmtBytes(bytes)}`;
  $("copy-unread").textContent = shoot.unread ? `${plural(shoot.unread, "folder")} could not be read and will be missing. Read ${shoot.unread === 1 ? "it" : "them"} again first.` : "";
  $("copy-still").textContent = files.length > can.length ? `${plural(files.length - can.length, "file")} can’t be copied: the owner doesn’t allow it. Download may still work.` : "";
  $("copy-hide-box").hidden = shoot.single;
  $("copy-to").textContent = "Choose a folder";
  $("copy-space").textContent = "";
  $("copy-go").disabled = true;
  $("copy-box").showModal();
  const mine = asked;
  const { quota } = await api("/api/library/home").catch(() => ({}));
  if (mine !== asked || !quota) return;
  const room = free(quota);
  // Only a word of warning: part of it may be there from the last time.
  if (room < bytes) $("copy-space").textContent = `Your Drive has ${fmtBytes(room)} free. That is enough only if part of the shoot is there already.`;
}

export function startCopies() {
  $("copy-to-pick").addEventListener("click", chooseFolder);
  $("copy-go").addEventListener("click", () => {
    $("copy-box").close();
    startCopy({ ...asked, hide: $("copy-hide").checked });
  });
  $("c-stop").addEventListener("click", () => {
    job.stop = true;
    job.wake?.();
    $("c-stop").hidden = true;
  });
  $("c-close").addEventListener("click", () => ($("copying").hidden = true));
  addEventListener("beforeunload", (event) => isCopying() && event.preventDefault());
}
