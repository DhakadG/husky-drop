# Next session: Arukura v3, design to code

This file is the handover from two design sessions:

- **Foundation:** 2026-12-12 to 2026-12-13.
- **Round 2, audit and rework:** 2026-12-13.
- **Round 3, /library and every v3 feature:** 2026-12-13. The build plan is in `DESIGN-TO-CODE.md`.

Neither session wrote product code. Everything they made is listed below.

## Where things are

| What | Where |
| --- | --- |
| Feature wiki (Notion) | https://app.notion.com/p/43365ff54ad381cdbfcefef98c4cfecd · **436 rows**, one per feature (W-001 to W-437; W-425 to W-437 are the round-3 features) |
| Docs database (Notion) | https://app.notion.com/p/43565ff54ad381f6bc91dd5149f2685a · one row per file in `docs/v3`, with body, Updated and Commit. Update the row whenever a doc changes |
| Brand page (Notion) | https://app.notion.com/p/43465ff54ad3819491bffbcb7c32c3d1 |
| Figma | https://www.figma.com/design/yexo1dZKy0wzCaqS8uWooD/Projects?node-id=288-1229 · page "Personal Work", frame "Start around here" (`288:1229`). Everything lives inside this one frame |
| Round-2 audit | `docs/v3/_discovery/audit-r2.md`: every board, all 20 round-1 screens, flows, sitemap, foundations, components and motion. It opens with the top 15 changes and a list of blockers |
| State matrix | `docs/v3/_discovery/state-matrix.md`: 169 round-1 states, plus the "Round 3" table (230 rows, generated from Figma, with node IDs) keyed by screen ID |
| Build plan | `docs/v3/DESIGN-TO-CODE.md`: PR order, model routing, endpoints, previews without secrets |
| Screen manifest | `docs/v3/_discovery/screen-manifest.json`: all 230 screen IDs drawn in Figma, with node ID, viewport, state and content |
| Sitemap, flows, trade-offs | `docs/v3/_discovery/phase-b-ia.md`; machine copy `phase-b-map.json`; check with `node docs/v3/_discovery/tools/check-phase-b.mjs` |
| Visual direction | `docs/v3/_discovery/design-direction.md` (A2 is the chosen direction) |
| Tokens (source of truth for CSS) | `docs/v3/_discovery/design-tokens-a2.json` |
| Motion | `docs/v3/_discovery/motion-spec.md`, plus page 08 in Figma |
| Name screening | `docs/v3/_discovery/naming.md` |

### Figma boards (inside "Start around here")

