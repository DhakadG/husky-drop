// Sending chosen files to Google Photos: the jobs, and what the runner asks for
// (scripts/send-photos.mjs). The plan of a job never changes; the place in it moves
// on after each batch. Only one job runs, because Google wants one caller at a time.
//   R2 library/photos/jobs.json      { jobs, albums: { key: { id | asked, name } }, asks: { day, n }, dates: [jobs of photos-dates.js] }
//   R2 library/photos/plan/<id>.json { albums: [{ key, name, files: [fileId] }] }
import { appLog } from "./applog.js";
import { driveMeta, validId } from "./library-drive.js";
import { addItems, albumGone, makeAlbum, makeItems, noted, openUpload } from "./photos-google.js";
import { readJson, updateJson } from "./r2-json.js";
import { startWorkflow } from "./runners.js";
import { cleanText, json } from "./util.js";

export const JOBS = "library/photos/jobs.json";
export const EMPTY = { jobs: [], albums: {}, asks: { day: "", n: 0 }, dates: [] };
export const planKey = (id) => `library/photos/plan/${id}.json`;
export const SET = "library/photos/set.json"; // { <checksum>-<bytes>: { taken, make, model } }: what the owner filled in for files that Arukura may not change
const AT_ONCE = 20;
const ALBUM_MAX = 20_000;
const FILES_MAX = 50_000;
const ASKS_MAX = 9000; // of the 10,000 that Google allows in a day: no new batch after this
const ASKS_END = 9700; // and no new file after this
const PIECE = 64 * 1024 * 1024; // what the runner sends in one request
const KEEP = 30;
const FAILS_KEPT = 100;
const SILENT_MS = 6 * 3600_000;
const LIVE = ["running", "waiting"];
const DATES_SILENT_MS = 20 * 60_000; // a runner that writes dates says something for each photo

// A file must not change while it is sent, so dates are written only when nothing is sent, and the other way round.
export const isSending = (all) => all.jobs.some((j) => LIVE.includes(j.status));
export const silent = (j) => j.status === "running" && j.movedAt <= Date.now() - DATES_SILENT_MS;
export const isDating = (all) => (all.dates || []).some((j) => j.status === "running" && !silent(j));

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" }); // Google's day
const asksOf = (book) => (book.asks.day === today() ? book.asks.n : 0);
const book = async (env) => (await readJson(env, JOBS, EMPTY)).value;
const placeOf = (job) => `${job.album}:${job.at}`;

// The runner tells how much it asked since it began, so telling it twice counts once.
const untold = (job, { run, asks }) => Math.max(0, Math.min(10_000, Number(asks) || 0) - (job.told && job.told.run === run ? job.told.n : 0));
function spend(all, job, body, own = 0) {
  const more = untold(job, body);
  all.asks = { day: today(), n: asksOf(all) + more + own };
  if (more) job.told = { run: cleanText(body.run || "", 40), n: Number(body.asks) };
}

// Changes one job; `edit` may return false to leave it.
async function change(env, id, edit) {
  let job;
  const saved = await updateJson(env, JOBS, EMPTY, (old) => {
    const next = structuredClone(old);
    job = next.jobs.find((j) => j.id === id);
    if (!job || edit(job, next) === false) return null;
    job.movedAt = Date.now();
    return next;
  }, 8);
  if (saved === false) throw new Error("the list of jobs is busy");
  return saved && job;
}

async function dispatch(env, id) {
  const r = env.GITHUB_TOKEN ? await startWorkflow(env, "send-photos.yml", { job: id }).catch(() => null) : null;
  if (r?.status === 204) return true;
  await change(env, id, (job) => void Object.assign(job, { status: "stopped", trouble: "github" }));
  return false;
}

// ---- For the owner ----

export const photoJobsNow = (env) => (env.MEDIA_BUCKET ? book(env) : { jobs: [] });

// True while one of these files waits in a job. It must not change or go before it was sent.
export async function onTheWay(env, ids) {
  const now = await photoJobsNow(env);
  const job = now.jobs.find((j) => LIVE.includes(j.status));
  if (!job) return isDating(now);
  const { albums } = (await readJson(env, planKey(job.id), { albums: [] })).value;
  const left = new Set(albums.slice(job.album).flatMap((a, i) => (i ? a.files : a.files.slice(job.at))));
  return ids.some((id) => left.has(id));
}

// Albums from before names were kept: the plans that made them know.
async function named(env, now) {
  if (Object.values(now.albums).every((a) => a.name !== undefined)) return now;
  const plans = await Promise.all(now.jobs.map((j) => readJson(env, planKey(j.id), { albums: [] })));
  const names = new Map(plans.flatMap(({ value }) => value.albums.map((a) => [a.key, a.name])));
  const fill = (all) => Object.fromEntries(Object.entries(all).map(([key, a]) => [key, { ...a, name: a.name ?? names.get(key) ?? "" }]));
  return (await updateJson(env, JOBS, EMPTY, (old) => ({ ...old, albums: fill(old.albums) }))) || { ...now, albums: fill(now.albums) };
}
const nameOf = (a) => (a.id && a.name) || "";

