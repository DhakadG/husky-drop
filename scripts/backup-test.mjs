// The daily backup: what it holds, what it never holds, and that a bad day does not replace a good copy.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { backupState, R2_PREFIXES, shrunk } from "../src/backup.js";

const kv = new Map();
const shelf = new Map();
const put = (key, value, metadata = null) => kv.set(key, { value: JSON.stringify(value), metadata });
for (let i = 0; i < 230; i++) put(`link:drop-${i}`, { slug: `drop-${i}`, label: "A drop" });
put("link:locked", { slug: "locked", pinHash: "HASH", pinSalt: "SALT", pinAlgo: "pbkdf2" });
put("share:album", { slug: "album", folderIds: ["f1"], pinHash: null, pinSalt: null, pinAlgo: null });
put("profile:p1", { name: "Guest" }, { email: "guest@example.com" });
put("shares:index", ["album"]);
put("settings:owner", { name: "Owner" });
put("gtoken", { tok: "GOOGLE" });
put("follow:album:SIGNED", "");
put("recent:album", { a: 1 });
const PEOPLE = JSON.stringify({ people: [{ id: "a", name: "One", files: Array.from({ length: 40 }, (_, i) => `file-${i}`) }] });
shelf.set("library/people.json", PEOPLE);
shelf.set("library/photos/jobs.json", '{"jobs":[]}');
shelf.set("library/photos/token.json", "BOX");
shelf.set("library/photos/sent/abc-1", "MARK");
shelf.set("library/photos/written/dt-1.json", '{"rows":[]}');
shelf.set("library/state.json", "INDEX");
shelf.set("library/run1/0.json", "PAGE");
shelf.set("comments/album.json", '{"list":[]}');
shelf.set("favs/album/g.json", '{"ids":[]}');
shelf.set("media/f/thumb", "PIXELS");

const PAGE = 100;
const pageOf = (all, cursor) => ({ part: all.slice(Number(cursor || 0), Number(cursor || 0) + PAGE), next: Number(cursor || 0) + PAGE });
const logs = [];
const marks = []; // what src/job-alerts.js reads
const env = {
  GOOGLE_CLIENT_ID: "backup-test",
  KV: {
    async put(key) { marks.push(key); },
    async get(key) { return key === "gtoken" ? { tok: "t", exp: Date.now() / 1000 + 3600 } : null; },
    async list({ prefix, cursor }) {
      const all = [...kv.keys()].filter((k) => k.startsWith(prefix));
      const { part, next } = pageOf(all, cursor);
      return { keys: part.map((name) => ({ name })), list_complete: next >= all.length, cursor: String(next) };
    },
    async getWithMetadata(keys) {
      assert.ok(keys.length <= 100, "KV reads 100 keys at once");
      return new Map(keys.map((k) => [k, kv.get(k) || { value: null, metadata: null }]));
    },
  },
  MEDIA_BUCKET: {
    async list({ prefix, delimiter, cursor }) {
      const all = [...shelf.keys()].filter((k) => k.startsWith(prefix) && !(delimiter && k.slice(prefix.length).includes(delimiter)));
      const { part, next } = pageOf(all, cursor);
      return { objects: part.map((key) => ({ key })), truncated: next < all.length, cursor: String(next) };
    },
    async get(key) {
      if (env.broken === key) throw new Error("R2 is away");
      return { text: async () => shelf.get(key) };
    },
  },
  LIVE_TRACKER: { idFromName: () => "x", get: () => ({ fetch: async (_, init) => { logs.push(JSON.parse(init.body)); return new Response("{}"); } }) },
};

const drive = { shared: false, files: [] };
const reply = (value) => new Response(JSON.stringify(value), { headers: { "content-type": "application/json" } });
async function stored(init) {
  const raw = Buffer.from(await init.body.arrayBuffer());
  const at = raw.indexOf("\r\n\r\n", raw.indexOf("application/gzip")) + 4;
  const zipped = raw.subarray(at, raw.lastIndexOf("\r\n--"));
  const meta = JSON.parse(raw.toString("latin1").split("\r\n\r\n")[1].split("\r\n--")[0]);
  assert.ok(Object.values(meta.appProperties).every((v) => typeof v === "string"), "Drive refuses a property that is not text");
  return { meta, zipped, text: gunzipSync(zipped).toString() };
}
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(input);
  if (drive.refuse && url.pathname.startsWith("/upload/")) return Response.json({ error: { message: "Not today", errors: [{ reason: "someReason" }] } }, { status: 403 });
  if (url.pathname.startsWith("/upload/")) {
    const { meta, zipped, text } = await stored(init);
    const id = url.pathname.split("/files/")[1];
    if (id) Object.assign(drive.files.find((f) => f.id === id), { ...meta, zipped, text });
    else drive.files.unshift({ id: `b${drive.files.length + 1}`, ...meta, zipped, text });
    return reply({ id: "b", size: String(zipped.length) });
  }
  if (url.searchParams.get("fields") === "shared") return reply({ shared: drive.shared });
  const q = url.searchParams.get("q");
  assert.ok(q.includes("in parents"), "it looks in one place only");
  return reply({ files: q.includes("vnd.google-apps.folder") ? [{ id: "folder", name: "_backup" }] : drive.files.slice(0, 1) });
};
const run = async () => {
  await backupState(env);
  await new Promise((r) => setTimeout(r));
  return logs.at(-1);
};

