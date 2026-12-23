// The facts under a drop or a share in the lists, the limits of a drop, and
// the totals of all links. Each one is [icon, text]. No page here, so the test can run it.

const plural = (n, word) => `${n.toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
const date = (at) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
const closes = (at, now) => at && ["clock", `${at < now ? "Closed" : "Closes"} ${date(at)}`];

// What a drop may take at most, and how far it is: only the limits that are set.
export function limits({ settings = {}, stats }) {
  return [
    ["Size", stats.bytes, settings.maxTotalBytes, fmtBytes],
    ["Files", stats.files, settings.maxTotalFiles, (n) => n.toLocaleString()],
    ["Upload visits", stats.sessions, settings.maxSessions, (n) => n.toLocaleString()],
  ].filter(([, , max]) => max).map(([name, used = 0, max, say]) => ({ name, part: Math.min(1, used / max), text: `${say(used)} of ${say(max)}` }));
}

export const dropNotes = (l, now = Date.now()) => [
  closes(l.expiresAt, now),
  l.hasPin && ["lock", "Password"],
  l.requireAuth && ["user", "Google sign-in"],
  l.stats.opens && ["eye", plural(l.stats.opens, "open")],
  l.stats.sessions && ["upload", plural(l.stats.sessions, "upload visit")],
  ...limits(l).map((x) => ["sliders", x.name === "Size" ? x.text : `${x.text} ${x.name.toLowerCase()}`]),
].filter(Boolean);

function indexNote({ mode, index }) {
  if (mode === "redirect") return null;
  if (index?.active) return ["refresh", "Reading the folder"];
  if (index?.last?.status === "failed") return ["alert", "Couldn’t read the folder"];
  return index?.files == null && ["hourglass", "Not read yet"];
}

export function shareNotes(x, now = Date.now()) {
  const names = (x.folderNames || []).filter(Boolean);
  const more = names.length > 1 ? ` +${names.length - 1}` : "";
  const { views = 0, downloads = 0, bytes = 0 } = x.stats;
  return [
    indexNote(x),
    names.length && (more || names[0] !== x.label) && ["folder", names[0] + more],
    closes(x.expiresAt, now),
    x.viewerCount && ["users", `${plural(x.viewerCount, "guest")} signed in`],
    views && ["images", `${plural(views, "file")} viewed`],
    downloads && ["download", `${plural(downloads, "download")}${bytes ? `, ${fmtBytes(bytes)}` : ""}`],
  ].filter(Boolean);
}

// Since the first link that still exists: a deleted link takes its numbers with it.
export function allTime({ totals: t = {}, links = [], shares = [] }) {
  const of = (key) => shares.reduce((n, x) => n + (x.stats[key] || 0), 0);
  return [
    ["inbox", plural(links.length, "drop")],
    ["eye", `${plural(t.opens || 0, "open")} of drops`],
    ["upload", plural(t.sessions || 0, "upload visit")],
    ["file-text", `${plural(t.files || 0, "file")} received, ${fmtBytes(t.bytes || 0)}`],
    ["share", plural(shares.length, "share")],
    ["images", `${plural(of("opens"), "open")} of shares`],
    ["download", `${plural(of("downloads"), "download")}, ${fmtBytes(of("bytes"))}`],
  ];
}
