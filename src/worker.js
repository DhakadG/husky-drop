// LostHusky's DropBox - receive huge trip files straight into Google Drive.
// File bytes never pass through this Worker. The Worker mints Google Drive
// resumable sessions, stores durable metadata in KV, and relays live progress
// through a Durable Object so progress does not burn KV writes.
//
// Modules:
//   util.js  - constants, pure helpers, normalizers
//   drive.js - Google Drive API calls
//   store.js - KV state, PIN gate/lockouts, events, notifications
//   live.js  - LiveTracker Durable Object (live WS, batched flushes, rollups)
//   drop-api.js  - public /api drop-link endpoints (sessions, progress, completions)
//   admin-api.js - /api/admin drop-link management, overview, cleanup
//   share*.js    - outbound Share Links (gallery + redirect modes)

import { libraryApi } from "./library.js";
import { readNightly } from "./library-index.js";
import { adminSettings, ownerPhoto, saveSettings } from "./settings.js";
import { photosCallback, photosConnect, photosDisconnect, photosStatus } from "./photos-auth.js";
import { photoDates } from "./photos-dates.js";
import { photoJobs, wakePhotoJobs } from "./photos-jobs.js";
import {
  SECURITY_HEADERS,
  cleanText,
  deviceIdFrom,
  clientIp,
  escapeHtml,
  getCookie,
  json,
  linkState,
  retryJson,
  timingSafeEqual,
} from "./util.js";
import { liveStub, logEvent, rateLimitRemote } from "./store.js";
import {
  getShareMeta,
  listShareFiles,
  logShareOpened,
  shareRedirect,
  shareSummary,
  shareTrack,
  verifySharePin,
} from "./share.js";
import { createShare, deleteShare, listShares, patchShare, retryPendingRevokes } from "./share-admin.js";
import { dedupeShareFolder, listShareIndexJobs, runShareIndexChunk, shareIndexGaps, shareIndexStatus } from "./share-index.js";
import { maybeCheckChanges, runDueShareIndex, sweepOrphans } from "./share-changes.js";
import { cancelPipelineRun, pipelinesOverview, reportShareThumbs, wakeRunners } from "./pipelines.js";
import { shareStats, startShareIndex } from "./share-stats.js";
import { searchShare } from "./share-search.js";
import { listPendingSharePreviews, listPendingShareThumbs, migratePreviewsToDrive, putSharePreview, putShareThumb, reportSharePreviews, shareThumbSource, startSharePreviews, sweepStaleTiers } from "./share-previews.js";
import { refreshShareDownload, shareDownload, shareFileInfo, shareMedia, shareThumbnail, shareWarm } from "./share-media.js";
import { createShareZipTicket, shareZipCancel, shareZipDownload, shareZipStatus } from "./share-zip.js";
import {
  adminAuthCallback,
  adminAuthLogin,
  adminCookie,
  adminLogout,
  authCallback,
  authLogin,
  authLogout,
  signedInAt,
  signOutEverywhere,
  verifyAdminSession,
} from "./auth.js";
import {
  getPublicLink,
  verifyPin,
  logOpened,
  logProgress,
  createSession,
  logComplete,
  logClientError,
  dropTrack,
  preflightFiles,
} from "./drop-api.js";
import {
  browseAdminDriveFolders,
  createAdminDriveFolder,
  mergeAdminDriveFolders,
  listLinks,
  createLink,
  patchLink,
  deleteLink,
  deleteLinks,
  listUploads,
  uploadSessions,
  trashUpload,
  linkDetail,
  adminOverview,
  adminTimeseries,
  adminEvents,
  driveThumbMeta,
  cleanupInactiveRecords,
  linkFolder,
} from "./admin-api.js";
import {
  cancelPreviewRun,
  deletePreview,
  listPendingPreviews,
  previewSource,
  previewsCoverage,
  previewsOverview,
  putPreview,
  reindexPreviews,
  reportPreviewRun,
  retryFailedPreviews,
  startPreviewRun,
} from "./previews.js";
import { imageSources, planImageJob, scanImages } from "./images.js";
import { convertImageJob, deleteImageRule, listImageRules, runDueRules, runImageRule, upsertImageRule } from "./images-rules.js";
import { adminLogs, appLog } from "./applog.js";
import { adminThumb, shareCover, shareDetail } from "./share-detail.js";
import { adminProfiles, faceImage, profileApi } from "./profiles.js";
import { shareFavs, sharePicks } from "./share-favs.js";
import { adminComments, moderateComment, shareComments } from "./share-comments.js";
import { adminForget } from "./forget.js";
import { adminMerge, adminPeople, adminPerson } from "./people.js";
import { sendDigests, unsubscribe } from "./share-digest.js";
import { adminBans, adminSessions, bannedRequest, blockedResponse, clientHello } from "./identity.js";
import { adminSuggestions, runIdentityStitch } from "./stitch.js";
import {
  controlImageJob,
  imageJobItems,
  imageSource,
  listImageJobs,
  nextImageBatch,
  putImageResult,
  reportImageBatch,
  undoImageJob,
} from "./images-run.js";