| # | Board | Node | State after round 2 |
| --- | --- | --- | --- |
| 01 | Cover + Read me | `290:1229` → **Cover v2 · handoff** `294:17479` | Version, repo, hosts, board index with status, badge legend, decisions, open questions. Round-1 cover and specimen comps kept below it, tagged superseded |
| 02 | Reference (as-is) | `290:1232` → **Reference by surface** `295:20558` | The 26 screenshots of today's app are grouped into Public, Guest drop, Guest gallery and Admin. Each card lists its W-IDs and the v2 frame that replaces it |
| 03 | Wiki summary | `290:1235` | Rollup table fixed (152 cells were clipping their text; rows sum to 423). New "At a glance" card `294:17633`: severity and verdict bars, plus the 7 blocker rows |
| 04 | Sitemap & flows | `290:1238` → **Sitemap v2** `294:16942` | Six lanes (Public, Guest drop, Guest gallery, Admin ×2, Background). One card per screen with sitemap node IDs and a coverage badge (states drawn / states in the matrix). Branch chips show error, deep-link and background paths. Round-1 sitemap and flows kept below, tagged superseded |
| 05 | Foundations | `290:1241` → **Foundations v2** `294:5799` | Rebuilt: 16 sections in 5 bands. Colour roles (light + dark, with contrast), state layers, status, photo overlays, type, icons, imagery, empty-state art, layout, space and radius, elevation and grain, layers, motion (curves, springs, CSS/GSAP mapping), admin charts, accessibility, voice. Band 5 holds the masters: **65 icons** (`icon/<name>`, 24 px, 1.5 px stroke) and **12 state drawings** (`art/<name>`) |
| 06 | Components | `290:1244` → the old sets, plus **Components v2** `294:7265` | Old sets fixed: icons on Button and Nav, Cancel on file rows, numeric cells right-aligned, drop zone copy. v2 adds 21 sets: icon button, checkbox, PIN input, search, breadcrumb, copy link, banner, dialog, menu, empty block, viewer chrome, selection dock + ZIP, toast, tabs, status pill, avatar, KPI tile, live session, log line, mobile tab bar, skeletons. **Band F** (round 3): Photo tile (11 badges), Folder card (6 states), Button (5 kinds × 2 sizes with label and icon properties), Filter chip, Switch, Library rail, Library tab bar, QR code, Notice (5 tones × action), Admin rail (6 active states, including Library) |
| 07 | Screens | `290:1247` → old board `291:3677` (round 1, superseded) and **Screens v2** `294:8321` | **333 screen frames** (script count, the same number the Cover shows). The 230 frames with a screen ID were all added in round 3, each tagged with a screen ID in its label and plugin data `sid`; 230 frames carry a screen ID, listed with node IDs in `screen-manifest.json`. The drop, gallery and viewer states that had only a 375 frame now have a 1440 twin, and report-a-problem, the 375 library More sheet and phone admin → library are drawn. New rows: Library browse; search and filters; select, act and errors; duplicates and album order; Gallery offline, favourites, new and Live; Viewer slideshow, Live and comments; Admin v3 features; Gaps (desktop states, terms, phone admin, drop form sections). Before round 3: **104 frames**. The 86 below plus: the owner `/library` at 1440 and 375 (Timeline, Folders, Videos, Favourites, date headers); landing 1440 + 375 with an SEO spec card; legal pages (privacy 1440 + 375, terms 375); 1440 uploading (running, one failed, offline); 1440 state pages (expired, Drive, not found, banned); People "Blocked" 1440; 375 shares, people and system. The original 86: 58 new states and 19 redrawn. 17 frames are marked ★: the end state of a motion that starts in the frame to their left (see Behaviour v2). List below |
| 08 | Behaviour | `290:1250` → **Behaviour v2** `294:16171` | 14 signature interactions, each a start → middle → end strip with trigger, property, timing, tech and a reduced-motion line. Round-1 board kept below, tagged superseded |

### Screens v2 (`294:8321`), 86 frames

- **Drop:**
  - gate: default, wrong password, locked out, Google sign-in blocked, 1440;
  - ready: empty, name required, 1440, 1440 drag over;
  - uploading (9): running, paused, one failed, too big for the link, offline, resume after reopening, drop full, Drive unavailable, closed mid-batch;
  - receipt: all delivered, partial with Retry first, nothing arrived, 1440 partial.
- **State pages** (one template): expired, Drive unavailable, paused, closed, not found, banned, budget reached, rate-limited.
- **Gallery:**
  - PIN: default, wrong, locked, plus a 1440 gate;
  - album: default, loading skeleton, inside a folder with breadcrumb, empty folder, folder failed to load, search with no results, offline;
  - View sheet at 50 % and at 92 %;
  - selection: selecting, select all;
  - ZIP: preparing, over 1,000 files, failed;
  - 1440: album with the View popover, selecting with the dock.
- **Viewer** (dark):
  - 375: photo, info sheet, video playing, video can't play, preview failed, opened from a shared link;
  - 1440: photo, and photo with the info drawer.
- **Admin:**
  - sign-in: default, wrong Google account, session expired with draft kept;
  - home: default, first run, Drive disconnected;
  - drops: list, bulk select, filter with no results, confirm delete, paused + Undo toast, drop detail;
  - new drop: form, missing fields, created;
  - shares: list, detail, settings (privacy);
  - people: activity, person profile, block confirm;
  - system: jobs with one failed, log with "load older" failed, settings with Drive disconnected, settings with owner profile;
  - 375: home, drops, drop detail.

