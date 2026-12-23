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
// Whoever has its own `transition` list must name scale there, or it does not move when pressed.
for (const name of ["button", "icon-button", "filter-chip", "menu__item", "dialog__btn", "toast__action", "folder-card"]) {
  const lists = [...all.matchAll(new RegExp(`\\.c-${name}(?:,[^{}]*)?\\s*\\{([^}]*transition:[^}]*)\\}`, "g"))].map((m) => m[1]);
  assert.ok(lists.some((list) => /transition:[^;]*scale var\(--dur-release\)/.test(list)), `.c-${name} does not move when pressed`);
}
{
  const { leave } = await import(new URL("public/motion-v3.js", root));
  let removed = false;
  leave({ remove: () => { removed = true; } });
  assert.ok(removed, "without motion a thing leaves at once");
}
const { digitsOnly } = await import(new URL("public/v3-inputs.js", root));
assert.equal(digitsOnly(" 12a-3 4"), "1234", "PIN keeps digits only");
assert.equal(digitsOnly(null), "", "PIN tolerates empty input");
for (const f of ["v3-inputs.js", "v3-feedback.js"]) assert.doesNotMatch(await read(`public/${f}`), /innerHTML|insertAdjacentHTML/, `${f}: user text must go through textContent`);
// Every icons-v3.svg#name used in public/ or the v3 fixtures must exist in the sprite.
const sprite = await read("public/icons-v3.svg");
const ids = new Set([...sprite.matchAll(/<symbol id="([a-z0-9-]+)"/g)].map((m) => m[1]));
const users = [...(await readdir(new URL("public/", root))).filter((f) => /\.(html|js)$/.test(f)).map((f) => `public/${f}`),
  ...(await readdir(new URL("test/dev-fixtures/v3/", root))).map((f) => `test/dev-fixtures/v3/${f}`)];
const texts = await Promise.all(users.map(async (f) => [f, await read(f)]));
for (const [f, text] of texts) {
  for (const [, n] of text.matchAll(/icons-v3\.svg#([a-z0-9-]+)/g)) assert.ok(ids.has(n), `${f}: icons-v3.svg#${n} does not exist`);
  if (f.endsWith("-v3.js")) for (const [, n] of text.matchAll(/(?:\bi3\(|\bicon: )"([a-z0-9-]+)"/g)) assert.ok(ids.has(n), `${f}: icon ${n} does not exist`);
}
// Motion is an extra: every page with the shared messages has it, and it goes quiet when the system asks.
for (const [f, text] of texts) if (/public\/(share|drop|admin|library)-v3\.html/.test(f)) assert.match(text, /v3-motion\.css/, `${f}: v3-motion.css is not linked`);
const motion = await import(new URL("public/motion-v3.js", root));
globalThis.matchMedia = () => ({ matches: true });
let moved = 0;
const node = { animate: () => { moved += 1; }, getBoundingClientRect: () => ({ width: 1, height: 1, left: 0, top: 0, bottom: 1 }) };
motion.play(node, [{}, {}]);
motion.glide([node])();
motion.fly(null, null, null, { viewer: node });
assert.equal(moved, 0, "reduced motion: nothing moves");
// docs/BRAND.md: every page has the same icons, and the parts of the logo exist.
const pages = await Promise.all((await readdir(new URL("public/", root))).filter((f) => f.endsWith("-v3.html")).map(async (f) => [f, await read(`public/${f}`)]));
for (const [f, html] of pages) {
  const icons = [...html.matchAll(/<link rel="(?:icon|apple-touch-icon)"[^>]*href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(icons, ["/favicon-v3.svg", "/favicon-v3.png", "/apple-touch-icon-v3.png"], f);
}
await Promise.all(["favicon-v3.svg", "favicon-v3.png", "apple-touch-icon-v3.png", "brand-roof-v3.svg"].map((f) => readFile(new URL(`public/${f}`, root))));
console.log(`v3-components-test: ok (${files.length} files)`);
