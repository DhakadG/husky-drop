# Arukura redesign: round-2 design audit

Scope: the Figma file with 8 boards (01 Read me, 02 Reference, 03 Wiki, 04 Sitemap, 05 Foundations, 06 Components, 07 Screens, 08 Behaviour). Twenty screens are drawn. The backlog is in `state-matrix.md` (169 rows after this round, 49 of them P0 and still undrawn).

Fixed facts used throughout, which override anything the drawn frames or earlier notes say:

- The PIN/password gate locks after 5 wrong tries. The first lock lasts 60 s and grows with each further lock, up to 1 h.
- ZIP downloads stop at 1,000 files.
- The per-file size limit is set by the owner for each link. No frame may show a fixed number. Any "5 TB" or "5 GB" text in the drawn frames is wrong and must be replaced by the link's own value.
- Drag-over cannot read file sizes in browsers, so the drag-over state shows a tint and an icon lift, never a byte count.
- Spring values: shared element 340/30, sheet 300/30, toggle 420/32, select 440/32. The drawn frames and the foundations board still say 320/30 for sheets and 440/34 for select. Both are wrong.
- three.js and GSAP are open owner decisions. The repo rule is vanilla JS with no bundler, so every motion idea below must first work with CSS, WAAPI and View Transitions.

---

## 1. Summary

### Scores

Scores are out of 10 and come from the per-screen critique. The boards (01 to 06, 08) were reviewed qualitatively and carry no number.

| Group | Screens | Average |
|---|---|---|
| Drop (guest upload) | 5 | 5.8 |
| Gallery (guest viewing) | 5 | 6.0 |
| State pages | 2 | 5.0 |
| Admin | 8 | 5.5 |
| All drawn screens | 20 | 5.7 |

Best screens: Drop 1440 uploading (6.5), Gallery 375 selecting (6.5), Gallery 1440 album with View menu (6.5). Weakest: State link expired (4.5).

Board verdicts:

| Board | Verdict |
|---|---|
| 01 Read me | Stale and incomplete. It lists two decisions out of five, and its specimen components contradict the screens. |
| 02 Reference | Useful capture set, but no phone captures, no callouts, no grouping. |
| 03 Wiki | Flat table with no totals or severity view. |
| 04 Sitemap | An inventory, not a map. No edges, no overlays, backend mixed with screens. |
| 05 Foundations | Good raw material. Swatches without hex or contrast, no dark rules, no type specs, incomplete elevation. |
| 06 Components | Solid base, but 13 required components do not exist and several existing ones have bugs. |
| 07 Screens | 20 of 169 states drawn. Clean palette and no template look, but nearly every screen is icon-free and text-heavy. |
| 08 Behaviour | Good list of 22 interactions, but the numbers drift from the tokens and nothing is shown as frames. |

### Blockers found in drawn frames (data that contradicts itself)

These are worse than style problems because they make the design lie.

1. Drop 375 uploading: the summary bar is about 27% full while the text says 28 of 40 files and 2.4 of 3.4 GB (about 70%). The queue card also accounts for only 32 of the 40 files.
2. Admin 1440 home and Admin 375 home: the Live now bars for 28 of 40 and 3 of 9 are drawn at the same width. Bar width must equal the real ratio.
3. Admin 1440 drops list: the header says 25 drops but the table ends after 6 rows with the lower 40% empty.
4. Admin 375 home: the 30-day chart and the recent activity list, both required on Home, are missing.
5. Admin 1440 drop detail: the KPI says 5 people and the table lists 4.
6. Drop 375 receipt: the headline says 38 of 40 files while the card says 1 is already in Drive, so 39 of 40 exist.

### Top 15 changes, ranked

1. Draw the 49 P0 frames still missing. Without them the design has no error, lockout, ZIP, ban or session-expiry behaviour.
2. Fix the six data contradictions above before anything else is polished.
3. Build one icon system (24 grid, 1.5 stroke, round caps, sizes 16/20/24, about 41 named icons) and use it on every nav item, button, row, tile and state page. Every screen critique flagged the lack of icons.
4. Cut about 35% of the prose. Add a fixed owner strip on the drop flow so the headline stops changing at every step.
5. Draw the missing P0 components: PIN input, confirm dialog, context menu, banner, viewer chrome, ZIP progress, icon button, empty/error block, breadcrumb, search field, checkbox/radio, copy-link field.
6. Complete Foundations as 16 sections (colour roles with contrast, state layers, status colours, on-photo, type scale, icons, breakpoints, spacing, elevation, imagery, empty art, motion, z-order, dataviz, accessibility, voice).
7. Build the 5 Smart Animate flows plus a Flip spec so the prototype shows motion rather than describing it.
8. Fix Gallery 375 chrome (five bands take about 48% of the first screen) and give the viewer Info, Copy link and Download actions.
9. Admin navigation: icons, live and warning dots, a Drive health indicator, underline tabs for sub-pages, segmented control only for filters, and a real chart.
10. Redraw the sitemap as a flow diagram with edges, overlays and a backend rail.
11. Draw the state page family from one template with 64 px line-art, one action and a footer.
12. Fix component bugs (listed in section 13).
13. Reconcile motion numbers to one source of truth and draw storyboards with start, middle and end frames.
14. Add the owner profile under System, Settings and the per-share GPS toggle.
15. Clean up boards 01 to 03: remove stale specimen components, pin callouts on 02, add a severity bar to 03, give the cover a decision list.

---

## 2. Board 01: Read me / cover

What works: it exists as a single entry point, and it states two locked decisions.

Problems, in order:
1. It says "pages" but the design is one page with several boards.
2. Only decisions D1 and D2 are listed. D3 (no fingerprinting), D4 (no redirect shares), D5 (no image Replace) and T5 are missing, so a developer cannot tell what is settled.
3. The specimen components are older than the screens: counts differ, the dock sits over unselected photos, and the admin specimen has no chart. Developers will copy the wrong thing.
4. The tokens preview invents names ("Paper", "Ink", "Teal") instead of the real token names, and repeats board 05.
5. "Two-layer photo shadow" contradicts the elevation rules in 06.
6. No date, version, repo, host, token file path or status.

Fix: replace the specimens with instances of board 07 frames or delete them. Move hex values to 05. Give the cover a header (version, date, repo, host, token path), a board index with status badges, a legend (ready / needs states / Smart Animate pair / dark surface), the locked decisions D1 to D5, T1 to T5 and A2, and a list of open questions (including the three.js and GSAP decision).

## 3. Board 02: Reference

What works: it holds captures of the current production site.

Problems:
1. No 375 captures, although half the guests are on phones.
2. No callouts. Nothing points at the broken area in each capture.
3. Rows are in no order.

Fix: group by Public, Drop, Gallery, Admin. Pin each W-id on the broken region and add "fixed in 07 / screen name".

## 4. Board 03: Wiki

What works: the W-id list is the source for everything else.

Problems:
1. No totals row.
2. Flat table, no way to see where the damage is.
3. Seven blockers are not tracked separately.

Fix: add a stacked severity bar per area, and a blocker tracker split into UI work and Worker work, each linked to its 07 frame.

---

## 5. Board 04: Sitemap (details in section 11)

Verdict: a flat list with no connections. The headings still use the old indigo, the gallery is labelled "(dark)" which contradicts decision A2 (only the viewer is dark), regions are mixed with routes, and backend jobs are mixed with screens. See section 11.

## 6. Board 05: Foundations (details in section 12)

## 7. Board 06: Components (details in section 13)

## 8. Board 08: Behaviour and motion (details in section 14)

---

## 9. Board 07: Screens, one subsection per screen

Order follows `screens.tsv`. "Missing states" are states that this screen needs but that are not drawn; most are already rows in the matrix.

