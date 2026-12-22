# Arukura v3: design to code

This is the build plan for turning the Figma design into the product. Read `NEXT-SESSION.md` first for where things are. This file says what to build, in what order, which model does each part, and how to check it without wasting tokens.

## 1. What the design covers

Figma file `Projects` (`yexo1dZKy0wzCaqS8uWooD`), frame "Start around here" (`288:1229`).

| Board | Node | Use it for |
| --- | --- | --- |
| Foundations v2 | `294:5799` | Tokens, type, icons (70 `icon/*`), state drawings (`art/*`), motion |
| Components v2 | `294:7265` | Every UI part. Band F holds the v3 building blocks: Photo tile (11 badges), Folder card (6 states), Button (5 kinds × 2 sizes, label and icon properties), Filter chip, Switch, Library rail, Library tab bar, QR code, Notice (5 tones × action), Admin rail (6 active states) |
| Screens v2 | `294:8321` | 333 screen frames. 230 carry a screen ID in plugin data `sid` (for example `LIB-05-1440`), listed with node IDs in `screen-manifest.json` |
| Behaviour v2 | `294:16171` | 15 interactions with timing, tech and the reduced-motion version |
| Sitemap v2 | `294:16942` | Routes, lanes and the coverage of each screen |

The screen IDs match `docs/v3/_discovery/state-matrix.md` (section "Round 3") and the feature list in `docs/v3/_discovery/drive-gaps.md`.

**Viewports:** "1440" in a label means the desktop layout. Admin, drop and gallery desktop frames are drawn 1200 wide; the manifest records the real width.

**Screen ID prefixes:**
- `LIB` owner library;
- `DUP` duplicates;
- `SLD` slideshow;
- `ALB` album cover and order;
- `CMT` comments and likes;
- `OFF` offline;
- `LIV` Live and Motion Photos;
- `FAV` favourites;
- `QRC` QR code and poster;
- `NEW` new since last visit;
- `QTA` Drive storage;
- `CAP` daily upload cap;
- `R2V` video preview shield;
- `DRP`, `VWR`, `GAL`, `ST`, `ADM`, `PUB` gap frames (drop flow, viewer, gallery, state pages, phone admin, public pages).

## 2. Reading Figma cheaply

- Never screenshot a whole board. Find a frame by ID first, then screenshot only that frame at scale 0.5:

  ```js
  figma.root.findAll(n => n.getPluginData && n.getPluginData('sid') === 'LIB-05-1440')
  ```
- To read text and structure, use one `figma_execute` call that returns the frame's text list. That costs about 1/10 of a screenshot.
- Read a component once (its variants and properties), then build the CSS component. Never re-read it per screen.
- Return counts or short strings from scripts, never whole node lists.
- To check coverage, diff the sids in Figma against `screen-manifest.json`:

  ```js
  const B = await figma.getNodeByIdAsync(figma.root.getPluginData('sboard'));
  const have = new Set(B.findAll(n => n.type === 'FRAME' && n.getPluginData('sid')).map(n => n.getPluginData('sid')));
  // paste the manifest ids as an array, then:
  return ids.filter(id => !have.has(id));
  ```

## 3. Model routing

| Work | Who | Why |
| --- | --- | --- |
| Architecture, data model, auth, upload and Drive logic, security review, final review of each PR | Opus (main session) | Mistakes here cost the most |
| CSS tokens from JSON, icon sprite, one component's HTML/CSS from a spec, docs/API.md and CHANGELOG entries, small check scripts | Sonnet subagent | Mechanical work with a clear spec |
| Fixture pages for each screen state, copy checks, grepping `src/` for facts | Sonnet or Haiku subagent | Cheap and parallel |
| Visual critique of built pages against the Figma frame (two PNGs side by side), long research | agy `gemini-4-hydrogen-high` (`--mode plan --sandbox`, list each file path in the prompt so it never needs the shell) | Free second opinion, runs in the background |
| Heavy reviews (a whole flow, all states at once) | Gemini Neon in AI Studio, through Chrome | Large context. Give it only exported PNGs and docs, never secrets |
| Advisor | Before each phase and before declaring a phase done | Catches wrong turns early |

