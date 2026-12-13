# Phase B: Arukura sitemap and information architecture

Status: draft for review (STOP). Product name: **Arukura**, at `arukura.losthusky.qzz.io`.
Inputs: `phase-a-rows.json` (423 rows: 422 from Phase A plus W-424, added 2026-12-13), `04-ui-ux.md` §4, decisions D1–D7.
Data: `phase-b-map.json` holds every row's to-be node, transition type and reason, plus the
four flows step by step. `tools/check-phase-b.mjs` is the done check, and it passes:

```
node docs/v3/_discovery/tools/check-phase-b.mjs
ok: 423 rows, 39 nodes, 4 flows
```

## 1. As-is sitemap (from W-* rows only)

Rows are grouped by the Area each row was filed under. Counts: rows / (buggy + confusing).

```
/                      Landing (12 / 4)            → Legal /privacy /terms (6 / 2)
/d/:slug               Drop gate (18 / 4) → Upload + court (52 / 18) → Done (4 / 1)
/s/:slug               Share gate (16 / 10) → Gallery (39 / 22) → Viewer (35 / 20)
                                              → Selection + ZIP download (15 / 8)
/admin                 Overview (28 / 17) · Drops (25 / 12) · Shares (15 / 11) · Live (8 / 5)
                       People + Activity (39 / 25) · Pipelines/Previews/Images (54 / 21) · Logs (7 / 4)
                       (no sign-in page of its own; token or Google on the overview)
e-mail                 6 messages (6 / 2) (W-* "E-mail"), deep links into drops, shares and admin
no screen              Background jobs, endpoints and tooling (43 / 21)
```

As-is problems that shape the to-be (all W-* cited in `phase-b-map.json`):

- The admin has 7 top-level views (overview, drops, shares, live, people, activity,
  pipelines/images/logs). Live is a separate page, but it is really part of the home view.
- Guest state pages (expired, paused, banned, not found) are spread over the drop gate,
  the share gate and a bare server HTML page (`src/identity.js:105`, W-408). Several of
  them are dead ends (§3).
- The drop page is built around the court (W-076–W-081). The file list, which people
  actually need, is secondary.

## 2. To-be sitemap

Each node lists the rows that justify it (counts; IDs in `phase-b-map.json`).

### Public (anyone)
| Node | Route | Job | Rows |
|---|---|---|---|
| PUB.landing | `/` | What Arukura is, owner sign-in link | 8 |
| PUB.legal | `/privacy`, `/terms` | Plain legal text, the Arukura name everywhere | 9 |
| PUB.report | footer of every guest page | Report a problem with a text box | 2 |
| PUB.state | any guest route | One state page for not found, expired, paused, closed, banned, budget reached or "owner storage unavailable" (Drive disconnected, W-417). Also used when the link expires or a ban lands mid-visit. It always says whose link it is, why it stopped and what to do next | 14 |

### Guest drop `/d/:slug` (Guest uploader)
| Node | Job | Rows |
|---|---|---|
| DROP.gate | Password or Google gate. It shows the owner, link title and expiry above the field. Files dropped on the gate are held, not lost. With cookies blocked, it explains why sign-in cannot finish instead of looping (W-412) | 10 |
| DROP.header | Owner, title, purpose, expiry, size limit, privacy note | 6 |
| DROP.name | "Your name", required before the first upload starts, not before choosing | 2 |
| DROP.picker | Drop zone, choose files, choose folder (two buttons on phones) | 6 |
| DROP.summary | One line: files, bytes, time left, Pause / Cancel | 13 |
| DROP.list | File table: status, Retry, "Already sent", finished rows collapse | 12 |
| DROP.done | Receipt, including partial outcomes (delivered / skipped / failed) | 5 |
| DROP.engine | Queue, resume, chunking, ETA, folder walk, dedupe (no UI; reused as-is) | 18 |
| DROP.fun | Opt-in "fun mode" (the court), off by default, D2. **0 rows; see trade-off T1** | 0 |

