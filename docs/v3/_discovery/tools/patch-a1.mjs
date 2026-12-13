// Phase A review fixes (agy round 1), applied by W-ID to phase-a-rows.json.
// Writes the list of touched IDs to patch-a1-ids.json so Notion can be synced.
import fs from "node:fs";
import path from "node:path";

const D = process.argv[2];
const file = path.join(D, "phase-a-rows.json");
const rows = JSON.parse(fs.readFileSync(file, "utf8"));
const byId = new Map(rows.map((r) => [r.id, r]));
const touched = new Set();
const set = (id, patch) => {
  const r = byId.get(id);
  if (!r) throw new Error(`no ${id}`);
  for (const [k, v] of Object.entries(patch)) r[k] = typeof v === "function" ? v(r[k], r) : v;
  touched.add(id);
};
const addCheck = (c) => (cs) => [...new Set([...cs, c])];

// Friendliness-check mapping that hid shortfalls.
set("W-052", { checks: addCheck("UP-4") });
set("W-105", { checks: addCheck("BR-1") });
set("W-126", { checks: addCheck("BR-1") });
set("W-027", { checks: addCheck("UP-1") });
set("W-147", { status: "confusing", lacks: (l) => `${l} Only images are preloaded; the neighbouring videos are not pre-warmed, so they start cold.`.trim() });
set("W-175", { checks: addCheck("GA-6") });
set("W-183", { checks: addCheck("GA-6") });
set("W-098", { checks: addCheck("GF-1") });

// Factual corrections.
set("W-118", { lacks: "Deep paths only scroll sideways, with no collapsed middle. The URL hash is a chain of opaque 16-character folder tokens (hashed, src/share.js:270-271), so it is safe but means nothing to a person reading or sharing the link." });
set("W-045", { lacks: (l) => `${l} Note: "Retry N failed" and the automatic resume after going back online also revive canceled files, through retryAll() (see W-049, W-050).` });
set("W-219", { lacks: "Pause, archive, sign-in off and delete have no undo. Delete shows a confirm dialog, but share delete never checks the server's answer, so a failed delete looks like success. 'Clear orphaned media' deletes R2 objects with no confirmation at all. Nothing asks for a typed name before an irreversible action." });

// Duplicate: W-211 is the same section as W-205.
set("W-205", { evidence: (e) => `${e}; merged from W-211 (retired as a duplicate)` });
const dup = rows.findIndex((r) => r.id === "W-211");
rows.splice(dup, 1);
touched.add("W-211");

// Shared handlers graded the same wherever they appear.
set("W-348", { status: "confusing", severity: "high" });
set("W-341", { status: "buggy", severity: "medium" });
set("W-165", { status: "confusing", verdict: "change", severity: "medium", lacks: (l) => `${l} Paging inside the viewer fails silently once the folder token expires, does not page in multi-folder views, and leaves the filmstrip without the new items (W-163).`.trim() });

// Blocker rubric: data loss, privacy/security exposure, or a task a guest cannot complete.
for (const id of ["W-066", "W-404", "W-387", "W-391", "W-379", "W-135"]) set(id, { severity: "blocker" });

// Consistent severities.
set("W-102", { severity: "high" });
for (const id of ["W-230", "W-243", "W-325", "W-096"]) set(id, { severity: "medium" });
for (const id of ["W-068", "W-069", "W-086"]) set(id, { verdict: "change" });
set("W-397", { verdict: "new" });
set("W-349", { lacks: "Does not exist yet. Today the owner reads four separate tabs (Video previews, Image archive, Pipelines, Alerts & log) to answer 'is anything stuck?'." });
for (const id of ["W-350", "W-351"]) set(id, { area: "Admin – overview" });
set("W-195", { lacks: (l) => l.replace("13 destinations", "12 nav entries (10 destinations plus 2 create buttons)") });
set("W-258", { lacks: (l) => l.replace("13 nav destinations", "10 nav destinations") });

// Observed-via audit.
for (const id of ["W-015", "W-016"]) set(id, { evidence: (e) => `${e}; legal-privacy-default-1440.png, legal-privacy-default-375.png, legal-terms-default-1440.png` });
for (const r of rows) {
  if (!r.area.startsWith("Share") || r.observed !== "live+code") continue;
  if (/notfound|O10\b/.test(r.evidence)) continue;
  r.observed = "fixture+code";
  touched.add(r.id);
}

