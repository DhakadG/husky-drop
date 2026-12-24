// Fake background jobs and log lines for the v3 System pages. The shapes copy src/pipelines.js and src/applog.js.
import { contactLink } from "../../src/settings.js";

const MIN = 60_000;
const share = (slug, label, over) => ({ slug, label, state: "active", files: 214, indexedAt: Date.now() - 6 * 60 * MIN, active: null, last: { status: "done", finishedAt: Date.now() - 6 * 60 * MIN }, ...over });
const failed = (ago, error) => ({ last: { status: "failed", finishedAt: Date.now() - ago * MIN, error } });

const runner = (over) => ({ id: 7, kind: "share-previews", status: "in_progress", conclusion: null, startedAt: Date.now() - 5 * MIN, updatedAt: Date.now() - MIN, url: "https://github.com/example/example/actions/runs/7", ...over });
const thumbs = (over) => ({ id: "7", startedAt: Date.now() - 5 * MIN, updatedAt: Date.now() - MIN, made: 380, had: 32, failed: 0, shards: { 0: { total: 600 } }, ...over });

export function pipelines(fx) {
  const now = Date.now();
  const calm = ["first", "quiet"].includes(fx);
  const base = {
    now,
    github: { configured: fx !== "nogithub", runs: [] },
    shareIndex: { shares: calm ? [share("wedding-album", "Wedding · Sana & Kabir")] : [share("wedding-album", "Wedding · Sana & Kabir", failed(4, "Drive said: quota exceeded (403)")), share("office", "Office party")], jobs: [] },
    sharePreviews: { indexed: 1200, pending: calm ? 0 : 18, runs: [] },
    shareThumbs: { runs: [], files: 2140 },
    videoPreviews: { indexed: 64, failed: 0, runs: [], queue: null },
    images: { active: null, last: { status: "done", finishedAt: now - 6 * 60 * MIN, fileCount: 2140 } },
    changes: { checkedAt: now - 3 * MIN },
    alerts: { checkedAt: now - 200 * MIN, open: [{ id: "backup", name: "The daily backup", text: "It has not finished a run for days.", at: now - 200 * MIN }] },
  };
  if (calm || fx === "nogithub") return base;
  base.github.runs = [runner(), runner({ id: 8, kind: "video-previews", status: "queued" })];
  const day = 24 * 60 * MIN;
  base.shareThumbs.runs = [thumbs({ shardsTotal: 2, shards: { 0: { total: 300, finished: true }, 1: { total: 300 } } }), thumbs({ id: "6", startedAt: now - day, finishedAt: now - day, made: 120, had: 2020, failed: 2, bytesIn: 9e8, bytesOut: 2e8 })];
  Object.assign(base.sharePreviews, { keptOriginal: 31, runs: [{ id: "p1", startedAt: now - 2 * day, finishedAt: now - 2 * day, done: 18, kept: 4, skipped: 1 }] });
  base.shareIndex.jobs = [{ id: "i2", slug: "wedding-album", trigger: "changes", status: "done", startedAt: now - 60 * MIN, finishedAt: now - 58 * MIN }, { id: "i1", slug: "wedding-album", trigger: "schedule", status: "failed", error: "Drive said: quota exceeded (403)", startedAt: now - day, finishedAt: now - day }];
  if (fx === "many") {
    base.github.runs = [runner({ status: "completed", conclusion: "failure" }), runner({ id: 8, kind: "video-previews", status: "completed", conclusion: "success" })];
    base.shareThumbs.runs = [thumbs({ updatedAt: now - 60 * MIN })]; // a runner that crashed and never said so
    base.shareIndex.shares = [share("a", "Wedding · Sana & Kabir", failed(4, "Drive said: quota exceeded (403)")), share("b", "<b>A gallery with a long name</b> that goes on and on", failed(90, "job cursor missing")), share("c", "Office party", { active: { id: "j1", startedAt: now - 2 * MIN, phase: "walk" } })];
    base.videoPreviews.failed = 3;
    base.images.active = { id: "img1", status: "paused", progress: { done: 40 }, fileCount: 160 };
  }
  return base;
}

const LINES = [
  ["error", "drive", "Upload chunk rejected: Drive returned 403 quota", '{"status":403,"reason":"storageQuotaExceeded","slug":"himachal"}'],
  ["warn", "previews", "Preview job slow: 48 s for 12 files", ""],
  ["info", "share-previews", "Thumbnails: 412 of 600 done", ""],
  ["info", "share-index", "Share index rebuilt: 214 files", ""],
  ["error", "share-index", "share wedding-album: index failed", "Drive said: quota exceeded (403)"],
  ["info", "people", "Drop created: Himachal trip 2026 <b>with HTML</b>", ""],
];
const rows = Array.from({ length: 260 }, (_, i) => {
  const [level, area, message, detail] = LINES[i % LINES.length];
  return { id: 1000 - i, at: Date.now() - i * 11 * MIN, level, area, message, detail };
});

// GET /api/admin/logs. fx=refuse fails only for older pages.
export function logs(url, fx) {
  const get = (k) => url.searchParams.get(k) || "";
  const before = Number(get("before")) || Infinity;
  if (fx === "refuse" && before < Infinity) return null;
  if (fx === "first") return { rows: [] };
  const wanted = { warn: ["warn", "error"], error: ["error"] }[get("level")];
  return { rows: rows.filter((r) => r.id < before && (!wanted || wanted.includes(r.level)) && (!get("area") || r.area === get("area"))).slice(0, Number(get("limit")) || 200) };
}

const OWNER = { name: "Lena", contact: "mailto:lena@example.com", photoAt: 0, allowZip: true, showLocation: false, newBadges: true, albumMail: false, dark: false };
export const ownerSettings = (fx) => ({ ...OWNER, ...(fx === "dark" && { dark: true, showLocation: true, allowZip: false }) });
// PUT /api/admin/settings, with the server's own check of the contact link.
export function saveOwner({ send }, { photo, ...body }) {
  const contact = contactLink(body.contact);
  if (contact === null) return send(400, { error: "the contact link must be an email address or start with https://" });
  send(200, { ...OWNER, ...body, contact, photoAt: photo ? 1 : body.photoAt });
}
