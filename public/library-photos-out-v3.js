// "To Google Photos": what the owner may leave out, and every file that does not go, with the reason.
import { h, i3 } from "./admin-dom-v3.js";
import { address, count } from "./library-data-v3.js";
import { label, picture } from "./library-dupe-parts-v3.js";
import { button } from "./library-found-v3.js";
import { folderLink, isMoving, setApartKeys, trashFrom } from "./library-duplicates-v3.js";
import { bytes, elsewhere, maybes, sameBytes } from "./library-photos-data-v3.js";
import { detail, useAll } from "./library-photos-dates-v3.js";
import { going, go, leave, line, lookButton, opened, save, section, tile } from "./library-photos-parts-v3.js";

const OUT = {
  hidden: ["eye-off", "Kept out of the timeline"],
  raw: ["raw", "RAW files"],
  copies: ["copy", "Second copies of the same file"],
  kind: ["file", "Formats Google Photos does not take"],
  large: ["archive", "Larger than Google Photos takes"],
};

const group = (row, more) => h("li", "", row, ...more);

function maybe(view, m) {
  const goes = going(view, m.files);
  const act = button(`c-button is-s ${goes.length ? "is-secondary" : "is-ghost"}`, () => leave(view, m.files, goes.length > 0), i3(goes.length ? "close" : "retry"), goes.length ? "Leave out" : "Put back");
  act.setAttribute("aria-label", `${goes.length ? "Leave out" : "Put back"}: ${m.name}`);
  const text = `${count(m.files.length, "file")} · ${fmtBytes(bytes(m.files))}${goes.length ? "" : " · left out"}`;
  const key = `maybe ${m.id}`;
  const fill = m.id === "nodate" || m.id === "nocam";
  const list = fill ? opened(view, key, m.files, (f) => detail(view, f), "b3-send-details") : opened(view, key, m.files, (f) => tile(view, f, key, true));
  return group(line(m.icon, m.name, text, ...(fill ? useAll(view, m.files) : []), lookButton(view, key, m.name), act), list);
}

export function unsure(view, files) {
  const groups = maybes(files);
  return groups.length ? [section("Maybe not these", "They go too, unless you leave them out.", ...groups.map((m) => maybe(view, m)))] : [];
}

// ---- Not going ----

const still = (f, text = "") => h("li", "", picture(f), h("span", "t-caption b3-send-name", f.name), ...(text ? [h("span", "t-caption", text)] : []));
const DETAIL = { large: (f) => fmtBytes(f.size), kind: (f) => f.name.match(/\.([^.]+)$/)?.[1].toUpperCase() || f.mime };

// What the trash may take: the owner's own copies of a file that is the owner's too.
const spare = (pairs) => {
  const apart = setApartKeys();
  return apart ? pairs.filter(({ keep }) => keep.mine && !apart.has(sameBytes(keep))).map(({ keep, extra }) => ({ keep, extra: extra.filter((f) => f.mine) })).filter((g) => g.extra.length) : [];
};
function trash(view, pairs, text) {
  const groups = spare(pairs);
  const n = groups.reduce((sum, g) => sum + g.extra.length, 0);
  return n ? [Object.assign(button("c-button is-ghost is-s", () => trashFrom(groups, view.redraw), i3("trash"), text || `Trash ${count(n, "copy", "copies")}`), { disabled: isMoving() })] : [];
}

function swap(view, { keep, extra }, f) {
  for (const one of [keep, ...extra]) for (const set of [view.pick.first, view.pick.off]) set.delete(one.id);
  view.pick.first.add(f.id);
  view.of = null; // sort again
  save(view);
  view.redraw();
}

// One file and its copies. The bytes are the same, so only one of them can go.
function twins(view, pair, away) {
  const { keep, extra } = pair;
  const place = (f) => view.places.get(f.in) || "My Drive";
  const send = (f) => {
    const use = button("c-button is-ghost is-s", () => swap(view, pair, f), "Send this one");
    use.setAttribute("aria-label", `Send the copy in ${place(f)} of ${f.name}`);
    return use;
  };
  const mark = (f) => {
    if (f !== keep) return away ? [label("other", "copy", "Also here")] : [label("other", "copy", "Same file, skipped"), send(f)];
    return view.pick.off.has(f.id) ? [label("other", "close", "Left out by you")] : [label("keep", "check", "This one goes")];
  };
  const one = (f) => h("li", "", picture(f), h("span", "t-caption b3-send-name", f.name), h("span", "t-caption", place(f)), ...mark(f));
  return h("li", "b3-send-twins", h("ul", "", ...[keep, ...extra].map(one)), ...trash(view, [pair], extra.length > 1 ? "Trash the others" : "Trash the other one"));
}

function copies(view, why, name, icon, pairs) {
  const key = `out ${why}`;
  const n = pairs.reduce((sum, p) => sum + p.extra.length, 0);
  return group(line(icon, name, why === "away" ? `${count(pairs.length, "file")} that ${pairs.length === 1 ? "goes" : "go"}` : count(n, "file"), lookButton(view, key, name), ...(why === "away" ? [] : trash(view, pairs))), opened(view, key, pairs, (pair) => twins(view, pair, why === "away"), "b3-send-pairs"));
}

// Copies of what goes, in other folders. They change nothing here, but this is where one sees them.
export function alsoElsewhere(view, sorted) {
  const pairs = elsewhere(view.of, sorted, setApartKeys() || undefined);
  return pairs.length ? [section("More than once in your Drive", "Google Photos gets each file once. This is about the space in Drive.", copies(view, "away", "Also in another folder", "copy", pairs), h("li", "", folderLink(view.group, "All copies on the page of duplicates")))] : [];
}

function reason(view, why, { out, alone, pairs }) {
  const [icon, name] = OUT[why];
  if (why === "copies") return copies(view, why, name, icon, pairs);
  const key = `out ${why}`;
  const note = why === "raw" && alone ? ` · ${alone.toLocaleString("en")} without a photo beside them` : "";
  const acts = why === "hidden" ? [go(address("hidden"), "c-button is-ghost is-s", "Change")] : [];
  const row = line(icon, name, `${count(out[why].length, "file")}${note}`, lookButton(view, key, name), ...acts);
  return group(row, opened(view, key, out[why], (f) => still(f, DETAIL[why]?.(f))));
}

export function notGoing(view, sorted) {
  const mine = sorted.files.filter((f) => view.pick.off.has(f.id));
  const rows = Object.keys(OUT).filter((why) => sorted.out[why].length).map((why) => reason(view, why, sorted));
  if (mine.length) rows.unshift(group(line("close", "Left out by you", `${count(mine.length, "file")} · press one to put it back`, lookButton(view, "out mine", "what you left out")), opened(view, "out mine", mine, (f) => tile(view, f, "out mine", true))));
  const n = mine.length + Object.values(sorted.out).reduce((sum, files) => sum + files.length, 0);
  return n ? [section("Not going", `${count(n, "file")} ${n === 1 ? "stays" : "stay"} out, and this is why.`, ...rows)] : [];
}
