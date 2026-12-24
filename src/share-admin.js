// Share links: admin CRUD (create, patch, delete, list) and Drive permission
// revocation for redirect-mode shares.

import { arrangement, arrangementFrom } from "./share-arrange.js";
import {
  closedNow,
  expiryFrom,
  cleanText,
  json,
  makePinFields,
  normalizeShareStats,
  normalizeTheme,
  randomSlug,
  shareState,
  slugify,
} from "./util.js";
import { driveGrantAnyoneReader, driveRevokePermission } from "./drive.js";
import { describeRoots } from "./share-album.js";
import { dropFavs } from "./share-favs.js";
import { dropComments } from "./share-comments.js";
import { liveShareStats, logEvent } from "./store.js";
import { appLog } from "./applog.js";
import { loadJobs, planShareIndex, runShareIndexChunk, statsPointerKey } from "./share-index.js";

// Index pointer + running job per share, for the admin cards (spec §4).
export async function shareIndexStates(env, shares) {
  const [pointers, jobs] = await Promise.all([Promise.all(shares.map((share) => env.KV.get(statsPointerKey(share.slug), "json"))), loadJobs(env)]);
  return shares.map((share, i) => {
    const pointer = pointers[i];
    const active = jobs.find((j) => j.slug === share.slug && j.status === "running") || null;
    const last = jobs.find((j) => j.slug === share.slug && j.status !== "running") || null;
    return pointer || active || last ? { indexedAt: pointer?.generatedAt || 0, files: pointer?.files ?? null, complete: pointer?.complete === true, lastFullAt: pointer?.lastFullAt || 0, needsReindex: !!pointer?.needsReindex, active: active && { id: active.id, startedAt: active.startedAt, trigger: active.trigger, full: active.full }, last: last && { status: last.status, finishedAt: last.finishedAt, error: last.error || "", trigger: last.trigger } } : null;
  });
}

export function parseDriveFolderInput(value) {
  const s = String(value || "").trim();
  if (!s) return "";
  const m = s.match(/\/folders\/([A-Za-z0-9_-]{10,})/);
  if (m) return m[1];
  if (/^[A-Za-z0-9_-]{10,}$/.test(s)) return s;
  return "";
}

export function adminShare(share, stats = {}, index = null) {
  const s = normalizeShareStats(stats);
  const recentViewers = Object.entries(s.viewers)
    .sort((a, b) => (b[1].at || 0) - (a[1].at || 0))
    .slice(0, 6)
    .map(([email, v]) => ({ email, name: v.n || "" }));
  return {
    slug: share.slug,
    label: share.label,
    archived: !!share.archived,
    mode: share.mode,
    folderIds: share.folderIds || [],
    folderNames: share.folderNames || [],
    hasPin: !!share.pinHash,
    allowZip: share.allowZip !== false,
    showLocation: share.showLocation !== false,
    likes: share.likes !== false,
    comments: share.comments === true,
    emailOnFirst: share.emailOnFirst === true,
    requireAuth: share.requireAuth !== false,
    theme: normalizeTheme(share.theme),
    ...arrangement(share),
    indexSchedule: share.indexSchedule || null,
    index,
    createdAt: share.createdAt,
    expiresAt: share.expiresAt || null,
    disabled: !!share.disabled,
    state: shareState(share),
    stats: { opens: s.opens, downloads: s.downloads, bytes: s.bytes, views: s.views },
    viewerCount: Object.keys(s.viewers).length,
    recentViewers,
    url: `/s/${share.slug}`,
  };
}

export async function getShareIndex(env) {
  return (await env.KV.get("shares:index", "json")) || [];
}

export async function getAllShares(env) {
  const slugs = await getShareIndex(env);
  const shares = await Promise.all(slugs.map((slug) => env.KV.get(`share:${slug}`, "json")));
  return shares.filter(Boolean);
}

export async function listShares(env) {
  const [shares, deltas] = await Promise.all([getAllShares(env), liveShareStats(env)]);
  const stats = await Promise.all(shares.map((share) => env.KV.get(`sstats:${share.slug}`, "json")));
  const indexStates = await shareIndexStates(env, shares);
  const out = [];
  for (const [i, share] of shares.entries()) {
    const base = stats[i] || {};
    const delta = deltas.get(share.slug) || {};
    out.push(adminShare(share, {
      opens: (Number(base.opens) || 0) + (Number(delta.opens) || 0),
      downloads: (Number(base.downloads) || 0) + (Number(delta.downloads) || 0),
      bytes: (Number(base.bytes) || 0) + (Number(delta.bytes) || 0),
      views: (Number(base.views) || 0) + (Number(delta.views) || 0),
      viewers: { ...(base.viewers || {}), ...(delta.viewers || {}) },
    }, indexStates[i]));
  }
  out.sort((a, b) => b.createdAt - a.createdAt);
  return json({ shares: out });
}

