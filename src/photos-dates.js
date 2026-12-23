// Writing a date or a camera that the owner filled in into the photo in Drive. Only what the owner
// confirmed for that photo, only into the owner's own files, and the old version is kept in Drive.
// The runner (scripts/write-dates.mjs) changes the bytes and proves that the picture is the same.
// The job is in the same list as the jobs of photos-jobs.js, so that the two cannot run together.
//   R2 library/photos/plan/<id>.json    { edits: [{ ids: [a file and its exact copies], taken, make, model }] }
//   R2 library/photos/written/<id>.json { rows: [[fileId, the version before, its checksum, the new checksum]] }
import { appLog } from "./applog.js";
import { accessToken } from "./drive.js";
import { multipart } from "./images-run.js";
import { setDate } from "./library-dates.js";
import { driveMeta, takenAt, validId } from "./library-drive.js";
import { moveApart } from "./library-duplicates.js";
import { mediaRev } from "./media-cache.js";
import { sameItem } from "./photos-google.js";
import { EMPTY, isDating, silent, isSending, JOBS, listPhotoJobs, planKey, SET } from "./photos-jobs.js";
import { readJson, updateJson } from "./r2-json.js";
import { startWorkflow } from "./runners.js";
import { cleanText, json } from "./util.js";

const FIELDS = "id,size,mimeType,md5Checksum,headRevisionId,modifiedTime,trashed,ownedByMe,capabilities(canEdit)";
const EDITS_MAX = 500;
const COPIES_MAX = 50;
const BYTES_MAX = 40 * 1024 * 1024; // held twice while it goes to Drive, and a Worker has 128 MB
const KEEP = 10;
const FAILS_KEPT = 100;
const MD5 = /^[a-f0-9]{32}$/;
const CODE = /^[a-z]{1,20}$/;
const writtenKey = (id) => `library/photos/written/${id}.json`;

// ---- For the owner ----

function readEdit({ ids, taken = "", make = "", model = "" }) {
  const files = [...new Set(Array.isArray(ids) ? ids : [])].filter((id) => typeof id === "string" && validId(id)).slice(0, COPIES_MAX);
  const at = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(taken) ? takenAt(taken) : 0;
  const right = !taken || (at && new Date(at).toISOString().startsWith(taken) && at < Date.now() + 86400_000);
  const edit = { ids: files, taken, make: cleanText(make, 40).trim(), model: cleanText(model, 60).trim() };
  return files.length && right && (taken || edit.make || edit.model) ? edit : null;
}

const editDates = (env, edit) => updateJson(env, JOBS, EMPTY, (old) => {
  const next = structuredClone({ ...EMPTY, ...old });
  return edit(next) === false ? null : next;
}, 8);
async function change(env, id, edit) {
  let job;
  const saved = await editDates(env, (all) => {
    job = all.dates.find((j) => j.id === id);
    if (!job || edit(job) === false) return false;
    job.movedAt = Date.now();
  });
  if (saved === false) throw new Error("the list of jobs is busy");
  return saved && job;
}

// { edits: [{ ids, taken: "2026-09-14T18:20:11", make, model }] }. `taken` is the clock where it was taken.
export async function startDates(request, env, ctx) {
  if (!env.MEDIA_BUCKET) return json({ error: "this needs the media bucket", code: "off" }, 503);
  const body = (await request.json().catch(() => null)) || {};
  const edits = (Array.isArray(body.edits) ? body.edits : []).map((edit) => readEdit(edit || {}));
  if (!edits.length || edits.length > EDITS_MAX || edits.includes(null)) return json({ error: `name 1 to ${EDITS_MAX} photos, each with a right date or a camera` }, 400);
  const id = `dt-${crypto.randomUUID().slice(0, 8)}`;
  await env.MEDIA_BUCKET.put(planKey(id), JSON.stringify({ edits }));
  const job = { id, status: "running", startedAt: Date.now(), movedAt: Date.now(), total: edits.length, at: 0, done: 0, kept: 0, failed: {}, fails: [] };
  const saved = await editDates(env, (all) => {
    if (isSending(all) || isDating(all)) return false;
    for (const old of all.dates) if (old.status === "running") old.status = "stopped"; // its runner went silent
    all.dates = [job, ...all.dates].slice(0, KEEP);
  });
  if (!saved) return json({ error: "wait until the running job is done", code: "busy" }, 409);
  const r = env.GITHUB_TOKEN ? await startWorkflow(env, "write-dates.yml", { job: id }).catch(() => null) : null;
  if (r?.status !== 204) await change(env, id, (j) => void Object.assign(j, { status: "stopped", trouble: "github" }));
  appLog(env, ctx, { area: "photos", message: `job ${id}: details for ${edits.length} photos` });
  return listPhotoJobs(env);
}

