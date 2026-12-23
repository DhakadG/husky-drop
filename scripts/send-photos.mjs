#!/usr/bin/env node
// Runner of one job "To Google Photos" (src/photos-jobs.js), started by the Worker.
//   GET  /api/admin/photos/jobs/:id/next   -> 20 files and the place in the job
//   POST /api/admin/photos/jobs/:id/open   -> an upload address for one file
//   POST /api/admin/photos/jobs/:id/store  -> the upload tokens; the Worker makes the items
//   POST /api/admin/photos/jobs/:id/end    -> time is up or something is wrong
// One runner at a time: Google wants one caller for each account. The log of this
// run is public, so it holds counts and codes only.
//   HUSKY_ORIGIN=... HUSKY_ADMIN_TOKEN=... JOB_ID=gp-xxx node scripts/send-photos.mjs
import { stampPhoto } from "./lib/photo-date.mjs";
import { sender } from "./lib/photos-send.mjs";

const { HUSKY_ORIGIN: origin = "", HUSKY_ADMIN_TOKEN: token = "", JOB_ID: job = "" } = process.env;
if (!origin || !token || !job) {
  console.error("HUSKY_ORIGIN, HUSKY_ADMIN_TOKEN and JOB_ID are required");
  process.exit(2);
}
const until = Date.now() + (Number(process.env.TIME_BUDGET_MIN) || 270) * 60_000;
const TOGETHER = 3;
const sharp = (await import("sharp")).default;
const api = (path, init = {}) => fetch(`${origin}${path}`, { ...init, headers: { authorization: `Bearer ${token}`, ...init.headers } });
const { send, again, count } = sender({ api, sharp, stamp: stampPhoto });

const oops = (code) => Object.assign(new Error(code), { code });
async function call(action, body) {
  const r = await api(`/api/admin/photos/jobs/${job}/${action}`, body && { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ run: count.run, asks: count.n, ...body }) });
  const d = await r.json().catch(() => ({}));
  if (r.ok || d.code === "place") return d; // stored already: the next question tells where to go on
  if (action === "store") console.log(`the batch was not stored: ${r.status} ${Number(d.google) || ""}`);
  throw oops(d.code || (r.status < 500 ? "refused" : "away"));
}
const patient = (error) => !["stopped", "refused", "permission", "off", "expired"].includes(error.code);

async function together(files, out = []) {
  if (!files.length) return out;
  return together(files.slice(TOGETHER), [...out, ...(await Promise.all(files.slice(0, TOGETHER).map((f) => send(job, f))))]);
}

async function run(done = 0) {
  const batch = await again(() => call("next"), { tries: 5, pause: 10_000, keepOn: patient });
  if (batch.status !== "running" || !batch.files.length) return console.log(`the job is ${batch.status}`);
  if (Date.now() > until) {
    await call("end", {});
    return console.log("time is up, another run goes on");
  }
  const files = await together(batch.files);
  const tried = files.filter((f, i) => !batch.files[i].fail && !batch.files[i].item);
  if (tried.length > 2 && tried.every((f) => f.fail)) throw oops(tried[0].fail); // not the files, something else
  // A minute between tries: an answer that was lost has to be in the album before it is looked for.
  await again(() => call("store", { place: batch.place, files }), { tries: 5, pause: 60_000, keepOn: patient });
  console.log(`${done + files.length} files, ${files.filter((f) => f.fail).length} of the last ${files.length} failed`);
  return run(done + files.length);
}

try {
  await run();
} catch (error) {
  const trouble = /^[a-z]{1,20}$/.test(error.code || "") ? error.code : "upload";
  console.log(`stopped: ${trouble}`);
  await call("end", { trouble }).catch(() => console.log("the Worker did not answer"));
  if (!["stopped", "day", "busy"].includes(trouble)) process.exitCode = 1;
}