### Guest gallery `/s/:slug` (Guest viewer; warm paper like the drop, only the viewer is dark: direction A2)
| Node | Route | Job | Rows |
|---|---|---|---|
| GAL.gate | | PIN: valid, wrong, locked out with a countdown. It shows the owner, share title and expiry. After a valid PIN the page opens the original URL, item included | 7 |
| GAL.header | | Title, facts line, Download all (with size), Select | 11 |
| GAL.toolbar | | Sort, Show, Size; a "View" menu at 375 px | 8 |
| GAL.folders | `/s/:slug/:folderPath*` | Folder rows with cover, counts and last change, breadcrumb | 10 |
| GAL.grid | | Justified grid, select circles, a tile for files with no preview | 19 |
| GAL.select | | Selection bar: count, size, Download selected, Clear (desktop + 375 px) | 9 |
| GAL.viewer | `/s/:slug/:folderPath*?item=:fileId` | Deep-linked viewer. The item is a query parameter, so it cannot collide with a folder name. Back closes it and returns to that folder with focus on the tile. Its top bar shows the share title, owner and expiry, so a cold deep link still answers the four questions | 29 |
| GAL.download | | ZIP and single-file download, limits stated before starting | 12 |
| GAL.theme | | Owner theme on drop and gallery | 3 |

### Admin `/admin` (Admin): five destinations
Grouped by how often each task is done: daily (Home), weekly (Drops, Shares, People),
rarely (System). "New drop" and "New share" are buttons, not destinations. There is no "More".

| Destination | Route | Sub-tabs / pages | Rows |
|---|---|---|---|
| (sign-in) ADM.signin | `/admin` when signed out | Google first, token as a disclosure; true session length | 8 |
| 1 Home ADM.home | `/admin` | Live transfers, 30-day chart, recent activity, four numbers | 27 |
| 2 Drops ADM.drops / ADM.drop | `/admin/drops`, `/admin/drops/:id/(uploads\|sessions\|settings)` | List table; detail tabs Uploads, Sessions, Settings | 33 |
| 3 Shares ADM.shares / ADM.share | `/admin/shares`, `/admin/shares/:id/(files\|viewers\|settings)` | List table; detail tabs Files, Viewers, Settings | 24 |
| (form) ADM.form | `/admin/drops/new`, `/admin/shares/new`, `…/:id/settings` | Basics, Access, Limits, Appearance, Notifications | 11 |
| 4 People ADM.people | `/admin/people/(list\|activity\|blocked)`, `/admin/people/:id` | Sub-tabs: People, Activity (filters and CSV export in the URL), Blocked; profile with uploads, views and ban | 37 |
| 5 System | `/admin/system/(pipelines\|images\|log\|settings)` | Pipelines, Image archive, Log, Settings (Drive connection, defaults) | 77 |

Sign-in keeps the requested `/admin/...` path and query through the Google redirect (`?next=`), and an expired session keeps unsaved form edits as a local draft. Every current route redirects, so links in old e-mails still work: `/admin/links` and `/admin/create` → Drops; `/admin/links/:slug` → `/admin/drops/:id/uploads`; `/admin/shares` and `/admin/create-share` → Shares; `/admin/live` → Home; `/admin/activity` → `/admin/people/activity`; `/admin/people` stays; `/admin/pipelines` and `/admin/previews` → `/admin/system/pipelines`; `/admin/images` → `/admin/system/images`; `/admin/logs` → `/admin/system/log` (current tab list: `public/admin.html`, router `public/admin.js:312-324`). Home shows a Drive-health alert that links to System › Settings › Reconnect (W-417). Every admin tab and detail page has its own URL, so e-mail links and the browser Back
button work. An unknown ID shows "Drop not found" with a link back, not the home view
(W-197, W-287).

