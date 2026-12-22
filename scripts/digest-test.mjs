// The album e-mail: who is remembered, who gets one, and how it is stopped. Nothing is really sent.
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { viewerCookie } from "../src/auth.js";
import { makePinFields } from "../src/util.js";
import { noteFollower, sendDigests, unsubscribe } from "../src/share-digest.js";

const DAY = 86_400_000;
const RealDate = Date;
let clock = RealDate.UTC(2026, 11, 1, 12);
globalThis.Date = class extends RealDate {
  constructor(...args) { super(...(args.length ? args : [clock])); }
  static now() { return clock; }
};
let refuse = false;
let batches = [];
globalThis.fetch = async (url, init) => {
  if (String(url).includes("googleapis.com")) return new Response("{}", { status: 500 }); // Drive is not part of this
  assert.equal(String(url), "https://api.resend.com/emails/batch");
  if (refuse) return new Response("daily_quota_exceeded", { status: 429 });
  batches.push({ key: init.headers["idempotency-key"], mails: JSON.parse(init.body) });
  return Response.json({ data: [] });
};

const kv = new Map();
const blobs = new Map();
let banned = "";
let trackerDown = false;
const env = {
  ADMIN_TOKEN: "test-admin", GOOGLE_CLIENT_ID: "google-client", RESEND_API_KEY: "test", NOTIFY_FROM: "Arukura <a@example.com>",
  KV: {
    get: async (k, type) => (kv.has(k) ? (type === "json" ? JSON.parse(kv.get(k).value) : kv.get(k).value) : null),
    getWithMetadata: async (k) => ({ value: kv.get(k)?.value ?? null, metadata: kv.get(k)?.metadata ?? null }),
    put: async (k, value, { metadata, expiration } = {}) => void kv.set(k, { value, metadata, expiration }),
    delete: async (k) => void kv.delete(k),
    list: async ({ prefix = "" } = {}) => ({ keys: [...kv].filter(([k]) => k.startsWith(prefix)).map(([name, { metadata }]) => ({ name, metadata })), list_complete: true }),
  },
  MEDIA_BUCKET: { get: async (k) => (blobs.has(k) ? { json: async () => JSON.parse(blobs.get(k)) } : null) },
  LIVE_TRACKER: { idFromName: () => "global", get: () => ({ fetch: async (url, init) => trackerDown ? new Response("", { status: 500 }) : Response.json({ banned: !!banned && JSON.parse(init?.body || "{}").email === banned }) }) },
};
const set = (k, v) => env.KV.put(k, JSON.stringify(v));
const settings = (digest) => set("settings:owner", { name: "Lena", albumMail: digest });
const share = { slug: "trip", label: "Trip <b>2026</b>", mode: "gallery", requireAuth: true, folderIds: ["root"], folderNames: ["Root"], createdAt: 5, permissionIds: {} };
await set("share:trip", share);
await set("shares:index", ["trip"]);
await set("share-stats:trip", { r2Key: "stats/trip.json", files: 1 });
const files = [{ id: "old", f: "root", n: "old.jpg", s: 1, m: "image/jpeg", t: 1, c: clock - DAY, r: "a", th: 1 }];
const index = () => {
  blobs.set("stats/trip.files.json", JSON.stringify({ files }));
  blobs.set("stats/trip.json", JSON.stringify({ folders: { root: { name: "Root", path: "Root", root: true, subfolders: [] } } }));
};
const add = (id, c = clock) => { files.push({ ...files[0], id, n: `${id}.jpg`, c }); index(); };
index();
const asha = { email: "Asha@example.com", name: "Asha" };
const visit = () => noteFollower(env, share, asha, "https://x.test");
const night = async () => { batches = []; await sendDigests(env); return batches.flatMap((b) => b.mails); };
const followers = () => [...kv.keys()].filter((k) => k.startsWith("follow:"));

await settings(false);
await visit();
assert.deepEqual(followers(), [], "off: nobody is remembered");
await settings(true);
await noteFollower(env, share, null, "https://x.test");
assert.deepEqual(followers(), [], "nor somebody without a Google account");
await visit();
assert.equal(followers().length, 1);
assert.ok(!followers()[0].includes("sha@"), "the key does not name the account");
assert.equal((await night()).length, 0, "what was there at the first visit is not new");