**Prototype links:** Figma only lets a prototype link point at a top-level frame. This file keeps everything inside one root frame (the owner wanted a single page), so the ★ pairs sit side by side and are not linked. Component states (Switch, Tile, Drop zone, Button) do animate.

**Last critique:** agy scored the Screens v2 rows 5.5–6.8. Its blockers, and several of its high-severity findings, are fixed. What is still open is listed at the end of `audit-r2.md` ("Critique of the Screens v2 rows").

**Landing SEO:** the spec card beside the landing frames has the title, meta description, headings, JSON-LD, Open Graph, indexing and performance rules.

**Gaps:** every screen ID in `screen-manifest.json` is drawn, and so are the round-1 states that lacked a frame (see "Round-1 rows now drawn in round 3" in `state-matrix.md`). The round-1 table's Drawn column was not re-audited row by row. Known limits:

- Many round-1 and round-2 frames are built from plain frames. Notices (58) and the admin rail (35) are now component instances; the rest are not. The code session builds from the components, so this does not block it.
- Screens show one state each. Hover and focus states live in the components.

**Icons:** all 70 masters use a 1.5 px round stroke. `play` is an outline like the rest. Heart, star, map-pin, camera and refresh were added for the new features.

### Facts checked in `src/` (these overrule any AI review)

- **PIN and password gate:** `LOCK_ATTEMPTS = 5`, `LOCK_BASE_SECONDS = 60`, growing to `LOCK_MAX_SECONDS = 3600` (`src/util.js`).
- **ZIP:** at most 1,000 files per archive (`share-zip.js`). Beyond that, the UI offers ZIPs by folder.
- **Size:** the per-file size limit is set per link (`maxTransferBytes`). Never draw a fixed number.
- **Drag-over:** cannot know byte sizes. Show a file count only.
- **Admin session:** 7 days (`ADMIN_SESSION_TTL`, `src/util.js`).
- **Springs** (`design-tokens-a2.json` wins): shared 340/30, sheet 300/30, toggle 420/32, select 440/32.

## Motion stack (decided 2026-12-13)

The owner chose GSAP and three.js. The repo rule is "vanilla JS, no bundler". A vendored ES module or a script tag needs no bundler, so the rule does not forbid either. Vendor both under `public/vendor/`, load them lazily, and never block first paint:

| Tool | Where | Budget | Reduced motion |
| --- | --- | --- | --- |
| Native View Transitions + WAAPI | Default for everything: page changes, tile → viewer, sheet detents, toasts | 0 KB | Cross-fade 120 ms |
| GSAP core + Flip (vendored, ~45 KB min, ~18 KB gzip) | Only where View Transitions fall short: justified-grid reflow when the tile size changes, drag-down to close the viewer, the receipt ring → stack morph, and the Safari fallback for tile → viewer. The selection dock and the sheets use WAAPI springs | Lazy-loaded on gallery and drop pages | `gsap.matchMedia()` sets duration 0 |
| three.js (~150 KB gzip, core + only the modules used) | Landing hero (the storehouse turns with scroll, photos fly into the slot); the receipt moment when the last file lands; the admin first-run empty state | Loaded after the load event, behind IntersectionObserver; skipped when `Save-Data` is on, `deviceMemory` < 4 or there is no WebGL | Static poster image (the `art/hero-kura` component) |
| Spline | Not recommended: its runtime is heavy and it is a hosted dependency | n/a | n/a |

Board 08 shows the spec for each signature interaction.

## Naming conventions

- **Figma variables and styles** use the prefix `arukura/` (renamed from `platform-v3/` in round 2):
  - colours: `arukura/color-light` and `arukura/color-dark`, with identical names (`color/bg`, `color/accent`, …);
  - scale: `arukura/scale` (`space/*`, `radius/*`, `motion/*-ms`, `spring/*`);
  - text styles: `arukura/<role>`;
  - effect styles: `arukura/shadow/*`, `material/bar`, `paper/grain`.