const scheduleFrom = (b) => (["daily", "weekly", "monthly"].includes(b.indexSchedule) ? b.indexSchedule : null);

export async function createShare(request, env, ctx) {
  const b = await request.json().catch(() => ({}));
  const rawFolders = Array.isArray(b.folders) ? b.folders : String(b.folders || "").split(/[,\n]/);
  const folderIds = [...new Set(rawFolders.map(parseDriveFolderInput).filter(Boolean))].slice(0, 10);
  const result = await createShareRecord(env, ctx, request, { ...b, folderIds });
  if (result.error) return json({ error: result.error }, result.status || 400);
  return json({ ok: true, slug: result.share.slug, url: `/s/${result.share.slug}` });
}

const DAYS_OPEN = 14; // a new share that says nothing about its closing date

// The share itself, shared by the admin form and by drop creation (spec §7:
// "also create a share for this drop's folder"). Never throws for user
// input; returns {error, status} instead.
export async function createShareRecord(env, ctx, request, b) {
  const label = cleanText(b.label || "", 80);
  if (!label) return { error: "label is required" };
  const slug = slugify(b.slug) || randomSlug();
  if (await env.KV.get(`share:${slug}`)) return { error: `slug "${slug}" already exists`, status: 409 };
  const folderIds = (b.folderIds || []).slice(0, 10);
  if (!folderIds.length) return { error: "at least one Drive folder ID or URL is required" };

  const mode = b.mode === "redirect" ? "redirect" : "gallery";
  const roots = await describeRoots(env, folderIds, mode);
  if (roots.error) return roots;
  const expiresAt = expiryFrom("expiresAt" in b || "expiresDays" in b ? b : { expiresDays: DAYS_OPEN }); // null keeps it open
  if (Number.isNaN(expiresAt)) return { error: "the closing date has passed" };
  const share = {
    slug,
    label,
    mode,
    folderIds,
    folderNames: roots.names,
    albumIds: roots.albumIds,
    allowZip: b.allowZip !== false,
    showLocation: b.showLocation !== false,
    likes: b.likes !== false,
    ...(b.comments === true && { comments: true }), // missing means never offered, false means turned off
    emailOnFirst: b.emailOnFirst === true,
    indexSchedule: scheduleFrom(b),
    requireAuth: b.requireAuth !== false,
    disabled: false,
    permissionIds: {},
    ...(b.pin ? await makePinFields(b.pin) : { pinSalt: null, pinHash: null, pinAlgo: null }),
    createdAt: Date.now(),
    expiresAt,
    theme: normalizeTheme(b.theme),
  };

  if (mode === "redirect" && env.GOOGLE_CLIENT_ID) await grantMissing(env, share);

  await env.KV.put(`share:${slug}`, JSON.stringify(share));
  await env.KV.put(`sstats:${slug}`, JSON.stringify(normalizeShareStats()));
  const index = await getShareIndex(env);
  if (!index.includes(slug)) {
    index.push(slug);
    await env.KV.put("shares:index", JSON.stringify(index));
  }
  await logEvent(env, { type: "sharenew", slug, label }, request);
  // Spec §4: index on creation so the first visitor never pays the cold cost.
  if (mode === "gallery" && env.MEDIA_BUCKET && env.GOOGLE_CLIENT_ID) {
    const { job, started } = await planShareIndex(env, ctx, share, { trigger: "create" });
    if (started && job) ctx?.waitUntil?.(runShareIndexChunk(env, ctx, job.id, request, job));
  }
  return { share };
}

