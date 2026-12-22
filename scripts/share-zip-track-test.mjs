// Server ZIP: the v2 request and bytes are pinned; tracked tickets (track:true)
// add folder scope, skip/abort handling, status, cancel and retry.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import worker from "../src/worker.js";
import { LiveTracker } from "../src/live.js";
import { signShareToken } from "../src/share-token.js";
import { makePinFields } from "../src/util.js";

// A clock the test moves: ZIP timestamps and report throttling both read it.
const RealDate = Date;
let now = new RealDate(2026, 0, 2, 3, 4, 6).getTime();
globalThis.Date = class extends RealDate {
  constructor(...a) { super(...(a.length ? a : [now])); }
  static now() { return now; }
};

// Drive: each id streams `chunks` pieces; `fail` counts opens to refuse.
const drive = new Map();
const opens = [];
globalThis.fetch = async (url) => {
  const id = /files\/([^?]+)\?alt=media/.exec(String(url))?.[1];
  const f = drive.get(id);
  opens.push(id);
  if (!f || f.fail-- > 0) return new Response("no", { status: 500 });
  let i = 0;
  return new Response(new ReadableStream({
    async pull(c) {
      await new Promise((r) => setTimeout(r, 0));
      await f.onPull?.(i);
      if (f.breakAt === i) return c.error(new Error("Drive dropped"));
      if (i++ >= f.chunks) return c.close();
      now += f.tick || 0;
      c.enqueue(new TextEncoder().encode(f.data));
    },
  }));
};

const values = new Map();
const ttls = new Map();
const blobs = new Map();
const tracker = Object.create(LiveTracker.prototype);
Object.assign(tracker, { state: { storage: { sql: null } }, zips: new Map() });
const reports = [];
const env = {
  ADMIN_TOKEN: "test-admin",
  GOOGLE_CLIENT_ID: "google-client",
  KV: {
    get: async (k, type) => (values.has(k) ? (type === "json" ? JSON.parse(values.get(k)) : values.get(k)) : null),
    put: async (k, v, o) => { values.set(k, String(v)); ttls.set(k, o?.expirationTtl); },
    delete: async (k) => void values.delete(k),
    list: async () => ({ keys: [], list_complete: true }),
  },
  MEDIA_BUCKET: { get: async (k) => (blobs.has(k) ? { json: async () => JSON.parse(blobs.get(k)) } : null) },
  LIVE_TRACKER: {
    idFromName: () => "global",
    get: () => ({
      fetch: async (url, init) => {
        if (String(url).includes("/zip-progress")) reports.push(JSON.parse(init.body));
        return tracker.fetch(new Request(url, init));
      },
    }),
  },
};
values.set("gtoken", JSON.stringify({ tok: "t", exp: now / 1000 + 9 * 86400 }));

const share = { slug: "s", label: "My Trip", mode: "gallery", requireAuth: false, folderIds: ["root"], folderNames: ["Root"], permissionIds: {}, ...(await makePinFields("2468")) };
values.set("share:s", JSON.stringify(share));
values.set("share:other", JSON.stringify({ ...share, slug: "other", pinHash: null }));

const row = (id, f, n, data = "x") => {
  drive.set(id, { data, chunks: 1 });
  return { id, f, n, s: data.length, m: "image/jpeg", t: 1, r: "abc" };
};
const seed = (files, folders, extra = {}) => {
  values.set("share-stats:s", JSON.stringify({ r2Key: "stats/s.json", complete: true, files: files.length, ...extra }));
  blobs.set("stats/s.json", JSON.stringify({ folders }));
  blobs.set("stats/s.files.json", JSON.stringify({ files }));
};

const pending = [];
const ctx = { waitUntil: (p) => pending.push(p) };
const call = (path, body, headers = {}, e = env) => worker.fetch(new Request(`https://drop.test${path}`, body ? { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) } : { headers }), e, ctx);
const ticketFor = async (body) => {
  const res = await call("/api/share/zip-ticket", { slug: "s", pin: "2468", ...body });
  return { http: res.status, ...(await res.json()) };
};
const status = async (ticket) => (await call(`/api/share/zip-status/${ticket}`)).json();
const download = async (ticket) => {
  const res = await call(`/api/share/zip/${ticket}`);
  assert.equal(res.status, 200);
  const bytes = await res.arrayBuffer().then((b) => Buffer.from(b), () => null);
  await Promise.all(pending.splice(0));
  return { res, bytes };
};
// Central directory -> { name: content }.
const unzip = (buf) => {
  const eocd = buf.length - 22;
  assert.equal(buf.readUInt32LE(eocd), 0x06054b50);
  const out = {};
  let at = buf.readUInt32LE(eocd + 16);
  for (let i = 0; i < buf.readUInt16LE(eocd + 10); i++) {
    assert.equal(buf.readUInt32LE(at), 0x02014b50);
    const size = buf.readUInt32LE(at + 20);
    const n = buf.readUInt16LE(at + 28);
    const local = buf.readUInt32LE(at + 42);
    const start = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
    out[buf.toString("utf8", at + 46, at + 46 + n)] = buf.toString("utf8", start, start + size);
    at += 46 + n + buf.readUInt16LE(at + 30) + buf.readUInt16LE(at + 32);
  }
  return out;
};

