#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path, enc = "utf8") => readFile(new URL(path, root), enc);

const tokens = JSON.parse(await read("docs/v3/tokens-v3.json"));
const css = await read("public/tokens-v3.css");
const has = (line, msg) => assert.ok(css.includes(line), `${msg}: missing ${line}`);

// a) colours, both directions
for (const [k, light] of Object.entries(tokens.color.light)) {
  has(`--color-${k}: light-dark(${light}, ${tokens.color.dark[k]});`, "colour");
}
const cssKeys = [...css.matchAll(/--color-([\w-]+):/g)].map((m) => m[1]);
for (const k of cssKeys) assert.ok(k in tokens.color.light, `--color-${k} not in tokens JSON`);
assert.deepEqual(Object.keys(tokens.color.light), Object.keys(tokens.color.dark), "light/dark keys match");

// b) scales
for (const [k, v] of Object.entries(tokens.space)) has(`--space-${k}: ${v}px;`, "space");
for (const [k, v] of Object.entries(tokens.radius)) has(`--radius-${k}: ${v}px;`, "radius");
for (const [k, v] of Object.entries(tokens.motionMs)) has(`--dur-${k}: ${v}ms;`, "motion");
for (const [k, v] of Object.entries(tokens.shadow)) has(`--elevation-${k}: ${v};`, "shadow");
for (const [k, v] of Object.entries(tokens.ease)) has(`--ease-${k}: ${v};`, "ease");
has(`--font-sans: ${tokens.font.stack};`, "font stack");

// c) type roles
for (const [r, t] of Object.entries(tokens.text)) {
  const rule = css.match(new RegExp(`\\.t-${r}\\s*\\{([^}]*)\\}`));
  assert.ok(rule, `.t-${r} rule missing`);
  assert.ok(rule[1].includes(`${t.weight} ${t.size}px/${t.line}px`), `.t-${r} weight/size/line`);
  assert.ok(rule[1].includes(`letter-spacing: ${t.tracking}px`), `.t-${r} tracking`);
}

// d) icon sprite
const sprite = await read("public/icons-v3.svg");
const ids = [...sprite.matchAll(/<symbol id="([^"]+)"/g)].map((m) => m[1]);
for (const n of tokens.icons) assert.ok(ids.includes(n), `icon ${n} missing from sprite`);
for (const id of ids) assert.ok(tokens.icons.includes(id), `sprite icon ${id} not in tokens JSON`);

// e) grain
const grain = await read("public/grain-v3.png", null);
assert.ok(grain.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), "grain is a PNG");
assert.ok(grain.length < 20000, `grain ${grain.length} bytes, want < 20000`);

// f) font
const font = await read("public/fonts/figtree-latin-wght.woff2", null);
assert.equal(font.subarray(0, 4).toString("ascii"), "wOF2", "font is woff2");

for (const [k, v] of Object.entries(tokens.state)) has(`--${k}: ${v};`, "state token");
const fallback = css.slice(css.indexOf("@supports not (color: light-dark("));
assert.ok(fallback.length > 20, "light-dark() fallback block exists");
for (const [mode, sel] of [["light", ":root {"], ["dark", '[data-theme="dark"] {']]) {
  const part = fallback.slice(fallback.indexOf(sel));
  for (const [k, v] of Object.entries(tokens.color[mode])) assert.ok(part.includes(`--color-${k}: ${v};`), `fallback ${mode} --color-${k}`);
}
console.log("v3-tokens-test: ok");
