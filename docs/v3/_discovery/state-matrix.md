# Arukura screen/state backlog

**Round 2 note:** the Drawn column of the older sections reflects round 1. Screens v2 (Figma `294:8321`) now has 333 screen frames (295 at the end of the first round-3 pass). For current coverage, use the per-screen badges on Sitemap v2 (`294:16942`) and the frame list in `NEXT-SESSION.md`.

Drawn = Y only when that exact screen at that viewport is in screens.tsv. A drawn 375 screen with no 1440 twin gets its own N row for 1440. Fun mode (DROP.fun) is out of scope (0 rows, T1). Round 2: five rows raised to P0, new rows added from the audit, seven rows moved to the behaviour list below.

## Public
| Screen | State | Viewport | Drawn | Priority | Content note |
|---|---|---|---|---|---|
| Landing | default | both | N | P1 | What Arukura is, owner sign-in link, footer legal and report links |
| Legal /privacy /terms | default | both | N | P2 | Plain text, Arukura name, back link |
| Report a problem | form open | 375 | N | P2 | Text box, send, cancel; footer of every guest page |
| Report a problem | sent / failed | 375 | N | P2 | Thanks line, or inline error with retry |

## Drop /d/:slug
| Screen | State | Viewport | Drawn | Priority | Content note |
|---|---|---|---|---|---|
| Gate | default (PIN/password) | 375 | Y | P0 | Owner, link title, expiry above the field |
| Gate | default | 1440 | N | P0 | Same content, desktop layout |
| Gate | checking link state (loading) | both | N | P1 | Skeleton before gate or state page appears |
| Gate | wrong password | both | N | P0 | Inline error, no shake, field kept |
| Gate | rate-limited / locked | both | N | P0 | Button disabled with countdown |
| Gate | Google sign-in, cookies blocked | both | N | P0 | Explains why sign-in cannot finish, offers PIN path |
| Gate | files dropped on gate | both | N | P1 | Files held, not lost; banner says they upload after unlock |
| Gate | offline | both | N | P2 | Offline banner, unlock disabled |
| Ready | empty drop zone | 375 | Y | P0 | Header (owner, purpose, expiry, size limit, privacy), two buttons: files, folder |
| Ready | empty drop zone | 1440 | N | P0 | Drop zone, choose files / folder, header |
| Ready | link meta loading | both | N | P2 | Skeleton header |
| Ready | files chosen, name required | both | N | P0 | Inline "Your name" error at first upload; added files stay |
| Ready | offline | both | N | P1 | Banner; adding files allowed, sending waits |
| Uploading | queued | both | N | P1 | Rows waiting, summary line with Pause / Cancel |
| Uploading | in progress | 375 | Y | P0 | One-line summary, file rows with progress, ETA |
| Uploading | in progress | 1440 | Y | P0 | File table, summary, Pause / Cancel |
| Uploading | paused | both | N | P0 | Summary shows Paused with Resume; rows frozen |
| Uploading | resumed (reopen tab) | both | N | P0 | Offer to resume the earlier batch, rows restored |
| Uploading | file failed, Retry | both | N | P0 | Row "Failed" with reason and Retry; others continue |
| Uploading | duplicate | both | N | P1 | Row "Already sent", collapsed |
| Uploading | over-size | both | N | P0 | Row rejected with reason before any bytes are sent |
| Uploading | over-quota / limit reached | both | N | P0 | Queue-level notice, what arrived, whom to contact |
| Uploading | Drive full or disconnected mid-batch | both | N | P0 | One queue message: delivered, not delivered, contact owner |
| Uploading | link closed or ban mid-batch | both | N | P0 | One queue message, then link to state page |
| Uploading | offline mid-upload | both | N | P0 | Banner; auto-resume when back online |
| Uploading | cancel confirm | both | N | P1 | Dialog: sent files stay, remaining stop |
| Uploading | many files / folder walk | both | N | P2 | Collapsed finished rows, counts |
| Receipt | all delivered | both | N | P0 | Delivered count, owner name, add more |
| Receipt | done with warnings | 375 | Y | P0 | Delivered / skipped / failed lists, Retry |
| Receipt | done with warnings | 1440 | N | P1 | Same, desktop layout |
| Receipt | all failed | both | N | P1 | Never looks finished; Retry all, contact owner |
| Ready | drag-over (files above the zone) | 1440 | N | P1 | Zone tints, tray icon lifts, no byte count shown |
| Gate | verifying (submitting) | both | N | P2 | Button shows progress, field locked |
| Ready | folder picker unsupported | 375 | N | P2 | Folder button hidden or explains why, Files stays |
| Receipt | file list expanded | both | N | P2 | Per-file rows with status, Save receipt confirmed |

## Gallery /s/:slug
| Screen | State | Viewport | Drawn | Priority | Content note |
|---|---|---|---|---|---|
| Gate | PIN default | 375 | Y | P0 | Owner, share title, expiry, PIN field |
| Gate | PIN default | 1440 | N | P0 | Same, desktop |
| Gate | checking (loading) | both | N | P1 | Skeleton before gate |
| Gate | wrong PIN | both | N | P0 | Inline error, no shake |
| Gate | locked out | both | N | P0 | Countdown, button disabled |
| Album | default grid | 375 | Y | P0 | Header facts, Download all with size, Select, justified grid |
| Album | default grid, View menu open | 1440 | Y | P0 | Toolbar: sort, show, size; View menu |
| Album | loading skeleton | both | N | P1 | Grid placeholders |
| Album | share empty | both | N | P1 | "No files yet", owner name |
| Album | folder empty | both | N | P2 | Empty folder message, breadcrumb back |
| Album | folders list + breadcrumb | both | N | P0 | Folder rows with cover, counts, last change; breadcrumb (missing at 375) |
| Album | search / filter no results | both | N | P1 | "No matches", Clear filter |
| Album | View menu as sheet | 375 | N | P0 | Tile size, file names, sort; hover zoom hidden on touch |
| Album | file with no preview | both | N | P1 | Typed tile (PDF, RAW, video), plain text, Download |
| Album | folder load error | both | N | P0 | Retry, loaded content kept |
| Album | thumbnails failing | both | N | P1 | Placeholder tiles, retry |
| Album | offline | both | N | P2 | Banner, cached tiles stay |
| Album | viewer account shown, switch | both | N | P2 | Signed-in account line with Switch |
| Selection | selecting | 375 | Y | P0 | Select circles, bar: count, size, Download selected, Clear |
| Selection | selecting | 1440 | N | P1 | Hover circles, selection bar |
| Selection | ZIP disabled | both | N | P1 | Select hidden or explains why |
| Download | preparing ZIP | both | N | P0 | Progress, size stated, cancel |
| Download | large / over 1000 files | both | N | P0 | Limit stated before start, ZIP per folder offered |
| Download | failed mid-stream | both | N | P0 | Says ZIP is short, which files missing, retry |
| Download | single file on phone | 375 | N | P1 | How to save to Photos |
| Selection | all selected | both | N | P1 | Select all toggles to Deselect all, count and size update |
| Selection | nothing selected (entry) | 375 | N | P2 | Select mode just opened, Download disabled, hint line |

