// What a drop tells and believes a guest: nothing about other guests, and only files that came in through this drop.
import assert from "node:assert/strict";
import { logComplete, preflightFiles } from "../src/drop-api.js";

const kv = new Map([
  ["link:trip", { slug: "trip", label: "Trip" }],
  ["recent:trip", [{ n: "a.jpg", s: 5, u: "Mia Weber", f: "file-mia", at: 1 }]],
]);
const env = { GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "s", GOOGLE_REFRESH_TOKEN: "r", KV: {
  get: async (key, type) => (type === "json" ? structuredClone(kv.get(key)) : kv.get(key)) ?? null,
  put: async (key, value) => void kv.set(key, JSON.parse(value)), delete: async () => {}, list: async () => ({ keys: [], list_complete: true }),
} };
const marks = { mine: { dropLink: "trip" }, other: { dropLink: "beach" }, private: undefined };
globalThis.fetch = async (input) => {
  const url = new URL(String(input.url || input));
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
console.log("drop-answers-test: ok");
