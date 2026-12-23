// "To Google Photos" without a folder in the address: choose one folder, or several from anywhere.
import { $, h, i3 } from "./admin-dom-v3.js";
import { address, count } from "./library-data-v3.js";
import { button } from "./library-found-v3.js";
import { totals } from "./library-hidden-data-v3.js";
import { index } from "./library-index-v3.js";
import { record, wentTo } from "./library-photos-albums-v3.js";
import { runs } from "./library-photos-run-v3.js";
import { focused, go, section } from "./library-photos-parts-v3.js";

const ROWS_MAX = 80;
const picked = new Set(); // folder ids
const open = new Set();
let find = "";
let memo = {};

// Only folders with something to send, by the folder they are in.
function tree(data) {
  if (memo.data === data) return memo;
  const sums = totals(data); // with the subfolders: a trip often has its photos one level down
  const goes = (f) => (sums.get(f.id)?.n || 0) - (sums.get(f.id)?.out || 0);
  const folders = data.folders.filter(goes).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  return (memo = { data, goes, folders, below: Map.groupBy(folders, (f) => (f.names.length === 1 ? "" : f.in)) });
}

function row(f, all, redraw, flat) {
  const input = Object.assign(h("input", ""), { type: "checkbox", checked: picked.has(f.id) });
  input.dataset.file = `pick ${f.id}`;
  input.setAttribute("aria-label", `Choose ${f.names.join(" / ")}`);
  input.addEventListener("change", () => {
    picked.has(f.id) ? picked.delete(f.id) : picked.add(f.id);
    redraw();
  });
  const kids = flat ? [] : all.below.get(f.id) || [];
  const more = button("c-button is-ghost is-s", () => {
    open.has(f.id) ? open.delete(f.id) : open.add(f.id);
    redraw();
  }, i3(open.has(f.id) ? "chevron-down" : "chevron-right"));
  more.dataset.file = `open ${f.id}`;
  more.setAttribute("aria-expanded", String(open.has(f.id)));
  more.setAttribute("aria-label", `Folders in ${f.name}`);
  const where = flat && f.names.length > 1 ? `${f.names.slice(0, -1).join(" / ")} · ` : "";
  const label = h("label", "b3-send-album", h("span", "c-checkbox", input), i3("folder"), h("span", "b3-file-text", h("span", "t-label", f.name), h("span", "t-caption", `${where}${count(all.goes(f), "item")}${wentTo(f.id)}`)));
  return h("li", "", h("div", "b3-tree-row b3-send-pick", kids.length ? more : h("span", "b3-tree-gap"), label), ...(kids.length && open.has(f.id) ? [h("ul", "", ...kids.map((kid) => row(kid, all, redraw)))] : []));
}

function searchBox(redraw) {
  const input = Object.assign(h("input", ""), { type: "search", value: find, placeholder: "Find a folder", autocomplete: "off" });
  input.setAttribute("aria-label", "Find a folder");
  input.dataset.file = "find";
  input.addEventListener("input", () => {
    find = input.value;
    redraw();
  });
  return h("label", "d3-input b3-send-find", i3("search"), input);
}

function chosenBar(data, redraw) {
  const ids = [...picked].filter((id) => data.byId.has(id));
  if (!ids.length) return [];
  const names = ids.map((id) => data.byId.get(id).name).join(", ");
  const clear = button("c-button is-ghost is-s", () => {
    picked.clear();
    redraw();
  }, i3("close"), "Clear");
  return [h("div", "b3-send-chosen", h("span", "b3-file-text", h("span", "t-label", count(ids.length, "folder")), h("span", "t-caption", names)), clear, go(`${address("photos")}?group=${ids.join(",")}`, "c-button is-primary is-s", i3("eye"), "Look through"))];
}

export function drawPick(view) {
  const data = index.sure;
  const redraw = () => drawPick(view);
  const all = tree(data);
  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const path = (f) => f.names.join(" / ").toLowerCase();
  const hits = words.length ? all.folders.filter((f) => words.every((w) => path(f).includes(w))) : all.below.get("") || [];
  const back = focused($("dupes"));
  $("sum").textContent = "Choose one folder, or several from anywhere in your Drive. You see what would go before anything is sent.";
  const list = section("Your folders", hits.length > ROWS_MAX ? `The first ${ROWS_MAX} of ${hits.length.toLocaleString("en")}. Type more of the name.` : "Only folders with something in the timeline. A folder brings its subfolders.", ...hits.slice(0, words.length ? ROWS_MAX : undefined).map((f) => row(f, all, redraw, words.length > 0)));
  if (!hits.length) list.append(h("p", "t-body-small", words.length ? "No folder has that name." : "Nothing here can go to Google Photos."));
  $("dupes").replaceChildren(...runs(), ...record(redraw), searchBox(redraw), list, ...chosenBar(data, redraw));
  back();
}