export async function patchShare(request, env, slug, ctx) {
  const share = await env.KV.get(`share:${slug}`, "json");
  if (!share) return json({ error: "share not found" }, 404);
  const b = await request.json().catch(() => ({}));
  const nextMode = "mode" in b ? (b.mode === "redirect" ? "redirect" : "gallery") : share.mode;
  let nextFolderIds = share.folderIds || [];
  let nextFolderNames = share.folderNames || [];
  let nextAlbumIds = share.albumIds || [];
  if ("folders" in b) {
    const rawFolders = Array.isArray(b.folders) ? b.folders : String(b.folders || "").split(/[,\n]/);
    nextFolderIds = [...new Set(rawFolders.map(parseDriveFolderInput).filter(Boolean))].slice(0, 10);
    if (!nextFolderIds.length) return json({ error: "at least one Drive folder is required" }, 400);
    const roots = await describeRoots(env, nextFolderIds, nextMode);
    if (roots.error) return json({ error: roots.error }, 400);
    nextFolderNames = roots.names;
    nextAlbumIds = roots.albumIds;
  }
  if (nextAlbumIds.length && nextMode === "redirect") return json({ error: "an album can only be shared as a gallery" }, 400);
  // Checked before anything below touches Drive.
  let expiresAt = "expiresDays" in b || "expiresAt" in b ? expiryFrom(b) : share.expiresAt;
  if (b.closeNow === true) expiresAt = closedNow();
  if (Number.isNaN(expiresAt)) return json({ error: "the closing date has passed" }, 400);
  const destinationChanged = nextMode !== share.mode || nextFolderIds.join(",") !== (share.folderIds || []).join(",");
  // Retire media URLs already handed out when a folder is taken away or the
  // PIN changes (see sigScope); guests who still qualify get fresh ones on
  // their next listing.
  if ((share.folderIds || []).some((id) => !nextFolderIds.includes(id)) || "pin" in b) share.tokenEpoch = (share.tokenEpoch || 0) + 1;
  share.mode = nextMode;
  share.folderIds = nextFolderIds;
  share.folderNames = nextFolderNames;
  share.albumIds = nextAlbumIds;
  if ("label" in b) share.label = cleanText(b.label, 80) || share.label;
  if ("pin" in b) {
    if (b.pin) Object.assign(share, await makePinFields(b.pin));
    else {
      share.pinSalt = null;
      share.pinHash = null;
      share.pinAlgo = null;
    }
  }
  for (const flag of ["allowZip", "showLocation", "likes", "emailOnFirst"]) if (flag in b) share[flag] = !!b[flag];
  if (b.comments || ("comments" in b && "comments" in share)) share.comments = !!b.comments; // guests of a share that never had them are not told "turned off"
  if ("requireAuth" in b) share.requireAuth = !!b.requireAuth;
  if ("theme" in b) share.theme = normalizeTheme({ ...share.theme, ...b.theme });
  Object.assign(share, arrangementFrom(b));
  share.expiresAt = expiresAt;
  if ("archived" in b) share.archived = !!b.archived;
  if ("indexSchedule" in b) share.indexSchedule = scheduleFrom(b);
  if ("disabled" in b) share.disabled = !!b.disabled;
  if (env.GOOGLE_CLIENT_ID) await matchDrive(env, share);
  await env.KV.put(`share:${slug}`, JSON.stringify(share));
  await logEvent(env, { type: "shareedit", slug, label: share.label }, request);
  // New folders need counts, covers and warm previews now, not at the nightly run.
  if (destinationChanged && share.mode === "gallery" && env.MEDIA_BUCKET && env.GOOGLE_CLIENT_ID) {
    const { job, started } = await planShareIndex(env, ctx, share, { trigger: "edit" });
    if (started && job) ctx?.waitUntil?.(runShareIndexChunk(env, ctx, job.id, request, job));
  }
  return json(adminShare(share, await env.KV.get(`sstats:${slug}`, "json")));
}

// Behind a redirect share is a folder that Drive opens for everybody with its address. It
// is open there only while the share is: paused, closed or archived takes it away.
async function matchDrive(env, share) {
  if (!isOpen(share)) return revokeSharePermissions(env, share);
  await grantMissing(env, share); // first: when Drive refuses, the edit is not saved and what was open must stay so
  const [kept, removed] = [true, false].map((want) => Object.fromEntries(grantsOf(share).filter(([id]) => share.folderIds.includes(id) === want)));
  await revokeSharePermissions(env, { slug: share.slug, permissionIds: removed });
  share.permissionIds = kept;
}

