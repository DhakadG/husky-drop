// Fetch a shoot: links, the tree, the filters, the names on disk and the rclone list.
import assert from "node:assert/strict";
import { addItems, diskName, diskNames, filesOf, goodRemote, kindOf, listName, newFolder, parseLink, picked, rcloneCommand, rcloneFile, rcloneList, startsOff, tally, tick } from "../public/library-get-data-v3.js";
import { getShoot } from "../src/library-get.js";

const ID = "1AbCdEfGhIjKlMnOp-_x";
for (const link of [`https://drive.google.com/drive/folders/${ID}?usp=sharing`, `https://drive.google.com/drive/u/1/folders/${ID}`, `https://drive.google.com/open?id=${ID}`, `https://drive.google.com/file/d/${ID}/view`, `  ${ID} `]) assert.deepEqual(parseLink(link), { id: ID, key: "" }, link);
assert.deepEqual(parseLink(`https://drive.google.com/drive/folders/${ID}?resourcekey=0-abc_D`), { id: ID, key: "0-abc_D" });
for (const bad of ["", "hello", "https://example.com/folders/" + ID, "https://drive.google.com.evil.io/drive/folders/" + ID, "https://drive.google.com/drive/my-drive"]) assert.equal(parseLink(bad), null, bad);

const kinds = { "C0001.MP4": "video", "C0001M01.XML": "extra", "A.ARW": "raw", "a.wav": "sound", "a.xmp": "file", "GX01.LRV": "extra", "a.mxf": "video", ".DS_Store": "extra", README: "file" };
for (const [name, kind] of Object.entries(kinds)) assert.equal(kindOf({ name, mime: "" }), kind, name);
assert.equal(startsOff({ ext: "xml", kind: "extra" }, {}), true);
assert.equal(startsOff({ ext: "xml", kind: "extra" }, { xml: false }), false, "the owner's last choice wins");

const file = (id, name, size = 10, more = {}) => ({ id, name, size, mime: "", ...more });
const root = newFolder({ id: "root0", name: "Shoot" });
const seen = new Set(["root0"]);
const [card] = addItems(root, [{ id: "card", name: "Card 1", folder: true }, file("a", "a.mp4"), file("g", "Plan", 0, { no: "google" })], seen);
assert.deepEqual(addItems(card, [{ id: "root0", name: "loop", folder: true }, file("b", "b.MP4", 5), file("x", "b.XML", 1)], seen), [], "a shortcut back up is not read again");
const off = new Set(["xml"]);
let sum = tally(root, off);
assert.deepEqual([sum.n, sum.bytes, sum.left, sum.no], [2, 15, 1, 1]);
assert.deepEqual(sum.types.map((t) => t.ext), ["mp4", "xml"], "a Google Doc is no file type");
tick(card, false);
assert.deepEqual(picked(root, off).map((f) => f.id), ["a"]);
const [late] = addItems(card, [{ id: "late", name: "Late", folder: true }], seen);
addItems(late, [file("l", "l.mp4")], seen);
assert.deepEqual(picked(root, off).map((f) => f.id), ["a"], "what arrives later in an unticked folder stays out");
tick(root, true);
assert.equal(picked(root, off).length, 3);
assert.ok(![...filesOf(root)].find((f) => f.id === "g").on, "a Google Doc cannot be ticked");
assert.equal(tally(root, off).n, card.sum.n + 1);

assert.deepEqual(["a:b?.mp4", "CON.txt", "end. ", "..", "a/b"].map(diskName), ["a_b_.mp4", "_CON.txt", "end", "_", "a_b"]);
const names = diskNames([file("id-zzzzzz2", "A.mp4"), file("id-zzzzzz1", "a.mp4"), { id: "id-folder9", name: "a.mp4", folder: true }]);
assert.equal(new Set([...names.values()].map((n) => n.toLowerCase())).size, 3, "no two things get one name");
assert.equal(names.get("id-zzzzzz2"), "A (zzzzz2).mp4".replace("zzzzz2", "id-zzzzzz2".slice(-6)));

