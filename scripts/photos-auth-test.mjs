// Connecting Google Photos: who may, what is asked, and that the token is never kept or shown in clear.
import assert from "node:assert/strict";
import { signPayload } from "../src/auth.js";
import { photosCallback, photosConnect, photosDisconnect, photosStatus, photosToken } from "../src/photos-auth.js";

const box = new Map();
let n = 0;
const env = {
  ADMIN_TOKEN: "test", ADMIN_EMAIL: "lena@example.com", GOOGLE_CLIENT_ID: "123-abc.apps", GOOGLE_CLIENT_SECRET: "test",
  MEDIA_BUCKET: { get: async (k) => (box.has(k) ? { ...box.get(k), json: async () => JSON.parse(box.get(k).text) } : null), put: async (k, text) => box.set(k, { text, etag: String(++n) }), delete: async (k) => box.delete(k) },
};
const google = { email: "lena@example.com", scope: "", refresh: 200, api: [200, "{}"] };
const asked = [];
globalThis.fetch = async (url, init = {}) => {
  const body = String(init.body || "");
  asked.push(String(url));
  const answer = (data, status = 200) => new Response(typeof data === "string" ? data : JSON.stringify(data), { status });
  if (String(url).includes("tokeninfo")) return answer({ aud: env.GOOGLE_CLIENT_ID, email: google.email, email_verified: "true" });
  if (String(url).includes("photoslibrary")) return answer(google.api[1], google.api[0]);
  if (body.includes("authorization_code")) return answer({ id_token: "i", refresh_token: "secret-refresh", scope: google.scope });
  return google.refresh === 200 ? answer({ access_token: "short", expires_in: 3600 }) : answer({ error: "invalid_grant" }, 400);
};
const page = (q) => new URL(`https://x.example/api/admin/auth/callback?${new URLSearchParams(q)}`);
const status = async () => (await photosStatus(env)).json();
const how = async (q) => new URL((await photosCallback(env, page(q))).headers.get("location")).searchParams.get("photos");

assert.equal((await status()).on, false);
await assert.rejects(photosToken(env), { code: "off" });

const go = new URL((await photosConnect(env, new URL("https://x.example/api/admin/photos/connect"))).headers.get("location"));
assert.equal(go.searchParams.get("access_type"), "offline");
assert.equal(go.searchParams.get("redirect_uri"), "https://x.example/api/admin/auth/callback");
const scope = go.searchParams.get("scope");
assert.ok(!/drive|photoslibrary( |$)/.test(scope), "nothing more than what the app adds itself");
const state = go.searchParams.get("state");

const soon = Math.floor(Date.now() / 1000) + 60;
assert.equal(await photosCallback(env, page({ code: "c", state: await signPayload(env, { purpose: "admin", exp: soon }) })), null, "a sign-in to the admin is not ours");
assert.equal(await photosCallback(env, page({ code: "c", state: `${state}x` })), null, "a state that was not signed here");
assert.equal(await how({ code: "c", state: await signPayload(env, { purpose: "photos", exp: 1 }) }), "late");
assert.equal(await how({ error: "access_denied", state }), "cancelled");
google.scope = scope.replace(/ \S+$/, "");
assert.equal(await how({ code: "c", state }), "part", "a box that was left empty");
google.scope = scope;
google.email = "someone@example.com";
assert.equal(await how({ code: "c", state }), "account");
assert.equal(box.size, 0, "nothing was kept so far");

google.email = "Lena@example.com";
assert.equal(await how({ code: "c", state }), "on");
assert.ok(![...box.values()].some((v) => v.text.includes("secret-refresh")), "encrypted");
assert.equal(await photosToken(env), "short");
const on = await status();
assert.deepEqual([on.on, on.problem], [true, ""]);
assert.ok(!JSON.stringify(on).includes("secret"));

google.api = [403, '{"error":{"details":[{"reason":"SERVICE_DISABLED"}]}}'];
assert.equal((await status()).problem, "api");
google.api = [503, ""];
assert.equal((await status()).problem, "away");
await assert.rejects(photosToken({ ...env, ADMIN_TOKEN: "other" }), { code: "expired" }, "another secret cannot open it");
await photosCallback(env, page({ code: "c", state })); // connected again: the short token is asked anew
google.refresh = 400;
assert.equal((await status()).problem, "expired");
const full = { ...env, MEDIA_BUCKET: { ...env.MEDIA_BUCKET, put: async () => Promise.reject(new Error("R2 is away")) } };
assert.match((await photosCallback(full, page({ code: "c", state }))).headers.get("location"), /photos=failed$/, "back to Settings, not an error page");

await photosDisconnect(env);
assert.equal((await status()).on, false);
assert.ok(!asked.some((u) => u.includes("revoke")), "revoking could end the Drive permission");
console.log("photos-auth-test: ok");
