// Duplicates: which files are copies, and that the last good copy never goes.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { arrange, duplicates, freeable } from "../public/library-duplicates-data-v3.js";
import { buildIndex } from "../public/library-search-data-v3.js";
import { trashCopies } from "../src/library-duplicates.js";

// ---- Finding them ----
const file = (id, rev, added, more) => ({ id, name: `${id}.jpg`, mime: "image/jpeg", in: "f", size: 10, rev, added, mine: 1, ...more });
const index = buildIndex([{ folders: [{ id: "f", name: "Trip", in: "" }, { id: "o", name: "Office", in: "", owner: "Rahul" }], files: [
  file("b", "aa", 2), file("a", "aa", 3), file("theirs", "aa", 1, { mine: 0, in: "o" }),
  file("x", "bb", 1, { name: "Same.jpg" }), file("y", "cc", 2, { name: "same.jpg" }),
  file("m1", "mzz", 1), file("m2", "mzz", 1), file("big", "aa", 1, { size: 11 }),
  file("t1", "dd", 1, { mine: 0 }), file("t2", "dd", 2, { mine: 0 }), file("one", "ee", 5), file("rahuls", "ee", 1, { mine: 0, in: "o" }),
] }]);
const groups = duplicates(index);
assert.deepEqual(groups.map((g) => [g.key, g.copies.map((f) => f.id).join(), g.keep?.id, g.extra.map((f) => f.id).join()]), [
  ["aa-10", "b,a,theirs", "b", "a"], // the owner's oldest stays, though Rahul's is older
  ["ee-10", "one,rahuls", "one", ""],
  ["same.jpg|10", "x,y", undefined, ""],
]);
assert.deepEqual([groups[0].copies[2].owner, groups[0].copies[2].place], ["Rahul", "Office"]);
assert.deepEqual([freeable(groups).groups.length, freeable(groups).bytes], [1, 10]);
assert.deepEqual(duplicates(index, new Set(["aa-10"])).map((g) => g.key), ["ee-10", "same.jpg|10"]);
assert.deepEqual(duplicates(index, new Set(), new Map([["aa-10", "a"]]))[0].extra.map((f) => f.id), ["b"]);
assert.equal(duplicates(index, new Set(), new Map([["aa-10", "theirs"]]))[0].keep.id, "b", "a copy of somebody else is never the one to rely on");
assert.deepEqual(arrange(groups, { type: "video" }), []);

