# What v3 lost from the old pages

Written 2026-12-23. The old pages are still there with `?ui=2`; nothing of them
may be deleted before the P1 rows below are done.

How this was made: the inventory of the old pages (`_discovery/phase-a-rows.json`,
423 rows, written before the redesign) was checked row by row against the v3 code.
The viewer, hover playback, scrubbing and the video player were also tried in a
browser, old next to new. The other rows were read in the code, not clicked.
Rows about APIs, jobs, e-mails and tooling are left out: the redesign did not touch them.

**Why it happened.** The inventory had a verdict per feature. 39 rows said "cut"
and were removed without asking again: the ±10 buttons, filmstrip sizes, motion
settings and the folder hover card were on that list. Many "change" rows were
rebuilt from the new drawings, and what a drawing did not show was dropped.
The rule from now on: a "cut" needs the owner's yes, and a rebuilt page is
compared with this list before it goes live.

Priority: **P1** restore next, **P2** after that, **done** restored in the first
two changes that came out of this check, **wish** never existed, **left out** stays out unless
the owner wants it.

## In numbers

| Area | Checked | Kept, better or same result | Partly | Missing | Restored now |
| --- | --- | --- | --- | --- | --- |
| Photo and video viewer in albums | 35 | 21 | 0 | 1 | 12 |
| Album page (gallery) | 68 | 53 | 12 | 2 | 0 |
| Drop page (guests upload) | 75 | 57 | 15 | 2 | 0 |
| Admin | 183 | 98 | 59 | 21 | 0 |

Rows that never existed and were only wishes are not counted as missing.

## Playing videos: what works where

Tried at 1440 px with a mouse.

| | Old album | v3 album | v3 library |
| --- | --- | --- | --- |
| Hover a video and it plays | yes | yes | yes, restored |
| Shift and move to scrub, with time and buffer bar | yes | yes | yes, restored |
| Player with seek, mute, fullscreen | yes | yes | yes, restored |
| Plays the 720p copy first, HD button for the original | yes | yes | yes, restored |
| MOV and HEVC play | through the 720p copy | through the 720p copy | yes, restored |
| Picture and length from the 720p copy when Drive has none | yes | yes | yes, restored |
| Filmstrip, turn, fullscreen, ±10, shortcuts | yes | keys only, restored now | yes, restored |
| Zoom, info | yes | yes | zoom yes, info short |
| Quality status, load the original | yes | restored now | yes, restored |

The library is new in v3. It has no old page to compare with, and it got its own
small viewer instead of the album's. That was the largest gap of all; the last column shows what came back since.

**"Google Drive has no preview for some MP4, MOV files."** Albums solved this long
ago: `src/previews.js` borrows picture, length and size from our own 720p copy when
Drive made none, and `share-preview.js` takes a frame in the browser as a last step.
The library did not ask for those copies. It gets the same list now.

## Everything that is missing or smaller than before

### Photo and video viewer in albums

| ID | Feature | v3 | What is lost or different | Priority |
| --- | --- | --- | --- | --- |
| W-143 | Viewer: keyboard shortcuts (arrows, Esc, ±10, Home/End, rotate, info, fullscreen, guide) | restored | `P` and `?` were switched off, nothing on the screen named the others, and all keys stopped after a click on a button. | done |
| W-149 | Viewer: asset-ladder status pill | restored | Quality on the screen and loading progress were gone. | done |
| W-150 | Viewer: 'Load original (size)' button | restored | "Load original" was only in Info. | done |
| W-152 | Viewer: top toolbar | restored | Of 12 tools the bar kept download and info. | done |
| W-157 | Viewer: EXIF details and exposure chips | restored | Eight fields of about forty, and no exposure chips. | done |
| W-158 | Viewer: right-edge hover opens file info | missing | Info no longer opens when the mouse touches the right edge. Left out: it opened unasked. | left out |
| W-161 | Viewer: rotate left/right and reset | restored | Keys only, no button, no angle, no reset. | done |
| W-162 | Viewer: skip ±10 buttons | restored | Keys only. | done |
| W-164 | Viewer: filmstrip size panel | restored | One fixed size instead of 13. | done |
| W-166 | Viewer: motion settings panel (22 transition styles) | restored | 22 styles and the speed had no control. | done |
| W-167 | Viewer: guide panel | restored | Guide and shortcut list were gone. | done |
| W-168 | Viewer: fullscreen | restored | Key only. | done |
| W-169 | Viewer: mobile dock and 'More' sheet | restored | Phones had no rotate, filmstrip, motion or fullscreen. | done |
| W-170 | Viewer: focus returns to the thumbnail on close | not checked |  | P2 |

### Album page (gallery)

| ID | Feature | v3 | What is lost or different | Priority |
| --- | --- | --- | --- | --- |
| W-093 | Share: owner theme (accent, background, logo) | partly | Logo only; accent colour, background colour and background image ignored. | P1 |
| W-096 | Share gate: sign-in error message from URL | partly | Error text kept; shake lost. | P2 |
| W-097 | Share gate: PIN entry and wrong-PIN feedback | partly | PIN, eye, countdown, offline kept; wrong-PIN shake lost. | P2 |
| W-105 | Gallery header: file count, folder count and size chips | partly | Folder count chip lost; photos, videos, other, size kept. | P1 |
| W-106 | Gallery header: expiry chip | partly | Shows 'until D Mon'; days-left count and warning style at 2 days lost. | P1 |
| W-114 | Gallery toolbar: density slider | partly | S/M/L only; continuous slider, level names, wheel, double-click reset lost; largest tile much smaller. | P1 |
| W-115 | Gallery toolbar: Hover zoom | partly | On/Off only; subtle, medium, large lost (code comment shows intent); hidden on touch. | P1 |
| W-117 | Gallery: smart sticky toolbar on phones | missing | Sticky hide-on-scroll toolbar gone; breadcrumbs, View and Select scroll away. | P1 |
| W-118 | Gallery: breadcrumbs and folder navigation | partly | Only a Back-to-parent button; full breadcrumb trail and jump to any ancestor lost. | P1 |
| W-127 | Gallery: folder card with stats | partly | Cover and one count only; photo/video split, subfolder count with files, size, 'Modified' lost. | P1 |
| W-128 | Gallery: folder hover card | missing | Folder hover card (counts, size, Taken range, Modified) gone. | P1 |
| W-138 | Gallery: custom cursor and motion effects | partly | Custom cursor and labels, breadcrumb swap, gate shake gone; reveal and pop remain. | left out |
| W-186 | Download: single file (tile download icon) | partly | Desktop kept; per-tile download icon hidden on phones (640px and below), by CSS comment. | P1 |
| W-187 | Download: save guidance on iOS / Android | missing | Was a wish. | wish |
| GX-2 | Gallery phones: tile name and size captions | partly | Old phones always showed name and size; now off unless File names On, and size is gone. | P1 |

