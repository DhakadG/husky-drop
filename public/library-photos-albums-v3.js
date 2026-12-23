// "To Google Photos": which album each part goes into, and what went where before (src/photos-plan.js).
import { h, i3 } from "./admin-dom-v3.js";
import { count } from "./library-data-v3.js";
import { button } from "./library-found-v3.js";
import { index } from "./library-index-v3.js";
import { ALBUM_MAX, lastAlbum, partOf, sourceOf } from "./library-photos-data-v3.js";
import { save, section } from "./library-photos-parts-v3.js";
import { lastOnes, theirAlbums, went } from "./library-photos-run-v3.js";

const day = (at) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const items = (n) => count(n, "item");
const keyOf = (view, a) => `${view.pick.by} ${a.key}`;
const ROWS = 4;
let all = false; // the whole record is open

// A name without a choice is from before there was a list: then it named the album of before, or a new one.
function chosen(view, a) {
  const key = keyOf(view, a);
  const name = view.pick.names[key]?.trim();
  return view.pick.to[key] ?? (name && (theirAlbums().find((t) => t.name === name)?.key || ""));
}

// Adds to each part of the plan: `to`, the album of before or "" for a new one, `name`, `last` (when it went there before) and what the server needs.
export function aimed(view, list) {
  const known = new Map(theirAlbums().map((a) => [a.key, a]));
  return list.map((a) => {
    const folders = [...new Set(a.files.map((f) => sourceOf(f, view.roots)))];
    const part = partOf(view.pick.by, view.roots, a.key);
    const last = lastAlbum({ went: went(), last: lastOnes() }, part, new Set(folders), a.name);
    const own = chosen(view, a);
    const to = own === "" || known.has(own) ? own : known.has(last?.album) ? last.album : "";
    const name = known.get(to)?.name || (view.pick.names[keyOf(view, a)] || "").trim() || a.name;
    return { ...a, was: a.name, to, name, there: known.get(to), last: to && last?.album === to ? last.at : 0, folders, part };
  });
}
// The server hears where each file comes from, so that it can keep the record.
export const parcel = (view, { to, name, folders, part, files }) => ({ to, name, folders, part, from: files.map((f) => folders.indexOf(sourceOf(f, view.roots))), files: files.map((f) => f.id) });
// After a start the record says where these go next time.
export function sent(view, albums) {
  for (const a of albums) for (const kept of [view.pick.to, view.pick.names]) delete kept[keyOf(view, a)];
  save(view);
}

function hint(a, goes) {
  if (a.there && a.there.n + goes > ALBUM_MAX) return ["alert", `${items(a.there.n)} went into it already. An album holds ${ALBUM_MAX.toLocaleString("en")}, so this can be too much`];
  if (a.last) return ["clock", `This went there before, last on ${day(a.last)}`];
  if (a.there) return ["check-circle", a.there.n ? `${items(a.there.n)} went into it already` : "Arukura made this album"];
  if (theirAlbums().some((t) => t.name.toLowerCase() === a.name.toLowerCase())) return ["info", "There is an album of this name. Choose it in the list to add to it"];
  return ["info", "A new album is made in Google Photos"];
}

export function chooser(view, a, goes) {
  const key = keyOf(view, a);
  const option = (value, text) => Object.assign(h("option", "", text), { value, selected: value === a.to });
  const select = h("select", "", option("", "New album"), ...theirAlbums().map((t) => option(t.key, `${t.name}${t.n ? ` · ${items(t.n)}` : ""}`)));
  select.dataset.file = `to ${key}`;
  select.setAttribute("aria-label", `Album in Google Photos for ${a.was}`);
  select.addEventListener("change", () => {
    view.pick.to[key] = select.value;
    save(view);
    view.redraw();
  });
  const name = Object.assign(h("input", ""), { type: "text", maxLength: 200, autocomplete: "off", value: view.pick.names[key] ?? a.was, placeholder: a.was });
  name.dataset.file = `name ${key}`;
  name.setAttribute("aria-label", `Name of the new album for ${a.was}`);
  name.addEventListener("input", () => { // kept at once: the page is drawn again while a job runs
    view.pick.to[key] = "";
    if (name.value.trim()) view.pick.names[key] = name.value;
    else delete view.pick.names[key];
    save(view);
  });
  name.addEventListener("change", view.redraw);
  const [icon, text] = hint(a, goes);
  return h("div", "b3-send-into", h("span", "d3-input", i3("images"), select), ...(a.to ? [] : [h("span", "d3-input", i3("edit"), name)]), h("p", "t-caption", i3(icon), text));
}

// ---- The record ----

const nameOf = (id) => index.sure?.byId.get(id)?.name || "a folder that is gone";
export function wentTo(folder) {
  const rows = went().filter((w) => w.folder === folder).sort((a, b) => b.at - a.at);
  return rows.length ? ` · went to ${rows[0].name}${rows.length > 1 ? ` and ${rows.length - 1} more` : ""}` : "";
}

// By album, the last one first. `within`: only these folders.
export function record(redraw, within) {
  const groups = [...Map.groupBy(went().filter((w) => !within || within.has(w.folder)), (w) => w.album || `${w.name} gone`).values()].map((rows) => rows.sort((a, b) => b.at - a.at));
  if (!groups.length) return [];
  const rows = groups.sort((a, b) => b[0].at - a[0].at).slice(0, all ? undefined : ROWS).map((list) => {
    const n = list.reduce((sum, w) => sum + w.n, 0);
    const from = [...new Set(list.map((w) => nameOf(w.folder)))];
    const text = `${items(n)} · ${day(list[0].at)}${list[0].gone ? " · you deleted this album" : ""}`;
    return h("li", "", h("div", "b3-tree-row", i3(list[0].gone ? "trash" : "images"), h("span", "b3-file-text", h("span", "t-label", list[0].name), h("span", "t-caption", text), h("span", "t-caption", `${from.length > 1 ? "Folders" : "Folder"}: ${from.slice(0, 4).join(", ")}${from.length > 4 ? ` and ${from.length - 4} more` : ""}`))));
  });
  const box = section("What went where", "Each folder, and the album in Google Photos that it went into.", ...rows);
  if (groups.length > ROWS) box.append(button("c-button is-ghost is-s", () => {
    all = !all;
    redraw();
  }, i3(all ? "chevron-down" : "chevron-right"), all ? "Show less" : `Show all ${groups.length}`));
  return [box];
}
