// Which files of the index are copies of each other. No DOM.
import { isVideo } from "./library-data-v3.js";

const several = (map) => [...map].filter(([, copies]) => copies.length > 1);

// Drive's checksum and the size decide; the server compares them again before
// anything goes. A file without a checksum has a revision that starts with "m".
export function duplicates({ all, folders }, apart = new Set(), keepers = new Map()) {
  const places = new Map(folders.map((f) => [f.id, f]));
  const copyOf = (f) => {
    const folder = places.get(f.in);
    const place = folder?.names.join(" / ") || (f.mine ? "My Drive" : "Shared with me");
    return { ...f, place: f.hid ? `${place} · not in the timeline` : place, owner: f.mine ? "" : folder?.owner || "someone else" };
  };
  const files = all.filter((f) => f.size && !f.rev.startsWith("m"));
  const exact = several(Map.groupBy(files, (f) => `${f.rev}-${f.size}`)).filter(([, copies]) => copies.some((f) => f.mine)).map(([key, list]) => {
    // The owner's oldest copy stays: a copy of somebody else can disappear any day. One that
    // shows in the timeline goes before one that does not, or the photo would leave the timeline.
    const copies = list.map(copyOf).sort((a, b) => b.mine - a.mine || !!a.hid - !!b.hid || a.added - b.added);
    const keep = copies.find((f) => f.mine && f.id === keepers.get(key)) || copies[0];
    const extra = copies.filter((f) => f.mine && f !== keep);
    return { key, name: keep.name, size: keep.size, video: isVideo(keep), copies, keep, extra, free: extra.length * keep.size };
  });
  const alike = several(Map.groupBy(files, (f) => `${f.name.toLowerCase()}|${f.size}`)).filter(([, copies]) => new Set(copies.map((f) => f.rev)).size === copies.length)
    .map(([key, list]) => ({ key, name: list[0].name, size: list[0].size, video: isVideo(list[0]), copies: list.map(copyOf), extra: [], free: 0 }));
  return [...exact, ...alike].filter((g) => !apart.has(g.key));
}

// The groups with a copy in this folder or below it, or in one of several: "a,b".
export function inFolder(groups, { byId }, folder) {
  const known = new Map(folder.split(",").map((id) => [id, true]));
  const below = (id, depth = 0) => {
    if (!known.has(id)) known.set(id, !!byId.get(id) && depth < 40 && below(byId.get(id).in, depth + 1));
    return known.get(id);
  };
  return groups.filter((g) => g.copies.some((f) => below(f.in)));
}

export const freeable = (groups) => ({ groups: groups.filter((g) => g.extra.length), bytes: groups.reduce((n, g) => n + g.free, 0) });

// What can be freed comes first, then files that only look the same.
export function arrange(groups, { sort = "size", type = "" } = {}) {
  const wanted = groups.filter((g) => !type || g.video === (type === "video"));
  const newest = (g) => Math.max(...g.copies.map((f) => f.added));
  return wanted.sort((a, b) => !!b.keep - !!a.keep || !!b.free - !!a.free || (sort === "size" ? b.free - a.free || b.size - a.size : newest(b) - newest(a)));
}
