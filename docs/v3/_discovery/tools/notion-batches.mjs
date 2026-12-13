// Turn phase-a-rows.json into Notion create-pages payloads (batches of <=82)
// and a compact markdown row index for inventory.md.
// Usage: node notion-batches.mjs <discovery dir> [only-ids-file]
import fs from "node:fs";
import path from "node:path";

const D = process.argv[2];
let rows = JSON.parse(fs.readFileSync(path.join(D, "phase-a-rows.json"), "utf8"));
if (process.argv[3]) {
  const only = new Set(JSON.parse(fs.readFileSync(process.argv[3], "utf8")));
  rows = rows.filter((r) => only.has(r.id));
}
const toPage = (r) => {
  const body = [];
  if (r.repro) body.push(`## Repro\n${r.repro}`);
  if (r.need) body.push(`## User need\n${r.need}`);
  if (r.checks.length) body.push(`## Friendliness checks\n${r.checks.join(", ")}`);
  return {
    properties: {
      Feature: r.feature,
      "userDefined:ID": r.id,
      Area: r.area,
      Role: JSON.stringify(r.role),
      Kind: r.kind,
      "What it does": r.what,
      Status: r.status,
      Verdict: r.verdict,
      Good: r.good,
      Lacks: r.lacks,
      "Observed via": r.observed,
      Evidence: r.evidence,
      "v3 refs": r.v3refs,
      Severity: r.severity,
    },
    ...(body.length ? { content: body.join("\n\n") } : {}),
  };
};
const out = path.join(D, "notion-batches");
fs.mkdirSync(out, { recursive: true });
for (const f of fs.readdirSync(out)) fs.unlinkSync(path.join(out, f));
const size = 82;
for (let i = 0; i < rows.length; i += size) {
  const chunk = rows.slice(i, i + size);
  fs.writeFileSync(path.join(out, `batch-${String(i / size + 1).padStart(2, "0")}.json`), JSON.stringify(chunk.map(toPage)));
  console.log(`batch ${i / size + 1}: ${chunk[0].id}–${chunk.at(-1).id} (${chunk.length})`);
}
const md = ["| ID | Area | Feature | Status | Verdict | Severity | Observed |", "| --- | --- | --- | --- | --- | --- | --- |"]
  .concat(rows.map((r) => `| ${r.id} | ${r.area} | ${r.feature.replace(/\|/g, "/")} | ${r.status} | ${r.verdict} | ${r.severity} | ${r.observed} |`));
fs.writeFileSync(path.join(D, "phase-a-row-index.md"), `# Phase A row index (${rows.length} rows)\n\nGenerated from phase-a-rows.json. Do not edit by hand.\n\n${md.join("\n")}\n`);
