# Phase A summary: feature wiki

Written 2026-12-12. Source of truth: `phase-a-rows.json` (423 rows). Notion:
"Platform v3 — Feature Wiki" inside the private draft page "Platform v3 —
Discovery" (https://app.notion.com/p/43365ff54ad3810da504d3c74bbd6525).

## Counts

| | |
| --- | --- |
| Rows | 423 (W-424, the ban-check gap, was added on 2026-12-13; before that: 422 = 407 drafted, then the review round: +16 new, 1 duplicate retired as W-211, 44 corrected; the 16 new rows were then re-checked against the code) |
| Status | works 174, confusing 114, buggy 94, missing 35, should-exist 6 |
| Verdict | change 303, keep 51, cut 39, new 30 (W-115 hover zoom: cut → change, owner decision T5) |
| Severity | blocker 7, high 48, medium 171, low 197 |
| Observed via | live+code 138, fixture+code 45, code-only 239 |
| By area | Landing 12, Legal 6, Drop – gate 18, Drop – upload 52, Drop – done 4, Share – gate 16, Share – gallery 39, Share – viewer 35, Share – download 15, Admin – overview 28, Admin – drops 25, Admin – shares 15, Admin – live 8, Admin – people/activity 39, Admin – pipelines/previews/images 54, Admin – logs 7, E-mail 6, Background jobs 43 |

## Done check

| Check | Result |
| --- | --- |
| Every `worker.js` route maps to a row | 119 / 119 |
| Every page and module maps to a row (6 HTML, `share.js` + 22 `share-*`, 18 `admin*`, 17 `drop*`, `public.js`, `identity.js`, `skeleton.js`, `adaptive-concurrency.js`) | 68 / 68 |
| H1–H20 each map to a row | 20 / 20 |
| Every friendliness check has a verdict | 36 / 36 (34 fall short, 2 meet: GA-2 title, GA-4 expiry) |
| Notion row count equals the JSON row count | 423 = 423 (SQL read-back 2026-12-13: 423 rows, 39 cut, 94 buggy, 171 medium) |

## Method

- Eight agents read every file end to end; their raw inventories are in `raw/`.
- Six agents drafted rows by area against one spec (`phase-a-spec.md`).
- Each agent opened the cited `file:line` before marking a row buggy with high or blocker severity. Four claims were downgraded after the code was checked:
  - truncated ZIP;
  - H3: a started lockout is stored in KV, only the counters live in memory;
  - the PIN cooldown;
  - the already-in-Drive check.
- `tools/merge-rows.mjs` validates every enum value, assigns the W-IDs and runs the coverage checks.
- The runtime evidence is O1–O26 in `inventory.md` and the 88 screenshots in `screenshots/`.
- **Deviation from the brief:** admin was observed in the Playwright Chrome window, with the owner's approval, because built-in-pane screenshots cannot be saved as files. The owner signed in there themselves.

## Top 15 problems by severity

There are 7 blocker rows: data loss, a privacy or security exposure, or a task a guest cannot finish.