## Viewer /s/:slug/...?item=
| Screen | State | Viewport | Drawn | Priority | Content note |
|---|---|---|---|---|---|
| Viewer | default (dark) | 375 | Y | P0 | Media, position, share title, owner, expiry, Download, Close |
| Viewer | default (dark) | 1440 | N | P0 | Desktop viewer, side arrows, keyboard hints |
| Viewer | cold deep link | both | N | P0 | Top bar answers whose, status, where; gate first if PIN |
| Viewer | loading preview | both | N | P1 | Thumbnail blur-up, spinner |
| Viewer | preview failed | both | N | P0 | Retry, "Download original" |
| Viewer | video cannot play | both | N | P0 | Plain text, Download |
| Viewer | item not found / deleted | both | N | P1 | Message, back to folder |
| Viewer | offline | both | N | P2 | Banner, cached item stays |
| Viewer | video controls and scrubber | both | N | P0 | Play/pause, scrubber, time, mute, buffering; 640 max pill on desktop |
| Viewer | info / EXIF panel | both | N | P0 | 340 drawer at 1440, sheet at 375; name, size, dims, date, camera, folder; GPS only if owner allows; Download original |
| Viewer | first / last / only item | both | N | P2 | Arrows disabled at ends, 1 of 1 hides filmstrip |
| Viewer | zoomed or chrome hidden | 375 | N | P2 | Pinch zoom, tap hides bars, pull handle fades |

## State pages (PUB.state)
| Screen | State | Viewport | Drawn | Priority | Content note |
|---|---|---|---|---|---|
| State | link expired | both | Y | P0 | Whose link, why it stopped, what to do |
| State | owner storage unavailable | both | Y | P0 | Drive disconnected, contact owner |
| State | not found | both | N | P0 | Unknown slug; owner unknown, way home |
| State | paused | both | N | P0 | Owner paused link, contact |
| State | closed / archived / disabled | both | N | P1 | Link closed by owner |
| State | banned | both | N | P0 | Replaces bare HTML page; neutral wording |
| State | budget reached | both | N | P1 | Limit reached, contact owner |
| State | expired or ban mid-visit | both | N | P1 | Same template, switched from live page |
| State | rate-limited (generic 429) | both | N | P2 | Try again in N seconds |
| State | generic error / offline | both | N | P1 | Server or network failure, retry |
| State | deleted item (deep link) | both | N | P1 | Not found with way back to share |
| State | root 404 (no slug) | both | N | P2 | Not a link problem; way to landing |

## Admin: Sign-in
| Screen | State | Viewport | Drawn | Priority | Content note |
|---|---|---|---|---|---|
| Sign-in | default | 1440 | Y | P0 | Google first, token disclosure, no session promise |
| Sign-in | default | 375 | N | P1 | Same, phone |
| Sign-in | wrong account | both | N | P0 | Says which account is needed |
| Sign-in | session expired | both | N | P0 | Says so, returns to same URL after sign-in |
| Sign-in | token disclosure open | both | N | P2 | Token field, error on bad token |
| Sign-in | cookies blocked / OAuth callback failed | both | N | P1 | Says why sign-in could not finish, retry or token path |
| Sign-in | token rate-limited | both | N | P2 | Countdown, field disabled |

## Admin: Home
| Screen | State | Viewport | Drawn | Priority | Content note |
|---|---|---|---|---|---|
| Home | default | 1440 | Y | P0 | Live transfers, 30-day chart, recent activity, four numbers |
| Home | default | 375 | Y | P0 | Stacked cards, tab bar |
| Home | loading skeleton | both | N | P1 | Placeholders for numbers and chart |
| Home | empty (no drops or transfers) | both | N | P1 | Create first drop CTA |
| Home | Drive health alert | both | N | P0 | Links to System > Settings > Reconnect |
| Home | live connection dropped | both | N | P1 | Stale-data banner |
| Home | stats load error | both | N | P1 | Inline error with retry |
| Home | idle (no live transfers) | both | N | P2 | Live now shows quiet empty line |
| Admin shell | tab bar with badges | 375 | N | P1 | Icons, live dot, warning dot on System |

## Admin: Drops
| Screen | State | Viewport | Drawn | Priority | Content note |
|---|---|---|---|---|---|
| Drops list | default | 1440 | Y | P0 | Table, status, "..." menu, New drop |
| Drops list | default | 375 | N | P1 | Card list |
| Drops list | empty | both | N | P1 | No drops yet, New drop |
| Drops list | loading | both | N | P2 | Row skeletons |
| Drops list | filter no results | both | N | P1 | Clear filter |
| Drops list | row menu open | 1440 | N | P1 | Pause, Expire now, Delete |
| Drops list | bulk select | 1440 | N | P2 | Selection bar, bulk pause |
| Confirm | pause / expire now | both | N | P0 | Styled dialog, effect on guests |
| Confirm | delete drop | both | N | P0 | Dialog says delete is permanent |
| Drop detail | Uploads | 1440 | Y | P0 | Who sent what, search, bookmarkable |
| Drop detail | Uploads | 375 | N | P1 | Stacked rows |
| Drop detail | Uploads empty | both | N | P1 | No uploads yet, copy link |
| Drop detail | Sessions | both | N | P1 | Session table |
| Drop detail | Sessions fetch failed | both | N | P1 | Error, not "No upload events" |
| Drop detail | Settings | both | N | P1 | Same form as edit |
| Drop detail | paused / expired / budget paused | both | N | P1 | Status banner with Resume or raise limit |
| Drop detail | not found | both | N | P1 | "Drop not found", link back |
| Drop form | Access section | 1440 | Y | P0 | Password, expiry |
| Drop form | Basics, Limits, Appearance, Notifications | 1440 | N | P1 | Remaining four sections |
| Drop form | all sections | 375 | N | P1 | Phone form |
| Drop form | inline validation errors | both | N | P0 | Field-level errors |
| Drop form | created, link shown | both | N | P0 | New link with Copy |
| Drop form | session expired, draft kept | both | N | P1 | Unsaved edits restored after sign-in |

## Admin: Shares
| Screen | State | Viewport | Drawn | Priority | Content note |
|---|---|---|---|---|---|
| Shares list | default | 1440 | N | P0 | Table, status, "..." menu, New share |
| Shares list | default | 375 | N | P1 | Card list |
| Shares list | empty | both | N | P1 | No shares yet |
| Shares list | filter no results | both | N | P2 | Clear filter |
| Confirm | pause / delete share | both | N | P0 | Dialog; server answer checked |
| Share detail | Files | 1440 | N | P0 | Folders, image-archive status |
| Share detail | Viewers | 1440 | N | P1 | Who viewed, when |
| Share detail | Settings | 1440 | N | P1 | PIN, expiry, ZIP, theme, redirect-mode migration notice |
| Share detail | any tab | 375 | N | P2 | Phone layout |
| Share detail | not found | both | N | P1 | "Share not found", link back |
| Share form | new share | 1440 | N | P0 | Basics, Access, Limits, Appearance, Notifications |
| Share form | validation errors | both | N | P1 | Inline |
| Share form | created, link shown | both | N | P0 | Link with Copy |

