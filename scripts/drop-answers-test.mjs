// What a drop tells and believes a guest: nothing about other guests, and only files that came in through this drop.
import assert from "node:assert/strict";
import { createSession, logClientError, logComplete, preflightFiles } from "../src/drop-api.js";

const kv = new Map([
  ["link:trip", { slug: "trip", label: "Trip" }],
  ["recent:trip", [{ n: "a.jpg", s: 5, u: "Mia Weber", f: "file-mia", at: 1 }]],
]);
const env = { GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "s", GOOGLE_REFRESH_TOKEN: "r", KV: {
  get: async (key, type) => (type === "json" ? structuredClone(kv.get(key)) : kv.get(key)) ?? null,
  put: async (key, value) => void kv.set(key, JSON.parse(value)), delete: async () => {}, list: async () => ({ keys: [], list_complete: true }),
} };
const marks = { mine: { dropLink: "trip" }, other: { dropLink: "beach" }, private: undefined };
const mails = [];
globalThis.fetch = async (input, init) => {
  const url = new URL(String(input.url || input));
  if (url.hostname === "api.resend.com") return mails.push({ ...JSON.parse(init.body), key: init.headers["idempotency-key"] }), Response.json({ id: "m" });
  if (!url.pathname.startsWith("/drive/v3/files/")) return Response.json({ access_token: "t", expires_in: 3600 });
  const id = url.pathname.split("/").pop();
  // Drive answers only the fields that were asked for.
  return Response.json({ id, name: "b.jpg", size: "5", ...(/appProperties/.test(url.searchParams.get("fields")) && marks[id] && { appProperties: marks[id] }) });
};
const post = (body) => new Request("https://x/", { method: "POST", body: JSON.stringify({ linkId: "trip", ...body }) });

const checked = await (await preflightFiles(post({ files: [{ name: "a.jpg", size: 5 }, { name: "b.jpg", size: 5 }] }), env)).json();
assert.deepEqual(checked, { ok: true, results: [{ status: "duplicate" }, { status: "new" }] });

const finish = async (fileId) => (await logComplete(post({ filename: "b.jpg", size: 5, fileId, uploader: "Ben", sessionId: "s" }), env)).status;
assert.deepEqual([await finish("private"), await finish("other"), await finish("mine")], [400, 400, 200]);
assert.deepEqual(kv.get("recent:trip").map((r) => r.f).sort(), ["file-mia", "mine"]);

// At its limit a drop pauses itself. The owner is told once, also when the drop sends no mails of its own.
Object.assign(env, { RESEND_API_KEY: "k", NOTIFY_TO: "o@example.com", NOTIFY_FROM: "a@example.com" });
kv.set("link:full", { slug: "full", label: "Full <drop>", settings: { maxTotalFiles: 1 } });
kv.set("stats:full", { files: 1 });
const start = async () => (await createSession(post({ linkId: "full", filename: "c.jpg", size: 5, sessionId: "s" }), env)).status;
assert.deepEqual(await Promise.all([start(), start()]), [413, 413]);
assert.equal(await start(), 403);
assert.equal(kv.get("link:full").disabledReason, "file budget reached");
assert.deepEqual([new Set(mails.map((m) => m.key)).size, mails[0].subject], [1, "Full <drop> reached its limit and paused"]);
assert.match(mails[0].html, /Full &lt;drop&gt;.*Number of files/s);

// Error mails: one a page, and ten an hour over all pages, whatever pages the sender makes up. Reports by hand have their own ten.
const counts = {};
env.LIVE_TRACKER = { idFromName: () => "live", get: () => ({ fetch: async (url, init) => {
  if (!String(url).endsWith("/ratelimit")) return Response.json({ ok: true });
  const { key, max } = JSON.parse(init.body);
  counts[key] = (counts[key] || 0) + 1;
  return Response.json({ allowed: counts[key] <= max, retryAfter: 1 });
} }) };
mails.length = 0;
const crash = (name, i) => logClientError(new Request("https://x/", { method: "POST", headers: { "cf-connecting-ip": `10.0.0.${i}` }, body: JSON.stringify({ name, message: "boom", url: `/s/made-up-${i}` }) }), env);
await Promise.all(Array.from({ length: 15 }, (_, i) => crash("TypeError", i)));
assert.equal(mails.length, 10);
await crash("manual-report", 20);
assert.equal(mails.length, 11);
console.log("drop-answers-test: ok");