### Drop page (guests upload)

| ID | Feature | v3 | What is lost or different | Priority |
| --- | --- | --- | --- | --- |
| W-019 | Drop gate: top-bar status pill | missing | Pill is screen-reader only; 'secure', 'live progress', 'offline', 'paused' labels no longer visible. | P2 |
| W-029 | Drop gate: wrong PIN message | partly | Messages kept; card shake lost (no .shake style loaded on v3). | P2 |
| W-036 | Uploader: check size and type before upload | missing | Was a wish; no pre-upload size/type check. | wish |
| W-038 | Uploader: per-link logo and colours | partly | Logo only; accent colour and page background (colour and image) ignored. | P1 |
| W-041 | Uploader: drop zone board | partly | Click/Enter kept; board title and 'Release to add N files' text gone; zone hidden during upload. | P2 |
| W-046 | Uploader: already-in-Drive check (skipped / upload anyway) | partly | Skipped tab works only while sending; receipt hides file list, so 'Upload anyway' unreachable afterwards. | P1 |
| W-047 | Uploader: per-file row status and progress | partly | Row shows percent only; 'sent / size' and 'starting'/'checking previous upload' texts lost. | P1 |
| W-048 | Uploader: per-file retry | partly | Per-row retry only while sending; receipt has one Retry-all; canceled files unretryable afterwards. | P1 |
| W-060 | Uploader: time left (clock / ETA) | partly | 'about N min left' only; finish clock time 'in by', total time after done, 'estimating' state lost. | P1 |
| W-061 | Uploader: bytes sent and speed | partly | Percentage number gone; speed hidden on phones. | P1 |
| W-063 | Uploader: file log with filter chips | partly | No filters on phones; 'N of total' line lost; whole list disappears once sending ends. | P1 |
| W-064 | Uploader: resume banner after a previous visit | partly | Count lost; v3 banner has no <b>, so maybeShowResumeBanner throws TypeError (see X-1). | done |
| W-065 | Uploader: resume a file after the tab closed | partly | Engine kept, but PIN drops with saved records cannot pick files (X-1). | P2 |
| W-072 | Uploader: trust strip and footer | partly | 'Collector-only' strip and 'Powered by' gone; keep-tab-open hint hidden on phones. Privacy/Terms added. | P2 |
| W-082 | Uploader: decorative background blobs | missing | Decorative blobs gone (planned cut). | left out |
| W-083 | Done: completion card | partly | Receipt replaces done card; 'videos get a streaming copy overnight' note lost. | P2 |
| W-086 | Done: Add more files | partly | 'Send more files' only when all arrived; oversize-only partial receipt shows no buttons at all. | P1 |
| GX-1 | Drop: unfinished upload plus PIN link | partly | PIN drop with saved unfinished upload: showMain throws before wiring pickers and name; page half-dead. Code read, not run. | done |

### Admin

