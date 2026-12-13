// v3 component stylesheets may only use tokens from public/tokens-v3.css:
// every var(--x) must be defined there, and no raw colour may appear.
// Every Figma set in the 2a/2b specs must have its .c-<set> block.
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (p) => readFile(new URL(p, root), "utf8");
const tokens = await read("public/tokens-v3.css");
const defined = new Set([...tokens.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
const files = (await readdir(new URL("public/", root))).filter((f) => /^v3-.*\.css$/.test(f));
assert.ok(files.length > 0, "no public/v3-*.css files");
let all = "";
for (const f of files) {
  const css = (await read(`public/${f}`)).replace(/\/\*[\s\S]*?\*\//g, "");
  all += css;
  const own = new Set([...css.matchAll(/(--[a-z0-9-]+)\s*:/g)].map((m) => m[1]));
  // A var() with a fallback may be a component input set at runtime (e.g. scrubber progress),
  // but never a made-up token: token-prefixed names must exist either way.
  const TOKEN = /^--(color|space|radius|elevation|dur|ease|font|focus|disabled)-/;
  for (const [, v, fb] of css.matchAll(/var\((--[a-z0-9-]+)\s*(,)?/g)) {
    if (!fb || TOKEN.test(v)) assert.ok(defined.has(v) || own.has(v), `${f}: ${v} is not a v3 token`);
  }
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|\brgba?\(|\bhsla?\(/i, `${f}: raw colour; use a --color-* token`);
}
const spec = Object.assign({}, ...(await Promise.all(["2a", "2b", "2c"].map(async (b) => JSON.parse(await read(`docs/v3/_discovery/components-${b}.json`))))));
const kebab = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-");
for (const set of Object.keys(spec).filter((k) => !k.startsWith("_"))) assert.match(all, new RegExp(`\\.c-${kebab(set)}\\b`), `no .c-${kebab(set)} block for Figma set ${set}`);
const { digitsOnly } = await import(new URL("public/v3-inputs.js", root));
assert.equal(digitsOnly(" 12a-3 4"), "1234", "PIN keeps digits only");
assert.equal(digitsOnly(null), "", "PIN tolerates empty input");
for (const f of ["v3-inputs.js", "v3-feedback.js"]) assert.doesNotMatch(await read(`public/${f}`), /innerHTML|insertAdjacentHTML/, `${f}: user text must go through textContent`);
console.log(`v3-components-test: ok (${files.length} files)`);
