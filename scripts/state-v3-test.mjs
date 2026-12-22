// The v3 state page: which state a link is in, and that each one can render.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { stateCopy, stateKind } from "../public/state-v3.js";
import { driveDisconnected, quotaFull } from "../src/drive.js";

const past = Date.now() - 1000;
const cases = [
  [0, null, "", "offline"],
  [404, null, "", "notfound"],
  [429, null, "", "ratelimit"],
  [500, null, "", "error"],
  [200, null, "", "error"],
  [403, null, "blocked", "banned"],
  [403, { state: "active" }, "this link is paused", "paused"],
  [410, { expiresAt: past }, "", "expired"],
  [410, { expiresAt: null }, "", "closed"],
  // Archived links also carry expired: true.
  [200, { state: "archived", expired: true, expiresAt: past }, "", "closed"],
  [200, { state: "expired", expired: true }, "", "expired"],
  // A budget stop also carries paused: true.
  [200, { state: "paused", paused: true, budgetHit: true }, "", "budget"],
  [200, { state: "active", driveFull: true }, "", "full"],
  [200, { state: "active", driveFull: true, driveDown: true }, "", "drive"],
  [200, { state: "paused", paused: true, driveDown: true }, "", "paused"],
  [200, { state: "active", driveDown: true }, "", "drive"],
  [200, { state: "active" }, "", ""],
];
for (const [status, link, error, want] of cases) assert.equal(stateKind(status, link, error), want, `${status} ${JSON.stringify(link)} ${error}`);

const icons = readFileSync("public/icons-v3.svg", "utf8");
for (const kind of [...new Set(cases.map((c) => c[3]).filter(Boolean)), "missing"]) {
  for (const link of [null, { ownerName: "Lena", label: "Trip", expiresAt: past }]) {
    const c = stateCopy(kind, link);
    assert.ok(existsSync(`public/art-v3/${c.art}.svg`), `${kind}: art ${c.art}`);
    assert.ok(icons.includes(`id="${c.action.icon}"`), `${kind}: icon ${c.action.icon}`);
    assert.doesNotMatch(c.title + c.body, /undefined|null|  /, `${kind} reads well without an owner`);
  }
}
const GB = 1024 ** 3;
assert.deepEqual([null, { limit: 0, usage: 9 }, { limit: 100 * GB, usage: 94 * GB }, { limit: 100 * GB, usage: 95 * GB }, { limit: 100 * GB, usage: 120 * GB }].map(quotaFull), [false, false, false, true, true]);

// Only a revoked grant closes the link; a Google outage does not.
const env = { GOOGLE_CLIENT_ID: "test", KV: { get: async () => null, put: async () => {} } };
for (const [reply, want] of [
  [() => new Response('{"error":"invalid_grant"}', { status: 400 }), true],
  [() => new Response("busy", { status: 503 }), false],
  [() => { throw new Error("network"); }, false],
]) {
  globalThis.fetch = async () => reply();
  assert.equal(await driveDisconnected(env), want);
}
console.log(`state-v3 test: ok (${cases.length} cases)`);
