// The library opens from what this browser kept, and only the server's answer says what is sure.
// Also: the page names all its modules, so that they load side by side and not layer by layer.
import assert from "node:assert/strict";
import fs from "node:fs";

// ---- Modules ----

function graph(file, seen = new Set()) {
  if (seen.has(file)) return seen;
  seen.add(file);
  const source = fs.readFileSync(`public/${file}`, "utf8");
  for (const [, name] of source.matchAll(/^(?:(?:import|export)\b[^;]*?\bfrom |import )"\.\/([^"]+)";/gm)) graph(name, seen);
  return seen;
}
const html = fs.readFileSync("public/library-v3.html", "utf8");
const named = [...html.matchAll(/<link rel="modulepreload" href="\/([^"]+)"/g)].map(([, name]) => name);
const needed = [...graph("library-v3.js")];
assert.ok(needed.length > 20, "the imports were found");
assert.deepEqual([...named].sort(), needed.sort(), "library-v3.html names each module of library-v3.js once in a modulepreload");

// ---- A browser with a cache ----

const store = new Map();
const cache = { put: async (key, r) => void store.set(key, await r.text()), match: async (key) => store.has(key) && new Response(store.get(key)) };
globalThis.caches = { open: async () => cache, delete: async () => store.clear() };
globalThis.document = { hidden: true, addEventListener() {}, getElementById: () => null, querySelector: () => null };
globalThis.setInterval = () => 0;

const file = (id) => ({ id, name: `${id}.jpg`, in: "trip", mime: "image/jpeg", w: 3, h: 2, taken: 1 });
const FOLDERS = [{ id: "trip", name: "Trip", in: "" }];
const PAGES = { "r1/0": { folders: FOLDERS, files: [file("a"), file("b")] }, "r2/0": { folders: FOLDERS, files: [file("a"), file("c")] } };
const local = new Set(["r1/0"]); // what the browser itself has
let status = { live: { run: "r1aaaa", pages: 1, at: 1 }, next: null, old: null, skip: [], gone: [] };
let answer = null; // held back until the test lets it go
const asked = [];
globalThis.fetch = async (path, { cache: how } = {}) => {
  asked.push(path);
  const [, run, n] = path.match(/index\/(r\d)\w*\/(\d)$/) || [];
  if (run) return how === "only-if-cached" && !local.has(`${run}/${n}`) ? new Response("", { status: 504 }) : Response.json(PAGES[`${run}/${n}`]);
  if (/^\/api\/library\/index(\/changes(\?now=1)?)?$/.test(path)) return (await answer).clone();
  if (path === "/api/library/videos") return Response.json({ copies: {}, failed: [], asked: [] });
  return Response.json({ people: [], files: [] });
};
const tick = () => new Promise((resolve) => setTimeout(resolve, 20));
const fresh = async (n) => import(`../public/library-index-v3.js?${n}`);
const ids = (data) => data && data.files.map((f) => f.id).sort().join();
const hold = () => {
  let go;
  answer = new Promise((resolve) => (go = () => resolve(Response.json(status))));
  return go;
};

// The first time there is nothing to open with.
{
  const { index, openIndex } = await fresh(1);
  const go = hold();
  const opening = openIndex();
  await tick();
  assert.equal(index.data, null, "nothing kept yet");
  go();
  await opening;
  assert.equal(ids(index.data), "a,b");
  assert.equal(index.sure, index.data, "the server answered");
  await tick();
}

// The second time it is there before the server answers, but not yet sure.
{
  const { index, openIndex, hide } = await fresh(2);
  const go = hold();
  const opening = openIndex();
  await tick();
  assert.equal(ids(index.data), "a,b", "drawn from what was kept");
  assert.equal(index.sure, null, "but no copy may be called a double yet");
  const before = index.data;
  go();
  await opening;
  assert.equal(index.sure.files, before.files, "the same answer sorts nothing again");
  hide(["b"], true);
  await tick();
}

// A photo put in the trash here stays away, also before the server answers.
{
  status = { ...status, live: { run: "r2aaaa", pages: 1, at: 2 }, gone: ["b"] };
  const { index, openIndex } = await fresh(3);
  const go = hold();
  const opening = openIndex();
  await tick();
  assert.equal(ids(index.data), "a", "no flash of what is in the trash");
  go();
  await opening;
  assert.equal(ids(index.sure), "a,c", "then the newer read");
  await tick();
}