clock += DAY;
add("n1"); add("n2");
await settings(false);
assert.equal((await night()).length, 0, "off sends nothing");
await settings(true);
refuse = true;
assert.equal((await night()).length, 0);
refuse = false;
const until = kv.get(followers()[0]).expiration;
assert.equal(until, Math.floor(kv.get(followers()[0]).metadata.seen / 1000) + 365 * 86400);
let [mail, ...more] = await night();
assert.equal(kv.get(followers()[0]).expiration, until, "a mail does not keep a guest for longer");
assert.equal(more.length, 0);
assert.deepEqual(mail.to, ["Asha@example.com"], "after a refusal the next night tells it");
assert.equal(mail.subject, "2 new items in Trip <b>2026</b>");
assert.ok(mail.html.includes("Trip &lt;b&gt;2026") && !mail.html.includes("<b>2026"));
assert.ok(mail.text.includes("https://x.test/s/trip"));
assert.equal((await night()).length, 0, "told once");

clock += DAY;
add("late", clock - DAY + 5); // older than the last night's run, indexed after it
assert.equal((await night())[0]?.subject, "1 new item in Trip <b>2026</b>", "a file that was indexed late is told");
clock += DAY;
add("n3");
clock += 1000;
await visit();
assert.equal((await night()).length, 0, "the guest saw it");

const stop = new URL(mail.headers["List-Unsubscribe"].slice(1, -1));
clock += DAY;
add("n4");
const page = await worker.fetch(new Request(stop), { ...env, ASSETS: { fetch: async () => new Response("page") } }, { waitUntil() {} });
assert.equal(page.status, 200);
assert.equal([...kv.keys()].some((k) => k.startsWith("nomail:")), false, "opening the link changes nothing");
const posted = await worker.fetch(new Request(stop, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" }), env, { waitUntil() {} });
assert.equal(posted.status, 200);
assert.equal((await night()).length, 0, "stopped");
await unsubscribe(env, new URL(`${stop}&on=1`));
trackerDown = true;
await assert.rejects(night, /did not answer/);
assert.equal(followers().length, 1, "an outage forgets nobody");
trackerDown = false;
banned = "asha@example.com";
assert.equal((await night()).length, 0, "blocked");
assert.deepEqual(followers(), [], "and not in the way of others");
banned = "";
clock -= DAY; // the visit was before the last file
await visit();
clock += DAY;
await set("share:trip", { ...share, expiresAt: clock - 1 });
assert.equal((await night()).length, 0, "closed");
await set("share:trip", { ...share, createdAt: 6 });
assert.equal((await night()).length, 0, "another album under the same address");
await set("share:trip", share);
assert.equal((await night()).length, 1);
assert.equal((await unsubscribe(env, new URL("https://x.test/api/unsubscribe?u=short"))).status, 400);

// Ninety who stopped the mails and have waited longest do not hold up the others.
clock += DAY;
add("n5");
for (let i = 0; i < 90; i++) {
  const id = String(i).padStart(32, "0");
  kv.set(`follow:trip:${id}`, { value: "", metadata: { mail: `g${i}@example.com`, seen: 1, told: 1, made: share.createdAt, site: "https://x.test" } });
  kv.set(`nomail:${id}`, { value: "1" });
}
assert.deepEqual((await night()).map((m) => m.to[0]), ["Asha@example.com"]);

// The listing itself remembers a guest: after the PIN, not before it.
await set("share:trip", { ...share, ...(await makePinFields("2468")) });
for (const key of followers()) kv.delete(key);
const cookie = (await viewerCookie(env, { email: "ravi@example.com", name: "Ravi" })).split(";")[0];
const openAlbum = async (pin) => {
  const jobs = [];
  await worker.fetch(new Request("https://x.test/api/share/list", { method: "POST", headers: { "content-type": "application/json", cookie }, body: JSON.stringify({ slug: "trip", pin }) }), env, { waitUntil: (job) => jobs.push(job) }).catch(() => null);
  await Promise.allSettled(jobs);
  return followers().map((k) => kv.get(k).metadata.mail);
};
assert.deepEqual(await openAlbum("1111"), [], "a wrong PIN");
clock += 120_000; // the wait after a wrong one
assert.deepEqual(await openAlbum("2468"), ["ravi@example.com"]);
await set("share:trip", share);

const list = await worker.fetch(new Request("https://x.test/api/share/list", { method: "POST", headers: { "content-type": "application/json" }, body: '{"slug":"trip"}' }), env, { waitUntil: () => assert.fail("no visit before the sign-in") }).catch((e) => e);
assert.equal(list.status, 401);
console.log("digest-test: ok");
