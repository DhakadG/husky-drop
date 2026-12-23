// Duplicates: which files are copies, and that the last good copy never goes.
import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { arrange, duplicates, freeable, inFolder } from "../public/library-duplicates-data-v3.js";
import { coreName, crowded, versions } from "../public/library-versions-data-v3.js";
import { buildIndex } from "../public/library-search-data-v3.js";
import { trashCopies } from "../src/library-duplicates.js";
import { askWhich, readChoice } from "../src/library-helium.js";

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
const tree = { byId: new Map([["up", { in: "root" }], ["low", { in: "up" }], ["loop", { in: "loop" }]]) };
assert.deepEqual(inFolder([{ copies: [{ in: "low" }, { in: "x" }] }, { copies: [{ in: "loop" }] }], tree, "up").length, 1, "a subfolder counts, another folder does not");

// ---- Other sizes and formats ----
const shot = (id, name, w, h, more) => file(id, `r${id}`, 1, { name, w, h, taken: 5000, thumb: true, ...more });
const other = buildIndex([{ folders: [{ id: "f", name: "Trip", in: "" }, { id: "web", name: "Web", in: "" }], files: [
  shot("full", "IMG_1.JPG", 4000, 3000, { size: 90 }), shot("small", "IMG_1.jpg", 1600, 1200, { in: "web" }), shot("raw", "IMG_1.NEF", 4000, 3000),
  shot("turned", "IMG_1 (2).jpg", 1200, 1600), shot("crop", "IMG_1.jpeg", 3000, 3000), shot("later", "IMG_1.jpg", 1600, 1200, { taken: 6000 }), shot("theirs", "IMG_1.jpg", 800, 600, { mine: 0 }),
  shot("burst1", "IMG_2.jpg", 4000, 3000), shot("burst2", "IMG_3.jpg", 1600, 1200),
  shot("heic", "IMG_4.heic", 4000, 3000), shot("jpg", "IMG_4.jpg", 4000, 3000, { size: 20 }), shot("jpgcopy", "IMG_4.jpg", 4000, 3000, { size: 20, rev: "rjpg", added: 2 }),
  shot("clip", "V.mov", 1920, 1080, { mime: "video/mp4", dur: 9000, taken: 0 }), shot("clip720", "V.mp4", 1280, 720, { mime: "video/mp4", dur: 9040, taken: 0 }), shot("clip2", "V.mp4", 1280, 720, { mime: "video/mp4", dur: 9900, taken: 0 }),
] }]);
const brief = (list) => list.map((g) => [g.copies.map((f) => f.id).join(), g.keep.id, g.spare.map((f) => f.id).join()]).sort();
assert.deepEqual(brief(versions(other)), [["clip,clip720", "clip", "clip720"], ["full,small,turned", "full", "small,turned"], ["jpg,heic", "jpg", ""]], "no RAW, crop, burst or other moment, and nothing to trash where the sizes are equal");
assert.deepEqual(freeable(versions(other)), { groups: [], bytes: 0 }, "versions never reach the button that trashes all copies");
const heic = versions(other).find((g) => g.copies.some((f) => f.id === "heic"));
assert.equal(brief(versions(other, new Set(), new Map([[heic.key, "heic"]]))).at(-1).join(" "), "jpg,heic heic jpg", "the owner's pick may keep either");
assert.deepEqual(brief(versions(other, new Set([heic.key, "in:web"]))), [["clip,clip720", "clip", "clip720"], ["full,turned", "full", "turned"]], "a folder of exports can be left out");
assert.deepEqual(crowded(versions(other), 2), [{ id: "f", n: 2 }]);
assert.deepEqual(["Copy of IMG_1 (2).JPG", "img_1-edited.heic", "a.b_copy 2.png", "2026.jpg"].map(coreName), ["img_1", "img_1", "a.b", "2026"]);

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

