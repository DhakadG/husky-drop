// The owner's settings: what is stored, what is refused and what guests get.
import assert from "node:assert/strict";
import { adminSettings, contactLink, ownerForGuests, ownerPhoto, ownerSettings, saveSettings } from "../src/settings.js";

const kv = new Map();
const env = {
  OWNER_DISPLAY_NAME: "From the deploy",
  KV: { get: async (k, type) => (kv.has(k) ? (type === "json" ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async (k, v) => void kv.set(k, v), delete: async (k) => void kv.delete(k) },
};
const put = async (body) => {
  const r = await saveSettings(new Request("https://x/", { method: "PUT", body: JSON.stringify(body) }), env);
  return { status: r.status, ...(await r.json()) };
};
const show = (v) => ownerPhoto(env, new URL(`https://x/api/owner/photo?v=${v}`));

assert.equal(contactLink(""), "");
assert.equal(contactLink("lena@example.com"), "mailto:lena@example.com");
assert.equal(contactLink("mailto:lena@example.com"), "mailto:lena@example.com");
assert.equal(contactLink("https://example.com/lena"), "https://example.com/lena");
for (const bad of ["javascript:alert(1)", "http://example.com", "data:text/html,x", "lena", "a@b.c?bcc=x@y.z", "https://real.com@evil.example/", "https://", "//example.com"]) assert.equal(contactLink(bad), null, bad);

assert.deepEqual(await ownerForGuests(env, true), { ownerName: "From the deploy" });
const jpeg = "/9j/4AAQSkZJRg==";
const first = await put({ name: "Lena", contact: "lena@example.com", photo: `data:image/jpeg;base64,${jpeg}`, allowZip: false, showLocation: true, dark: true });
assert.equal(first.status, 200);
assert.ok(first.photoAt > 0);
assert.deepEqual(await ownerForGuests(env, false), { ownerName: "Lena", ownerPhoto: `/api/owner/photo?v=${first.photoAt}` }, "an open link does not hand out the contact link");
assert.equal((await ownerForGuests(env, true)).ownerContact, "mailto:lena@example.com");
const picture = await show(first.photoAt);
assert.equal(picture.headers.get("content-type"), "image/jpeg");
assert.deepEqual(Buffer.from(await picture.arrayBuffer()).toString("base64"), jpeg);

assert.equal((await put({ name: "X", contact: "javascript:alert(1)" })).status, 400);
const refused = ["data:image/svg+xml;base64,PHN2Zz4=", "data:image/jpeg;base64,PHN2Zz4=", "data:image/jpeg;base64,/9j/A", `data:image/jpeg;base64,/9j/${"A".repeat(200_000)}`];
assert.deepEqual((await Promise.all(refused.map((photo) => put({ name: "X", photo })))).map((r) => r.status), [400, 400, 400, 400]);
assert.equal((await ownerSettings(env)).name, "Lena", "a refused save changes nothing");

assert.equal((await put({ name: "Lena", photoAt: first.photoAt })).photoAt, first.photoAt, "saving the name keeps the photo");
const second = await put({ name: "Lena", photo: `data:image/jpeg;base64,${jpeg}` });
assert.equal((await put({ name: "Lena K", photoAt: first.photoAt })).photoAt, second.photoAt, "a tab that still names the replaced photo keeps the new one");
const stuck = { ...env, KV: { ...env.KV, delete: async () => { throw new Error("KV is down"); } } };
assert.equal((await saveSettings(new Request("https://x/", { method: "PUT", body: JSON.stringify({ name: "Lena", photoAt: 0 }) }), stuck)).status, 200, "the save counts when the clean-up fails");
assert.equal((await put({ name: "", photo: `data:image/jpeg;base64,${jpeg}` })).status, 200);
assert.equal((await put({ name: "", photoAt: 0 })).name, "From the deploy");
assert.equal((await show(first.photoAt)).status, 404, "a removed photo is gone");
assert.equal((await show("../x")).status, 404);
const broken = { ...env, KV: { get: async () => { throw new Error("KV is down"); } } };
assert.equal((await ownerForGuests(broken, true)).ownerName, "From the deploy", "guests still get their page");
await assert.rejects(adminSettings(broken), /KV is down/, "defaults shown here would be saved over the real record");
await put({ name: "Lena", newBadges: false });
assert.equal((await ownerForGuests(env, false)).newBadges, false, "guests hear only of the badges being off");
console.log("settings-test: ok");
