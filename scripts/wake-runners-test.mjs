// GitHub puts scheduled workflows of a quiet repo to sleep. The nightly cron wakes those, and only those.
import assert from "node:assert/strict";
import { wakeRunners } from "../src/pipelines.js";
import { startWorkflow } from "../src/runners.js";

const asked = [];
const workflow = (id, file, state) => ({ id, path: `.github/workflows/${file}.yml`, state });
globalThis.fetch = async (url, init = {}) => {
  asked.push(`${init.method || "GET"} ${String(url).split("/actions/")[1]}`);
  if (init.method === "PUT") return new Response(null, { status: 204 });
  return Response.json({ workflows: [workflow(1, "transcode-previews", "disabled_inactivity"), workflow(2, "transcode-share-previews", "active"), workflow(3, "transcode-images", "disabled_manually"), workflow(4, "ci", "disabled_inactivity")] });
};
await wakeRunners({ GITHUB_TOKEN: "test", KV: { get: async () => null, put: async () => {} } }, null);
assert.deepEqual(asked, ["GET workflows?per_page=100", "PUT workflows/1/enable"]);
asked.length = 0;
await wakeRunners({}, null);
assert.deepEqual(asked, [], "without a token nothing is asked");

// "Run now" on a sleeping workflow switches it on and starts it. Other refusals are passed on as they are.
const answers = (...list) => (globalThis.fetch = async (url, init) => {
  asked.push(`${init.method} ${String(url).split("/workflows/")[1]}`);
  return new Response(null, { status: list.shift() });
});
answers(422, 204, 204);
assert.equal((await startWorkflow({ GITHUB_TOKEN: "test" }, "a.yml", {})).status, 204);
assert.deepEqual(asked, ["POST a.yml/dispatches", "PUT a.yml/enable", "POST a.yml/dispatches"]);
asked.length = 0;
answers(403);
assert.equal((await startWorkflow({ GITHUB_TOKEN: "test" }, "a.yml", {})).status, 403);
assert.deepEqual(asked, ["POST a.yml/dispatches"]);
console.log("wake-runners-test: ok");