// Versions: Drive's own facts decide again.
const image = (w, h, more) => ({ ...good, name: "IMG_1.jpg", md5Checksum: `m${w}`, imageMediaMetadata: { width: w, height: h, time: "2026:05:01 10:00:00" }, ...more });
const versionsNow = () => (drive = { big: image(4000, 3000), web: image(1600, 1200), even: image(3990, 2992), renamed: image(1600, 1200, { name: "IMG_9.jpg" }), moved: image(1600, 1200, { imageMediaMetadata: { width: 1600, height: 1200, time: "2026:05:01 10:00:01" } }), wide: image(1600, 900) });
versionsNow();
assert.deepEqual((await trash({ keep: "big", ids: ["web"] })).failed, [{ id: "web", why: "changed" }], "without `version` only the same bytes go");
const version = await trash({ keep: "big", ids: ["web", "even", "renamed", "moved"], version: true });
assert.deepEqual([version.done, version.failed.map((f) => f.id)], [["web"], ["even", "renamed", "moved"]]);
versionsNow();
assert.deepEqual([(await trash({ keep: "big", ids: ["wide"], version: true })).done, (await trash({ keep: "web", ids: ["big"], version: true })).done, (await trash({ keep: "web", ids: ["big"], version: true, picked: true })).done], [[], [], ["big"]], "the larger one goes only when the owner picked the smaller");
versionsNow();
locks.clear();
const keepOther = (keep, id) => trashCopies(new Request("https://x/", { method: "POST", body: JSON.stringify({ keep, ids: [id], version: true, picked: true }) }), { ...env, MEDIA_BUCKET: { ...bucket, put: async (k, text) => !(k.startsWith("library/cleaning/") && locks.has(k)) && !!(k.startsWith("library/cleaning/") ? locks.set(k, text) : true) } });
await Promise.all([keepOther("big", "web"), keepOther("web", "big")]);
assert.equal(["big", "web"].filter((id) => drive[id].trashed).length, 1, "two tabs that keep different versions never trash both");

// ---- Helium ----
assert.deepEqual(readChoice('{"same":"edited","keep":"B","why":"Finished\\ncolour"}', ["a", "b"]), { same: "edited", keep: "b", why: "Finished colour" });
for (const bad of ['{"same":"same","keep":"C"}', '{"same":"same","keep":""}', '{"same":"yes","keep":"A"}', '{"same":"same","keep":"A","wh', "no"]) assert.equal(readChoice(bad, ["a", "b"]), null, bad);
const askFor = (ids, more) => askWhich(new Request("https://x/", { method: "POST", body: JSON.stringify({ ids }) }), { ...env, ...more });
assert.deepEqual([(await askFor(["big", "web"], { ANTHROPIC_API_KEY: "paid" })).status, (await askFor(["big"], { GEMINI_API_KEY: "k" })).status], [503, 400], "no paid model steps in");
versionsNow();
for (const f of Object.values(drive)) f.thumbnailLink = "https://lh3.googleusercontent.com/x=s220";
const driveFetch = globalThis.fetch;
let sent = "";
globalThis.fetch = async (url, init) => {
  const { hostname } = new URL(url);
  if (hostname === "lh3.googleusercontent.com") return new Response(new Uint8Array([1, 2, 3]), { headers: { "content-type": "image/jpeg" } });
  if (hostname !== "generativelanguage.googleapis.com") return driveFetch(url, init);
  sent = init.body;
  return answer({ candidates: [{ content: { parts: [{ text: '{"same":"same","keep":"A","why":"More detail."}' }] } }] });
};
assert.deepEqual(await (await askFor(["big", "web"], { GEMINI_API_KEY: "k" })).json(), { same: "same", keep: "big", why: "More detail." });
assert.ok(sent.includes("4000 x 3000") && sent.includes("AQID") && !sent.includes("IMG_1") && !/"big"|"web"/.test(sent), "pictures and sizes go out, names and ids do not");
globalThis.fetch = driveFetch;

// A copy that waits in a Google Photos job stays until it was sent.
const store = { "library/photos/jobs.json": { jobs: [{ id: "gp-1", status: "running", album: 0, at: 1 }] }, "library/photos/plan/gp-1.json": { albums: [{ files: ["keep", "copy"] }] } };
env.MEDIA_BUCKET = { get: async (key) => (store[key] ? { etag: "1", json: async () => store[key] } : null) };
reset();
assert.deepEqual([(await trash({ keep: "keep", ids: ["copy"] })).code, steps], ["sending", []]);
delete env.MEDIA_BUCKET;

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

const [html, ...scripts] = await Promise.all(["public/library-v3.html", "public/library-duplicates-v3.js", "public/library-versions-v3.js"].map((f) => fs.readFile(f, "utf8")));
for (const [, id] of scripts.join("").matchAll(/\$\("([a-z-]+)"\)/g)) assert.ok(html.includes(`id="${id}"`), `#${id} is missing`);
console.log("library-duplicates-test: ok");
