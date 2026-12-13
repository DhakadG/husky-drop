# Discovery inventory (persistent checkpoint)

Foundation session for the platform rebrand and redesign. This file is the
checkpoint: every route, module, control and piece of evidence lands here as it
is found, so nothing depends on chat context.

## Baseline (2026-12-12)

- Branch `fix/net-still`, working tree clean at session start.
- `docs/v3/` and the `driveEnsureFolder` work in `src/drive.js` are already
  committed (`d570a14`, `80ebcec`), so the brief's "untracked / uncommitted"
  note is stale.
- Final check: `git status` shows only the untracked `docs/v3/_discovery/`.

## Decisions

| ID | Decision |
| --- | --- |
| D1 | Personal tool. Guest pages serve guests only. |
| D2 | Retire the court page. The default is a list-first uploader; the court survives at most as an opt-in fun mode. |
| Polarity | As in `04-ui-ux.md`: the guest gallery is dark and photo-neutral; admin supports light and dark. |
| Notion | A private draft page, "Platform v3 — Discovery", holding the database "Platform v3 — Feature Wiki" and later the Brand page. |
| Figma | Existing file `Projects` (`yexo1dZKy0wzCaqS8uWooD`), node `288:1229` only. The 8 "pages" become top-level Sections there. Variables are file-wide and get a `platform-v3/` prefix. |
| Skills | Installed globally: impeccable, web-design-guidelines, refactoring-ui, oil-ui, emil-design-eng. |
| D7 | Brand name: decided in Phase N. Until then, "the platform". |

## Backend decisions that force UI states (README §0)

- D3: fingerprinting and Clarity are removed. Identity is a first-party cookie plus optional Google sign-in, so the UI needs a sign-in gate state.
- D4: redirect shares are deprecated. Admin needs a migration notice; guests never see Drive URLs.
- D5: image `replace` mode is removed. Archive mode with undo needs undo UI.
- D6: KV moves to D1. Nothing visible changes; admin lists can paginate and query.
- D8: Workflows for pipelines. Job states are walk/warm/done, retrying, failed.
- From CONTEXT: upload resume (IndexedDB), preview lag (RAW/HEIC previews arrive nightly), PIN plus expiry gates, Google sign-in gate.

## Row assignment

Subagents return rows keyed by `file:line` and control. `W-*` IDs are assigned
here only.

## Raw discovery files (full row-level evidence, `file:line`)

All 8 code-reading agents finished on 2026-12-12. Each read its files end to end.

| File | Scope | Counts |
| --- | --- | --- |
| `raw/agent1-routes.md` | `worker.js`, `API.md`, cron, workflows, e-mails | 119 routes (7 page/static, 112 API: 3 websocket, 10 public drop, 16 public share, 7 auth, 76 admin); 15 background jobs (4 cron tasks, 4 Worker chains, 7 GitHub workflows); 5 e-mails, all to `NOTIFY_TO`; 22 routes missing from API.md, 0 in the other direction |
| `raw/agent2-findings.md` | `docs/v3` 01–04 + README | 437 findings: B 148, F 105, T 47, U 117, H 20 |
| `raw/agent3-pages.md` | 6 HTML pages, `public.js`, `identity.js`, `skeleton.js` | sections: index 7, drop 6, share 9, admin 10 (+13 tab panes, 5 dialogs), privacy 2, terms 2; 25 brand mentions on 22 lines |
| `raw/agent4-share.md` | `share.js` + 14 `share-*` gallery modules | 58 rows |
| `raw/agent5-viewer.md` | 8 `share-viewer*` modules | 63 rows |
| `raw/agent6-admin1.md` | `admin.html`, admin, state, links, detail, shares, live, folders, chart | 89 rows; 1 native `alert` (`admin-shares.js:81`) |
| `raw/agent7-admin2.md` | activity(+tools), people(+profile), images(+plan, rules), previews, pipelines, logs | about 105 rows; 10 native dialogs |
| `raw/agent8-drop.md` | 17 `drop*` modules + `adaptive-concurrency.js` | 51 rows + a 6-row court table |

### Headline problems reported by the agents (to verify and turn into rows)

