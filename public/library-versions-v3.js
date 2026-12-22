// The other half of the Duplicates page: one photo in several sizes or formats.
// Nothing goes from the list: a smaller file can be the edited one, so the owner compares first.
import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { count, extension } from "./library-data-v3.js";
import { added, label, picture } from "./library-dupe-parts-v3.js";
import { button } from "./library-found-v3.js";
import { crowded, spareBytes } from "./library-versions-data-v3.js";

const advice = new Map(); // group -> what Helium said, or "asking"
const SAID = { same: "Same picture.", edited: "One of these is an edit.", different: "These are not the same picture." };

const facts = (f) => `${f.w} × ${f.h} · ${extension(f.name)} · ${fmtBytes(f.size)}`;
const go = (el, href) => {
  el.href = href;
  el.dataset.go = "";
  return el;
};

function row(group) {
  const link = () => go(h("a", ""), `/library/duplicates?group=${encodeURIComponent(group.key)}`);
  const title = link();
  title.append(group.name);
  const compare = link();
  compare.className = "c-button is-secondary is-s";
  compare.append(i3("eye"), "Compare");
  const line = group.spare.length ? `${count(group.copies.length, "version")} · smaller ones take ${fmtBytes(spareBytes(group))}` : `${count(group.copies.length, "version")} · same size, different file`;
  return h("section", "b3-dupe", h("header", "", h("div", "", h("h2", "t-label", title), h("p", "t-caption", line)), compare),
    h("ul", "", ...group.copies.map((f) => h("li", "", picture(f), h("span", "t-caption", f.place), h("span", "t-caption", facts(f))))));
}

// Folders of exports, and the way back for the ones that were left out.
function folders(groups, { apart, places, leave }) {
  const line = (id, text, act, yes) => h("li", "", i3("folder"), h("span", "t-body-small", `${places.get(id)?.names.join(" / ") || "A folder"}${text}`), button("c-button is-ghost is-s", () => leave(id, yes), act));
  const rows = [
    ...crowded(groups).slice(0, 6).map((r) => line(r.id, ` · ${count(r.n, "smaller version")}`, "Leave out", true)),
    ...[...apart].filter((k) => k.startsWith("in:")).map((k) => line(k.slice(3), " · left out", "Put back", false)),
  ];
  return rows.length ? [h("section", "b3-dupe b3-crowd", h("div", "", h("h2", "t-label", "Folders made for small versions?"), h("p", "t-caption", "Exports for a client or for the web are there on purpose. Leave such a folder out, and only real doubles stay in this list. No file is touched.")), h("ul", "", ...rows))] : [];
}

export function drawVersions(groups, shown, page) {
  $("dupes").replaceChildren(...folders(groups, page), ...shown.map(row));
}

// ---- Side by side ----

async function ask(group, redraw) {
  advice.set(group.key, "asking");
  redraw();
  const said = await api("/api/library/duplicates/ask", "POST", { ids: group.copies.slice(0, 6).map((f) => f.id) }).catch((error) => ({ error: error.message }));
  advice.set(group.key, said);
  redraw();
}

function helium(group, redraw) {
  const said = advice.get(group.key);
  const again = Object.assign(button("c-button is-secondary is-s", () => ask(group, redraw), i3("wand"), said === "asking" ? "Helium is looking" : "Ask Helium which to keep"), { disabled: said === "asking" });
  const text = said?.same ? `${SAID[said.same]} ${said.why}` : said?.error ? `${said.error}.` : "Helium gets small pictures, sizes and types, no names. On its free plan Google may use them to improve its products.";
  const words = h("p", "t-body-small", text);
  words.setAttribute("role", "status");
  return h("div", "b3-helium", ...(said?.same ? [] : [again]), words);
}

function side(group, f, act) {
  const keeping = f === group.keep && (group.picked || group.spare.length > 0);
  const keep = button(`c-button ${keeping ? "is-subtle" : "is-secondary"} is-s`, () => act.keep(group, f), ...(keeping ? [i3("check"), "Keeping"] : ["Keep this"]));
  keep.setAttribute("aria-pressed", String(keeping));
  keep.disabled = act.busy;
  const open = Object.assign(h("a", "", picture(f, "max")), { href: f.link || `https://drive.google.com/file/d/${encodeURIComponent(f.id)}/view`, target: "_blank", rel: "noopener" });
  open.setAttribute("aria-label", `Open ${f.name} from ${f.place} in Google Drive`);
  const said = advice.get(group.key);
  const marks = [...(said?.keep === f.id && said.same !== "different" ? [label("keep", "wand", "Helium would keep this")] : []), ...(group.spare.includes(f) ? [label("trash", "trash", "Trash")] : [])];
  return h("li", "b3-dupe", open, h("span", "t-label", f.name), h("span", "t-caption", f.place), h("span", "t-caption", facts(f)), h("span", "t-caption", added(f)), h("span", "b3-marks", ...marks), keep);
}

export function drawCompare(group, act) {
  $("sum").textContent = `${group.name} · ${count(group.copies.length, "version")}`;
  const back = go(h("a", "c-button is-ghost is-s", i3("arrow-left"), "All versions"), "/library/duplicates");
  const trash = Object.assign(button("c-button is-secondary is-s", () => act.trash(group), i3("trash"), `Trash ${count(group.spare.length, "version")}`), { disabled: act.busy });
  $("dupes").replaceChildren(
    h("div", "b3-acts", back, ...(group.spare.length ? [trash] : []), button("c-button is-secondary is-s", () => act.apart(group), "Keep them all")),
    helium(group, act.redraw),
    h("ul", "b3-sides", ...group.copies.map((f) => side(group, f, act))),
    h("p", "t-caption", "Same name, shape and moment. Look before you trash: a smaller file can be the edited one."),
  );
}