### 9.1 291-3682 Drop 375 · PIN/password gate

Score: 5.5

Works: calm paper-and-teal look, clear owner hierarchy (Lena, title, expiry above the field).

Problems, ranked:
1. The password field shows nine dots with no cursor and no show/hide control. It should be empty by default with a 44 px eye toggle and a visible focus ring.
2. The brand mark is a plain teal dot. Replace it with the line mark used everywhere.
3. Two prose lines sit above one field. Use a lock icon, a short heading and one line of help.
4. The note below the card wraps and leaves one word on a second line. Shorten it to one line.
5. The expiry has no visual cue. Add a clock icon, and switch to amber when under 24 hours remain.
6. About 40% of the screen under the card is blank. Reserve a slot for the error or countdown, and a place for a "files held" chip.
7. The footer lacks Terms and its links are too close together for touch.
8. "Continue" is generic and has no distinct empty, ready or checking state. "Unlock drop" is clearer.

Missing states: wrong password, locked with countdown (5 tries, then 60 s growing to 1 h), checking, offline, Google sign-in with cookies blocked, files held on the gate, stopped-link pages, Report a problem sheet.

Micro-interactions: button press scale .97 (120/160 ms); focus ring in 120 ms, out 80 ms; eye toggle crossfade 120 ms; error slot settles in 180 ms with a 4 px rise; held-files chip reflows with a 200 ms Flip.

### 9.2 291-3706 Drop 375 · ready to upload

Score: 5.5

Works: calm palette, single column, clear focus.

Problems, ranked:
1. The dashed zone has no icon and reads as an empty box. Add a tray or photo-stack line icon.
2. The headline says "Drop photos and videos here". On a phone nobody drags files. Lead with "Add photos and videos" and show the drag wording only on pointer devices.
3. The button says "Choose photos" while the zone and the size line speak of any file. Name it for what it accepts. The size line must show the owner's per-link limit, not a fixed number.
4. The header shows only "Closes 19 Dec". It needs the full header the spec asks for: purpose, expiry, size limit and a short privacy line, each with a small icon.
5. "Choose a folder" floats below the box with no icon. Put it inside the zone as a second action, and hide it where the browser cannot pick folders.
6. "Your name" repeats its label as placeholder text. Use a hint such as "Labels your batch" and a person icon, and say why the name is asked.
7. About 30% of the screen is empty above the footer.
8. The brand mark is a plain dot, and the owner has no visual anchor. A small monogram beside "Lena is collecting photos" fixes that.
9. The footer lacks Terms and touch-sized links.