// ---- For the runner ----

const canWrite = (f) => f.ownedByMe === true && f.capabilities?.canEdit === true;
async function copiesNow(env, ids) {
  const all = await Promise.all(ids.map((id) => driveMeta(env, id, FIELDS).catch((error) => {
    if ([403, 404].includes(error.drive) && !error.slow) return null;
    throw error;
  })));
  return all.filter((f) => f && !f.trashed && f.md5Checksum).sort((a, b) => canWrite(b) - canWrite(a));
}
async function running(env, id) {
  const all = (await readJson(env, JOBS, EMPTY)).value;
  const job = (all.dates || []).find((j) => j.id === id);
  if (job?.status !== "running" || silent(job) || isSending(all)) return null; // a runner that comes too late gets nothing
  const { edits } = (await readJson(env, planKey(id), { edits: [] })).value;
  return { job, edit: edits[job.at] };
}
const stopped = () => json({ status: "stopped", code: "stopped" }, 409);

async function nextDate(env, id) {
  const now = await running(env, id);
  if (!now?.edit) return stopped();
  const { ids, ...set } = now.edit;
  const [f] = await copiesNow(env, ids);
  const why = !f ? "gone" : Number(f.size) > BYTES_MAX ? "large" : "";
  return json({ status: "running", place: now.job.at, ...(why ? { fail: why } : { file: { id: f.id, md5: f.md5Checksum, mime: f.mimeType }, set }) });
}

// `file` is in `fails` for the owner's page; the list is not public.
const moveOn = (env, id, place, { why, file, kept } = {}) => change(env, id, (j) => {
  if (j.at !== place || j.status !== "running") return false;
  if (why) {
    j.failed[why] = (j.failed[why] || 0) + 1;
    j.fails = [...j.fails, [file, why]].slice(-FAILS_KEPT);
  } else j[kept ? "kept" : "done"] += 1;
  j.at += 1;
  if (j.at >= j.total) Object.assign(j, { status: "done", finishedAt: Date.now() });
});
const answer = async (env, id, place, how) => json({ status: (await moveOn(env, id, place, how))?.status || "stopped" });