| # | Row | Severity | Problem |
| --- | --- | --- | --- |
| 1 | W-156 | blocker | Every guest who opens a photo's details sees its exact GPS coordinates. There is no opt-in and no owner setting (H8). W-418 adds the missing per-share setting. |
| 2 | W-066 | blocker | A `308` with no `Range` header is treated as "chunk received". Google means "nothing stored", so a file can complete with missing bytes (H1). |
| 3 | W-404 | blocker | Microsoft Clarity session replay is injected into every page, including `/admin` (H7). |
| 4 | W-387 | blocker | The duplicate preflight returns other uploaders' file names and IDs (H5). |
| 5 | W-391 | blocker | Inline originals are served with public cache headers, so shared caches can keep private photos (H18). |
| 6 | W-379 | blocker | The transcoder websocket still accepts the admin token as a `?token=` query parameter, which ends up in logs. |
| 7 | W-135 | blocker | Gallery tiles are not focusable, so a keyboard user cannot open any item. |
| 8 | W-416, W-417 | high | A ZIP of more than 1000 files silently keeps only 1000 (`src/share-zip.js:30`). A broken Drive connection has no status or reconnect action in admin. |
| 9 | W-141 | high | Opening a photo does not change the URL, so phone Back leaves the viewer open and changes the folder underneath. Items cannot be deep-linked (O4). |
| 10 | W-049, W-052 | high | "Retry N failed" re-uploads files already in Drive. One canceled file stops the page from ever reaching "done". |
| 11 | W-033, W-403, W-102, W-015 | high | Drop and share pages run Fingerprint Pro silently, with no consent control. |
| 12 | W-386, W-380 | high | The finished-upload endpoint needs no PIN (H4). The upload websocket is unauthenticated, so the admin Live view can be spoofed (H10). |
| 13 | W-177, W-179 | high | On phones, tapping a tile's select circle opens the viewer. There is no Select mode, so guests cannot pick several files on touch (O8). |
| 14 | W-107, W-104, W-419 | high | Gallery: no primary "Download all" above the fold. Guest pages never say whose share it is, because there is no owner profile to show. |
| 15 | W-206, W-200, W-239 | high | Admin actions give no feedback, and a failed pause, archive or delete looks like success. The share "Sign-in on/off" toggle is a one-click security downgrade. |

## Review round (agy, 2026-12-12)

agy returned 23 findings on this summary and the rows.

**Fixed (19 findings):**
- counts that did not add up;
- the check-verdict sentence;
- four checks wrongly marked "meets" (UP-1, UP-4, BR-1, VW-2), now mapped to the rows that show the shortfall;
- the missing GA-6 and GF-1 mappings;
- the folder-ID contradiction: W-118 was wrong; the hash holds hashed tokens (`src/share.js:270-271`);
- the W-045 and W-219 text;
- the W-205/W-211 duplicate (W-211 retired);
- shared admin handlers graded differently on two tabs (W-244/W-348, W-242/W-341);
- W-165 under-rated;
- the blocker rubric applied to 6 more rows;
- inconsistent fingerprinting and silent-failure severities;
- three keep verdicts that list changes (now change);
- W-397's verdict;
- W-349's empty "lacks";
- W-350/W-351 moved to Admin – overview;
- the nav counts in W-195/W-258;
- an "Observed via" audit (Share rows backed only by fixtures are now fixture+code);
- 16 missing states added as W-408 to W-423.

**Rejected (3):**
- Repro steps on buggy rows that already cite v3: kept, because they add exact steps and cost nothing.
- W-407 (shared helpers) stays under Landing, because the Area list has no "shared" value.
- Guest roles on Background-jobs rows such as fingerprinting are kept, because they show who is affected.

**Deferred (1):** the folder-drop interaction between per-uploader folders and subfolders (W-042/W-043/W-045) needs a runtime check that only a live drop link allows. It is recorded as an open question for Phase B.

**Code check of the 16 new rows:** an agent re-read the code behind W-408 to W-423 and rewrote each row from what it found. Only W-413 (file-name search), W-418 (per-share location setting) and W-422 (delete a guest's data) are truly absent. The others exist in part and now record the exact gap. W-417 moved from blocker to high: a Drive outage does reach the owner indirectly (a guest's failed upload is logged as a client error and e-mailed; `src/drive.js:40-51`), but admin has no connection status or reconnect action. W-416 is high. W-412 is now medium (see "External critique" below).

**External critique (2026-12-12):** a second model audited the wiki. I checked 7 of its claims against the code; 6 were correct and 1 was partly correct. Five rows changed: W-412 (blocked storage does not stop the page, because `public/public.js:10-44` wraps it; severity high to medium), W-037 (theme URLs are https-only, `src/util.js:89-98`), W-314 (the repro was wrong; a second job queues), W-047 (finished rows do not fade; `leaving` is never rendered) and W-386 (also skips the link-state check). Details and the 42 unchecked findings: `phase-a-critique.md`.

