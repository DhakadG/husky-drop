# husky-drop v3 — audit and overhaul plan

Written 2026-11-18 against `fix/net-still` at `22f9ad6` (plus the uncommitted
`driveEnsureFolder` work in `src/drive.js`). This folder is the plan for
taking the app from "v1 that grew" to a deliberate v3: what is wrong today,
file by file, what the system should look like instead, and the order to get
there without breaking the live service.

| File | What it covers |
| --- | --- |
| [README.md](README.md) | This file: owner decisions, fix-now list, target architecture, cross-file plan, roadmap, coverage |
| [01-backend.md](01-backend.md) | Every file in `src/` |
| [02-frontend.md](02-frontend.md) | Every page, module, stylesheet and asset in `public/` |
| [03-tooling.md](03-tooling.md) | Tests, runner scripts, workflows, config, docs |
| [04-ui-ux.md](04-ui-ux.md) | Why the UI reads as AI-generated, and the design language that replaces it |

01–03 list open security findings, so they are kept out of this public repo
until those findings are fixed. The owner holds them locally.

**Finding IDs.** Every finding is addressed as `<doc>:<file>#<n>`, e.g.
`B:drop-api#2` (01-backend, `src/drop-api.js`, item 2), `F:share.js#6`
(02-frontend), `T:workflows#2` (03-tooling), `U:§3.1` (04-ui-ux section).
Severity tags: **[bug] [sec] [perf] [debt] [ux] [ui] [v3] [product]**.

---

## 0. Owner decisions (answer these first)

Several recommendations are product calls, not engineering facts. Each has
a default (what this plan assumes) and what changes if you choose otherwise.

| # | Decision | Default in this plan | If you choose otherwise |
| --- | --- | --- | --- |
| D1 | Personal tool or product for others? | Personal tool: guest pages only serve guests; landing page is a one-screen "whose drop is this" note (`U:§1`, `U:§4.1`). | Product: add positioning page, multi-tenant auth and billing to phase 6; everything else stands. |
| D2 | Keep the basketball "court" drop page? | Retire it; list-first uploader (`F:drop.html#1`, `U:§4.3`). Engine, resume, ETA and folder walking are kept. **Not seen running** in this audit (no active drop link was reachable). | Keep it as an opt-in "fun mode" per link, lazy-loaded, off by default; phase 4 still builds the calm view as the default. |
| D3 | Fingerprinting (FingerprintJS Pro + OSS), LLM identity stitching, Clarity session replay | Remove all three (`B:identity#1`, `F:identity.js`, `B:worker#2`). Keep first-party device cookie, Google attribution, manual merges. | Keep behind a consent prompt with stated retention; Clarity never on `/admin`. Adds a consent component to phase 4. |
| D4 | Redirect-mode shares (public Drive folders) | Deprecate; migrate to gallery and revoke grants (`B:share-admin#4`). | Keep, but show a warning in the editor that PIN/expiry cannot be enforced once a guest has the Drive URL. |
| D5 | Image archive `replace` mode (overwrites originals) | Remove; `archive` mode gives the same saving with undo (`B:images#1`). | Keep, rules may not use it; typed confirmation per run. |
| D6 | Move state from KV to D1 (SQLite) | Yes (§3, §6). This is the biggest change and removes most workarounds in the codebase. | Stay on KV: phases 2–3 shrink to "per-link DOs + SQLite-backed counters"; pipeline-state workarounds stay. |
| D7 | Brand name | Drop "DropBox" (trademark) from code, titles, e-mails and the hostname; pick one name (e.g. `losthusky/drop`) (`B:util#10`). | — |
| D8 | Pipeline orchestration | Cloudflare Workflows (durable steps, retries, survives deploys) for share-index and runner dispatch (`B:share-index#4`). | Queues instead of Workflows; or keep self-continuation but fix the token it uses. |

---

## 1. Where v1 stands

**What is genuinely good and should survive v3:**

- The core idea: upload bytes go browser → Google, never through the Worker.
- The upload engine (`drop-queue.js`): lanes never blocked by failing files,
  backoff in the queue, dead-session restarts, stall watchdog, IndexedDB
  resume, honest ETA (`drop-eta.js`).
- The media cache ladder (`media-cache.js`): content-addressed keys, auth
  before cache, private bucket, small R2 footprint.