// Opens the folders that are not open yet, all or none: a share that is not saved must not
// leave a folder public that nobody knows of. True when there was one.
export async function grantMissing(env, share) {
  share.permissionIds ||= {};
  const missing = share.folderIds.filter((id) => !share.permissionIds[id]);
  const tried = await Promise.allSettled(missing.map((id) => driveGrantAnyoneReader(env, id)));
  const granted = Object.fromEntries(missing.map((id, i) => [id, tried[i].value]).filter(([, permission]) => permission));
  const failed = tried.find((t) => t.status === "rejected");
  if (failed) {
    await revokeSharePermissions(env, { slug: share.slug, permissionIds: granted });
    throw failed.reason;
  }
  Object.assign(share.permissionIds, granted);
  return missing.length > 0;
}

// Drive gives every "anyone" grant on a folder the same permission id, so a folder that
// another open share sends its guests to must stay open.
const grantsOf = (share) => Object.entries(share.permissionIds || {}).filter(([, id]) => id);
const isOpen = (share) => share.mode === "redirect" && shareState(share) === "active";
async function heldFolders(env, except = "") {
  const shares = await getAllShares(env);
  return new Set(shares.filter((s) => s.slug !== except && isOpen(s)).flatMap((s) => grantsOf(s).map(([id]) => id)));
}

// A revoke Drive did not confirm is kept here (folderId -> permissionId) and
// retried by the nightly cron, so a folder is never left public while the
// share says access is gone. Written only when a revoke fails.
const REVOKE_PENDING = "drive:revoke-pending";

export async function revokeSharePermissions(env, share) {
  if (!env.GOOGLE_CLIENT_ID) return;
  const granted = grantsOf(share);
  if (!granted.length) return;
  const held = await heldFolders(env, share.slug);
  const closed = await Promise.all(granted.map(([folderId, permId]) => held.has(folderId) || driveRevokePermission(env, folderId, permId)));
  const failed = Object.fromEntries(granted.filter((_, i) => !closed[i]));
  share.permissionIds = {};
  if (!Object.keys(failed).length) return;
  const pending = (await env.KV.get(REVOKE_PENDING, "json")) || {};
  await env.KV.put(REVOKE_PENDING, JSON.stringify({ ...pending, ...failed }));
  await appLog(env, null, { level: "error", area: "drive", message: `share ${share.slug}: Drive did not confirm revoking public access; retried nightly`, detail: failed });
}

export async function retryPendingRevokes(env, ctx) {
  const shares = await getAllShares(env);
  // The closing date passed and nobody came since, or it was archived before that took the access away.
  const late = shares.filter((s) => s.mode === "redirect" && !isOpen(s) && grantsOf(s).length);
  const pending = { ...(await env.KV.get(REVOKE_PENDING, "json")), ...Object.fromEntries(late.flatMap(grantsOf)) };
  if (!Object.keys(pending).length) return;
  if (late.length) {
    await env.KV.put(REVOKE_PENDING, JSON.stringify(pending)); // first: a crash here must not lose them
    await Promise.all(late.map(async ({ slug }) => {
      const share = await env.KV.get(`share:${slug}`, "json"); // as it is now: the owner may have edited or reopened it
      if (share && !isOpen(share)) await env.KV.put(`share:${slug}`, JSON.stringify({ ...share, permissionIds: {} }));
    }));
  }
  const held = await heldFolders(env);
  const left = {};
  for (const [folderId, permId] of Object.entries(pending)) {
    if (!held.has(folderId) && !(await driveRevokePermission(env, folderId, permId))) left[folderId] = permId;
  }
  await env.KV.put(REVOKE_PENDING, JSON.stringify(left));
  if (Object.keys(left).length) appLog(env, ctx, { level: "error", area: "drive", message: `${Object.keys(left).length} Drive folder(s) still public after a failed revoke`, detail: left });
}

export async function deleteShare(request, env, slug) {
  const share = await env.KV.get(`share:${slug}`, "json");
  if (share) await revokeSharePermissions(env, share);
  await env.KV.delete(`share:${slug}`);
  await env.KV.delete(`sstats:${slug}`);
  await dropComments(env, slug).catch((error) => console.warn("The comments of a deleted share are still stored.", error.message));
  await dropFavs(env, slug).catch((error) => console.warn("The picks of a deleted share are still stored.", error.message));
  const index = (await getShareIndex(env)).filter((s) => s !== slug);
  await env.KV.put("shares:index", JSON.stringify(index));
  await logEvent(env, { type: "sharedel", slug }, request);
  return json({ ok: true });
}