- **Viewer:** Back never closes the viewer and there is no deep link. Zoom never fetches the original on touch (`share-viewer-panels.js:473`). Shortcuts die after a toolbar click (`share-viewer.js:198`). The filmstrip goes stale on paged folders (`share-viewer-strip.js:17`). The status pill shows "Full-resolution intent". Raw GPS is shown.
- **Gallery:** counts mix subfolders with the current folder. "counting" can stick forever. A filter can blank a folder with no message. Cards are not keyboard-focusable. Raw "HTTP 5xx" reaches toasts. Sign-in plus PIN shows the PIN field with no submit button. "Load next" fails after the folder token expires (about 15 min). The owner's name is never shown.
- **Drop:** "Retry failed" re-queues skipped and canceled files. One canceled file prevents done. Raw error text ("upload HTTP 403"). The budget notice never clears. Drag-drop and per-file cancel live inside court modules.
- **Admin 1:** many actions skip the `res.ok` check and there is no toast system. Some risky one-click actions have no confirmation. Live cards rebuild every 1 s. Tabs are buttons, not URLs. Pipelines is missing from the mobile More sheet. Shares have no detail page.
- **Admin 2:** "Load earlier days" is hidden by the 3-day filter. There is a duplicate `id="ia-recent"` (`admin-images.js:99,125`). Pipelines re-renders every 10–30 s. "Clear orphaned media" has no confirmation. Previews `run()` ignores errors. UTC day grouping.
- **Pages:** `worker.js:162-174` injects Clarity and the Cloudflare beacon into every page. `identity.js` runs Fingerprint Pro silently. The privacy policy never mentions the `hd_fpv` cookie.
- **Routes and e-mail:** EMAIL.md documents 2 of 5 e-mails. The upload-started mail is awaited inside `POST /api/session`. `/api/admin/previews/ws` still accepts `?token=`. The digest queue lives in DO memory.

## Routes

See `raw/agent1-routes.md` (119 routes).

## Finding index (v3 docs)

See `raw/agent2-findings.md` (437 findings).

## Pages

See `raw/agent3-pages.md`.

## Modules → controls

See raw agent files 4–8.

## Evidence (screenshots)

