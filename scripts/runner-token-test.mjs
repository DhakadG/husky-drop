// The admin token of the preview runner goes in a header. In an address it would end up in logs.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import worker from "../src/worker.js";

const env = { ADMIN_TOKEN: "right", LIVE_TRACKER: { idFromName: () => "global", get: () => ({ fetch: async () => new Response("open") }) } };
const ask = async (query, authorization = "") => (await worker.fetch(new Request(`https://x/api/admin/previews/ws${query}`, { headers: { upgrade: "websocket", authorization } }), env, { waitUntil() {} })).status;
assert.deepEqual([await ask("", "Bearer right"), await ask("?token=right"), await ask("", "Bearer wrong"), await ask("")], [200, 401, 401, 401]);

const runner = readFileSync(new URL("./transcode-previews.mjs", import.meta.url), "utf8");
assert.doesNotMatch(runner, /[?&]token=/);
// This Node sends the header that way.
const { promise, resolve } = Promise.withResolvers();
const server = createServer().on("upgrade", (request, socket) => { resolve(request.headers.authorization); socket.destroy(); });
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const socket = new WebSocket(`ws://127.0.0.1:${server.address().port}/`, { headers: { authorization: "Bearer right" } });
socket.onerror = () => {};
assert.equal(await promise, "Bearer right");
server.close();
console.log("runner-token-test: ok");
