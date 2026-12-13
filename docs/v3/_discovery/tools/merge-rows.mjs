// Merge the per-area row drafts into one source of truth, assign W-IDs, and
// run the Phase A coverage checks. Usage: node merge-rows.mjs <discovery dir>
// Re-running keeps the IDs already frozen in phase-a-rows.json (matched by
// area + feature) and appends new rows at the end.
import fs from "node:fs";
import path from "node:path";

const D = process.argv[2];
const ROOT = path.resolve(D, "../../..");
const AREAS = ["Landing", "Legal", "Drop – gate", "Drop – upload", "Drop – done", "Share – gate", "Share – gallery", "Share – viewer", "Share – download", "Admin – overview", "Admin – drops", "Admin – shares", "Admin – live", "Admin – people/activity", "Admin – pipelines/previews/images", "Admin – logs", "E-mail", "Background jobs"];
const E = {
  role: ["Guest uploader", "Guest viewer", "Admin", "System"],
  kind: ["page", "section", "component", "control", "flow", "endpoint", "job", "e-mail"],
  status: ["works", "buggy", "confusing", "missing", "should-exist"],
  verdict: ["keep", "change", "cut", "new"],
  observed: ["live+code", "fixture+code", "code-only"],
  severity: ["blocker", "high", "medium", "low"],
};
const CHECKS = "UP-1 UP-2 UP-3 UP-4 UP-5 UP-6 GA-1 GA-2 GA-3 GA-4 GA-5 GA-6 GF-1 GF-2 GF-3 BR-1 BR-2 BR-3 BR-4 VW-1 VW-2 VW-3 VW-4 VW-5 VW-6 SD-1 SD-2 SD-3 SD-4 SD-5 AD-1 AD-2 AD-3 AD-4 AD-5 AD-6".split(" ");
const TEXT_MAX = 1900;

const errors = [];
const rowsDir = path.join(D, "rows");
let drafts = [];
for (const f of fs.readdirSync(rowsDir).filter((f) => f.endsWith(".json") && f !== "routes-all.json").sort()) {
  const arr = JSON.parse(fs.readFileSync(path.join(rowsDir, f), "utf8"));
  arr.forEach((r, i) => drafts.push({ ...r, _src: `${f}#${i}` }));
}

// Normalise and validate.
for (const r of drafts) {
  r.area = String(r.area || "").replace(/ - /g, " – ").replace(/ — /g, " – ");
  if (!AREAS.includes(r.area)) errors.push(`${r._src}: bad area "${r.area}"`);
  r.role = Array.isArray(r.role) ? r.role : [r.role];
  for (const v of r.role) if (!E.role.includes(v)) errors.push(`${r._src}: bad role "${v}"`);
  for (const k of ["kind", "status", "verdict", "observed", "severity"]) if (!E[k].includes(r[k])) errors.push(`${r._src}: bad ${k} "${r[k]}"`);
  if (!r.good) r.good = "None";
  for (const k of ["feature", "what", "good", "lacks", "evidence", "v3refs", "repro", "need"]) {
    r[k] = String(r[k] ?? "");
    if (r[k].length > TEXT_MAX) r[k] = r[k].slice(0, TEXT_MAX - 1) + "…";
  }
  if (!r.v3refs) r.v3refs = "none";
  r.checks = (r.checks || []).filter((c) => CHECKS.includes(c));
  if ((r.status === "missing" || r.status === "should-exist") && !r.need) errors.push(`${r._src}: ${r.status} row without need`);
}

// Dedupe: same area + same feature name (case-insensitive).
const seen = new Map();
const merged = [];
for (const r of drafts) {
  const key = `${r.area}|${r.feature.toLowerCase().trim()}`;
  if (seen.has(key)) {
    const a = seen.get(key);
    a.evidence += `; ${r.evidence}`;
    a.checks = [...new Set([...a.checks, ...r.checks])];
    continue;
  }
  seen.set(key, r);
  merged.push(r);
}

// Assign IDs: keep frozen IDs, then new rows by area order.
// With --check, phase-a-rows.json is final (patched by ID) and only the checks run.
const outFile = path.join(D, "phase-a-rows.json");
if (process.argv[3] === "--check") {
  merged.length = 0;
  merged.push(...JSON.parse(fs.readFileSync(outFile, "utf8")));
  drafts = merged;
} else {
const frozen = fs.existsSync(outFile) ? JSON.parse(fs.readFileSync(outFile, "utf8")) : [];
const frozenId = new Map(frozen.map((r) => [`${r.area}|${r.feature.toLowerCase().trim()}`, r.id]));
let next = frozen.reduce((m, r) => Math.max(m, Number(r.id.slice(2))), 0) + 1;
const fresh = merged.filter((r) => !frozenId.has(`${r.area}|${r.feature.toLowerCase().trim()}`));
fresh.sort((a, b) => AREAS.indexOf(a.area) - AREAS.indexOf(b.area));
for (const r of merged) {
  const id = frozenId.get(`${r.area}|${r.feature.toLowerCase().trim()}`);
  if (id) r.id = id;
}
for (const r of fresh) r.id = `W-${String(next++).padStart(3, "0")}`;
merged.sort((a, b) => a.id.localeCompare(b.id));
for (const r of merged) delete r._src;
fs.writeFileSync(outFile, JSON.stringify(merged, null, 2));
}