- Pure, DOM-free, tested logic: viewer engine, selection engine, gallery
  layout, video session, folder walk, ETA.
- Regression tests written by re-introducing real bugs, the `innerHTML` and
  promise audits, and the habit of writing down *why* (CHANGELOG, specs).

**What is wrong, in five themes:**

1. **KV used as a database.** Indexes are read-modify-write arrays, job lists
   and pipeline state are single JSON blobs, concurrency is handled with
   per-writer delta keys and serialising through a Durable Object, and every
   design decision is bent around 1,000 writes/day. Most of the complexity in
   `share-index`, `share-previews`, `previews`, `images`, `live-completions`
   and `store` exists for this reason.
2. **One global Durable Object does everything** — rate limits, PIN
   counters, live progress, completions, telemetry, People, logs, transcoder
   sockets — with important state held only in memory, which Cloudflare
   discards on hibernation, eviction and every deploy (`B:live#1`, `#2`).
3. **One credential does everything.** `ADMIN_TOKEN` is the admin password,
   the API bearer, every runner's credential and the root of every HMAC key
   (`B:auth#5`, `T:runners#1`).
4. **Duplication across files**: three Drive tree walkers, four GitHub
   clients, four media-type tables, three toast/gate/theme implementations,
   two telemetry pipelines per guest page, server logic copied into the
   browser with parity tests to keep them in sync (§4).
5. **A UI that reads as a generated template** — gradients, glass, blobs,
   eyebrows, icon tiles, mono pills, a custom cursor, bouncy motion, a
   basketball metaphor for uploading — with WCAG contrast failures underneath
   (`U:§2`).

The knowledge graph (`graphify-out/GRAPH_REPORT.md`) agrees: the largest
community holds 333 nodes at cohesion 0.02 (a big ball of backend functions
around `json()` (213 edges) and the router `api()` (122 edges)), which is
what a 115-route `if` chain plus string-routed DO calls looks like.

---

## 2. Fix now on v1 (before any v3 work)

Real defects that are cheap to fix and should not wait for the rewrite.
Each is one small PR with one regression check.

| ID | Defect | Where |
| --- | --- | --- |
| H1 | A `308` with no `Range` header is treated as "chunk fully received"; per Google's protocol it means nothing was persisted. | `F:drop-queue.js#1` — `putChunk` |
| H2 | Chunk sizes can stop being multiples of 256 KiB (`MEM_WINDOW / active`, `chunk / 2`). | `F:drop-state.js#1` |
| H3 | PIN lockouts and all rate limits live in DO memory and reset on hibernation/eviction/deploy. Back them with DO SQLite. | `B:live#1` |
| H4 | `logComplete` accepts any Drive file without a `dropLink` property and needs no PIN. | `B:drop-api#2` |
| H5 | `preflight` returns other uploaders' names and file ids. | `B:drop-api#3` |
| H6 | Client-error e-mail limiter keyed on attacker-chosen slug → unlimited mail. | `B:drop-api#4` |
| H7 | Clarity session replay injected into `/admin`. | `B:worker#2` |
| H8 | Share info panel exposes photo GPS to every viewer. | `B:share-media#1` |
| H9 | Dismissing an identity suggestion never works (DELETE body not parsed in the DO). | `B:live-diagnostics#1` |
| H10 | Upload WebSocket is unauthenticated; anyone with a slug can spoof the admin Live view. | `B:live#3` |
| H11 | Admin sign-in says the session lasts 30 days; it is 7. | `F:admin.html#1` |
| H12 | Folder cards can keep a loading bar forever. | `F:share.js#6` |
| H13 | `ensureLinkFolderDirect` swallows a failed KV write → next upload creates a duplicate folder. | `B:drive#4` |
| H14 | `driveFileMeta` turns 401/429/5xx into "file not found". | `B:drive#2` |
| H15 | KV TTL drift: extending a link makes its stats expire on the old date. | `B:admin-api#3` |
| H16 | `folderFid` falls back to the literal secret `"dev"`. | `B:share#4` |
| H17 | `wrangler dev` reads and writes production KV (`"remote": true`). | `T:wrangler.jsonc#1` |
| H18 | Inline originals served `public, max-age=86400`; should be `private`. | `B:share-media#2` |
| H19 | `scheduled()` does not catch `runDueRules`. | `B:worker#6` |
| H20 | Finish or drop the WIP `driveMergeFolders` (no paging, unencoded ids, no route). | `B:drive#6` |

