// Fake admin API for the fixture server. The page's ?fx= picks the state:
// signedout, expired, first, drive, quiet, error, partial, slow, many, refuse (changes fail). The shapes copy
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

const back = (min) => Date.now() - min * 60_000;
const link = (slug, label, files, gb, daysAgo, over = {}) => ({
  slug, label, archived: false, disabled: false, disabledReason: "", state: "active", folderId: `folder-${slug}`, folderName: label, folderPending: false,
  hasPin: false, requireAuth: false, createdAt: back(60 * 24 * 40), expiresAt: null, lastDay: daysAgo == null ? null : day(daysAgo),
  settings: { concurrency: 4, chunkMB: 32, adaptiveConcurrency: true, perUploaderFolders: false, maxTransferBytes: 5 * 1024 ** 4, maxTotalBytes: 0, maxTotalFiles: 0, maxSessions: 0 },
  theme: { welcome: "Send the full-resolution photos and videos here." }, notify: { enabled: false, start: true, complete: false },
  stats: { opens: 31, sessions: 12, files, bytes: gb * GB }, ...over,
});
const links = (fx) => [
  link("himachal", "Himachal trip 2026", 214, 6.1, 0, { hasPin: true, expiresAt: back(-60 * 24 * 7), folderName: "Himachal" }),
  link("wedding", "Wedding · Sana & Kabir", 1402, 38.2, 0, { requireAuth: true }),
  link("office-offsite", "Office offsite", 86, 2.3, 1, { disabled: true, state: "paused", disabledReason: "2 GB limit reached" }),
  link("diwali-2026", "Diwali 2026", 412, 9.8, 30, { state: "expired", expiresAt: back(60 * 24 * 20) }),
  link("client-studio-nine", "Client: Studio Nine", 31, 1.1, 19),
  ...(fx === "many" ? Array.from({ length: 12 }, (_, i) => link(`extra-${i}`, i ? `Extra ${i}` : "A very long drop title that goes on and on <b>and</b> never seems to want to stop anywhere", i * 7, i, i ? 40 + i : null, i === 3 ? { archived: true, state: "archived" } : {})) : []),
];
const sent = (who, files, gb, minutes) => Array.from({ length: files }, (_, i) => ({ n: `${who.split(" ")[0].toUpperCase()}_${String(1000 + i)}.${i % 9 === 8 ? "MOV" : "JPG"}`, s: (gb * GB) / files, m: i % 9 === 8 ? "video/quicktime" : "image/jpeg", u: who, si: `up-${who.split(" ")[0].toLowerCase()}`, f: `${who.split(" ")[0].toLowerCase()}-${i}`, at: back(minutes + i) }));
const uploads = () => [...sent("Priya Sharma", 40, 2.9, 2), ...sent("Rahul Mehta", 86, 1.8, 60), ...sent("Ananya", 52, 0.9, 300), ...sent("Kabir", 24, 0.4, 700), ...sent("Sana", 12, 0.1, 1500)];
const sessions = () => [
  { sessionId: "s-rahul-1", slug: "himachal", viewer: "", startedAt: back(90), lastAt: back(60), files: 2, errors: 2, events: [
    { t: "session_start", name: "", at: back(90), data: {} }, { t: "upload_retry", name: "IMG_4412.CR3", at: back(70), data: { retry: 2, status: 503 } }, { t: "upload_error", name: "IMG_4412.CR3", at: back(65), data: { message: "network lost", uploadSessionId: "up-rahul" } }, { t: "upload_complete", name: "RAHUL_1000.JPG", at: back(60), data: {} }] },
  { sessionId: "s-ananya-1", slug: "himachal", viewer: "", startedAt: back(320), lastAt: back(300), files: 52, errors: 0, events: [{ t: "session_start", name: "", at: back(320), data: {} }, { t: "upload_complete", name: "ANANYA_1000.JPG", at: back(300), data: { uploadSessionId: "up-ananya" } }] },
];

