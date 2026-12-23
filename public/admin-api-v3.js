// Calls to the admin API. A 401 means the sign-in ran out, whichever call hits it first.
import { forget } from "./library-saved-v3.js";

let onSignedOut = () => {};
export const whenSignedOut = (fn) => (onSignedOut = fn);

export async function api(path, method = "GET", body) {
  const r = await fetch(path, body ? { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { method });
  if (r.status === 401) {
    forget();
    onSignedOut();
  }
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(d.error || d.reason || `HTTP ${r.status}`), { status: r.status, code: d.code });
  return d;
}