// A page that the browser lost is not asked for: the server's list comes first.
{
  const { index, openIndex } = await fresh(4);
  const go = hold();
  asked.length = 0;
  const opening = openIndex();
  await tick();
  assert.equal(index.data, null, "no half library");
  go();
  await opening;
  assert.equal(ids(index.sure), "a,c");
  await tick();
}

// The first answer fails: what was kept stays, and "Try again" or the next look at Drive makes it sure.
local.add("r2/0");
async function recovers(how) {
  const { index, openIndex, follow, whenIndexed } = await fresh(`fail-${how}`);
  answer = new Response("{}", { status: 503 });
  await openIndex();
  assert.equal(ids(index.data), "a,c", "still there to look at");
  assert.ok(index.error && !index.sure, "and not sure");
  let told = 0;
  whenIndexed(() => (told += 1));
  document.hidden = false;
  hold()();
  await (how === "retry" ? openIndex() : follow());
  document.hidden = true;
  assert.equal(ids(index.sure), "a,c", how);
  assert.ok(told > 0 && !index.error, "the page heard of it");
  await tick();
}
await recovers("retry");
await recovers("follow");

// Pressed while the first answer is on its way: one clean result.
{
  const { index, openIndex, checkDrive } = await fresh("press");
  const go = hold();
  openIndex();
  const pressed = openIndex().then(() => checkDrive("?now=1"));
  go();
  await pressed;
  assert.ok(index.sure && !index.checked.error && index.checked.at, "waited for the first answer");
  // Drive fails, and the answer after that did not ask it again.
  answer = new Response("{}", { status: 503 });
  await checkDrive();
  assert.ok(index.checked.error);
  answer = Response.json({ ...status, waited: true });
  await checkDrive("?now=1");
  assert.ok(index.checked.error, "an answer without asking Drive does not say all is well");
  answer = Response.json({ ...status, lost: true });
  await checkDrive("?now=1");
  assert.equal(index.checked.error.code, "lost");
  answer = Response.json(status);
  await checkDrive("?now=1");
  assert.equal(index.checked.error, null);
  await tick();
}

// Something goes to the trash while the answer is on its way: the answer does not know it yet.
{
  const { index, openIndex, hide } = await fresh("race");
  const go = hold();
  const opening = openIndex();
  await tick();
  hide(["c"], true);
  go();
  await opening;
  assert.equal(ids(index.sure), "a");
  await tick();
}

// What the Refresh button says.
{
  const { refreshLine } = await import("../public/library-search-data-v3.js");
  const at = Date.now() - 120_000;
  const line = (more, asking, online) => refreshLine({ state: "ready", status, checked: { at, error: null, news: "" }, ...more }, asking, online);
  assert.deepEqual(line().slice(1, 3), ["Everything is up to date", "Google Drive was checked 2 min ago."]);
  assert.equal(line({ checked: { at, error: null, news: "3 added" } })[2], "3 added.");
  assert.equal(line({}, true)[1], "Checking Google Drive");
  assert.match(line({ checked: { at, error: { code: "slow" } } })[2], /slow down.*2 min ago/);
  assert.match(line({ checked: { at: 0, error: {} } }, false, false)[2], /^You’re offline\.$/);
  const next = { files: 1, phase: "files" };
  assert.equal(line({ status: { ...status, next } })[1], "Everything is up to date", "changes are followed while a whole read is open");
  assert.equal(line({ status: { ...status, next, reading: true } })[1], "Reading your whole Drive", "Drive was not asked for changes");
  assert.equal(line({ status: { ...status, next: null, reading: true } })[1], "Everything is up to date", "the read ended while we asked");
  assert.equal(line({ status: { live: null, next } })[1], "Not finished yet");
  assert.equal(line({ state: "reading", status: { ...status, next: { files: 1, phase: "files" } } }, true)[1], "Reading your whole Drive");
}

// Signed out: nothing is kept, and a late answer brings nothing back.
{
  const { save, forget } = await import("../public/library-saved-v3.js");
  assert.ok(store.size > 0);
  answer = new Response("{}", { status: 401 });
  const { openIndex } = await fresh(5);
  await openIndex();
  save("status", status);
  await tick();
  assert.equal(store.size, 0, "a 401 clears it");
  forget();
}
for (const name of ["admin.js", "admin-v3.js"]) assert.match(fs.readFileSync(`public/${name}`, "utf8"), /logout"[^]{0,120}caches\?\.delete\("arukura-library"\)/, `${name} clears it when the owner signs out`);
console.log("library-open-test: ok");