Missing states: name required (files kept), drag-over (desktop only), compacted add-more strip with the queue, rejected file (over the link's size limit, empty, unreadable), resume prompt with remembered name, folder picker unsupported, offline, stopped link, Report sheet.

Micro-interactions: zone compacts to a 56 px strip with a 200 ms Flip when the first file lands; new rows enter with a 6 px rise over 220 ms, staggered 35 to 25 ms and capped at 240 ms; drag-over tint and tray icon lift in 140 ms (CSS only).

### 9.3 291-3734 Drop 375 · uploading (28 of 40)

Score: 5.5

Works: calm hierarchy, honest "28 of 40 · 2.4 of 3.4 GB" wording.

Problems, ranked:
1. Blocker: the bar is about 27% full for a 70% transfer. Drive it from transferred bytes.
2. The header omits expiry, purpose, size limit and privacy. Add one status line with the owner's limit.
3. The queue does not add up: 28 finished plus 4 rows is 32, not 40. Show "8 more waiting" and let the list expand.
4. Pause and Cancel are bare adjacent text links. Make Pause a 44 px secondary button with an icon, and push Cancel to the far edge behind a confirm dialog.
5. VID_0318.MOV says "connection lost" while the row beneath uploads normally. Use "Failed" with a warning icon and Retry on the row. "Connection lost" belongs to a queue-wide offline banner.
6. Thumbnails use a larger radius than the 4 px rule and the video has no play badge.
7. The add-more strip says "or drop files here" on a phone. Use two icon buttons, Files and Folder.
8. "64 %" has a stray space. Use tabular "64%", align the progress sliver to the text column and give it a track. "Waiting" needs a clock icon.
9. Cards use soft shadows instead of a 1 px hairline.
10. Footer lacks Terms.

Missing states: queue-wide offline with auto-resume, paused, resume after reopening, cancel confirm, over-size and "already sent" rows, mid-batch stop (paused, expired, banned, budget, Drive), receipt, expanded "28 finished", multi-failure Retry all, name lock.

Micro-interactions: bar fills with scaleX over 220 ms per update and turns green over 280 ms at 100%; counters roll vertically over 220 ms, at most once per 180 ms; failed rows glide to the top and finished rows fold into "28 finished" with a 240 ms Flip; retry swaps its label for a spinner.

### 9.4 291-3799 Drop 375 · receipt with warnings

Score: 6.2

Works: clean type, no template look, honest about partial failure.

Problems, ranked:
1. The primary button is "Send more files" while one file still needs a retry. Make Retry primary and demote "Send more" until nothing retryable is left.
2. The numbers disagree: "38 of 40" against "1 already in Drive". Say "38 sent · 1 skipped · 1 failed" or "39 of 40", and keep reasons on the failed row.
3. The failed row crams name, Retry and reason onto one line at 375. Use two lines with Retry anchored right.
4. The top line mentions one failure but ignores the skipped file.
5. The brand mark is a dot. Thumbnails vanished at the receipt, so keep a fanned stack of four thumbnails with a check or alert seal.

Missing states: retry in progress (a behaviour, not a frame), 40 of 40 after retry, all failed, three or more failures with Retry all, offline or ban during retry, expanded file list, tab reload resume.

Micro-interactions: Retry crossfades to an inline progress sliver in 150 ms; resolved rows collapse as Delivered ticks up (digit roll 220 ms); check mark draws in 320 ms; Save receipt morphs to "Receipt saved" in 200 ms.

### 9.5 291-3831 Drop 1440 · uploading

Score: 6.5

Works: clean paper hierarchy, two-column layout reads well.

Problems, ranked:
1. The calm teal bar hides the failed 812 MB file. Show "1 failed" and a warning segment in the summary, and show the 8 queued items or "+8 waiting".
2. Rows have no file-type, status or Retry icons, and no per-row remove (x).
3. Pause, Show and Add more share the same teal text, which breaks the "one accent for the primary action" rule. Use neutral hairline buttons for Pause and Cancel.
4. Right-hand cards float on shadows while the name input uses a border. Use hairlines on both.
5. "Your name" stays editable while 28 files are already sent. Lock it into a read-only "Uploading as Priya Sharma" row with a small Edit link.
6. The add-more strip has no folder option.
7. Two Done rows stay expanded above "26 finished". Fold all finished rows into one line.
8. The active row's sliver sits on the divider with no track, and "64 %" has a space. Show the live rate (for example MB/s).
9. The left column is plain stacked text. Add small icons and the privacy line.
10. Footer lacks Terms and touch-sized links.

Missing states: empty before drop, name error, paused, resume prompt, offline banner, rejected and duplicate rows, mid-batch stop, cancel confirm, receipt, a full-window drag-over, 375 and dark.

Micro-interactions: 240 ms Flip for reorder; digit roll for counters; linear bar fill with a leading-edge pulse; the strip compacts with a 200 ms Flip; press scale on Retry, Pause and Cancel.

### 9.6 291-4166 Gallery 375 · PIN gate

Score: 5.8

Works: warm paper, teal focus, no template look.

Problems, ranked:
1. There is no primary button. Add "Unlock gallery" under the four boxes while keeping auto-submit on the fourth digit.
2. No icon on the card. Add a lock icon.
3. The focused box has no caret. Add one (still under reduced motion) and use `inputmode="numeric"` with `autocomplete="one-time-code"`.
4. The brand mark is a dot.
5. Four boxes give no hint that pasting a code works. Make them one segmented control that accepts paste and backspaces across boxes.
6. About half the screen under the card is empty. Add "Need the PIN? Ask Lena".
7. The card uses a soft shadow and a larger radius. Use a hairline.
8. Lena's name repeats in two lines.
9. Footer lacks Terms. The title gives no cue that a deep-linked photo waits behind the gate.

Missing states: empty, checking, wrong PIN (inline, no shake), locked (5 tries, 60 s up to 1 h), deep link behind the gate, cookies blocked, offline, stopped link, long names, Report sheet.

Micro-interactions: each digit fades and scales in over 140 ms; boxes and lock icon turn to the error colour over 160 ms with the message fading in; countdown digits update per second; Report sheet rises on the sheet spring 300/30.

### 9.7 291-4191 Gallery 375 · album grid

Score: 5.8

Works: clean palette and a good justified grid.

Problems, ranked:
1. The header stack of title, facts, buttons and filter takes about 315 px. Compress it and move All/Photos/Videos into the View sheet so photos start higher.
2. No icons anywhere. Download, View (sliders), Search and Select all need one.
3. The facts line promises 18 videos but no tile shows a play glyph or duration.
4. "View" and the All/Photos/Videos control overlap in meaning. Fold the filter into the sheet, rename View to "Sort and view", give Search the room.
5. The folder card has no date, folder icon or chevron.
6. Three border strengths on one screen. Use one hairline token, 4 px thumbnail radius on folder thumbs, 2 px on grid tiles.
7. "Select" is plain text. Make it a pill with a check-circle icon.
8. Muted text is too light for outdoor use. Check 4.5:1.
9. No signed-in viewer pill and no footer Report link.

Missing states: select mode, View sheet, search and no-result, folder view with breadcrumb and empty folder, no-preview tiles, ZIP limits and progress, Save to Photos help, skeleton and broken thumbnail, stopped link.

Micro-interactions: tile expands into the viewer on the shared spring 340/30; tiles reflow with a 200 ms Flip; View sheet on spring 300/30 with rubber-band drag and detents at 50% and 92%; header compacts into a 48 px bar on scroll; press .97, selected .94 with ring on spring 440/32.

### 9.8 291-4237 Gallery 375 · selecting photos

Score: 6.5

Works: good justified rhythm, clear selected treatment.

Problems, ranked:
1. Unselected circles vanish over bright skies. Add a soft dark backing behind the ring.
2. The floating bar hides about 70% of the last row. Pad the grid by about 96 px plus the safe-area inset while selecting.
3. Cancel, Select all and Download are bare text. Add icons.
4. The bar lacks Clear and the limits. Name the button "Download (3)" and show the 1,000-file limit once it is near.
5. The bar is a bright white pill with a heavy shadow. Use a warm surface, hairline and 12 px radius.
6. Selected tiles show a white gap inside a teal frame. Use the scale .94 with a 2 px teal ring on paper.
7. The title says "Select photos" but shares can hold videos and PDFs. Use "Select items".
8. The top bar ignores the safe area and has small hit targets.
9. Nothing hints at long-press or drag selection.

Missing states: zero selected, all selected, over the 1,000-file limit or ZIP off, ZIP progress, failure and Save to Photos help, non-previewable and folder rows in select mode, stopped link mid-selection.

Micro-interactions: tile scales to .94 on spring 440/32 as the ring and check pop in; bar rises 12 px over 220 ms; counts roll; header turns translucent on scroll; the Download button morphs into a progress ring.

### 9.9 291-4293 Gallery 375 · media viewer (dark)

Score: 5.5

Works: the dark viewer answers who, where and status.

Problems, ranked:
1. Back and Save use the same teal. Make Back neutral with a chevron and reserve teal for Download and focus.
2. The action says "Save". Rename it "Download" with an icon and show a Save to Photos tip on first phone download.
3. The centre title stack is too tight. Ellipsise the title and move share context into an info popover.
4. Text floats over photos with no scrim. Add top and bottom gradient scrims that pass 4.5:1 over a white photo.
5. The filmstrip is inset like a fixed tray. Make it full-bleed and scrollable with edge fades.
6. The active thumbnail has a white border. Use a 2 px teal ring (#58BAC4) with a gap.
7. The filmstrip sits too close to the bottom edge. Add `env(safe-area-inset-bottom)` padding.
8. Bottom text is low contrast. Use tabular numerals and add an Info button.
9. No hint of swipe, pinch or pull-down close.

Missing states: preview failed, cold deep link, video playback with scrubber (P0), hidden chrome and zoom, tall portrait photo, selection inside viewer, download progress and failure, first, last and only item, deleted item, stopped link, Info panel (P0).

Micro-interactions: shared-element open on 340/30 with a 160 ms backdrop ramp; swipe snap 240 ms; counter roll; chrome fades out in 140 ms and returns in 200 ms; pull-down scales the image to .92 and fades the backdrop.

### 9.10 291-4318 Gallery 1440 · album with View menu open

Score: 6.5

Works: clean typography, a calm grid, sensible toolbar.

Problems, ranked:
1. View looks identical open and closed, with no icon or chevron, and the popover floats away from it. Anchor it and mark the open state.
2. The Sort row shows muted text with no chevron. At 1440 there is room to show Sort in the toolbar.
3. Select and Download all are text only, and the size appears twice.
4. Search has no icon, no "/" hint and no clear button.
5. Folder cards lack icons, chevrons and video counts.
6. The grid shows no video tile with a duration pill, although the header counts videos.
7. The brand mark is a dot and there is no signed-in viewer indicator.
8. Both meta lines are plain middot chains. Use small icons and tabular numbers.

Missing states: select mode, ZIP flows, no results, no-preview and failed tiles, file names on and hover zoom, compacted sticky toolbar, subfolder, skeleton, stopped link.

Micro-interactions: popover scales from 0.96 at the trigger corner in 180 ms (130 ms out); tile hover lifts 2 px after a 150 ms rest with a deeper shadow; tile to viewer on 340/30; Flip on reflow.

### 9.11 291-4409 State · link expired

Score: 4.5 (lowest)

Works: restrained type and a clear message.

Problems, ranked:
1. No action. Every guest screen needs one: "Ask Lena for a new link" with a way to copy the details, plus a quiet link back to the landing page.
2. No icon or graphic. Add a 64 px line-art motif.
3. The eyebrow ("Lena's link") sits above the headline, a pattern the direction bans. Use an owner row with a monogram and title.
4. The link title is buried in the body. Promote it with a label (photo gallery or upload drop).
5. The expiry date appears twice.
6. Nearly half the screen is empty. Anchor the block near 38% of the height.
7. Footer links look like static text. Add Terms, a divider and a report icon.
8. Muted labels need a contrast check, and the paper grain and header hairline are missing.

Missing states: not found, paused or closed, banned, budget reached, Drive unavailable variant, mid-visit expiry, Report composer, re-check and 429 retry.

Micro-interactions: block fades in with a 6 px rise over 200 ms; button press scale; Report sheet on the sheet spring; "check again" crossfades from a spinner to the result.

### 9.12 291-4425 State · owner storage unavailable

Score: 5.5

Works: calm tone and honest message.

Problems, ranked:
1. No icon. Add the 64 px motif.
2. "Try again" is white with black text. It should be the teal primary, with "Checked just now" under it.
3. It names Lena but not the drop or share title, so a cold visitor cannot confirm the link.
4. The text is fixed to uploads ("Uploads are paused"). The gallery needs "Gallery unavailable". One template, two strings.
5. The 23-word paragraph mixes cause, reassurance and notification. Keep one cause line and lift "No files were sent" and "Lena has been told" into short lines.
6. More than half the screen is empty.
7. Footer links need touch size and affordance.

Missing states: mid-batch interruption, gallery variant, checking, still unavailable with cooldown, reconnected hand-off, quota full versus disconnected, guest offline, owner viewing own link.

Micro-interactions: icon rises 6 px over 200 ms; Try again swaps its label for a spinner (150 out, 200 in); the held-files list reflows over 240 ms.

### 9.13 291-4447 Admin 1440 · sign-in

Score: 5.5

Works: warm paper, no template look.

Problems, ranked:
1. Reversed emphasis: Continue with Google is an outlined white button and the admin-token link is just as prominent. Make Google the primary.
2. No icons. Add the Google G and a key icon plus a rotating chevron on the token row.
3. The spec requires the real session length, which is missing.
4. The brand mark is a dot.
5. "After sign-in you land on the page you asked for" reads like spec text. Show a destination row only when `?next=` exists.
6. No way back to the landing page, no host name, no legal links.
7. The card floats on a heavy shadow in a large empty page.
8. The token link is bare text with a small hit area. Make it a 40 px row with `aria-expanded`.
9. "Sign in to Arukura" repeats the brand. Use "Owner sign-in".

Missing states: token disclosure open, wrong account, expired session with draft note, destination preview, OAuth in progress, cookies blocked or callback failure, token rate limit, already signed in.

Micro-interactions: disclosure chevron turns 180 degrees and the card reflows in 200 ms; button press scale; alert banner rises 6 px over 200 ms; button label crossfades to a spinner and "Connecting…".

### 9.14 291-4462 Admin 1440 · home

Score: 5.8

Works: restrained layout, clear hierarchy, honest KPI strip.

Problems, ranked:
1. Blocker: the Live now bar for 28 of 40 is drawn at one-third. Bind width to the ratio and show bytes and rate.
2. No navigation icons, no failure badge on System, plain dot as mark.
3. The failed share-index job is buried in the grey subtitle. Raise it into an alert strip with an icon and a link to System. Drive health belongs there too.
4. The KPI strip is text only and "see System" looks inert. "48.2 GB Delivered" collides with "received" wording. Add period labels, icons and deltas.
5. The spec asks for recent activity but the card is "Recent drops" with two rows. Show mixed activity linking to People then Activity.
6. The chart has no axis, gridlines or tooltip, and the total is in accent teal. Use grey bars and teal only on the active one.
7. Status words ("Open", "Paused") have no dot, and the "..." button has no visible target.
8. Live rows do not link to their drop or offer a quick action.
9. Soft shadows instead of hairlines, and a gap between columns in the table.

Missing states: Drive disconnected, stale live data, first-run empty, nothing live, loading and partial error, dark, several failed jobs, session expired.

Micro-interactions: bars fill 220 ms and go green at 280 ms on completion; chart bars highlight on hover with a tooltip; KPI digits roll; row menu pops from the trigger corner; press scale.

### 9.15 291-4609 Admin 1440 · drops list

Score: 5.5

Works: legible foundation, correct palette.

Problems, ranked:
1. Blocker: the header says 25 drops and 6 rows are drawn. Draw a full page and a footer ("Showing 1 to 25 of 25").
2. No nav icons and a dot as mark.
3. Rows show only a name and "...". Copy link and Open are the weekly actions, so show them on hover, and add a lock or expiry hint.
4. Status text is not marked by shape. Use a teal dot for Open, amber for Paused, a muted dash for Ended.
5. Nothing shows live uploads, failures or budget pauses.
6. Search and New drop have no icons.
7. Headers show no sort arrows.
8. The footer has no avatar, theme or Drive dot.
9. Row height is about 56 px. Use 40 to 44 px.

Missing states: empty, no result, skeleton, fetch error, live and budget-paused rows, Drive banner, row menu and confirm dialog, long names and focus.

Micro-interactions: rows Flip 240 ms on sort or filter; hover actions fade in 150 ms; Copy link morphs to "Copied"; row menu pops from the trigger; undo toast with a 5 s bar.

### 9.16 291-4731 Admin 1440 · drop detail

Score: 5.5

Works: clean type, a useful by-person table.

Problems, ranked:
1. Blocker: the KPI says 5 people and the table lists 4. Reconcile or relabel.
2. No icons or avatars anywhere beyond the dot.
3. Priya is "Uploading" with no progress, count or live indicator. Show "x of y" and a bar.
4. The By person card has no search or filter, which the spec asks for.
5. Rows cannot be opened to see files and failure reasons, and names do not link to People profiles.
6. Copy link and Pause look identical. Make Copy link primary, add a menu for Open drop page and Open in Drive.
7. The subtitle flattens status, expiry and URL. Use a status pill and a link.
8. Shadows instead of hairlines.
9. Amber text is near the contrast limit and "Failed, waiting on guest" is vague. Say "1 file failed, waiting for retry".
10. Sidebar footer has no avatar or Drive dot.

Missing states: empty drop, loading and error, no search result, expanded uploader, paused, expired and budget-reached drops, Drive down and stale live feed, deleted ID, Sessions and Settings tabs, 50+ uploaders, dark.

Micro-interactions: Copy link morphs to "Copied" over 200 ms; row expand Flips 240 ms; bar and counters as elsewhere; skeleton after 250 ms and crossfade 180 ms.

### 9.17 291-4843 Admin 1440 · new drop form

Score: 5.5

Works: restrained palette and clear sections.

Problems, ranked:
1. The section list uses the same white pill as the main sidebar. Use a quieter marker, with icons and a done or error dot per section.
2. Create drop is enabled on section 2 of 5 with no readiness check and no visible Drive folder. Show the folder in the header and jump to the first invalid section on click.
3. The password is in clear text with no mask, generate or copy. Mask by default.
4. Sidebar has no icons and the mark is a dot.
5. About 40% of the width is empty. Use the right column for a guest gate preview (owner line, link, Drive target, lock badge).
6. The access control is text only. Add link, lock and Google icons and a one-line consequence.
7. Toggle rows have no icons, and the off switch is too faint. Show a privacy notice when guests can see others' uploads.
8. Owner footer has no avatar. Breadcrumb "Drops" is not a link.

Missing states: field and cross-section errors, the other two access modes, password masked, shown, generated and copied, submitting, server error, link ready, unsaved changes guard, expired session with draft, Drive disconnected.

Micro-interactions: segment pill glides 200 ms; password block fades in with an 8 px rise; toggles on spring 420/32; section panels cross over in 140 ms with a 6 px shift; Copy morphs.

### 9.18 291-4917 Admin 1440 · people activity

Score: 5.5

Works: calm base and clean table.

Problems, ranked:
1. No icons: nav, Export CSV, action cells.
2. Who and Where are text only. Use 24 to 28 px avatars with 4 px radius, a guest glyph and a drop or share icon.
3. The sub-tabs and the filters are two nearly identical beige pills stacked. Use underline tabs for People, Activity, Blocked and chips for filters.
4. The toolbar lacks the search, link and date-range filters the spec calls for, synced to the URL.
5. An empty sixth column leaves rows inert. Add a row menu: View person, Open drop, Block.
6. "Wrong PIN x3" is told by colour only, and "Uploaded 40" has no unit. Add an alert icon and say "40 files".
7. The subtitle describes the People tab, not Activity.
8. Sidebar footer is static.
9. Teal appears only on a dot. Use it for focus and active states.
10. Heavy shadow, and a footer is needed ("Showing 5 recent events, Load older").

Missing states: empty, no result, skeleton, load-older failure, stale feed, expired session, Drive banner, row hover, block confirm and undo, dark, 375.

Micro-interactions: rows Flip as filters change (non-matching fade in 140 ms); new rows stagger in after the skeleton; row expands inline; Export CSV press and icon swap.

### 9.19 291-5032 Admin 1440 · system / pipelines

Score: 5.5

Works: restrained look, a clear first idea of job status.

Problems, ranked:
1. No icons, plain mark, no failure dot on System.
2. Job rows have no type glyph or status symbol. Add a 32 px glyph tile for each job.
3. The right half of two rows is empty (about 500 px). Use three columns: icon and title, status and progress, metric and action.
4. Only Share index has a control. Provide Pause and Cancel when running, Run now when idle, Cancel when queued, Retry now when failed, plus a "..." menu.
5. The failure has no plain-words reason, no link to Log and no countdown. Add them.
6. The subtitle repeats the tabs. Replace it with live counts such as "1 running, 1 failed, 2 queued".
7. The thumbnail bar lacks a percentage and ETA.
8. The card header has no worker health, Refresh or Pause queue.
9. Footer lacks avatar and Drive state.
10. "Retry now" is a pale pink pill. Make it a hairline button with an icon.

Missing states: Drive banner, retry running, 429 cooldown, failed action, failure detail, idle and empty, skeleton, paused queue, worker offline, dark, 375.

Micro-interactions: bar updates over 220 ms and turns green; counters and countdown roll; rows Flip into priority order; tab pill slides on 420/32 (see section 14 on spring values); Retry morphs label to Retrying.

### 9.20 291-5100 Admin 375 · home

Score: 5.5

Works: warm paper and clear type at phone width.

Problems, ranked:
1. Blocker: the 30-day chart and the recent activity list are missing, leaving about 35% blank.
2. Tab bar has no icons, and the active tab differs by colour only. Add icons with a filled active state and a dot on System.
3. The two Live now bars are the same width for 70% and 33%. Bind to the ratio and show bytes.
4. Live rows do not say which drop they belong to, and have no chevron.
5. "New" is bare text. Make a button with a plus that opens a Drop or Share menu.
6. "All" on Live now implies a page that no longer exists. Show a live dot and "2 active".
7. KPI cards have no icons and no chevron on the two that lead somewhere, and use soft shadows.
8. Plain dot as mark.
9. The greeting takes too much space. Pair it with "Drive connected · Updated just now".

Missing states: Drive banner, stale data, nothing live, first run, skeleton and partial error, many concurrent guests, failed or paused row, dark, expired session, long names, zero, one and many failed jobs.

Micro-interactions: bars interpolate over 220 ms; KPI digits roll; New menu pops from its corner; chart day highlight with a floating readout; press .97.

---

## 10. Flow-level findings

### 10.1 Drop flow

Problems:
1. The headline changes at each step, and at 1440 the name stays editable mid-upload. Add a fixed owner strip (avatar, Lena, Himachal trip 2026, closes 19 Dec) and let the body carry the state.
2. Six of seven screens are text only.
3. In a partial receipt the main action is "Send more" when the real job is Retry.
4. Thumbnails disappear at the receipt.
5. 375 shows desktop wording ("drop here"), and 1440 and 375 fold rows differently.

Graphic per step: gate has a lock (a clock ring when locked); ready has a line-art tray that tilts on drag-over at desktop, and two icon tiles (Photos and videos, Folder) at 375; uploading has a 36 px ring, odometer digits and real thumbnails; receipt has a fanned stack of four thumbnails and a check or alert seal; state pages have a 64 px motif.

Copy cuts: drop the gate helper line; show the held-files note only as a chip after a drop; ready subhead becomes an icon and "Straight to Lena's Drive"; receipt body becomes "Retry before closing this tab."

Frames missing (Smart Animate pairs marked with a star): 1440 gate; 375 wrong password (star); locked with countdown (star); cookies blocked with PIN fallback; 1440 gate with files held (star); 1440 ready; 1440 drag-over (star); 375 name required; 375 paused (star); reopen-tab resume banner; offline mid-batch; over-size rejected; Drive full or halt mid-batch; cancel confirm; 375 all delivered (star); 1440 partial receipt; 375 all failed. All are rows in the matrix.

### 10.2 Gallery flow

Problems:
1. At 375 the chrome uses five bands and about 48% of the first screen before a photo.
2. Action names drift (Download all, Download, Save). Always "Download".
3. The viewer has no Info and no Copy link.
4. At 1440 the breadcrumb starts with a made-up "Lena's albums" root. Guests cannot browse other albums, so remove it.
5. The paper-to-dark switch needs a 160 ms backdrop ramp.
6. The filmstrip ring should be teal, not white.
7. ZIP preparation, the 1,000-file cap and failure have no designs.
8. Selecting loses context and the bar has no Clear.

Concept: drop the toolbar wrapper; search is an icon that expands; buttons carry icon and short label (download All with size, View, Select); viewer bar is back on the left and link, info, download on the right; folders are pill cards (44 px thumb, 4 px radius, title, count, date, chevron); breadcrumb "Himachal trip 2026 / Day 1 · Manali" with a back arrow; header compacts to a 48 px bar on scroll; ZIP progress is a ring in the dock with percent, size and cancel. Copy: cut the PIN helper; "Shared by Lena · until 3 Jan" becomes an avatar and "Lena · until 3 Jan"; facts become "214 [image] · 18 [video] · 6.1 GB".

Desktop viewer spec: top bar 56 px with side padding 24; left has back, album and owner and expiry; centre has file name and "12 / 214"; right has link, info and download at 36 px. Stage height is 100dvh minus 56 minus 80. Arrows are 44 px, 20 px from the edge, fading after 2 s. Scrubber pill up to 640 px above the filmstrip. Filmstrip 80 px high, 52 px thumbs, 4 px radius, 6 px gap, inactive at 55% opacity, active with a teal ring. Info drawer 340 px from the right on surface #1E1D1B, stage reflows on the sheet spring 300/30. Rows: file name, dimensions and size, date, camera, folder. GPS is hidden unless the owner turns it on for that share. A "Download original" button closes the drawer.

Frames missing (star = pair): 1440 PIN; 375 PIN wrong or locked (star); 375 skeleton; subfolder and breadcrumb; empty folder; no search result; View sheet at 50% and 92% (star); select all (star); 1440 selecting with dock; ZIP preparing (star); over-1,000 split sheet; ZIP failed; cold deep link; 1440 viewer (star); 1440 viewer with info (star); 375 video playing with scrubber; 375 cannot preview; offline banner.

### 10.3 Admin flow

Problems:
1. No icons in the rail, bottom bar, KPIs or buttons.
2. Sub-page tabs and filters use the same segmented pill, so People and Activity stack two of them.
3. No live or warning dots in navigation, no Drive health, and the footer has no theme or sign-out.
4. The chart has no axis, gridlines, tooltip or split.
5. The Open status colour differs from board 06.
6. Drop detail lacks Preview and search.
7. At 375 Home does not surface a failed job or the trend.

Concept: 18 px rail icons (Home, Drops, Shares, People, Activity-related) with badges (a teal pulse when live, a red dot when a job failed or Drive is down). Footer strip: avatar, Drive health dot, theme, sign-out. Underline tabs for sub-pages, segmented control only for filters. Status is a 6 px dot plus the word. Live chip such as "14.2 MB/s". Chart gridlines, hover tooltip, 7-day sparkline in the KPI. Copy cuts: sign-in helper appears only when `?next=` exists; system, people and home subtitles become counts and chips ("2 live", "1 job failed").

Density: row 44 px (40 dense), horizontal hairlines only, at most six columns at 1440 (name 220 px or more and growing, status 110, numbers 90 to 110, menu 44); numbers tabular and right-aligned in header and cell; relative time for the first 24 hours, then "12 Nov"; ellipsise titles and middle-ellipsise filenames with a tooltip; at 375 rows become two-line cards, minimum height 64.

Frames missing (star = pair): session expired re-sign-in with draft kept; first-run Home; Drive-disconnected banner; live sessions and stale; bulk select (star); no-result filter; delete confirm and undo (star); shares list; share detail (Files, Viewers, Settings with GPS toggle); new share form; people list, profile and ban confirm; blocked list and unban; failed job detail (star); image archive; log and load-older error; settings (Drive and owner profile); 375 drops list; 375 drop detail; 375 nav with badges.

### 10.4 State pages

One template for all variants: top bar with the mark, a centred stack of maximum 400 px at about 38% of the height, a 64 px line-art motif, a context chip, a 24/30 title, a two-line body, one action, and a footer (Privacy, Terms, Report a problem).

Variants: expired, Drive unavailable, paused, closed or archived, not found, banned (neutral wording), budget reached, offline and rate-limited with a countdown. Group them as recoverable (offline, 429, temporary Drive trouble: the action is "Try again") and terminal (expired, paused, banned, not found: the action is contact the owner or go home). Both screens drawn today lack the action, the motif and the link title.

---

## 11. Sitemap findings (board 04)

Verdict: an inventory without edges. Headings still in the old indigo, "(dark)" on the gallery label contradicts decision A2, regions are mixed with routes, and backend (api, jobs) sits among screens.

Missing nodes:
- Public: owner-contact target; root 404 distinct from slug-not-found; edges from landing to sign-in and legal, and from guest footers to Report and legal. Report is a modal, not a page.
- Drop: resume prompt (reopened tab), cancel confirm. Merge header, name, picker, summary and list into one Upload screen. Dead ends to fix: cookies blocked with no PIN fallback; all-failed receipt. Edges: gate to state page; done to add more; done to gallery (optional); list to state page mid-batch.
- Gallery: Info and EXIF drawer, View sheet at 375, account switcher. Merge folders into Album. Dead ends: ZIP over 1,000 files; deleted deep-linked item. Edges: gate to viewer (the deep link must survive the gate); grid and viewer share an element; select to download; viewer to download.
- Admin: shared Drop and Share form with draft restore; owner profile under System, Settings; admin 404. Edges: sign-in with `?next=`; Home cards to Drops, People and System; detail to "Preview as guest"; detail to People profile; share Files to Images. System is a catch-all; Drive disconnected is a global banner, not a page.
- Re-entry: email targets per type; deep link to gate, viewer and sign-in; OAuth reconnect flow; api and jobs go on a bottom rail.
- State: split recoverable (offline, 429, temporary Drive) from terminal (expired, paused, banned, not found).

Drawing rules: solid rectangle for a route, dashed pill for an overlay, dark card for the viewer, a bottom band for backend. Edges: solid teal for the happy path, dashed for an auth redirect, dotted red for a halt to a state page, amber curve for re-entry. Badges like "8 states · 1 drawn · 3 P0 left". Legend top right.

---

## 12. Foundations findings (board 05)

Critique:
- Colour: swatches lack hex and contrast; neutrals look the same; on-photo, disabled and hover or pressed surfaces are missing; scrim and selection are shown on flat paper instead of on a photo.
- Dark: no polarity rule. Proposed: viewer always dark; drop and gallery paper; admin optional (W-209). No dark elevation.
- Type: the style prefix is still `platform-v3/` and should be `arukura/`. No size, line height, weight or tracking. No tabular demo, measure, Japanese fallback or filename middle-ellipsis.
- Space: add 40 and 56; semantic aliases; the thumbnail 4 px rule is missing; control 11 and medium 12 jitter, so merge them; show the concentric radius formula.
- Elevation: no CSS values; "shadow only for floating" contradicts the card shadow token; no dark row; no hover lift.

Sixteen sections (target contents):
1. Colour roles with contrast, light and dark.
2. State layers matrix.
3. Status ink, tint and icon.
4. Photo and scrim over bright and dark photos.
5. Type scale with a spec column, measure and tabular figures.
6. Icons: 24 grid, 1.5 stroke, round caps, sizes 16/20/24, about 41 named.
7. Breakpoints: 375 (4 columns, 16 margin, 12 gap), 768 (8, 24, 16), 1024 (12, 32, 16), 1440 (12, 32, 20; drop max 720, gallery 1376, admin rail 220).
8. Space 2 to 64 including 40 and 56; radius: media 2, thumb 4, small 8, medium 12, card 16, sheet 20, pill.
9. Elevation: resting is a border with no shadow; control, float, sheet and photo-hover levels; dark uses border plus a raised surface; 256 px grain tile.
10. Imagery: justified rows at native aspect, 1:1 thumbs at 4 px, 250 ms skeleton grace then 180 ms crossfade, blur-up in the viewer, typed no-preview tile with an extension badge.
11. Empty-state art: 1.5 px mono line plus one teal spot, 64 px, geometric motifs.
12. Motion: durations 120/180/220/260; enter curve (0.22, 1, 0.36, 1); exit (0.32, 0, 0.67, 0); springs shared 340/30, sheet 300/30, toggle 420/32, select 440/32; reduced motion falls back to fades.
13. Z-order: grain 0, base 1, sticky 10, dock 20, popover 30, dialog 40, viewer 50, toast 60.
14. Data-viz: teal, stone, ok, warn, error.
15. Accessibility: 44 px targets (36 dense desktop), focus-visible ring, aria-live.
16. Voice: name the owner, state limits first, honest counts, no "Oops", no jargon.

Layout: one board, four bands of four frames (colour and surface; type, icons, imagery, empty; layout, space, depth, z-order; motion, data-viz, accessibility, voice). Verify all numbers with the contrast script before publishing.

---

## 13. Components findings (board 06)

### Existing components and their bugs

| Component | Bugs | Add |
|---|---|---|
| Button | No icons; destructive hover equals pressed; focus gap only on primary; heavy spinner | Sizes 36/44/48, icon left and right, icon-only, Copy to Copied morph; press .97 over 120/160 ms |
| Text field | Error variant shows a filled value, contradicting its copy; 6 px gap | 4 or 8 px gap; hover, error with focus, helper, search/clear/eye icons, textarea, dark disabled |
| File row | Thumb radius 7 instead of 4; no cancel x; "64 %" spacing | Paused, over-size, no-preview icon, collapsed "28 finished" group, middle ellipsis; reorder Flip 240 ms |
| Photo tile | No-preview tile has no icon; video has no play glyph or duration pill; no hover select circle | Focus-visible, select-mode empty circle, hover plus selected, broken-thumb retry, dark |
| Navigation | No icons in admin rail; segmented control has no track | 375 tab bar, badges (live dot, warning), pressed, dark; sliding pill on 420/32 |
| Progress | No pause or cancel; done is not green with a check; track too faint | Indeterminate, partial error, offline paused, row sliver, odometer digits |
| Overlay | Menu and dialog missing; undo toast has no 5 s bar; dock lacks clear and 375 | Toast in 240 and out 160 ms, bar pauses on hover |
| Table row | Numbers not right-aligned; selected has no checkbox; no sort chevrons | Statuses, focus, 375 card, dark; menu pops from trigger 180/130 ms |
| View menu, sheet, switch | Sort lacks a chevron; sheet omits Show filter; switch off-track too dark | Disabled, hover, focus, detents .5 and .92, dark sheet; sheet drag on 300/30 |
| Folder card | Thumb radius above 4; no date or chevron; focus not concentric | Pressed, empty folder, long name, 375 row; hover lift -2 px with float shadow |
| Drop zone | No Choose folder; no icons; "any size" contradicts the owner's limit; drag-over shows a size that browsers cannot read | Focus, disabled or offline, invalid drop, 375; morph 160 to 56 px with Flip 200 ms; drag-over shows a count only if known, never bytes |
| Dark proof | Stale `platform-v3` text; disabled switch has a white thumb; destructive hover equals pressed; borders vanish | Dark proofs for tile, nav, progress, table, drop zone, sheet |

### Missing components

P0 (needed by P0 frames): PIN input, confirm dialog, context menu, global and inline banner, viewer chrome (top bar, filmstrip, video scrubber, info drawer), ZIP progress, icon button, empty and error block, breadcrumb, search field, checkbox and radio, copy-link field.

P1: skeletons per layout, tabs, standalone segmented control, chip or filter, badge or status pill, KPI tile and chart card, live-session card, avatar, log line, load more.

P2: QR share, tooltip with keyboard hint, date range, command menu (defer).

---

## 14. Behaviour and motion findings (board 08)

Board critique:
- The motion table has no curve or technology column.
- Spring numbers drift between files. Use one source: shared 340/30, sheet 300/30, toggle 420/32, select 440/32. Correct the sheet (was 320/30) and select (was 440/34) wherever they appear, including three of the drawn screens' motion notes.
- No interruptibility rules (what happens when a state changes mid-animation).
- No performance rule. Animate transform and opacity only, remove `will-change` after the animation.
- Missing: PIN error (inline, no shake), viewer backdrop ramp, receipt settle.
- Storyboards: nothing for tile to viewer or sheet detents; the upload strip changes a file's size mid-sequence and skips re-upload; arrows are unlabelled; no mid frames or reduced-motion variants.
- Rule cards lack: offline auto-resume, `beforeunload` guard, resume time limit; the keyboard map is incomplete (left, right, Esc, I, D, Space) and has no focus trap; the lockout must match Worker logic exactly (5 tries, 60 s first lock, escalating to 1 h); prose is not scannable.

The 22 signatures (keep): 1 drop zone to strip Flip 200; 2 drag-over tint and icon lift 140 (CSS); 3 row enter stagger capped at 240; 4 bar scaleX 220 then green 280; 5 reorder and fold Flip 240; 6 odometer 220; 7 receipt check draw 320; 8 PIN error inline, no shake, 160; 9 tile to viewer with View Transitions or Flip on 340/30 plus backdrop ramp; 10 viewer swipe and filmstrip centring; 11 pull-to-dismiss scale .82; 12 info drawer; 13 header compaction on scroll; 14 density reflow Flip 200; 15 tile hover 1.015 plus scrim (hover only); 16 long-press select .94 with ring on 440/32; 17 dock rise with `@starting-style`; 18 sheet detents .5 and .92 with rubber band; 19 origin-aware menus 180/130; 20 undo toast with 5 s bar; 21 Copy to Copied; 22 skeleton grace 250 then crossfade 180.

Figma format: each storyboard shows start, middle and end frames with a pill reading "trigger · property · timing · tech", and a reduced-motion pair. Five Smart Animate flows: tile to viewer and close; drop zone morph; row fail and done reorder; sheet detents; long-press select. Layer names follow `motion/<surface>/<interaction>/<step>`.

Libraries: CSS, WAAPI and View Transitions by default (zero bytes). Several per-screen motion notes above are tagged "gsap" or "flip"; every one of them is doable without GSAP, using WAAPI and a small hand-written Flip helper. GSAP (core plus Flip, about 29 KB, self-hosted in `/public/vendor`, deferred on `/d` and `/s`) and three.js (about 120 KB, landing hero only, dynamic import) are open owner decisions and conflict with the repo's vanilla JS, no bundler rule. Do not design around either until the owner decides. If three.js is approved: a "folio stack" of three paper sheets and a teal ribbon, under 1.2k triangles, rendering on pointer movement only, a static WebP fallback, skipped on reduced motion and data saver, desktop 1024 and up. It stays out of the gallery, viewer, admin, gates, upload queue and every 375 screen. Spline and Lottie are ruled out.

---

## 15. Next steps

1. Draw the 49 P0 frames (order in `fixlist.md`).
2. Fix the six data contradictions in drawn frames.
3. Add the icon set and swap it into all 20 screens.
4. Build the P0 components, then the Smart Animate flows.
5. Rework boards 01 to 05 as described.
6. Resolve the three.js and GSAP decision before motion handoff.

## Critique of the Screens v2 rows (agy, after the rework)

agy (gemini-4-hydrogen-high) scored each of the 11 Screens v2 rows from PNG exports.

| Row | Score |
| --- | --- |
| Drop gate | 6.5 |
| Drop ready | 6.5 |
| Drop uploading | 5.5 |
| Drop receipt | 6.5 |
| State pages | 6.2 |
| Gallery gate and album | 6.5 |
| Viewer | 6.8 |
| Admin sign-in and home | 6.5 |
| Admin drops | 6.5 |
| Admin shares and people | 5.5 |
| Admin system and mobile | 6.5 |

**Fixed in Figma after the critique:**

- 375 paused: the Resume pill overlapped the count.
- Resume-after-reopening: the summary showed live progress before the guest had confirmed.
- Undo toast: the paused row did not change.
- Home with Drive disconnected: transfers still showed as live.
- Viewer error states: they showed the photo's file name.
- Selection: the top bar duplicated the dock's count.
- Folder failed to load: ghost thumbnails above the error.
- 1440 receipt: no footer.
- Banned page: "Report a problem" appeared twice.
- System log: rows were duplicated and out of time order.

**Also fixed:**

- Folder views now show the owner, the expiry, folder Download and View.
- The 1440 selection top bar no longer repeats the dock.
- Resume-after-reopening shows the queue as paused.
- Seed data: Himachal is 214 files and `/d/` or `/s/himachal-trip-2026` everywhere.
- Live now shows two different guests.

**Rejected:** "3 selected with only 2 checked". Three rows are checked.

**Still open (take these into code or the next design pass):**

- Seed data drifts across admin frames: Himachal shows 232 files in one place and 214 in another, and its slug varies.
- Admin home has 3 KPI tiles; `phase-b-ia.md` asks for 4.
- `+ New` should be a menu: New drop / New share.
- The bulk bar should offer Resume when paused rows are selected.
- The form preview should follow the inputs.
- Drop detail needs search and a status filter.
- Share settings should keep the Files / Viewers / Settings tabs.
- Image archive belongs on its own System tab.
- "Dark admin" belongs to the owner profile, not to the link defaults.
- State-page copy should vary by surface (drop or gallery), and banned and rate-limited pages should name the owner when the slug resolves.
- The 0-delivered receipt should not reuse the photo stack.
- The Ready header should state the size limit and the owner's purpose line.
- View sheet: at 50 % it clips Sort and File names; at 92 % it is mostly empty. Use one fit-content sheet, or fill the 92 % detent.
- Over 1,000 files: the copy needs punctuation ("1,240 files. ZIPs hold up to 1,000."), a dismiss control, and a header count that matches.
- The viewer's error states (can't play, preview failed) lose the filmstrip and the prev/next controls.
- Drop gate: 375 and 1440 use different rules for the disabled Unlock button and for the held-files line.
- Drop gate: during lockout the password field should look disabled.
- "Save receipt" and "Send more" are missing on the partial and failed receipts.
- Uploading: failed and paused rows lose their partial-progress figure.
- Too-big file: show the file's size and the link's cap. The cap is per link, so read it from `maxTransferBytes`.

## Landing page critique (agy, 2026-12-13)

Score 6.5/10. Fixed in Figma:

- The H1 and the comparison H2 now carry "Google Drive photo gallery" and "Google Drive vs Arukura".
- The hero line now says guests need no Google account.
- The edge-cache claim now matches the code: a folder warms up as it opens, not before.
- The video line now names the "download the original" fallback.
- The colon reveal in the guest line is gone.
- The empty dropzone now shows its content.
- The design-note pill in the hero is hidden.

Rejected: agy said the 375 frame drops the sixth FAQ, but "Who can see a shared album?" is there. The /library and QR claims stay, because both are v3-now items and the page ships with v3.

## Round 3: /library and v3 features (critique, 13 Dec 2026)

**Scope (first pass):** 191 new frames, covering the 153 screen IDs then in `screen-manifest.json` plus 38 gap frames. After the second pass the manifest lists 230. A script checked the manifest against the Figma frames' `sid` tags and found 0 missing.

**Judges:**
- agy (gemini-4-hydrogen-high) scored 14 representative frames, before and after fixes.
- Gemini 4 Neon (AI Studio) cross-checked 4 of them after fixes.

| Frame | agy before | agy after |
| --- | --- | --- |
| LIB-01 folders 1440 | 6.5 | 6.5 |
| LIB-20 no-access subfolder 1440 | 6.5 | 5.5 |
| LIB-25 preview preparing 1440 | 5.5 | 6 |
| LIB-04 search typing 375 | 4.5 | 5.5 |
| LIB-11 filters 1440 | 5 | 6 |
| LIB-14 selecting 1440 | 5 | 5.5 |
| DUP-02 duplicate groups 1440 | n/a | 6 |
| OFF-02 saving 1440 | n/a | 6 |
| OFF-01 save offline 375 | n/a | 6.5 |
| CMT-01 comments 1440 | 6 | 5.5 |
| SLD-02 slideshow 375 | 2.5 | 4.5 |
| CMT-07 moderation 1440 | 5 | 6.5 |
| CMT-07 moderation 375 | 5.5 | 3.5 |
| **Overall** | **5.5** | **5.6** |

Neon scored LIB-01 at 7, LIB-11 at 6.5, DUP-02 at 5.5 and SLD-02 at 5, overall 6.

Scores moved little because each fix pass also exposed new nits. The two lowest frames (SLD-02 375 and CMT-07 375) were fixed after the last agy run, as listed below.

**Fixed:**
- Components:
  - the no-access folder card loses its chevron;
  - the tile messages (preparing, offline, unsupported) sit on a dark pill;
  - the default filter chip loses its dropdown caret;
  - the search field's inner row now fills its width, so Cancel no longer overlaps it on 375;
  - S.admin gains a Library link, which was also added to 35 existing admin rails.
- Copy:
  - "Search your Drive" on every owner screen;
  - album counts read "214 photos · 18 videos", which matches the 232 items in the offline flow;
  - "See all 45 results" replaces "Press Enter";
  - "Collect more into this folder";
  - the spam comment is shown in full and flagged with a reason;
  - "Filters · 3" now matches the three active filters.
- Layout:
  - 1440 folder cards are 275 px wide;
  - notices sit above the grids they explain;
  - the selection menu is anchored above the dock, without the duplicate Download ZIP;
  - a Filters button opens the filter panel;
  - the active-tab underline now sits under its label;
  - the moderation actions wrap on 375, and Delete is a neutral button with an icon;
  - duplicate groups follow "Largest first", and the video group has its own trash button.
- Dark viewer:
  - every slideshow and pill control uses light ink (a dark-mode token had made it black on black);
  - the 12-segment bar is now one scrubber;
  - settings uses the sliders icon.

**Still open** (decide or fix in code; none blocks the build):
- The comments drawer is light on the dark viewer. It is kept light for reading, but agy calls it glare. Try a dark drawer in code.
- The 375 viewer shows no favourite, comment or info actions in the slideshow states. This is by design, since a slideshow is immersive.
- The rail lists "MY DRIVE" folders next to "Folders". Consider a single tree.
- Duplicate copies use passive pills. In code, make keep and trash a toggle per copy.
- Many round-1 and round-2 frames are built from plain frames rather than Band F instances. Notices and the admin rail were converted (see below).

### Round 3, second pass (13 Dec 2026)

**Coverage gaps closed:**
- 1440 twins for the drop gate (wrong password, locked, cookies blocked), ready (name needed), uploading (paused, file too big, resume, link full, Drive problem, link closed) and receipt (all arrived, nothing arrived).
- 1440 twins for the gallery gate (wrong PIN, locked), album inside a folder, album search and all selected.
- The viewer deep link at 1440.
- Round-1 states that had never been drawn, at 375 and 1440:
  - gate and ready loading;
  - gate and ready offline;
  - files dropped on the gate;
  - uploading queued and already sent;
  - report a problem (form, sent, failed).
- The 375 library More sheet.
- Phone admin → library: a Library button in all 21 Admin 375 top bars.

**System fixes:**
- `color/on-scrim` was referenced but never defined, so light ink on photos rendered black in dark frames. It now exists, and 396 raw hex fills are bound to it or to `color/scrim`.
- An overflow scan found 18 frames with clipped text. Text is now set to fill and wrap, and Photo tile messages fit narrow tiles.
- Notice is a component (5 tones × with or without an action). All 58 ad-hoc notices are instances, and `G.note` now places instances.
- Admin rail is a component with 6 active states, including Library. All 35 admin rails are instances.
- Medium findings fixed:
  - a View (S/M/L) button on 33 library 1440 top bars;
  - month headers on 16 filter and search results;
  - Upload and Select dimmed in read-only shared folders;
  - the "12 new" pill sits on the folder cover;
  - the filmstrip is kept in the 6 comment states at 1440.
- Meta boards:
  - Cover v2 shows the new frame count;
  - the Sitemap v2 Library card lists the round-3 nodes;
  - the round-2 "Owner · library" frames are tagged superseded by LIB-01.

**Scores (agy, 14 previously unscored frames):** overall 5.9.

| Frame | Score |
| --- | --- |
| ALB-01 set cover 1440 | 6.5 |
| FAV-01 favourites 1440 | 6 |
| NEW-01 new since last visit 1440 | 6 |
| LIV-01 live photos 375 | 5 |
| SLD-02 slideshow 375 (re-score) | 3.5 |
| R2V-01 preview preparing 375 | 6.5 |
| CMT-07 moderation 375 (re-score) | 6 |
| QTA-02 storage nearly full 1440 | 5.5 |
| CAP-01 daily cap 1440 | 5.5 |
| QRC-02 print poster | 6.5 |
| DRP uploading, file too big 1440 | 6 |
| GAL album in a folder 1440 | 6.5 |
| PUB report a problem 375 | 7.5 |
| LIB More sheet 375 | 5.5 |

Fixed after this run:
- The 3.5 slideshow score came from the on-scrim rebinding, which turned the buttons solid white. They are dark again with light icons.
- Badge ink on dark pills now uses on-scrim.
- Breadcrumbs match their titles.
- The More sheet numbers match the library.
- The video-preview copy no longer sends guests to Drive.
- The poster PIN is large.
- The upload tabs show the skipped file.

**Still open after the second pass:**
- QTA-02 and CAP-01 show one tile on an otherwise empty admin Home. Build them as states of the real Home.
- LIV-01 375 has a large gap above the grid.
- The favourites and new-items headers lack Download all and View controls, and the new-items banner has no dismiss.
- The comments drawer is light inside the dark viewer.
