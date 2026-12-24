// Google OAuth "viewer identity" for share links: a lightweight sign-in used
// only to attribute browsing/download activity on /s/ links to a real person
// (name + email), independent of the existing admin-token auth and the
// existing Google Drive service-account OAuth used by drive.js. Reuses the
// same GOOGLE_CLIENT_ID/SECRET already configured for Drive, so the only
// manual step is adding the callback URL as an authorized redirect URI in
// the Google Cloud Console for that OAuth client.
//
// This is a personal/private tool: the only scopes requested are the
// non-sensitive "openid email profile", which does not require Google's
// verification review, and viewer identity is used solely so the owner can
// see who viewed/downloaded what in their own admin dashboard.

import { ADMIN_SESSION_TTL, b64url, b64urlDecode, cleanText, getCookie, json, safeUrl, timingSafeEqual } from "./util.js";
import { syncProfile } from "./profiles.js";
import { liveStub } from "./store.js";

const VIEWER_COOKIE = "hd_viewer";
const VIEWER_TTL = 30 * 86400; // seconds a signed-in viewer session lives
const STATE_TTL = 10 * 60; // seconds an OAuth state token is valid

// Every HMAC key derives from a deployment secret. A guessable fallback
// ("dev", "undefined") would let anyone who has read this file mint viewer
// and admin cookies, so a missing secret fails loud instead of degrading.
export function requireSecret(env, name) {
  if (!env[name]) throw new Error(`${name} must be set - refusing to sign with a default key`);
  return env[name];
}

async function hmacKey(material) {
  const seed = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(material));
  return crypto.subtle.importKey("raw", seed, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
}

// Same derivation as before so existing viewer cookies keep verifying.
function authSigningKey(env) {
  return hmacKey(env.SHARE_SIGNING_KEY || `${requireSecret(env, "ADMIN_TOKEN")}:hd-viewer-v1`);
}

export async function signPayload(env, obj) {
  const body = b64url(new TextEncoder().encode(JSON.stringify(obj)));
  const key = await authSigningKey(env);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  return `${body}.${b64url(new Uint8Array(mac))}`;
}

// A stable name for `text` that nobody can compute without the secret.
export async function signedId(env, text) {
  const mac = await crypto.subtle.sign("HMAC", await authSigningKey(env), new TextEncoder().encode(text));
  return b64url(new Uint8Array(mac)).slice(0, 32);
}

export async function viewerCookie(env, { email, name, picture }) {
  const value = await signPayload(env, { e: email, n: name, p: picture, exp: Date.now() + VIEWER_TTL * 1000 });
  return `${VIEWER_COOKIE}=${value}; Path=/; Max-Age=${VIEWER_TTL}; HttpOnly; Secure; SameSite=Lax`;
}

export async function verifyPayload(env, token) {
  const dot = String(token || "").indexOf(".");
  if (dot < 1) return null;
  const body = token.slice(0, dot);
  const key = await authSigningKey(env);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(body));
  if (!timingSafeEqual(token.slice(dot + 1), b64url(new Uint8Array(mac)))) return null;
  try {
    return JSON.parse(new TextDecoder().decode(b64urlDecode(body)));
  } catch {
    return null;
  }
}

// ---- Login / callback ----

// Shared 2-step Google OAuth code exchange: authorization code -> id_token ->
// verified tokeninfo. Both the viewer flow (authCallback) and the admin flow
// (adminAuthCallback) need identical steps here, only what happens with the
// resulting email differs.
// `grant` holds the tokens: only photos-auth.js reads it.
export async function exchangeGoogleCode(env, code, redirectUri) {
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
    }),
  });
  if (!tokenRes.ok) {
    console.error("google token exchange failed", tokenRes.status, (await tokenRes.text()).slice(0, 200));
    return null;
  }
  const tokenData = await tokenRes.json();
  if (!tokenData.id_token) return null;

  // ponytail: tokeninfo is rate-limited and meant for low volume; swap for
  // local JWKS verification if sign-ins ever exceed a handful a day.
  const infoRes = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokenData.id_token)}`);
  if (!infoRes.ok) {
    console.error("google tokeninfo failed", infoRes.status, (await infoRes.text()).slice(0, 200));
    return null;
  }
  const info = await infoRes.json();
  // tokeninfo returns email_verified as the string "true"; the email is the
  // whole admin allow-list, so an unverified address is never trusted.
  if (info.aud !== env.GOOGLE_CLIENT_ID || !info.email || String(info.email_verified) !== "true") return null;
  return { ...info, grant: tokenData };
}

export function googleAuthRedirect(env, redirectUri, state, extra = {}) {
  const p = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    prompt: "select_account",
    access_type: "online",
    state,
    ...extra,
  });
  return Response.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${p.toString()}`, 302);
}