assert.equal((await run()).level, "info");
assert.deepEqual(marks, ["alerts:backup"]);
const [first] = drive.files;
assert.deepEqual(first.parents, ["folder"]);
for (const secret of ["HASH", "SALT", "GOOGLE", "BOX", "SIGNED", "MARK", "INDEX", "PAGE", "PIXELS"]) assert.ok(!first.text.includes(secret), `${secret} stays out`);
for (const [key, value] of Object.entries(first.appProperties)) assert.ok(key.length + value.toString().length <= 124, "Drive takes 124 bytes for a property");

// Back again: the file as it is in Drive, through the script, gives every record as it was.
const dir = mkdtempSync(join(tmpdir(), "backup-"));
writeFileSync(join(dir, "b.gz"), first.zipped);
execFileSync(process.execPath, ["scripts/unpack-state.mjs", join(dir, "b.gz"), join(dir, "out")]);
const back = new Map(JSON.parse(readFileSync(join(dir, "out", "kv.json"), "utf8")).map((e) => [e.key, e]));
assert.equal([...back.keys()].filter((k) => k.startsWith("link:")).length, 231);
assert.equal(back.get("link:drop-229").value, kv.get("link:drop-229").value);
assert.deepEqual(back.get("profile:p1"), { key: "profile:p1", ...kv.get("profile:p1") });
assert.equal(JSON.parse(back.get("link:locked").value).disabled, true, "a link that had a PIN comes back paused, not open");
assert.equal(back.get("shares:index").value, '["album"]', "the lists that name the records come back too");
assert.equal(JSON.parse(back.get("share:album").value).disabled, undefined);
assert.equal(readFileSync(join(dir, "out", "r2", "library", "people.json"), "utf8"), PEOPLE);
assert.equal(readFileSync(join(dir, "out", "r2", "favs", "album", "g.json"), "utf8"), '{"ids":[]}');
rmSync(dir, { recursive: true, force: true });

// The same file the next day; a new one beside it when something is suddenly gone.
await run();
assert.equal(drive.files.length, 1);
shelf.set("library/people.json", '{"people":[]}');
assert.equal((await run()).level, "warn");
assert.equal(drive.files.length, 2);
assert.ok(drive.files[1].text.includes("file-39"), "the older copy still has the people");
assert.deepEqual(shrunk({ "link:": "100", "favs/": "100" }, { "link:": "49", "favs/": "50" }), ["link:"]);

// A read that fails, or a folder that others can open: nothing is written, and the log says so.
const before = drive.files[0].text;
env.broken = "comments/album.json";
assert.equal((await run()).level, "error");
env.broken = "";
drive.refuse = true;
assert.match((await run()).message, /403 someReason to (POST|PATCH): Not today/, "the log says why Google refused");
drive.refuse = false;
drive.shared = true;
assert.match((await run()).message, /shared/);
assert.equal(drive.files[0].text, before);

// Every kind of key in KV is either in the backup or here, with the reason. A new one fails until somebody decides.
const NOT_KEPT = {
  "made again from the records": ["share-index", "share-stats", "share-previews", "share-thumbs", "previews", "media", "changes"],
  "what the jobs did last": ["alerts"],
  "short-lived": ["libzip", "sharezip", "started", "bfg", "bf", "recent", "events", "ev", "drive", "folder", "pathfolder", "cerr", "dtrack", "strack", "login", "favs", "comments", "path", "digest"],
  "a guest gets it again on the next visit, and its key is the link that ends the mails": ["follow"],
  "old sign-ins end by themselves after a week": ["signout"],
  "pictures, set again in one step": ["face"],
};
const kept = new Set(["links", "shares", "link", "share", "profile", "nomail", "stats", "sstats", "settings", "images"]);
const known = new Set([...kept, ...Object.values(NOT_KEPT).flat()]);
const lines = readdirSync("src").flatMap((f) => readFileSync(join("src", f), "utf8").split("\n")).filter((line) => /KV\.|[kK]ey\b[^:]*=|_?KEY\b.*=|PREFIX = |DELTA = |rateLimit/.test(line));
const kinds = new Set(lines.flatMap((line) => [...line.matchAll(/["`]([a-z][a-z-]*):(?!\/\/)/g)].map((m) => m[1])));
assert.ok(kinds.has("link") && kinds.has("follow") && kinds.has("profile"), "the keys are found");
assert.deepEqual([...kinds].filter((kind) => !known.has(kind)), [], "a new kind of key: add it to src/backup.js or to NOT_KEPT");

// The same for the folders in R2.
const NOT_KEPT_R2 = ["library/photos/plan/", "library/photos/sent/", "library/photos/item/", "library/cleaning/", "media/", "stats/"];
const source = readdirSync("src").map((f) => readFileSync(join("src", f), "utf8")).join("\n");
const folders = new Set([...source.matchAll(/["`]((?:library|comments|favs|media|stats)\/[^"`$]*)/g)].map((m) => m[1].slice(0, m[1].lastIndexOf("/") + 1)));
assert.ok(folders.has("library/photos/sent/") && folders.has("comments/"), "the folders are found");
assert.deepEqual([...folders].filter((f) => !R2_PREFIXES.includes(f) && !NOT_KEPT_R2.some((left) => f.startsWith(left))), [], "a new folder in R2: add it to src/backup.js or to NOT_KEPT_R2");
console.log("backup-test: ok");