// ---- v2: no `track`, every byte as it was ----
seed([row("a", "root", "one.jpg", "hello"), row("b", "root", "one.jpg", "world!")], { root: { name: "Root", path: "Root", subfolders: [] } });
const dl = async (id) => ({ dl: await signShareToken(env, "dl", "s", id), name: "ignored" });
let r = await ticketFor({ files: [await dl("a"), await dl("b")] });
assert.deepEqual(r, { http: 200, ticket: r.ticket, url: `/api/share/zip/${r.ticket}`, expiresAt: now + 900_000, count: 2, blocked: [] });
assert.equal(ttls.get(`sharezip:${r.ticket}`), 900);
assert.deepEqual(JSON.parse(values.get(`sharezip:${r.ticket}`)), {
  slug: "s", label: "My Trip", zipName: "My_Trip.zip", expiresAt: now + 900_000,
  files: [{ fileId: "a", name: "one.jpg", size: 5, mime: "image/jpeg" }, { fileId: "b", name: "one.jpg", size: 6, mime: "image/jpeg" }],
});
let got = await download(r.ticket);
assert.deepEqual(Object.fromEntries(got.res.headers), {
  "cache-control": "private, no-store",
  "content-disposition": "attachment; filename*=UTF-8''My_Trip.zip",
  "content-type": "application/zip",
  "x-content-type-options": "nosniff",
  "x-robots-tag": "noindex, nofollow, noarchive",
});
assert.deepEqual(unzip(got.bytes), { "one.jpg": "hello", "one (1).jpg": "world!" });
assert.equal(createHash("sha256").update(got.bytes).digest("hex"), "5fbace6cf41663aeaee1b0dee645a13232b50129ed0f425b642a3f0d9815f9b2", "v2 archive bytes");
drive.get("b").fail = 1;
got = await download(r.ticket);
assert.equal(got.bytes, null, "v2 still aborts on the first open failure");
assert.equal(reports.length, 0, "v2 reports nothing");

// ---- scope: everything under the share, paths kept ----
const folders = {
  root: { name: "Root", path: "Root", subfolders: ["d1", "dots"] },
  d1: { name: "Day 1", path: "Root/Day 1", subfolders: ["am"] },
  am: { name: "a/m", path: "Root/Day 1/a/m", subfolders: [] },
  dots: { name: "..", path: "Root/..", subfolders: [] },
  gone: { name: "Removed", path: "Removed", subfolders: [] },
};
const tree = [
  row("f1", "root", "top.jpg", "top"),
  row("f2", "d1", "IMG_1.jpg", "one"),
  row("f3", "am", "IMG_1.jpg", "two"),
  row("f4", "dots", "d.jpg", "dot"),
  row("f5", "gone", "secret.jpg"),
  { ...row("f6", "d1", "tool.exe"), m: "application/x-msdownload" },
];
seed(tree, folders);
const all = (extra = {}) => ticketFor({ track: true, all: true, ...extra });

r = await all();
assert.deepEqual([r.http, r.count, r.bytes, r.complete, r.blocked], [200, 4, 12, true, ["tool.exe"]]);
assert.equal(r.expiresAt, now + 7200_000);
assert.equal(ttls.get(`sharezip:${r.ticket}`), 7200, "status and retry outlive a long download");
assert.deepEqual(await status(r.ticket), { state: "waiting" });
got = await download(r.ticket);
assert.deepEqual(unzip(got.bytes), { "top.jpg": "top", "Day 1/IMG_1.jpg": "one", "Day 1/a_m/IMG_1.jpg": "two", "_/d.jpg": "dot" }, "removed folder left out; no '..' segment");
assert.deepEqual(await status(r.ticket), { state: "done", sent: 12, total: 12, files: 4, missing: [], missingCount: 0 });
assert.deepEqual((await ticketFor({ track: true, retry: r.ticket })).error, "nothing to retry");