// Missing guest, admin and e-mail states.
const base = { observed: "code-only", repro: "", v3refs: "none", good: "None", verdict: "new", status: "should-exist" };
const add = [
  ["Drop gate: blocked guest screen", "Drop – gate", ["Guest uploader"], "Admin bans (W-286, W-290) exist, but a banned guest gets a generic error rather than a screen that says the link is not available to them and who to contact.", "A blocked person needs a clear, non-accusing end state instead of a broken-looking page.", "high", ["GF-3"]],
  ["Drop gate: sign-in and PIN together, and switching Google account", "Drop – gate", ["Guest uploader"], "When a drop needs both Google sign-in and a PIN, the order and the account-switch path are not designed.", "Guests with several Google accounts must be able to fix a wrong account without losing the link.", "medium", ["GF-1"]],
  ["Uploader: file-count and session limits reached", "Drop – upload", ["Guest uploader"], "Max files and max sessions can be set per link (W-222), but the guest sees no plain message when a limit stops them.", "A guest who hits a limit must know what happened and whom to ask.", "high", ["UP-2"]],
  ["Uploader: link closes or Drive fills mid-upload", "Drop – upload", ["Guest uploader"], "If the owner pauses or expires the link, or Drive runs out of space during an upload, the queue has no designed stop state.", "Guests need to know which files arrived and that the rest will not, instead of an endless retry.", "high", ["UP-3", "UP-5"]],
  ["Uploader: browser storage or cookies blocked", "Drop – upload", ["Guest uploader"], "Resume depends on IndexedDB and the session on cookies; private modes that block them are not explained.", "Guests in strict browsers should be told that resume will not work and the upload must finish in one go.", "medium", ["UP-6"]],
  ["Gallery: search by file name", "Share – gallery", ["Guest viewer"], "Large shares can only be scrolled and sorted; there is no way to find a file by name.", "A guest looking for one photo in hundreds needs to type part of its name.", "medium", ["BR-2"]],
  ["Gallery: signed-in account indicator and sign-out", "Share – gallery", ["Guest viewer"], "When a share requires Google sign-in, the gallery does not show which account is signed in or offer sign-out.", "Guests on shared devices must see whose identity is recorded and be able to leave.", "medium", ["GA-1"]],
  ["Download: one folder as a ZIP", "Share – download", ["Guest viewer"], "Download all covers the whole share; there is no per-folder ZIP.", "Guests often want one event folder, not the whole share.", "medium", ["SD-4"]],
  ["Download: ZIP too large, with a fallback", "Share – download", ["Guest viewer"], "When a selection is too big for one ZIP, there is no guidance or split.", "Guests need a working path for very large downloads instead of a failed one.", "medium", ["SD-4"]],
  ["Admin: Google Drive connection health and reconnect", "Admin – overview", ["Admin"], "If the Drive refresh token is revoked or expires, uploads and galleries fail, and the admin has no status card or reconnect action.", "The owner must see at once that Drive is disconnected and fix it in one place.", "blocker", []],
  ["Shares: per-share 'Show photo location' setting", "Admin – shares", ["Admin"], "GPS is always shown (W-156); there is no owner control to allow it per share.", "Location is sensitive; it should be off by default and enabled only deliberately.", "high", ["VW-4"]],
  ["Admin: owner profile and global settings", "Admin – overview", ["Admin"], "The owner's display name, contact line and default link settings are not editable in one place, so guest pages cannot say whose link it is (W-104).", "Every guest page needs to show whose drop or share this is and whom to contact.", "high", ["GA-1", "UP-1", "GF-3"]],
  ["Drops and shares: search, filter and drop-to-share links", "Admin – drops", ["Admin"], "The link lists have no search or filter, and a drop and the share made from its folder are not linked to each other.", "With dozens of links the owner needs to find one in seconds.", "medium", ["AD-1", "AD-3"]],
  ["Admin sign-in: wrong Google account", "Admin – overview", ["Admin"], "Signing in with an account other than the admin e-mail gives no clear message or switch-account path.", "The owner must recover from picking the wrong account without guessing.", "medium", []],
  ["People: delete a guest's data", "Admin – people/activity", ["Admin"], "There is no way to erase one person's records, which the privacy page implies is possible (W-017).", "Guests may ask for their data to be removed; the owner needs one action to do it.", "medium", ["AD-6"]],
  ["E-mail: Drive disconnected or budget paused", "E-mail", ["Admin", "System"], "No e-mail warns the owner when Drive access fails, an upload budget pauses a link, or preview runs keep failing.", "The owner should learn about a broken service before a guest does.", "high", []],
];
let next = Math.max(...rows.map((r) => Number(r.id.slice(2)))) + 1;
for (const [feature, area, role, lacks, need, severity, checks] of add) {
  const id = `W-${String(next++).padStart(3, "0")}`;
  rows.push({ ...base, id, feature, area, role, kind: area.startsWith("E-mail") ? "e-mail" : "flow", what: "Does not exist today.", lacks, need, severity, checks, evidence: "agy review round 1; inventory.md" });
  touched.add(id);
}

fs.writeFileSync(file, JSON.stringify(rows, null, 2));
fs.writeFileSync(path.join(D, "patch-a1-ids.json"), JSON.stringify([...touched].sort()));
console.log(`rows ${rows.length}; touched ${touched.size}`);