import { backupState } from "./backup.js";
import { watchJobs } from "./job-alerts.js";

export { LiveTracker } from "./live.js";

const PHOTOS_CRON = "10 8 * * *"; // just after midnight in California, when Google counts requests anew

export default {
  // Nightly cron (wrangler triggers.crons): recurring image-archive rules.
  async scheduled(event, env, ctx) {
    ctx.waitUntil(wakePhotoJobs(env).catch((e) => appLog(env, ctx, { level: "error", area: "photos", message: `waking the Google Photos job crashed: ${e.message}` })));
    if (event.cron === PHOTOS_CRON) return ctx.waitUntil(backupState(env, ctx).then(() => watchJobs(env, ctx))); // apart from the nightly work, which has many reads of its own
    ctx.waitUntil(runDueRules(env, ctx));
    ctx.waitUntil(runDueShareIndex(env, ctx).catch((e) => appLog(env, ctx, { level: "error", area: "share-index", message: `scheduled share-index crashed: ${e.message}` })));
    ctx.waitUntil(wakeRunners(env, ctx).catch((e) => appLog(env, ctx, { level: "error", area: "previews", message: `waking the runners crashed: ${e.message}` })).then(() => watchJobs(env, ctx)));
    ctx.waitUntil(retryPendingRevokes(env, ctx).catch((e) => appLog(env, ctx, { level: "error", area: "drive", message: `revoke retry crashed: ${e.message}` })));
    ctx.waitUntil(readNightly(env, ctx));
    ctx.waitUntil(sendDigests(env, ctx).catch((e) => appLog(env, ctx, { level: "error", area: "email", message: `album e-mails crashed: ${e.message}` })));
    ctx.waitUntil(runIdentityStitch(env, ctx).catch((e) => appLog(env, ctx, { level: "error", area: "people", message: `identity stitch crashed: ${e.message}` })));
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;
    try {
      if (p.startsWith("/api/")) return await api(request, env, url, ctx);
      const v3 = url.searchParams.get("ui") !== "2"; // ?ui=2 is the way back to the old pages
      if (p === "/") return servePage(env, url, v3 ? "/landing-v3.html" : "/index.html");
      if (p === "/privacy" || p === "/terms") return servePage(env, url, `${p}${v3 ? "-v3" : ""}.html`);
      if (p.startsWith("/d/") || p.startsWith("/s/")) {
        if (await bannedRequest(env, request)) return v3 ? withStatus(await servePage(env, url, "/state-v3.html"), 403) : blockedResponse(true);
        const page = `/${p.startsWith("/s/") ? "share" : "drop"}${v3 ? "-v3" : ""}.html`;
        return withDeviceId(request, await servePage(env, url, page));
      }
      if (p === "/admin" || p.startsWith("/admin/")) return servePage(env, url, v3 ? "/admin-v3.html" : "/admin.html");
      if (p === "/library" || p.startsWith("/library/")) return servePage(env, url, "/library-v3.html");
      const asset = await env.ASSETS.fetch(request);
      // A person at a wrong address gets the state page; scripts and images keep a bare 404.
      if (asset.status === 404 && (request.headers.get("accept") || "").includes("text/html")) return withStatus(await servePage(env, url, "/state-v3.html"), 404);
      return secureAsset(asset);
    } catch (err) {
      console.error(err.stack || err.message);
      return json({ error: err.message || "internal error" }, 500);
    }
  },
};