const oops = (code) => Object.assign(new Error(`a date was not written: ${code}`), { code });
async function drivePatch(env, path, body) {
  const r = await fetch(`https://www.googleapis.com/drive/v3/files/${path}`, { method: "PATCH", headers: { authorization: `Bearer ${await accessToken(env)}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) throw oops("version");
}

// The version before stays in Drive for good ("Manage versions"), also when the rest goes wrong.
async function write(env, id, f, bytes, md5) {
  if (!f.headRevisionId) throw oops("version");
  await drivePatch(env, `${f.id}/revisions/${f.headRevisionId}`, { keepForever: true });
  await updateJson(env, writtenKey(id), { rows: [] }, ({ rows }) => ({ rows: [...rows, [f.id, f.headRevisionId, f.md5Checksum, md5]] }), 8);
  const url = `https://www.googleapis.com/upload/drive/v3/files/${f.id}?uploadType=multipart&supportsAllDrives=true&fields=id,md5Checksum`;
  const now = await multipart(await accessToken(env), { url, method: "PATCH", meta: { modifiedTime: f.modifiedTime, mimeType: f.mimeType }, body: bytes, mime: f.mimeType });
  if (now.md5Checksum !== md5) throw oops("check");
}

// What the app knows by content has to be there before the content changes: were the Worker to stop
// in between, the photo would otherwise go to Google Photos a second time.
async function tellFirst(env, copies, { from, to, bytes, set }) {
  const old = copies.find((f) => f.md5Checksum === from);
  if (!old) return null; // an earlier try did all of it
  const key = (md5, size) => `${md5}-${size}`;
  const rev = (md5, size) => `${mediaRev({ md5Checksum: md5 })}-${size}`;
  await sameItem(env, key(from, old.size), key(to, bytes));
  await moveApart(env, rev(from, old.size), rev(to, bytes));
  if (set.taken) await setDate(env, [rev(to, bytes)], takenAt(set.taken));
  if (!copies.every(canWrite)) await updateJson(env, SET, {}, (all) => ({ ...all, [key(from, old.size)]: set }), 8);
  return rev(from, old.size);
}

// The photo with its date inside, from the runner: ?place=<n>&from=<checksum before>&to=<checksum now>
async function putDate(request, env, id) {
  const { searchParams: q } = new URL(request.url);
  const [place, from, to] = [Number(q.get("place")), q.get("from") || "", q.get("to") || ""];
  if (!MD5.test(from) || !MD5.test(to) || from === to) return json({ error: "checksums?" }, 400);
  const now = await running(env, id);
  if (!now?.edit) return stopped();
  if (now.job.at !== place) return json({ status: "running" }); // done already
  const bytes = await request.arrayBuffer();
  if (!bytes.byteLength || bytes.byteLength > BYTES_MAX * 1.1) return json({ error: "empty or too large" }, 413);
  const { ids, ...set } = now.edit;
  const copies = (await copiesNow(env, ids)).filter((f) => [from, to].includes(f.md5Checksum));
  if (!copies.length) return answer(env, id, place, { why: "changed", file: ids[0] });
  const before = await tellFirst(env, copies, { from, to, bytes: bytes.byteLength, set });
  const mine = copies.filter(canWrite);
  // One after the other: each holds the whole photo in memory.
  await mine.filter((f) => f.md5Checksum === from).reduce((last, f) => last.then(() => write(env, id, f, bytes, to)), Promise.resolve());
  // The list of the library still has the photo as it was. Not earlier: after a failed write it has no date.
  if (before && set.taken) await setDate(env, [before], takenAt(set.taken));
  return answer(env, id, place, { kept: !mine.length });
}

async function noDate(request, env, id) {
  const { place, why } = await request.json().catch(() => ({}));
  if (!Number.isInteger(place)) return json({ error: "which photo?" }, 400);
  const now = await running(env, id);
  if (!now?.edit) return stopped();
  return answer(env, id, place, { why: CODE.test(why || "") ? why : "write", file: now.edit.ids[0] });
}

async function endDates(request, env, id) {
  const { trouble } = await request.json().catch(() => ({}));
  await change(env, id, (j) => (j.status === "running" ? void Object.assign(j, { status: "stopped", trouble: CODE.test(trouble || "") ? trouble : "write" }) : false));
  return json({ ok: true });
}

const RUNNER = { "GET next": (request, env, id) => nextDate(env, id), "PUT file": putDate, "POST fail": noDate, "POST end": endDates };
export async function photoDates(request, env, ctx, [id, action]) {
  if (!id) return request.method === "POST" ? startDates(request, env, ctx) : json({ error: "not found" }, 404);
  const work = RUNNER[`${request.method} ${action}`];
  if (!work) return json({ error: "not found" }, 404);
  try {
    return await work(request, env, id);
  } catch (error) {
    console.warn(error.message);
    return json({ error: "Drive did not take it", code: error.code || "drive" }, 502);
  }
}
