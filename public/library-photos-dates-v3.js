// "To Google Photos": filling in the date or the camera that a photo misses. The owner takes the
// suggestion, types an own one, sends it as it is, or leaves it out. src/photos-dates.js writes it.
import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { count, thumb } from "./library-data-v3.js";
import { picture } from "./library-dupe-parts-v3.js";
import { button } from "./library-found-v3.js";
import { leave, save } from "./library-photos-parts-v3.js";
import { dateJobs, isBusy, writeDates } from "./library-photos-run-v3.js";
import { editsFor, fixed, fromField, lacks, missesCamera, missesDate, neighbours, stateOf, suggester, timeText, toField, whole } from "./library-photos-suggest-v3.js";
import { confirmDialog, toast } from "./v3-feedback.js";

const WHY = {
  type: "nothing can be written into this kind of file", special: "it has parts that would break, such as HDR or a moving picture", nothing: "it has these details already",
  large: "it is too large", gone: "it is no longer in Drive", changed: "it changed in the meantime", source: "Drive did not hand it out", version: "Drive could not keep the old version",
  picture: "the picture would not have stayed the same", write: "the file could not be read or written",
};
const AT_ONCE = 500; // as src/photos-dates.js has it

const editOf = (view, f) => view.pick.set[f.id];
const now = (view, f) => stateOf(f, editOf(view, f), dateJobs());
const open = (view, files) => files.filter((f) => !view.pick.off.has(f.id) && !fixed(f) && now(view, f).state === "open");
const guess = (view, f) => {
  if (view.guessOf !== view.of) Object.assign(view, { guessOf: view.of, guess: suggester(view.of), guessed: new Map() });
  if (!view.guessed.has(f.id)) view.guessed.set(f.id, fixed(f) ? {} : view.guess(f));
  return view.guessed.get(f.id);
};
function put(view, f, edit) {
  if (edit) view.pick.set[f.id] = edit;
  else delete view.pick.set[f.id];
}
function keep(view) {
  save(view);
  view.redraw();
}

// ---- One photo ----

const told = ({ taken, make, model }) => [taken && timeText(Date.parse(`${taken}Z`)), [make, model].filter(Boolean).join(" ")].filter(Boolean).join(" · ");
function lines(view, f) {
  if (view.pick.off.has(f.id)) return ["close", "Left out by you"];
  if (fixed(f)) return ["info", "Goes as it is", fixed(f)];
  const { state, why } = now(view, f);
  const edit = editOf(view, f);
  if (state === "failed") return ["alert", "Not written", `Because ${WHY[why] || WHY.write}.`];
  if (state === "running") return ["refresh", told(edit), "Is being written"];
  if (state === "written") return ["check-circle", told(edit), "Written"];
  if (state === "open") return ["edit", told(edit), f.mine ? "Not written yet" : "Not your file, so only the copy that is sent gets it"];
  const { at, why: reason, hint, cam } = guess(view, f);
  const maybe = [at && timeText(at), cam?.like.cam].filter(Boolean).join(" · ");
  if (maybe) return ["wand", `Maybe ${maybe}`, [at ? reason : hint, cam?.why].filter(Boolean).join(". ")];
  return ["calendar", missesDate(f) ? "No date inside" : "Names no camera", hint];
}

function acts(view, f) {
  const act = (icon, text, press, cls = "is-ghost") => {
    const b = button(`c-button ${cls} is-s`, press, i3(icon), text);
    b.dataset.file = `${text} ${f.id}`;
    b.setAttribute("aria-label", `${text}: ${f.name}`);
    return b;
  };
  if (view.pick.off.has(f.id)) return [act("retry", "Put back", () => leave(view, [f], false))];
  const out = act("close", "Leave out", () => leave(view, [f], true));
  if (fixed(f)) return [out];
  const { state } = now(view, f);
  if (state === "running" || (state === "written" && !lacks(f, editOf(view, f)))) return [];
  const own = act("edit", state === "none" || state === "written" ? "Fill in" : "Change", () => void ask(view, f), "is-secondary");
  if (state === "written") return [own];
  if (state !== "none") return [own, act("retry", "Send as it is", () => (put(view, f), keep(view)))];
  return [...(whole(f, guess(view, f)) ? [act("check", "Use this", () => void take(view, [f]), "is-secondary")] : []), own, out];
}

export function detail(view, f) {
  const [icon, title, text] = lines(view, f);
  return h("li", `b3-send-detail${view.pick.off.has(f.id) ? " is-off" : ""}`, picture(f), h("div", "", h("span", "t-caption b3-send-name", f.name), h("span", "t-label", i3(icon), title), ...(text ? [h("span", "t-caption", text)] : []), h("div", "b3-acts", ...acts(view, f))));
}

// The list names a camera in one piece. Its own file tells the maker and the model apart.
const cameras = new Map();
function apart({ id, cam }) {
  if (!cameras.has(cam)) cameras.set(cam, api(`/api/library/info/${encodeURIComponent(id)}`).then(({ exif }) => ({ make: exif?.cameraMake || "", model: exif?.cameraModel || cam }), () => cameras.delete(cam) && { make: "", model: cam }));
  return cameras.get(cam);
}
async function take(view, files) {
  const edits = await Promise.all(files.map(async (f) => {
    const { at, cam } = guess(view, f);
    const was = editOf(view, f);
    return [f, was, { ...(at && { taken: toField(at) }), ...(cam && (await apart(cam.like))) }];
  }));
  for (const [f, was, edit] of edits) if (editOf(view, f) === was) put(view, f, edit); // not over what was typed meanwhile
  keep(view);
}