// First visit from a browser gets a random device id cookie (13 months).
// It is anonymous on its own; the admin's People view links it to the
// Google account the device signs in with later.
function withDeviceId(request, response) {
  if (deviceIdFrom(request)) return response;
  const did = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, "0")).join("");
  const out = new Response(response.body, response);
  out.headers.append("set-cookie", `hd_did=${did}; Path=/; Max-Age=${400 * 86400}; HttpOnly; Secure; SameSite=Lax`);
  return out;
}

const withStatus = (res, status) => new Response(res.body, { status, headers: res.headers });

// Search engines may list these; links, albums and the admin pages stay out.
const PUBLIC_PAGE = /^\/(index|landing-v3|privacy|privacy-v3|terms|terms-v3)\.html$/;

async function servePage(env, url, assetPath) {
  const listed = PUBLIC_PAGE.test(assetPath);
  const res = await env.ASSETS.fetch(new Request(url.origin + assetPath));
  const type = res.headers.get("content-type") || "";
  if (type.includes("text/html") && (env.CF_BEACON_TOKEN || env.CLARITY_PROJECT_ID)) {
    let html = await res.text();
    const scripts = [];
    if (env.CF_BEACON_TOKEN) {
      // Inject the Cloudflare Web Analytics beacon only when a token is
      // configured, keeping pages dependency-free otherwise.
      scripts.push(`<script defer src="https://static.cloudflareinsights.com/beacon.min.js" data-cf-beacon='{"token":"${escapeHtml(env.CF_BEACON_TOKEN)}"}'></script>`);
    }
    // The Clarity bootstrap is inline (not src=), so a strict CSP blocks it
    // outright unless the script carries a nonce - host-allowlisting
    // clarity.ms in script-src only covers the *fetched* tag it creates.
    let scriptNonce = "";
    if (env.CLARITY_PROJECT_ID) {
      scriptNonce = crypto.randomUUID();
      scripts.push(`<script nonce="${scriptNonce}">(function(c,l,a,r,i,t,y){c[a]=c[a]||function(){(c[a].q=c[a].q||[]).push(arguments)};t=l.createElement(r);t.async=1;t.src="https://www.clarity.ms/tag/"+i;y=l.getElementsByTagName(r)[0];y.parentNode.insertBefore(t,y)})(window,document,"clarity","script","${escapeHtml(env.CLARITY_PROJECT_ID)}");</script>`);
    }
    const injection = scripts.join("");
    html = html.includes("</body>") ? html.replace("</body>", `${injection}</body>`) : html + injection;
    return secureAsset(new Response(html, { status: res.status, headers: { "content-type": type } }), scriptNonce, listed);
  }
  return secureAsset(res, "", listed);
}

