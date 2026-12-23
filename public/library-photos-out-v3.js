// "To Google Photos": what the owner may leave out, and every file that does not go, with the reason.
import { h, i3 } from "./admin-dom-v3.js";
import { address, count } from "./library-data-v3.js";
import { label, picture } from "./library-dupe-parts-v3.js";
import { button } from "./library-found-v3.js";
import { bytes, maybes } from "./library-photos-data-v3.js";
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
  return group(line(m.icon, m.name, text, lookButton(view, key, m.name), act), opened(view, key, m.files, (f) => tile(view, f, key, true)));
}

export function unsure(view, files) {
  const groups = maybes(files);
  return groups.length ? [section("Maybe not these", "They go too, unless you leave them out.", ...groups.map((m) => maybe(view, m)))] : [];
}

// ---- Not going ----

const still = (f, text = "") => h("li", "", picture(f), h("span", "t-caption b3-send-name", f.name), ...(text ? [h("span", "t-caption", text)] : []));
const DETAIL = { large: (f) => fmtBytes(f.size), kind: (f) => f.name.match(/\.([^.]+)$/)?.[1].toUpperCase() || f.mime };

// One file and its copies. The bytes are the same, so only one of them can go.
function twins(view, places, { keep, extra }) {
  const swap = (f) => {
    for (const one of [keep, ...extra]) for (const set of [view.pick.first, view.pick.off]) set.delete(one.id);
    view.pick.first.add(f.id);
    view.of = null; // sort again
    save(view);
    view.redraw();
  };
  const one = (f) => {
    const use = button("c-button is-ghost is-s", () => swap(f), "Send this one");
    use.setAttribute("aria-label", `Send the copy in ${places(f)} of ${f.name}`);
    return h("li", "", picture(f), h("span", "t-caption b3-send-name", f.name), h("span", "t-caption", places(f)), ...(f === keep ? [view.pick.off.has(f.id) ? label("other", "close", "Left out by you") : label("keep", "check", "This one goes")] : [label("other", "copy", "Same file, skipped"), use]));
  };
  return h("li", "b3-send-twins", h("ul", "", ...[keep, ...extra].map(one)));
}

function reason(view, why, { out, alone, pairs }) {
  const [icon, name] = OUT[why];
  const key = `out ${why}`;
  const note = why === "raw" && alone ? ` · ${alone.toLocaleString("en")} without a photo beside them` : "";
  const acts = why === "hidden" ? [go(address("hidden"), "c-button is-ghost is-s", "Change")] : [];
  const row = line(icon, name, `${count(out[why].length, "file")}${note}`, lookButton(view, key, name), ...acts);
  if (why !== "copies") return group(row, opened(view, key, out[why], (f) => still(f, DETAIL[why]?.(f))));
  const { byId } = view.of;
  return group(row, opened(view, key, pairs, (pair) => twins(view, (f) => byId.get(f.in)?.name || "My Drive", pair), "b3-send-pairs"));
}

export function notGoing(view, sorted) {
  const mine = sorted.files.filter((f) => view.pick.off.has(f.id));
  const rows = Object.keys(OUT).filter((why) => sorted.out[why].length).map((why) => reason(view, why, sorted));
  if (mine.length) rows.unshift(group(line("close", "Left out by you", `${count(mine.length, "file")} · press one to put it back`, lookButton(view, "out mine", "what you left out")), opened(view, "out mine", mine, (f) => tile(view, f, "out mine", true))));
  const n = mine.length + Object.values(sorted.out).reduce((sum, files) => sum + files.length, 0);
  return n ? [section("Not going", `${count(n, "file")} of this folder ${n === 1 ? "stays" : "stay"} out, and this is why.`, ...rows)] : [];
}