### System re-entry
| Node | Job | Rows |
|---|---|---|
| SYS.email | Upload, share and alert e-mails; each one links to exactly one node | 7 |
| SYS.deeplink | E-mail link → drop, gallery item or admin tab; survives sign-in | 6 |
| SYS.jobs | Background jobs; their status appears in System › Pipelines | 12 |
| SYS.api | Guards, quotas and tokens with no screen | 29 |

## 3. Flows, as-is vs to-be

Step-level data, with W-IDs, `src` refs (as-is) and every error branch, is in
`phase-b-map.json › flows`. I checked three as-is claims against the code: Pause ignores
the server's answer (`public/admin-links.js:317-324`); the page-wide drop listener exists
only after the gate unlocks (`public/drop.js:282`); the ban page is bare HTML
(`src/identity.js:105`).

### 3.1 Guest drop
**As-is:** open link → gate → name → add files → court and list → done card.
Dead ends (as-is):
- unknown slug: the only link goes to the marketing page (W-001, W-021);
- a file dropped on the gate makes the browser open it (W-032);
- ban page (W-408);
- link paused mid-upload: each file fails with its own toast (W-411);
- a batch with failures still shows a plain "done" (W-052, W-084).

**To-be:**
1. **DROP.gate**: link state is checked first. Expired, paused, unknown and banned go to
   **PUB.state**, which names the owner, the reason and what to do. A wrong PIN shows an
   inline error; on a 429 the button is disabled with a countdown.
   With cookies blocked, Google sign-in explains the problem and offers the PIN path, if there is one, instead of looping (W-412).
2. **DROP.header + DROP.name**: who is collecting, why, until when, and the size limit. The
   name is checked inline when the first upload starts; added files stay.
3. **DROP.picker**: batch or folder. An oversize file is rejected in the list with its
   reason, before any bytes are sent.
4. **DROP.summary + DROP.list**: one file fails and shows "Failed — Retry", and the row
   retries alone. Pause and Resume sit in the summary. Reopening the tab offers to resume (W-053, W-064). When the owner raises a reached limit, Resume clears the limit notice (W-054). Going offline shows a banner and resumes later. If the link closes, a ban lands or
   Drive fills or disconnects mid-batch, one queue-level message says what arrived, what did not, and
   whom to contact.
5. **DROP.done**: receipt. With failures it lists delivered, skipped and failed files, with
   Retry, so a failed batch never looks finished.

### 3.2 Guest gallery
**As-is dead ends:**
- an expired or unknown share has no owner name or next step (W-088, W-089);
- Back does not close the viewer (W-141, W-142);
- there is no keyboard path through the grid (W-135);
- selecting on a share with ZIP disabled leads nowhere (W-184);
- more than 1000 files, or a Drive read failure mid-ZIP, silently produces a short ZIP
  (W-416).

**To-be:**
1. **GAL.gate**: PIN valid → gallery. Wrong → inline error, no shake. Locked out →
   countdown. Expired → **PUB.state** with the owner's name.
2. **GAL.toolbar**: search by name (W-413), sort, filter. Zero matches → "Clear filter".
3. **GAL.viewer** at `/s/:slug/:folderPath*?item=:fileId`: a shared link opens straight on the item. Back or
   Escape closes it and focus returns to the tile. If a preview fails: retry, or
   "Download original".
4. **GAL.select**: desktop uses hover circles; at 375 px an explicit Select button. When ZIP
   is off, Select is hidden or explains why.
5. **GAL.download**: the 1000-file and size limits are stated before starting. Over the
   limit, offer a ZIP per folder. A failure mid-stream says so.
   If the share expires or Drive disconnects while someone is browsing, the gallery switches to **PUB.state**; nothing fails silently. A signed-in viewer sees which account is in use and can switch it (W-095, W-414). On phones, Download explains how to save to Photos (W-187).
6. **GAL.grid**, a file with no preview (PDF, RAW, unplayable video): a typed tile, plain
   text ("This video can't play in your browser"), and Download.