| ID | Feature | v3 | What is lost or different | Priority |
| --- | --- | --- | --- | --- |
| W-188 | Admin: sign-in page (Google or admin token) | partly | Google and token sign-in kept; token show/hide eye gone. | P2 |
| W-193 | Admin: sign out everywhere / active sessions | missing | Was a wish. Searched v3 for sessions / sign out everywhere; only single-browser logout. | wish |
| W-198 | Admin shell: 'live updates on/off' status pill | missing | No live-updates on/off indicator; rail shows Drive state only. Searched admin-v3.js socket handlers. | P2 |
| W-201 | Overview: stat cards | partly | Lost tiles: drop count, link opens, upload visits, total files, total bytes, gallery opens, downloads, data served. | P1 |
| W-204 | Overview: 'Live now' mini panel | partly | All live sessions shown with progress; rows no longer link to the drop; no open-live-view. | P2 |
| W-205 | Overview: recent activity mini list | partly | Six recent entries; "see all" button gone (Activity under People). | P2 |
| W-208 | Admin: QR modal | partly | Lost Copy, Open link, Share link buttons; download is PNG, not SVG. Print poster added. | P1 |
| W-212 | Drops: list of drop link cards | partly | List lost expiry, parallelism, chunk size, folder mode, PIN pill, opens, sessions, budget, Refresh button. | P1 |
| W-220 | Drops: expire now | missing | Was a wish. No expire-now action; date input minimum is today. | wish |
| W-221 | New drop link: basics step | partly | Folder picker only: typed/pasted folder ID lost; URL not auto-copied. | P1 |
| W-223 | New drop link: success card | partly | Lost "Share this drop's folder" and "Create another"; copy, QR, open drop, gallery link kept. | P2 |
| W-224 | New drop link: 'Share this drop's folder' | missing | Searched admin-create-v3.js, admin-drop-v3.js for prefilled new share from a drop; none. | P1 |
| W-225 | Drive folder picker dialog | partly | Lost recent-folder chips, per-row Select/Add, Parent button, adding several folders per opening. | P1 |
| W-226 | Drops: remove the empty Drive folder of a deleted drop | missing | Was a wish. Delete never offers to trash the folder. | wish |
| W-227 | Drop detail: header, chips and actions | partly | Opens and Sessions stats and budget bar gone. | P1 |
| W-228 | Drop detail: upload history (who uploaded what) | partly | Flat table now grouped by person; sorts Oldest and By uploader lost. | P2 |
| W-229 | Drop detail: top uploaders and live now | partly | No top-6 leaderboard with % share; live shown as per-person chip only. | P2 |
| W-234 | Drop detail: settings editor and Save | partly | Separate parallel files (1-8), chunk size (8-64 MB) and adaptive toggle replaced by presets. | P2 |
| W-236 | Shares: list of share link cards | partly | Lost unique viewers, file views (on purpose: "Views are visits"), downloaded bytes, folder names, close date, index status, Archived section. | P1 |
| W-237 | Shares card: recent viewers and 'View activity →' | partly | Viewers tab kept; "View activity" filtered to this share gone. | P2 |
| W-238 | Shares card: Copy / QR / Share | partly | Copy and QR kept; system share sheet (navigator.share) gone. | P2 |
| W-244 | Shares header: 'Clear orphaned media' | partly | Jobs "Old previews" now confirms first; live checked count and "of m" total gone. | P2 |
| W-245 | New share link: create form | partly | Paste-folder-IDs lost (see 246); closes defaults never (was 14 days); no auto-copy or auto-QR. | P2 |
| W-246 | New share link: pasted folder IDs ignored | missing | Searched share form and admin-folders-v3.js: no paste-ID/URL field, picker only. | P1 |
| W-251 | Live: metrics strip | partly | Only "N live"; combined throughput and files remaining gone. | P1 |
| W-252 | Live: nav badge | partly | Nav shows a dot; uploading count gone from nav. | P1 |
| W-253 | Live: session cards | partly | Stale/paused/error pills kept; lost progress ring, speed sparkline, per-file bars, N more queued, detail/Drive buttons. | P1 |
| W-254 | Live card: 'dismiss' | partly | Dismiss only in drop Sessions tab, only for stalled sessions; not on Home. | P2 |
| W-255 | Live card: 'Drive folder' | missing | Searched home live rows: no Drive folder or detail action. | P1 |
| W-256 | Live: empty state and 'Last completed' | partly | Empty text kept; "Last completed" line gone. | P2 |
| W-257 | Live: 'Finished this hour' list | missing | Done sessions filtered out; searched v3 for finished list. | P1 |
| W-258 | Activity: tab page at /admin/activity | partly | Activity under People omits file views, browsing, upload starts, autopause, upload errors, admin actions. | P1 |
| W-259 | Activity: stats strip (people, opens, uploaded, views, downloads, errors) | missing | Searched Activity tab: no people/opens/uploaded/views/downloads/errors counters. | P1 |
| W-260 | Activity: type chips (All, Uploads, Opens, Views, Downloads, Errors) | partly | Chips All, Uploads, Views, Problems; Opens and Downloads merged into Views. | P1 |
| W-261 | Activity: search box | partly | Searches who, what, where only; not OS, message, typed name or e-mail when profiled. | P2 |
| W-262 | Activity: kind / person / link filters | missing | No kind (drop/share/admin), person or link selects. | P1 |
| W-263 | Activity: date range select (today / 3 / 7 / 14 days) | missing | No date range select; only Load earlier. | P1 |
| W-264 | Activity: sort select (newest / oldest / most events) | missing | No sort select; newest only. | P1 |
| W-266 | Activity: view toggle (sessions / table / per person) | partly | Table and People tabs exist; day/session card view gone. | P2 |
| W-267 | Activity: CSV export | partly | CSV only Who, What, Where, When, Device; lost kind, type, file, message, bytes, count, e-mail column. | P2 |
| W-268 | Activity: refresh button | missing | No refresh button; reload on revisit and slow 5-minute poll only. | P2 |
| W-269 | Activity: sessions view grouped by day | missing | Flat rows; no day sections or visitor counts. | P2 |
| W-270 | Activity: session card (expand / collapse) | missing | No expandable per-person-per-day cards. | P1 |
| W-272 | Activity: timeline rows inside a card | partly | Visit timeline only as person events; view, start and error events omitted. | P1 |
| W-274 | Activity: table view (when, who, what, where, detail, device) | partly | Table has no device or detail columns as such; view events absent. | P2 |
| W-275 | Activity: per-person view | partly | People rows lack events, opens, uploaded, views, downloads, errors, links, devices counts. | P2 |
| W-279 | People: search and sort header | partly | Search kept; sort select (recent/uploaded/viewed/errors) gone. | P2 |
| W-280 | People: summary strip | partly | People count only; Google accounts, total uploaded, blocked counts gone. | P2 |
| W-284 | People: person card grid | partly | Rows lack kind, devices, place, uploads, views, blocked tag. | P2 |
| W-287 | People: person profile view | partly | Lost places, last seen/events header details. | P2 |
| W-290 | People: block / unblock account or device cookie | partly | Blocks every account and device together (CHANGELOG: on purpose); cannot block or unblock one chosen device. | P2 |
| W-292 | People: profile stat cards | partly | Lost share opens/downloads split and client error count. | P1 |
| W-293 | People: profile devices list | missing | Only a device count. Searched for OS, browser, risk, network, screen, timezone, language, hardware, last page. | P1 |
| W-294 | People: 'Drop links used' and 'Shares viewed' lists | missing | Searched person page: no "Drop links used" / "Shares viewed" lists or links. | P1 |
| W-295 | People: profile timeline | partly | Timeline omits file views, browsing, media views, starts, autopause, upload errors, admin actions. | P1 |
| W-300 | Image archive: recent and picked folder chips | partly | Picked folders kept; recent-folder chips gone. | P2 |
| W-301 | Image archive: 'Scan' + folder tree | partly | Auto scan and tree; no numeric already-done column. | P2 |
| W-305 | Image archive: file-type chips | partly | Type checkboxes have no counts (counts appear per folder). | P2 |
| W-313 | Image archive: impact card | partly | Lost by-type size breakdown and largest-files list. | P2 |
| W-319 | Image archive: jobs panel 'Progress & history' | partly | Job settings show size and mode; quality, format, parallel, job id gone. | P2 |
| W-324 | Image archive: 'output folder' and 'runner log' links | partly | Output folder kept; runner log link gone. | P2 |
| W-325 | Image archive: job 'files' list | partly | File list lacks "failed only" filter and via/quality tags. | P2 |
| W-327 | Video previews: stat cards | partly | Preview storage tile (and originals size) gone. | P2 |
| W-328 | Video previews: 'Run now' (videos limit, runners) | partly | Make all now; videos limit and runner count inputs gone. | P2 |
| W-331 | Video previews: run state pill + 'open on GitHub' | partly | No run state pill, runner count, next scheduled time, GitHub link on page. | P2 |
| W-332 | Video previews: queue line and no-token note | partly | No standing queue line or token note; only a toast after pressing. | P2 |
| W-333 | Video previews: runs table + 'Retry this run's failures' | partly | "Retry this run's failures" gone; skipped column folded into facts. | P2 |
| W-334 | Video previews: live 'Transcoding now' monitor | partly | Live view lacks "just finished", rate, fps/speed per worker. | P2 |
| W-336 | Video previews: coverage toolbar, folder rows and 'Process selected' | partly | Shift-click and drag selection, per-folder process button gone; tree flattened by album. | P2 |
| W-339 | Pipelines: 'Running now' / 'Nothing running' banner | partly | Rows show states; no Running/Nothing banner or next scheduled work. | P2 |
| W-340 | Pipelines: share index card | partly | Name, status, files kept; partial index, changes pending, last-run trigger and error not shown. | P2 |
| W-342 | Pipelines: 'Recent jobs' disclosure | missing | Searched jobs files for share-index job history; only GitHub runs. | P2 |
| W-343 | Pipelines: RAW / HEIC previews card + 'Run now' | partly | Waiting and totals kept; kept-as-original count and reported-run history gone. | P2 |
| W-344 | Pipelines: GitHub runs list + 'Cancel' | partly | Run list and cancel kept; runner progress dots gone. | P2 |
| W-345 | Pipelines: WebP thumbnails card | missing | Only live progress; past made, already WebP, failed, size before/after gone. | P2 |
| W-346 | Pipelines: Video previews and Image archive summary cards | partly | Summary rows and open links kept; video "queued request yes/no" flag gone. | P2 |
| W-348 | Pipelines: 'Clear orphaned media' (R2 sweep) | partly | Jobs "Old previews" now confirms first; live checked count and "of m" total gone. | P2 |
| W-351 | Admin: confirm or undo for every destructive action | missing | Was a wish. Run cancel, preview stop, unlink, rule run still unconfirmed. | wish |
| W-352 | Logs: nav alerts badge | missing | No unread-error count on nav. | P1 |
| W-353 | Logs: alerts strip (unread errors, area chips, mark all read) | missing | Searched log page: no unread strip, area counts, mark all read. | P1 |
| W-356 | Logs: log rows with detail | partly | Absolute time not relative; read dimming gone. | P2 |
| W-357 | Logs: selection toolbar (select all, copy, mark read, clear) | missing | No row selection, copy or mark read; whole-list CSV export instead. | P1 |
| W-422 | People: delete a guest's data | missing | Was a wish. Searched people files for erase/delete guest data; none. | wish |
| AX-1 | Previews: orphaned-previews count | missing | Old coverage header showed "N orphaned"; no orphan count in admin-previews*-v3.js. | P2 |
| AX-2 | Previews: streaming saved per playthrough | missing | Old "Saved X of streaming per full playthrough" line; searched previews v3 for saved/playthrough. | P2 |

