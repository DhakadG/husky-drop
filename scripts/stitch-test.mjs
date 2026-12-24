// The nightly identity stitch sent e-mail addresses and device/fingerprint
// ids to a third-party model. The prompt now carries opaque ids only, and
// the model's answer is mapped back to real keys on the Worker.
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { LiveTracker } from "../src/live.js";
import { SUGGESTION_SCHEMA, replaceSuggestions, runIdentityStitch, suggestionRows } from "../src/stitch.js";

let posted = null;
const people = [
  { key: "email:jane@example.com", emails: ["jane@example.com"], names: ["jane"], places: ["Pune"], devices: [{ id: "did-jane" }], links: [{ slug: "wedding" }], shares: [], first: 1, last: 2, uploads: 3 },
  { key: "device:did-secret-123", emails: [], names: ["jane"], places: ["Pune"], devices: [{ id: "did-secret-123" }], links: [{ slug: "wedding" }], shares: [], first: 1, last: 2, uploads: 0 },
];
const env = {
  GEMINI_API_KEY: "k",
  LIVE_TRACKER: {
    idFromName: () => "global",
    get: () => ({
      fetch: async (url, init) => {
        const u = String(url);
        if (u.includes("/people")) return Response.json({ people });
        if (u.includes("/sessions")) return Response.json({ sessions: [{ did: "did-secret-123", os: "Android", meta: { tz: "Asia/Kolkata" } }] });
        if (u.includes("/suggestions")) { posted = JSON.parse(init.body); return Response.json({ ok: true }); }
        return Response.json({ ok: true });
      },
    }),
  },
};
let prompt = "";
let asked = "";
let answer = JSON.stringify({ suggestions: [{ visit: "U1", account: "A1", confidence: 0.8, reason: "same name and place" }] });
globalThis.fetch = async (url, init) => {
  asked = String(url);
  prompt = JSON.parse(init.body).contents[0].parts[0].text;
  return Response.json({ candidates: [{ content: { parts: [{ text: answer }] } }], usageMetadata: {} });
};
console.log = () => {};

await runIdentityStitch(env, null, { force: true });
assert.ok(!prompt.includes("jane@example.com"), "no e-mail address reaches the model");
assert.ok(!prompt.includes("did-secret-123"), "nor a device id");
assert.ok(prompt.includes("Pune") && prompt.includes('"U1"') && prompt.includes('"A1"'), "matching details and opaque ids do");
assert.deepEqual(posted.rows.map((r) => [r.key, r.email]), [["device:did-secret-123", "jane@example.com"]], "the answer maps back to real keys");
assert.ok(asked.includes("/models/gemini-helium:generateContent"), "Helium is the default model");

// Saving replaces the whole list: a cut-off answer must leave the old one alone.
for (const bad of ['{"suggestions":[{"visit":"U1","acc', "", '{"other":1}']) {
  posted = null;
  answer = bad;
  assert.ok((await runIdentityStitch(env, null, { force: true })).error, "an unreadable answer is an error");
  assert.equal(posted, null, "and nothing is saved");
}
answer = '{"suggestions":[]}';
await runIdentityStitch(env, null, { force: true });
assert.deepEqual(posted, { rows: [] }, "a real empty answer is saved");

// "Not the same person" has to reach the table (the DELETE body was never read) and outlive the next night.
const db = new DatabaseSync(":memory:");
db.exec(SUGGESTION_SCHEMA);
const sql = { exec: (q, ...args) => ({ toArray: () => db.prepare(q).all(...args), ...(/^SELECT/.test(q) ? {} : db.prepare(q).run(...args)) }) };
const live = Object.create(LiveTracker.prototype);
live.state = { storage: { sql } };
const guess = (key, email) => ({ key, email, confidence: 0.8, reason: "" });
const keys = () => suggestionRows(sql).map((r) => r.key).sort();
replaceSuggestions(sql, [guess("device:a", "x@example.com"), guess("device:b", "x@example.com")]);
await live.fetch(new Request("https://live.internal/suggestions", { method: "DELETE", body: JSON.stringify({ key: "device:a" }) }));
assert.deepEqual(keys(), ["device:b"], "a dismissed guess is gone");
replaceSuggestions(sql, [guess("device:a", "x@example.com"), guess("device:c", "x@example.com")]);
assert.deepEqual(keys(), ["device:c"], "and the next night does not bring it back");
replaceSuggestions(sql, [guess("device:a", "y@example.com")]);
assert.deepEqual(keys(), ["device:a"], "another account is a new guess");
process.stdout.write("stitch-test: ok\n");