function secureAsset(response, scriptNonce, listed = true) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) headers.set(key, value);
  if (scriptNonce) {
    headers.set(
      "content-security-policy",
      SECURITY_HEADERS["content-security-policy"].replace("script-src 'self'", `script-src 'self' 'nonce-${scriptNonce}'`),
    );
  }
  if (!listed) headers.set("x-robots-tag", "noindex, nofollow");
  headers.set("cache-control", "no-store");
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function api(request, env, url, ctx) {
  const p = url.pathname;
  const m = request.method;

  if (m === "GET" && p.startsWith("/api/live/upload/")) {
    return openUploadLiveSocket(request, env, p.slice("/api/live/upload/".length));
  }
  if (m === "GET" && p === "/api/admin/live") return openAdminLiveSocket(request, env);
  if (m === "GET" && p === "/api/admin/previews/ws") return openTranscoderLiveSocket(request, env, url);

  if (m === "POST" && p === "/api/hello") return clientHello(request, env, ctx);
  // Banned accounts/devices get no session, listing or download.
  if (/^\/api\/(session|verify|link\/|share\/(meta|verify|list|search|favs|comments|summary|stats|dl|zip|media|redirect|file-info|refresh-dl))|^\/api\/(preflight|profile)$/.test(p) && (await bannedRequest(env, request))) return blockedResponse(false);
  if (m === "GET" && p.startsWith("/api/link/")) {
    return getPublicLink(request, env, p.slice("/api/link/".length));
  }
  if (m === "POST" && p === "/api/verify") return verifyPin(request, env);
  if (m === "POST" && p === "/api/opened") return logOpened(request, env, ctx);
  if (m === "POST" && p === "/api/progress") return logProgress(request, env, ctx);
  if (m === "POST" && p === "/api/session") return createSession(request, env);
  if (m === "POST" && p === "/api/preflight") return preflightFiles(request, env);
  if (m === "POST" && p === "/api/complete") return logComplete(request, env);
  if (m === "POST" && p === "/api/client-error") return logClientError(request, env);
  if (m === "POST" && p === "/api/drop/track") return dropTrack(request, env, ctx);

  if ((m === "GET" || m === "PUT") && p === "/api/profile") return profileApi(request, env);
  if (p === "/api/unsubscribe") return m === "POST" ? unsubscribe(env, url) : servePage(env, url, "/unsubscribe-v3.html");
  if (m === "GET" && p.startsWith("/api/face/")) return faceImage(env, url);
  if (m === "GET" && p === "/api/owner/photo") return ownerPhoto(env, url);

  // Public share-link endpoints (gallery + redirect modes).
  if (m === "GET" && p.startsWith("/api/share/meta/")) {
    return getShareMeta(request, env, p.slice("/api/share/meta/".length));
  }
  if (m === "POST" && p === "/api/share/verify") return verifySharePin(request, env);
  if (m === "POST" && p === "/api/share/opened") return logShareOpened(request, env);
  if (m === "POST" && p === "/api/share/track") return shareTrack(request, env);
  if (m === "POST" && p === "/api/share/list") return listShareFiles(request, env, ctx);
  if (m === "POST" && p === "/api/share/summary") return shareSummary(request, env);
  if (m === "POST" && p === "/api/share/search") return searchShare(request, env);
  if (m === "POST" && p === "/api/share/favs") return shareFavs(request, env);
  if (m === "POST" && p === "/api/share/comments") return shareComments(request, env);
  if (m === "POST" && p === "/api/share/stats") return shareStats(request, env);
  if (m === "POST" && p === "/api/share/refresh-dl") return refreshShareDownload(request, env);
  if (m === "POST" && p === "/api/share/file-info") return shareFileInfo(request, env);
  if (m === "POST" && p === "/api/share/warm") return shareWarm(request, env, ctx);
  if (m === "POST" && p === "/api/share/zip-ticket") return createShareZipTicket(request, env);
  if (m === "POST" && p === "/api/share/redirect") return shareRedirect(request, env);
  if (m === "GET" && p.startsWith("/api/share/media/")) {
    const parts = p.slice("/api/share/media/".length).split("/");
    if (parts.length !== 5) return json({ error: "invalid media path" }, 400);
    return shareMedia(request, env, ctx, parts);
  }
  if (m === "GET" && p.startsWith("/api/share/thumb/")) {
    const parts = p.slice("/api/share/thumb/".length).split("/");
    if (parts.length !== 2) return json({ error: "invalid thumbnail path" }, 400);
    return shareThumbnail(request, env, parts[0], parts[1], ctx);
  }
  if ((m === "GET" || m === "HEAD") && p.startsWith("/api/share/dl/")) {
    return shareDownload(request, env, p.slice("/api/share/dl/".length), ctx);
  }
  if (m === "GET" && p.startsWith("/api/share/zip/")) {
    return shareZipDownload(request, env, p.slice("/api/share/zip/".length), ctx);
  }
  if (m === "GET" && p.startsWith("/api/share/zip-status/")) return shareZipStatus(env, p.slice("/api/share/zip-status/".length));
  if (m === "POST" && p.startsWith("/api/share/zip-cancel/")) return shareZipCancel(env, p.slice("/api/share/zip-cancel/".length));

  // Google sign-in used only to attribute /s/ share-link viewing sessions.
  if (m === "GET" && p === "/api/auth/login") return authLogin(request, env, url);
  if (m === "GET" && p === "/api/auth/callback") return authCallback(request, env, url);
  if (m === "POST" && p === "/api/auth/logout") return authLogout();

  if (m === "GET" && p === "/api/admin/auth/login") return adminAuthLogin(request, env, url);
  if (m === "GET" && p === "/api/admin/auth/callback") return (await photosCallback(env, url)) || adminAuthCallback(request, env, url);
  if (m === "POST" && p === "/api/admin/login") return adminLogin(request, env);
  if (m === "POST" && p === "/api/admin/logout") return adminLogout();

  if (p.startsWith("/api/library/")) {
    if (!(await isAdmin(request, env))) return json({ error: "unauthorized" }, 401);
    return sameOriginOk(request, url) ? libraryApi(request, env, ctx, url) : json({ error: "bad origin" }, 403);
  }

  if (p.startsWith("/api/admin/")) {
    if (!(await isAdmin(request, env))) return json({ error: "unauthorized" }, 401);
    if (!sameOriginOk(request, url)) return json({ error: "bad origin" }, 403);
    if (m === "GET" && p === "/api/admin/me") return json({ ok: true });
    if (m === "POST" && p === "/api/admin/sign-out-everywhere") return signOutEverywhere(env);
    if (m === "GET" && p === "/api/admin/logs") return adminLogs(env, url);
    if (m === "GET" && p === "/api/admin/settings") return adminSettings(env);
    if (m === "PUT" && p === "/api/admin/settings") return saveSettings(request, env);
    if (m === "GET" && p === "/api/admin/photos") return photosStatus(env);
    if (m === "DELETE" && p === "/api/admin/photos") return photosDisconnect(env);
    if (m === "GET" && p === "/api/admin/photos/connect") return photosConnect(env, url);
    if (["GET", "POST"].includes(m) && /^\/api\/admin\/photos\/jobs(\/|$)/.test(p)) return photoJobs(request, env, ctx, p.split("/").slice(5));
    if (/^\/api\/admin\/photos\/dates(\/|$)/.test(p)) return photoDates(request, env, ctx, p.split("/").slice(5));
    if (m === "GET" && p === "/api/admin/people") return adminPeople(env, url);
    if (m === "POST" && p === "/api/admin/people/merge") return adminMerge(request, env);
    if (m === "POST" && p === "/api/admin/people/forget") return adminForget(request, env);
    if (p === "/api/admin/people/suggestions") return adminSuggestions(request, env, ctx);
    if (m === "GET" && p === "/api/admin/sessions") return adminSessions(env, url);
    if (m === "GET" && p === "/api/admin/profiles") return adminProfiles(env);
    if (p === "/api/admin/bans") return adminBans(request, env);
    if (m === "GET" && p.startsWith("/api/admin/people/")) return adminPerson(env, decodeURIComponent(p.slice("/api/admin/people/".length)));
    if (m === "GET" && p === "/api/admin/overview") return adminOverview(env);
    if (m === "POST" && p === "/api/admin/maintenance/cleanup") return cleanupInactiveRecords(request, env);
    if (m === "GET" && p === "/api/admin/timeseries") return adminTimeseries(env, url);
    if (m === "GET" && p === "/api/admin/links") return listLinks(env);
    if (m === "POST" && p === "/api/admin/links") return createLink(request, env, ctx);
    if (m === "POST" && p === "/api/admin/live/close") return closeLiveSession(request, env);
    if (m === "GET" && p === "/api/admin/events") return adminEvents(env, url);
    if (m === "GET" && p === "/api/admin/shares") return listShares(env);
    if (m === "POST" && p === "/api/admin/shares") return createShare(request, env, ctx);
    if (p.startsWith("/api/admin/share-index/")) {
      const seg = p.slice("/api/admin/share-index/".length).split("/");
      if (m === "GET" && seg[0] === "jobs" && !seg[1]) return listShareIndexJobs(env);
      if (m === "POST" && seg[0] === "jobs" && seg[1] && seg[2] === "continue") return json({ ok: true, job: await runShareIndexChunk(env, ctx, cleanText(seg[1], 60), request, (await request.json().catch(() => null))?.job) });
      if (m === "POST" && seg[0] === "run") return startShareIndex(request, env, ctx);
      if (m === "GET" && seg[0] === "status" && seg[1]) return json(await shareIndexStatus(env, cleanText(seg[1], 60)));
      if (m === "GET" && seg[0] === "gaps" && seg[1]) return json(await shareIndexGaps(env, cleanText(seg[1], 60)));
      if (m === "POST" && seg[0] === "dedupe") {
        const b = await request.json().catch(() => ({}));
        const out = await dedupeShareFolder(env, ctx, request, { slug: cleanText(b.slug || "", 60), folder: cleanText(b.folder || "", 300), dryRun: b.dryRun !== false, limit: Math.max(1, Math.min(500, Number(b.limit) || 200)) });
        return json(out, out.error ? out.status || 400 : 200);
      }
      if (m === "POST" && seg[0] === "check-changes") return json(await maybeCheckChanges(env, ctx, request, { force: true }));
      if (m === "GET" && seg[0] === "previews" && seg[1] === "pending") return listPendingSharePreviews(request, env);
      if (m === "POST" && seg[0] === "previews" && seg[1] === "run") return startSharePreviews(request, env);
      if (m === "PUT" && seg[0] === "preview" && seg[1]) return putSharePreview(request, env, seg[1]);
      if (m === "GET" && seg[0] === "thumbs" && seg[1] === "pending") return listPendingShareThumbs(request, env);
      if (m === "GET" && seg[0] === "thumb-source" && seg[3]) return shareThumbSource(request, env, seg.slice(1, 4));
      if (m === "PUT" && seg[0] === "thumb" && seg[3]) return putShareThumb(request, env, seg.slice(1, 4));
      if (m === "POST" && seg[0] === "preview-report") return reportSharePreviews(request, env, ctx);
      if (m === "POST" && seg[0] === "migrate-previews") return migratePreviewsToDrive(request, env);
      if (m === "POST" && seg[0] === "sweep-stale-tiers") return sweepStaleTiers(request, env);
    }
    if (m === "POST" && p === "/api/admin/media/orphans") return sweepOrphans(request, env);
    if (m === "GET" && p === "/api/admin/pipelines") return pipelinesOverview(env);
    if (m === "POST" && p === "/api/admin/pipelines/cancel") return cancelPipelineRun(request, env);
    if (m === "POST" && p === "/api/admin/share-index/thumbs-report") return reportShareThumbs(request, env);
    if (m === "GET" && p.startsWith("/api/admin/media/")) return adminThumb(request, env, ctx, p.slice("/api/admin/media/".length).split("/"));
    if (m === "GET" && p.startsWith("/api/admin/shares/")) {
      const [slug, part] = p.slice("/api/admin/shares/".length).split("/");
      if (part === "picks") return sharePicks(env, slug);
      if (part === "comments") return adminComments(env, slug);
      return part === "cover" ? shareCover(env, slug) : shareDetail(env, slug);
    }
    if (m === "POST" && /^\/api\/admin\/shares\/[^/]+\/comments$/.test(p)) return moderateComment(request, env, p.split("/")[4]);
    if (m === "PATCH" && p.startsWith("/api/admin/shares/")) {
      return patchShare(request, env, p.slice("/api/admin/shares/".length), ctx);
    }
    if (m === "DELETE" && p.startsWith("/api/admin/shares/")) {
      return deleteShare(request, env, p.slice("/api/admin/shares/".length));
    }
    if (m === "GET" && p.startsWith("/api/admin/link/")) {
      return linkDetail(env, p.slice("/api/admin/link/".length), url);
    }
    if (m === "POST" && p.startsWith("/api/admin/links/") && p.endsWith("/folder")) {
      return linkFolder(env, p.slice("/api/admin/links/".length, -"/folder".length));
    }
    if (m === "PATCH" && p.startsWith("/api/admin/links/")) {
      return patchLink(request, env, p.slice("/api/admin/links/".length));
    }
    if (m === "DELETE" && p === "/api/admin/links") return deleteLinks(request, env);
    if (m === "DELETE" && p.startsWith("/api/admin/links/")) {
      return deleteLink(request, env, p.slice("/api/admin/links/".length));
    }
    if (p.startsWith("/api/admin/previews/")) {
      const rest = p.slice("/api/admin/previews/".length);
      if (m === "GET" && rest === "pending") return listPendingPreviews(request, env);
      if (m === "GET" && rest === "overview") return previewsOverview(request, env);
      if (m === "GET" && rest === "coverage") return previewsCoverage(request, env);
      if (m === "POST" && rest === "report") return reportPreviewRun(request, env, ctx);
      if (m === "POST" && rest === "run") return startPreviewRun(request, env);
      if (m === "POST" && rest === "cancel") return cancelPreviewRun(request, env);
      if (m === "POST" && rest === "retry") return retryFailedPreviews(request, env);
      if (m === "POST" && rest === "reindex") return reindexPreviews(request, env);
      if (m === "GET" && rest.startsWith("source/")) return previewSource(request, env, rest.slice(7));
      if (m === "PUT" && rest) return putPreview(request, env, rest);
      if (m === "DELETE" && rest) return deletePreview(env, rest);
    }
    if (p.startsWith("/api/admin/images/")) {
      const seg = p.slice("/api/admin/images/".length).split("/");
      if (m === "POST" && seg[0] === "plan") return planImageJob(request, env);
      if (m === "POST" && seg[0] === "scan") return scanImages(request, env);
      if (m === "GET" && seg[0] === "sources") return imageSources(env);
      if (m === "GET" && seg[0] === "rules" && !seg[1]) return listImageRules(env);
      if (m === "POST" && seg[0] === "rules" && !seg[1]) return upsertImageRule(request, env, ctx);
      if (m === "DELETE" && seg[0] === "rules" && seg[1]) return deleteImageRule(env, ctx, cleanText(seg[1], 40));
      if (m === "POST" && seg[0] === "rules" && seg[1] && seg[2] === "run") return runImageRule(env, ctx, cleanText(seg[1], 40));
      if (m === "GET" && seg[0] === "jobs" && !seg[1]) return listImageJobs(env);
      if (m === "GET" && seg[0] === "source" && seg[1]) return imageSource(request, env, seg[1]);
      if (seg[0] === "jobs" && seg[1]) {
        const jobId = cleanText(seg[1], 40);
        if (m === "GET" && seg[2] === "next") return nextImageBatch(request, env, jobId);
        if (m === "GET" && seg[2] === "items") return imageJobItems(env, jobId);
        if (m === "POST" && seg[2] === "report") return reportImageBatch(request, env, ctx, jobId);
        if (m === "PUT" && seg[2] === "file" && seg[3]) return putImageResult(request, env, ctx, jobId, seg[3]);
        if (m === "POST" && ["start", "pause", "resume", "cancel"].includes(seg[2])) return controlImageJob(request, env, ctx, jobId, seg[2]);
        if (m === "POST" && seg[2] === "undo") return undoImageJob(env, ctx, jobId);
        if (m === "POST" && seg[2] === "convert") return convertImageJob(env, ctx, jobId, cleanText((await request.json().catch(() => ({}))).to || "", 10));
      }
    }
    if (m === "DELETE" && p.startsWith("/api/admin/uploads/")) {
      const [uploadSlug, fileId] = p.slice("/api/admin/uploads/".length).split("/");
      return trashUpload(request, env, uploadSlug, fileId || "");
    }
    if (m === "GET" && p.startsWith("/api/admin/upload-sessions/")) return uploadSessions(env, p.slice("/api/admin/upload-sessions/".length), url);
    if (m === "GET" && p.startsWith("/api/admin/uploads/")) {
      return listUploads(env, p.slice("/api/admin/uploads/".length), url);
    }
    if (m === "GET" && p.startsWith("/api/admin/thumb/")) {
      return driveThumbMeta(env, p.slice("/api/admin/thumb/".length));
    }
    if (m === "GET" && p === "/api/admin/drive/folders") return browseAdminDriveFolders(env, url);
    if (m === "POST" && p === "/api/admin/drive/folders") return createAdminDriveFolder(request, env);
    if (m === "POST" && p === "/api/admin/drive/merge-folders") return mergeAdminDriveFolders(request, env);
  }
  return json({ error: "not found" }, 404);
}

