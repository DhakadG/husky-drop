// The Changes page: what was deleted, moved, renamed, copied or added in Drive
// since the read before the last one. It compares the two whole lists.
import { $, h, i3 } from "./admin-dom-v3.js";
import { amount, changes, headline, rowLine } from "./library-changes-data-v3.js";
import { address, thumb } from "./library-data-v3.js";
import { button, drawNotes, indexFailed, stage } from "./library-found-v3.js";
import { index, readBefore } from "./library-index-v3.js";
import { bones } from "./library-view-v3.js";

const ROWS_AT_ONCE = 50;
const KINDS = { deleted: ["trash", "Deleted"], moved: ["arrow-right", "Moved"], renamed: ["edit", "Renamed"], copied: ["copy", "Copied"], added: ["plus", "Added"] };
let memo = {};

// The picture of a deleted file is gone with it.
function picture(kind, { file }) {
  if (!file) return i3("folder");
  if (kind === "deleted" || !(file.thumb || file.pic)) return i3("file");
  const img = Object.assign(h("img"), { src: thumb(file), alt: "", loading: "lazy" });
  img.addEventListener("error", () => img.replaceWith(i3("image")));
  return img;
}

function row(kind, r) {
  const text = h("span", "b3-file-text", h("span", "t-label", (r.file || r.folder).name), h("span", "t-caption", rowLine(kind, r, memo.before, memo.after)));
  const kids = [h("span", "b3-file-icon", picture(kind, r)), text];
  if (kind === "deleted") return h("li", "", h("div", "b3-file", ...kids));
  const a = Object.assign(h("a", "b3-file", ...kids, i3("chevron-right")), { href: address((r.file ? r.file.in : r.folder.id) || "root") });
  a.dataset.go = "";
  return h("li", "", a);
}

function group(kind, rows, view, redraw) {
  const [icon, name] = KINDS[kind];
  const shown = rows.slice(0, view.rows[kind] || ROWS_AT_ONCE);
  const el = h("section", "b3-changes", h("h2", "t-label", i3(icon), `${name} · ${amount(rows)}`), h("ul", "b3-files", ...shown.map((r) => row(kind, r))));
  if (kind === "deleted") el.append(Object.assign(h("a", "c-button is-secondary is-s", i3("external"), "Open the Drive trash"), { href: "https://drive.google.com/drive/trash", target: "_blank", rel: "noopener noreferrer" }));
  if (rows.length > shown.length) el.append(button("c-button is-ghost is-s", () => {
    view.rows[kind] = shown.length + ROWS_AT_ONCE * 4;
    redraw();
  }, `Show more of ${rows.length.toLocaleString("en")}`));
  return el;
}

function compare(before) {
  if (memo.before !== before || memo.after !== index.data) memo = { before, after: index.data, found: changes(before, index.data) };
  return memo.found;
}

function wait(text) {
  $("sum").textContent = text;
  bones(false);
  $("bones").hidden = false;
}

// `view.before`: undefined until asked for, null when there is no earlier list.
function askBefore(view, redraw) {
  if (view.asking) return;
  view.asking = true;
  readBefore().then((before) => (view.before = before), (error) => {
    console.warn("The earlier list did not load.", error.message);
    view.failed = true;
  }).finally(() => {
    view.asking = false;
    redraw();
  });
}

export function drawChanges(view, redraw) {
  view.rows ||= {};
  $("title").textContent = "Changes in Drive";
  $("bones").hidden = $("chips").hidden = true;
  $("dupes").hidden = false;
  $("dupes").replaceChildren();
  $("stage").replaceChildren();
  index.news = ""; // seen now
  drawNotes();
  if (!index.data && index.error) return indexFailed();
  if (!index.data) return wait("Reading the list of your files");
  if (view.failed) {
    $("sum").textContent = "";
    return stage("alert", "Can’t load the earlier list", "Without it there is nothing to compare with.", button("c-button is-secondary", () => {
      view.failed = false;
      redraw();
    }, i3("retry"), "Try again"));
  }
  if (view.before === undefined) {
    askBefore(view, redraw);
    return wait("Comparing your files with the list from before");
  }
  show(view, redraw);
}

function show(view, redraw) {
  $("sum").textContent = "";
  if (!view.before) return stage("activity", "Nothing to compare yet", "Arukura reads your whole Drive each night. After the next one, this page shows what changed in between.");
  const found = compare(view.before);
  const since = `Since ${new Date(index.status.old?.at || Date.now()).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;
  if (!headline(found)) return stage("check-circle", "Nothing changed", `${since}, no photo, video or folder was deleted, moved, renamed, copied or added.`);
  $("sum").textContent = `${since} · ${headline(found)}`;
  $("dupes").replaceChildren(...Object.entries(found).filter(([, rows]) => rows.length).map(([kind, rows]) => group(kind, rows, view, redraw)));
}
