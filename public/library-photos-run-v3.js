// "To Google Photos": starting, following and stopping the upload (src/photos-jobs.js).
import { api } from "./admin-api-v3.js";
import { ago } from "./admin-data-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { count } from "./library-data-v3.js";
import { button } from "./library-found-v3.js";
import { checkDrive, readDates } from "./library-index-v3.js";
import { confirmDialog, toast } from "./v3-feedback.js";

export const TRIAL = 50;
const JOB_MAX = 50_000; // as src/photos-jobs.js has it
const EVERY_MS = 10_000;
const LIVE = ["running", "waiting"];
const TROUBLE = {
  github: "GitHub did not start the job. Continue tries again.",
  permission: "Google Photos refused. Look at the connection in Settings.",
  off: "Google Photos is not connected. Connect it in Settings.",
  expired: "Google ended the permission. Connect again in Settings.",
  refused: "Google Photos did not take a whole batch.",
  source: "Google Drive did not hand out the files.",
};
const FAILED = { gone: "no longer in Drive", deleted: "you deleted in Google Photos", refused: "Google Photos did not take", checksum: "without a checksum", source: "Drive did not hand out", date: "without the date you filled in, so they did not go" };

let known = null; // { jobs, dates, asks, of }, null until it was read
let link = null; // the connection: { on, problem }
let redraw = () => {};
let timer = 0;

const onPage = () => location.pathname === "/library/photos";
function later() {
  clearTimeout(timer);
  if (!isBusy()) return;
  timer = setTimeout(() => onPage() && readRuns().catch((error) => {
    console.warn("The jobs did not load.", error.message);
    later();
  }), EVERY_MS);
}
export const dateJobs = () => known?.dates || [];
const isDating = () => dateJobs().some((j) => j.status === "running");
export const isBusy = () => !!known?.jobs.some((j) => LIVE.includes(j.status)) || isDating();
function hold(next) {
  const dated = isDating();
  known = next;
  if (dated && !isDating()) Promise.all([readDates(), checkDrive()]).catch((error) => console.warn("The new dates did not load.", error.message));
  later();
  if (onPage()) redraw();
}
const readRuns = async () => hold(await api("/api/admin/photos/jobs"));

export const theirAlbums = () => known?.albums || []; // the ones this app made
export const went = () => known?.went || [];
export const lastOnes = () => known?.last || {};

export function openRuns(again) {
  redraw = again;
  if (openRuns.at > Date.now() - 5000) return;
  openRuns.at = Date.now();
  readRuns().catch((error) => console.warn("The jobs did not load.", error.message));
  if (!link?.on || link.problem) api("/api/admin/photos").then((r) => (link = r) && onPage() && redraw(), (error) => console.warn("The connection is unknown.", error.message));
}

async function act(job, word) {
  try {
    hold(await api(`/api/admin/photos/jobs/${job.id}/${word}`, "POST", {}));
  } catch (error) {
    toast(`That did not work: ${error.message}.`, { kind: "error" });
  }
}

// ---- Starting ----

// Every so many files, so the trial has something of each album and kind.
export function sample(albums, most) {
  const all = albums.flatMap((a) => a.files.map((f) => f.id));
  const picked = new Set(all.length <= most ? all : Array.from({ length: most }, (_, i) => all[Math.floor((i * all.length) / most)]));
  return albums.map((a) => ({ ...a, files: a.files.filter((f) => picked.has(f.id)) })).filter((a) => a.files.length);
}

// Resolves to the id of the job, or "" when it did not start.
export async function writeDates(edits) {
  try {
    hold(await api("/api/admin/photos/dates", "POST", { edits }));
    const [job] = known.dates;
    if (!job.trouble) return job.id;
    toast("GitHub did not start the job. Try again.", { kind: "error" });
  } catch (error) {
    toast(`It did not start: ${error.message}.`, { kind: "error" });
  }
  return "";
}

// "“Goa” and 2 new albums"
export function whereTo(albums) {
  const old = [...new Set(albums.filter((a) => a.to).map((a) => a.name))];
  const fresh = new Set(albums.filter((a) => !a.to).map((a) => a.name.toLowerCase())).size;
  const named = old.length > 3 ? [`${old.length} albums of before`] : old.map((name) => `“${name}”`);
  const all = [...named, ...(fresh ? [fresh === 1 ? `the new album “${albums.find((a) => !a.to).name}”` : `${fresh} new albums`] : [])];
  return all.length > 1 ? `${all.slice(0, -1).join(", ")} and ${all.at(-1)}` : all[0];
}

async function start({ folder, name, open, parcel, sent }, albums) {
  const n = albums.reduce((sum, a) => sum + a.files.length, 0);
  $("send-title").textContent = `Send ${count(n, "item")} to Google Photos?`;
  const bare = open ? ` ${count(open, "photo")} ${open === 1 ? "has" : "have"} details that are not written yet, and would go without them.` : "";
  $("send-body").textContent = `They go into ${whereTo(albums)}. This app can’t delete anything in Google Photos, so what you don’t want later you delete there by hand. Drive stays as it is, and JPEGs of 10 MB and more arrive with 16 megapixels at most.${bare}`;
  if (!(await confirmDialog($("send-box")))) return;
  try {
    hold(await api("/api/admin/photos/jobs", "POST", { folder, name, albums: albums.map(parcel) }));
    sent(albums);
    const [job] = known.jobs;
    if (job.trouble) toast(TROUBLE[job.trouble] || "The job did not start.", { kind: "error" });
    else toast("Started. You can close this page, it goes on by itself.");
  } catch (error) {
    toast(`It did not start: ${error.message}.`, { kind: "error" });
  }
}

