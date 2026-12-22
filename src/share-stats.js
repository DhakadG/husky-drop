// Share-page and admin endpoints for share-index (design spec §2, §4).

import { cleanText, escapeHtml, json, sha256, shareState } from "./util.js";
import { gatePin, sendNotify } from "./store.js";
import { loadActiveShare, requireViewer } from "./share.js";
import { planShareIndex, runShareIndexChunk, shareStatsPayload } from "./share-index.js";

// "Email me on first view": only for guests who are signed in, and only while the
// share is open. The tracker knows recent viewers; older ones are in KV.
// ponytail: the tracker keeps the last 50 viewers of a share, so on a busier one
// a guest who returns much later can cause a second mail.
export async function mailsFirstView(env, share, viewer) {
  if (!share.emailOnFirst || !viewer?.email || shareState(share) !== "active") return false;
  return !(await env.KV.get(`sstats:${share.slug}`, "json"))?.viewers?.[viewer.email];
}

export async function notifyFirstView(env, share, viewer) {
  const who = viewer.name || viewer.email;
  await sendNotify(env, {
    subject: `${who} opened ${share.label}`,
    html: `<p><strong>${escapeHtml(who)}</strong> (${escapeHtml(viewer.email)}) opened your share <strong>${escapeHtml(share.label)}</strong> for the first time.</p>`,
    text: `${who} (${viewer.email}) opened your share ${share.label} for the first time.`,
    category: "share-notification",
    idempotencyKey: `share-first-${(await sha256(`${share.slug}:${share.createdAt}:${viewer.email}`)).slice(0, 40)}`,
  });
}

// POST /api/share/stats {slug, pin} - every folder's subtree totals + cover,
// keyed by the listing's stable fid. Answered from R2, never Drive.
export async function shareStats(request, env) {
  const b = await request.json().catch(() => ({}));
  const { share, error } = await loadActiveShare(env, cleanText(b.slug || "", 60));
  if (error) return error;
  const gate = await requireViewer(request, env, share);
  if (gate.error) return gate.error;
  const failure = await gatePin(request, env, share, b.pin, "share:", `share-${share.slug}`);
  if (failure) return failure;
  return json(await shareStatsPayload(env, share), 200, { "cache-control": "private, max-age=60" });
}

// POST /api/admin/share-index/run {slug, full?} - the "Process now" button.
export async function startShareIndex(request, env, ctx) {
  const b = await request.json().catch(() => ({}));
  const slug = cleanText(b.slug || "", 60);
  const share = await env.KV.get(`share:${slug}`, "json");
  if (!share) return json({ error: "share not found" }, 404);
  if (share.mode !== "gallery") return json({ error: "redirect shares are not indexed" }, 400);
  if (!env.GOOGLE_CLIENT_ID) return json({ error: "Drive not configured" }, 503);
  const { job, started, reason } = await planShareIndex(env, ctx, share, { trigger: "manual", full: b.full !== false });
  if (!job) return json({ error: reason }, 503);
  if (started) ctx?.waitUntil?.(runShareIndexChunk(env, ctx, job.id, request, job));
  return json({ ok: true, started, reason, job }, started ? 202 : 200);
}