Never paste agy or Neon output into a deliverable. Check each claim against the code or the frame first.

## 4. How to preview without secrets

- The repo already has a fixture server: `scripts/dev-fixture-server.mjs`. It serves `public/` plus fake media from `test/dev-fixtures/` on `127.0.0.1:8788`, with no Drive tokens and no `.dev.vars`.
- Start it with `preview_start {name: "fixtures"}` (from `.claude/launch.json`), then use the Browser pane.
- Add one fixture per screen ID under `test/dev-fixtures/`, for example `test/dev-fixtures/LIB-05.json`, and teach the fixture server to serve it. Nothing under `test/` is deployed: `wrangler.jsonc` deploys only `public/`. Do not put fixtures in `public/`.
- The other launch config (`husky-drop`) runs `wrangler dev`, which needs real secrets. Use it only if the owner says so in that session.
- Real behaviour is checked on production after merge, as `CLAUDE.md` says.

## 5. Order of work (one concern per PR)

Each PR cites its screen IDs, W-IDs and sitemap nodes, updates `docs/API.md` and `docs/CHANGELOG.md`, and leaves one small check behind.

| # | PR | Screens | Notes |
| --- | --- | --- | --- |
| 1 | Tokens and icons (done) | Foundations v2 | CSS custom properties from `tokens-v3.json` (Figma export; supersedes `design-tokens-a2.json`) (light and dark), Figtree as WOFF2, paper grain, SVG sprite from the 70 icons. Check: CSS matches JSON |
| 2a | Component primitives (done) | Components v2 | Button, Icon button, Filter chip, Switch, Checkbox, Search, PIN, Copy link, Notice, Banner, Toast, Dialog, Menu, Tabs, Status, Avatar. `public/v3-{controls,inputs,feedback,display}.css`. No Sheet set exists in Figma |
| 2b | Media and navigation components (done) | Components v2, Band F | Photo tile, Folder card, Selection dock, Viewer bar, Breadcrumb, Empty block, Skeleton, Library rail and tab bar, Admin rail, Tab bar |
| 2c | Admin components (done) | Components v2 | KPI tile, Live session, Log line |

