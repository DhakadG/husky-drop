// Fake video previews for /admin/previews. The shapes copy src/previews.js and the live state of src/live.js.
// ?fx=quiet has nothing to do, many a run that goes, first no folder list yet, refuse a refused start.
const MIN = 60_000;
const back = (min) => Date.now() - min * MIN;
const folder = ([slug, label], folderId, parentId, name, [videos = 0, ready = 0, failed = 0] = []) => ({ slug, label, folderId, parentId, name, depth: 0, videos, ready, failed, pending: videos - ready - failed, bytes: videos * 4e8, previewBytes: ready * 3e7 });
const FOLDERS = [
  folder(["wedding-album", "Wedding · Sana & Kabir"], "w", null, "Wedding"),
  folder(["wedding-album", "Wedding · Sana & Kabir"], "w1", "w", "Day 1", [24, 24]),
  folder(["wedding-album", "Wedding · Sana & Kabir"], "w2", "w", "Day 2", [40, 12, 2]),
  folder(["wedding-album", "Wedding · Sana & Kabir"], "w3", "w2", "Ceremony with a long folder name", [6, 0, 0]),
  folder(["himachal-trip", "Himachal trip 2026"], "h", null, "Himachal", [9, 9]),
  folder(["office", "Office <b>party</b>"], "o", null, "Office", [1, 0, 1]),
  folder(["empty", "Only photos"], "e", null, "Only photos"),
];
const sum = (rows) => Object.fromEntries(["videos", "ready", "pending", "failed", "bytes", "previewBytes"].map((k) => [k, rows.reduce((t, r) => t + r[k], 0)]));
const FAILED = [
  { id: "f1", name: "IMG_4411.MOV", error: "ffmpeg: moov atom not found", tries: 3, at: back(300) },
  { id: "f2", name: "f2", error: "Drive download failed", tries: 1, at: back(3000) },
];
const RUNS = [
  { id: "r2", trigger: "workflow_dispatch", startedAt: back(300), finishedAt: back(291), done: 2, skipped: 1, bytes: 9e8, previewBytes: 7e7, items: [{ id: "a", name: "IMG_4409.MOV", ok: true, size: 5e8, previewSize: 4e7, ms: 60_000 }, { id: "b", name: "IMG_4410.MOV", ok: true, size: 4e8, previewSize: 3e7, ms: 50_000 }, { id: "f1", name: "IMG_4411.MOV", ok: false, error: "ffmpeg: moov atom not found" }] },
  { id: "r1", trigger: "schedule", startedAt: back(1440), finishedAt: back(1440), done: 0, skipped: 0, bytes: 0, previewBytes: 0, items: [] },
];
const worker = (name, stage, percent) => ({ fileId: name, name, size: 4e8, stage, percent, speed: "2.1x", fps: 60, etaSec: 40 });
const LIVE = { active: true, runId: "9", trigger: "manual", runners: { 0: {}, 1: {} }, shards: 2, parallel: 4, total: 46, done: 17, skipped: 1, bytesIn: 6.8e9, bytesOut: 5.1e8, startedAt: back(12), recent: [{ name: "IMG_5000.MOV", ok: true, size: 4e8, previewSize: 3e7, ms: 9000 }, { name: "IMG_4999.MOV", ok: false, error: "Drive download failed" }], workers: { "0:0": worker("IMG_5001.MOV", "transcoding", 64), "0:1": worker("A video with a very long file name that does not fit.mp4", "downloading", 20), "1:0": worker("IMG_5003.MOV", "uploading", 95) } };

function overview(fx, rows, failed) {
  const none = fx === "first";
  const run = fx === "many";
  const drive = none ? { totals: { videos: null, ready: null, pending: null, failed: 1, bytes: 0, previewBytes: 9e8 }, folders: null, runs: [] } : { totals: sum(rows), folders: rows, runs: RUNS };
  return { ...drive, foldersLoading: none, failed, orphans: none ? 0 : 3, queue: { folderIds: ["w2"], fileIds: [], limit: 40 }, active: run ? { id: 9, status: "in_progress" } : null, live: run ? LIVE : { ...LIVE, active: false, workers: {}, runners: {} }, nextRunAt: Date.now() + 300 * MIN, dispatchConfigured: true };
}

export function previewsFixture(path, fx) {
  const rows = fx === "quiet" ? FOLDERS.filter((f) => f.ready === f.videos) : FOLDERS;
  const failed = fx === "quiet" ? [] : FAILED;
  const answers = {
    overview: () => overview(fx, rows, failed),
    coverage: () => ({ totals: sum(rows), folders: rows, failed, orphans: 3, unreadable: fx === "first" ? ["Private folder"] : [], tooDeep: 0 }),
    cancel: () => ({ ok: true, cancelled: fx === "many" }),
    retry: () => ({ ok: true, failed: 1 }),
  };
  return answers[path.slice("/api/admin/previews/".length)]?.() || null;
}
