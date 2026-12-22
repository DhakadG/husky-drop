// Which folders and files stay out of the timeline. No DOM: anything that takes
// photos from the library (the timeline, later an import) asks the same rule.
import { RAW } from "./library-data-v3.js";

// rules: { folders: { id: "all" | "only" | "show" }, files: { id: "hide" | "show" } }
//   "all"   this folder and everything below it
//   "only"  just the files right in this folder
//   "show"  in the timeline, although a folder above is not
export const NO_RULES = { folders: {}, files: {} };
const DEEP = 40;

// Returns the id of the folder or file whose rule keeps `f` out, or "". The
// file's own rule wins, then the one of the nearest folder.
export function hider(byId, { folders = {}, files = {} } = NO_RULES) {
  const known = new Map();
  const above = (id, depth) => {
    if (!id || depth > DEEP) return "";
    if (folders[id]) return folders[id] === "all" ? id : "";
    return above(byId.get(id)?.in, depth + 1);
  };
  const folder = (id) => {
    if (!known.has(id)) known.set(id, folders[id] === "only" ? id : above(id, 0));
    return known.get(id);
  };
  return { folder, file: (f) => (files[f.id] ? (files[f.id] === "hide" ? f.id : "") : folder(f.in)) };
}

// The rule that switches a folder on or off: none where the folders above already say so.
export function ruleFor(byId, rules, id, inTimeline) {
  if (!inTimeline) return "all";
  return hider(byId, { folders: { ...rules.folders, [id]: "" } }).folder(id) ? "show" : "";
}

// What is in each folder with all its subfolders: { n, out, raw, from, to }.
export function totals({ all, byId }) {
  const sums = new Map();
  for (const f of all) {
    for (let id = f.in, depth = 0; id && depth < DEEP; id = byId.get(id)?.in, depth += 1) {
      const s = sums.get(id) || { n: 0, out: 0, raw: 0, from: Infinity, to: 0 };
      s.n += 1;
      if (f.hid) s.out += 1;
      if (RAW.test(f.name)) s.raw += 1;
      if (f.taken) [s.from, s.to] = [Math.min(s.from, f.taken), Math.max(s.to, f.taken)];
      sums.set(id, s);
    }
  }
  return sums;
}

// Folders that look like a job for somebody: many photos, a good part of them RAW, all
// within three days. The owner's own trips can look the same, so this only suggests.
const SHOOT = { files: 100, raw: 0.3, ms: 3 * 86400_000 };
export function shoots({ folders, byId }, sums, rules) {
  const fits = (id) => {
    const s = sums.get(id);
    return !!s && s.n >= SHOOT.files && s.raw / s.n >= SHOOT.raw && s.to > 0 && s.to - s.from <= SHOOT.ms;
  };
  const free = hider(byId, rules);
  return folders.filter((f) => fits(f.id) && !fits(f.in) && !rules.folders?.[f.id] && !free.folder(f.id))
    .sort((a, b) => sums.get(b.id).n - sums.get(a.id).n);
}