---

## 3. v3 target architecture

```
                         ┌──────────────────────────────── Cloudflare ─────────────────────────────────┐
 guest browser ──HTTPS──▶│ Worker (router table: method + URLPattern + auth kind + ban check)          │
   │                     │   ├─ static assets: content-hashed, immutable (dist/)                       │
   │                     │   ├─ /api/drop/*  ──RPC──▶ LinkRoom DO (one per drop link)                  │
   │  bytes, resumable   │   │                         live sessions · budgets · PIN counters (SQLite)  │
   └──────PUT───────────▶ Google Drive (unchanged)     folder locks · completion log                   │
                         │   ├─ /api/share/* ──▶ D1 (shares, files, folders, previews) + R2 ladder     │
 admin browser ──WS─────▶│   ├─ /api/admin/* ──▶ D1 · AdminHub DO (admin sockets, deltas from rooms)  │
                         │   ├─ /api/runner/* (runner token) ──▶ D1 + Pipelines DO (runner sockets)    │
                         │   └─ Workflows: share-index, preview dispatch, image jobs, nightly sweeps    │
                         │ D1: links, shares, uploads, files, folders, previews, jobs, events,         │
                         │     telemetry, logs, people, bans, admin_sessions                           │
                         │ R2: media/<fileId>/<variant>-<rev> (unchanged)  KV: tiny caches only        │
                         └─────────────────────────────────────────────────────────────────────────────┘
 GitHub runners ──runner token──▶ /api/runner/*  ;  bytes ⇄ Google Drive directly (resumable session + signed URL)
```

### 3.1 Data (D1)

Core tables (sketch; types and indexes go in the spec):

```
links(slug PK, label, folder_id, folder_name, state, expires_at, pin_hash, pin_salt,
      require_auth, settings_json, theme_json, notify_json, created_at, archived_at)
uploads(link_slug, file_id, name, size, mime, uploader, session_id, last_modified, at,
      PK(link_slug, file_id))                       -- replaces recent:<slug> + completed_files
shares(slug PK, label, mode, require_auth, allow_zip, pin_hash, pin_salt, token_epoch,
      expires_at, theme_json, index_schedule, created_at, archived_at)
share_roots(share_slug, folder_id, position, name)
folders(share_slug, folder_id, parent_id, name, path, is_root, PK(share_slug, folder_id))
files(file_id PK, folder_id, name, size, mime, rev, modified_at, width, height,
      duration_ms, has_thumb)                       -- replaces stats/<slug>.files.json
previews(file_id, kind 'webp'|'video720', rev, drive_id, size, w, h, ms, skip, at,
      PK(file_id, kind))                            -- replaces previews:index, share-previews:index
jobs(id PK, kind, subject, status, trigger, cursor_json, progress_json, error,
      created_at, started_at, finished_at)          -- replaces share-index:jobs, images:jobs
events(id PK, at, type, slug, person_key, email, device, payload_json)
telemetry(id PK, at, kind, slug, session_id, events_json)
logs(id PK, at, level, area, message, detail)
people_aliases(key PK, email, at); bans(kind, value, reason, at, PK(kind, value))
admin_sessions(id PK, created_at, expires_at, revoked_at, user_agent)
```

Folder stats become queries (subtree totals with a recursive CTE, or a
`folder_stats` table maintained by the index workflow). Share stats, link
stats and the time series are `GROUP BY` over `uploads` and `events`.

### 3.2 Durable Objects

- **LinkRoom** (`idFromName(slug)`): upload sockets, live sessions, budget
  accounting, PIN failure counters, folder-creation locks; writes completions
  straight to D1. Serial per link, no cross-link contention, state in its own
  SQLite so hibernation and deploys lose nothing.
- **AdminHub** (singleton): admin sockets only; rooms and pipelines publish
  small deltas to it.
- **Pipelines** (singleton): transcoder sockets and live run state.
- All calls use **DO RPC** (methods on the stub), not string-routed `fetch`.

### 3.3 Identity, auth and keys

- `keys.js`: one master secret (`APP_SECRET`), per-purpose keys derived with
  HMAC (`"viewer:v1"`, `"oauth-state:v1"`, `"drop-pass:v1"`, `"share-pass:v1"`,
  `"download:v1"`, `"media:v1"`, `"admin-session:v1"`). Payloads carry the
  purpose; verify checks it. `CryptoKey`s cached per isolate.
