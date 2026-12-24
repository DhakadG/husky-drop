// A redirect share's folder is made "anyone with the link" in Drive. When the
// revoke failed, the share still forgot the permission and the folder stayed
// public with no record to retry. Failed revokes are now kept and retried by
// the nightly cron, which skips folders a share has granted again since.
import assert from "node:assert/strict";
import { grantMissing, patchShare, retryPendingRevokes, revokeSharePermissions } from "../src/share-admin.js";

const kv = new Map();
const env = {
  GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "s", GOOGLE_REFRESH_TOKEN: "r",
  KV: { get: async (k, t) => (kv.has(k) ? (t === "json" ? JSON.parse(kv.get(k)) : kv.get(k)) : null), put: async (k, v) => void kv.set(k, String(v)), delete: async (k) => void kv.delete(k) },
};
let deleteStatus = 503;
let refuse = "";
const deleted = [];
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  if (url.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "t", expires_in: 3600 });
  if (init.method === "DELETE") { deleted.push(url.pathname.split("/")[4]); return new Response(null, { status: deleteStatus }); }
  if (init.method === "POST") return url.pathname.split("/")[4] === refuse ? new Response("no", { status: 403 }) : Response.json({ id: "new" });
  return Response.json({ name: "Folder", mimeType: "application/vnd.google-apps.folder" });
};
console.error = () => {};
const pending = () => JSON.parse(kv.get("drive:revoke-pending") || "{}");

const share = { slug: "s1", mode: "redirect", permissionIds: { folderA: "anyoneWithLink", folderB: "anyoneWithLink" } };
await revokeSharePermissions(env, share);
assert.deepEqual(share.permissionIds, {});
assert.deepEqual(pending(), { folderA: "anyoneWithLink", folderB: "anyoneWithLink" }, "failed revokes are kept");

// folderB was granted again by another share; revoking it would cut that share off.
kv.set("shares:index", JSON.stringify(["s2"]));
kv.set("share:s2", JSON.stringify({ slug: "s2", mode: "redirect", permissionIds: { folderB: "anyoneWithLink" } }));
deleteStatus = 204;
deleted.length = 0;
await retryPendingRevokes(env, null);
assert.deepEqual(deleted, ["folderA"], "only the folder nobody holds is revoked");
assert.deepEqual(pending(), {}, "and nothing is left to retry");

// Closed by its date with no visit since, or archived: the folder must not stay open in Drive.
deleteStatus = 204;
deleted.length = 0;
kv.set("shares:index", JSON.stringify(["s2", "ended", "shelved"]));
kv.set("share:ended", JSON.stringify({ slug: "ended", mode: "redirect", expiresAt: 5, permissionIds: { folderB: "anyoneWithLink", folderD: "anyoneWithLink" } }));
kv.set("share:shelved", JSON.stringify({ slug: "shelved", mode: "redirect", archived: true, permissionIds: { folderE: "anyoneWithLink" } }));
await retryPendingRevokes(env, null);
assert.deepEqual(deleted, ["folderD", "folderE"], "not the one another share still has open");
assert.deepEqual(["ended", "shelved"].map((slug) => JSON.parse(kv.get(`share:${slug}`)).permissionIds), [{}, {}]);
assert.deepEqual(pending(), {});

deleteStatus = 404; // already gone counts as revoked
await revokeSharePermissions(env, { slug: "s3", permissionIds: { folderC: "p" } });
assert.deepEqual(pending(), {});

// Two shares on one folder: closing one must not shut out the guests of the other.
deleteStatus = 204;
deleted.length = 0;
const one = { slug: "one", mode: "redirect", permissionIds: { folderB: "anyoneWithLink", folderF: "anyoneWithLink" } };
await revokeSharePermissions(env, one);
assert.deepEqual([deleted, one.permissionIds], [["folderF"], {}], "s2 still sends its guests to folderB");

// One of two folders cannot be opened: the other must not stay public with nobody knowing.
deleted.length = 0;
refuse = "bad";
const half = { slug: "half", mode: "redirect", folderIds: ["good", "bad"], permissionIds: {} };
await assert.rejects(grantMissing(env, half), /grant failed/);
assert.deepEqual([deleted, half.permissionIds], [["good"], {}]);
refuse = "";
assert.equal(await grantMissing(env, half), true);
assert.deepEqual(half.permissionIds, { good: "new", bad: "new" });
assert.equal(await grantMissing(env, half), false, "nothing left to open");

// An edit through the page. Drive refuses the new folder: the edit is not saved, and the old one stays open.
const [A, B] = ["folder-a-000000000001", "folder-b-000000000002"];
const edit = (body) => patchShare(new Request("https://x/", { method: "PATCH", body: JSON.stringify(body) }), env, "edited", null);
const saved = () => JSON.parse(kv.get("share:edited"));
kv.set("shares:index", JSON.stringify(["edited"]));
kv.set("share:edited", JSON.stringify({ slug: "edited", label: "Edited", mode: "redirect", folderIds: [A], folderNames: ["A"], permissionIds: { [A]: "old" } }));
deleted.length = 0;
refuse = B;
await assert.rejects(edit({ folders: [A, B] }), /grant failed/);
await assert.rejects(edit({ folders: [B] }), /grant failed/);
assert.deepEqual([deleted, saved().folderIds, saved().permissionIds], [[], [A], { [A]: "old" }]);
refuse = "";
assert.equal((await edit({ folders: [B] })).status, 200);
assert.deepEqual([deleted, saved().permissionIds], [[A], { [B]: "new" }], "the one taken out is closed");
assert.equal((await edit({ mode: "gallery" })).status, 200);
assert.deepEqual([deleted, saved().permissionIds], [[A, B], {}], "a gallery needs no public folder");

// Reopened while the nightly job runs: the edit stays.
kv.set("shares:index", JSON.stringify(["back"]));
kv.set("share:back", JSON.stringify({ slug: "back", mode: "redirect", archived: true, permissionIds: { folderG: "anyoneWithLink" } }));
deleted.length = 0;
const { put } = env.KV;
env.KV.put = async (key, value) => {
  await put(key, value);
  if (key === "drive:revoke-pending" && value.includes("folderG")) kv.set("share:back", JSON.stringify({ slug: "back", mode: "redirect", label: "new name", permissionIds: { folderG: "anyoneWithLink" } }));
};
await retryPendingRevokes(env, null);
assert.deepEqual([deleted, JSON.parse(kv.get("share:back")).label], [[], "new name"]);
console.log("revoke-retry-test: ok");
