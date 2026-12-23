#!/usr/bin/env node
// Reads when the videos of the library were taken and tells the Worker (src/library-dates.js).
// ffprobe asks only for the parts of a file that it needs. Nothing in Drive changes.
// The log is public, so it holds counts only.
//   HUSKY_ORIGIN=... HUSKY_ADMIN_TOKEN=... LIMIT=5000 node scripts/video-dates.mjs
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { dateOf } from "./lib/video-date.mjs";

const { HUSKY_ORIGIN: origin = "", HUSKY_ADMIN_TOKEN: token = "" } = process.env;
if (!origin || !token) {
  console.error("HUSKY_ORIGIN and HUSKY_ADMIN_TOKEN are required");
  process.exit(2);
}
// The log is public: a code of our own, never the text of an error, which can quote a file.
const oops = (code, cause) => Object.assign(new Error(code, { cause }), { code });
const limit = Number(process.env.LIMIT) || 5000;
const until = Date.now() + (Number(process.env.TIME_BUDGET_MIN) || 60) * 60_000;
const TOGETHER = 6;
const BATCH = 60;
const run = promisify(execFile);
const auth = `Bearer ${token}`;

// The Worker hands the file out, so what ffprobe does not understand is the file itself: it has no date.
// Otherwise something else is wrong, and going on would only call files dateless.
async function broken(id) {
  const r = await fetch(`${origin}/api/admin/images/source/${id}`, { headers: { authorization: auth, range: "bytes=0-0" } });
  await r.body?.cancel();
  if (!r.ok) throw oops(`file ${r.status}`);
  return ["local", 0];
}

async function api(path, body) {
  const r = await fetch(`${origin}/api/library/${path}`, { headers: { authorization: auth, "content-type": "application/json" }, ...(body && { method: "POST", body: JSON.stringify(body) }) });
  if (!r.ok) throw oops(`${path.split("/")[0]} ${r.status}`);
  return r.json();
}

// null: it took too long. That is not the same as no date, so the next run tries again.
async function probe(id) {
  try {
    const { stdout } = await run("ffprobe", ["-v", "quiet", "-headers", `authorization: ${auth}\r\n`, "-show_entries", "format_tags:stream_tags", "-of", "json", `${origin}/api/admin/images/source/${id}`], { timeout: 60_000, maxBuffer: 4e6 });
    const said = JSON.parse(stdout);
    return said.format || said.streams ? dateOf(said) : broken(id);
  } catch (error) {
    if (error.code === "ENOENT") throw oops("ffprobe is missing", error);
    return error.killed ? null : broken(id);
  }
}

async function together(files, out = []) {
  if (!files.length) return out;
  const found = await Promise.all(files.slice(0, TOGETHER).map(async ([key, id]) => [key, await probe(id)]));
  return together(files.slice(TOGETHER), [...out, ...found]);
}

const sum = { read: 0, dated: 0, failed: 0 };
async function work(files) {
  if (!files.length || Date.now() > until) return;
  const found = await together(files.slice(0, BATCH));
  const read = found.filter(([, date]) => date);
  const of = (kind) => Object.fromEntries(read.filter(([, date]) => date[0] === kind).map(([key, date]) => [key, date[1]]));
  if (read.length) await api("dates", { local: of("local"), utc: of("utc") });
  sum.read += read.length;
  sum.dated += read.filter(([, date]) => date[1]).length;
  sum.failed += found.length - read.length;
  console.log(`${sum.read} read, ${sum.dated} with a date, ${sum.failed} took too long`);
  await work(files.slice(BATCH));
}

try {
  const [{ live }, dates] = await Promise.all([api("index"), api("dates")]);
  const pages = live ? await Promise.all(Array.from({ length: live.pages }, (_, n) => api(`index/${live.run}/${n}`))) : [];
  const videos = pages.flatMap((page) => page.files).filter((f) => f.mime?.startsWith("video/") && f.size && f.rev);
  const wanted = [...new Map(videos.map((f) => [`${f.rev}-${f.size}`, f.id]))].filter(([key]) => !(key in dates.local) && !(key in dates.utc));
  console.log(`${wanted.length} videos to read`);
  await work(wanted.slice(0, limit));
} catch (error) {
  console.log(`stopped: ${error.code || "other"}`);
  process.exitCode = 1;
}
