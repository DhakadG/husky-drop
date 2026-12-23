// The orders photos can have, for the library and for the guests. No DOM.

// The camera's clock has no time zone, so `at` is moved to look like one too.
export const onClock = (ms) => ms - new Date(ms).getTimezoneOffset() * 60_000; // a moment, as this place's clock showed it
export const whenTaken = (f) => f.taken || (f.at ? onClock(f.at) : 0);
const byName = (a, b) => a.name.localeCompare(b.name, undefined, { numeric: true });

export const FILE_ORDER = {
  taken: (a, b) => whenTaken(b) - whenTaken(a) || byName(a, b),
  "taken-old": (a, b) => whenTaken(a) - whenTaken(b) || byName(a, b),
  added: (a, b) => b.added - a.added || byName(a, b),
  name: byName,
  custom: byName,
};

// Drive cannot sort by the time a photo was taken. The closest it has is the time of
// the last change; the pages then load the whole folder and sort it themselves.
const FROM_DRIVE = { taken: "new", "taken-old": "old", new: "new", old: "old", size: "size", added: "added" };
export const driveOrder = (sort) => FROM_DRIVE[sort] || "";
export const needsAll = (sort) => sort === "taken" || sort === "taken-old";

// Folders have no time of their own: the newest or oldest file in them counts.
export const folderSort = (sort) => ({ taken: "new", added: "new", "taken-old": "old" })[sort] || sort;
export const byPlace = (a, b) => (a.pos ?? 1e9) - (b.pos ?? 1e9) || byName(a, b); // new folders go to the end