## Admin: People
| Screen | State | Viewport | Drawn | Priority | Content note |
|---|---|---|---|---|---|
| People list | default | 1440 | N | P1 | Names, uploads, views, last seen |
| People list | empty | both | N | P2 | No people yet |
| Activity | default | 1440 | Y | P1 | Filters, CSV export in URL |
| Activity | default | 375 | N | P2 | Stacked rows |
| Activity | filter no results | both | N | P1 | Clear filter |
| Activity | loading / error | both | N | P2 | Skeleton, retry |
| Blocked | default | 1440 | N | P1 | Banned list, Unban |
| Blocked | empty | both | N | P2 | No one blocked |
| Profile | default | 1440 | N | P1 | Uploads, views, Ban |
| Confirm | ban person | both | N | P0 | Dialog; guest sees ban page |

## Admin: System
| Screen | State | Viewport | Drawn | Priority | Content note |
|---|---|---|---|---|---|
| Pipelines | default | 1440 | Y | P1 | Jobs table, status |
| Pipelines | failed job | both | N | P1 | Failure in plain words, retry |
| Pipelines | idle / queued, Run now | both | N | P2 | Run now action |
| Pipelines | empty / loading | both | N | P2 | No jobs, skeleton |
| Image archive | default | 1440 | N | P1 | Per-folder rules table |
| Log | default | 1440 | N | P1 | Client errors, filters |
| Log | "older" failed | both | N | P1 | Loaded rows kept, inline retry |
| Log | empty | both | N | P2 | No entries |
| Settings | Drive connected | 1440 | N | P1 | Account, defaults |
| Settings | Drive disconnected, Reconnect | both | N | P0 | Reconnect button, effect on guests |
| Settings | reconnect failed | both | N | P1 | Error with retry |
| System | any tab | 375 | N | P2 | Phone tab list |
| Admin (any) | session expired | both | N | P0 | Banner or redirect to sign-in with ?next= |
| Settings | owner profile | 1440 | N | P0 | Name, avatar, contact shown to guests, GPS default, theme |
| Admin (any) | Drive-disconnected global banner | both | N | P1 | Persistent strip with Reconnect, on every admin page |
| Admin (any) | route not found | both | N | P2 | Admin 404 with way back to Home |
| Admin (any) | dark theme proof | 1440 | N | P2 | Home or Drops list in dark, follows system + manual |

## Behaviour, not screens
Specified in the motion board or component states; no dedicated frame needed.
- Limit raised mid-batch: the notice clears on Resume.
- Retry in progress: the failed row swaps Retry for an inline progress sliver, then resolves.
- Download started / complete: toast with file name and size.
- Admin toasts (action done with Undo, action failed with old state kept, banned / unbanned): one toast component, 5 s bar, pauses on hover.

## Summary
- Total rows: 169
- Drawn: 20
- Missing: 149 (P0 49, P1 65, P2 35)
- Moved out to the behaviour list: 7 rows
- Round 1 was 157 total, 20 drawn, 137 missing (P0 42, P1 68, P2 27)

## Round 3: /library and v3 features (13 Dec 2026)

Generated from Figma on 13 Dec 2026: 230 frames with a screen ID. Re-run the check in DESIGN-TO-CODE.md §2 to diff.

