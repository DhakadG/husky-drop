// The owner's favourites: the list on the server, and what the library finds with it.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import worker from "../src/worker.js";
import { libraryApi } from "../src/library.js";
import { updateJson } from "../src/r2-json.js";
import { shareFavourite } from "../src/library-favourites.js";
import { buildIndex, chips, filterCount, find, readAsk, writeAsk } from "../public/library-search-data-v3.js";
import { address, route } from "../public/library-data-v3.js";

let stored = null;
const env = { GOOGLE_CLIENT_ID: "x", ADMIN_TOKEN: "owner", KV: { get: async () => null, put: async () => {}, list: async () => ({ keys: [] }) }, MEDIA_BUCKET: { get: async () => (stored ? { etag: "1", json: async () => JSON.parse(stored) } : null), put: async (_key, text) => (stored = text) && {} } };
const url = new URL("https://x/api/library/favourites");
const favourites = async (data) => {
  const r = await libraryApi(new Request(url, data ? { method: "POST", body: JSON.stringify(data) } : {}), env, {}, url);
  return { status: r.status, ...(await r.json()) };
};

assert.equal((await worker.fetch(new Request(url), env, {})).status, 401, "only the owner");
assert.deepEqual((await favourites()).files, []);
assert.deepEqual((await favourites({ add: ["a", "b", "../x", 5] })).files, ["a", "b"]);
assert.deepEqual((await favourites({ add: ["c", "b"], remove: ["a"] })).files, ["b", "c"]);
assert.equal((await favourites({})).status, 400);
const writes = [];
await updateJson({ MEDIA_BUCKET: { get: async () => null, put: async (_k, _t, { onlyIf }) => writes.push(onlyIf.get("if-none-match")) } }, "x", {}, () => ({}));
assert.deepEqual(writes, ["*"], "a first list never replaces the one another tab just made");
await shareFavourite(env, ["c"], "kept");
await shareFavourite(env, ["nobody"], "other");
assert.deepEqual((await favourites()).files, ["b", "c", "kept"]);

const file = (id) => ({ id, name: `${id}.jpg`, mime: "image/jpeg", in: "f", taken: 1 });
const data = { ...buildIndex([{ folders: [{ id: "f", name: "Trip", in: "" }], files: ["a", "b", "c"].map(file) }]), favs: new Set(["b"]) };
const ask = readAsk("fav=1");
assert.deepEqual(find(data, ask).files.map((f) => f.id), ["b"]);
const album = buildIndex([{ folders: [{ id: "f", name: "Trip", in: "" }, { id: "best", name: "Best", in: "" }], files: [file("a"), file("b")], links: [["a", "best"]] }]);
assert.deepEqual(find(album, readAsk("in=best")).files.map((f) => f.id), ["a"], "a photo is also in the albums that point to it");
assert.deepEqual([writeAsk(ask), filterCount(ask), readAsk("fav=yes").fav], ["fav=1", 1, ""]);
assert.deepEqual(chips(ask, data).map((c) => [c.text, writeAsk(c.without)]), [["Favourites", ""]]);
assert.deepEqual([route("/library/favourites"), address("favourites")], ["favourites", "/library/favourites"]);

const html = await fs.readFile("public/library-v3.html", "utf8");
for (const id of ["pick-fav", "pick-fav-text", "f-fav"]) assert.ok(html.includes(`id="${id}"`), id);
console.log("library-favourites-test: ok");