const list = rcloneList([{ path: ["Card 1"], name: "a;b #1.mp4" }, { path: ["Card 1"], name: "a;b #1.mp4" }, { path: [], name: "c.mp4" }]);
assert.deepEqual(list, { text: "Card 1/a;b #1.mp4\nc.mp4\n", lost: 1 });
assert.equal(rcloneList([{ path: ["A/B"], name: "c\n1.mp4" }]).text, "A／B/c␊1.mp4\n", "a slash in a name is no folder");
assert.equal(listName("Shoot $100"), "Shoot _100", "the saved list and the command have one name");
assert.equal(rcloneFile({ link: { id: ID }, name: "x.mp4", remote: "gdrive", to: "D:\\Shoots\\" }), `rclone backend copyid "gdrive:" ${ID} "D:/Shoots/" --progress`);
const command = rcloneCommand({ link: { id: ID, key: "0-k" }, name: 'My "shoot" $(x)', remote: "gdrive", to: "", list: "l.txt" });
assert.ok(command.startsWith(`rclone copy "gdrive,root_folder_id=${ID},resource_key=0-k:" "My _shoot_ _(x)" --files-from-raw "l.txt"`), command);
assert.ok(goodRemote("gdrive") && !goodRemote("a:b") && !goodRemote("--x"));

// ---- The Worker ----
const realFetch = globalThis.fetch;
const asked = [];
const answers = {
  link: { id: "link", name: "Shoot", mimeType: "application/vnd.google-apps.folder", resourceKey: "0-k" },
  target: { id: "target", name: "real.mp4", mimeType: "video/mp4", size: "7", capabilities: { canDownload: true, canCopy: false } },
};
globalThis.fetch = async (url, init = {}) => {
  const { pathname, hostname } = new URL(url);
  if (hostname === "oauth2.googleapis.com") return Response.json({ access_token: "t", expires_in: 3600 });
  asked.push([pathname.split("/").pop(), init.headers["x-goog-drive-resource-keys"]]);
  if (pathname.endsWith("/files")) return Response.json({ files: [
    { id: "s1", name: "to.mp4", mimeType: "application/vnd.google-apps.shortcut", shortcutDetails: { targetId: "target", targetResourceKey: "0-t" } },
    { id: "s2", name: "dead", mimeType: "application/vnd.google-apps.shortcut", shortcutDetails: { targetId: "nowhere" } },
    { id: "d", name: "Plan", mimeType: "application/vnd.google-apps.document" },
    { id: "x", name: "C1M01.XML", mimeType: "text/xml", size: "3", capabilities: { canDownload: false } },
  ], nextPageToken: "n" });
  const found = answers[pathname.split("/").pop()];
  return found ? Response.json(found) : new Response("{}", { status: 404 });
};
const env = { GOOGLE_CLIENT_ID: "get-test", KV: { get: async () => null, put: async () => {} } };
const ask = async (what, params) => { const r = await getShoot(env, what, new URLSearchParams(params)); return { status: r.status, ...(await r.json()) }; };
assert.deepEqual((await ask("open", { id: "link", key: "0-k" })).item, { id: "link", name: "Shoot", folder: true, key: "0-k" });
assert.deepEqual(asked[0], ["link", "link/0-k"], "Drive gets the key of the link");
assert.equal((await ask("open", { id: "nowhere" })).code, "access", "a folder we cannot see is not an empty one");
assert.equal((await ask("open", { id: "../x" })).status, 400);
assert.equal((await ask("list", { id: "link", key: "a/b,c" })).status, 400, "a key cannot add a header");
const page = await ask("list", { id: "link", key: "0-k" });
assert.equal(page.next, "n");
assert.deepEqual(page.items.map((f) => [f.id, f.name, f.size, f.no, f.still]), [["target", "to.mp4", 7, undefined, true], ["s2", "dead", 0, "gone", undefined], ["d", "Plan", 0, "google", undefined], ["x", "C1M01.XML", 3, "owner", undefined]]);
assert.ok(asked.some(([id, key]) => id === "target" && key === "target/0-t"));
globalThis.fetch = realFetch;
console.log("library-get-test: ok");