// ---- The trash ----
const good = { size: "10", mimeType: "image/jpeg", md5Checksum: "aa", ownedByMe: true };
let drive;
const reset = () => (drive = {
  keep: { ...good }, copy: { ...good }, edited: { ...good, md5Checksum: "ab" }, theirs: { ...good, ownedByMe: false }, broken: { ...good },
  album: { appProperties: { arukuraAlbum: "1" } }, plain: {}, s1: { target: "copy", parents: ["album"], name: "Beach.jpg" }, s2: { target: "copy", parents: ["plain"] }, s3: { target: "broken", parents: ["album"], name: "No" },
});
const steps = [];
const answer = (data, status = 200) => new Response(JSON.stringify(data), { status });
globalThis.fetch = async (url, init = {}) => {
  const u = new URL(url);
  if (u.hostname === "oauth2.googleapis.com") return answer({ access_token: "t", expires_in: 3600 });
  const id = u.pathname.split("/files/")[1];
  const body = init.body && JSON.parse(init.body);
  if (init.method === "PATCH") return steps.push(`trash ${id}`), (drive[id].trashed = body.trashed), answer({});
  if (init.method === "POST") return steps.push(`${body.parents[0]} gets ${body.shortcutDetails.targetId} as ${body.name}`), answer({ id: "new" }, body.name === "No" ? 500 : 200);
  if (id) return drive[id] ? answer({ id, ...drive[id] }) : answer({}, 404);
  const target = u.searchParams.get("q").match(/targetId='(\w+)'/)[1];
  return answer({ files: Object.entries(drive).filter(([, f]) => f.target === target && !f.trashed).map(([key, f]) => ({ id: key, ...f })) });
};
const env = { GOOGLE_CLIENT_ID: "x", GOOGLE_CLIENT_SECRET: "x", GOOGLE_REFRESH_TOKEN: "x", KV: { get: async () => null, put: async () => {} } };
const trash = async (data) => {
  steps.length = 0;
  const r = await trashCopies(new Request("https://x/", { method: "POST", body: JSON.stringify(data) }), env);
  return { status: r.status, ...(await r.json()) };
};
reset();
const r = await trash({ keep: "keep", ids: ["copy", "edited", "theirs", "lost", "keep"] });
assert.deepEqual([r.done, r.failed], [["copy"], [{ id: "edited", why: "changed" }, { id: "theirs", why: "owner" }, { id: "lost", why: "access" }]]);
assert.deepEqual(steps, ["album gets keep as Beach.jpg", "trash s1", "trash copy"], "the album switches first; a shortcut elsewhere is left alone");
assert.deepEqual([(await trash({ keep: "keep", ids: ["broken"] })).failed, steps.includes("trash broken")], [[{ id: "broken", why: "drive" }], false], "an album that cannot switch keeps its photo");
reset();
Object.assign(drive, { twin: { ...good }, s3: { target: "twin", parents: ["album"], name: "Beach 2.jpg" }, s4: { target: "copy", parents: ["album"], name: "Again.jpg" } });
assert.deepEqual((await trash({ keep: "keep", ids: ["copy", "twin"] })).done, ["copy", "twin"]);
assert.deepEqual(steps.filter((s) => s.startsWith("album gets")), ["album gets keep as Beach.jpg"], "an album with several copies gets the kept one once");

const locks = new Map([[`library/cleaning/${drive.keep.md5Checksum}.json`, JSON.stringify({ until: Date.now() + 9e4 })]]);
const bucket = { get: async (k) => (locks.has(k) ? { etag: "1", json: async () => JSON.parse(locks.get(k)) } : null), put: async (k, text) => !!(k.startsWith("library/cleaning/") ? locks.set(k, text) : true), delete: async (k) => void locks.delete(k) };
reset();
steps.length = 0;
const both = () => trashCopies(new Request("https://x/", { method: "POST", body: JSON.stringify({ keep: "keep", ids: ["copy"] }) }), { ...env, MEDIA_BUCKET: bucket });
assert.deepEqual([(await both()).status, steps], [409, []], "two tabs never clean up the same file at the same time");
locks.clear();
locks.set("library/cleaning/other.json", JSON.stringify({ until: Date.now() + 9e4 }));
assert.deepEqual([(await both()).status, [...locks.keys()]], [200, ["library/cleaning/other.json"]], "another file does not wait, and the lock is given back");

async function refusedWhen(change) {
  reset();
  Object.assign(drive.keep, change);
  assert.equal((await trash({ keep: "keep", ids: ["copy"] })).status, 409);
  assert.deepEqual(steps, [], "nothing goes without a good copy that stays");
}
await refusedWhen({ trashed: true });
await refusedWhen({ md5Checksum: undefined });
await refusedWhen({ ownedByMe: false });
assert.equal((await trash({ keep: "nowhere", ids: ["copy"] })).status, 404);
assert.deepEqual([steps.length, (await trash({ keep: "keep", ids: ["keep"] })).status, (await trash({ ids: ["copy"] })).status], [0, 400, 400]);

const [html, script] = await Promise.all(["public/library-v3.html", "public/library-duplicates-v3.js"].map((f) => fs.readFile(f, "utf8")));
for (const [, id] of script.matchAll(/\$\("([a-z-]+)"\)/g)) assert.ok(html.includes(`id="${id}"`), `#${id} is missing`);
console.log("library-duplicates-test: ok");