- **Drop pass / share pass**: issued by `/verify` after PIN (and sign-in if
  required), HttpOnly `__Host-` cookie, 12 h. Every later call checks one HMAC;
  PBKDF2 runs once per visit; PINs never sit in browser storage.
- **Admin**: Google sign-in for `ADMIN_EMAIL` as the primary path; sessions are
  rows in `admin_sessions` (revocable, "sign out everywhere"). The admin
  token becomes a break-glass login, not the API credential.
- **Runner token**: separate secret, only valid on `/api/runner/*`.
- OAuth `state` bound to a nonce cookie; PKCE.

### 3.4 Pipelines

- Cloudflare **Workflows** drive share indexing (one step per folder page,
  retries built in), preview dispatch and image jobs. No `SELF` loop, no
  `resumeStalledJobs`, no job-ops serialisation.
- Pending work is a D1 query (`files` left join `previews`), so the three
  separate crawlers go away (`B:previews#1`, `B:images#2`).
- Runners call one API (`GET /api/runner/work`, `POST /api/runner/report`),
  download originals with a short-lived signed URL and upload results to a
  Drive resumable session the Worker mints (§4.4).
- Drive change detection on a 5–15 min cron (or `changes.watch` push), not
  piggy-backed on gallery page views (`B:share-changes#2`).

### 3.5 Frontend

- Authoring stays vanilla ES modules, no framework. A ~40-line build copies
  `public/` → `dist/`, hashes file names, rewrites references and emits
  `modulepreload` links (`F:§Page weight#6`).
- `public/lib/`: `dom.js` (esc, reconcile, h), `format.js` (Intl-based bytes,
  dates, durations), `toast.js`, `dialog.js`, `gate.js`, `theme.js`,
  `api.js` (fetch wrapper with error mapping), `telemetry.js`.
- `shared/`: modules imported by **both** the Worker and the browser
  (§4.1).
- Stylesheets split per page on one token set (`U:§3.1`, `U:§6`).

---

## 4. Cross-file plan

Each item removes duplication or a cross-cutting weakness spanning several
files. The detail files point here with "↔ README §4".

### 4.1 Shared module

`shared/` (plain ES modules, no DOM, no env) imported by `src/` (Wrangler
bundles it) and served to the browser:
`format.js` (`fmtBytes`/`fmtBytesServer`, dates), `media-types.js` (§4.6),
`images-plan.js` (estimate + skip rules now duplicated in `src/images.js` and
`public/admin-images-plan.js`), `person-key.js` (now in `src/people.js` and
`public/admin-activity.js`), `limits.js` (chunk sizes, caps, retention).
Deletes the parity tests (`T:tests#7`).

### 4.2 Credentials and keys

See §3.3. Files: `src/auth.js`, `src/share-token.js`, `src/share.js`
(`folderFid`), `src/share-index.js` (`folderFid`), `src/worker.js`
(`isAdmin`, transcoder socket), `src/store.js` (`gatePin`), every gated
handler in `drop-api.js`, `share.js`, `share-media.js`, `share-zip.js`,
`share-stats.js`; client: `drop.js`, `drop-state.js`, `drop-queue.js`,
`share.js`, `share-download.js`, `share-select.js` (stop sending `pin`).

### 4.3 Runner credentials

New `RUNNER_TOKEN` secret, `/api/runner/*` routes, all four runner scripts
and workflows switch to it; `HUSKY_ADMIN_TOKEN` is removed from GitHub.
Files: `src/worker.js` (route table), `src/previews.js`,
`src/share-previews.js`, `src/images-run.js`, `src/pipelines.js`,
`scripts/transcode-*.mjs`, `.github/workflows/transcode-*.yml`.

### 4.4 Runners talk to Drive directly

The Worker never buffers runner bytes: `GET /api/runner/source/:id` returns a
short-lived signed redirect URL (or the runner holds its own Drive
credential — decide in the spec), and `POST /api/runner/upload-session`
mints a Drive resumable session the runner PUTs to, exactly like the drop
page. Removes the 40–90 MB `arrayBuffer()` + `Blob` copies in
`putPreview`, `putSharePreview`, `putImageResult`, and the proxying in
`previewSource`/`imageSource`.

### 4.5 One Drive tree

