// Saved albums: the names, byte ranges and end conditions that the page and sw.js share.
import assert from "node:assert/strict";
import "../public/sw-keys.js";

const K = globalThis.offlineKeys;
const media = (variant, sig) => `/api/share/media/alb/f1/${variant}/rev1/${sig}`;
const token = (exp) => `${btoa(`ls.alb.folder9.${exp}`)}.signature`;

assert.equal(K.urlKey(media("thumb-md", "aaa")), K.urlKey(media("thumb-md", "bbb")), "a new signature is the same file");
assert.notEqual(K.urlKey(media("thumb-md", "a")), K.urlKey(media("thumb-hi", "a")));
assert.equal(K.urlKey(`${media("video-720", "a")}?inline=1`), K.urlKey(media("video-720", "a")));
assert.deepEqual(K.urlKeys(media("thumb-lo", "a")).map((k) => k.split("/").pop()), ["thumb-lo", "thumb-md", "thumb-hi"], "a larger size stands in");
assert.equal(K.urlKeys(media("video-720", "a")).length, 1);
assert.equal(K.urlKey("/share.js?v=2"), K.urlKey("/share.js"));
assert.equal(K.postKey("/api/share/list", { folderToken: token(1) }), K.postKey("/api/share/list", { folderToken: token(2) }), "a new folder token is the same folder");
assert.notEqual(K.postKey("/api/share/list", { folderToken: token(1) }), K.postKey("/api/share/list", {}));
assert.equal(K.slugOf("https://x.test/s/alb?ui=3#f"), "alb");
assert.equal(K.slugOf("https://x.test/admin"), "");

assert.deepEqual(K.range("bytes=0-", 100), [0, 99]);
assert.deepEqual(K.range("bytes=10-19", 100), [10, 19]);
assert.deepEqual(K.range("bytes=90-500", 100), [90, 99]);
assert.deepEqual(K.range("bytes=-5", 100), [95, 99]);
for (const bad of ["bytes=100-", "bytes=9-3", "bytes=-", "items=0-1", ""]) assert.equal(K.range(bad, 100), null, bad);

const saved = { viewer: "a@x.test", lock: "" };
const open = { state: "active" };
assert.equal(K.ended(200, open, saved), false);
assert.equal(K.ended(500, null, saved), false, "a server fault keeps the copy");
for (const status of [403, 404, 410]) assert.equal(K.ended(status, null, saved), true);
assert.equal(K.ended(200, { state: "paused" }, saved), true);
assert.equal(K.ended(200, { ...open, requiresPin: true }, saved), true, "a PIN set after the save");
assert.equal(K.ended(200, { ...open, requiresPin: true }, { ...saved, lock: "x" }), false);
assert.equal(K.ended(200, { ...open, requiresAuth: true, viewer: null }, saved), true, "signed out");
assert.equal(K.ended(200, { ...open, requiresAuth: true, viewer: { email: "b@x.test" } }, saved), true);
assert.equal(K.ended(200, { ...open, requiresAuth: true, viewer: { email: "a@x.test" } }, saved), false);
assert.notEqual(await K.digest("alb", "1234"), await K.digest("other", "1234"));
console.log("offline-test: ok");
