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

const env = { ADMIN_TOKEN: "test" };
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

const html = fs.readFileSync("public/admin-v3.html", "utf8");
const js = fs.readFileSync("public/signin-v3.js", "utf8");
const ids = [...js.matchAll(/\$\("([^"]+)"\)/g)].map((m) => m[1]);
assert.deepEqual(ids.filter((id) => !html.includes(`id="${id}"`)), [], "the page lacks parts of the sign-in");
console.log("signin-test: ok");