| File | Area | State | Viewport |
| --- | --- | --- | --- |
| `admin-activity-default-1440.png` | admin | activity-default | 1440 |
| `admin-activity-default-375.png` | admin | activity-default | 375 |
| `admin-activity-populated-1440.png` | admin | activity-populated | 1440 |
| `admin-drops-create-default-1440.png` | admin | drops-create-default | 1440 |
| `admin-drops-create-default-375.png` | admin | drops-create-default | 375 |
| `admin-drops-create-filled-1440.png` | admin | drops-create-filled | 1440 |
| `admin-drops-create-optional-1440.png` | admin | drops-create-optional | 1440 |
| `admin-drops-create-success-1440.png` | admin | drops-create-success | 1440 |
| `admin-drops-default-1440.png` | admin | drops-default | 1440 |
| `admin-drops-default-375.png` | admin | drops-default | 375 |
| `admin-drops-detail-1440.png` | admin | drops-detail | 1440 |
| `admin-drops-detail-375.png` | admin | drops-detail | 375 |
| `admin-images-default-1440.png` | admin | images-default | 1440 |
| `admin-images-default-375.png` | admin | images-default | 375 |
| `admin-live-afterupload-1440.png` | admin | live-afterupload | 1440 |
| `admin-live-default-1440.png` | admin | live-default | 1440 |
| `admin-live-default-375.png` | admin | live-default | 375 |
| `admin-logs-default-1440.png` | admin | logs-default | 1440 |
| `admin-logs-default-375.png` | admin | logs-default | 375 |
| `admin-nav-moresheet-375.png` | admin | nav-moresheet | 375 |
| `admin-overview-default-1440-dark.png` | admin | overview-default | 1440 dark |
| `admin-overview-default-1440.png` | admin | overview-default | 1440 |
| `admin-overview-default-375.png` | admin | overview-default | 375 |
| `admin-people-default-1440.png` | admin | people-default | 1440 |
| `admin-people-default-375.png` | admin | people-default | 375 |
| `admin-pipelines-default-1440.png` | admin | pipelines-default | 1440 |
| `admin-pipelines-default-375.png` | admin | pipelines-default | 375 |
| `admin-previews-default-1440.png` | admin | previews-default | 1440 |
| `admin-previews-default-375.png` | admin | previews-default | 375 |
| `admin-shares-create-default-1440.png` | admin | shares-create-default | 1440 |
| `admin-shares-create-default-375.png` | admin | shares-create-default | 375 |
| `admin-shares-default-1440.png` | admin | shares-default | 1440 |
| `admin-shares-default-375.png` | admin | shares-default | 375 |
| `admin-signin-default-1440-dark.png` | admin | signin-default | 1440 dark |
| `admin-signin-default-1440.png` | admin | signin-default | 1440 |
| `admin-signin-default-375-dark.png` | admin | signin-default | 375 dark |
| `admin-signin-default-375.png` | admin | signin-default | 375 |
| `drop-done-receipt-1440.png` | drop | done-receipt | 1440 |
| `drop-done-receipt-375-full.png` | drop | done-receipt | 375 |
| `drop-done-receipt-375.png` | drop | done-receipt | 375 |
| `drop-gate-expired-1440-dark.png` | drop | gate-expired | 1440 dark |
| `drop-gate-expired-1440-full.png` | drop | gate-expired | 1440 |
| `drop-gate-expired-1440.png` | drop | gate-expired | 1440 |
| `drop-gate-expired-375-dark.png` | drop | gate-expired | 375 dark |
| `drop-gate-expired-375.png` | drop | gate-expired | 375 |
| `drop-gate-notfound-1440.png` | drop | gate-notfound | 1440 |
| `drop-gate-notfound-375.png` | drop | gate-notfound | 375 |
| `drop-gate-pin-1440.png` | drop | gate-pin | 1440 |
| `drop-gate-pin-375.png` | drop | gate-pin | 375 |
| `drop-gate-wrongpin-1440.png` | drop | gate-wrongpin | 1440 |
| `drop-upload-empty-1440-dark.png` | drop | upload-empty | 1440 dark |
| `drop-upload-empty-1440.png` | drop | upload-empty | 1440 |
| `drop-upload-empty-375-dark.png` | drop | upload-empty | 375 dark |
| `drop-upload-empty-375.png` | drop | upload-empty | 375 |
| `drop-upload-offline-1440.png` | drop | upload-offline | 1440 |
| `drop-upload-offline-25s-1440.png` | drop | upload-offline-25s | 1440 |
| `drop-upload-reconnect-1440.png` | drop | upload-reconnect | 1440 |
| `drop-upload-skipped-duplicate-1440.png` | drop | upload-skipped-duplicate | 1440 |
| `landing-default-1440-dark.png` | landing | default | 1440 dark |
| `landing-default-1440.png` | landing | default | 1440 |
| `landing-default-375-dark.png` | landing | default | 375 dark |
| `landing-default-375.png` | landing | default | 375 |
| `legal-privacy-default-1440.png` | legal | privacy-default | 1440 |
| `legal-privacy-default-375.png` | legal | privacy-default | 375 |
| `legal-terms-default-1440.png` | legal | terms-default | 1440 |
| `legal-terms-default-375.png` | legal | terms-default | 375 |
| `share-gallery-default-1440-dark.png` | share | gallery-default | 1440 dark |
| `share-gallery-default-1440.png` | share | gallery-default | 1440 |
| `share-gallery-default-375-dark.png` | share | gallery-default | 375 dark |
| `share-gallery-default-375.png` | share | gallery-default | 375 |
| `share-gallery-empty-1440.png` | share | gallery-empty | 1440 |
| `share-gallery-empty-375.png` | share | gallery-empty | 375 |
| `share-gallery-layoutpanel-1440.png` | share | gallery-layoutpanel | 1440 |
| `share-gallery-layoutpanel-375.png` | share | gallery-layoutpanel | 375 |
| `share-gate-notfound-1440.png` | share | gate-notfound | 1440 |
| `share-gate-notfound-375.png` | share | gate-notfound | 375 |
| `share-selection-bar-1440.png` | share | selection-bar | 1440 |
| `share-selection-tap-opens-viewer-375.png` | share | selection-tap-opens-viewer | 375 |
| `share-viewer-info-1440.png` | share | viewer-info | 1440 |
| `share-viewer-info-375.png` | share | viewer-info | 375 |
| `share-viewer-nopreview-1440.png` | share | viewer-nopreview | 1440 |
| `share-viewer-nopreview-375.png` | share | viewer-nopreview | 375 |
| `share-viewer-open-1440.png` | share | viewer-open | 1440 |
| `share-viewer-open-375.png` | share | viewer-open | 375 |
| `share-viewer-video-1440.png` | share | viewer-video | 1440 |
| `share-viewer-video-375.png` | share | viewer-video | 375 |