export async function listPhotoJobs(env) {
  if (!env.MEDIA_BUCKET) return json({ jobs: [] });
  const now = await named(env, await book(env));
  const albums = [...new Set(Object.values(now.albums).map(nameOf).filter(Boolean))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
  return json({ jobs: now.jobs, dates: (now.dates || []).map((j) => (silent(j) ? { ...j, status: "stopped" } : j)), albums, asks: asksOf(now), of: ASKS_MAX });
}

function readPlan(body) {
  const folder = validId(body.folder || "") ? body.folder : "";
  const albums = (Array.isArray(body.albums) ? body.albums : []).map((a) => ({
    key: `${validId(a.folder || "") ? a.folder : folder}|${cleanText(a.key || "", 200)}`,
    name: cleanText(a.name || "", 400).trim(),
    own: a.own === true,
    files: [...new Set(Array.isArray(a.files) ? a.files : [])].filter((id) => typeof id === "string" && validId(id)),
  })).filter((a) => a.files.length);
  const total = albums.reduce((n, a) => n + a.files.length, 0);
  if (!folder || !total || total > FILES_MAX || albums.some((a) => !a.name || a.files.length > ALBUM_MAX)) return null;
  return { folder, name: cleanText(body.name || "", 200), albums, total };
}

// An album that the owner named: the one of that name that is there already, else a new one, whatever
// folder the files come from. Two albums of the plan with one name become one.
function aim(plan, { albums }) {
  const same = (name) => Object.entries(albums).find(([, a]) => nameOf(a).toLowerCase() === name.toLowerCase());
  const merged = new Map();
  for (const { key, name, own, files } of plan.albums) {
    const there = own && same(name);
    const at = there ? there[0] : own ? `=${name}` : key;
    const album = merged.get(at) || { key: at, name: there ? there[1].name : name, files: [] };
    merged.set(at, { ...album, files: [...new Set([...album.files, ...files])] });
  }
  const made = [...merged.values()];
  return { ...plan, albums: made, total: made.reduce((n, a) => n + a.files.length, 0) };
}

export async function startPhotoJob(request, env, ctx) {
  if (!env.MEDIA_BUCKET) return json({ error: "this needs the media bucket", code: "off" }, 503);
  const asked = readPlan(await request.json().catch(() => ({})));
  const plan = asked && aim(asked, await named(env, await book(env)));
  if (!plan || plan.albums.some((a) => a.files.length > ALBUM_MAX)) return json({ error: `name a folder and 1 to ${FILES_MAX} files in albums of up to ${ALBUM_MAX}` }, 400);
  const id = `gp-${crypto.randomUUID().slice(0, 8)}`;
  await env.MEDIA_BUCKET.put(planKey(id), JSON.stringify({ albums: plan.albums }));
  const job = { id, folder: plan.folder, name: plan.name, status: "running", startedAt: Date.now(), movedAt: Date.now(), albums: plan.albums.length, total: plan.total, album: 0, at: 0, sent: 0, had: 0, failed: {}, fails: [] };
  const saved = await updateJson(env, JOBS, EMPTY, (old) => (isSending(old) || isDating(old) ? null : { ...old, jobs: [job, ...old.jobs].slice(0, KEEP) }));
  if (!saved) return json({ error: "another folder is being sent, or dates are being written. Wait for it, or stop it", code: "busy" }, 409);
  const started = await dispatch(env, id);
  appLog(env, ctx, { level: started ? "info" : "warn", area: "photos", message: `job ${id}: ${plan.total} files in ${plan.albums.length} albums${started ? "" : ", GitHub did not start it"}` });
  return listPhotoJobs(env);
}

export async function controlPhotoJob(env, id, action) {
  let other = false;
  const done = await change(env, id, (job, all) => {
    other = action === "continue" && (isDating(all) || all.jobs.some((j) => j.id !== id && LIVE.includes(j.status)));
    if (other) return false;
    if (action === "stop" ? !LIVE.includes(job.status) : job.status !== "stopped") return false;
    Object.assign(job, { status: action === "stop" ? "stopped" : "running", trouble: "" });
  });
  if (other) return json({ error: "another folder is being sent, or dates are being written", code: "busy" }, 409);
  if (!done) return json({ error: "this job is not in that state any more" }, 409);
  if (action === "continue") await dispatch(env, id);
  return listPhotoJobs(env);
}

// Twice a day: what waited for a new day goes on, and a run that fell silent starts again.
export async function wakePhotoJobs(env) {
  if (!env.MEDIA_BUCKET) return;
  const now = await book(env);
  if (asksOf(now) >= ASKS_MAX) return; // still the same day for Google
  const due = (j) => j.status === "waiting" || (j.status === "running" && Date.now() - j.movedAt > SILENT_MS);
  const job = now.jobs.find(due);
  if (!job) return;
  // It may have been stopped a moment ago.
  if (await change(env, job.id, (j) => due(j) && void Object.assign(j, { status: "running" }))) await dispatch(env, job.id);
}

// ---- For the runner ----

const FIELDS = "id,name,size,mimeType,md5Checksum,trashed,description,ownedByMe,owners(displayName)";

// Drive tells who uploaded a file. An address is nobody's name.
function wordsFor({ description = "", ownedByMe, owners }) {
  const name = /^Uploaded by (.+?) via /.exec(description)?.[1] || (ownedByMe === false && owners?.[0]?.displayName) || "";
  return name && !name.includes("@") && !/^(someone|anonymous|guest)$/i.test(name) ? `Photo taken by ${cleanText(name, 80)}` : "";
}

async function fileRow(env, id, set) {
  const f = await driveMeta(env, id, FIELDS).catch((error) => {
    if ([403, 404].includes(error.drive) && !error.slow) return null;
    throw error;
  });
  if (!f || f.trashed) return { id, fail: "gone" };
  if (!f.md5Checksum) return { id, fail: "checksum" };
  const key = `${f.md5Checksum}-${f.size}`;
  return { id, key, name: cleanText(f.name || "file", 200), size: Number(f.size), mime: f.mimeType, words: wordsFor(f), item: (await noted(env, key))?.item || "", ...(set[key] && { set: set[key] }) };
}

// The owner can press Stop at any time, and that stays.
const whileRunning = (env, id, set, also = () => {}) => change(env, id, (j, all) => {
  also(all, j);
  if (j.status === "running") Object.assign(j, set);
});

export async function nextPhotos(env, id) {
  const now = await book(env);
  const job = now.jobs.find((j) => j.id === id);
  if (!job) return json({ error: "job not found" }, 404);
  if (job.status !== "running") return json({ status: job.status, files: [] });
  if (asksOf(now) >= ASKS_MAX) {
    await whileRunning(env, id, { status: "waiting" });
    return json({ status: "waiting", files: [] });
  }
  const { albums } = (await readJson(env, planKey(id), { albums: [] })).value;
  const ids = albums[job.album]?.files.slice(job.at, job.at + AT_ONCE) || [];
  const set = (await readJson(env, SET, {})).value;
  return json({ status: "running", place: placeOf(job), files: await Promise.all(ids.map((file) => fileRow(env, file, set))) });
}

const failure = (error) => json({ error: error.message, code: error.code || "away", google: error.status || 0 }, error.code === "busy" ? 429 : 502);

const NOT_RUNNING = () => json({ error: "this job does not run", code: "stopped" }, 409);

export async function openPhoto(request, env, id) {
  const body = await request.json().catch(() => ({}));
  const { size, mime } = body;
  const now = await book(env);
  const job = now.jobs.find((j) => j.id === id && j.status === "running");
  if (!job) return NOT_RUNNING();
  if (!(size > 0) || !/^(image|video)\/[\w.+-]+$/.test(mime || "")) return json({ error: "size and type?" }, 400);
  if (asksOf(now) + untold(job, body) + Math.ceil(size / PIECE) > ASKS_END) return json({ error: "that is all for today", code: "day" }, 429);
  try {
    return json(await openUpload(env, { size, mime }));
  } catch (error) {
    return failure(error);
  }
}

// The Google album of this plan's album. An earlier job for the same folder made it already, perhaps.
async function albumFor(env, album, count) {
  const now = await book(env);
  const own = now.albums[album.key];
  if (own?.id) return own.id;
  const { name } = album;
  const set = (value) => updateJson(env, JOBS, EMPTY, (old) => ({ ...old, albums: { ...old.albums, [album.key]: value } }), 8);
  if (!own) await set({ asked: Date.now(), name });
  const known = new Set(Object.values(now.albums).map((a) => a.id).filter(Boolean));
  const id = await makeAlbum(env, { title: name, asked: !!own, known }, count);
  if (!(await set({ id, name }))) throw new Error("the album was not noted");
  return id;
}

async function store(env, album, rows, count) {
  const id = await albumFor(env, album, count);
  try {
    const made = await makeItems(env, id, rows.filter((f) => f.token), count);
    const had = [...made.had, ...rows.filter((f) => f.item && !f.token).map((f) => [f, f.item])];
    const lost = await addItems(env, id, had, count);
    // The owner deleted these in Google Photos. They do not come back by themselves.
    const deleted = lost.map((f) => [f.id, "deleted"]);
    return { sent: made.done, had: had.length - deleted.length, fails: [...made.failed.map((f) => [f.id, "refused"]), ...deleted] };
  } catch (error) {
    // The owner deleted the album: the next try makes a new one.
    if (error.code === "refused" && (await albumGone(env, id, count))) {
      await updateJson(env, JOBS, EMPTY, (old) => ({ ...old, albums: Object.fromEntries(Object.entries(old.albums).filter(([key]) => key !== album.key)) }), 8);
      throw Object.assign(error, { code: "away" });
    }
    throw error;
  }
}

const FAIL = /^[a-z]{1,20}$/;

// { place, run, asks, files: [the rows of nextPhotos with `token` or `fail`] }. The same batch may come twice.
export async function storePhotos(request, env, ctx, id) {
  const body = await request.json().catch(() => ({}));
  const job = (await book(env)).jobs.find((j) => j.id === id && j.status === "running");
  if (!job) return NOT_RUNNING(); // Stop broke files off: they are not failures
  if (body.place !== placeOf(job)) return json({ error: "this batch is stored already", code: "place" }, 409);
  const { albums } = (await readJson(env, planKey(id), { albums: [] })).value;
  const album = albums[job.album];
  const rows = wholeBatch(body.files, album.files.slice(job.at, job.at + AT_ONCE));
  if (!rows) return json({ error: "this is not the whole batch" }, 400);
  const count = { n: 0 };
  const good = rows.filter(canGo);
  let result = { sent: 0, had: 0, fails: [] };
  try {
    if (good.length) result = await store(env, album, good, count);
  } catch (error) {
    await whileRunning(env, id, FINAL.includes(error.code) ? { status: "stopped", trouble: error.code } : {}, (all, j) => spend(all, j, body, count.n));
    return failure(error);
  }
  const fails = [...rows.filter((f) => !canGo(f)).map((f) => [f.id, FAIL.test(f.fail) ? f.fail : "upload"]), ...result.fails];
  const after = await change(env, id, (j, all) => {
    if (body.place !== placeOf(j)) return false;
    spend(all, j, body, count.n);
    moveOn(j, { ...result, fails, files: rows.length }, albums);
  });
  if (after?.status === "done") appLog(env, ctx, { area: "photos", message: `job ${id} is done: ${after.sent} sent, ${after.had} were there, ${after.total - after.sent - after.had} failed` });
  return json({ status: after?.status || "running" });
}

const FINAL = ["permission", "refused", "off", "expired"]; // trying again does not help
const canGo = (f) => !f.fail && !!(f.token || f.item);

function wholeBatch(files, ids) {
  const wanted = new Set(ids);
  const rows = (Array.isArray(files) ? files : []).filter((f) => wanted.delete(f?.id));
  return rows.length && !wanted.size ? rows : null;
}

function moveOn(j, { sent, had, fails, files }, albums) {
  Object.assign(j, { sent: j.sent + sent, had: j.had + had, at: j.at + files, fails: [...j.fails, ...fails].slice(-FAILS_KEPT) });
  for (const [, why] of fails) j.failed[why] = (j.failed[why] || 0) + 1;
  if (j.at >= albums[j.album].files.length) Object.assign(j, { album: j.album + 1, at: 0 });
  if (j.album >= albums.length) Object.assign(j, { status: "done", finishedAt: Date.now() });
}

// The day's limit: the night starts it again. After Stop there is nothing to change.
function ended(trouble) {
  if (!trouble || trouble === "stopped") return {};
  return ["busy", "day"].includes(trouble) ? { status: "waiting" } : { status: "stopped", trouble: FAIL.test(trouble) ? trouble : "upload" };
}

// The runner's time is up, or it cannot go on. A new run takes over at the same place.
export async function endPhotoRun(request, env, id) {
  const body = await request.json().catch(() => ({}));
  const { trouble = "" } = body;
  const job = (await book(env)).jobs.find((j) => j.id === id);
  if (!job) return json({ status: "gone" });
  const after = await whileRunning(env, id, ended(trouble), (all, j) => spend(all, j, body));
  if (!trouble && after.status === "running") await dispatch(env, id);
  return json({ ok: true, status: after.status });
}

export function photoJobs(request, env, ctx, [id, action]) {
  const get = request.method === "GET";
  if (!id) return get ? listPhotoJobs(env) : startPhotoJob(request, env, ctx);
  if (get) return action === "next" ? nextPhotos(env, id) : json({ error: "not found" }, 404);
  if (action === "open") return openPhoto(request, env, id);
  if (action === "store") return storePhotos(request, env, ctx, id);
  if (action === "end") return endPhotoRun(request, env, id);
  return ["stop", "continue"].includes(action) ? controlPhotoJob(env, id, action) : json({ error: "not found" }, 404);
}