const connection = () => Object.assign(h("a", "c-button is-primary is-s", i3("images"), link.on ? "Look at the connection" : "Connect Google Photos"), { href: link.on ? "/admin/settings" : "/api/admin/photos/connect" });
const more = (icon, text) => h("p", "t-body-small", i3(icon), " ", text);
const busyWith = () => (isDating() ? "Dates are being written into Drive. You can send when that is done." : "One folder is sent at a time. You can start this one when the other is done.");
const everSent = () => known.jobs.some((j) => j.sent);
export function startButtons(albums, tooLarge, job) {
  if (!known || !link) return [];
  if (!link.on || link.problem) return [h("div", "b3-acts", connection())];
  if (isBusy()) return [more("hourglass", busyWith())];
  const n = albums.reduce((sum, a) => sum + a.files.length, 0);
  if (!n || tooLarge) return [];
  const first = n > TRIAL && !everSent();
  const all = n > JOB_MAX ? more("alert", `One job takes ${count(JOB_MAX, "item")} at most. Leave some out, or send the folders inside it one by one.`) : button(`c-button ${first ? "is-secondary" : "is-primary"} is-s`, () => void start(job, albums), i3("upload"), `Send ${first ? "all " : ""}${count(n, "item")}`);
  const trial = first ? [button("c-button is-primary is-s", () => void start(job, sample(albums, TRIAL)), i3("upload"), `Try ${TRIAL} first`)] : [];
  return [h("div", "b3-acts", ...trial, all), ...(first ? [h("p", "t-caption", "Look at the first ones in Google Photos before the rest goes. What went is not sent again, also when you delete it there.")] : [])];
}

// ---- The jobs ----

const doneOf = (j) => j.sent + j.had + Object.values(j.failed).reduce((n, v) => n + v, 0);
function state(j) {
  const of = `${doneOf(j).toLocaleString("en")} of ${count(j.total, "item")}`;
  if (j.status === "running") return ["refresh", `Sending · ${of}`];
  if (j.status === "waiting") return ["hourglass", `${of} · Google’s limit for today is reached. It goes on by itself tomorrow`];
  if (j.status === "stopped") return ["pause", `Stopped at ${of}${j.trouble ? `. ${TROUBLE[j.trouble] || "Something went wrong on the way."}` : ""}`];
  return ["check-circle", `Done ${ago(j.finishedAt)} · ${count(j.sent, "item")} sent`];
}

function row(j) {
  const [icon, line] = state(j);
  const extra = [j.had && `${j.had.toLocaleString("en")} were there already`, ...Object.entries(j.failed).map(([why, n]) => `${n.toLocaleString("en")} ${FAILED[why] || "did not go"}`)].filter(Boolean).join(" · ");
  const text = h("span", "b3-file-text", h("span", "t-label", j.name || "A folder"), h("span", "t-caption", line), ...(extra ? [h("span", "t-caption", extra)] : []));
  if (LIVE.includes(j.status)) {
    const bar = Object.assign(h("progress", "c-rail-storage-bar"), { value: doneOf(j), max: j.total });
    bar.setAttribute("aria-label", `${j.name} to Google Photos`);
    text.append(bar);
  }
  const word = LIVE.includes(j.status) ? ["stop", "pause", "Stop"] : j.status === "stopped" ? ["continue", "play", "Continue"] : null;
  return h("li", "", h("div", "b3-tree-row", i3(icon), text, ...(word ? [button("c-button is-secondary is-s", () => void act(j, word[0]), i3(word[1]), word[2])] : [])));
}

function dateRow(j) {
  const done = j.done + j.kept;
  const bad = j.total === j.at ? j.at - done : Object.values(j.failed).reduce((n, v) => n + v, 0);
  const of = `${j.at.toLocaleString("en")} of ${count(j.total, "photo")}`;
  const [icon, line] = { running: ["refresh", `Writing · ${of}`], done: ["check-circle", `Done ${ago(j.finishedAt)} · ${count(done, "photo")} written`] }[j.status] || ["pause", `Stopped at ${of}. Write the rest again from the list below`];
  return h("li", "", h("div", "b3-tree-row", i3(icon), h("span", "b3-file-text", h("span", "t-label", "Dates and cameras"), h("span", "t-caption", bad ? `${line} · ${bad.toLocaleString("en")} not, the photo says why` : line))));
}

export function runs(most = 5) {
  if (!known?.jobs.length && !dateJobs().length) return [];
  const a = Object.assign(h("a", "", "Open Google Photos"), { href: "https://photos.google.com/albums", target: "_blank", rel: "noopener" });
  return [h("section", "b3-dupe b3-tree", h("div", "", h("h2", "t-label", "Sent and on the way"), h("p", "t-caption", a)), h("ul", "", ...dateJobs().slice(0, 1).map(dateRow), ...known.jobs.slice(0, most).map(row)))];
}