`share-index` (rows in D1) is the only walker. `previews.scanShares`
(depth 3), `images.walk` (depth 8, 5,000 cap), `share.shareSummary`'s
fallback walk and `pipelines.js` legacy branches read rows instead. Image
jobs on folders outside any share run the same indexing workflow on an
"ad-hoc root".

### 4.6 One media-type module

One table of extensions → family (photo, raw, heic, tiff, video, audio,
pdf, other), browser-decodable flag, preview-wanted rule, inline-safe rule,
download-allowed rule. Replaces `RAW_EXT` in `src/images.js`,
`RAW_EXTENSIONS` in `src/exif.js`, `typeOf`/`wantsPreview` in
`src/share-previews.js`, `INLINE_SAFE` in `src/share-media.js`, the
blocklists in `src/share-token.js`, `FAMILY_EXT` in
`public/drop-utils.js`, `iconFor`/`fileKind` in `public/share.js`.

### 4.7 One Drive client

`driveRequest(env, path, opts)` with retries, typed errors and subrequest
accounting (`B:drive#3`). Every Drive `fetch` in `drive.js`, `drop-api.js`
(resumable session), `media-cache.js`, `share-media.js`, `share-zip.js`,
`share-changes.js`, `share-previews.js`, `previews.js`, `images-run.js`
goes through it.

### 4.8 One GitHub client

`src/github.js` with dispatch, list runs, cancel, timeouts and the repo from
one env var. Replaces the helpers in `previews.js`, `share-previews.js`,
`images-run.js`, `pipelines.js`.

### 4.9 Delete the no-DO fallbacks

Every `if (env.LIVE_TRACKER) … else KV` branch and every "SQLite
unavailable" path (`store.js`, `drop-api.js`, `share.js`, `share-media.js`,
`share-index.js`, `previews.js`, `share-previews.js`, `live-analytics.js`,
`applog.js`); the smoke test gets a fake DO (`T:tests#4`).

### 4.10 One gate, theme, toast and dialog

`public/lib/gate.js`, `theme.js`, `toast.js`, `dialog.js` replace the copies
in `drop.js`, `drop-utils.js`, `share.js`, `share-utils.js`, `admin.js` and
every native `alert/confirm/prompt` (`F:admin.js#3`).

### 4.11 One telemetry pipeline

One client module, one endpoint, operational events only. Removes
`drop-trekker.js`, `share-trekker.js`/`share-beacon.js` duplication, the
40-call fan-out in `dropTrack`/`shareTrack`, and (per D3) Clarity,
FingerprintJS and `identity.js`.

### 4.12 One origin variable

`PUBLIC_ORIGIN` replaces the production URL hard-coded in
`drop-api.js`, `previews.js`, `images-run.js`, `SELF_ORIGIN`, workflow
`HUSKY_ORIGIN`, and CONTEXT.

---

## 5. Roadmap

One concern per PR, as the repo already works. Every PR updates API.md /
CHANGELOG.md and leaves a check that fails if it regresses.

### Phase 0 — groundwork (no behaviour change)

| PR | Change | Acceptance |
| --- | --- | --- |
| 0.1 | Normalise line endings to LF (`git add --renormalize .`), delete the CRLF note in CONTEXT | `git ls-files --eol` shows no `crlf` in the index |
| 0.2 | `npm test` → `node --test scripts/`; delete `ui-v3-test.mjs` style assertions | all tests run in one command, failures all reported |
| 0.3 | Remove `"remote": true` from KV; local dev uses a preview namespace | `wrangler dev` cannot reach production KV |
| 0.4 | Delete dead code: `src/index.js`, `/api/share/thumb` + `shareThumbnail`, `migrate-r2.mjs`, `migratePreviewsToDrive`, `sweepStaleTiers`, legacy `ev:*` migration, legacy colour migration (after a one-off data migration), unused CSS classes | tests green; `grep` finds no references |

### Phase 1 — fix-now list (§2, H1–H20)

One PR per row; each with its regression check. Probe production after each.

### Phase 2 — security and credentials (§4.2, §4.3)

