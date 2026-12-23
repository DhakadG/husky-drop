import { TYPE_LABELS } from "./admin-images-plan.js";
import { ago } from "./admin-people-data-v3.js";

// The image archive in words and numbers. The estimate itself is in admin-images-plan.js.
// No DOM, so scripts/admin-images-test.mjs can run it.

const MB = 1024 * 1024;
const plural = (n, word) => `${Number(n).toLocaleString()} ${word}${n === 1 ? "" : "s"}`;
const percent = (a, b) => (b ? Math.round((a / b) * 100) : 0);
export const MOST_FOLDERS = 20; // the server drops what is above these two without a word
const MOST_LEFT_OUT = 200;

export const PRESETS = {
  web: { maxMp: 8, quality: 82, format: "same", metadata: "keep", targetMb: 0 },
  sized: { maxMp: 8, quality: 82, format: "same", metadata: "keep", targetMb: 2.5 },
  keep: { maxMp: 0, quality: 80, format: "same", metadata: "keep", targetMb: 0 },
  print: { maxMp: 12, quality: 88, format: "same", metadata: "keep", targetMb: 0 },
  tiny: { maxMp: 6, quality: 75, format: "avif", metadata: "strip-gps", targetMb: 0 },
};
export const presetOf = (cfg) => Object.keys(PRESETS).find((k) => Object.entries(PRESETS[k]).every(([name, v]) => cfg[name] === v)) || "";

// ---- The form, the estimate and the server each want the settings their own way ----

const COUNTS = ["maxMp", "quality", "targetMb", "minMb", "skipRecentDays", "parallel"];
const CHOICES = ["format", "metadata", "mode"];
export const SWITCHES = ["onlyIfSmaller", "skipSidecar", "largestFirst", "notify"];

export function cfgOf(data) {
  const cfg = { types: new Set(data.getAll("types")), exclude: String(data.get("exclude") || "").trim() };
  for (const k of COUNTS) cfg[k] = Math.max(0, Number(data.get(k)) || 0);
  for (const k of CHOICES) cfg[k] = data.get(k);
  for (const k of SWITCHES) cfg[k] = data.has(k);
  cfg.excludeRe = valid(cfg.exclude) ? cfg.exclude : "";
  return cfg;
}
function valid(source) {
  try {
    return !!new RegExp(source, "i");
  } catch {
    return false;
  }
}

export function optionsOf(cfg, folderIds, excludeFolderIds) {
  const { minMb, targetMb, types, excludeRe, ...same } = cfg;
  return { ...same, folderIds, excludeFolderIds, recursive: true, exclude: excludeRe, types: [...types], minBytes: Math.round(minMb * MB), targetBytes: Math.round(targetMb * MB) };
}

export function cfgOfRule({ options: o, notify }) {
  const cfg = { types: new Set(o.types), exclude: o.excludeRe || "", excludeRe: o.excludeRe || "", minMb: o.minBytes / MB, targetMb: o.targetBytes / MB, notify: notify !== false };
  for (const k of ["maxMp", "quality", "skipRecentDays", "parallel", ...CHOICES, "onlyIfSmaller", "skipSidecar", "largestFirst"]) cfg[k] = o[k];
  return cfg;
}

// What would go wrong on the server without a word. An empty text means all is well.
export function problem(cfg, roots, excluded) {
  if (!roots.length) return "Choose a folder first.";
  if (roots.length > MOST_FOLDERS) return `Choose ${MOST_FOLDERS} folders at most.`;
  if (excluded.length > MOST_LEFT_OUT) return `You left out ${excluded.length} folders, ${MOST_LEFT_OUT} at most. Choose smaller folders instead.`;
  if (!valid(cfg.exclude)) return "“Leave out names” is not a valid pattern.";
  if (!cfg.types.size) return "Choose at least one kind of file.";
  return "";
}

// ---- What will happen ----

export function minutes(sec) {
  const min = Math.ceil(sec / 60);
  return min < 90 ? `${Math.max(1, min)} min` : `${Math.round(min / 60)} h`;
}
const WHY = { "type excluded": "Kind of file is off", "folder excluded": "Folder is left out", "already small": "Small already", "name excluded": "Name is left out", "over 270 MB": "Over 270 MB", "RAW has an .xmp sidecar (edited)": "RAW with edits beside it", "done in an earlier job": "Done before", "copy already exists": "Has a small copy", "already archived": "In the archive already", "no worthwhile saving": "Would hardly get smaller" };
export function impact(sum, cfg) {
  const saved = Math.max(0, sum.bytes - sum.est);
  return {
    title: plural(sum.files, "photo"),
    from: sum.bytes, to: sum.est, share: sum.bytes ? sum.est / sum.bytes : 0,
    smaller: `${percent(saved, sum.bytes)}% smaller`,
    time: `About ${minutes(sum.eta / cfg.parallel)}`,
    left: Object.entries(sum.skipped).sort((a, b) => b[1] - a[1]).map(([why, n]) => [WHY[why] || why, n]),
    leftCount: sum.scanned - sum.files,
    types: Object.entries(sum.byType).filter(([, t]) => t.picked).sort((a, b) => b[1].bytes - a[1].bytes).map(([t, x]) => [plural(x.picked, `${TYPE_LABELS[t]} photo`), `${fmtBytes(x.bytes)} to ${fmtBytes(x.est)}`]),
    largest: sum.largest.map((r) => [r.n, fmtBytes(r.s)]),
  };
}
export const kinds = (types) => Object.keys(TYPE_LABELS).filter((t) => types[t]).map((t) => `${types[t].toLocaleString()} ${TYPE_LABELS[t]}`).join(", ");

