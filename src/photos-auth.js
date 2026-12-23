// The owner's Google Photos: a second permission on the same Google client that
// Drive uses, asked for with its own button and kept apart from the Drive token.
// The app can add photos and change what it added. It cannot see anything else in
// Google Photos, and Google gives no app a way to delete.
import { exchangeGoogleCode, googleAuthRedirect, requireSecret, signPayload, verifyPayload } from "./auth.js";
import { b64url, b64urlDecode, json } from "./util.js";

const KEPT = "library/photos/token.json";
const PURPOSE = "photos";
const STATE_TTL = 10 * 60;
const SCOPES = ["appendonly", "readonly.appcreateddata", "edit.appcreateddata"].map((s) => `https://www.googleapis.com/auth/photoslibrary.${s}`);
// The address that admin sign-in uses already, so Google knows it.
const back = (url) => `${url.origin}/api/admin/auth/callback`;
const now = () => Math.floor(Date.now() / 1000);

// ---- The token, encrypted: whoever can read the bucket cannot use it ----

async function key(env) {
  const seed = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${requireSecret(env, "ADMIN_TOKEN")}:hd-photos-v1`));
  return crypto.subtle.importKey("raw", seed, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function keep(env, token) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const box = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(env), new TextEncoder().encode(token)));
  await env.MEDIA_BUCKET.put(KEPT, JSON.stringify({ iv: b64url(iv), box: b64url(box), at: Date.now() }));
}

async function kept(env) {
  const obj = await env.MEDIA_BUCKET.get(KEPT);
  if (!obj) return null;
  const { iv, box, at } = await obj.json();
  // Another ADMIN_TOKEN than the one it was kept with: connect again.
  const token = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64urlDecode(iv) }, await key(env), b64urlDecode(box)).then((b) => new TextDecoder().decode(b), () => "");
  return { token, at, etag: obj.etag };
}

// ---- Asking Google ----

const trouble = (code) => Object.assign(new Error(`Google Photos: ${code}`), { code });
const WAIT_MS = 15_000;
let memory = null; // { of, tok, exp }: one hour, in this isolate only

export async function photosToken(env) {
  const own = await kept(env);
  if (!own) throw trouble("off");
  if (!own.token) throw trouble("expired");
  if (memory?.of === own.etag && memory.exp > now() + 120) return memory.tok;
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET, refresh_token: own.token, grant_type: "refresh_token" }),
    signal: AbortSignal.timeout(WAIT_MS),
  });
  const answer = await r.json().catch(() => ({}));
  if (!r.ok) throw trouble(answer.error === "invalid_grant" ? "expired" : "away");
  memory = { of: own.etag, tok: answer.access_token, exp: now() + answer.expires_in };
  return memory.tok;
}

// The smallest question there is: may this app ask at all?
async function check(env) {
  const r = await fetch("https://photoslibrary.googleapis.com/v1/albums?pageSize=1", { headers: { authorization: `Bearer ${await photosToken(env)}` }, signal: AbortSignal.timeout(WAIT_MS) });
  if (r.ok) return "";
  const text = await r.text();
  if (r.status === 403 && /SERVICE_DISABLED|has not been used|is disabled/i.test(text)) return "api";
  return r.status === 401 || r.status === 403 ? "expired" : "away";
}

// ---- Routes ----

// { on, at, problem: "" | "api" | "expired" | "away", setup }
export async function photosStatus(env) {
  if (!env.MEDIA_BUCKET || !env.GOOGLE_CLIENT_ID) return json({ on: false, missing: true });
  // The number before the dash is the Google Cloud project of the client.
  const setup = `https://console.cloud.google.com/apis/library/photoslibrary.googleapis.com?project=${encodeURIComponent(env.GOOGLE_CLIENT_ID.split("-")[0])}`;
  const own = await kept(env);
  if (!own) return json({ on: false, setup });
  const problem = await check(env).catch((error) => error.code || "away");
  return json({ on: true, at: own.at, problem, setup });
}

export async function photosConnect(env, url) {
  if (!env.MEDIA_BUCKET || !env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.ADMIN_EMAIL) return json({ error: "Google sign-in is not configured" }, 503);
  const state = await signPayload(env, { purpose: PURPOSE, exp: now() + STATE_TTL });
  return googleAuthRedirect(env, back(url), state, { scope: `openid email ${SCOPES.join(" ")}`, prompt: "consent", access_type: "offline", login_hint: env.ADMIN_EMAIL });
}

// Google comes back without the admin cookie (SameSite=Strict), so only the signed
// state and the owner's own address count. Null when it was a sign-in to the admin.
export async function photosCallback(env, url) {
  const state = await verifyPayload(env, url.searchParams.get("state") || "");
  if (state?.purpose !== PURPOSE) return null;
  const answer = (how) => Response.redirect(`${url.origin}/admin/settings?photos=${how}`, 302);
  if (state.exp < now()) return answer("late");
  const code = url.searchParams.get("code");
  if (!code) return answer("cancelled");
  const info = await exchangeGoogleCode(env, code, back(url)).catch(() => null);
  if (!info?.grant?.refresh_token) return answer("failed");
  if (info.email.toLowerCase() !== String(env.ADMIN_EMAIL || "").trim().toLowerCase()) return answer("account");
  const given = String(info.grant.scope || "").split(" ");
  if (!SCOPES.every((s) => given.includes(s))) return answer("part"); // a box was left empty
  return keep(env, info.grant.refresh_token).then(() => answer("on"), () => answer("failed"));
}

// Only our copy goes. Asking Google to revoke it could end the Drive permission of the same client.
export async function photosDisconnect(env) {
  await env.MEDIA_BUCKET?.delete(KEPT);
  memory = null;
  return json({ on: false });
}