// The files beside it, with what they know: a press takes the day and the camera of one.
function beside(view, f, fill) {
  const rows = neighbours(view.of, f).map((o) => {
    const b = button("b3-near", () => void fill(o), picture(o), h("span", "t-caption", o.taken ? timeText(o.taken) : "No date"), h("span", "t-caption", o.cam || "No camera"));
    b.setAttribute("aria-label", `Take the details of ${o.name}`);
    b.title = o.name;
    return h("li", "", b);
  });
  $("date-near").replaceChildren(...rows);
  $("date-beside").hidden = !rows.length;
}
function say(view, f) {
  const { at, why, hint, cam } = guess(view, f);
  const [first] = missesDate(f) && !at ? neighbours(view.of, f).filter((o) => o.taken) : [];
  const day = at ? why : first ? `${hint ? `${hint}. ` : ""}The time below is only a guess, from ${first.name}` : missesDate(f) && "No file beside it has a date";
  $("date-why").textContent = [day, cam?.why].filter(Boolean).map((line) => `${line}.`).join(" ");
  return at || first?.taken;
}

// The photo stays in a dialog of its own: the page behind is drawn again while a job runs.
let asked = 0; // the last camera that was asked for: an older answer, or one for a closed dialog, is dropped
async function ask(view, f) {
  const [date, make, model] = ["date-at", "date-make", "date-model"].map($);
  const edit = editOf(view, f) || {};
  const at = say(view, f);
  const camera = async (like, gently) => { // what the owner typed in the meantime stays
    const mine = ++asked;
    const known = await apart(like);
    if (mine === asked && !(gently && (make.value || model.value))) [make.value, model.value] = [known.make, known.model];
  };
  $("date-name").textContent = f.name;
  $("date-photo").replaceChildren(picture(f, "max"));
  $("date-photo").querySelector("img")?.addEventListener("error", (event) => (event.target.src = thumb(f)), { once: true });
  beside(view, f, (o) => {
    if (o.taken) date.value = toField(o.taken);
    return o.cam && camera(o);
  });
  $("date-when").hidden = !missesDate(f);
  $("date-camera").hidden = !missesCamera(f);
  date.value = edit.taken || (at ? toField(at) : "");
  date.max = toField(Date.now() + 86400_000);
  make.value = edit.make || "";
  model.value = edit.model || "";
  const { cam } = guess(view, f);
  if (cam && !editOf(view, f)) void camera(cam.like, true);
  const yes = await confirmDialog($("date-box"));
  asked++;
  if (!yes) return;
  const next = { taken: missesDate(f) ? fromField(date.value) : "", make: missesCamera(f) ? make.value.trim() : "", model: missesCamera(f) ? model.value.trim() : "" };
  put(view, f, Object.values(next).some(Boolean) ? next : null);
  keep(view);
}

// ---- A whole group, and writing ----

export function useAll(view, files) {
  const some = files.filter((f) => !view.pick.off.has(f.id) && !editOf(view, f) && whole(f, guess(view, f)));
  if (some.length < 2) return [];
  return [button("c-button is-ghost is-s", async () => {
    await take(view, some);
    toast("Filled in. Look through them before you write them into Drive.");
  }, i3("wand"), `Use ${some.length.toLocaleString("en")} suggestions`)];
}

async function write(view, files) {
  const theirs = files.filter((f) => !f.mine).length;
  $("write-title").textContent = `Write the details into ${count(files.length, "photo")}?`;
  $("write-body").textContent = `This changes ${files.length === 1 ? "the file" : "the files"} in your Drive, and exact copies with ${files.length === 1 ? "it" : "them"}. The picture itself stays the same. Drive keeps the version from before, which takes space, and you can go back to it there.${theirs ? ` ${count(theirs, "photo")} ${theirs === 1 ? "belongs" : "belong"} to somebody else: only the copy that is sent gets the details.` : ""} A photo that is in Google Photos already keeps its day there.`;
  if (!(await confirmDialog($("write-box")))) return;
  const job = await writeDates(editsFor(view.of, files, view.pick.set));
  if (!job) return;
  for (const f of files) view.pick.set[f.id].job = job;
  keep(view);
}

// How many photos have details that are not written yet, and the button for it.
export const openEdits = (view, files) => open(view, files).length;
export function writeBar(view, files) {
  const some = open(view, files).slice(0, AT_ONCE);
  if (!some.length || isBusy()) return [];
  const trial = some.find((f) => f.mine) || some[0]; // only the owner's own files show that Drive takes it
  const first = some.length > 1 && !dateJobs().some((j) => j.done);
  const one = first ? [button("c-button is-primary is-s", () => void write(view, [trial]), i3("edit"), "Try one photo")] : [];
  const all = button(`c-button ${first ? "is-secondary" : "is-primary"} is-s`, () => void write(view, some), i3("drive"), `Write ${some.length > 1 ? "all " : ""}${some.length.toLocaleString("en")} into Drive`);
  return [h("p", "c-notice is-neutral t-body-small b3-send-write", i3("edit", "c-notice__icon"), h("span", "c-notice__text", `${count(some.length, "photo")} ${some.length === 1 ? "has" : "have"} details that are not written yet. Sent now, ${some.length === 1 ? "it goes" : "they go"} without them.`), ...one, all)];
}