// ---- Jobs ----

const START = ["play", "Start", "start", true];
const CANCEL = ["close", "Cancel", "cancel"];
const STATES = {
  planned: ["queued", "Not started", [START, CANCEL]],
  queued: ["queued", "Waits for the job before it", [CANCEL]],
  running: ["running", "Running", [["pause", "Pause", "pause"], CANCEL]],
  pausing: ["paused", "Finishing the current files", [CANCEL]],
  paused: ["paused", "Paused", [["play", "Resume", "resume", true], CANCEL]],
  done: ["ok", "Done", []],
  cancelled: ["idle", "Cancelled", []],
  undone: ["idle", "Undone", []],
};
const ENDED = ["done", "paused", "cancelled"];
export const isLive = (j) => ["running", "pausing", "queued"].includes(j.status);

// A job that overwrote the originals has nothing to move back, so it gets no undo.
function back(j) {
  if (!ENDED.includes(j.status) || j.options.mode === "replace" || !j.progress?.done) return [];
  // Half moved: undo would only see the old place of the originals, so the move is finished first.
  if (j.converting) return [["retry", "Finish moving", `to-${j.converting}`, true]];
  const other = j.options.mode === "copy" ? "archive" : "copy";
  return [other === "archive" ? ["archive", "Put originals away", "to-archive"] : ["images", "Put originals back", "to-copy"], ["retry", "Undo", "undo"]];
}

function left(j, done, now) {
  const spent = now - j.startedAt;
  if (j.status !== "running" || !j.startedAt || done < 3 || spent < 30_000) return "";
  return `about ${minutes(((spent / done) * (j.fileCount - done)) / 1000)} left`;
}

const recipe = (o) => [o.maxMp ? `${o.maxMp} MP at most` : "full size", o.quality && `quality ${o.quality}`, o.format && o.format !== "same" && FORMATS[o.format], o.parallel && `${o.parallel} at a time`];
const FORMATS = { jpeg: "as JPEG", webp: "as WebP", avif: "as AVIF" };
export function jobView(j, now = Date.now()) {
  const p = j.progress || {};
  const seen = (p.done || 0) + (p.failed || 0) + (p.skipped || 0);
  const [state, word, acts] = STATES[j.status] || ["idle", j.status, []];
  const size = p.bytesIn ? `${fmtBytes(p.bytesIn)} to ${fmtBytes(p.bytesOut)}, ${percent(p.bytesIn - p.bytesOut, p.bytesIn)}% smaller` : "";
  return {
    // Jobs and rules of the old page that overwrite originals can be stopped here, not started.
    id: j.id, state: ENDED.includes(j.status) && (p.failed || j.converting) ? "paused" : state, acts: [...acts.filter((a) => !a[3] || j.options.mode !== "replace"), ...back(j)], mode: j.options.mode,
    name: (j.roots || []).map((r) => r.name).join(", ") || "Image archive",
    status: j.converting ? "Half moved" : [word, j.finishedAt && !isLive(j) && ago(j.finishedAt)].filter(Boolean).join(" "),
    done: j.fileCount && !["planned", "done", "undone", "cancelled"].includes(j.status) ? Math.min(1, seen / j.fileCount) : null,
    facts: [`${seen.toLocaleString()} of ${plural(j.fileCount, "photo")}`, p.failed && `${p.failed} failed`, p.skipped && `${p.skipped} left alone`, left(j, seen, now)].filter(Boolean).join(" · "),
    how: [size, { copy: "Copies", archive: "Originals put away", replace: "Originals overwritten" }[j.options.mode], j.rule && "from a rule", ...recipe(j.options)].filter(Boolean).join(" · "),
    logs: (j.runIds || []).slice(-1).map((id) => `https://github.com/DhakadG/husky-drop/actions/runs/${encodeURIComponent(id)}`),
    out: j.outputs?.[0] ? `https://drive.google.com/drive/folders/${encodeURIComponent(j.outputs[0])}` : "",
  };
}

export const itemRows = (items) => items
  .map((i) => ({ name: i.name || i.id, bad: (!i.ok && !i.soft) || !!(i.undoError || i.convertError), ok: i.ok && !i.undoError, note: i.undoError ? `Could not be undone: ${i.undoError}` : i.convertError ? `Could not be moved: ${i.convertError}` : i.ok ? `${fmtBytes(i.sizeIn)} to ${fmtBytes(i.size)}${i.q ? `, quality ${i.q}` : ""}${i.via ? `, ${i.via}` : ""}${i.undone ? ", undone" : ""}` : i.error || "failed" }))
  .sort((a, b) => b.bad - a.bad);

// ---- Rules ----

const EVERY = { daily: "Every night", weekly: "Every week", monthly: "Every month" };
export const ruleView = (r) => ({
  id: r.id, name: r.name, on: r.enabled, replaces: r.options.mode === "replace",
  what: `${EVERY[r.every] || r.every} · ${plural(r.options.folderIds.length, "folder")} · ${{ copy: "makes copies", archive: "puts originals away", replace: "overwrites originals" }[r.options.mode]}`,
  last: r.lastRunAt ? `Last run ${ago(r.lastRunAt)}: ${(r.lastResult || "done").replace("files running", "photos started")}` : "Has not run yet",
});

// A pasted folder link, or the bare ID.
export const folderIdOf = (text) => text.match(/(?:folders\/|(?:open|folderview)\?(?:.*&)?id=)([\w-]{10,})/)?.[1] || text.trim().match(/^[\w-]{10,}$/)?.[0] || "";
