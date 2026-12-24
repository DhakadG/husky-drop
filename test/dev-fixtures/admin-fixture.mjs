// Fake admin API for the fixture server. The page's ?fx= picks the state:
// signedout, expired, first, drive, quiet, error, partial, slow, many, refuse (changes fail). The shapes copy
// adminOverview, adminTimeseries and pipelinesOverview in src/.
import { peopleFixture } from "./people-fixture.mjs";
import { imagesFixture } from "./images-fixture.mjs";
import { previewsFixture } from "./previews-fixture.mjs";
import { logs, ownerSettings, pipelines, saveOwner } from "./system-fixture.mjs";

const DAY = 86400_000;
const day = (back) => new Date(Date.now() - back * DAY).toISOString().slice(0, 10);
const GB = 1e9;
const BARS = [4, 6, 2, 8, 12, 6, 4, 10, 14, 8, 6, 12, 16, 10, 8, 6, 12, 14, 18, 10, 8, 12, 10, 6, 8, 14, 12, 10, 16, 12];

const live = () => [
  { id: "a", state: "uploading", uploader: "Priya Sharma", slug: "himachal", label: "Himachal trip 2026", done: 28, count: 40, sent: 2.4 * GB, pct: 72, speed: 14.2e6, eta: 180, lastSeen: Date.now(), startedAt: back(6), total: 3.3 * GB, error: 1,
    files: [["IMG_4431.HEIC", 0.4], ["VID_0092.MOV", 0.7], ["IMG_4432.HEIC", 0.1]].map(([name, part]) => ({ name, size: 9e7, sent: 9e7 * part, state: "uploading" })),
    speedHist: Array.from({ length: 40 }, (_, i) => ({ t: back(1) + i * 1500, bps: 12e6 + 4e6 * Math.sin(i / 4) })) },
  { id: "b", state: "stale", uploader: "Rahul Mehta", slug: "wedding", label: "Wedding · Sana & Kabir", done: 61, count: 86, sent: 5.1 * GB, pct: 72, speed: 0, eta: 0, lastSeen: Date.now() - 2 * 60_000, startedAt: back(30) },
];
// Newest first, as src/live.js keeps them. The last one is over an hour old.
const finished = () => [
  { id: "f1", slug: "himachal", label: "Himachal trip 2026", uploader: "Ananya", files: 52, bytes: 1.9 * GB, duration: 260, endedAt: back(8) },
  { id: "f2", slug: "wedding", label: "Wedding · Sana & Kabir", uploader: "Dev", files: 12, count: 40, bytes: 0.4 * GB, duration: 90, endedAt: back(31), stopped: true },
  { id: "f3", slug: "himachal", label: "Himachal trip 2026", uploader: "Rahul Mehta", files: 86, bytes: 5.1 * GB, duration: 900, endedAt: back(300) },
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
  theme: { welcome: "Send the full-resolution photos and videos here." }, notify: { enabled: false, start: true, complete: false },
  stats: { opens: 31, sessions: 12, files, bytes: gb * GB }, ...over,
  settings: { concurrency: 4, chunkMB: 32, adaptiveConcurrency: true, perUploaderFolders: false, maxTransferBytes: 5 * 1024 ** 4, maxTotalBytes: 0, maxTotalFiles: 0, maxSessions: 0, ...over.settings },
});
const links = (fx) => [
  link("himachal", "Himachal trip 2026", 214, 6.1, 0, { hasPin: true, expiresAt: back(-60 * 24 * 7), folderName: "Himachal" }),
  link("wedding", "Wedding · Sana & Kabir", 1402, 38.2, 0, { requireAuth: true }),
  link("office-offsite", "Office offsite", 86, 2.3, 1, { disabled: true, state: "paused", disabledReason: "2 GB limit reached", settings: { maxTotalBytes: 2 * GB, maxTotalFiles: 200 } }),
  link("diwali-2026", "Diwali 2026", 412, 9.8, 30, { state: "expired", expiresAt: back(60 * 24 * 20) }),
  link("client-studio-nine", "Client: Studio Nine", 31, 1.1, 19, { folderId: null, folderName: null, folderPending: true }),
  ...(fx === "many" ? Array.from({ length: 12 }, (_, i) => link(`extra-${i}`, i ? `Extra ${i}` : "A very long drop title that goes on and on <b>and</b> never seems to want to stop anywhere", i * 7, i, i ? 40 + i : null, i === 3 ? { archived: true, state: "archived" } : {})) : []),
];
const sent = (who, files, gb, minutes) => Array.from({ length: files }, (_, i) => ({ n: `${who.split(" ")[0].toUpperCase()}_${String(1000 + i)}.${i % 9 === 8 ? "MOV" : "JPG"}`, s: (gb * GB) / files, m: i % 9 === 8 ? "video/quicktime" : "image/jpeg", u: who, si: `up-${who.split(" ")[0].toLowerCase()}`, f: `${who.split(" ")[0].toLowerCase()}-${i}`, at: back(minutes + i) }));
const uploads = () => [...sent("Priya Sharma", 40, 2.9, 2), ...sent("Rahul Mehta", 86, 1.8, 60), ...sent("Ananya", 52, 0.9, 300), ...sent("Kabir", 24, 0.4, 700), ...sent("Sana", 12, 0.1, 1500)];
const sessions = () => [
  { sessionId: "s-rahul-1", slug: "himachal", viewer: "", startedAt: back(90), lastAt: back(60), files: 2, errors: 2, events: [
    { t: "session_start", name: "", at: back(90), data: {} }, { t: "upload_retry", name: "IMG_4412.CR3", at: back(70), data: { retry: 2, status: 503 } }, { t: "upload_error", name: "IMG_4412.CR3", at: back(65), data: { message: "network lost", uploadSessionId: "up-rahul" } }, { t: "upload_complete", name: "RAHUL_1000.JPG", at: back(60), data: {} }] },
  { sessionId: "s-ananya-1", slug: "himachal", viewer: "", startedAt: back(320), lastAt: back(300), files: 52, errors: 0, events: [{ t: "session_start", name: "", at: back(320), data: {} }, { t: "upload_complete", name: "ANANYA_1000.JPG", at: back(300), data: { uploadSessionId: "up-ananya" } }] },
];