| Screen ID | Viewport | What it shows | Node |
|---|---|---|---|
| ADM-dropform-375 | 375 | Admin New drop form with Title Himachal trip 2026, Drive folder Photos › Himachal, Closes on 19 Dec 2026, and an Access section. | 297:41650 |
| ADM-form-limits-1440 | 1200 | Admin drop form, limits section, inside the admin shell with navigation tabs and the Lena account. | 297:41909 |
| ADM-form-notify-1440 | 1200 | Admin drop form, appearance and notifications section, inside the admin shell with navigation tabs and the Lena account. | 297:41988 |
| ADM-log-375 | 375 | Admin system log with timed entries, including an Error for a rejected upload chunk (403 quota) and a Warn for a slow preview job. | 297:41751 |
| ADM-person-375 | 375 | Admin person page for Rahul Mehta with 86 uploads, 214 views and 2 devices, noting he sent 86 files to Himachal trip 2026. | 297:41482 |
| ADM-settings-375 | 375 | Admin settings with Display name Lena, an optional contact link, and options Show photo location and Allow downloads. | 297:41835 |
| ADM-share-375 | 375 | Admin share detail for Himachal trip 2026 with link address, Copy button, tabs Files, Viewers, Comments and Settings, and folder Day 1 · Manali. | 297:41566 |
| ALB-01-1440 | 1440 | Album Himachal trip 2026 shared as an album with the cover set to automatic, in the set cover state. | 296:32824 |
| ALB-01-375 | 375 | Album Himachal trip 2026 shared as an album with the cover set to automatic, in the set cover state. | 296:32990 |
| ALB-02-1440 | 1440 | Folder order screen for Himachal trip 2026: drag to set the order guests see, listing Day 1 · Manali and Day 2 · Solang. | 296:33105 |
| ALB-02-375 | 375 | Folder order screen for Himachal trip 2026: drag to set the order guests see, listing Day 1 · Manali and Day 2 · Solang. | 296:33250 |
| ALB-03-1440 | 1440 | Album Himachal trip 2026 shown sorted by date taken, oldest first, in the sort menu state. | 296:33339 |
| ALB-03-375 | 375 | Album Himachal trip 2026 shown sorted by date taken, oldest first, in the sort menu state. | 296:33492 |
| CAP-01-1440 | 1200 | Admin Home banner saying Google allows 750 GB of uploads per day and 712 GB are used today, with a Details button. | 296:39554 |
| CAP-01-375 | 375 | Admin Home banner saying Google allows 750 GB of uploads per day and 712 GB are used today, with a Details button. | 296:39631 |
| CMT-01-1440 | 1440 | Viewer on IMG_2041.JPG with a Comments · 4 panel, a Like · 12 button, and a comment from Priya two hours ago. | 296:37372 |
| CMT-01-375 | 375 | Viewer on IMG_2041.JPG with a Comments · 4 panel, a Like · 12 button, and a comment from Priya two hours ago. | 296:37452 |
| CMT-02-1440 | 1440 | Viewer comment panel asking for a name, with a Your name field, a Comment button, and a note that Lena can hide or delete comments. | 296:37537 |
| CMT-02-375 | 375 | Viewer comment panel asking for a name, with a Your name field, a Comment button, and a note that Lena can hide or delete comments. | 296:37591 |
| CMT-03-1440 | 1440 | Viewer on IMG_2041.JPG showing Liked · 13 and Comments · 4, with Priya's comment listed. | 296:37650 |
| CMT-03-375 | 375 | Viewer on IMG_2041.JPG showing Liked · 13 and Comments · 4, with Priya's comment listed. | 296:37730 |
| CMT-04-1440 | 1440 | Viewer comment panel with no comments yet, a prompt to say something about the photo, and the line Commenting as Priya. | 296:37815 |
| CMT-04-375 | 375 | Viewer comment panel with no comments yet, a prompt to say something about the photo, and the line Commenting as Priya. | 296:37864 |
| CMT-05-1440 | 1440 | Viewer comment panel saying Lena turned comments off for this album while likes still work. | 296:37918 |
| CMT-05-375 | 375 | Viewer comment panel saying Lena turned comments off for this album while likes still work. | 296:37964 |
| CMT-06-1440 | 1440 | Viewer with an offline banner and a comment from Priya marked waiting to send: Printing this one for my wall. | 296:38015 |
| CMT-06-375 | 375 | Viewer with an offline banner and a comment from Priya marked waiting to send: Printing this one for my wall. | 296:38076 |
| CMT-07-1440 | 1200 | Admin comments tab for Himachal trip 2026 with Comments · 14, a comment from Rahul on IMG_2041, and a Hide button. | 296:38145 |
| CMT-07-375 | 375 | Admin comments tab for Himachal trip 2026 with Comments · 14, a comment from Rahul on IMG_2041, and a Hide button. | 296:38264 |
| CMT-08-1440 | 1200 | Admin share settings with a Likes and favourites option and a Comments option where guests add a name and the owner can hide or delete. | 296:38370 |
| CMT-08-375 | 375 | Admin share settings with a Likes and favourites option and a Comments option where guests add a name and the owner can hide or delete. | 296:38479 |
| DRP-gate-cookies-1440 | 1200 | Drop gate for Himachal trip 2026 with a Password field, labelled as the cookies blocked state. | 299:42504 |
| DRP-gate-dropped-1440 | 1200 | Drop gate for Himachal trip 2026 with a Password field, labelled as the state where files were dropped on the gate. | 299:42602 |
| DRP-gate-dropped-375 | 375 | Drop gate for Himachal trip 2026 with a Password field, labelled as the state where files were dropped on the gate. | 299:42704 |
| DRP-gate-loading-1440 | 1440 | Loading frame for the drop gate with no visible text. | 299:42962 |
| DRP-gate-loading-375 | 375 | Loading frame for the drop gate with no visible text. | 299:42999 |
| DRP-gate-locked-1440 | 1200 | Drop gate for Himachal trip 2026 with a Password field, labelled as the locked state. | 299:42456 |
| DRP-gate-offline-1440 | 1200 | Drop gate with an offline banner saying uploads resume when the connection is back, above a Password field. | 299:42552 |
| DRP-gate-offline-375 | 375 | Drop gate with an offline banner saying uploads resume when the connection is back, above a Password field. | 299:42650 |
| DRP-gate-wrong-1440 | 1200 | Drop gate for Himachal trip 2026 with a Password field asking for the password Lena sent, labelled as the wrong password state. | 299:42408 |
| DRP-ready-loading-1440 | 1440 | Loading frame for the drop page with no visible text. | 299:43036 |
| DRP-ready-loading-375 | 375 | Loading frame for the drop page with no visible text. | 299:43073 |
| DRP-ready-name-1440 | 1200 | Drop page Send Lena your photos with a Your name field saying it tells Lena who sent them, in the name needed state. | 299:42893 |
| DRP-ready-offline-1440 | 1200 | Drop page Send Lena your photos with an offline banner and a Your name field, saying files go to Lena's Google Drive. | 299:42756 |
| DRP-ready-offline-375 | 375 | Drop page Send Lena your photos with an offline banner and a Your name field, saying files go to Lena's Google Drive. | 299:42827 |
| DRP-receipt-all-1440 | 1200 | Receipt page saying All 40 files arrived in Lena's Google Drive, with Message Lena and Report a problem. | 299:44368 |
| DRP-receipt-failed-1440 | 1200 | Receipt page saying none of the 40 files arrived because the connection dropped, listing VID_0318.MOV with a Try all 40 again button. | 299:44427 |
| DRP-up-closed-1440 | 1200 | Upload screen at 28 of 40 with a Stopped status, labelled as the link closed state. | 299:43782 |
| DRP-up-drive-1440 | 1200 | Upload screen at 28 of 40 with a Waiting for Drive status. | 299:43647 |
| DRP-up-duplicate-1440 | 1200 | Upload screen at 28 of 40 with progress text, labelled as the already sent state. | 299:44078 |
| DRP-up-duplicate-375 | 375 | Upload screen at 28 of 40 with progress text, labelled as the already sent state. | 299:44290 |
| DRP-up-limit-1440 | 1200 | Upload screen at 28 of 40 with a Stopped status, labelled as the link full state. | 299:43512 |
| DRP-up-oversize-1440 | 1200 | Upload screen at 28 of 40, 2.4 of 3.4 GB, 14.2 MB/s, with a Pause button, in the file too big state. | 299:43239 |
| DRP-up-paused-1440 | 1200 | Upload screen for Priya Sharma at 28 of 40, with a Resume button and the text Nothing is sending. | 299:43110 |
| DRP-up-queued-1440 | 1200 | Upload screen at 0 of 40 reading Starting, 3.4 GB to send, with 14.2 MB/s and 4 at a time. | 299:43917 |
| DRP-up-queued-375 | 375 | Upload screen at 0 of 40 reading Starting, 3.4 GB to send, with 14.2 MB/s and 4 at a time. | 299:44212 |
| DRP-up-resume-1440 | 1200 | Upload screen at 28 of 40, 2.4 of 3.4 GB, with a Pause button, labelled as the resume state. | 299:43374 |
| DUP-01-1440 | 1440 | Duplicates page checking 27,500 files for exact copies, comparing checksums at 12,400 of 27,500. | 296:30966 |
| DUP-01-375 | 375 | Duplicates page checking 27,500 files for exact copies, comparing checksums at 12,400 of 27,500. | 296:31102 |
| DUP-02-1440 | 1440 | Duplicates list of 38 groups, 4.2 GB to free, exact copies only, with VID_0318.MOV as 2 copies and a Trash 1 copy button. | 296:31182 |
| DUP-02-375 | 375 | Duplicates list of 38 groups, 4.2 GB to free, exact copies only, with VID_0318.MOV as 2 copies and a Trash 1 copy button. | 296:31382 |
| DUP-03-1440 | 1440 | Duplicates compare view for IMG_2041.HEIC with 3 copies, folder paths, one copy marked Keeping, and a note that the bytes are identical. | 296:31520 |
| DUP-03-375 | 375 | Duplicates compare view for IMG_2041.HEIC with 3 copies, folder paths, one copy marked Keeping, and a note that the bytes are identical. | 296:31662 |
| DUP-04-1440 | 1440 | Duplicates group IMG_2041.HEIC with 3 copies of 4.1 MB, one folder marked Keep (oldest) and another with a Trash button. | 296:31728 |
| DUP-04-375 | 375 | Duplicates group IMG_2041.HEIC with 3 copies of 4.1 MB, one folder marked Keep (oldest) and another with a Trash button. | 296:31876 |
| DUP-05-1440 | 1440 | Duplicates page at 37 groups, with IMG_2050.JPG having the same name and size but a different checksum, and a Not duplicates button. | 296:31968 |
| DUP-05-375 | 375 | Duplicates page at 37 groups, with IMG_2050.JPG having the same name and size but a different checksum, and a Not duplicates button. | 296:32113 |
| DUP-06-1440 | 1440 | Duplicates page at 37 groups with 4.19 GB left to free, listing VID_0318.MOV with Keep (oldest) and Trash buttons. | 296:32202 |
| DUP-06-375 | 375 | Duplicates page at 37 groups with 4.19 GB left to free, listing VID_0318.MOV with Keep (oldest) and Trash buttons. | 296:32341 |
| DUP-07-1440 | 1440 | Duplicates page saying 27,500 files were checked on 13 Dec and no duplicates were found, with a Back to album button. | 296:32424 |
| DUP-07-375 | 375 | Duplicates page saying 27,500 files were checked on 13 Dec and no duplicates were found, with a Back to album button. | 296:32543 |
| DUP-08-1440 | 1440 | Duplicates group IMG_0912.JPG with 2 copies, one belonging to Rahul, with a Can't trash button. | 296:32606 |
| DUP-08-375 | 375 | Duplicates group IMG_0912.JPG with 2 copies, one belonging to Rahul, with a Can't trash button. | 296:32743 |
| FAV-01-1440 | 1440 | Wedding album for Sana and Kabir showing 12 favourites and a hint to tap the heart on any photo, which Lena can see. | 296:34624 |
| FAV-01-375 | 375 | Wedding album for Sana and Kabir showing 12 favourites and a hint to tap the heart on any photo, which Lena can see. | 296:34697 |
| FAV-02-1440 | 1440 | Wedding album filtered to Favourites, with a Favourites · 12 heading. | 296:34763 |
| FAV-02-375 | 375 | Wedding album filtered to Favourites, with a Favourites · 12 heading. | 296:34847 |
| FAV-03-1440 | 1440 | Wedding album in the Favourites view with a Preparing ZIP line at 64% and 3.9 GB, and a Cancel button. | 296:34926 |
| FAV-03-375 | 375 | Wedding album in the Favourites view with a Preparing ZIP line at 64% and 3.9 GB, and a Cancel button. | 296:34999 |
| FAV-04-1440 | 1200 | Admin guest picks tab for Wedding · Sana & Kabir with Picks · 3 guests, Sana with 42 favourites, and a Download picks button. | 296:38575 |
| FAV-04-375 | 375 | Admin guest picks tab for Wedding · Sana & Kabir with Picks · 3 guests, Sana with 42 favourites, and a Download picks button. | 296:38739 |
| GAL-all-1440 | 1200 | Gallery selection bar saying All 232 selected, with Clear and Download buttons. | 300:45519 |
| GAL-empty-1440 | 1440 | Album saying Nothing in this folder yet and Lena has not added files here, with a Back to album button. | 297:41089 |
| GAL-folder-1440 | 1200 | Gallery album inside folder Day 3 · Spiti, with Search this album, Select, an All · 6.1 GB download, and subfolder Old town. | 300:45197 |
| GAL-gate-locked-1440 | 1200 | Gallery PIN gate saying too many tries and to try again in 58 seconds, with an Unlock gallery button. | 300:45151 |
| GAL-gate-wrong-1440 | 1200 | Gallery PIN gate for Himachal trip 2026 saying the PIN did not work and 4 tries are left, with an Unlock gallery button. | 300:45105 |
| GAL-loaderr-1440 | 1440 | Album saying it could not load this page and to check the connection, with a Retry button. | 297:41136 |
| GAL-offline-1440 | 1440 | Album with an offline banner and tiles tagged Not saved offline. | 297:41183 |
| GAL-search-1440 | 1200 | Gallery album search for tent with 7 matches, plus Select and an All · 6.1 GB download. | 300:45358 |
| GAL-skeleton-1440 | 1440 | Himachal trip 2026 album header with View, Select and Download all controls, in the loading state. | 297:41043 |
| GAL-zipcap-1440 | 1440 | Album notice that 1,240 files exceed the download limit of 1,000, with a By folder option. | 297:41332 |
| GAL-zipfail-1440 | 1440 | Album notice that the ZIP stopped with 14 files missing, with a Retry button. | 297:41409 |
| GAL-zipprep-1440 | 1440 | Album with Preparing ZIP progress at 64% and 3.9 GB, and a Cancel button. | 297:41258 |
| LIB-01-1440 | 1440 | Library root for My Drive with 18,420 photos, 1,206 videos and 312 GB, and folder cards Himachal trip 2026 and Wedding · Sana & Kabir. | 296:22145 |
| LIB-01-375 | 375 | Library root for My Drive with 18,420 photos, 1,206 videos and 312 GB, and folder cards Himachal trip 2026 and Wedding · Sana & Kabir. | 296:22525 |
| LIB-02-1440 | 1440 | Library folder Day 3 · Spiti with 2 folders, 96 photos and 6 videos, listing subfolders Kaza sunset and Key monastery. | 296:22347 |
| LIB-02-375 | 375 | Library folder Day 3 · Spiti with 2 folders, 96 photos and 6 videos, listing subfolders Kaza sunset and Key monastery. | 296:22664 |
| LIB-03-1440 | 1440 | Library search opened on Recent searches, including Himachal trip 2026, camera: Fujifilm X-T5 and Sana, Nov 2026, with a Videos suggestion. | 296:25622 |
| LIB-03-375 | 375 | Library search opened on Recent searches, including Himachal trip 2026, camera: Fujifilm X-T5 and Sana, Nov 2026, with a Videos suggestion. | 296:25805 |
| LIB-04-1440 | 1440 | Library search typing Hima, with 4 suggestions including folders Himachal trip 2026 and Himachal trip 2026 / Day 3 · Spiti. | 296:25898 |
| LIB-04-375 | 375 | Library search typing Hima, with 4 suggestions including folders Himachal trip 2026 and Himachal trip 2026 / Day 3 · Spiti. | 296:26055 |
| LIB-05-1440 | 1440 | Library search results for Himachal: 1 folder, 38 photos and 6 videos, with Date, Camera and People filters. | 296:26125 |
| LIB-05-375 | 375 | Library search results for Himachal: 1 folder, 38 photos and 6 videos, with Date, Camera and People filters. | 296:26321 |
| LIB-06-1440 | 1440 | Library search for Zanskar with a Videos filter shows No matches and a Clear search button. | 296:26453 |
| LIB-06-375 | 375 | Library search for Zanskar with a Videos filter shows No matches and a Clear search button. | 296:26597 |
| LIB-07-1440 | 1440 | Library search using filters only, showing 64 photos, the note No search words, just filters, and chips Sana, Nov 2026 and a wedding folder. | 296:26676 |
| LIB-07-375 | 375 | Library search using filters only, showing 64 photos, the note No search words, just filters, and chips Sana, Nov 2026 and a wedding folder. | 296:26842 |
| LIB-08-1440 | 1440 | Library search for Sony A7 with a notice that files are still being read: 1,420 of 4,800. | 296:26946 |
| LIB-08-375 | 375 | Library search for Sony A7 with a notice that files are still being read: 1,420 of 4,800. | 296:27093 |
| LIB-09-1440 | 1440 | Library search for Sana with 22 matches and a notice that Shared with me is not read yet, with a Read now button. | 296:27178 |
| LIB-09-375 | 375 | Library search for Sana with 22 matches and a notice that Shared with me is not read yet, with a Read now button. | 296:27317 |
| LIB-10-1440 | 1440 | Library search with a notice that search details were last read 3 days ago, with a Refresh button. | 296:27396 |
| LIB-10-375 | 375 | Library search with a notice that search details were last read 3 days ago, with a Refresh button. | 296:27534 |
| LIB-11-1440 | 1440 | Library search with a filters panel open beside the Timeline view for March 2026. | 296:27608 |
| LIB-11-375 | 375 | Library search with a filters panel open beside the Timeline view for March 2026. | 296:27872 |
| LIB-12-1440 | 1440 | Library search with filter chips Fujifilm X-T5, Sana and Nov 2026, showing 64 photos from Wedding · Sana & Kabir and 2 more folders. | 296:28075 |
| LIB-12-375 | 375 | Library search with filter chips Fujifilm X-T5, Sana and Nov 2026, showing 64 photos from Wedding · Sana & Kabir and 2 more folders. | 296:28257 |
| LIB-13-1440 | 1440 | Library People list for tagging, saying tags are private to the owner, with Sana at 212 and Kabir at 198. | 296:28373 |
| LIB-13-375 | 375 | Library People list for tagging, saying tags are private to the owner, with Sana at 212 and Kabir at 198. | 296:28565 |
| LIB-14-1440 | 1440 | Library folder Day 1 · Manali in select mode, with 4 selected of 86. | 296:28692 |
| LIB-14-375 | 375 | Library folder Day 1 · Manali in select mode, with 4 selected of 86. | 296:28882 |
| LIB-15-1440 | 1440 | Library folder Day 1 · Manali with 4 items selected, labelled as the trash confirmation state. | 296:28988 |
| LIB-15-375 | 375 | Library folder Day 1 · Manali with 4 items selected, labelled as the trash confirmation state. | 296:29156 |
| LIB-15b-1440 | 1440 | Library folder Day 1 · Manali now showing 82 items, labelled as the state after trashing with undo. | 296:29263 |
| LIB-15b-375 | 375 | Library folder Day 1 · Manali now showing 82 items, labelled as the state after trashing with undo. | 296:29416 |
| LIB-16-1440 | 1440 | Library folder Day 5 · Return is empty, with Back to album, Create drop link here and Upload options. | 296:22769 |
| LIB-16-375 | 375 | Library folder Day 5 · Return is empty, with Back to album, Create drop link here and Upload options. | 296:22908 |
| LIB-17-1440 | 1440 | Library folder Bookings has no photos or videos, so its 6 files show as a list, such as Hotel Manali.pdf and Train tickets.pdf. | 296:22987 |
| LIB-17-375 | 375 | Library folder Bookings has no photos or videos, so its 6 files show as a list, such as Hotel Manali.pdf and Train tickets.pdf. | 296:23160 |
| LIB-18-1440 | 1440 | Library folder Camera uploads with 8,911 items, showing 1 to 200, and a Load 200 more button. | 296:23273 |
| LIB-18-375 | 375 | Library folder Camera uploads with 8,911 items, showing 1 to 200, and a Load 200 more button. | 296:23426 |
| LIB-19-1440 | 1440 | Library folder Raw exports for Kabir's family album, five levels deep, with 64 photos. | 296:23527 |
| LIB-19-375 | 375 | Library folder Raw exports for Kabir's family album, five levels deep, with 64 photos. | 296:23661 |
| LIB-20-1440 | 1440 | Library folder Office offsite, shared with me, with subfolder Day 1 and a Finance folder that needs access from Rahul. | 296:23740 |
| LIB-20-375 | 375 | Library folder Office offsite, shared with me, with subfolder Day 1 and a Finance folder that needs access from Rahul. | 296:23884 |
| LIB-21-1440 | 1440 | Library folder Family with 3 shortcuts, 1 broken, including Mum's phone backup and Diwali 2026. | 296:23968 |
| LIB-21-375 | 375 | Library folder Family with 3 shortcuts, 1 broken, including Mum's phone backup and Diwali 2026. | 296:24116 |
| LIB-22-1440 | 1440 | Library Shared with me list of folders from others, such as Office offsite from Rahul, Goa 2025 from Priya and College reunion from Ananya. | 296:24204 |
| LIB-22-375 | 375 | Library Shared with me list of folders from others, such as Office offsite from Rahul, Goa 2025 from Priya and College reunion from Ananya. | 296:24344 |
| LIB-23-1440 | 1440 | Library folders with very long names cut to one line, with the full name shown on hover and in Info. | 296:24428 |
| LIB-23-375 | 375 | Library folders with very long names cut to one line, with the full name shown on hover and in Info. | 296:24570 |
| LIB-24-1440 | 1440 | Library folder Day 2 · Solang where 64 photos shot as RAW + JPEG show once as pairs, tagged RAW + JPG. | 296:24650 |
| LIB-24-375 | 375 | Library folder Day 2 · Solang where 64 photos shot as RAW + JPEG show once as pairs, tagged RAW + JPG. | 296:24801 |
| LIB-25-1440 | 1440 | Library Videos view with 18 videos and 3 previews preparing, with tiles tagged Preparing preview and a 0:42 length. | 296:24893 |
| LIB-25-375 | 375 | Library Videos view with 18 videos and 3 previews preparing, with tiles tagged Preparing preview and a 0:42 length. | 296:25059 |
| LIB-26-1440 | 1440 | Library folder Edits with 42 photos and 3 files without a preview, such as .PSD files tagged no preview. | 296:25166 |
| LIB-26-375 | 375 | Library folder Edits with 42 photos and 3 files without a preview, such as .PSD files tagged no preview. | 296:25317 |
| LIB-27-1440 | 1440 | Library banner saying Google Drive is disconnected and uploads and galleries are paused, with Reconnect and Reconnect Google Drive buttons. | 296:29510 |
| LIB-27-375 | 375 | Library banner saying Google Drive is disconnected and uploads and galleries are paused, with Reconnect and Reconnect Google Drive buttons. | 296:29635 |
| LIB-28-1440 | 1440 | Library banner saying Google Drive is slowing the app down, with Retry now, and an error that older entries could not load (120 of 214). | 296:29704 |
| LIB-28-375 | 375 | Library banner saying Google Drive is slowing the app down, with Retry now, and an error that older entries could not load (120 of 214). | 296:29860 |
| LIB-29-1440 | 1440 | Library offline banner on folder Day 1 · Manali, with Cached 3 hours ago and tiles tagged Not saved offline. | 296:29957 |
| LIB-29-375 | 375 | Library offline banner on folder Day 1 · Manali, with Cached 3 hours ago and tiles tagged Not saved offline. | 296:30112 |
| LIB-30-1440 | 1440 | Library loading state where only the tab labels Timeline, Folders, Search, Favourites and More are visible. | 296:25411 |
| LIB-30-375 | 375 | Library loading state where only the tab labels Timeline, Folders, Search, Favourites and More are visible. | 296:25543 |
| LIB-31-1440 | 1440 | Library folder Day 1 · Manali with 4 selected, labelled as sharing the selection as an album. | 296:30208 |
| LIB-31-375 | 375 | Library folder Day 1 · Manali with 4 selected, labelled as sharing the selection as an album. | 296:30393 |
| LIB-32-1440 | 1440 | Library folder Day 1 · Manali with 86 items, labelled as creating a drop link into this folder. | 296:30522 |
| LIB-32-375 | 375 | Library folder Day 1 · Manali with 86 items, labelled as creating a drop link into this folder. | 296:30689 |
| LIB-more-375 | 375 | Library More sheet over the My Drive folders view showing 18,420 photos, 1,206 videos and 312 GB. | 300:46023 |
| LIV-01-1440 | 1440 | Himachal album grid with LIVE tags on photos, a 0:42 length tag, and a note that live photos play when pressed and held. | 296:35300 |
| LIV-01-375 | 375 | Himachal album grid with LIVE tags on photos, a 0:42 length tag, and a note that live photos play when pressed and held. | 296:35361 |
| LIV-02-1440 | 1440 | Viewer on IMG_3310.HEIC at 12 / 214 with the label LIVE · playing while held. | 296:36932 |
| LIV-02-375 | 375 | Viewer on IMG_3310.HEIC at 12 / 214 with the label LIVE · playing while held. | 296:36978 |
| LIV-03-1440 | 1440 | Viewer on IMG_3310.HEIC at 12 / 214 with the label Motion off · still only. | 296:37014 |
| LIV-03-375 | 375 | Viewer on IMG_3310.HEIC at 12 / 214 with the label Motion off · still only. | 296:37059 |
| LIV-04-1440 | 1440 | Viewer on IMG_3311.HEIC at 12 / 214 saying the motion clip is not in the album, so only the still shows. | 296:37094 |
| LIV-04-375 | 375 | Viewer on IMG_3311.HEIC at 12 / 214 saying the motion clip is not in the album, so only the still shows. | 296:37140 |
| NEW-01-1440 | 1440 | Himachal album with a banner saying 26 new since the last visit on 8 Dec, a Show new button, and New tags on tiles. | 296:35067 |
| NEW-01-375 | 375 | Himachal album with a banner saying 26 new since the last visit on 8 Dec, a Show new button, and New tags on tiles. | 296:35130 |
| NEW-02-1440 | 1440 | Himachal album grid with New tags on recent tiles and a divider labelled Seen on 8 Dec. | 296:35188 |
| NEW-02-375 | 375 | Himachal album grid with New tags on recent tiles and a divider labelled Seen on 8 Dec. | 296:35241 |
| NEW-03-1440 | 1200 | Admin settings for telling viewers about new photos, with one e-mail per album at most once a day and a Show New badges option. | 296:39018 |
| NEW-03-375 | 375 | Admin settings for telling viewers about new photos, with one e-mail per album at most once a day and a Show New badges option. | 296:39096 |
| OFF-01-1440 | 1440 | Album page with a Save this album offline sheet offering a video previews (720p) option and an Only on Wi-Fi option. | 296:33601 |
| OFF-01-375 | 375 | Album page with a Save this album offline sheet offering a video previews (720p) option and an Only on Wi-Fi option. | 296:33677 |
| OFF-02-1440 | 1440 | Himachal trip 2026 album showing Saving 46%, with 98 of 232 items and 540 MB of 1.2 GB saved, and a Pause button. | 296:33751 |
| OFF-02-375 | 375 | Himachal trip 2026 album showing Saving 46%, with 98 of 232 items and 540 MB of 1.2 GB saved, and a Pause button. | 296:33812 |
| OFF-03-1440 | 1440 | Album marked Saved offline: 214 photos saved, 18 video previews skipped on this device, a Save videos button, and Not saved offline tags. | 296:33868 |
| OFF-03-375 | 375 | Album marked Saved offline: 214 photos saved, 18 video previews skipped on this device, a Save videos button, and Not saved offline tags. | 296:33933 |
| OFF-04-1440 | 1440 | Album marked Saved offline, with an offline banner saying uploads resume when the connection is back. | 296:33993 |
| OFF-04-375 | 375 | Album marked Saved offline, with an offline banner saying uploads resume when the connection is back. | 296:34060 |
| OFF-05-1440 | 1440 | Album with a Save offline button and an offline banner, where several tiles are tagged Not saved offline. | 296:34120 |
| OFF-05-375 | 375 | Album with a Save offline button and an offline banner, where several tiles are tagged Not saved offline. | 296:34208 |
| OFF-06-1440 | 1440 | Album with a notice that the device ran out of space after 92 items, and a Save photos only option. | 296:34289 |
| OFF-06-375 | 375 | Album with a notice that the device ran out of space after 92 items, and a Save photos only option. | 296:34349 |
| OFF-07-1440 | 1440 | Album with a notice that private browsing cannot keep files after the tab closes, next to the Save offline button. | 296:34404 |
| OFF-07-375 | 375 | Album with a notice that private browsing cannot keep files after the tab closes, next to the Save offline button. | 296:34459 |
| OFF-08-1440 | 1440 | Album with an Update offline copy button and a notice that the offline copy is from 8 Dec and 26 photos were added since. | 296:34509 |
| OFF-08-375 | 375 | Album with an Update offline copy button and a notice that the offline copy is from 8 Dec and 26 photos were added since. | 296:34569 |
| PUB-report-failed-1440 | 1200 | Drop page Send Lena your photos with a Your name field, in the report a problem failed state. | 300:45874 |
| PUB-report-failed-375 | 375 | Drop page Send Lena your photos with a Your name field, in the report a problem failed state. | 300:45950 |
| PUB-report-form-1440 | 1200 | Drop page Send Lena your photos with a Your name field, in the report a problem form state. | 300:45620 |
| PUB-report-form-375 | 375 | Drop page Send Lena your photos with a Your name field, in the report a problem form state. | 300:45691 |
| PUB-report-sent-1440 | 1200 | Drop page Send Lena your photos with a Your name field, in the report a problem sent state. | 300:45759 |
| PUB-report-sent-375 | 375 | Drop page Send Lena your photos with a Your name field, in the report a problem sent state. | 300:45815 |
| PUB-terms-1440 | 1200 | Terms of use page with sections Using a link, Your uploads, Not allowed, Ending access, Changes and Contact. | 297:40992 |
| QRC-01-1440 | 1200 | Admin QR code for the Himachal trip 2026 drop link, with the link address and Download PNG and Print poster buttons. | 296:38875 |
| QRC-01-375 | 375 | Admin QR code for the Himachal trip 2026 drop link, with the link address and Download PNG and Print poster buttons. | 296:38953 |
| QRC-02-print | print | Printable A4 poster titled Send us your photos for Himachal trip 2026, with scan steps, the drop link address and a PIN. | 296:39838 |
| QTA-01-1440 | 1200 | Admin Home Drive storage tile showing 1.41 TB of 2 TB, 70 % used and 590 GB free, next to Files this week at 1,284. | 296:39161 |
| QTA-01-375 | 375 | Admin Home Drive storage tile showing 1.41 TB of 2 TB, 70 % used and 590 GB free, next to Files this week at 1,284. | 296:39229 |
| QTA-02-1440 | 1200 | Admin Home banner saying Drive is 94 % full (1.88 of 2 TB), with a Review duplicates button and 120 GB free. | 296:39284 |
| QTA-02-375 | 375 | Admin Home banner saying Drive is 94 % full (1.88 of 2 TB), with a Review duplicates button and 120 GB free. | 296:39356 |
| QTA-03-1440 | 1200 | Admin Home banner saying Drive is full and drop links are paused, with a Free up space button and a stale transfer for Priya Sharma. | 296:39415 |
| QTA-03-375 | 375 | Admin Home banner saying Drive is full and drop links are paused, with a Free up space button and a stale transfer for Priya Sharma. | 296:39491 |
| R2V-01-1440 | 1440 | Viewer on VID_0322.MOV saying a playable preview is being prepared, about 2 minutes, with Download original (1.4 GB) and Open in Drive. | 296:37176 |
| R2V-01-375 | 375 | Viewer on VID_0322.MOV saying a playable preview is being prepared, about 2 minutes, with Download original (1.4 GB) and Open in Drive. | 296:37219 |
| R2V-02-1440 | 1200 | Admin System video previews panel with 6 preparing, 212 ready and 1 failed, where VID_0400.MKV failed because HEVC 10-bit is not supported. | 296:39695 |
| R2V-02-375 | 375 | Admin System video previews panel with 6 preparing, 212 ready and 1 failed, where VID_0400.MKV failed because HEVC 10-bit is not supported. | 296:39773 |
| SLD-01-1440 | 1440 | Slideshow playing, with a caption reading Slideshow, 5 s, music off. | 296:36417 |
| SLD-01-375 | 375 | Slideshow playing, with a caption reading Slideshow, 5 s, music off. | 296:36429 |
| SLD-02-1440 | 1440 | Slideshow with controls shown and a position label reading 6 / 214 · Day 1. | 296:36441 |
| SLD-02-375 | 375 | Slideshow with controls shown and a position label reading 6 / 214 · Day 1. | 296:36483 |
| SLD-03-1440 | 1440 | Slideshow settings with time per photo choices 3 s, 5 s and 10 s, plus Music and Play videos in full options. | 296:36525 |
| SLD-03-375 | 375 | Slideshow settings with time per photo choices 3 s, 5 s and 10 s, plus Music and Play videos in full options. | 296:36611 |
| SLD-04-1440 | 1440 | Slideshow on video VID_0318.MOV at 7 / 214, with a note that the video plays to the end and a 0:12 / 0:42 timer. | 296:36700 |
| SLD-04-375 | 375 | Slideshow on video VID_0318.MOV at 7 / 214, with a note that the video plays to the end and a 0:12 / 0:42 timer. | 296:36746 |
| SLD-05-1440 | 1440 | End of slideshow reading That's all 214, Himachal trip 2026, 18 min, with Play again and Back to album buttons. | 296:36792 |
| SLD-05-375 | 375 | End of slideshow reading That's all 214, Himachal trip 2026, 18 min, with Play again and Back to album buttons. | 296:36815 |
| SLD-06-1440 | 1440 | Slideshow at 6 / 214 with a note that reduced motion makes photos change without a fade or pan. | 296:36838 |
| SLD-06-375 | 375 | Slideshow at 6 / 214 with a note that reduced motion makes photos change without a fade or pan. | 296:36885 |
| ST-budget-1440 | 1200 | State page saying this link is full after reaching its 50 GB limit, with a Tell Lena it's full button. | 297:40924 |
| ST-closed-1440 | 1200 | State page saying this link is closed because Lena stopped collecting files, with Ask Lena for a new link and Report a problem. | 297:40890 |
| ST-paused-1440 | 1200 | State page saying Lena paused this link, uploads are on hold and sent files are safe, with Ask Lena and Report a problem. | 297:40856 |
| ST-ratelimit-1440 | 1200 | State page saying Too many tries, wait a minute, with a Try again in 0:58 countdown and Report a problem. | 297:40958 |
| VWR-07-1440 | 1440 | Viewer playing VID_0318.MOV at 12 / 214, with a 0:14 of 0:42 timer. | 296:37252 |
| VWR-08-1440 | 1440 | Viewer on VID_0400.MKV saying the video cannot play in the browser (MKV with HEVC 10-bit), with Download original (2.1 GB). | 296:37294 |
| VWR-09-1440 | 1440 | Viewer on IMG_2041.JPG saying the photo could not load because Drive did not answer in time, with a Try again button. | 296:37333 |
| VWR-deeplink-1440 | 1200 | Viewer opened by direct link on IMG_2041.JPG at 12 / 214, with arrow keys and keyboard hints. | 300:45584 |

