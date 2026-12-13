// Phase B done check: node tools/check-phase-b.mjs
// Fails (exit 1) if any row is unplaced, placed twice, points at an unknown node,
// a non-cut row has no to-be home, a cut row lacks a reason, or a flow cites an unknown W-ID/node.
import fs from "node:fs";
const rd = (p) => JSON.parse(fs.readFileSync(new URL(p, import.meta.url), "utf8"));
const rows = rd("../phase-a-rows.json");
const map = rd("../phase-b-map.json"); // { nodes: [id...], placements: [{id,nodes,type,reason}], flows: [...] }
const ids = new Set(rows.map((r) => r.id));
const nodes = new Set(map.nodes);
const err = [];
const seen = new Map();
for (const p of map.placements) {
  if (!ids.has(p.id)) err.push(`unknown row ${p.id}`);
  seen.set(p.id, (seen.get(p.id) || 0) + 1);
  for (const n of p.nodes) if (!nodes.has(n)) err.push(`${p.id}: unknown node ${n}`);
  if (!p.reason?.trim()) err.push(`${p.id}: no reason`);
}
const inFlow = new Set();
for (const f of map.flows || [])
  for (const side of ["asIs", "toBe"])
    for (const s of f[side]) {
      if (side === "toBe" && !nodes.has(s.screen)) err.push(`${f.name} step ${s.n}: unknown node ${s.screen}`);
      for (const w of [...s.wIds, ...s.errors.flatMap((e) => e.wIds || [])]) {
        if (!ids.has(w)) err.push(`${f.name} step ${s.n}: unknown ${w}`);
        if (side === "toBe") inFlow.add(w);
      }
    }
for (const r of rows) {
  const n = seen.get(r.id) || 0;
  if (n !== 1) { err.push(`${r.id}: placed ${n} times`); continue; }
  const p = map.placements.find((x) => x.id === r.id);
  if (r.verdict === "cut" && p.type !== "cut") err.push(`${r.id}: verdict cut but type ${p.type}`);
  if (r.verdict !== "cut" && !p.nodes.length && !inFlow.has(r.id)) err.push(`${r.id}: no to-be home`);
}
if (err.length) { console.error(err.join("\n")); process.exit(1); }
console.log(`ok: ${rows.length} rows, ${nodes.size} nodes, ${(map.flows || []).length} flows`);