## §2 Runtime observations (2026-12-12)

Tools: the Playwright Chrome window for file captures (fixtures, public production pages, and admin after the owner signed in themselves); built-in pane for the fixture preview. No credentials were typed by the agent. The test drop `audit-test-drop` was created with the owner's approval (1-day expiry, sign-in off, all e-mails off, test PIN).

| # | Observation | Evidence |
| --- | --- | --- |
| O1 | The gallery ignores `prefers-color-scheme`: the dark captures are identical to the light ones. The gallery is light-only today. | `share-gallery-default-*-dark.png` |
| O2 | At 375 px the gallery toolbar overflows: "Show: everything" is clipped at the right edge. Four `<select>`s and a slider are in the first fold. | `share-gallery-default-375.png` |
| O3 | Sort options are Name A-Z, Newest, Oldest, Largest, Type, Most photos, Most videos. The filter is Show: everything/photos/videos/other files. There is also a "Hover zoom" select and a "Download: original/smaller (WebP)" select. | `share-gallery-layoutpanel-1440.png` |
| O4 | Opening the viewer does not change the URL, and Back leaves the viewer open (checked at 1440 and 375). | `share-viewer-open-*.png` |
| O5 | The viewer toolbar at 1440 has about 12 icon buttons and a status pill reading "Full-resolution intent 5 of 6". | `share-viewer-info-1440.png` |
| O6 | The info panel is titled "FILE INFO / EXIF & attributes", with a raw MIME type ("image/png") and a "Position 3/5" row. | `share-viewer-info-1440.png` |
| O7 | An unsupported .mov shows the raw browser error "The element has no supported sources." with "Retry stream" / "Download original". | `share-viewer-nopreview-375.png` |
| O8 | At 375 px, tapping a tile's select circle opens the viewer instead of selecting. There is no touch Select mode. | `share-selection-tap-opens-viewer-375.png` |
| O9 | At 1440 the selection count "1 selected - 15.8 KB" sits in the toolbar card. There is no sticky bar and no download-selected button visible. | `share-selection-bar-1440.png` |
| O10 | Not-found drop: "This link is not available. It expired, was deleted, or the URL is incomplete." Not-found share: the same pattern. Neither names who to contact. The expired drop says "Ask the collector for a new link." | `drop-gate-notfound-*`, `share-gate-notfound-*`, `drop-gate-expired-*` |
| O11 | Admin sign-in says "stays signed in on this device for 30 days" (H11: really 7). | `admin-signin-default-1440.png` |
| O12 | Admin tabs do update the URL (`/admin/live`, `/admin/links`…) and deep links load on reload, but the nav items are `<button>`s (no middle-click). | admin capture log |
| O13 | Admin at 375 px: a bottom bar plus a second always-visible row shows 10 nav items over the content. Activity is missing from the mobile nav. | `admin-overview-default-375.png`, `admin-nav-moresheet-375.png` |
| O14 | Admin nav has 10 destinations plus 2 create buttons. | `admin-overview-default-1440.png` |
| O15 | The create-drop form defaults "Require Google sign-in" to on. "On upload start" is ticked while "Email me" is off. 10 branding fields are in "More options". There is a parallelism preset radio. | `admin-drops-create-optional-1440.png` |
| O16 | Drop PIN gate: "PROTECTED DROP / Enter the code the collector shared with you." Wrong PIN: "That code didn't match. Check with the collector and try again." The message is inline and context is kept. | `drop-gate-pin-*`, `drop-gate-wrongpin-1440.png` |
| O17 | The uploader header shows "SENDING AS" with an empty name. The limits line reads "password protected · files up to 5.0 TB · closes in 1 day". | `drop-upload-empty-*` |
| O18 | Offline: a toast says "You're offline. Uploads pause here and resume on their own." Scoreboard jargon: "OFFLINE 3/12 lanes", "MADE 0/1 in Drive", "CLOCK --:--". After 25 s offline the file still waits (no failure): good resilience. Back online: "Resuming where you left off." | `drop-upload-offline-*`, `drop-upload-reconnect-1440.png` |
| O19 | Done: "FINAL 1 delivered", "In the collector's Drive", "You can close this page now." The receipt is clear. | `drop-done-receipt-*` |
| O20 | Re-adding the same file gave no visible "already uploaded / skipped" notice. "CLOCK" reset to 0:00. | `drop-upload-skipped-duplicate-1440.png` |
| O21 | The drop page does not change between light and dark captures (court UI is light-only). | `drop-upload-empty-*-dark.png` |
| O22 | Titles mix three names: "LostHusky's DropBox", "LostHusky Drop", "losthusky/drop". | page titles |