### Round-1 rows now drawn in round 3

- DRP-gate-wrong (1440): Gate, wrong password
- DRP-gate-locked (1440): Gate, rate-limited / locked
- DRP-gate-cookies (1440): Gate, Google sign-in with cookies blocked
- DRP-gate-offline (1440, 375): Gate, offline
- DRP-gate-dropped (1440, 375): Gate, files dropped on gate
- DRP-gate-loading (1440, 375): Gate, checking link state (loading)
- DRP-ready-offline (1440, 375): Ready, offline
- DRP-ready-name (1440): Ready, files chosen, name required
- DRP-ready-loading (1440, 375): Ready, link meta loading
- DRP-up-paused (1440): Uploading, paused
- DRP-up-oversize (1440): Uploading, over-size
- DRP-up-resume (1440): Uploading, resumed (reopen tab)
- DRP-up-limit (1440): Uploading, over-quota / limit reached
- DRP-up-drive (1440): Uploading, Drive full or disconnected mid-batch
- DRP-up-closed (1440): Uploading, link closed or ban mid-batch
- DRP-up-queued (1440, 375): Uploading, queued
- DRP-up-duplicate (1440, 375): Uploading, duplicate
- DRP-receipt-all (1440): Receipt, all delivered
- DRP-receipt-failed (1440): Receipt, all failed
- GAL-gate-wrong (1440): Gallery gate, wrong PIN
- GAL-gate-locked (1440): Gallery gate, locked out
- GAL-folder (1440): Album, folders list + breadcrumb
- GAL-search (1440): Album, search / filter
- GAL-all (1440): Selection, all selected
- VWR-deeplink (1440): Viewer, cold deep link
- PUB-report-form (1440, 375): Report a problem, form open
- PUB-report-sent (1440, 375): Report a problem, sent
- PUB-report-failed (1440, 375): Report a problem, failed
- LIB-more (375): Library, More sheet (phone)
