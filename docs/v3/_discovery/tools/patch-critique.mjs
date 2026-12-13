// Apply the code-verified corrections from phase-a-critique.md (2026-12-12).
import fs from "node:fs";
const f = new URL("../phase-a-rows.json", import.meta.url);
const rows = JSON.parse(fs.readFileSync(f, "utf8"));
const set = (id, patch) => { const r = rows.find((x) => x.id === id); if (!r) throw new Error(id); Object.assign(r, patch); };
set("W-412", {
  severity: "medium",
  what: "Resume records use IndexedDB behind try/catch: if it is unavailable, resume silently does nothing. public.js loads before drop.js and share.js and replaces localStorage and sessionStorage with a safe wrapper that falls back to memory, so blocked storage does not stop the page. The Google sign-in needs the hd_viewer cookie.",
  lacks: "Nothing tells the guest that resume is off. On sign-in links with cookies blocked, the guest returns from Google to the sign-in gate again with no explanation.",
  evidence: "drop-resume.js:16-34 (IDB guarded, silent), public.js:10-44 (safe storage wrapper), drop.html:155 (public.js loads before drop.js), share.html:191-193, auth.js:145 (viewer cookie), drop.js:59 (sign-in gate when no viewer)",
});
set("W-037", {
  lacks: "The server keeps only https: URLs for the logo, background and CTA (safeUrl), so javascript: URLs cannot get through. The video host check uses a substring match.",
  evidence: "drop.html:60-65, drop.js:359-374, drop.js:155, util.js:89-98 (safeUrl), util.js:353-362 (normalizeTheme)",
});
set("W-314", {
  repro: "1. Scan and pick a recipe. 2. Make the start call fail after planning succeeds (for example, the GitHub dispatch fails). 3. Click Start: an error flashes and a 'waiting for start' job stays in history. Note: starting while another job is running or pausing does not fail; the new job is queued (images-run.js:23, 45-50).",
});
set("W-047", {
  what: "Each file row moves through checking -> queued -> uploading ('{sent} / {size}', 'starting', 'checking previous upload') -> verifying -> done ('{size} · in Drive'), or skipped / warning / error / canceled.",
  lacks: "'checking' rows cannot be canceled; while the completion call retries, an item stays 'uploading' after its lane is freed, so more files look in progress than are. The planned 1.4 s fade of finished rows does not show: finished items go into a 'leaving' list that no render code reads. Needs a table: middle-truncated name, size, status, failed and in-progress first.",
  evidence: "drop-render.js:162, drop-state.js:58 (leaving), drop-queue.js:89-98, drop-queue.js:129-154, drop-queue.js:190-276, drop-queue.js:371-406",
});
set("W-386", {
  lacks: "Needs no PIN, does not check whether the link is paused, closed or over budget (no linkState call), and accepts any Drive file that lacks a dropLink property. Anyone with the slug can attach unrelated Drive files to a drop's history and e-mail.",
});
// Owner decisions 2026-12-13: keep hover zoom (T5); add the verified ban-check gap.
set("W-115", { verdict: "change", lacks: "Shown on touch devices where it does nothing, and it sits in the main toolbar. Owner decision (T5): keep it, move it into the View menu and hide it on touch." });
if (!rows.some((r) => r.id === "W-424")) rows.push({
  feature: "Ban check skips upload, progress and tracking routes",
  area: "Background jobs", role: ["Guest uploader", "Guest viewer", "System"], kind: "endpoint",
  what: "The Worker checks bans only on session, verify, link, preflight and the share list/media/download routes before routing.",
  status: "buggy", verdict: "change",
  good: "Banned guests cannot open a link, start an upload session or list and download share files.",
  lacks: "These routes skip the ban check: /api/complete, /api/progress, /api/opened, /api/client-error, /api/drop/track, /api/live/upload/*, /api/share/opened, /api/share/track, /api/share/warm, /api/share/zip-ticket and /api/share/thumb/*. A guest banned mid-upload can still finalise files on a session that was already issued, and keeps sending tracking events.",
  observed: "code-only", evidence: "src/worker.js:210-252 (ban regex at 211)", v3refs: "none", severity: "medium",
  repro: "Ban a guest while their upload runs; the next /api/complete call still succeeds.", need: "A ban takes effect at once, on every guest route.", checks: [], id: "W-424",
});

fs.writeFileSync(f, JSON.stringify(rows, null, 2) + "\n");
console.log("patched 5");