// Final-file validation (runs on what will actually be published).
for (const r of merged) {
  if (!AREAS.includes(r.area)) errors.push(`${r.id}: bad area "${r.area}"`);
  for (const v of r.role) if (!E.role.includes(v)) errors.push(`${r.id}: bad role "${v}"`);
  for (const k of ["kind", "status", "verdict", "observed", "severity"]) if (!E[k].includes(r[k])) errors.push(`${r.id}: bad ${k} "${r[k]}"`);
  if ((r.status === "missing" || r.status === "should-exist") && !r.need) errors.push(`${r.id}: ${r.status} without need`);
  if (r.status === "buggy" && r.v3refs === "none" && !r.repro) errors.push(`${r.id}: buggy, not in v3, no repro`);
  if (r.verdict === "new" && !["missing", "should-exist"].includes(r.status)) errors.push(`${r.id}: verdict new on ${r.status}`);
}

// Coverage checks.
const ev = (r) => `${r.evidence} ${r.what}`;
const allEv = merged.map(ev).join("\n");
const report = [];
const routes = fs.existsSync(path.join(rowsDir, "routes-all.json")) ? JSON.parse(fs.readFileSync(path.join(rowsDir, "routes-all.json"), "utf8")) : [];
// Grouped notations: "any (GET/POST) /x" and "/x/{a,b}" expand to each variant.
const variants = (rt) => {
  const p = rt.replace(/^any \([^)]*\)\s+/, "").replace(/^\S+\s+/, "");
  const m = p.match(/\{([^}]+)\}/);
  return m ? m[1].split(",").map((v) => p.replace(m[0], v)) : [p];
};
const missingRoutes = routes.filter((rt) => !variants(rt).every((p) => allEv.includes(p)));
report.push(`Routes: ${routes.length - missingRoutes.length}/${routes.length} covered`);
if (missingRoutes.length) report.push(`  missing: ${missingRoutes.join(", ")}`);

const pub = path.join(ROOT, "public");
const modules = fs.readdirSync(pub).filter((f) => /^(share(-.*)?\.js|admin.*\.js|drop.*\.js|.*\.html)$/.test(f) || ["public.js", "identity.js", "skeleton.js", "adaptive-concurrency.js"].includes(f)).sort();
const modTable = modules.map((m) => {
  const re = new RegExp(`(^|[^\\w-])${m.replace(/\./g, "\\.")}`);
  const ids = merged.filter((r) => re.test(r.evidence)).map((r) => r.id);
  return { m, ids };
});
const missingMods = modTable.filter((x) => !x.ids.length).map((x) => x.m);
report.push(`Modules: ${modules.length - missingMods.length}/${modules.length} covered${missingMods.length ? "; missing: " + missingMods.join(", ") : ""}`);

const hMissing = [];
for (let i = 1; i <= 20; i++) if (!merged.some((r) => new RegExp(`\\bH${i}\\b`).test(r.v3refs))) hMissing.push(`H${i}`);
report.push(`H1–H20: ${20 - hMissing.length}/20${hMissing.length ? "; missing: " + hMissing.join(", ") : ""}`);

const checkMap = CHECKS.map((c) => ({ c, ids: merged.filter((r) => r.checks.includes(c)).map((r) => r.id) }));
const missingChecks = checkMap.filter((x) => !x.ids.length).map((x) => x.c);
report.push(`Friendliness checks: ${CHECKS.length - missingChecks.length}/${CHECKS.length}${missingChecks.length ? "; missing: " + missingChecks.join(", ") : ""}`);

const count = (k) => Object.entries(merged.reduce((m, r) => ((m[r[k]] = (m[r[k]] || 0) + 1), m), {})).map(([a, b]) => `${a} ${b}`).join(", ");
report.push(`Rows: ${merged.length} (drafts ${drafts.length}, deduped ${drafts.length - merged.length})`);
for (const k of ["area", "status", "verdict", "severity", "observed"]) report.push(`  ${k}: ${count(k)}`);
report.push(`Validation errors: ${errors.length}`);
errors.slice(0, 40).forEach((e) => report.push(`  ${e}`));

fs.writeFileSync(path.join(D, "phase-a-coverage.json"), JSON.stringify({ modTable, checkMap, missingRoutes, hMissing, missingChecks, errors }, null, 2));
console.log(report.join("\n"));
