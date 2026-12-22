// People tags: only the owner's, never lost to a second tab, and undone exactly.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { buildIndex, find, matchPeople, readAsk, withPeople, writeAsk } from "../public/library-search-data-v3.js";
import { libraryApi } from "../src/library.js";
import worker from "../src/worker.js";

let stored = null;
let version = 0;
let clash = 0;
const env = {
  GOOGLE_CLIENT_ID: "x", ADMIN_TOKEN: "owner", KV: { get: async () => null, put: async () => {}, list: async () => ({ keys: [] }) },
  MEDIA_BUCKET: {
    get: async () => stored && { etag: `v${version}`, json: async () => JSON.parse(stored) },
    put: async (k, text, { onlyIf } = {}) => {
      if (clash-- > 0 || (onlyIf && onlyIf.etagMatches !== (stored ? `v${version}` : undefined))) return null;
      stored = text;
      version += 1;
      return {};
    },
  },
};
const call = async (data) => {
  const url = new URL("https://x/api/library/people");
  const r = await libraryApi(new Request(url, data ? { method: "POST", body: JSON.stringify(data) } : {}), env, {}, url);
  return { status: r.status, ...(await r.json()) };
};
const list = async () => (await call()).people.map((p) => [p.name, p.files.join()]);

assert.equal((await worker.fetch(new Request("https://x/api/library/people"), env, {})).status, 401, "only the owner");
assert.deepEqual(await list(), []);
const sana = await call({ name: "Sana", add: ["a", "b", "../x", 5] });
assert.deepEqual([sana.added, await list()], [["a", "b"], [["Sana", "a,b"]]]);
assert.deepEqual((await call({ name: "sana", add: ["b", "c"] })).added, ["c"], "the same person, and undo leaves b alone");
await call({ id: sana.id, remove: ["c"] });
assert.deepEqual(await list(), [["Sana", "a,b"]]);

clash = 2;
await call({ name: "Kabir", add: ["b"] });
assert.deepEqual(await list(), [["Sana", "a,b"], ["Kabir", "b"]], "written again after another tab was faster");
clash = 9;
assert.equal((await call({ name: "Kabir", add: ["z"] })).status, 409);
clash = 0;

assert.deepEqual((await call({ id: sana.id, remove: ["a", "b", "q"] })).removed, ["a", "b"]);
assert.deepEqual(await list(), [["Kabir", "b"]], "nobody stays without a photo");
assert.equal((await call({ id: sana.id, add: ["a"] })).status, 404);
assert.deepEqual([(await call({ add: ["a"] })).status, (await call({ name: "X" })).status], [400, 400]);
const again = await call({ id: sana.id, name: "Sana", add: ["a"] });
assert.deepEqual([again.id, await list()], [sana.id, [["Kabir", "b"], ["Sana", "a"]]], "undo brings back the same person, so links to them work");
await call({ id: sana.id, remove: ["a"] });
const good = stored;
stored = "{broken";
await assert.rejects(call({ name: "Lena", add: ["a"] }), "a list that cannot be read is not replaced");
assert.equal(stored, "{broken");
stored = good;

// ---- The page ----
const file = (id, more) => ({ id, name: `${id}.jpg`, mime: "image/jpeg", in: "f", thumb: true, taken: 1, ...more });
const data = withPeople(buildIndex([{ folders: [{ id: "f", name: "Trip", in: "" }], files: [file("a"), file("b"), file("c")] }]), [{ id: "s", name: "Sana", files: ["a", "lost"] }, { id: "k", name: "Kábir", files: ["a", "b"] }]);
assert.deepEqual(data.people.map((p) => [p.name, p.count]), [["Kábir", 2], ["Sana", 1]]);
const who = (...ids) => find(data, { ...readAsk(""), who: ids }).files.map((f) => f.id);
assert.deepEqual([who("k"), who("k", "s"), who("nobody")], [["a", "b"], ["a"], []]);
assert.equal(writeAsk(readAsk("?who=k&who=s&who=k&who=../x")), "who=k&who=s");
assert.deepEqual([matchPeople(data.people, "ka").found.map((p) => p.name), matchPeople(data.people, "ka").fresh], [["Kábir"], "ka"]);
assert.equal(matchPeople(data.people, " SANA ").fresh, "");

const html = await fs.readFile("public/library-v3.html", "utf8");
for (const [, id] of (await fs.readFile("public/library-people-v3.js", "utf8")).matchAll(/\$\("([a-z-]+)"\)/g)) assert.ok(html.includes(`id="${id}"`), `#${id} is missing`);
console.log("library-people-test: ok");
