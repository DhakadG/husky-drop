import { readFileSync } from "node:fs";

// Fake image archive for /admin/images. The shapes copy src/images.js, src/images-run.js and src/images-rules.js.
// ?fx=quiet has no jobs and rules, many a full scan, first no GitHub, refuse a refused change.
const MB = 1024 * 1024;
const MIN = 60_000;
const back = (min) => Date.now() - min * MIN;
const NAMES = ["Himachal trip 2026", "Day 1", "Day 2", "Edits with a rather long folder name", "Screenshots"];
const FOLDERS = NAMES.map((name, i) => ({ id: `folder-${i}-000000`, name, depth: [0, 1, 1, 2, 1][i], parent: [-1, 0, 0, 2, 0][i] }));
const row = (i) => {
  const t = ["jpeg", "jpeg", "raw", "jpeg", "heic", "png"][i % 6];
  return { id: `photo-${i}`, n: `DSC_${1000 + i}.${t}`, f: i % 5, t, s: Math.round((t === "png" ? 0.8 : t === "raw" ? 42 : 6 + (i % 17)) * MB), w: 6000, h: 4000, m: back(i * 300), x: i % 40 === 2 ? 1 : 0, c: i % 25 === 0 ? 1 : 0, a: 0 };
};
const options = (over) => ({ folderIds: [FOLDERS[0].id], excludeFolderIds: [], recursive: true, maxMp: 8, quality: 82, format: "same", types: ["jpeg", "heic"], metadata: "keep", minBytes: 1.5 * MB, onlyIfSmaller: true, mode: "copy", excludeRe: "_edit", targetBytes: 0, skipRecentDays: 0, skipSidecar: true, largestFirst: false, parallel: 4, ...over });
const job = (id, status, name, over = {}, opts = {}) => ({ id, status, roots: [{ id: "r", name }], options: options(opts), fileCount: 420, progress: { done: 160, failed: id === "j3" ? 2 : 0, skipped: 6, bytesIn: 2.1e9, bytesOut: 3.4e8 }, startedAt: back(14), items: [], outputs: ["out"], ...over });
const DONE = { fileCount: 168, finishedAt: back(400) };
const JOBS = [
  job("j1", "running", "Himachal trip 2026"),
  job("j2", "planned", "Diwali <i>2025</i>", { progress: {}, startedAt: null, outputs: [] }, { mode: "archive" }),
  job("j3", "done", "Wedding, Day 1 and a very long album name", { ...DONE, rule: "rule-1" }),
  job("j4", "done", "Old camera", { ...DONE, converting: "archive" }),
  job("j5", "done", "First try", { ...DONE, finishedAt: back(90000) }, { mode: "replace" }),
];
const ITEMS = [
  { id: "a", name: "DSC_1000.jpeg", ok: true, sizeIn: 9 * MB, size: 1.4 * MB },
  { id: "b", name: "DSC_1001.jpeg", ok: false, soft: true, error: "no worthwhile saving" },
  { id: "c", name: "DSC_1002.raw", ok: false, error: "could not decode" },
];
const RULES = [
  { id: "rule-1", name: "Camera uploads", every: "daily", enabled: true, notify: false, options: options({ mode: "archive", quality: 75, targetBytes: 2.5 * MB }), lastRunAt: back(600), lastResult: "12 files running" },
  { id: "rule-2", name: "Old rule", every: "weekly", enabled: false, notify: true, options: options({ mode: "replace" }) },
];

const ANSWERS = {
  sources: () => ({ shares: [{ slug: "s", label: "Himachal trip", folders: [{ id: FOLDERS[0].id, name: NAMES[0] }] }], links: [{ slug: "d", label: "Diwali 2026", folder: { id: "folder-9-000000", name: "Diwali" } }] }),
  scan: (fx) => ({ roots: [], folders: FOLDERS, rows: Array.from({ length: fx === "many" ? 5000 : 600 }, (_, i) => row(i)), doneBefore: ["photo-1", "photo-3"], capped: fx === "many", now: Date.now() }),
  plan: () => ({ job: { ...JOBS[1], fileCount: 420 } }),
  jobs: (fx) => ({ jobs: fx === "quiet" ? [] : JOBS, active: null, dispatchConfigured: fx !== "first" }),
  rules: (fx) => ({ rules: fx === "quiet" ? [] : RULES }),
};
const left = {}; // undo and moving take a few rounds
function rounds(path) {
  left[path] = (left[path] ?? 160) - 60;
  const remaining = Math.max(0, left[path]);
  if (!remaining) delete left[path];
  return { ok: true, remaining, failed: 0, status: remaining ? "done" : "undone" };
}

export function imagesFixture(request, response, path, fx, sendJson) {
  const [what, id, act] = path.slice("/api/admin/images/".length).split("/");
  if (what === "source") {
    response.writeHead(200, { "content-type": "image/jpeg" });
    return response.end(readFileSync(new URL("./media/portrait.jpg", import.meta.url)));
  }
  if (fx === "refuse" && request.method !== "GET") return sendJson(response, 502, { error: "Drive said no" });
  if (act === "items") return sendJson(response, 200, { items: ITEMS });
  if (act === "undo" || act === "convert") return sendJson(response, 200, rounds(path));
  if (id || !ANSWERS[what] || (request.method === "POST" && ["jobs", "rules"].includes(what))) return sendJson(response, 200, { ok: true, dispatched: true, reason: "nothing to do" });
  return sendJson(response, 200, ANSWERS[what](fx));
}