export async function authLogin(request, env, url) {
  if (!env.GOOGLE_CLIENT_ID) return json({ error: "Google sign-in is not configured" }, 503);
  const slug = cleanText(url.searchParams.get("slug") || "", 60);
  const kind = url.searchParams.get("kind") === "drop" ? "drop" : "share";
  const state = await signPayload(env, { slug, kind, exp: Math.floor(Date.now() / 1000) + STATE_TTL });
  return googleAuthRedirect(env, `${url.origin}/api/auth/callback`, state);
}

export async function authCallback(request, env, url) {
  const stateToken = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  const stateData = await verifyPayload(env, stateToken);
  if (!stateData || stateData.exp < Math.floor(Date.now() / 1000)) {
    return redirectWithError(url, "", "sign-in expired, please try again");
  }
  const slug = cleanText(stateData.slug || "", 60);
  const kind = stateData.kind === "drop" ? "drop" : "share";
  if (!code) return redirectWithError(url, slug, "sign-in was cancelled", kind);

  try {
    const info = await exchangeGoogleCode(env, code, `${url.origin}/api/auth/callback`);
    if (!info) return redirectWithError(url, slug, "Google sign-in failed", kind);

    const viewer = { email: cleanText(info.email, 160), name: cleanText(info.name || info.email.split("@")[0], 100), picture: safeUrl(info.picture) };
    // A name the guest chose here wins over Google's. Without storage they still get in.
    const own = await syncProfile(env, viewer).catch((error) => console.error("The profile was not read.", error.message));
    return new Response(null, {
      status: 302,
      headers: {
        location: slug ? `/${kind === "drop" ? "d" : "s"}/${encodeURIComponent(slug)}` : "/",
        "set-cookie": await viewerCookie(env, { ...viewer, name: own?.profile.name || viewer.name }),
      },
    });
  } catch (err) {
    console.error("auth callback failed", err.message);
    return redirectWithError(url, slug, "sign-in failed, please try again", kind);
  }
}

function redirectWithError(url, slug, message, kind = "share") {
  const dest = slug ? `/${kind === "drop" ? "d" : "s"}/${encodeURIComponent(slug)}` : "/";
  const q = new URLSearchParams({ signinError: message });
  return Response.redirect(`${url.origin}${dest}?${q.toString()}`, 302);
}

export function authLogout() {
  return json(
    { ok: true },
    200,
    { "set-cookie": `${VIEWER_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax` }
  );
}

// ---- Admin session + Google OAuth ----

function adminSessionKey(env) {
  return hmacKey(`${requireSecret(env, "ADMIN_TOKEN")}:hd-admin-session-v1`);
}

function adminGoogleConfigured(env) {
  // ADMIN_TOKEN is the admin session signing secret, so Google-only admin
  // sign-in still depends on it.
  return !!(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.ADMIN_EMAIL && env.ADMIN_TOKEN);
}

// On a shared device the cookie goes when the browser closes, and after 12 hours at the latest.
export async function adminCookie(env, shared) {
  const ttl = shared ? 12 * 3600 : ADMIN_SESSION_TTL;
  return `hd_admin=${await mintAdminSession(env, ttl)}; Path=/;${shared ? "" : ` Max-Age=${ttl};`} HttpOnly; Secure; SameSite=Strict`;
}

// Where to go after the sign-in: only pages of the owner, never another site.
export function ownerPage(path) {
  const text = String(path || "");
  const url = text.startsWith("/") && text.length < 3000 && URL.canParse(text, "https://here.invalid") ? new URL(text, "https://here.invalid") : null; // ".." goes before the check
  return url?.host === "here.invalid" && /^\/(admin|library)(?=\/|$)/.test(url.pathname) && !url.pathname.includes("//") ? url.pathname + url.search + url.hash : "";
}

export async function mintAdminSession(env, ttl = ADMIN_SESSION_TTL) {
  const body = `${Math.floor(Date.now() / 1000) + ttl}.${Date.now()}`;
  const mac = await crypto.subtle.sign("HMAC", await adminSessionKey(env), new TextEncoder().encode(body));
  return `${body}.${b64url(new Uint8Array(mac))}`;
}

export async function verifyAdminSession(env, value) {
  const dot = String(value || "").lastIndexOf(".");
  if (dot < 1) return false;
  const body = value.slice(0, dot);
  const exp = Number(body.split(".")[0]);
  if (!Number.isFinite(exp) || exp * 1000 < Date.now()) return false;
  const mac = await crypto.subtle.sign("HMAC", await adminSessionKey(env), new TextEncoder().encode(body));
  return timingSafeEqual(value.slice(dot + 1), b64url(new Uint8Array(mac))) && signedInAt(value) >= (await signedOutAt(env));
}

