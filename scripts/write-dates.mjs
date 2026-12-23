#!/usr/bin/env node
// Runner of one job of src/photos-dates.js: writes the dates and cameras that the owner filled in.
//   GET  /api/admin/photos/dates/:id/next                      -> one photo and what to write
//   PUT  /api/admin/photos/dates/:id/file?place=&from=&to=     -> the photo with it inside
//   POST /api/admin/photos/dates/:id/fail                      -> why this one stays as it is
// The log of this run is public, so it holds counts and codes only.
//   HUSKY_ORIGIN=... HUSKY_ADMIN_TOKEN=... JOB_ID=dt-xxx node scripts/write-dates.mjs
import { dater } from "./lib/date-run.mjs";
import { stampPhoto } from "./lib/photo-date.mjs";

const { HUSKY_ORIGIN: origin = "", HUSKY_ADMIN_TOKEN: token = "", JOB_ID: job = "" } = process.env;
if (!origin || !token || !job) {
  console.error("HUSKY_ORIGIN, HUSKY_ADMIN_TOKEN and JOB_ID are required");
  process.exit(2);
}
const api = (path, init = {}) => fetch(`${origin}${path}`, { ...init, headers: { authorization: `Bearer ${token}`, ...init.headers } });
if (!(await dater({ api, stamp: stampPhoto })(job))) process.exitCode = 1;