const share = (slug, label, files, opens, over = {}) => ({
  slug, label, archived: false, disabled: false, state: "active", mode: "gallery", folderIds: [`folder-${slug}`], folderNames: [label], hasPin: false, requireAuth: false, allowZip: true, showLocation: true, likes: true, emailOnFirst: false, theme: { welcome: "" }, covers: {}, order: [], sort: "", indexSchedule: null,
  index: files == null ? null : { indexedAt: back(90), files, complete: true, active: null, last: { status: "done" } }, createdAt: back(60 * 24 * 30), expiresAt: null, lastDay: day(0),
  stats: { opens, downloads: 40, bytes: 3 * GB, views: opens * 9 }, viewerCount: 3, recentViewers: [], url: `/s/${slug}`, ...over,
});
const talk = () => [["Rahul", "Can I get the original?", 41, {}], ["Best Offers", "buy 10k followers at cheap-likes dot com, DM me", 50, { flag: true, loc: "Mumbai, IN" }], ["Priya", "The light on this one!", 41, { hidden: true }]].map(([name, text, n, more], i) => ({ id: `comment-${i}`, name, text, at: back(40 + i * 50), file: `f${n}`, fileName: `IMG_20${n}.JPG`, picture: still(n), who: { email: i ? "" : "rahul@example.com", did: "d-unknown", fp: "" }, ...more }));
const picksOf = () => [["Sana", 42], ["Kabir’s mother", 18], ["Priya", 9]].map(([name, n]) => ({ name, covers: [1, 2, 3, 4].map((i) => still(i)), files: Array.from({ length: n }, (_, i) => ({ id: `pick-${i}`, name: `IMG_${2000 + i}.JPG` })) }));
const shares = (fx) => [
  share("himachal-trip", "Himachal trip 2026", 214, 1204, { hasPin: true, expiresAt: back(-60 * 24 * 7), folderIds: ["trip"] }),
  share("wedding-album", "Wedding · Sana & Kabir", 1402, 5890, { requireAuth: true, hasPin: true }),
  share("office-offsite", "Office offsite", 86, 320, { disabled: true, state: "paused" }),
  share("old-drive", "Raw files", null, 1, { mode: "redirect" }),
  share("new-one", "Just made", null, 0, { index: { indexedAt: 0, files: null, active: { id: "j1" }, last: null } }),
  share("unread", "Never read", null, 0),
  ...(fx === "long" ? Array.from({ length: 12 }, (_, i) => share(`many-${i}`, `A very long share title that goes on and on <b>and</b> never stops ${i}`, i * 9, i)) : []),
];
const still = (n) => `/api/fixtures/media/${n % 2 ? "landscape" : "portrait"}-image`;
const card = (name, files, over = {}) => ({ id: `f-${name}`, name, files, videos: 0, bytes: files * 9e6, pending: 0, failed: 0, covers: [still(1), still(2), still(3)], ...over });
const CARDS = { "himachal-trip": [card("Day 1 · Manali", 86), card("Day 2 · Solang", 64), card("Videos", 18, { videos: 18, pending: 3, failed: 1 }), card("Loose files with a very long folder name that cannot fit", 46, { covers: [] })], "office-offsite": [] };
const WATCHED = [{ email: "priya@example.com", name: "Priya Sharma", at: back(12) }, { email: "rahul@example.com", name: "", at: back(300) }, { email: "ananya@example.com", name: "Ananya", at: back(60 * 24 * 9) }];