// <ends, s>.<signed in, ms>.<signature>. One from before there was a sign-in time counts as the oldest.
export const signedInAt = (value) => {
  const parts = String(value || "").split(".");
  return parts.length === 3 ? Number(parts[1]) : 0;
};

// Sign out everywhere: what was signed in before this moment counts no more.
const OUT_KEY = "signout:admin";
const OUT_FRESH = 30_000; // every picture of the library asks
let out = { since: 0, readAt: -OUT_FRESH };

// A read that fails throws: nobody gets in, and nobody is told that they are signed out.
async function signedOutAt(env) {
  if (Date.now() - out.readAt >= OUT_FRESH) {
    const since = Number(await env.KV.get(OUT_KEY)) || 0;
    out = { since: Math.max(since, out.since), readAt: Date.now() }; // KV can still have the older one
  }
  return out.since;
}

// POST /api/admin/sign-out-everywhere
export async function signOutEverywhere(env) {
  const since = Date.now();
  const live = await liveStub(env).fetch("https://live.internal/admin-out", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ since }) });
  if (!live.ok) throw new Error("the live connections did not close");
  await env.KV.put(OUT_KEY, String(since)); // last: this cookie must still count when the owner has to press again
  out = { since, readAt: since };
  return adminLogout();
}

export function adminLogout() {
  return json({ ok: true }, 200, { "set-cookie": "hd_admin=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Strict" });
}

export async function adminAuthLogin(request, env, url) {
  if (!adminGoogleConfigured(env)) return json({ error: "Admin Google sign-in is not configured" }, 503);
  const old = url.searchParams.get("ui") === "2"; // a flag, never a return address
  const state = await signPayload(env, { purpose: "admin", exp: Math.floor(Date.now() / 1000) + STATE_TTL, ...(old ? { ui: 2 } : {}), next: ownerPage(url.searchParams.get("next")), shared: url.searchParams.get("shared") === "1" });
  return googleAuthRedirect(env, `${url.origin}/api/admin/auth/callback`, state);
}

export async function adminAuthCallback(request, env, url) {
  const stateToken = url.searchParams.get("state") || "";
  const code = url.searchParams.get("code") || "";
  const stateData = await verifyPayload(env, stateToken);
  if (!stateData || stateData.purpose !== "admin" || stateData.exp < Math.floor(Date.now() / 1000)) {
    return redirectAdminWithError(url, "sign-in expired, please try again", stateData);
  }
  if (!code) return redirectAdminWithError(url, "sign-in was cancelled", stateData);
  if (!adminGoogleConfigured(env)) return redirectAdminWithError(url, "admin sign-in is not configured", stateData);

  try {
    const info = await exchangeGoogleCode(env, code, `${url.origin}/api/admin/auth/callback`);
    if (!info) return redirectAdminWithError(url, "Google sign-in failed", stateData);
    const email = cleanText(info.email || "", 160).toLowerCase();
    const allowed = String(env.ADMIN_EMAIL || "").trim().toLowerCase();
    if (!email || email !== allowed) {
      return redirectAdminWithError(url, "unauthorized Google account", stateData);
    }

    return new Response(null, {
      status: 302,
      headers: {
        location: stateData.ui === 2 ? "/admin?ui=2" : ownerPage(stateData.next) || "/admin",
        "set-cookie": await adminCookie(env, stateData.shared),
      },
    });
  } catch (err) {
    console.error("admin auth callback failed", err.message);
    return redirectAdminWithError(url, "sign-in failed, please try again", stateData);
  }
}

function redirectAdminWithError(url, message, state) {
  const next = ownerPage(state?.next);
  const q = new URLSearchParams({ ...(state?.ui === 2 ? { ui: 2 } : {}), ...(next ? { next } : {}), ...(state?.shared ? { shared: 1 } : {}), adminSigninError: message });
  return Response.redirect(`${url.origin}/admin?${q.toString()}`, 302);
}

// Resolves the signed-in viewer (if any) from the request cookie. Returns
// null when absent/expired/tampered rather than throwing, since viewer
// identity is optional context everywhere except on requireAuth shares.
export async function getViewer(request, env) {
  const cookie = getCookie(request, VIEWER_COOKIE);
  if (!cookie) return null;
  const data = await verifyPayload(env, cookie);
  if (!data || !data.e || !data.exp || data.exp < Date.now()) return null;
  return { email: data.e, name: data.n || data.e, picture: data.p || "" };
}
