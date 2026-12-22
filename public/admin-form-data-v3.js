// The drop form's values and what the API wants, both ways. No DOM.

const GB = 1024 ** 3;
const NO_LIMIT = 5 * 1024 ** 4; // the server's cap; a drop set to it has no limit of its own
const DAY = 86400_000;
export const MAX_DAYS = 30; // the server closes nothing later than this

// parallel files, chunk size in MB, adapts to the connection
const SPEEDS = { auto: [4, 32, true], steady: [2, 16, false], balanced: [4, 32, false], fast: [6, 32, false], maximum: [8, 64, false] };
const THEME = ["welcome", "logoUrl", "backgroundUrl", "accentColor", "backgroundColor", "promoTitle", "promoText", "ctaLabel", "ctaUrl", "videoUrl"];
export const URLS = ["logoUrl", "backgroundUrl", "ctaUrl", "videoUrl"];

export const dayValue = (at) => {
  const d = new Date(at);
  return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, "0")).join("-");
};
const endOfDay = (day) => new Date(`${day}T23:59:59`).getTime();
const inGb = (bytes) => (bytes ? String(+(bytes / GB).toFixed(2)) : "");
const toBytes = (gb) => Math.round((Number(gb) || 0) * GB);

export const blank = (now = Date.now()) => ({
  label: "", folderId: "", folderName: "", closes: dayValue(now + 14 * DAY), access: "pin", both: false, pin: "",
  total: "", file: "", maxFiles: "", maxSessions: "", speed: "auto", perUploaderFolders: false,
  finish: true, start: false, slug: "", createShare: false,
  ...Object.fromEntries(THEME.map((k) => [k, ""])), accentColor: "#2f6bff", backgroundColor: "#eaf0f9",
});

export function fromLink(l) {
  const s = l.settings;
  const empty = blank();
  const speed = Object.keys(SPEEDS).find((k) => SPEEDS[k].join() === [s.concurrency, s.chunkMB, s.adaptiveConcurrency].join());
  return {
    ...empty, ...Object.fromEntries(THEME.map((k) => [k, l.theme[k] || empty[k]])),
    label: l.label, folderId: l.folderId || "", folderName: l.folderName || "", closes: l.expiresAt ? dayValue(l.expiresAt) : "",
    access: l.requireAuth ? "google" : l.hasPin ? "pin" : "anyone", both: l.requireAuth && l.hasPin,
    total: inGb(s.maxTotalBytes), file: s.maxTransferBytes >= NO_LIMIT ? "" : inGb(s.maxTransferBytes),
    maxFiles: s.maxTotalFiles ? String(s.maxTotalFiles) : "", maxSessions: s.maxSessions ? String(s.maxSessions) : "",
    speed: speed || "custom", perUploaderFolders: s.perUploaderFolders,
    finish: l.notify.enabled && l.notify.complete, start: l.notify.enabled && l.notify.start, slug: l.slug,
  };
}

const wantsPin = (v) => v.access === "pin" || (v.access === "google" && v.both);

// What stops the form from being sent, by field name.
export function problems(v, link = null, now = Date.now()) {
  const out = {};
  if (!v.label.trim()) out.label = "Give the drop a title guests will see.";
  if (v.closes && (!link || v.closes !== fromLink(link).closes)) {
    if (endOfDay(v.closes) <= now) out.closes = "Pick today or a later day.";
    else if (v.closes > dayValue(now + MAX_DAYS * DAY)) out.closes = `Pick a day in the next ${MAX_DAYS} days.`;
  }
  if (wantsPin(v) && !v.pin && !link?.hasPin) out.pin = "Set a password, or change who can open the drop.";
  for (const k of ["total", "file", "maxFiles", "maxSessions"]) if (v[k] && !(Number(v[k]) >= 0)) out[k] = "Use a number, or leave it empty.";
  for (const k of URLS) if (v[k] && !/^https:\/\/\S+\.\S+/i.test(v[k])) out[k] = "Use a full address that starts with https://";
  return out;
}

// For a new drop, everything. For a saved one only what was changed, so a limit
// that is not a round number, or a date, is never rewritten by an unrelated save.
// `old` is what the form showed when it opened: a browser may show a value its
// own way (a colour field turns #fff into black), and that is not a change.
export function toBody(v, link = null, old = link && fromLink(link)) {
  const changed = (...keys) => !old || keys.some((k) => v[k] !== old[k]);
  const body = {};
  if (changed("label")) body.label = v.label.trim();
  if (changed("folderId") && v.folderId) Object.assign(body, { folderId: v.folderId, folderName: v.folderName });
  if (changed("closes")) body.expiresAt = v.closes ? endOfDay(v.closes) : null;
  if (changed("access")) body.requireAuth = v.access === "google";
  if (wantsPin(v) && v.pin) body.pin = v.pin; // left empty: the saved one stays
  if (!wantsPin(v) && link?.hasPin) body.pin = "";

  const settings = {};
  if (changed("total")) settings.maxTotalBytes = toBytes(v.total);
  if (changed("file")) settings.maxTransferBytes = toBytes(v.file); // 0 is stored as the cap
  if (changed("maxFiles")) settings.maxTotalFiles = Number(v.maxFiles) || 0;
  if (changed("maxSessions")) settings.maxSessions = Number(v.maxSessions) || 0;
  if (changed("perUploaderFolders")) settings.perUploaderFolders = v.perUploaderFolders;
  if (changed("speed") && SPEEDS[v.speed]) [settings.concurrency, settings.chunkMB, settings.adaptiveConcurrency] = SPEEDS[v.speed];
  if (Object.keys(settings).length) body.settings = settings;

  if (changed("finish", "start")) body.notify = { enabled: v.finish || v.start, complete: v.finish, start: v.start };
  const theme = Object.fromEntries(THEME.filter((k) => changed(k)).map((k) => [k, v[k].trim()]));
  if (Object.keys(theme).length) body.theme = theme;
  if (!link) Object.assign(body, { slug: v.slug.trim(), createShare: v.createShare });
  return body;
}
