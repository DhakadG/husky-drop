// Guest profiles: what the guest changed stays, and other guests never see an account.
import assert from "node:assert/strict";
import worker from "../src/worker.js";
import { viewerCookie } from "../src/auth.js";
import { syncProfile } from "../src/profiles.js";

const kv = new Map();
const blobs = new Map();
const env = {
  ADMIN_TOKEN: "test-admin", GOOGLE_CLIENT_ID: "id",
  KV: {
    get: async (k, type) => { const v = kv.get(k)?.value ?? null; return type === "json" && v ? JSON.parse(v) : v; },
    getWithMetadata: async (k) => ({ value: kv.get(k)?.value ?? null, metadata: kv.get(k)?.metadata ?? null }),
    put: async (k, value, { metadata } = {}) => void kv.set(k, { value, metadata }),
    delete: async (k) => void kv.delete(k),
    list: async ({ prefix }) => ({ list_complete: true, keys: [...kv].filter(([name]) => name.startsWith(prefix)).map(([name, { metadata }]) => ({ name, metadata })) }),
  },
  MEDIA_BUCKET: {
    get: async (k) => (blobs.has(k) ? { etag: "1", json: async () => JSON.parse(blobs.get(k)), text: async () => blobs.get(k) } : null),
    put: async (k, text) => (blobs.set(k, String(text)), { etag: "1" }),
    delete: async (k) => void blobs.delete(k),
    list: async ({ prefix }) => ({ objects: [...blobs.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key, uploaded: new Date() })) }),
  },
};
const JPEG = [0xff, 0xd8, 0xff, 0xe0, 1, 2];
const upload = (bytes) => `data:image/jpeg;base64,${btoa(Array.from(bytes, (n) => String.fromCharCode(n)).join(""))}`;
const PHOTO = "https://lh3.googleusercontent.com/a/abc=s96-c";
let sent = JPEG;
const asked = [];
globalThis.fetch = async (url) => (asked.push(String(url)), new Response(Uint8Array.from(sent)));

const asha = { email: "asha@example.com", name: "Asha Rao", picture: PHOTO };
const ravi = { email: "ravi@example.com", name: "Ravi", picture: "" };
const cookieOf = async (viewer) => (await viewerCookie(env, viewer)).split(";")[0];
const call = async (path, viewer, method = "GET", body = undefined) => {
  const headers = { "content-type": "application/json", cookie: viewer ? `${await cookieOf(viewer)}; hd_did=${viewer.name[0].toLowerCase().repeat(32).replace(/[^a-f0-9]/g, "c")}` : "" };
  const res = await worker.fetch(new Request(`https://drop.test${path}`, { method, headers, ...(body && { body: JSON.stringify(body) }) }), env, { waitUntil() {} });
  return { status: res.status, type: res.headers.get("content-type"), cookie: res.headers.get("set-cookie"), text: await res.text() };
};
const profile = async (...args) => { const r = await call("/api/profile", ...args); return { ...r, ...JSON.parse(r.text) }; };

// A session from before there were profiles gets one, with the photo copied from Google
assert.equal((await profile(null)).email, "");
let me = await profile(asha);
assert.deepEqual([me.name, me.google, asked], ["Asha Rao", true, ["https://lh3.googleusercontent.com/a/abc=s256-c"]]);
assert.match(me.photo, /^\/api\/face\/[\w-]{32}\?v=\d+$/);
const face = await call(me.photo, ravi);
assert.deepEqual([face.status, face.type], [200, "image/jpeg"]);
assert.equal((await call(me.photo.replace(/v=\d+/, "v=1"), ravi)).status, 404, "another version is never cached under this address");

// Changes, and signing in again
assert.equal((await profile(null, "PUT", { name: "X" })).status, 401);
assert.equal((await profile(asha, "PUT", { name: "A", photo: "data:image/png;base64,iVBORw0KGgo=" })).status, 400);
assert.equal((await profile(asha, "PUT", { name: "A", photo: upload(Array(200_000).fill(0xff)) })).status, 400, "too large");
me = await profile(asha, "PUT", { name: "Ash", photo: upload([...JPEG, 9, 9, 9]) });
assert.deepEqual([me.name, /^hd_viewer=/.test(me.cookie)], ["Ash", true]);
await syncProfile(env, { ...asha, picture: `${PHOTO}2` });
assert.deepEqual([(await profile(asha)).name, (await profile(asha)).photo], ["Ash", me.photo], "Google does not undo what the guest chose");
assert.equal((await profile(asha, "PUT", { name: "Ash", photo: "" })).photo, "");
await syncProfile(env, asha);
assert.equal((await profile(asha)).photo, "", "a removed photo stays removed");
assert.notEqual((await profile(asha, "PUT", { name: "", photo: "google" })).photo, "");
assert.equal((await profile(asha)).name, "Ash", "an empty name changes nothing");
sent = [0x3c, 0x68];
assert.equal((await profile(asha, "PUT", { photo: "google" })).status, 502, "not a picture");
assert.notEqual((await profile(asha)).photo, "", "the photo before stays");
sent = JPEG;

// Only addresses of Google photos are fetched
asked.length = 0;
await syncProfile(env, { email: "evil@example.com", name: "E", picture: "https://evil.test/.googleusercontent.com/x" });
assert.deepEqual(asked, []);

// Comments and likes show the person as they are now, and never the account
kv.set("share:s", { value: JSON.stringify({ slug: "s", label: "S", mode: "gallery", requireAuth: false, comments: true, folderIds: ["root"], folderNames: ["Trip"] }) });
const say = (viewer, body) => call("/api/share/comments", viewer, "POST", { slug: "s", file: "a", ...body });
await call("/api/share/favs", asha, "POST", { slug: "s", on: ["a"] });
assert.equal((await say(asha, { add: { id: "comment-1", text: "Lovely", name: "Somebody else" } })).status, 200);
await profile(asha, "PUT", { name: "Asha R", photo: upload([...JPEG, 7, 7, 7]) });
const seen = await say(ravi, {});
const { comments, faces, likes, me: self } = JSON.parse(seen.text);
assert.deepEqual([comments[0].name, comments[0].photo, comments[0].mine], ["Asha R", (await profile(asha)).photo, false]);
assert.deepEqual([likes, faces.map((f) => f.name), self.name], [1, ["Asha R"], "Ravi"]);
assert.doesNotMatch(seen.text, /example\.com|googleusercontent/);

// The owner gets them by account
assert.equal((await call("/api/admin/profiles", asha)).status, 401);
const all = JSON.parse((await worker.fetch(new Request("https://drop.test/api/admin/profiles", { headers: { authorization: "Bearer test-admin" } }), env, { waitUntil() {} }).then((r) => r.text())));
assert.equal(all.people["asha@example.com"].name, "Asha R");

console.log("guest profiles: first photo, changes that stay, and no accounts for other guests ok");
