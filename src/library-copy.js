// Copies what somebody shared into the owner's own Drive (/library/get). Google does it, so no bytes
// come through here. The page asks folder by folder and in small batches. Each copy carries the ID and
// the version of what it was made from, so asking twice, or going on tomorrow, copies nothing twice.
import { accessToken, driveCreateFolder } from "./drive.js";
import { driveList, FOLDER, keyHeader, refusal, validId } from "./library-drive.js";
import { keyOf, validKey } from "./library-get.js";
import { cleanText, json } from "./util.js";

const AT_ONCE = 10;
const NOT_OURS = { dropLink: null, previewOf: null }; // a copy of a guest's upload is not one
const isId = (id) => typeof id === "string" && validId(id);
const isName = (name) => typeof name === "string" && !!name.trim() && name.length <= 1000;
const tagged = (id) => `appProperties has { key='src' and value='${id}' }`; // validId allows no quotes

// { in, name, src }: the folder in `in` that stands for the shared folder `src`, made if it is not there.
export async function copyFolder(request, env) {
  const { in: parent, name, src } = await request.json().catch(() => ({}));
  if (!isId(parent) || !isId(src) || !isName(name)) return json({ error: "in, name and src are required" }, 400);
  try {
    const { files = [] } = await driveList(env, { q: `'${parent}' in parents and trashed=false and mimeType='${FOLDER}' and ${tagged(src)}`, orderBy: "createdTime", pageSize: "1", fields: "files(id)" });
    return json({ id: files[0]?.id || (await driveCreateFolder(env, name, parent, { src })).id });
  } catch (error) {
    return refusal(error);
  }
}

// Why one file was not copied. "slow" and "full" are about all of them.
function whyNot(status, said) {
  if (/storageQuotaExceeded|teamDriveFileLimitExceeded/.test(said)) return "full";
  if (status === 429 || /rateLimitExceeded/i.test(said)) return "slow"; // the daily limit too
  if (/cannotCopyFile|copyRequiresWriterPermission/.test(said)) return "owner";
  if (status === 404) return "access";
  return "drive";
}

// Google does not promise to take the date with the copy, so it is set again when it did not.
async function keepDate(token, copy, { modifiedTime }) {
  if (!modifiedTime || Date.parse(copy.modifiedTime) === Date.parse(modifiedTime)) return "";
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${copy.id}?supportsAllDrives=true&fields=id`, { method: "PATCH", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ modifiedTime }) });
  if (!r.ok) console.warn("the copy has the date of today", r.status);
  return "";
}

async function copyOne(env, token, parent, { id, key, name, at, rev }) {
  const made = Number.isFinite(at) && at > 0 ? { modifiedTime: new Date(at).toISOString() } : {}; // else the timeline shows it today
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${id}/copy?supportsAllDrives=true&fields=id,modifiedTime`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...keyHeader(keyOf(id, key)) },
    body: JSON.stringify({ name, parents: [parent], appProperties: { src: id, rev, ...NOT_OURS }, ...made }),
  });
  if (r.ok) return keepDate(token, await r.json(), made);
  const said = await r.text();
  console.warn("copy", r.status, said.slice(0, 200));
  return whyNot(r.status, said);
}

const fine = (f) => isId(f?.id) && isName(f.name) && validKey(f.key ?? "");
const plain = (f) => ({ id: f.id, key: f.key || "", name: f.name, at: f.at, rev: cleanText(String(f.rev || ""), 80) });

// { in, files: [{ id, key, name, at, rev }] }, up to 10: { done: [id], there: [id], failed: [{ id, why }] }.
export async function copyFiles(request, env) {
  const { in: parent, files } = await request.json().catch(() => ({}));
  if (!isId(parent) || !Array.isArray(files) || !files.length || files.length > AT_ONCE || !files.every(fine)) return json({ error: `name a folder and 1 to ${AT_ONCE} files` }, 400);
  const asked = files.map(plain);
  try {
    const found = await driveList(env, { q: `'${parent}' in parents and trashed=false and (${asked.map((f) => tagged(f.id)).join(" or ")})`, pageSize: "1000", fields: "files(appProperties)" });
    const have = new Set((found.files || []).map((f) => `${f.appProperties?.src}/${f.appProperties?.rev}`));
    const there = asked.filter((f) => have.has(`${f.id}/${f.rev}`));
    const token = await accessToken(env);
    const results = await Promise.all(asked.filter((f) => !there.includes(f)).map(async (f) => ({ id: f.id, why: await copyOne(env, token, parent, f) })));
    return json({ done: results.filter((r) => !r.why).map((r) => r.id), there: there.map((f) => f.id), failed: results.filter((r) => r.why) });
  } catch (error) {
    return refusal(error);
  }
}