const bodies = {
  "/api/admin/me": () => ({ ok: true }),
  "/api/admin/profiles": () => ({ people: { "priya@example.com": { name: "Priya Sharma", photo: still(1) }, "rahul@example.com": { name: "Rahul", photo: still(2) } } }),
  "/api/admin/settings": ownerSettings,
  "/api/admin/photos": (fx) => { if (photosOff === fx) return { on: false }; const problem = { photosapi: "api", photosexpired: "expired", photosaway: "away" }[fx] || ""; return { on: !!problem || ["photoson", "photosrun", "photoswait", "photosdone"].includes(fx), at: Date.UTC(2026, 11, 20), problem, setup: "https://console.cloud.google.com/apis/library/photoslibrary.googleapis.com" }; },
  "/api/admin/shares": (fx) => ({ shares: shares(fx) }),
  "/api/admin/overview": (fx) => ({
    ownerName: "Lena",
    settings: ownerSettings(fx),
    driveDown: fx === "drive",
    quota: quota(fx),
    totals: { opens: 155, sessions: 60, files: 2145, bytes: 57.5 * GB },
    links: fx === "first" ? [] : links(fx),
    shares: fx === "first" ? [] : shares(fx),
    active: ["first", "quiet"].includes(fx) ? [] : live(),
    recent: fx === "first" ? [] : finished().slice(fx === "quiet" ? 2 : 0),
    events: ["first", "quiet"].includes(fx) ? [] : events(),
  }),
  "/api/admin/timeseries": (fx) => ({ rows: ["first", "quiet"].includes(fx) ? [] : Array.from({ length: 62 }, (_, i) => ({ day: day(61 - i), bytes: fx === "cap" && i === 61 ? 712 * 1024 ** 3 : BARS[(i + 28) % 30] * 0.5 * GB, files: BARS[(i + 28) % 30] * 17, sessions: BARS[(i + 5) % 30], opens: BARS[(i + 9) % 30] * 3, shareOpens: BARS[i % 30] * 8, downloads: i % 7 })) }),
  "/api/admin/pipelines": pipelines,
};