| PR | Change | Acceptance |
| --- | --- | --- |
| 2.1 | `keys.js` with per-purpose derivation; dual-verify old signatures for 30 days | old media URLs still load; new tokens fail verification under another purpose |
| 2.2 | Drop pass / share pass cookies; clients stop sending PINs | no `pin` in any request body after `/verify`; PBKDF2 once per visit |
| 2.3 | Runner token + `/api/runner/*`; workflows switched; admin token removed from GitHub | runner with admin token gets 401 on runner routes and vice versa |
| 2.4 | Admin sessions table + "sign out everywhere"; OAuth nonce + PKCE | copied cookie stops working after sign-out-everywhere |
| 2.5 | `cleanText` strips `\p{Cf}`; `timingSafeEqual` on digests; `__Host-` cookies | test with `‮` file name |

### Phase 3 — data and backend structure (§3.1, §3.2, §4.4–4.9)

| PR | Change | Acceptance |
| --- | --- | --- |
| 3.1 | Router table (`URLPattern`, auth kind, ban flag) — same routes | route test enumerates the table; 405 on wrong method |
| 3.2 | `driveRequest` client + `github.js` | Drive 429 retried in tests |
| 3.3 | D1 schema + dual-write for links/shares/uploads (§6) | nightly diff job: KV vs D1 identical for 7 days |
| 3.4 | Read path switched to D1; KV writes off | overview endpoint is O(1) queries |
| 3.5 | LinkRoom DO with SQLite counters; completions to D1 on arrival | deploy mid-upload loses no completions (test with a forced eviction) |
| 3.6 | `files`/`folders`/`previews` tables + share-index as a Workflow | 20k-file share indexes without quadratic chunks; job survives a deploy |
| 3.7 | Previews and image archive read pending work from D1; delete `scanShares`, `walk` | videos at any depth get previews |
| 3.8 | Runners move bytes directly to/from Drive | no runner route reads a body over 1 MB |
| 3.9 | Delete no-DO fallbacks; smoke test with fake DO | coverage of production code paths only |

### Phase 4 — guest UI (04-ui-ux)

| PR | Change | Acceptance |
| --- | --- | --- |
| 4.1 | Tokens + delete gradients/glass/blobs; self-hosted or system fonts | contrast checker passes AA on all text tokens |
| 4.2 | Build step: hashed assets, split stylesheets, `modulepreload` | repeat visit makes 0 asset revalidations |
| 4.3 | Shared gate/theme/toast/dialog (`§4.10`) | one implementation each |
| 4.4 | Drop page: list-first uploader (D2) | Playwright: 375 px and 1280 px, add → upload → done on fixtures; no horizontal overflow |
| 4.5 | Gallery: dark surface, one toolbar row, folder rows, no fx/cursor/GSAP | Lighthouse perf ≥ 90 on fixtures at 375 px |
| 4.6 | Viewer: 4-button chrome, CSS filmstrip (drop Swiper), GPS opt-in | keyboard-only walkthrough passes |
| 4.7 | Telemetry consolidation (§4.11) and D3 removals | one telemetry endpoint; no third-party script on guest pages |

### Phase 5 — admin UI

| PR | Change | Acceptance |
| --- | --- | --- |
| 5.1 | 5-item nav with real links; Home view | back/forward and middle-click work |
| 5.2 | Drops/Shares as tables with "…" menus | 300 links render under 100 ms |
| 5.3 | Create/edit forms grouped, presets; defaults agree with API | form defaults == API defaults (test) |
| 5.4 | System tab (pipelines + previews + archive + log) fed by the Pipelines DO socket | no polling while the socket is connected |

### Phase 6 — finish

Landing/privacy/terms rewrite (D1), README screenshots regenerated from
fixtures, CONTEXT/ARCHITECTURE/SECURITY rewritten for v3, CHANGELOG split by
quarter.

---

## 6. KV → D1 cutover and rollback

The service is live and every merge deploys, so the move is staged:

1. **Schema + backfill.** Add D1 binding and migrations. A one-off admin
   route (or script against the bindings) copies `link:*`, `share:*`,
   `recent:*`, `stats:*`, DO `completed_files`, the preview/job blobs and R2
   `stats/*.files.json` into tables. Idempotent (upserts), resumable by
   cursor.
2. **Dual write.** Every write path writes KV (as today) and D1. Reads stay
   on KV. A nightly job diffs the two and logs mismatches to the app log.
3. **Shadow read.** Reads go to D1 behind a flag (`DATA_SOURCE=d1|kv`) for
   admin routes first, guest routes second; results compared against KV in
   the log for a few days.
4. **Switch.** Flip the flag for everything. KV writes continue for one more
   week (cheap insurance).
