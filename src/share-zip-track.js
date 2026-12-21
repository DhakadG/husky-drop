// Status of tracked ZIP downloads: the reporter the stream drives, and the
// LiveTracker side that holds the latest report in memory (never KV).

import { SHARE_ZIP_TRACKED_TTL, sanitizeFilename } from "./util.js";
import { liveStub } from "./store.js";

const MAX_REPORTS = 60; // per download, so subrequests stay bounded
const MAX_TICKETS = 200;
const MAX_NAMES = 50;
const REPORT_TIMEOUT_MS = 3000;

// One ZIP path segment: no separators, and never "." or "..".
export const segment = (s) => sanitizeFilename(s).replace(/^\.+$/, "_");
export const entryName = (file) => (file.dir ? `${file.dir}/${file.name}` : file.name);

// A report that fails or hangs must never break the download: null either way.
export async function liveZip(env, action, body) {
  if (!env.LIVE_TRACKER) return null;
  let timer;
  const late = new Promise((resolve) => { timer = setTimeout(resolve, REPORT_TIMEOUT_MS, null); });
  const sent = (async () => {
    const res = await liveStub(env).fetch(`https://live.internal/zip-${action}`, { method: "POST", body: JSON.stringify(body) });
    return res.json();
  })().catch(() => null);
  return Promise.race([sent, late]).finally(() => clearTimeout(timer));
}

// `files` carry `i`, their index in the ticket; retry is built from `gaps`.
export function zipTracker(env, ticket, files) {
  const total = files.reduce((n, f) => n + f.size, 0);
  let sent = 0;
  let reports = 0;
  let lastSent = 0;
  let lastAt = 0;
  let pending = null;
  const t = { at: 0, skipped: [], cancelled: false, hungUp: false };

  const report = (state, missing) => {
    reports++;
    lastSent = sent;
    lastAt = Date.now();
    pending = liveZip(env, "progress", {
      ticket, state, sent, total, files: files.length,
      missing: missing.slice(0, MAX_NAMES).map(entryName),
      missingCount: missing.length,
      gaps: missing.map((f) => f.i),
    }).then((r) => {
      if (r?.cancelled) t.cancelled = true;
      pending = null;
    });
    return pending;
  };
  const end = async (state, missing) => {
    await pending;
    await report(state, missing);
  };

  t.start = () => report("running", []);
  t.count = (body) => body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      if (t.cancelled) throw new Error("cancelled");
      sent += chunk.byteLength;
      // Every 2% and once a second at most; one report is kept for the end.
      if (!pending && reports < MAX_REPORTS - 1 && sent - lastSent >= total * 0.02 && Date.now() - lastAt >= 1000) report("running", t.skipped);
      controller.enqueue(chunk);
    },
  }));
  t.finish = () => end(t.skipped.length ? "short" : "done", t.skipped);
  // A broken archive cannot be repaired: the file in flight and all after it
  // are missing too.
  t.fail = () => end(t.cancelled || t.hungUp ? "cancelled" : "failed", [...t.skipped, ...files.slice(t.at)]);
  return t;
}

// Inside the Durable Object. `zips` is insertion ordered, oldest update first.
export function zipRoute(zips, path, body) {
  const now = Date.now();
  for (const [key, entry] of zips) if (now - entry.at > SHARE_ZIP_TRACKED_TTL * 1000) zips.delete(key);
  const { ticket = "", ...fields } = body;
  const old = zips.get(ticket);
  if (path === "/zip-status") return old || {};
  const next = path === "/zip-cancel"
    ? { state: "cancelled", sent: 0, total: 0, files: 0, missing: [], missingCount: 0, gaps: [], ...old, cancelled: true }
    : { ...fields, cancelled: !!old?.cancelled };
  // A report that timed out can still arrive after the final one.
  if (fields.state === "running" && fields.sent > 0 && old && old.state !== "running") return { cancelled: next.cancelled };
  zips.delete(ticket);
  // Full: drop the oldest finished entry before any running one.
  if (zips.size >= MAX_TICKETS) zips.delete(([...zips].find(([, e]) => e.state !== "running") || [...zips][0])[0]);
  zips.set(ticket, { ...next, at: now });
  return { cancelled: next.cancelled };
}