// ---- Admin auth: bearer token (scripts/tests) or HMAC session cookie ----

function sameOriginOk(request, url) {
  const origin = request.headers.get("origin");
  if (!origin) return true; // same-origin GET/fetch without Origin header
  return origin === url.origin;
}

async function isAdmin(request, env) {
  if (!env.ADMIN_TOKEN) return false;
  const h = request.headers.get("authorization") || "";
  if (h && timingSafeEqual(h, `Bearer ${env.ADMIN_TOKEN}`)) return true;
  const cookie = getCookie(request, "hd_admin");
  if (!cookie) return false;
  return verifyAdminSession(env, cookie);
}

async function adminLogin(request, env) {
  const rl = await rateLimitRemote(env, `login:${clientIp(request)}`, 5, 15 * 60);
  if (!rl.allowed) return retryJson("too many login attempts", rl.retryAfter);
  const body = await request.json().catch(() => ({}));
  const token = String(body.token || "");
  if (!env.ADMIN_TOKEN || !timingSafeEqual(token, env.ADMIN_TOKEN)) {
    await logEvent(env, { type: "lock", message: "admin login failed" }, request);
    return json({ error: "wrong token" }, 403);
  }
  return json({ ok: true }, 200, { "set-cookie": await adminCookie(env, body.shared === true) });
}