const JOBS = /\/admin\/(pipelines\/cancel|share-index\/|previews\/run)/;
const TB = 1024 ** 4;
function quota(fx) {
  if (fx === "drive") return null;
  const usage = { nearfull: 1.88, fulldrive: 1.998 }[fx] || 1.41;
  return { limit: 2 * TB, usage: usage * TB, free: (2 - usage) * TB, full: fx === "fulldrive" };
}

const BROKEN = {
  nosettings: /admin\/settings/, error: /admin\/(?!me$)/, partial: /timeseries|pipelines/ };

export function serveAdminFixture(request, response, path, sendJson) {
  const fx = new URL(request.headers.referer || "http://x/").searchParams.get("fx") || "";
  if (path === "/api/admin/login" && fx === "token") return sendJson(response, 200, { ok: true });
  if (path === "/api/admin/login" && fx === "locked") return sendJson(response, 429, { error: "too many login attempts", retryAfter: 872 });
  if (path === "/api/admin/login") return sendJson(response, 403, { error: "invalid token" });
  if (path === "/api/admin/logout" || path === "/api/admin/sign-out-everywhere") return sendJson(response, 200, { ok: true });
  if (fx === "signedout" || ((["token", "locked"].includes(fx)) && path === "/api/admin/me") || (fx === "expired" && path !== "/api/admin/me")) return sendJson(response, 401, { error: "unauthorized" });
  if (path !== "/api/admin/me" && fx === "slow") return; // never answered
  if (BROKEN[fx]?.test(path)) return sendJson(response, 500, { error: "internal error" });
  const rest = path.match(/^\/api\/admin\/(shares|links|link|uploads|upload-sessions|thumb|live)\/([^/]+)/);
  const handler = rest ? KINDS[rest[1]] : path.startsWith("/api/admin/photos/jobs/") ? controlPhotos : WRITES[path];
  const run = request.method === "GET" && bodies[path] ? null : handler;
  if (run && request.method !== "GET" && fx === "refuse") return sendJson(response, 500, { error: "KV write failed" });
  if (run) return run({ request, fx, slug: rest && decodeURIComponent(rest[2]), path, send: (status, body) => sendJson(response, status, body) });
  if (path === "/api/admin/logs") {
    const answer = logs(new URL(request.url, "http://x"), fx);
    return sendJson(response, answer ? 200 : 503, answer || { error: "log store unavailable" });
  }
  if (path.startsWith("/api/admin/images/")) return imagesFixture(request, response, path, fx, sendJson);
  if (JOBS.test(path)) {
    if (fx === "refuse") return sendJson(response, 502, { ok: false, reason: "GitHub refused: 502" });
    return sendJson(response, 202, path.endsWith("check-changes") ? { changes: 3, shares: 1 } : fx === "many" ? { ok: true, dispatched: false, reason: "a run is already in progress" } : { ok: true, queued: true, dispatched: true, started: true });
  }
  const previews = path.startsWith("/api/admin/previews/") && previewsFixture(path, fx);
  if (previews) return sendJson(response, 200, previews);
  if (!bodies[path]) return guests(request, response, fx, sendJson);
  return sendJson(response, 200, bodies[path](fx));
}

async function guests(request, response, fx, sendJson) {
  const change = request.method !== "GET";
  if (change && fx === "refuse") return sendJson(response, 500, { error: "tracker unavailable" });
  const answer = peopleFixture(request.method, new URL(request.url, "http://x"), fx, change ? await readBody(request) : null);
  return answer ? sendJson(response, 200, answer) : sendJson(response, 404, { error: "not found" });
}

async function readBody(request) {
  let body = "";
  for await (const chunk of request) body += chunk;
  return JSON.parse(body || "null");
}

// Changes are answered as if they were saved but not kept: the next poll brings the old rows back.
// The address "taken" is taken.
async function createLink({ request, send }) {
  const body = await readBody(request);
  if (body.slug === "taken") return send(409, { error: 'slug "taken" already exists' });
  const slug = body.slug || "k3f9x2";
  return send(200, { ok: true, slug, folderPending: !body.folderId, url: `/d/${slug}`, share: body.createShare ? { slug, url: `/s/${slug}` } : null, shareError: "" });
}