const bodies = {
  "/api/admin/me": () => ({ ok: true }),
  "/api/admin/overview": (fx) => ({
    ownerName: "Lena",
    driveDown: fx === "drive",
    totals: {},
    links: fx === "first" ? [] : links(fx),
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
  const rest = path.match(/^\/api\/admin\/(links|link|uploads|upload-sessions|thumb|live)\/([^/]+)/);
  if (rest) return serveLink(request, response, fx, rest[1], decodeURIComponent(rest[2]), sendJson);
  if (path === "/api/admin/links") return request.method === "DELETE" ? removeLinks(request, response, fx, sendJson) : createLink(request, response, fx, sendJson);
  if (path === "/api/admin/drive/folders") return folders(request, response, fx, sendJson);
  if (!bodies[path]) return sendJson(response, 404, { error: "not found" });
  return sendJson(response, 200, bodies[path](fx));
}

async function readBody(request) {
  let body = "";
  for await (const chunk of request) body += chunk;
  return JSON.parse(body);
}

async function removeLinks(request, response, fx, sendJson) {
  if (fx === "refuse") return sendJson(response, 500, { error: "KV write failed" });
  return sendJson(response, 200, { ok: true, deleted: (await readBody(request)).slugs });
}

// The address "taken" is taken. The new drop is not kept: its page says it doesn't exist.
async function createLink(request, response, fx, sendJson) {
  if (fx === "refuse") return sendJson(response, 500, { error: "KV write failed" });
  const body = await readBody(request);
  if (body.slug === "taken") return sendJson(response, 409, { error: 'slug "taken" already exists' });
  const slug = body.slug || "k3f9x2";
  return sendJson(response, 200, { ok: true, slug, folderPending: !body.folderId, url: `/d/${slug}`, share: body.createShare ? { slug, url: `/s/${slug}` } : null, shareError: "" });
}

const TREE = { root: ["Photos", "Work"], Photos: ["Himachal", "Diwali", "A folder with a very long name that does not fit on one line of the dialog"], Work: [] };
async function folders(request, response, fx, sendJson) {
  if (fx === "refuse") return sendJson(response, 502, { error: "Drive said no" });
  if (request.method === "POST") {
    const { name } = await readBody(request);
    return sendJson(response, 201, { folder: { id: name, name } });
  }
  const parent = new URL(request.url, "http://x").searchParams.get("parent") || "root";
  const crumb = (id) => ({ id, name: id });
  const path = parent === "root" ? [] : TREE.root.includes(parent) ? [parent] : ["Photos", parent];
  return sendJson(response, 200, { currentId: parent, folders: (TREE[parent] || []).map(crumb), breadcrumbs: [{ id: "root", name: "My Drive" }, ...path.map(crumb)] });
}

// Changes are answered as if they were saved but not kept: the next poll brings the old rows back.
async function serveLink(request, response, fx, kind, slug, sendJson) {
  if (kind === "thumb") return sendJson(response, 200, { thumbnailLink: `/api/fixtures/media/${slug.length % 2 ? "landscape" : "portrait"}-image` });
  if (request.method !== "GET" && fx === "refuse") return sendJson(response, 500, { error: "KV write failed" });
  if (kind === "live" || kind === "uploads" || request.method === "DELETE") return sendJson(response, 200, { ok: true });
  const found = links(fx).find((l) => l.slug === slug);
  if (!found) return sendJson(response, 404, { error: "link not found" });
  if (kind === "upload-sessions") {
    const type = new URL(request.url, "http://x").searchParams.get("type");
    return sendJson(response, 200, { sessions: slug === "himachal" ? sessions().filter((x) => !type || x.events.some((e) => e.t === type)) : [], batches: 2 });
  }
  if (kind === "link") return sendJson(response, 200, { link: found, uploads: slug === "himachal" ? uploads() : [], active: live().filter((x) => x.slug === slug) });
  const change = await readBody(request);
  const saved = { ...found, ...change };
  for (const k of ["settings", "theme", "notify"]) saved[k] = { ...found[k], ...change[k] };
  if ("pin" in change) saved.hasPin = !!change.pin;
  saved.state = saved.archived ? "archived" : saved.disabled ? "paused" : "active";
  return sendJson(response, 200, saved);
}
