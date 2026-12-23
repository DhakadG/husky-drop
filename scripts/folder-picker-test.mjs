// The folder picker takes pasted links, so the server says what cannot be
// chosen: a file, a folder that is gone, and My Drive itself. A folder shared
// by somebody else has no parents the owner can see, and must still work.
import assert from "node:assert/strict";
import { driveBrowseFolders } from "../src/drive.js";

const env = { GOOGLE_CLIENT_ID: "g", GOOGLE_CLIENT_SECRET: "s", GOOGLE_REFRESH_TOKEN: "r", KV: { get: async () => null, put: async () => {} } };
const folder = "application/vnd.google-apps.folder";
const drive = {
  top: { id: "top", name: "My Drive", mimeType: folder },
  trip: { id: "trip", name: "Trip", mimeType: folder, parents: ["top"] },
  day: { id: "day", name: "Day 1", mimeType: folder, parents: ["trip"] },
  shared: { id: "shared", name: "From a friend", mimeType: folder },
  photo: { id: "photo", name: "a.jpg", mimeType: "image/jpeg", parents: ["trip"] },
  old: { id: "old", name: "Old", mimeType: folder, parents: ["top"], trashed: true },
};
globalThis.fetch = async (input) => {
  const url = new URL(typeof input === "string" ? input : input.url);
  if (url.hostname === "oauth2.googleapis.com") return Response.json({ access_token: "t", expires_in: 3600 });
  const id = url.pathname.split("/files/")[1];
  if (!id) return Response.json({ files: [] });
  if (id === "busy") return new Response("slow down", { status: 429 });
  const found = drive[id === "root" ? "top" : id];
  return found ? Response.json(found) : new Response("no", { status: 404 });
};
const path = async (id) => (await driveBrowseFolders(env, id)).breadcrumbs.map((c) => c.id).join("/");

assert.equal(await path("root"), "root");
assert.equal(await path("day"), "root/trip/day");
assert.equal(await path("shared"), "root/shared");
await assert.rejects(path("photo"), { status: 400, message: /a file, not a folder/ });
await assert.rejects(path("old"), { status: 400 });
await assert.rejects(path("gone"), { status: 400 });
await assert.rejects(path("top"), { status: 400, message: /My Drive itself/ });
await assert.rejects(path("busy"), (error) => !error.status, "Drive being busy is not a wrong link");
console.log("folder-picker-test: ok");