const TREE = { root: ["Photos", "Work"], Photos: ["Himachal", "Diwali", "A folder with a very long name that does not fit on one line of the dialog"], Work: [] };
async function folders({ request, fx, send }) {
  if (fx === "refuse") return send(502, { error: "Drive said no" });
  if (request.method === "POST") {
    const { name } = await readBody(request);
    return send(201, { folder: { id: name, name } });
  }
  const parent = new URL(request.url, "http://x").searchParams.get("parent") || "root";
  const crumb = (id) => ({ id, name: id });
  const path = parent === "root" ? [] : TREE.root.includes(parent) ? [parent] : ["Photos", parent];
  return send(200, { currentId: parent, folders: (TREE[parent] || []).map(crumb), breadcrumbs: [{ id: "root", name: "My Drive" }, ...path.map(crumb)] });
}

async function changeLink(found, { request, send, path }) {
  if (path.endsWith("/folder")) return send(200, { folderId: "folder-new", folderName: found.label, label: found.label });
  if (request.method === "DELETE") return send(200, { ok: true });
  const change = await readBody(request);
  const saved = { ...found, ...change };
  for (const k of ["settings", "theme", "notify"]) saved[k] = { ...found[k], ...change[k] };
  if ("pin" in change) saved.hasPin = !!change.pin;
  if (change.folders) saved.folderIds = saved.folderNames = change.folders;
  saved.state = saved.archived ? "archived" : saved.disabled ? "paused" : "active";
  return send(200, saved);
}

function uploadSessions(found, { request, send }) {
  const type = new URL(request.url, "http://x").searchParams.get("type");
  return send(200, { sessions: found.slug === "himachal" ? sessions().filter((x) => !type || x.events.some((e) => e.t === type)) : [], batches: 2 });
}