const folderToken = await signShareToken(env, "ls", "s", "d1");
r = await all({ direct: true });
assert.deepEqual(Object.keys(unzip((await download(r.ticket)).bytes)), ["top.jpg"], "direct: only files that sit in the shared folder itself");
r = await all({ folderToken, direct: true });
assert.deepEqual(Object.keys(unzip((await download(r.ticket)).bytes)), ["IMG_1.jpg"], "direct under a folder token");
r = await all({ folderToken, except: ["f2"] });
assert.deepEqual(unzip((await download(r.ticket)).bytes), { "a_m/IMG_1.jpg": "two" });
assert.equal((await all({ folderToken: await signShareToken(env, "ls", "s", "gone") })).http, 400, "old token of a removed folder");
assert.equal((await all({ folderToken: await signShareToken(env, "ls", "s", "new") })).http, 409);
seed(tree, folders, { complete: false });
assert.equal((await all()).complete, false, "a partial index is said, not hidden");

const many = Array.from({ length: 1002 }, (_, i) => ({ id: `m${i}`, f: "root", n: `${i}.jpg`, s: 1, m: "image/jpeg", r: "a" }));
seed(many, folders);
const before = values.size;
r = await all({ except: ["m0"] });
assert.deepEqual(r, { http: 413, error: r.error, count: 1001, limit: 1000 });
assert.equal(values.size, before, "no ticket over the limit");
assert.equal((await all({ except: ["m0", "m1"] })).count, 1000);
const picks = await Promise.all(many.slice(0, 1001).map((f) => dl(f.id)));
assert.equal((await ticketFor({ track: true, files: picks })).http, 413, "tracked selections are never cut");
assert.equal((await ticketFor({ files: picks })).count, 1000, "v2 still cuts");

blobs.delete("stats/s.files.json");
r = await all();
assert.deepEqual(r, { http: 409, error: "not indexed", indexed: false });

// ---- a file that will not open is skipped, after one more try ----
const five = () => {
  const files = ["1", "2", "3", "4", "5"].map((n) => row(`g${n}`, "root", `${n}.jpg`, `data${n}`));
  seed(files, folders);
  return all();
};
r = await five();
drive.get("g2").fail = 2;
drive.get("g3").fail = 1;
opens.length = 0;
got = await download(r.ticket);
assert.deepEqual(opens, ["g1", "g2", "g2", "g3", "g3", "g4", "g5"]);
let zip = unzip(got.bytes);
assert.deepEqual(Object.keys(zip), ["1.jpg", "3.jpg", "4.jpg", "5.jpg", "MISSING FILES.txt"]);
assert.match(zip["MISSING FILES.txt"], /\r\n2\.jpg\r\n$/);
assert.deepEqual(await status(r.ticket), { state: "short", sent: 20, total: 25, files: 5, missing: ["2.jpg"], missingCount: 1 });
let again = await ticketFor({ track: true, retry: r.ticket });
assert.deepEqual([again.http, again.count, again.bytes, again.blocked], [200, 1, 5, []]);
drive.get("g2").fail = 0;
assert.deepEqual(unzip((await download(again.ticket)).bytes), { "2.jpg": "data2" }, "only the missing file");

// Same share only, same gates.
assert.equal((await ticketFor({ slug: "other", track: true, retry: r.ticket })).http, 403);
assert.equal((await ticketFor({ pin: "1111", track: true, retry: r.ticket })).http, 403);
assert.equal((await ticketFor({ track: true, retry: "nope" })).http, 404);
values.set("share:s", JSON.stringify({ ...share, folderIds: ["elsewhere"] }));
assert.equal((await ticketFor({ track: true, retry: r.ticket })).http, 410, "a retry does not reach a folder the owner took out");
values.set("share:s", JSON.stringify({ ...share, folderIds: ["elsewhere", "root"] }));
assert.equal((await ticketFor({ track: true, retry: r.ticket })).http, 200, "adding one changes nothing");
values.set("share:s", JSON.stringify(share));

// ---- a file that breaks midway ends the archive ----
r = await five();
drive.get("g2").fail = 2;
drive.get("g3").breakAt = 0;
got = await download(r.ticket);
assert.equal(got.bytes, null);
let st = await status(r.ticket);
assert.deepEqual([st.state, st.missing, st.missingCount], ["failed", ["2.jpg", "3.jpg", "4.jpg", "5.jpg"], 4]);
assert.equal((await ticketFor({ track: true, retry: r.ticket })).count, 5, "the browser discards a broken archive, so everything is sent again");

