// Fake admin API for the fixture server. The page's ?fx= picks the state:
// signedout, expired, first, drive, quiet, error, partial, slow. The shapes copy
// adminOverview, adminTimeseries and pipelinesOverview in src/.
const DAY = 86400_000;
const day = (back) => new Date(Date.now() - back * DAY).toISOString().slice(0, 10);
const GB = 1e9;
const BARS = [4, 6, 2, 8, 12, 6, 4, 10, 14, 8, 6, 12, 16, 10, 8, 6, 12, 14, 18, 10, 8, 12, 10, 6, 8, 14, 12, 10, 16, 12];

const live = () => [
  { id: "a", state: "uploading", uploader: "Priya Sharma", slug: "himachal", label: "Himachal trip 2026", done: 28, count: 40, sent: 2.4 * GB, pct: 72, speed: 14.2e6, eta: 180, lastSeen: Date.now() },
  { id: "b", state: "stale", uploader: "Rahul Mehta", slug: "wedding", label: "Wedding · Sana & Kabir", done: 61, count: 86, sent: 5.1 * GB, pct: 72, speed: 0, eta: 0, lastSeen: Date.now() - 2 * 60_000 },
];
const events = () => [
  { t: "sessionclose", at: Date.now() - 2 * 60_000, s: "himachal", l: "Himachal trip 2026", u: "Priya Sharma", n: 12 },
  { t: "share-clicks", at: Date.now() - 5 * 60_000, s: "wedding-album", l: "Wedding album", u: "Rahul" },
  { t: "share-open", at: Date.now() - 18 * 60_000, s: "wedding-album", l: "", u: "Rahul" },
  { t: "lock", at: Date.now() - 65 * 60_000, s: "wedding-album", l: "" },
];

const bodies = {
  "/api/admin/me": () => ({ ok: true }),
  "/api/admin/overview": (fx) => ({
    ownerName: "Lena",
    driveDown: fx === "drive",
    totals: {},
    links: fx === "first" ? [] : [{ slug: "himachal", label: "Himachal trip 2026" }],
    shares: fx === "first" ? [] : [{ slug: "wedding-album", label: "Wedding album" }],
    active: ["first", "quiet"].includes(fx) ? [] : live(),
    events: ["first", "quiet"].includes(fx) ? [] : events(),
  }),
  "/api/admin/timeseries": (fx) => ({ rows: ["first", "quiet"].includes(fx) ? [] : Array.from({ length: 62 }, (_, i) => ({ day: day(61 - i), bytes: BARS[(i + 28) % 30] * 0.5 * GB, files: BARS[(i + 28) % 30] * 17 })) }),
  "/api/admin/pipelines": (fx) => ({ shareIndex: { shares: ["first", "quiet"].includes(fx) ? [] : [{ slug: "wedding-album", label: "Wedding album", active: null, last: { status: "failed", error: "job cursor missing" } }] } }),
};

export function serveAdminFixture(request, response, path, sendJson) {
  const fx = new URL(request.headers.referer || "http://x/").searchParams.get("fx") || "";
  if (path === "/api/admin/login") return sendJson(response, 403, { error: "invalid token" });
  if (path === "/api/admin/logout") return sendJson(response, 200, { ok: true });
  if (fx === "signedout" || (fx === "expired" && path !== "/api/admin/me")) return sendJson(response, 401, { error: "unauthorized" });
  if (path !== "/api/admin/me" && fx === "slow") return; // never answered
  if (path !== "/api/admin/me" && fx === "error") return sendJson(response, 500, { error: "internal error" });
  if (fx === "partial" && /timeseries|pipelines/.test(path)) return sendJson(response, 500, { error: "internal error" });
  if (!bodies[path]) return sendJson(response, 404, { error: "not found" });
  return sendJson(response, 200, bodies[path](fx));
}