const detail = (found, { send }) => send(200, { link: found, uploads: found.slug === "himachal" ? uploads() : [], active: live().filter((x) => x.slug === found.slug) });
const ok = ({ send }) => send(200, { ok: true });
const known = (run) => (c) => {
  const found = links(c.fx).find((l) => l.slug === c.slug);
  return found ? run(found, c) : c.send(404, { error: "link not found" });
};
const shareRoute = (c) => {
  const found = shares(c.fx).find((x) => x.slug === c.slug);
  if (!found) return c.send(404, { error: "share not found" });
  if (c.path.endsWith("/comments")) return c.send(200, { ok: true, comments: c.slug === "wedding-album" ? talk() : [] });
  if (c.path.endsWith("/picks")) return c.send(200, { indexed: true, guests: c.slug === "wedding-album" ? picksOf() : [] });
  if (c.path.endsWith("/cover")) return c.send(200, { cover: found.index ? still(c.slug.length) : "" });
  if (c.request.method !== "GET") return changeLink({ ...found, index: null }, c);
  return c.send(200, { share: found, folders: CARDS[c.slug] || null, viewers: c.slug === "himachal-trip" ? WATCHED : [] });
};
function controlPhotos({ fx, path, send }) {
  const [, id, word] = path.match(/jobs\/([^/]+)\/(\w+)$/) || [];
  const job = jobsOf(fx).find((j) => j.id === id);
  if (!job) return send(404, { error: "job not found" });
  Object.assign(job, { status: word === "stop" ? "stopped" : "running", trouble: "" });
  return send(200, { jobs: jobsOf(fx) });
}
const KINDS = {
  shares: shareRoute,
  links: known(changeLink), link: known(detail), "upload-sessions": known(uploadSessions), uploads: ok, live: ok,
  thumb: ({ slug, send }) => send(200, { thumbnailLink: `/api/fixtures/media/${slug.length % 2 ? "landscape" : "portrait"}-image` }),
};
const sending = {}; // fixture -> its jobs, once something changed
const photoJob = (over) => ({ id: "gp-1", folder: "trip", name: "Himachal trip 2026", status: "running", startedAt: back(9), movedAt: back(1), finishedAt: back(1), albums: 2, total: 1204, album: 0, at: 0, sent: 380, had: 12, failed: {}, fails: [], ...over });
const PHOTO_JOBS = { photosrun: [{}], photoswait: [{ status: "waiting" }], photosdone: [{ status: "done", sent: 1190, failed: { gone: 2 } }, { id: "gp-0", name: "Office offsite", status: "stopped", trouble: "github" }] };
const jobsOf = (fx) => (sending[fx] ||= (PHOTO_JOBS[fx] || []).map(photoJob));
const PHOTO_ALBUMS = {
  last: { "one|day3|": { album: "a1", at: back(60 * 24 * 3) }, "one|mixedin|": { album: "a1", at: back(60 * 24 * 4) } },
  albums: [{ key: "a1", name: "Himachal trip 2026", n: 1190, at: back(60 * 24 * 2) }, { key: "a2", name: "Product shoot", n: 24, at: back(60 * 24 * 9) }, { key: "a3", name: "Summer", n: 0, at: 0 }],
  went: [
    { folder: "trip", album: "a1", name: "Himachal trip 2026", n: 780, at: back(60 * 24 * 2) }, { folder: "day3", album: "a1", name: "Himachal trip 2026", n: 410, at: back(60 * 24 * 3) },
    { folder: "mixedin", album: "a1", name: "Himachal trip 2026", n: 2, at: back(60 * 24 * 4) }, { folder: "shoot", album: "a2", name: "Product shoot", n: 24, at: back(60 * 24 * 9) },
    { folder: "wedding", album: "", name: "Wedding, first try", n: 50, at: back(60 * 24 * 20), gone: true },
  ],
};
let photosOff = null; // the fixture whose Google Photos was disconnected
// The date jobs of the fixture: written at once, all but the last one.
const dating = {};
const datesOf = (fx) => (dating[fx] ||= fx === "photosdating" ? [{ id: "dt-1", status: "running", startedAt: back(2), movedAt: back(0), total: 12, at: 5, done: 5, kept: 0, failed: {}, fails: [] }] : []);
const WRITES = {
  "/api/admin/photos/dates": async ({ request, fx, send }) => {
    const { edits } = await readBody(request);
    const bad = edits.length > 1 ? [[edits.at(-1).ids[0], "special"]] : [];
    dating[fx] = [{ id: `dt-${datesOf(fx).length + 2}`, status: "done", startedAt: back(0), finishedAt: back(0), total: edits.length, at: edits.length, done: edits.length - bad.length, kept: 0, failed: bad.length ? { special: 1 } : {}, fails: bad }, ...datesOf(fx)];
    send(200, { jobs: jobsOf(fx), dates: datesOf(fx), ...PHOTO_ALBUMS, asks: 0, of: 9000 });
  },
  "/api/admin/photos/jobs": async ({ request, fx, send }) => {
    if (request.method === "POST") {
      const { name, albums } = await readBody(request);
      sending[fx] = [photoJob({ name, total: albums.reduce((n, a) => n + a.files.length, 0), sent: 0, had: 0 })];
    }
    send(200, { jobs: jobsOf(fx), dates: datesOf(fx), ...PHOTO_ALBUMS, asks: 0, of: 9000 });
  },
  "/api/admin/photos": ({ fx, send }) => { photosOff = fx; send(200, { on: false }); },
  "/api/admin/settings": async (c) => saveOwner(c, await readBody(c.request)),
  "/api/admin/links": async (c) => (c.request.method === "DELETE" ? c.send(200, { ok: true, deleted: (await readBody(c.request)).slugs }) : createLink(c)),
  "/api/admin/drive/folders": folders,
  "/api/admin/shares": createLink,
  "/api/admin/share-index/run": ({ send }) => send(200, { started: true }),
};
