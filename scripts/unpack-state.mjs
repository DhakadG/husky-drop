// Turns a backup of src/backup.js into files that Wrangler can put back. Changes nothing online.
//   node scripts/unpack-state.mjs arukura-state.json.gz <empty folder outside the repository>
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { gunzipSync } from "node:zlib";

const [file, to] = process.argv.slice(2);
if (!file || !to) {
  console.error("node scripts/unpack-state.mjs <backup.json.gz> <folder>");
  process.exit(2);
}
const { at, kv, r2 } = JSON.parse(gunzipSync(readFileSync(file)));
const put = (name, text) => {
  const path = resolve(to, name);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
};
put("kv.json", JSON.stringify(kv));
for (const [key, text] of Object.entries(r2)) put(join("r2", key), text);
console.log(`${new Date(at).toISOString()}: ${kv.length} entries for KV, ${Object.keys(r2).length} files for R2`);