Not observed (code-only): share PIN gate and wrong share PIN (no PIN-protected share was used), share sign-in gate, drop sign-in gate, ZIP progress, upload budget exceeded, very large batch, a real chunk failure with a per-file retry (offline only paused), the live view during an active upload (the tiny file finished in seconds), e-mails.

### Test-drop cleanup (2026-12-12)

- `audit-test-file.txt` was moved to Drive trash via admin "remove" (confirm dialog shown).
- The `audit-test-drop` link was deleted via admin "Delete link". `/d/audit-test-drop` now shows "CLOSED / This link is not available." (verified).
- **Owner to do:** trash the empty Drive folder "Audit test drop" under the drop parent folder. The admin UI cannot delete folders.
- Left behind: the People/identity record for the Playwright browser, and the visit and upload telemetry for the test.

### Late §2 additions

| # | Observation | Evidence |
| --- | --- | --- |
| O23 | Admin ignores `prefers-color-scheme` (the dark capture is identical to light) and has no theme toggle. Admin is light-only today. | `admin-overview-default-1440-dark.png` |
| O24 | The Drops tab currently has no active links (all expired or archived), so the capture shows the empty state. There is no "Show QR" visible. | `admin-drops-default-*.png` |
| O25 | The People tab shows identity suggestions with "merge / dismiss" pairs; clicking a person opens the profile drawer. | `admin-people-profiledrawer-*.png` |
| O26 | The overview chart note reads "2.9 GB bytes in the last 30 days". The date axis uses `11-12`-style labels. | `admin-overview-default-1440-dark.png` |

Code-only at 375: drop wrong-PIN, drop offline (the link was deleted before a 375 capture).

**Method deviation:** admin was observed in the Playwright Chrome window, with the owner's approval, because built-in-pane screenshots cannot be saved to disk. The owner signed in themselves. That browser profile may keep the owner's admin session.

## Notion

- Parent page (private draft): "Platform v3 — Discovery", https://app.notion.com/p/43365ff54ad3810da504d3c74bbd6525
- Database "Platform v3 — Feature Wiki" (inline): https://app.notion.com/p/43365ff54ad381cdbfcefef98c4cfecd
- Data source: `collection://43365ff5-4ad3-8125-ae48-000bdd6c7073`. The ID property key is `userDefined:ID`. Repro steps and the user need go in the page body.

## Phase A status (2026-12-12)

- Rows: `phase-a-rows.json` (422, source of truth); readable index in `phase-a-row-index.md`; summary in `phase-a-summary.md`.
- Tools: `tools/merge-rows.mjs` (merge, IDs, checks; `--check` on the final file), `tools/patch-a1.mjs` (review fixes by ID), `tools/notion-batches.mjs` (Notion payloads).
- Notion is synced and read back (422 = 422). W-211 is retired, so do not reuse that ID.
- Second sync: the 16 code-checked rows (W-408 to W-423, from `verify-a1.json`). Notion's breakdowns by area, severity, status, observed-via and verdict all equal the JSON: blocker 7, high 49, medium 169, low 197; code-only 239.
- Waiting at the Phase A STOP gate for the owner's approval.
