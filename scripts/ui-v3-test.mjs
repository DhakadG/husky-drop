#!/usr/bin/env node
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

const css = await read("public/style.css");
assert.match(css, /--grad:\s*linear-gradient\(120deg/, "plan 00 uses the 120-degree signature gradient");

const workerSource = (await Promise.all(["worker", "drop-api", "admin-api"].map((n) => read(`src/${n}.js`)))).join(" ");
const liveSource = (await Promise.all(["live", "live-completions"].map((n) => read(`src/${n}.js`)))).join(" ");
const shareSource = await read("src/share-admin.js");
const storeSource = await read("src/store.js");
assert.match(workerSource, /\/api\/admin\/events/, "plan 09 registers activity pagination");
assert.match(workerSource, /\/api\/admin\/drive\/folders/, "plan 09 registers Drive folder browsing");
assert.match(liveSource, /speedHist/, "plan 09 retains live speed history");
assert.match(liveSource, /recentDone/, "plan 09 retains recently completed transfers");
assert.match(liveSource, /role === "admin"[\s\S]*?safeSend\(server,\s*\{[^}]*recent:\s*this\.recentDone/, "initial admin WebSocket snapshots include recent completed transfers");
assert.match(liveSource, /newBySession/, "completion batches retain separate activity counts for concurrent upload sessions");
assert.match(liveSource, /type:\s*"sessionclose"[\s\S]*?sessionId:\s*session\.id/, "terminal live progress writes an automatic completed-session activity event");
assert.match(shareSource, /recentViewers/, "plan 09 exposes recent identified share viewers");
assert.match(storeSource, /text:\s*msg\.text/, "transactional emails include a plain-text alternative");
assert.match(storeSource, /Resend rejected email/, "notification provider rejections are logged without breaking uploads");








const dropJs = (await Promise.all(["drop", "drop-state", "drop-queue", "drop-render", "drop-live", "drop-resume", "drop-report", "drop-utils", "drop-up-v3", "drop-gate-v3"].map((n) => read(`public/${n}.js`)))).join("\n");
assert.match(dropJs, /await filesFromDrop\(e\.dataTransfer\)/, "drops go through filesFromDrop (its fallback is exercised in drop-walk-test)");
assert.match(dropJs, /queuePaused: false/, "plan 08 tracks queue pause state");
assert.match(dropJs, /function toggleQueuePause\(/, "plan 08 implements queue pause and resume");
assert.match(dropJs, /paused:\s*st\.queuePaused/, "plan 08 reports queue pause state to the live admin feed");
assert.match(await read("public/state-v3.js"), /budgetHit/, "plan 08 handles real backend budget limits");
assert.match(dropJs, /fileId: item\.fileId \|\| "",\s*sessionId,/, "completion logging includes the upload session id");
assert.match(dropJs, /setState\(item, "done"\);\s*\n\s*sendLive\(true\)/, "final Drive verification forces a terminal live update");
const queueJs = await read("public/drop-queue.js");
assert.match(queueJs, /item\.reprobe = !!item\.uri/, "after a cancel Drive says how much it kept; the browser sent more");
assert.doesNotMatch(queueJs, /\.uri = d\.sessionUri/, "a late answer never replaces the address a file is sent to");
assert.match(queueJs, /const gone = \(\) => item\.run !== run/, "a canceled upload that goes again does not wake the first one too");
const uploadFileSrc = queueJs.slice(queueJs.indexOf("async function uploadFile"), queueJs.indexOf("export function sessionBody"));
assert.doesNotMatch(uploadFileSrc, /await sleep\(/, "a backoff never sleeps inside a lane");
assert.match(uploadFileSrc, /isTransient\(err\) && \+\+item\.retries <= MAX_RETRIES\) return park\(item, err\)/, "a transient failure parks the file and frees its lane");
assert.match(queueJs, /q\.state === "queued" && !\(q\.retryAt > now\)/, "pump skips files still waiting out a backoff");
assert.match(queueJs, /armRetry\(now\)/, "a parked file wakes the queue when its backoff ends");
assert.match(uploadFileSrc, /item\.restarts = \(item\.restarts \|\| 0\) \+ 1\) <= 3/, "a session Drive keeps forgetting cannot loop without a pause");
assert.match(dropJs, /dupes \+= \(await preflightBatch\(batch\)\) \|\| 0;\s*for \(const item of batch\) if \(item\.state === "checking"\) setState\(item, "queued"\);\s*pump\(\);/, "each preflight batch starts uploading as soon as it is checked");
assert.match(await read("src/util.js"), /"media-src 'self' blob:"/, "the CSP lets the batch read a frame from a local video (blob:)");

console.log("UI v3 structure tests passed");