// ---- Live sockets ----

async function openUploadLiveSocket(request, env, slug) {
  if (request.headers.get("upgrade") !== "websocket") {
    return json({ error: "expected websocket" }, 426);
  }
  const link = await env.KV.get(`link:${slug}`, "json");
  if (!link || linkState(link) !== "active") return json({ error: "link unavailable" }, 404);
  const req = new Request(`https://live.internal/ws?role=upload&slug=${encodeURIComponent(slug)}`, request);
  return liveStub(env).fetch(req);
}

async function openAdminLiveSocket(request, env) {
  // Cookie-authenticated: the browser sends hd_admin on same-origin WS
  // upgrades, so the token never appears in a URL anymore.
  if (!(await isAdmin(request, env))) return json({ error: "unauthorized" }, 401);
  const cookie = getCookie(request, "hd_admin");
  const req = new Request(`https://live.internal/ws?role=admin&at=${cookie ? signedInAt(cookie) : Date.now()}`, request);
  return liveStub(env).fetch(req);
}

async function openTranscoderLiveSocket(request, env, url) {
  if (request.headers.get("upgrade") !== "websocket") {
    return json({ error: "expected websocket" }, 426);
  }
  const qToken = url.searchParams.get("token") || "";
  const authHeader = request.headers.get("authorization") || "";
  const tokenValid = (env.ADMIN_TOKEN && qToken && timingSafeEqual(qToken, env.ADMIN_TOKEN)) ||
                     (env.ADMIN_TOKEN && authHeader && timingSafeEqual(authHeader, `Bearer ${env.ADMIN_TOKEN}`));
  if (!tokenValid) return json({ error: "unauthorized" }, 401); // runners only: a cookie here would outlive "Sign out everywhere"
  const req = new Request("https://live.internal/ws?role=transcoder", request);
  return liveStub(env).fetch(req);
}

async function closeLiveSession(request, env) {
  const body = await request.json().catch(() => ({}));
  const id = cleanText(body.id || "", 100);
  const slug = cleanText(body.slug || "", 60);
  if (!id && !slug) return json({ error: "id or slug required" }, 400);
  const res = await liveStub(env).fetch("https://live.internal/close", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ id, slug }),
  });
  const result = await res.json().catch(() => ({ ok: false, closed: 0 }));
  if (result.closed) await logEvent(env, { type: "livedismiss", slug, message: id }, request);
  return json(result);
}