## Notion read-back (2026-12-12)

SQL read-back of the data source:
- 422 rows and 422 distinct IDs, all matching `W-[0-9]{3}`, all at or below W-423, and W-211 absent. That is exactly the JSON's ID set: W-001 to W-423 minus the retired W-211.
- Severity: blocker 7, high 48, medium 170, low 197.
- Status: works 174, confusing 114, buggy 93, missing 35, should-exist 6.
- Area: 18 values, each count equal to the JSON (see "Counts").

- Observed via: live+code 138, fixture+code 45, code-only 239.
- Verdict: change 301, keep 51, cut 40, new 30.

All five breakdowns equal the JSON (second read-back, after the 16 code-checked rows were synced). The push dropped no row.

## Code-only gaps

239 of 422 rows are code-only. These states were never seen running:
- share PIN gate and wrong share PIN (no PIN-protected share was used);
- share and drop sign-in gates;
- ZIP preparation;
- upload budget exceeded;
- a very large batch;
- a real chunk failure with per-file retry (offline only paused);
- the Live view during an active upload;
- drop wrong-PIN and offline at 375 px;
- all 5 e-mails;
- every background job.

## Coverage matrices

Module → rows, check → rows, and code-only rows by area.

| Module | Rows | W-IDs |
| --- | --- | --- |
| adaptive-concurrency.js | 1 | W-069 |
| admin-activity-tools.js | 14 | W-259, W-260, W-261, W-262, W-263, W-264, W-265, W-266 … (+6) |
| admin-activity.js | 6 | W-258, W-269, W-270, W-271, W-272, W-273 |
| admin-chart.js | 1 | W-202 |
| admin-detail.js | 13 | W-197, W-216, W-218, W-220, W-227, W-228, W-229, W-230 … (+5) |
| admin-folders.js | 2 | W-224, W-225 |
| admin-images-plan.js | 4 | W-308, W-312, W-313, W-401 |
| admin-images-rules.js | 7 | W-310, W-315, W-316, W-317, W-318, W-350, W-351 |
| admin-images.js | 28 | W-296, W-297, W-298, W-299, W-300, W-301, W-302, W-303 … (+20) |
| admin-links.js | 16 | W-207, W-212, W-213, W-214, W-216, W-217, W-218, W-219 … (+8) |
| admin-live.js | 9 | W-199, W-204, W-251, W-252, W-253, W-254, W-255, W-256 … (+1) |
| admin-logs.js | 9 | W-276, W-352, W-353, W-354, W-355, W-356, W-357, W-358 … (+1) |
| admin-people-profile.js | 14 | W-275, W-276, W-287, W-288, W-289, W-290, W-291, W-292 … (+6) |
| admin-people.js | 15 | W-271, W-277, W-278, W-279, W-280, W-281, W-282, W-283 … (+7) |
| admin-pipelines.js | 14 | W-338, W-339, W-340, W-341, W-342, W-343, W-344, W-345 … (+6) |
| admin-previews.js | 13 | W-326, W-327, W-328, W-329, W-330, W-331, W-332, W-333 … (+5) |
| admin-shares.js | 21 | W-219, W-236, W-237, W-238, W-239, W-240, W-241, W-242 … (+13) |
| admin-state.js | 10 | W-195, W-196, W-197, W-198, W-202, W-203, W-208, W-228 … (+2) |
| admin.html | 48 | W-010, W-188, W-189, W-194, W-195, W-196, W-198, W-201 … (+40) |
| admin.js | 52 | W-188, W-189, W-190, W-191, W-192, W-193, W-194, W-195 … (+44) |
| drop-batch.js | 4 | W-032, W-041, W-043, W-079 |
| drop-bench.js | 2 | W-051, W-080 |
| drop-court-ball.js | 1 | W-078 |
| drop-court-physics.js | 1 | W-078 |
| drop-court-shots.js | 2 | W-059, W-077 |
| drop-court.js | 1 | W-076 |
| drop-eta.js | 1 | W-060 |
| drop-live.js | 4 | W-030, W-052, W-070, W-071 |
| drop-queue.js | 18 | W-039, W-047, W-048, W-049, W-050, W-051, W-053, W-054 … (+10) |
| drop-render.js | 24 | W-036, W-046, W-047, W-049, W-051, W-052, W-054, W-055 … (+16) |
| drop-report.js | 1 | W-073 |
| drop-resume.js | 3 | W-064, W-065, W-412 |
| drop-state.js | 6 | W-031, W-049, W-067, W-068, W-411, W-412 |
| drop-trekker.js | 2 | W-074, W-402 |
| drop-utils.js | 1 | W-056 |
| drop-walk.js | 1 | W-044 |
| drop.html | 28 | W-010, W-018, W-019, W-033, W-034, W-036, W-037, W-039 … (+20) |
| drop.js | 40 | W-018, W-019, W-020, W-021, W-022, W-023, W-024, W-025 … (+32) |
| identity.js | 5 | W-015, W-016, W-102, W-403, W-408 |
| index.html | 11 | W-001, W-002, W-003, W-004, W-005, W-006, W-007, W-008 … (+3) |
| privacy.html | 8 | W-005, W-010, W-012, W-014, W-015, W-016, W-017, W-422 |
| public.js | 1 | W-407 |
| share-access.js | 3 | W-095, W-409, W-414 |
| share-beacon.js | 1 | W-139 |
| share-cache.js | 1 | W-121 |
| share-download.js | 7 | W-108, W-159, W-160, W-173, W-175, W-186, W-187 |
| share-fx.js | 1 | W-138 |
| share-gallery-layout.js | 3 | W-117, W-128, W-131 |
| share-preview.js | 3 | W-133, W-136, W-137 |
| share-select.js | 13 | W-107, W-108, W-176, W-178, W-180, W-181, W-182, W-183 … (+5) |
| share-selection-engine.js | 1 | W-178 |
| share-smart-header.js | 1 | W-117 |
| share-state.js | 3 | W-097, W-112, W-184 |
| share-trekker.js | 1 | W-139 |
| share-utils.js | 2 | W-108, W-109 |
| share-video-session.js | 1 | W-133 |
| share-viewer-assets.js | 9 | W-146, W-147, W-148, W-149, W-150, W-151, W-160, W-166 … (+1) |
| share-viewer-engine.js | 5 | W-145, W-146, W-148, W-149, W-166 |
| share-viewer-info.js | 8 | W-153, W-154, W-155, W-156, W-157, W-158, W-174, W-418 |
| share-viewer-panels.js | 13 | W-142, W-145, W-149, W-152, W-159, W-160, W-161, W-162 … (+5) |
| share-viewer-state.js | 1 | W-164 |
| share-viewer-strip.js | 2 | W-163, W-164 |
| share-viewer-video.js | 4 | W-167, W-171, W-172, W-173 |
| share-viewer.js | 16 | W-140, W-141, W-142, W-143, W-144, W-145, W-146, W-147 … (+8) |
| share.html | 30 | W-010, W-087, W-088, W-089, W-092, W-093, W-094, W-097 … (+22) |
| share.js | 61 | W-088, W-089, W-090, W-091, W-092, W-093, W-094, W-095 … (+53) |
| skeleton.js | 2 | W-087, W-122 |
| terms.html | 3 | W-010, W-013, W-014 |