## Order of work

1. Library: 720p copies, their pictures and lengths, hover playback, scrubbing, the album's player and tools.
2. Album page: tile sizes and hover zoom levels, folder card details and hover card, path, toolbar that stays, owner colours, phone captions.
3. Drop page: sent and total per file, clock time, speed and filters on phones, retry after sending.
4. Admin: activity and person pages (event types, filters, dates, devices), live rows, numbers on Home and lists, unread errors in the log.
5. Admin P2 rows, page by page.

## Kept, better, or the same result another way

<details><summary>All rows</summary>

| ID | Feature | v3 | Where | Note |
| --- | --- | --- | --- | --- |
| W-140 | Viewer: open from a gallery tile | kept | share-viewer.js:105 | Opens from the tile with a move from the tile's place. |
| W-141 | Viewer: Back button closes viewer and URL tracks the item | better | share-viewer-v3.js | Back closes the viewer; the address names the item. |
| W-142 | Viewer: copy/share a link to the current file | better | share-viewer-v3.js | Copy link in the bar. |
| W-144 | Viewer: swipe, pinch and double-tap zoom, swipe-down to close | kept | PhotoSwipe |  |
| W-145 | Viewer: zoom loads the full-resolution original | better | share-viewer-v3.js | Zooming in asks for the original; heavy files need a tap. |
| W-146 | Viewer: progressive image loading (thumbnail -> preview -> original) | kept | share-viewer-assets.js |  |
| W-147 | Viewer: neighbour preloading | kept | share-viewer-assets.js |  |
| W-148 | Viewer: rapid browsing mode | kept | share-viewer-engine.js |  |
| W-151 | Viewer: preview error notice with Retry | kept | share-viewer-v3.js |  |
| W-153 | Viewer: scrims behind top and bottom controls | better | share-viewer-v3.css |  |
| W-154 | Viewer: caption bar (name, dimensions, size, date) | changed | share-viewer-v3.js | Name and count in the bar; size, dimensions and date are in Info. |
| W-155 | Viewer: file info panel (open, close, pin) | changed | share-viewer-v3.js | The panel always stays while browsing, so there is no pin. |
| W-156 | Viewer: GPS location in the info panel | kept | share-viewer-v3.js |  |
| W-159 | Viewer: Download current file | kept | share-viewer-v3.js |  |
| W-160 | Viewer: original vs preview indicator | better | share-viewer-tools-v3.js | Was a wish. |
| W-163 | Viewer: filmstrip of thumbnails | kept | share-viewer-strip.js |  |
| W-165 | Viewer: loads more items at the end of a page | kept | share-viewer.js |  |
| W-171 | Viewer: video player | kept | share-viewer-video.js | Play, time, seek, mute, HD and fullscreen, tried in a browser. |
| W-172 | Viewer: video 'optimising…' / 'original' note | kept | share-viewer-video.js |  |
| W-173 | Viewer: video error panel (Retry stream / Download original) | kept | share-viewer-v3.js |  |
| W-174 | Viewer: usage beacons | kept | share-beacon.js |  |
| W-087 | Share gate: opening skeleton | kept | public/share-v3.html:58 | Skeleton kept. |
| W-088 | Share gate: link not available screen | changed | public/share-v3.js:53; public/state-v3.js:45 | State page; button goes to Arukura. |
| W-089 | Share gate: expired share screen | better | public/state-v3.js:102; public/state-v3.js:37 | Message-owner button when set. |
| W-090 | Share gate: paused / revoked share screen | better | public/state-v3.js:48 | Names owner, contact button. |
| W-091 | Share gate: load failure screens (offline / server hiccup) | better | public/state-v3.js:86 | Retry button added. |
| W-092 | Share top bar: brand link and status pill | changed | public/share-v3.html:34; public/drop-v3.css:17 | Arukura wordmark; status pill screen-reader only. |
| W-094 | Share gate: Google sign-in screen | kept | public/share-v3.html:76; public/share.js:207 | Same. |
| W-095 | Share gate: signed-in card and 'Use a different Google account' | kept | public/share-v3.html:82; public/share-v3.js:212 | Also in footer. |
| W-098 | Share gate: sign-in + PIN shows a PIN field with no submit button | better | public/share-v3.js:80 | PIN hidden until signed in. |
| W-099 | Share gate: PIN submits several times after re-gating | kept | public/share.js:250 | Old bug still present: listener added on every showGate. |
| W-100 | Share gate: redirect-mode share (opens Google Drive) | kept | public/share.js:309; public/share-v3.html:99 | Same. |
| W-101 | Share: 'opened' ping | kept | public/share.js:191 | Same. |
| W-102 | Share: fingerprinting on the share page | kept | public/share.js:166 | Fingerprinting still runs. |
| W-103 | Gallery header: share title | changed | public/share-v3.js:123; public/share.js:162 | Owner line replaces 'shared with you' eyebrow; logo kept; new tab title. |
| W-104 | Gallery header: who shared it | better | public/share-v3.js:67 | Owner name shown. |
| W-107 | Gallery header: primary 'Download all' | better | public/share-zip-v3.js:370 | One-click All download. |
| W-108 | Gallery: raw server errors and HTTP codes in messages | kept | public/share.js:679 | Raw server strings still surface. |
| W-109 | Gallery: toast messages | kept | public/share-utils.js:7; public/drop-v3.css:188 | Same. |
| W-110 | Gallery: colour scheme (light only) | better | public/tokens-v3.css:17 | Follows system dark mode. |
| W-111 | Gallery toolbar: overloaded and overflowing on phones | better | public/share-v3.html:117 | Controls in View sheet; bar no longer sticky (W-117). |
| W-112 | Gallery toolbar: Sort | better | public/share-v3.html:122 | All seven kept plus Album order, taken/added dates; per-album memory. |
| W-113 | Gallery toolbar: Show (type filter) | kept | public/share-v3.html:120; public/share-tools-v3.js:63 | Radios; Files only when folder has other files; Live added. |
| W-116 | Gallery: 'Layout & select' sheet on phones | better | public/share-v3.html:114; public/share-tools-v3.js:105 | View sheet; select via Select button. |
| W-119 | Gallery: deep link to a missing folder | kept | public/share.js:502 | Silent trim as before. |
| W-120 | Gallery: folder open failure and mid-browse expiry | better | public/share-v3.js:241; public/share.js:679 | Retry block when blank; mid-browse expiry still a toast. |
| W-121 | Gallery: listing cache | kept | public/share.js:580 | Same cache. |
| W-122 | Gallery: navigation skeleton | kept | public/share-v3.js:181 | Same. |
| W-123 | Gallery: empty folder / empty share | better | public/share-v3.js:236 | Names owner, Back to album. |
| W-124 | Gallery: folders-only hint | kept | public/share.js:868 | Same. |
| W-125 | Gallery: multi-folder section headings | kept | public/share.js:816 | Same. |
| W-126 | Gallery: folder card stuck loading bar | better | public/share-v3.js:158 | No endless loading bar; names wider. |
| W-129 | Gallery: thumbnail warm-up | kept | public/share.js:885 | Same. |
| W-130 | Gallery: 'Load next N' card | kept | public/share.js:905 | Same. |
| W-131 | Gallery: justified photo grid | kept | public/share.js:1650 | Justified; smaller targets, phones up to 3 per row. |
| W-132 | Gallery: image card and failed thumbnails | kept | public/share.js:1545; public/share-v3.js:184 | Fallback shows type and name. |
| W-133 | Gallery: video card with duration | kept | public/share.js:1511 | Duration badge (hidden on hover). |
| W-134 | Gallery: non-media file card (PDF, ZIP, audio, other) | kept | public/share-v3.js:184; public/share.js:1582 | Type, name, size; tap downloads. |
| W-135 | Gallery: opening an item (click and keyboard) | better | public/share.js:1567 | Keyboard open with Enter. |
| W-136 | Gallery: video hover preview and Shift-scrub | kept | public/share.js:1585 | Hover play and Shift scrub shared. |
| W-137 | Gallery: video poster capture and prefetch | kept | public/share-preview.js:339 | Same. |
| W-139 | Gallery: guest activity tracking | kept | public/share-v3.html:169; public/share.js:383 | Same tracking. |
| W-175 | Gallery toolbar: Download format (original / smaller WebP) | kept | public/share-v3.html:137 | Original / Smaller. |
| W-176 | Selection: select a tile on desktop | kept | public/share.js:1553; public/share.js:1572 | Hover check; click toggles while selecting. |
| W-177 | Selection: tapping the select circle on phones opens the viewer | better | public/share-zip-v3.js:368 | Select button. |
| W-178 | Selection: touch long-press drag-select | kept | public/share.js:1584 | Long-press drag kept (only when ZIP allowed). |
| W-179 | Selection: explicit Select mode on touch | better | public/share-v3.html:42 | Explicit Select mode. |
| W-180 | Selection: select all / clear | better | public/share-zip-v3.js:108 | Whole-album Select all; Clear. |
| W-181 | Selection: count and size line | kept | public/share-zip-v3.js:314 | Count and size in dock; survives folder change. |
| W-182 | Selection: sticky selection bar | better | public/share-zip-v3.js:300 | Dock on all sizes. |
| W-183 | Download: ZIP of selected files | better | public/share-zip-v3.js:149 | Over-cap, retry, blocked notices. |
| W-184 | Download: selection with ZIP disabled | removed on purpose | public/share.js:1584 | With ZIP off, selection itself is unavailable. |
| W-185 | Download: ZIP preparation progress | better | public/share-zip-v3.js:352 | Progress, cancel, ready toast. |
| GX-3 | Gallery phones: folder cards layout | changed | public/share-v3.css:220 | Folders are one sideways-scrolling row instead of a grid. |
| W-018 | Drop gate: loading card | changed | public/drop-v3.html:43 | Skeleton replaces eyebrow/headline loading card. |
| W-020 | Drop gate: can't reach the drop (offline on first load) | changed | public/state-v3.js:54; public/state-v3.js:86 | State page with retry. |
| W-021 | Drop gate: link not found | changed | public/state-v3.js:45 | Now says to ask the sender; button goes to Arukura. |
| W-022 | Drop gate: drop has closed (expired) | better | public/state-v3.js:47; public/state-v3.js:102 | Names owner; Message button when contact set. |
| W-023 | Drop gate: link paused | better | public/state-v3.js:48 | Names owner; contact button; check-again. |
| W-024 | Drop gate: upload budget reached | better | public/state-v3.js:49 | Plain 'This link is full'. |
| W-025 | Drop gate: server error | kept | public/drop.js:49; public/state-v3.js:55 | Retry and reassurance kept. |
| W-026 | Drop gate: Continue with Google sign-in | kept | public/drop.js:105; public/drop-gate-v3.js:167 | Sign-in and signinError kept; blocked-cookie warning added. |
| W-027 | Drop gate: PIN / password entry | kept | public/drop-gate-v3.js:157 | Code/password, eye, Enter, Unlock drop. 'Ask owner' line hidden by CSS. |
| W-028 | Drop gate: empty PIN check | kept | public/drop.js:189 | Same. |
| W-030 | Drop gate: too-many-attempts cooldown | kept | public/drop.js:229 | Countdown in gate error line. |
| W-031 | Drop gate: remembered PIN for the tab | kept | public/drop.js:207 | Unchanged. |
| W-032 | Drop gate: file dropped on the gate opens in the tab | better | public/drop-gate-v3.js:37 | Files held until unlock. |
| W-033 | Drop gate: device fingerprint on page load | kept | public/drop.js:62 | Fingerprinting still runs despite planned cut. |
| W-034 | Uploader header: who is collecting, title, welcome | changed | public/drop-gate-v3.js:133 | Owner strip and headline; default welcome line 'Send original photos and videos here.' no longer shown. |
| W-035 | Uploader header: limits facts line | kept | public/drop.js:265; public/drop-v3.html:116 | Same facts; signed-in shown as profile chip; 'until' date added. |
| W-037 | Uploader: transfer note / promo block | kept | public/drop-v3.html:98; public/drop.js:387 | Title, text, video, CTA kept. |
| W-039 | Uploader: 'Sending as' name and folder alias | kept | public/drop-v3.html:111; public/drop-gate-v3.js:126 | Name and folder alias; signed-in guests can edit profile. |
| W-040 | Uploader: name required before adding files | better | public/drop-gate-v3.js:107; public/drop-gate-v3.js:92 | Dropped files are kept until name entered. |
| W-042 | Uploader: Choose files / Choose a folder buttons | kept | public/drop-v3.html:154; public/drop-v3.html:135 | Files and folder pickers, both phases. |
| W-043 | Uploader: page-wide drag and drop | kept | public/drop-gate-v3.js:47 | Page-wide, folders walked. |
| W-044 | Uploader: folder walk on drop | kept | public/drop-walk.js:13; public/drop-gate-v3.js:51 | Same walker. |
| W-045 | Uploader: adding files (dedupe, empty, resume match) | kept | public/drop.js:422 | Same dedupe and toast. |
| W-049 | Uploader: 'Retry N failed' re-uploads skipped files | kept | public/drop-render.js:196; public/drop-v3.html:178 | Button kept; count excludes oversize files. |
| W-050 | Uploader: offline auto-pause and resume | kept | public/drop-v3.html:85; public/drop-queue.js:55 | Banner and toasts. |
| W-051 | Uploader: cancel a file / Cancel all | kept | public/drop-up-v3.js:172; public/drop-v3.html:137 | Cancel all is an icon button. |
| W-052 | Uploader: one canceled file blocks completion | better | public/drop-receipt-v3.js:32 | Canceled files no longer block completion. |
| W-053 | Uploader: Pause / Resume | kept | public/drop-v3.html:133; public/drop.js:359 | Same. |
| W-054 | Uploader: link size limit reached mid-upload | kept | public/drop-up-v3.js:88; public/drop-queue.js:283 | New wording. |
| W-055 | Uploader: per-file error messages | kept | public/drop-up-v3.js:200; public/drop-render.js:401 | Visible copy plus code tooltip. |
| W-056 | Uploader: toast per event and per failed file | kept | public/drop-queue.js:292; public/drop-v3.css:188 | Same toasts. |
| W-057 | Uploader: 'Drive saved - log delayed' warning state | kept | public/drop-up-v3.js:195 | Plus receipt note. |
| W-058 | Uploader: scoreboard tag and lanes | removed on purpose | public/drop-v3.html:188 | Phase tag and 'c/max lanes' gone; desktop shows 'N at a time'. |
| W-059 | Uploader: files-in-Drive counter (MADE) | changed | public/drop-up-v3.js:63 | 'N of M', counts skipped as landed; count-up and pulse animation gone. |
| W-062 | Uploader: shot chart and speed sparkline | removed on purpose | public/drop-v3.html:188 | Per-file chart and speed sparkline gone; train progress line instead. |
| W-066 | Upload engine: chunk accepted without Range header (H1) | kept | public/drop-queue.js:489 | Shared engine, unchanged. |
| W-067 | Upload engine: chunk size off 256 KiB multiples (H2) | kept | public/drop-state.js:33 | Shared engine, unchanged. |
| W-068 | Upload engine: queue, sessions, chunked resumable PUTs, backoff, watchdog | kept | public/drop-v3.html:201 | Same engine. |
| W-069 | Upload engine: adaptive parallelism | kept | public/drop.js:158 | Same. |
| W-070 | Uploader: live progress socket to admin | kept | public/drop-live.js:24 | Same socket and toast. |
| W-071 | Uploader: keep screen awake and warn before leaving | kept | public/drop-live.js:74; public/drop.js:374 | Same. |
| W-073 | Uploader: Report a problem | better | public/report-v3.js:30; public/drop-gate-v3.js:64 | Guest can describe problem; failure shown. |
| W-074 | Uploader: click telemetry (trekker) | removed on purpose | docs/CHANGELOG.md:904; public/drop-v3.html:29 | Trekker not loaded on v3. |
| W-075 | Uploader: dark mode | better | public/station-v3.css:21 | Follows system dark mode. |
| W-076 | Court: full-viewport canvas (rim, net, pile, Drive box) | removed on purpose | docs/CHANGELOG.md:904; public/drop-v3.html:29 | Court canvas retired. |
| W-077 | Court: shot queue, pile and Drive-box ingest | removed on purpose | docs/CHANGELOG.md:904; public/drop-v3.html:29 | Shot animations retired. |
| W-078 | Court: ball physics and net cloth | removed on purpose | docs/CHANGELOG.md:904; public/drop-v3.html:29 | Ball and net physics retired. |
| W-079 | Court: drag card stack with type tally and previews | removed on purpose | docs/CHANGELOG.md:904; public/drop-v3.html:29 | Drag card stack, type tally and previews retired. |
| W-080 | Court: bench seats (lanes) | removed on purpose | docs/CHANGELOG.md:904; public/drop-v3.html:29 | Bench retired; Cancel all, Pause, Add kept in progress card. |
| W-081 | Court: Drive tray with latest arrivals | removed on purpose | public/drop-v3.html:188 | In-Drive tray, destination folder path and latest arrivals gone. |
| W-084 | Done: per-file receipt with exceptions | better | public/drop-receipt-v3.js:39 | Some/none/all receipts; lists exceptions, not every file; Save receipt only when all arrived. |
| W-085 | Done: completion toast | kept | public/drop-render.js:415 | Same completion toasts. |
| W-408 | Drop gate: blocked guest screen | better | src/worker.js:147; public/state-v3.js:52 | Styled blocked page with Report button for /d/ and /s/. |
| W-409 | Drop gate: sign-in and PIN together, and switching Google account | kept | public/drop.js:64; public/drop-gate-v3.js:126 | Sign-in then code; shows 'Signed in with Google' chip and name. |
| W-410 | Uploader: file-count and session limits reached | better | public/drop-up-v3.js:88; public/state-v3.js:49 | Says how many arrived and who to tell. |
| W-411 | Uploader: link closes or Drive fills mid-upload | better | public/drop-up-v3.js:98; public/drop-up-v3.js:102 | Notices say what arrived; same per-file engine. |
| W-412 | Uploader: browser storage or cookies blocked | better | public/public.js:6; public/drop-gate-v3.js:171 | Same storage fallback; blocked-cookie warning added. |
| W-189 | Admin sign-in: copy promises a 30-day session and a 15-minute lockout | better | public/admin-v3.html:47 | Copy now says 7 days; 429 message counts seconds. |
| W-190 | Admin sign-in: Unlock can be submitted twice | better | public/admin-v3.js:131 | Button disabled while the token request runs. |
| W-191 | Admin boot: session check flashes the sign-in card | better | public/admin-v3.html:31 | Loading screen before session check resolves. |
| W-192 | Admin: session expiry bounces to sign-in with no message | better | public/admin-v3.js:121 | Signed-out message shown on any 401. |
| W-194 | Admin nav: lock / Lock dashboard (log out) | changed | public/admin-v3.html:88 | Desktop rail logout; on phone only from Home header. |
| W-195 | Admin nav: sidebar with 10 destinations and 2 create buttons | changed | public/admin-v3.html:54 | Fewer nav entries as links; Activity, Previews, Images, Log moved inside People/System. Badges see 252, 352. |
| W-196 | Admin nav (mobile): bottom bar and More sheet | changed | public/admin-v3.html:438 | Five-tab bar, no More sheet; other pages reached through People, System, Home. |
| W-197 | Admin routing: bad link-detail URL fails silently | better | public/admin-drop-v3.js:323 | Bad slug shows "This drop doesn't exist". |
| W-199 | Admin shell: 15 s polling plus 1 s live re-render | changed | public/admin-v3.js:27 | 60 s poll plus socket instead of 15 s; parts redraw only on change. |
| W-200 | Overview: load failure leaves skeletons forever | better | public/admin-v3.html:82 | Load error with retry. |
| W-202 | Overview: 30-day activity chart | kept | public/admin-home-v3.js:116 | 30-day bars, today highlighted instead of peak, tooltips, most-on note. |
| W-203 | Overview: chart metric chips | changed | public/admin-v3.html:109 | Chips became a select with all six metrics. |
| W-206 | Admin: feedback after actions (no toast system) | better | public/admin-actions-v3.js:42 | Toasts with undo. |
| W-207 | Admin: in-house confirm dialog | kept | public/admin-actions-v3.js:22 | In-house confirm dialog. |
| W-209 | Admin: dark mode / theme | better | public/admin-v3.html:431 | Dark when device is dark. |
| W-210 | Admin panes: eyebrow + big title + grey subtitle headers | changed | public/admin-v3.html:115 | Plain titles; eyebrows and subtitles removed. |
| W-213 | Drops: 'Expired & archived' section | changed | public/admin-v3.html:115 | No collapsed Expired & archived list; Ended filter instead, All includes them. |
| W-214 | Drops card: Copy link | kept | public/admin-actions-v3.js:158 | Copy link in row menu. |
| W-215 | Drops card: Open Drive folder | kept | public/admin-actions-v3.js:160 | Open in Drive in menu; hidden when no folder yet. |
| W-216 | Drops: Pause / Resume link | better | public/admin-actions-v3.js:42 | Pause/resume with response check, toast, undo. |
| W-217 | Drops: Archive / Unarchive link | better | public/admin-drop-v3.js:103 | Archive in list and detail menus. |
| W-218 | Drops: Delete link | better | public/admin-actions-v3.js:101 | Delete checks answer; bulk delete added. |
| W-219 | Drops: undo or typed confirmation for destructive actions | better | public/admin-actions-v3.js:42 | Was a wish. Undo for pause/archive; delete and trash still confirm only. |
| W-222 | New drop link: optional settings and defaults | changed | public/admin-form-data-v3.js:22 | All options present; date replaces days (max 29, blank = never); access defaults to password, not Google. |
| W-230 | Drop detail: row 'open' file | better | public/admin-drop-v3.js:216 | Direct Drive link. |
| W-231 | Drop detail: row 'remove' (move file to Drive trash) | kept | public/admin-drop-v3.js:203 | Confirm then move to Drive trash. |
| W-232 | Drop detail: refresh / sync from Drive | changed | public/admin-drop-v3.js:110 | No refresh button (auto poll); Sync from Drive in menu. |
| W-233 | Drop detail: upload sessions debug panel | changed | public/admin-v3.html:181 | Same six filters, file search, expandable logs; auto reload replaces Refresh. |
| W-235 | Drop detail: Clear password | changed | public/admin-form-data-v3.js:64 | No Clear password button; switch access away from Password and save. |
| W-239 | Shares card: Sign-in on/off toggle | changed | public/admin-share-form-v3.js:53 | Sign-in only through Settings access choice then Save. |
| W-240 | Shares: Pause / Resume and Archive / Unarchive | kept | public/admin-actions-v3.js:162 | Pause/resume and archive/unarchive in menu. |
| W-241 | Shares: Delete share | better | public/admin-actions-v3.js:101 | Delete checks the server answer. |
| W-242 | Shares card: 'Process now' (re-index) | changed | public/admin-share-v3.js:77 | "Read Drive" on share page and System jobs; server defaults to full walk. |
| W-243 | Shares header: 'Make RAW previews' | changed | public/admin-jobs-data-v3.js:52 | System jobs, Thumbnails row, Run now. |
| W-247 | Share create/edit: Redirect visitor experience | kept | public/admin-share-form-v3.js:49 | "Open Google Drive instead of a gallery" toggle. |
| W-248 | Share edit dialog | kept | public/admin-share-form-v3.js:53 | All fields in Settings tab; remove PIN by changing access. |
| W-249 | Shares: share detail page | better | public/admin-share-v3.js:96 | Was a wish. Share page with viewers and settings; no download counts. |
| W-250 | Live: page header and 'Refresh snapshot' | changed | public/admin-v3.js:227 | No Refresh snapshot button; socket reconnects itself. |
| W-265 | Activity: clear filters link | changed | public/admin-v3.html:236 | No clear button; choose All and empty the search. |
| W-271 | Activity: 'profile' link from a session card | kept | public/admin-people-v3.js:66 | Name links to the profile. |
| W-273 | Activity: 'Load earlier days' button | kept | public/admin-people-v3.js:45 | Load earlier, 7 days at a time. |
| W-276 | Admin: person, filter and job views have no URL | better | public/admin-v3.js:58 | Was a wish. Person profile has a URL; activity and log filters still do not. |
| W-277 | People: tab page (person grid) at /admin/people | changed | public/admin-v3.html:234 | Table with tabs People, Activity, Blocked, Matches instead of card grid. |
| W-278 | People: loading and error states | better | public/admin-v3.html:240 | Loading and error with retry; raw message not shown. |
| W-281 | People: suggested merges panel + 'run now' | kept | public/admin-matches-v3.js:62 | Matches tab with "Look for matches". |
| W-282 | People: suggestion 'merge' button | better | public/admin-matches-v3.js:118 | "Same person" with undo. |
| W-283 | People: suggestion 'dismiss' link | kept | public/admin-matches-v3.js:118 | "Not the same". |
| W-285 | People: 'N visits without sign-in' disclosure | changed | public/admin-people-v3.js:170 | Toggle "visits without sign-in". |
| W-286 | People: blocked list with 'unblock' | better | public/admin-people-v3.js:117 | Blocked tab with Unblock and confirm. |
| W-288 | People: identity chips with unlink ✕ | kept | public/admin-person-v3.js:117 | Joined identities with remove button. |
| W-289 | People: 'same person as … merge' (unsigned profiles) | better | public/admin-person-v3.js:125 | Pick account and join, undoable. |
| W-291 | People: 'block fingerprint' button | removed on purpose | docs/CHANGELOG.md:492 | CHANGELOG: blocking is one step; per-fingerprint button replaced, fingerprints blocked with the person. |
| W-296 | Image archive: tab page at /admin/images | changed | public/admin-v3.html:330 | One form with side impact and jobs; reached via System jobs. |
| W-297 | Image archive: known-folder select | kept | public/admin-images-v3.js:72 | Album select with Shares and Drops groups. |
| W-298 | Image archive: paste Drive link + 'add' | kept | public/admin-images-v3.js:60 | Paste link. |
| W-299 | Image archive: 'browse Drive' folder picker | kept | public/admin-images-v3.js:275 | Drive folder picker. |
| W-302 | Image archive: recipe preset cards | kept | public/admin-images-v3.js:237 | Five presets with size estimate. |
| W-303 | Image archive: encoding knobs (resolution cap, quality, format, size target) | kept | public/admin-v3.html:354 | Megapixels, quality, format, size target. |
| W-304 | Image archive: metadata cards (Keep / Remove GPS / Strip) | kept | public/admin-v3.html:356 | Keep, remove GPS, strip. |
| W-306 | Image archive: processing speed slider | kept | public/admin-images-v3.js:236 | Speed 1-8. |
| W-307 | Image archive: protections and skip rules | kept | public/admin-images-data-v3.js:26 | Only-if-smaller, sidecar, largest-first, min MB, exclude. |
| W-308 | Image archive: 'Skip files modified in the last N days' | kept | public/admin-images-data-v3.js:51 | Skip recently modified days. |
| W-309 | Image archive: originals mode Copy / Archive | kept | public/admin-v3.html:370 | Copy or archive. |
| W-310 | Image archive: Replace mode + 'Type REPLACE' confirmation | removed on purpose | public/admin-images-data-v3.js:123 | CHANGELOG.md:24 "Overwriting originals is gone"; old replace jobs can only be stopped. |
| W-311 | Image archive: 'Email me a digest' toggle | kept | public/admin-images-data-v3.js:26 | E-mail switch. |
| W-312 | Image archive: 'Try it on one photo' compare | kept | public/admin-images-trial-v3.js:57 | Largest first, another random, split slider, real pixels. |
| W-314 | Image archive: 'Start' / 'Queue after running job' | kept | public/admin-images-v3.js:162 | Start with confirm; server queues behind running job. |
| W-315 | Image archive: save recurring rule | better | public/admin-images-v3.js:197 | Save rule, and edit an existing one. |
| W-316 | Image archive: rule 'run now' / 'pause' / 'enable' | kept | public/admin-images-data-v3.js:143 | Run now and on/off; replace rules cannot run. |
| W-317 | Image archive: rule 'load recipe' | changed | public/admin-images-v3.js:197 | Change loads the rule into the form. |
| W-318 | Image archive: rule 'delete' | kept | public/admin-images-v3.js:197 | Delete with confirm. |
| W-320 | Image archive: job 'pause' / 'resume' | kept | public/admin-images-data-v3.js:90 | Pause/resume. |
| W-321 | Image archive: job 'cancel' | kept | public/admin-images-data-v3.js:91 | Cancel with confirm. |
| W-322 | Image archive: job 'undo' | better | public/admin-images-data-v3.js:104 | Undo stops when stuck and reports remainder. |
| W-323 | Image archive: job 'switch to archive / copy' | kept | public/admin-images-data-v3.js:104 | Move to archive / back to copies. |
| W-326 | Video previews: tab page at /admin/previews | changed | public/admin-v3.js:58 | /admin/previews kept, reached via System jobs. |
| W-329 | Video previews: 'Stop run' | kept | public/admin-previews-v3.js:187 | Stop run. |
| W-330 | Video previews: 'Rescan' buttons | kept | public/admin-previews-v3.js:47 | Read Drive again. |
| W-335 | Video previews: coverage loading, error and crawl notes | kept | public/admin-previews-v3.js:47 | Scan, error and unreadable/too-deep notes. |
| W-337 | Video previews: failed files 'Retry all' / 'retry' | kept | public/admin-previews-v3.js:106 | Retry all and per video. |
| W-338 | Pipelines: tab page and auto-refresh | changed | public/admin-jobs-v3.js:105 | One job list, auto refresh. |
| W-341 | Pipelines: per-share 'Process now' | kept | public/admin-jobs-data-v3.js:84 | Read now per album. |
| W-347 | Pipelines: Drive change feed 'Check now' | kept | public/admin-jobs-v3.js:105 | Check now with toast result. |
| W-349 | Pipelines: one jobs table with plain states | better | public/admin-jobs-v3.js:105 | Was a wish. One jobs table. |
| W-350 | Admin: native alert / confirm / prompt dialogs (10) | better | public/admin-actions-v3.js:22 | In-house dialogs. |
| W-354 | Logs: area and level filters | kept | public/admin-log-v3.js:106 | Level chips and area filter. |
| W-355 | Logs: 'refresh' button | changed | public/admin-v3.js:212 | No refresh button; reloads with 60 s poll. |
| W-358 | Logs: 'older…' paging | kept | public/admin-v3.html:404 | Load older, 100 per page (was 200). |
| W-359 | E-mail: Upload started | kept | public/admin-v3.js:58 | /admin/live opens Home. |
| W-360 | E-mail: Upload finished (session digest) | kept | public/admin-v3.js:58 | /admin/links/<slug> resolves. |
| W-361 | E-mail: Client error alert | kept | public/admin-v3.js:65 | /admin/logs resolves to Log. |
| W-362 | E-mail: Image archive job done | kept | public/admin-v3.js:58 | /admin/images resolves. |
| W-363 | E-mail: Video previews run done | kept | public/admin-v3.js:58 | /admin/previews resolves. |
| W-417 | Admin: Google Drive connection health and reconnect | better | public/admin-v3.html:76 | Drive banner, rail status, reconnect instructions. |
| W-418 | Shares: per-share 'Show photo location' setting | better | public/admin-share-form-v3.js:58 | Was a wish. Per-share location switch. |
| W-419 | Admin: owner profile and global settings | better | public/admin-v3.html:408 | Settings page with owner profile and defaults. |
| W-420 | Drops and shares: search, filter and drop-to-share links | better | public/admin-drops-v3.js:5 | Search and filter on drops, search on shares; no state filter on shares. |
| W-421 | Admin sign-in: wrong Google account | kept | public/admin-v3.js:150 | Wrong account message. |

</details>
