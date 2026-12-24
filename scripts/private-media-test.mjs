// An original goes to one guest: no cache on the way may keep it. Our own edge copy must still be stored.
import assert from "node:assert/strict";
import { streamDriveFile } from "../src/share-media.js";

const kept = new Map();
globalThis.caches = { default: {
  match: async (key) => kept.get(key.url)?.clone(),
  put: async (key, answer) => {
    if (!/^public/.test(answer.headers.get("cache-control"))) return; // as Cloudflare does
    kept.set(key.url, new Response(await answer.arrayBuffer(), answer));
  },
} };
let asked = 0;
globalThis.fetch = async (input, init = {}) => {
  if (!String(input).includes("/drive/v3/files/")) return Response.json({ access_token: "t", expires_in: 3600 });
  asked += 1;
  const range = new Headers(init.headers).get("range");
  return range ? new Response("ab", { status: 206, headers: { "content-range": "bytes 0-1/4" } }) : new Response("abcd");
};
const env = { GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "s", GOOGLE_REFRESH_TOKEN: "r", KV: { get: async () => null, put: async () => {} } };
const meta = { id: "photo", name: "a.jpg", mimeType: "image/jpeg", size: "4", modifiedTime: "2026-01-01T00:00:00Z" };
const waiting = [];
const ask = async (headers = {}, method = "GET") => {
  const answer = await streamDriveFile(new Request("https://x/", { headers, method }), env, { waitUntil: (work) => waiting.push(work) }, meta, { inline: true });
  const text = await answer.text();
  await Promise.all(waiting);
  assert.match(answer.headers.get("cache-control"), /^private, max-age=/, `${answer.status}`);
  return { status: answer.status, text, etag: answer.headers.get("etag") };
};

const first = await ask();
assert.deepEqual([first.text, asked, kept.size], ["abcd", 1, 1]);
assert.deepEqual([(await ask()).text, asked], ["abcd", 1], "the second view does not ask Drive");
assert.equal((await ask({ range: "bytes=0-1" })).status, 206);
assert.equal((await ask({ range: "bytes=9-" })).status, 416);
assert.equal((await ask({ "if-none-match": first.etag })).status, 304);
assert.equal((await ask({}, "HEAD")).status, 200);
console.log("private-media-test: ok");