| Check | Rows | W-IDs | Verdict |
| --- | --- | --- | --- |
| UP-1 | 3 | W-027, W-034, W-419 | falls short (missing) |
| UP-2 | 3 | W-035, W-036, W-410 | falls short (confusing/missing) |
| UP-3 | 10 | W-046, W-047, W-048, W-049, W-051, W-055, W-059, W-063 … (+2) | falls short (confusing/buggy/missing) |
| UP-4 | 3 | W-052, W-060, W-061 | falls short (buggy) |
| UP-5 | 5 | W-052, W-083, W-084, W-085, W-411 | falls short (buggy/missing/confusing) |
| UP-6 | 6 | W-050, W-064, W-065, W-071, W-072, W-412 | falls short (buggy/missing) |
| GA-1 | 3 | W-104, W-414, W-419 | falls short (missing) |
| GA-2 | 1 | W-103 | meets |
| GA-3 | 2 | W-105, W-125 | falls short (buggy/confusing) |
| GA-4 | 1 | W-106 | meets |
| GA-5 | 2 | W-107, W-415 | falls short (missing) |
| GA-6 | 6 | W-108, W-149, W-155, W-173, W-175, W-183 | falls short (buggy/confusing) |
| GF-1 | 6 | W-026, W-027, W-094, W-097, W-098, W-409 | falls short (confusing/buggy/missing) |
| GF-2 | 5 | W-028, W-029, W-030, W-097, W-098 | falls short (buggy/confusing) |
| GF-3 | 13 | W-020, W-021, W-022, W-023, W-024, W-025, W-088, W-089 … (+5) | falls short (confusing/buggy/missing) |
| BR-1 | 6 | W-087, W-105, W-122, W-126, W-131, W-146 | falls short (buggy) |
| BR-2 | 3 | W-112, W-113, W-413 | falls short (confusing/buggy/should-exist) |
| BR-3 | 5 | W-132, W-133, W-134, W-151, W-173 | falls short (buggy/confusing) |
| BR-4 | 4 | W-118, W-119, W-124, W-127 | falls short (confusing) |
| VW-1 | 2 | W-143, W-144 | falls short (buggy) |
| VW-2 | 1 | W-147 | falls short (confusing) |
| VW-3 | 2 | W-152, W-153 | falls short (confusing/missing) |
| VW-4 | 4 | W-155, W-156, W-157, W-418 | falls short (confusing/buggy/should-exist) |
| VW-5 | 2 | W-141, W-142 | falls short (buggy/missing) |
| VW-6 | 1 | W-170 | falls short (missing) |
| SD-1 | 4 | W-176, W-177, W-178, W-179 | falls short (confusing/buggy/missing) |
| SD-2 | 3 | W-180, W-181, W-182 | falls short (buggy/missing) |
| SD-3 | 6 | W-145, W-150, W-159, W-160, W-172, W-175 | falls short (buggy/confusing/missing) |
| SD-4 | 2 | W-185, W-416 | falls short (missing) |
| SD-5 | 1 | W-187 | falls short (missing) |
| AD-1 | 4 | W-221, W-223, W-245, W-420 | falls short (confusing/missing) |
| AD-2 | 10 | W-228, W-229, W-257, W-260, W-271, W-275, W-284, W-287 … (+2) | falls short (confusing/buggy) |
| AD-3 | 6 | W-216, W-218, W-220, W-240, W-241, W-420 | falls short (buggy/missing) |
| AD-4 | 6 | W-195, W-197, W-249, W-276, W-287, W-354 | falls short (confusing/buggy/missing) |
| AD-5 | 13 | W-207, W-242, W-281, W-288, W-289, W-290, W-318, W-321 … (+5) | falls short (buggy/confusing) |
| AD-6 | 19 | W-207, W-218, W-219, W-231, W-241, W-244, W-282, W-288 … (+11) | falls short (missing/buggy/confusing/should-exist) |

| Area | code-only rows |
| --- | --- |
| Landing | 2 |
| Legal | 1 |
| Drop – gate | 14 |
| Drop – upload | 36 |
| Drop – done | 2 |
| Share – gate | 14 |
| Share – gallery | 21 |
| Share – viewer | 17 |
| Share – download | 7 |
| Admin – overview | 15 |
| Admin – drops | 13 |
| Admin – shares | 10 |
| Admin – live | 3 |
| Admin – people/activity | 10 |
| Admin – pipelines/previews/images | 23 |
| Admin – logs | 2 |
| E-mail | 6 |
| Background jobs | 43 |
