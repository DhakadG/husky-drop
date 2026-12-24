// A session for one upload: the browser sends the bytes to Drive with it, and never sees our token.
import { accessToken } from "./drive.js";
import { cleanText } from "./util.js";

// The session must be CORS-bound to the page origin the browser actually has. Under
// `wrangler dev` both request.url and the Origin header carry the
// configured route host, so the client states its origin; it only affects
// which browser page may PUT to a session that page already owns.
function originOf(request, stated) {
  const said = cleanText(stated || "", 200);
  return /^https?:\/\/[\w.-]+(?::\d+)?$/.test(said) ? said : request.headers.get("origin") || new URL(request.url).origin;
}

// `file` is what Drive writes down: name, parents and the like.
export async function openUpload(env, request, { origin, size, mime, file }) {
  const r = await fetch("https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true", {
    method: "POST",
    headers: {
      authorization: `Bearer ${await accessToken(env)}`,
      "content-type": "application/json; charset=UTF-8",
      "x-upload-content-type": mime,
      "x-upload-content-length": String(size),
      origin: originOf(request, origin),
    },
    body: JSON.stringify(file),
  });
  const said = r.ok ? "" : await r.text();
  if (!r.ok) throw Object.assign(new Error("Drive session failed: " + said.slice(0, 300)), { drive: r.status, slow: r.status === 429 || /rateLimitExceeded/i.test(said), full: /storageQuotaExceeded/i.test(said) });
  const uri = r.headers.get("location");
  if (!uri) throw new Error("Drive returned no session URI");
  return uri;
}