### 3.3 Admin
**As-is dead ends and traps:**
- Pause and share Delete never check the server's answer, so a failure looks like success
  (W-216, W-240, W-241, verified);
- an unknown detail URL silently shows the overview (W-197);
- a failed upload-sessions fetch reads "No upload events" (W-233);
- "older…" in the log replaces the whole log with an error (W-358).

**To-be:**
1. **ADM.signin**: Google first. A wrong account says which account is needed. An expired
   session says so and returns to the same URL.
2. **Drops › New drop → ADM.form**: inline validation; the new link is shown with Copy.
3. **Home**: live transfers update in place; a stale-data banner appears if the live
   connection drops.
4. **Drops › drop › Uploads**, or **People › person**: who sent what, searchable, with a
   URL you can bookmark.
5. **System › Pipelines / Log**: failures in plain words. Loaded rows are kept on a failed
   "older…", with an inline retry.
6. **Revoke**: "…" menu → Pause, Expire now or Delete, confirmed in a styled `<dialog>`. If
   the request fails, the old state is kept and an error is shown. People › Ban covers
   bad actors.

### 3.4 System re-entry
1. **SYS.email**: every e-mail goes to the owner. Today they are upload started (W-359), upload finished (W-360), client error (W-361), image archive done (W-362) and video previews done (W-363). New: budget paused and Drive disconnected (W-423). Each links to one URL: uploads go to `/admin/drops/:id/uploads`, the client error to `/admin/system/log`, job e-mails to `/admin/system/pipelines`, budget to `/admin/drops/:id/settings` and Drive to `/admin/system/settings`. Guests get no e-mail.
2. **SYS.deeplink**: if signed out, the link goes to ADM.signin with `?next=` and returns to the same tab after sign-in. A guest link goes through DROP.gate or GAL.gate and returns to the same item. A link to something deleted lands on a "not found" state with a way back, never on a blank page.

### Guest-screen check ("whose, what can I do, status, where am I")
Every to-be guest step in the flow data states how its screen answers all four
questions. None is marked missing. The common pieces are:

| Piece | Answers |
|---|---|
| owner line on DROP.header / GAL.header / PUB.state | whose |
| one primary action per screen | what can I do |
| expiry and state text, always shown | status |
| title plus breadcrumb or viewer position | where am I |

## 4. Transition table (as-is area → to-be)

Row-level detail (all 423 rows, type and reason) is in `phase-b-map.json › placements`.
Totals: 258 kept, 52 merged, 32 moved, 39 cut, 42 new (the 41 new include gaps that the
Phase A verdict filed as "change").

| As-is area | To-be | Type | Why |
|---|---|---|---|
| Landing (12) | PUB.landing, PUB.legal | kept / 4 cut | Personal tool, not a product page (D1); the marketing pieces go |
| Legal (6) | PUB.legal | kept | Renamed to Arukura |
| Drop gate (18) | DROP.gate, **PUB.state** (8) | moved | One state page for every stopped link |
| Drop upload (52) | DROP.engine/summary/list/picker/header | merged / 10 cut | List-first uploader (D2); the court is cut |
| Drop done (4) | DROP.done | kept / 1 cut | Partial-outcome receipt replaces the toast |
| Share gate (16) | GAL.gate, PUB.state (4) | moved | Same state page as drops |
| Gallery (39) | GAL.grid/header/folders/toolbar | kept / 3 cut | Layout kept; hover-only and custom-cursor effects go |
| Viewer (35) | GAL.viewer | kept / 5 cut | Deep link; jargon pill and extra knobs go |
| Download (15) | GAL.select, GAL.download | kept | Limits stated before starting |
| Admin overview (28) | Home, sign-in, spread to Drops/Shares/System | merged | Overview becomes Home; sign-in becomes its own page |
| Admin drops (25) | Drops list + detail + form | kept | Tables and detail tabs |
| Admin shares (15) | Shares list + detail + form | kept / 1 cut | Same shape as Drops |
| Admin live (8) | Home | merged | Live is the top of Home, not a page |
| People + activity (39) | People | merged / 4 cut | One People destination; activity filters live inside it |
| Pipelines/previews/images (54) | System › Pipelines, Image archive | merged / 1 cut | One jobs table |
| Logs (7) | System › Log | moved | |
| E-mail (6) | SYS.email, SYS.deeplink | kept | Every e-mail lands on a real URL |
| Background jobs (43) | SYS.api, SYS.jobs, DEV.tooling, Pipelines | kept / 7 cut | Status shown in System |