5. **Stop KV writes**, keep KV read-only for 30 days, then delete the keys
   (and the dual-write code) in one PR.

**Rollback** at any step before 5 is flipping `DATA_SOURCE` back to `kv`;
KV has been written all along. After step 5, rollback means re-running the
backfill in the other direction, so step 5 waits until two clean weeks of
D1-only reads.

---

## 7. Coverage of this audit

Honest account of how each part was examined. "Read" = every line read;
"read in part" = structure, key paths and the parts relevant to findings
read, the rest skimmed; "pattern" = examined with searches/metrics rather
than line by line; "binary" = image/font/fixture, checked for purpose only.

| Area | Files | Depth |
| --- | --- | --- |
| `src/` | all 33 | **Read** (every file end to end) |
| Guest pages, shared JS | `public.js`, `identity.js`, `skeleton.js`, `drop.html`, `drop.js`, `drop-queue.js`, `drop-state.js`, `drop-render.js`, `drop-resume.js`, `drop-live.js`, `drop-report.js`, `drop-utils.js`, `drop-trekker.js`, `adaptive-concurrency.js`, `drop-eta.js`, `share.js`, `share-download.js`, `share-viewer.js`, `admin.html` | **Read** |
| Drop court | `drop-court.js`, `drop-court-shots.js`, `drop-court-ball.js`, `drop-court-physics.js`, `drop-bench.js`, `drop-batch.js`, `drop-walk.js` | Read in part (headers, structure, render loop, DOM writes) |
| Share modules | `share-viewer-panels.js` (first 200 lines), `share-fx.js` (cursor section), `share-viewer-engine/-state/-assets/-info/-strip/-video.js`, `share-preview.js`, `share-video-session.js`, `share-select.js`, `share-selection-engine.js`, `share-cache.js`, `share-beacon.js`, `share-trekker.js`, `share-state.js`, `share-utils.js`, `share-access.js`, `share-smart-header.js`, `share-gallery-layout.js`, `share.html` | Read in part (headers, function inventory, imports, key paths) |
| Admin modules | all 18 `admin*.js` | Read in part (function inventory, endpoints, dialogs, polling) — `admin.html` read in full |
| Static pages | `index.html` (read), `privacy.html`, `terms.html` (claims extracted) | Read / pattern |
| CSS | `style.css`, `drop.css`, `drop-side.css` | Pattern (token, gradient, blur, shadow, radius, focus, dark-mode counts; section map; unreferenced-class scan) |
| Vendor | `vendor/*`, `vendor-fp.js` | Purpose and load order only |
| Assets | `icons.svg`, favicons, logos, `docs/assets/readme/*.png` (drop-page viewed) | Binary / purpose |
| Tests | 47 `*-test.mjs`, `smoke-test.mjs`, `dev-fixture-server*.mjs` | Read in part (style, headers, assertion kinds; `ui-v3-test`, `plan-policy-test`, `docs-test` read) |
| Runner scripts | `transcode-*.mjs`, `lib/image-decode.mjs` | Pattern (auth, endpoints, sizes) via the server routes they call |
| Review tooling | `scripts/review/*`, `review-test.mjs` | Purpose only (documented in REVIEW.md) |
| Workflows | `ci.yml`, `transcode-share-previews.yml` read; others pattern (secrets, pins, runtime, installs) | Read / pattern |
| Config | `package.json`, `wrangler.jsonc`, `wrangler.example.jsonc`, `eslint.config.js`, `.gitignore`, `.gitattributes` | Read |
| Docs | `CONTEXT.md`, `SECURITY.md` read; `README.md`, `RUNBOOK.md`, `DEPLOY.md`, `API.md`, `ARCHITECTURE.md`, `EMAIL.md`, `REVIEW.md`, `CHANGELOG.md`, archive, specs | Read / cross-reference only |
| Running app | landing, closed drop/share, admin sign-in (production); gallery + viewer at 1280/375 px (fixtures) | Observed. **Not observed:** an active drop page (court), signed-in admin. |

Before acting on a "read in part" finding, open the file and confirm it; the
"Read" rows have line-level evidence behind each item.

**Build plan:** [`DESIGN-TO-CODE.md`](DESIGN-TO-CODE.md) has the PR order, model routing, fixture previews and the endpoints to add. Start there after [`NEXT-SESSION.md`](NEXT-SESSION.md).
