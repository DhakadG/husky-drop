// "To Google Photos": starting, following and stopping the upload (src/photos-jobs.js).
import { api } from "./admin-api-v3.js";
import { ago } from "./admin-data-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { count } from "./library-data-v3.js";
import { button } from "./library-found-v3.js";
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
const FAILED = { gone: "no longer in Drive", deleted: "you deleted in Google Photos", refused: "Google Photos did not take", checksum: "without a checksum", source: "Drive did not hand out" };

let known = null; // { jobs, asks, of }, null until it was read
let link = null; // the connection: { on, problem }
let redraw = () => {};
let timer = 0;

const onPage = () => location.pathname === "/library/photos";
function later() {
  clearTimeout(timer);
  if (!known?.jobs.some((j) => LIVE.includes(j.status))) return;
  timer = setTimeout(() => onPage() && readRuns().catch((error) => {
    console.warn("The jobs did not load.", error.message);
    later();
  }), EVERY_MS);
}
function hold(next) {
  known = next;
  later();
  if (onPage()) redraw();
}
const readRuns = async () => hold(await api("/api/admin/photos/jobs"));

export const albumNames = () => known?.albums || []; // the ones this app made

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

async function start(folder, name, albums) {
  const n = albums.reduce((sum, a) => sum + a.files.length, 0);
  $("send-title").textContent = `Send ${count(n, "item")} to Google Photos?`;
  $("send-body").textContent = `They go into ${count(albums.length, "album")}. This app can’t delete anything in Google Photos, so what you don’t want later you delete there by hand. Drive stays as it is, and JPEGs of 10 MB and more arrive with 16 megapixels at most.`;
  if (!(await confirmDialog($("send-box")))) return;
  try {
    hold(await api("/api/admin/photos/jobs", "POST", { folder, name, albums: albums.map((a) => ({ key: a.key, name: a.name, own: a.own, files: a.files.map((f) => f.id) })) }));
    const [job] = known.jobs;
    if (job.trouble) toast(TROUBLE[job.trouble] || "The job did not start.", { kind: "error" });
    else toast("Started. You can close this page, it goes on by itself.");
  } catch (error) {
    toast(`It did not start: ${error.message}.`, { kind: "error" });
  }
}

const connection = () => Object.assign(h("a", "c-button is-primary is-s", i3("images"), link.on ? "Look at the connection" : "Connect Google Photos"), { href: link.on ? "/admin/settings" : "/api/admin/photos/connect" });
const more = (icon, text) => h("p", "t-body-small", i3(icon), " ", text);
export function startButtons(folder, name, albums, tooLarge) {
  if (!known || !link) return [];
  if (!link.on || link.problem) return [h("div", "b3-acts", connection())];
  if (known.jobs.some((j) => LIVE.includes(j.status))) return [more("hourglass", "One folder is sent at a time. You can start this one when the other is done.")];
  const n = albums.reduce((sum, a) => sum + a.files.length, 0);
  if (!n || tooLarge) return [];
  const first = n > TRIAL && !known.jobs.some((j) => j.sent);
  const all = n > JOB_MAX ? more("alert", `One job takes ${count(JOB_MAX, "item")} at most. Leave some out, or send the folders inside it one by one.`) : button(`c-button ${first ? "is-secondary" : "is-primary"} is-s`, () => void start(folder, name, albums), i3("upload"), `Send ${first ? "all " : ""}${count(n, "item")}`);
  const trial = first ? [button("c-button is-primary is-s", () => void start(folder, name, sample(albums, TRIAL)), i3("upload"), `Try ${TRIAL} first`)] : [];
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

export function runs(most = 5) {
  if (!known?.jobs.length) return [];
  const a = Object.assign(h("a", "", "Open Google Photos"), { href: "https://photos.google.com/albums", target: "_blank", rel: "noopener" });
  return [h("section", "b3-dupe b3-tree", h("div", "", h("h2", "t-label", "Sent and on the way"), h("p", "t-caption", a)), h("ul", "", ...known.jobs.slice(0, most).map(row)))];
}
