// The owner's sign-in: where it leads, for how long, and never to another site.
import assert from "node:assert/strict";
import fs from "node:fs";

globalThis.matchMedia = () => ({ matches: true });
const { countdown, greeting, guestPage, ownPage, placeOf } = await import("../public/signin-v3.js");
const { adminAuthCallback, adminAuthLogin, adminCookie, ownerPage, signPayload, verifyAdminSession } = await import("../src/auth.js");

const good = ["/library", "/library/folder/a?ui=3", "/library/photos?group=a//b", "/admin", "/admin/people?ui=3", "/admin/create/share?ui=3#drop:trip", `/library?q=${"%E9%9B%AA".repeat(80)}&fav=1`];
const bad = ["", null, "//evil.example", "/library//evil.example", "https://evil.example/library", "/\\evil.example", "/admin\\..", "/administrator", "/library/%2e%2e/s/trip", "/admin/../s/trip", "admin", "/d/abc", "javascript:alert(1)"];
for (const check of [ownPage, ownerPage]) {
  assert.deepEqual(good.map(check), good, "the owner's own pages must stay");
  assert.deepEqual(bad.map(check), bad.map(() => ""), "nothing else may be a return address");
}
assert.deepEqual(["/library/videos", "/admin", "/admin/shares/x", "/admin/create", "/library#x", "/library?ui=3"].map(placeOf), ["/library", "/admin", "/admin/shares", "/admin", "/library", "/library"]);
assert.equal(guestPage("https://a.example/s/trip?x=1", "https://a.example"), "/s/trip?x=1");
assert.equal(guestPage(" /d/trip ", "https://a.example"), "/d/trip");
for (const link of ["https://b.example/s/trip", "/admin", "trip", "http://"]) assert.equal(guestPage(link, "https://a.example"), "", link);
assert.equal(countdown(872), "14:32");
assert.deepEqual([2, 9, 13, 20, 23].map(greeting), ["Late train?", "Good morning.", "Good afternoon.", "Good evening.", "Late train?"]);

const kept = new Map();
let reads = 0;
let live = null;
const KV = { get: async (key) => (reads++, kept.get(key) ?? null), put: async (key, text) => kept.set(key, text) };
const LIVE = { idFromName: () => "id", get: () => ({ fetch: (url, init) => live.fetch(new Request(url, init)) }) };
const env = { ADMIN_TOKEN: "test", KV, LIVE_TRACKER: LIVE };
const long = await adminCookie(env, false);
const short = await adminCookie(env, true);
assert.match(long, /Max-Age=604800/);
assert.doesNotMatch(short, /Max-Age/, "on a shared device the cookie must go with the browser");
const value = (cookie) => cookie.match(/hd_admin=([^;]+)/)[1];
const hours = (cookie) => (Number(value(cookie).split(".")[0]) - Date.now() / 1000) / 3600;
assert.ok(hours(short) <= 12 && hours(short) > 11.9, "and end after 12 hours");
assert.ok(await verifyAdminSession(env, value(short)));

// The whole way through Google and back.
Object.assign(env, { ADMIN_EMAIL: "lena@example.com", GOOGLE_CLIENT_ID: "abc.apps", GOOGLE_CLIENT_SECRET: "test" });
let email = "lena@example.com";
globalThis.fetch = async (url) => Response.json(String(url).includes("tokeninfo") ? { aud: env.GOOGLE_CLIENT_ID, email, email_verified: "true" } : { id_token: "i" });
const signIn = async (q, spoil = "") => {
  const login = await adminAuthLogin(null, env, new URL(`https://a.example/api/admin/auth/login?${new URLSearchParams(q)}`));
  const google = new URL(login.headers.get("location")).searchParams;
  assert.equal(google.get("prompt"), "select_account", "a wrong account must not come back by itself");
  const back = await adminAuthCallback(null, env, new URL(`https://a.example/api/admin/auth/callback?${new URLSearchParams({ code: "c", state: google.get("state") + spoil })}`));
  return [back.headers.get("location"), back.headers.get("set-cookie")];
};
const [there, week] = await signIn({ next: "/library/photos?group=a" });
assert.equal(there, "/library/photos?group=a");
assert.match(week, /Max-Age=604800/);
assert.doesNotMatch((await signIn({ shared: 1 }))[1], /Max-Age/);
assert.equal((await signIn({ next: "//evil.example" }))[0], "/admin");
const signed = await signPayload(env, { purpose: "admin", exp: Date.now(), next: "//evil.example" });
assert.equal((await adminAuthCallback(null, env, new URL(`https://a.example/?${new URLSearchParams({ code: "c", state: signed })}`))).headers.get("location"), "/admin", "checked again on the way back");
const spoiled = await signIn({ next: "/library" }, "x");
assert.ok(spoiled[0].includes("adminSigninError") && !spoiled[1], "a state that was not signed here lets nobody in");
email = "someone@example.com";
const other = await signIn({ next: "/library", shared: 1 });
assert.ok(other[0].includes("shared=1"), "a shared device stays one after a wrong account");
assert.ok(/unauthorized/.test(other[0]) && other[0].includes("next=%2Flibrary") && !other[1]);