### Cut rows (39), by reason
| Reason | Rows |
|---|---|
| Court retired by default (D2) | W-058, W-062, W-076, W-077, W-078, W-079, W-080, W-081 |
| Fingerprinting, session replay and third-party analytics removed (D3) | W-033, W-074, W-102, W-291, W-403, W-404, W-405 |
| AI identity stitching removed (D3) | W-281, W-282, W-283, W-367 |
| Redirect-mode shares removed (D4); existing ones get a migration notice in Share settings | W-100, W-247 |
| Image-archive Replace mode removed (D5) | W-310 |
| Decoration with no job | W-004, W-006, W-007, W-008, W-019, W-082, W-085, W-138, W-149 |
| Viewer and gallery knobs nobody needs | W-128, W-158, W-162, W-164, W-166 |
| Dead or one-off endpoints | W-382, W-392, W-398 |

## 5. Trade-offs (T1–T4 approved as recommended; T5 decided 2026-12-13)

- **T1 Fun mode (approved).**
  - D2 allows the court as an opt-in "fun mode". The map cuts all court rows and leaves
    DROP.fun empty.
  - **Recommendation:** ship without it, keep the node reserved, and add it only if you
    miss it. It is the largest front-end module set (6 files).
- **T2 People vs Activity.**
  - Activity is merged into People, plus a recent list on Home.
  - The alternative is a sixth destination, which the five-destination rule forbids.
  - **Recommendation:** keep the merge.
- **T3 Image archive placement.**
  - It sits under System as a rarely used task.
  - The alternative is a tab inside each Share, because the archive is per folder.
  - **Recommendation:** System, because one table of rules is easier to audit.
- **T5 Departures from 04-ui-ux.md §4 (owner decided 2026-12-13).** Accepted: search by name in the gallery toolbar (W-413), a System › Settings sub-tab for the Drive connection (W-417), and Activity and Blocked sub-tabs in People. Changed by the owner: hover zoom (W-115) and the density slider (W-114) **stay**. Both move into the View menu, and hover zoom is hidden on touch.
- **T4 Sign-in on `/admin` or `/signin`.**
  - **Recommendation:** `/admin` renders the sign-in card when signed out, and the original
    URL is kept, so deep links survive sign-in.

DEV.tooling (CI and local-dev safety: W-372–W-375, W-395; 5 rows) has no product UI and sits outside the sitemap.

Gemini Neon was not used: no choice above is close enough to need a second opinion.

## 6. Unknowns and open items

- agy review (Gemini Hydrogen, high effort) returned 12 findings. Fixed: viewer route collision, guest dead ends (cookies blocked, a ban or expiry mid-visit, Drive disconnected), the four questions on gates and on a cold viewer link, sign-in return path, People sub-tabs, the missing W-054/W-413 steps, the missing re-entry flow, and the W-247 migration notice. Logged as T5: departures from 04-ui-ux.md. Not changed: per-screen citations for dark mode and nav badges (low).

- 42 findings and 5 gaps from the external critique (`phase-a-critique.md`) are not yet
  verified. Some say missing rows should be "new", or flag duplicate rows; either would
  change transition types here.
- The ban check misses the upload, progress and tracking routes. This is now row W-424 (verified at `src/worker.js:211`) and maps to SYS.api.
- Domain: arukura.link later; the subdomain `arukura.losthusky.qzz.io` for now. Trademarks: skipped by the owner.