Debt from PR 2: `v3-nav.css` (623 lines) and `v3-feedback.css` (603) are over the ~500-line guideline. The two rails and the two tab bars share one structure, so shared selector lists should trim nav. Do this when a screen PR next touches them.
| 3 | Guest drop (done) | Drop rows | Gate, ready, uploading (9 states), receipt, including the partial-receipt save |
| 4 | State pages (done) | State pages + ST-* | One template, 12 variants |
| 5 | Guest gallery (done) | Gallery rows + GAL-* | 5a: gate, album, loading, empty, load error, offline, share state pages. 5b: folders, View sheet, search. 5c: selection, ZIP states |
| 6 | Viewer (done) | Viewer row + VWR-* | Photo, video, can't play, failed, info, deep link |
| 7 | Admin shell and pages (done) | Admin rows + ADM-* | Rail gains a Library link |
| 8 | `/library` browse (done) | LIB-01, 02, 16–26, 30 | Owner-only, guarded by `isAdmin()`. Photos open in Drive: no row owns a library viewer yet, so PR 11 has to add one. Timeline and totals came with PR 9 |
| 9 | `/library` search, filters, timeline (done) | LIB-03–12 | The page searches the index of PR 10. LIB-13 (tag people) and the People filter moved to PR 11, because tagging starts from a selection |
| 10 | Library index (done) | none | An own index of the whole Drive in R2 (`src/library-index.js`), because the share index knows only shared folders. Date taken, camera, dimensions, GPS flag, checksum and owner |
| 11 | Library actions and errors (done) | LIB-14, 15, 15b, 27–29, 31, 32 | Trash only files the owner owns. 11a: selecting, download, trash, collect, error lines. 11b: photo viewer. 11c: share as an album (LIB-31). 11d: people tags (LIB-13) |
| 12 | Duplicates (done) | DUP-01–08 | Reuse `dedupeShareFolder` across the whole Drive; add "not duplicates" |
| 13 | Album cover and order (done) | ALB-01–03 | Stored per share |
| 14 | Favourites and proofing (done) | FAV-01–04 | Per device (`hd_did`) or per Google viewer |
| 15 | Comments and likes (done) | CMT-01–08 | Off by default per share; name prompt; moderation |
| 16 | Slideshow (done) | SLD-01–06 | Music off by default; reduced-motion version |
| 17 | Live and Motion Photos (done except LIV-04) | LIV-01–04 | Pair HEIC and MOV by base name and time; show the still when the pair is missing |
| 18 | Video preview shield (done except the R2V-02 line) | R2V-01–02 | Show "preparing" to viewers (today only "ready" is exposed) |
| 19 | Offline viewing (done) | OFF-01–08 | New service worker; none exists today |
| 20 | New since last visit and digest (done) | NEW-01–03 | Badges per device; e-mail only to Google viewers |
| 21 | QR code and poster (done) | QRC-01–02 | Generate the QR in the browser; print stylesheet for A4 |
| 22 | Storage and daily cap (done) | QTA-01–03, CAP-01 | `driveQuota()` exists; add the 750 GB/day counter |
| 23 | Motion (done) | Behaviour v2 | View Transitions first, GSAP where listed, three.js for the landing hero, receipt and admin first run |
| 24 | Landing and legal (done) | Public rows + PUB-terms | SEO spec card on the landing row |
| 25 | Cutover (done) | none | v3 is the default and `?ui=2` goes back to v2. One line in `src/worker.js` decides. An `/admin/...` address without a v3 screen sends itself to `?ui=2`. Delete the v2 pages later, in their own PR |
| 26 | Last screens of the old admin (done) | none | Matches and joining two profiles (`/admin/people`), video previews (`/admin/previews`), image archive (`/admin/images`), the chart picker on Home, and the button that makes a missing drop folder. They have no Figma frame: they follow the System and People screens |

## 6. New endpoints to design (add each to `docs/API.md` in its PR)

| Endpoint | For | Guard |
| --- | --- | --- |
| `GET /api/library/list?folder=&cursor=` | Browse any Drive folder | admin |
| `GET /api/library/index` (built) | Index building, partial or stale | admin |
| `POST /api/library/tags` | Tag people on photos | admin + same origin |
| `POST /api/library/trash` | Move owned files to Drive trash | admin + same origin |
| `GET /api/library/duplicates`, `POST /api/library/duplicates/:id/dismiss` | Duplicate review | admin |
| `PUT /api/shares/:id/order`, `PUT /api/shares/:id/cover` | Album order and cover | admin |
| `POST /api/share/favs`, `GET /api/admin/shares/:slug/picks` | Guest favourites; owner sees picks | share gate |
| `GET/POST /api/s/:slug/comments`, `POST /api/s/:slug/like` | Comments and likes | share gate, rate-limited |
| `POST /api/admin/comments/:id/hide`, `DELETE /api/admin/comments/:id` | Moderation | admin |
| `GET /api/s/:slug/since?t=` | New since last visit | share gate |

Names are proposals. Check them against existing routes in `src/worker.js` before building.

## 7. Facts that limit the design

See "Facts for the build" in `drive-gaps.md`. The ones that change scope:

- There is no Drive search today, and the index has no EXIF fields. PRs 9 and 10 go together.
- There is no service worker. Offline viewing is new work.
- Viewers never see "preparing" today.
- The Worker can trash only files the owner owns.

## 8. Definition of done for each screen

1. The built page at its viewport matches the Figma frame. agy compares the two PNGs; fix every high or medium finding.
2. Every state in `state-matrix.md` for that screen ID has a fixture in `test/dev-fixtures/`.
3. `npm test` passes; one check covers the new logic.
4. Reduced motion and keyboard focus are checked once per PR.
5. Any doc changed in the PR is updated in the Notion "Arukura docs" database (Updated, Commit, body).