// ---- cancel ----
r = await five();
let cancelled;
drive.get("g2").onPull = async (i) => {
  if (i === 0) {
    assert.equal((await status(r.ticket)).state, "running");
    now += 1000; // so a report goes out and its reply carries the cancel
    cancelled = await call(`/api/share/zip-cancel/${r.ticket}`, {});
    assert.equal(cancelled.headers.get("cache-control"), "no-store");
  }
};
drive.get("g2").chunks = 5;
opens.length = 0;
got = await download(r.ticket);
assert.equal(got.bytes, null);
assert.equal(opens.includes("g4"), false, "nothing more is fetched");
st = await status(r.ticket);
assert.deepEqual([st.state, st.missingCount], ["cancelled", 4]);
assert.equal((await ticketFor({ track: true, retry: r.ticket })).count, 5, "so does a cancelled one");

r = await five();
await call(`/api/share/zip-cancel/${r.ticket}`, {});
assert.equal((await status(r.ticket)).state, "cancelled", "before the download began");
assert.equal((await ticketFor({ track: true, retry: r.ticket })).count, 5);
assert.equal((await download(r.ticket)).bytes, null);

// Never started, or status lost: retry is everything.
r = await five();
assert.equal((await ticketFor({ track: true, retry: r.ticket })).count, 5);

// The guest hanging up still gets a final report.
r = await five();
const res = await call(`/api/share/zip/${r.ticket}`);
await res.body.cancel();
await Promise.all(pending.splice(0));
assert.equal((await status(r.ticket)).state, "cancelled");

// Status and cancel need a live tracked ticket; a report failing changes nothing.
assert.equal((await call("/api/share/zip-status/random")).status, 404);
assert.equal((await call("/api/share/zip-cancel/random", {})).status, 404);
const v2 = await ticketFor({ files: [await dl("g1")] });
assert.equal((await call(`/api/share/zip-status/${v2.ticket}`)).status, 404);
r = await five();
const broken = { ...env, LIVE_TRACKER: { idFromName: () => "global", get: () => ({ fetch: async () => { throw new Error("DO down"); } }) } };
const quiet = await call(`/api/share/zip/${r.ticket}`, null, {}, broken);
assert.equal(Object.keys(unzip(Buffer.from(await quiet.arrayBuffer()))).length, 5);
await Promise.all(pending.splice(0));

// A tracker that is down or never answers: status says so, the download does not care.
r = await five();
for (const path of [`/api/share/zip-status/${r.ticket}`, `/api/share/zip-cancel/${r.ticket}`]) {
  assert.equal((await call(path, path.includes("cancel") ? {} : undefined, {}, broken)).status, 503, path);
}
const hung = { ...env, LIVE_TRACKER: { idFromName: () => "global", get: () => ({ fetch: () => new Promise(() => {}) }) } };
const stuck = await call(`/api/share/zip/${r.ticket}`, null, {}, hung);
assert.equal(Object.keys(unzip(Buffer.from(await stuck.arrayBuffer()))).length, 5);
await Promise.all(pending.splice(0));

// A report arriving after the final one does not reopen the download.
await download(r.ticket);
await tracker.fetch(new Request("https://live.internal/zip-progress", { method: "POST", body: JSON.stringify({ ticket: r.ticket, state: "running", sent: 1 }) }));
assert.equal((await status(r.ticket)).state, "done");

// ---- blocked visitors ----
const banned = { ...env, LIVE_TRACKER: { idFromName: () => "global", get: () => ({ fetch: async () => Response.json({ banned: true }) }) } };
const cookie = { cookie: "hd_did=0123456789abcdef01234567" };
for (const [path, body] of [[`/api/share/zip-status/${r.ticket}`], [`/api/share/zip-cancel/${r.ticket}`, {}], [`/api/share/zip/${r.ticket}`], ["/api/share/zip-ticket", { slug: "s", pin: "2468" }]]) {
  const out = await call(path, body, cookie, banned);
  assert.deepEqual([out.status, await out.json()], [403, { error: "blocked" }], path);
}

// ---- reports stay bounded ----
const big = async (size) => {
  seed([{ ...row("big", "root", "big.jpg", "x"), s: size }], folders);
  Object.assign(drive.get("big"), { chunks: 500, tick: 1000 });
  const t = await all();
  reports.length = 0;
  await download(t.ticket);
  return reports;
};
assert.ok((await big(500)).length <= 52 && reports.length > 10, `2% steps: ${reports.length}`);
assert.equal(reports.at(-1).state, "done");
assert.ok((await big(0)).length <= 60, `unknown sizes: ${reports.length}`);
assert.equal(reports.at(-1).state, "done");

console.log("share-zip-track test: ok");