// Sign out everywhere.
const { LiveTracker } = await import("../src/live.js");
const store = new Map();
const closed = [];
live = Object.assign(Object.create(LiveTracker.prototype), { state: {
  storage: { get: async (key) => store.get(key), put: async (key, v) => store.set(key, v) },
  getWebSockets: (role) => [{ close: (code) => closed.push([role, code]) }],
} });
const tick = () => new Promise((r) => setTimeout(r, 5));
const mac = async (text) => {
  const seed = await crypto.subtle.digest("SHA-256", new TextEncoder().encode("test:hd-admin-session-v1"));
  const key = await crypto.subtle.importKey("raw", seed, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Buffer.from(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text))).toString("base64url");
};
const end = String(Math.floor(Date.now() / 1000) + 9999);
const old = `${end}.${await mac(end)}`; // the form from before there was a sign-in time
const before = value(await adminCookie(env));
assert.ok((await verifyAdminSession(env, old)) && (await verifyAdminSession(env, before)), "a deploy signs nobody out");
assert.equal(reads, 1, "one read of KV for half a minute");
await tick();
const { default: worker } = await import("../src/worker.js");
const ask = (path, headers, method = "GET") => worker.fetch(new Request(`https://a.example/api/admin/${path}`, { method, headers }), env, { waitUntil() {} });
assert.equal((await ask("sign-out-everywhere", {}, "POST")).status, 401);
assert.equal((await ask("sign-out-everywhere", { cookie: `hd_admin=${before}`, origin: "https://evil.example" }, "POST")).status, 403);
const answer = await ask("sign-out-everywhere", { cookie: `hd_admin=${before}` }, "POST");
assert.equal(answer.status, 200);
assert.match(answer.headers.get("set-cookie"), /^hd_admin=; .*Max-Age=0/);
assert.deepEqual(closed, [["admin", 1008]], "open admin pages lose the live connection, runners keep it");
await tick();
const after = value(await adminCookie(env));
assert.deepEqual(await Promise.all([old, before, after].map((c) => verifyAdminSession(env, c))), [false, false, true]);
const [ends, , sign] = before.split(".");
assert.equal(await verifyAdminSession(env, `${ends}.${Date.now() + 9e6}.${sign}`), false, "the time is signed too");
const upgrade = (at) => live.fetch(new Request(`https://live.internal/ws?role=admin&at=${at}`, { headers: { upgrade: "websocket" } }));
globalThis.WebSocketPair = class { 0 = {}; 1 = {}; };
live.state.acceptWebSocket = () => { throw new Error("accepted"); };
assert.equal((await upgrade(before.split(".")[1])).status, 401, "a server that has not heard of it lets nobody back in");
await assert.rejects(upgrade(after.split(".")[1]), /accepted/);
assert.equal((await ask("previews/ws", { cookie: `hd_admin=${after}`, upgrade: "websocket" })).status, 401, "the runners' connection takes the token only");
const clock = Date.now;
Date.now = () => clock() + 31_000;
KV.get = async () => { throw new Error("KV is down"); };
await assert.rejects(verifyAdminSession(env, after), /KV is down/, "no answer is neither a yes nor a sign-out");
assert.equal((await ask("me", { authorization: "Bearer test" })).status, 200, "runners do not depend on it");
assert.equal((await ask("me", { cookie: `hd_admin=${after}` })).status, 500);
Date.now = clock;

const html = fs.readFileSync("public/admin-v3.html", "utf8");
const js = fs.readFileSync("public/signin-v3.js", "utf8");
const ids = [...js.matchAll(/\$\("([^"]+)"\)/g)].map((m) => m[1]);
assert.deepEqual(ids.filter((id) => !html.includes(`id="${id}"`)), [], "the page lacks parts of the sign-in");
console.log("signin-test: ok");