- **Components** use variant syntax, for example `Kind=Primary, State=Hover`.
- **Screens** are named `Area width · state`, for example `Drop 375 · uploading · paused`.
- **Sitemap nodes** are `PUB.*`, `DROP.*`, `GAL.*`, `ADM.*` and `SYS.*`. **Wiki rows** are `W-###`. Commits and PRs should cite both.
- **CSS custom properties** mirror the variable names: `--color-bg`, `--space-16`, `--radius-card`.

## The name

**Arukura** (chosen 2026-12-12). See `naming.md` §9.

- **Live:** `arukura.losthusky.qzz.io`, side by side with the old host (PR DhakadG/husky-drop#177).
- **Later domain:** `arukura.link`.

## Unknowns and open items

- **Owner to-dos (they need the owner's own accounts):**
  - Google OAuth redirect URIs for `arukura.losthusky.qzz.io`, both `/api/admin/auth/callback` and `/api/auth/callback`;
  - a test upload on the new host;
  - later, move `SELF_ORIGIN` and `HUSKY_ORIGIN` in `.github/workflows/transcode-*.yml` to the new host;
  - trash the Drive folder "Audit test drop";
  - clear the Playwright admin profile.
- **RUNBOOK:** the health check `/api/hello` returns 404 and needs a fix.
- **External critique:** 42 findings and 5 gaps in `phase-a-critique.md` are not verified. They might change some rows to "new" or merge duplicates.
- **Fonts:** Figtree and Noto Sans JP (OFL). Self-host them as WOFF2 under `public/`; no font CDN.
- **Photos:** the photos in Figma are stock, for mockups only.
- **Logo:** the storehouse mark (`brand/mark`, light and dark variants) replaced the teal dot in all 72 places. The state drawings (`art/*`) became two-tone spot illustrations: a tinted disc and a 2 px line, with the tone carrying the meaning. Everything uses component instances, so editing a master updates every screen.
- **Drive gaps and next features:** `docs/v3/_discovery/drive-gaps.md` compares Drive's UI with what is shipped, adds agy's deep research, and ends with the feature to-do list. All 16 items are in v3 (owner decision, 2026-12-13), each with its screen IDs. It also lists the facts in `src/` that limit the build.
- **Admin session length:** 7 days (`ADMIN_SESSION_TTL` in `src/util.js`). The sign-in screen says so.

## Prompt for the design-to-code session

> You are implementing the Arukura v3 redesign in the husky-drop repository. Read
> `docs/CONTEXT.md` first, then this file, then `docs/v3/_discovery/audit-r2.md` (top 15 and
> blockers), `state-matrix.md`, `design-direction.md`, `design-tokens-a2.json`, `motion-spec.md`
> and `phase-b-ia.md`. The Figma file (link above) is the visual source: Screens v2 `294:8321`,
> Components v2 `294:7265`, Foundations v2 `294:5799`. Use the figma-console MCP to read nodes
> and take screenshots. Never write to any Figma file other than `Projects`
> (`yexo1dZKy0wzCaqS8uWooD`).
>
> **Rules:**
> - One concern per branch → PR → merge. The GitHub → Cloudflare integration deploys. **Never run `npm run deploy`.**
> - `npm test` must exit 0 before every PR.
> - Update `docs/API.md` and `docs/CHANGELOG.md` in the same PR.
> - After each merge, probe production on both hosts.
> - Vanilla JS, no bundler, no framework, modules under about 500 lines.
> - User-controlled text goes through `esc()`, `escAttr()` or `textContent`.
> - Match each file's line endings.
> - Never run `wrangler dev`.
> - Never commit secrets.
>
> **Order of work:** follow the 24-PR table in `docs/v3/DESIGN-TO-CODE.md`, with its model routing
> (Opus for logic and review, Sonnet subagents for mechanical work, agy and Neon for visual critique)
> and its preview method (the fixture server, no secrets). When a doc changes, update its row in the
> Notion "Arukura docs" database in the same session.
>
> Each PR cites the W-IDs and sitemap nodes it closes, and leaves behind the smallest check
> that fails if its logic breaks.
