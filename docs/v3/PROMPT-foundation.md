# Foundation session prompt: reverse-engineer → wiki → name → sitemap → Figma

Paste everything below the line into a new Claude Code session (desktop app, this repo
folder, **no worktree**). Written 2026-12-12; reviewed by agy (Gemini 4 Hydrogen) and the
advisor.

---

You are running the foundation session for a full rebrand and a from-scratch UI/UX redesign of
the file-delivery platform currently live at https://dropbox.losthusky.qzz.io (repo
"husky-drop"). Later sessions will build on what you produce here, so correctness and
traceability matter more than speed. **You write no product code in this session.** You
produce:

- **(A)** a feature wiki database in Notion;
- **(N)** a cleared new name;
- **(B)** a new sitemap and information architecture (IA);
- **(C)** a professional Figma file.

Every phase ends at a STOP gate. Do not start the next phase until the user approves.

## 0. Decisions first

Ask these with `AskUserQuestion`. It allows at most 4 questions per call, each with 2–4
options, so put the default first and mark it "(Recommended)". Call 1: D1, D2, visual
polarity, skill installs. Call 2: Notion location, Figma file. If they answer "default", use
the default shown in brackets.

- **D1 Scope.** Personal tool, or a product for others? [personal tool: guest pages serve
  guests only]
- **D2 Court drop page** (basketball metaphor). [retire it; the default is a list-first
  uploader, and the court may survive as an opt-in "fun mode" at most]
- **Visual polarity.** Guest gallery dark-first, light-first, or following the system
  setting? [follow `docs/v3/04-ui-ux.md`: dark photo-neutral gallery surface; admin supports
  light and dark]
- **Notion location** for the wiki. [a database named "Platform v3 — Feature Wiki" under
  "SAVED LOCKERROOM — Knowledge Base"]
- **Figma.** The user creates a new Figma Design file and runs the Desktop Bridge plugin in it
  before Phase C. Ask for the exact file name. [Phases A, N and B run first; ask again at §6]
- **Skill installs** (one-time, now, never mid-run). Do you approve installing Impeccable
  (`pbakaus/impeccable`, AI-slop design review), Vercel Web Interface Guidelines, Refactoring
  UI (`wondelai/skills`), oil-ui (side-by-side design directions) and Emil Kowalski's
  design-engineering skill? [yes; list each one's install command and source first]

**D7 Brand name** is decided in Phase N. Until then, write "the platform" everywhere.
Read `docs/v3/README.md` §0 D3–D6 and D8 only to note which UI states they force (upload
resume, preview lag, PIN/expiry, sign-in). Do not re-argue those backend decisions.

## 1. Setup and context budget

- Working directory: `C:\Users\lost_husky\Downloads\Programs\VS Code Works\husky-drop`.
  `docs/v3/` is untracked and `src/drive.js` has uncommitted work. Do not change `src/`,
  `public/`, `scripts/`, config, or git state.
- **Working folder:** `docs/v3/_discovery/`.
  - `screenshots/<area>-<state>-<viewport>[-dark].png`
  - `inventory.md`, the persistent checkpoint: routes, modules, controls, row IDs, evidence.
    Update it after every batch so context compaction never loses a `file:line` citation.
- Read these yourself: `CLAUDE.md`, `docs/CONTEXT.md`, `docs/v3/README.md`.
- Hand the bulk reading to `general-purpose` subagents, all in one message. Do not use
  `Explore`: it reads excerpts only and cannot write files. Tell each subagent to read every
  assigned file end to end, change nothing, and return structured text. You write the
  results into `inventory.md`:
  1. `docs/API.md` + `src/worker.js` → every route (method, path, auth kind, handler).
  2. `docs/v3/01–04*.md` → a finding index (`B:`, `F:`, `T:`, `U:§`, `H1–H20`), with ID,
     area and a one-line summary each.
  3. Every `public/*.html` → pages, and the top-level sections in each.
  4. All `share-*.js` modules (viewer family, selection, smart header, fx, panels) → every
     user-visible control, modal, drawer, shortcut, and empty or error branch. **Read every
     file in full**: the v3 audit read these only in part.
  5. All 18 `admin*.js` modules → the same, read in full.
  6. Drop side: `drop*.js`, `drop-court*.js` → the same.
- `graphify-out/GRAPH_REPORT.md` gives the module communities.

## 2. Observe the running app (closes the v3 audit's admitted gaps)

v3 never saw an active drop page or a signed-in admin. Those come first.

**Safety, non-negotiable:**

- **Never type `ADMIN_TOKEN` or any credential.** Ask the user to sign in to `/admin`
  themselves in the built-in browser pane, then work read-only in that tab: no saves, no
  deletes, no toggles.
- **Never run `wrangler dev`.** `"remote": true` makes it read and write PRODUCTION KV
  (H17).
- Use fixtures first: `scripts/dev-fixture-server*.mjs` covers the gallery and viewer, and
  the drop page too if it supports it.
- For the active drop page: ask once for permission to create ONE test drop link on
  production, with the slug `audit-test-drop` (slugs may contain only `a-z`, `0-9` and
  `-`), and to upload one tiny test file to it. The request must name every side effect:
  - a Drive folder created under the drop parent folder;
  - KV entries for the link, its stats and its recent uploads;
  - a People/identity record for the browser;
  - the per-session digest e-mail to the owner (`src/live-digest.js`). Turn notifications
    off on the link if the form allows it.

  Capture every state. Then, **at the end of §2** (confirm first), expire or delete the link
  and trash the test file and folder in Drive. If the admin UI cannot do that, the user does
  it. If the user says no to the test drop, mark those rows `Observed via = code-only`.
- No real uploads, no e-mails sent to anyone else, no settings changed.

**Tools.** Use the built-in browser (`mcp__Claude_Browser__*`) throughout. Use the `rea` MCP
only for runtime evidence (`capture_browser_scenario`, `inspect_web_event_listeners`,
network capture). It is not for reading the source.

**Evidence.** Capture every distinct screen at 375×812 and 1440×900, plus dark mode where a
toggle exists. Capture these states wherever they apply:

- default and populated
- empty
- loading and uploading
- errors: wrong PIN, expired link, failed file
- overlay open: lightbox, selection, admin modal or drawer

Log each filename in `inventory.md`. Do not bulk-capture duplicates.

## 3. Phase A: feature wiki (Notion database)

| Property | Type | Notes |
| --- | --- | --- |
| Feature | title | one user-visible capability, section or control |
| ID | text | `W-001`… stable; every later citation uses it |
| Area | select | Landing, Legal, Drop – gate, Drop – upload, Drop – done, Share – gate, Share – gallery, Share – viewer, Share – download, Admin – overview, Admin – drops, Admin – shares, Admin – live, Admin – people/activity, Admin – pipelines/previews/images, Admin – logs, E-mail, Background jobs |
| Role | multi-select | Guest uploader, Guest viewer, Admin, System |
| Kind | select | page, section, component, control, flow, endpoint, job, e-mail |
| What it does | text | plain English, inputs → outputs |
| Status | select | works, buggy, confusing, missing, should-exist |
| Verdict | select | keep, change, cut, new |
| Good | text | what must survive; write "None" if nothing does, and never invent praise |
| Lacks | text | self-contained plain English, not "see H7" |
| Observed via | select | live+code, fixture+code, code-only |
| Evidence | text | `file:line`, endpoint, screenshot filename |
| v3 refs | text | `H7`, `F:share.js#6`, `U:§4.3`, or `none` |
| Severity | select | blocker, high, medium, low |

**Method.**

- Inventory by role journey, then by page, then section, then control. Never one coarse row
  per file.
- Include background jobs and every e-mail the system sends.
- Each `buggy` row that is not already in `docs/v3` gets exact repro steps.
- Each `missing` or `should-exist` row gets a concrete reason: the user need it serves.

**Mandatory user-friendliness checks.** Each one becomes rows wherever the current app falls
short.

- **Uploader orientation.** The guest sees at once:
  - who asked for the files
  - what is allowed, and the limits
  - progress for each file, with retry
  - honest ETA
  - a clear completion receipt, and what happens if the tab closes
- **Gallery orientation.** Above the fold:
  - whose share this is
  - the title
  - item count and total size
  - expiry
  - a primary "Download all"
  - zero internal jargon (no IDs, KV keys or HTTP codes)
- **Gate and failure.**
  - The PIN screen says why it is locked.
  - A wrong PIN gets an inline error and keeps the guest's context, with honest cooldown
    copy.
  - Expired, revoked and empty links say what happened and who to contact.
- **Browsing.**
  - No layout shift; aspect ratios kept.
  - Sort (date, name, size) and type filter (All, Photos, Videos, Files).
  - Clear cards for non-image files (video length; PDF, ZIP or RAW card with a direct
    download), never a broken image.
  - Folder navigation with a visible "where am I".
- **Viewer.**
  - ← → and Esc; swipe, pinch and double-tap zoom.
  - Adjacent items preloaded.
  - Scrims behind controls so they stay readable on bright photos.
  - Optional details drawer; GPS hidden by default (H8).
  - URL-synced item, so Back closes the viewer.
  - Focus returns to the thumbnail it came from.
- **Selection and download.**
  - An explicit Select mode on touch.
  - A sticky bar: count, estimated size, Select all, Clear.
  - Original vs preview made clear.
  - ZIP preparation progress.
  - iOS / Android save guidance.
- **Admin.**
  - Common jobs take three clicks or fewer: create a link, see who uploaded what, revoke a
    link.
  - Real URLs for every view, so back, forward and middle-click work.
  - No native `alert` or `confirm`.
  - Destructive actions have undo or a typed confirmation.

**Done check**, reported as exact numbers after reading the database back from Notion:

- every `worker.js` route maps to at least one row;
- every `public/*.html` page, every `share-*.js`, every one of the 18 `admin*.js` and every
  `drop*.js` maps to at least one row (as a table of module → row IDs);
- every H1–H20 item maps to a row;
- every user-friendliness check has a verdict;
- the Notion row count equals the `inventory.md` row count (MCP writes can drop rows
  silently).

**Before the STOP.** Write `_discovery/phase-a-summary.md`, containing the counts, the
coverage matrix (with the `code-only` gaps) and the top 15 problems by severity. Run the agy
review (§8) on it.

**STOP.** Show the user, in clear English, and wait for approval.

## 4. Phase N: new name (starts right after the Phase A STOP; must finish before Phase C)

The current name contains "DropBox", a registered trademark, so it goes. The new name must
not infringe any trademark, copyright or existing product.

1. **Brief.** Write three lines on what the product is, who it is for, and its tone, using
   Phase A's "Good" rows. The name must:
   - be 1–2 words, easy to say and spell;
   - work as a URL slug;
   - contain none of drop/box, drive, photos, transfer or share as the core word;
   - not be a word another file-sharing product already owns.
2. **Candidates.** Generate 30 across styles: coined, compound and metaphor. Husky or
   wolf-pack imagery may inspire, but not "Husky" alone. Cut to 10, with a one-line
   rationale each.
3. **Screen all 10.** Record a URL and date for each check in `_discovery/naming.md`.
   - **Trademarks:** USPTO (tmsearch.uspto.gov), EUIPO / TMview, WIPO Global Brand
     Database and the India IP office. Look for live marks in Nice classes 9, 35, 38 and 42
     that are identical or sound similar.
   - **Products:** web search, App Store and Play Store, GitHub, Product Hunt and npm.
   - **Domains:** .com, .app and .io availability, as a read-only lookup. Never buy or
     register anything.
   - **CAPTCHAs:** if a registry shows one, stop and ask the user to solve it. Never attempt
     it yourself.
   - **Handles:** GitHub org, X and Instagram.
   - **Meaning:** no bad meaning in Hindi, Spanish or other major languages.
4. **Present** 3–5 survivors in a table: name, rationale, conflicts found, free domains.
   The user picks. Record the decision and the evidence on a "Brand" page next to the wiki.
5. **Say plainly** that this is a screening, not legal clearance, and that a trademark
   attorney's search should come before money is spent on the brand.

## 5. Phase B: sitemap and IA

Write `_discovery/phase-b-ia.md` first, for text review and agy. It becomes Figma page 4 in
Phase C; no separate FigJam file.

**Roles:** Guest uploader, Guest viewer, Admin, Public/Legal, and System re-entry (an
e-mail → deep link → share, drop or admin).

1. **As-is sitemap**, built strictly from `W-*` rows.
2. **To-be sitemap.** Every node cites the `W-*` IDs that justify it.
3. **Flows, as-is vs to-be, including the error branches:**
   - **Guest drop:** open link (gated or open) → add a batch → one file fails and is
     retried → receipt.
   - **Guest gallery:** open share (PIN, valid or expired) → filter and sort → deep-linked
     viewer → multi-select on desktop and at 375 px → ZIP download → a file with no
     preview.
   - **Admin:** sign in → create a drop or share link → watch it live → find who uploaded
     what → inspect failures and logs → revoke.
4. **Transition table.** Every as-is node → to-be node (kept, merged, moved, cut or new),
   with `W-*` IDs and the reason.

**Rules.**

- Admin has five top-level destinations or fewer, grouped by how often each task is done.
  Name the sub-tabs inside each one; no "More" junk drawer.
- Every guest screen answers, within one screen: whose is this, what can I do, what is its
  status or expiry, and where am I.
- No dead ends. Deep links work for viewer items and admin tabs.

**Done check:**

- every `W-*` row with `Verdict ≠ cut` appears in at least one to-be node or flow;
- every `cut` row appears in the transition table with a reason.

**Before the STOP.** Run the agy review on `phase-b-ia.md`. Use Gemini Neon here, once, to
compare two IA directions if the trade-off is genuinely close (§8).

**STOP.** Present the IA and the open trade-offs in clear English, and wait for approval.

## 6. Phase C: Figma file

**Write path: the `figma-console` MCP (Desktop Bridge).**

- Call `figma_list_open_files` first.
- Other client files (for example "DELTA MED") are also connected. **Before every write
  batch**, check that the active file's name and `fileKey` match the target. Abort on any
  mismatch.
- Follow the server's own rules: screenshot → analyse → iterate, and place everything
  inside a Section.

**Direction gate**, before any token is made:

- Write `_discovery/design-direction.md` and mirror it on page 1. It covers:
  - polarity per surface
  - type pairing (self-hosted or system fonts)
  - density
  - photo-first restraint: neutral surfaces, hairline borders, no decorative chrome
  - motion rules
- Use oil-ui (if installed) to produce 2–3 distinct directions, side by side, at a small
  scale. The user picks one.
- The anti-slop bans, from `04-ui-ux.md` §2, are:
  - gradient blobs, glass, eyebrow labels, icon-tile grids
  - emoji as UI, custom cursors, bouncy motion, decorative mono pills
- Every visual decision gets a one-line reason tied to a user need or a `W-*` row.

**Pages, in order:**

1. **Cover + Read me:** purpose, decisions (D1, D2, the name, polarity), direction, how to
   navigate the file.
2. **Reference (as-is):** the current UI at 375 and 1440, with `W-*` callouts.
   - Use `figma-console:import-web-page` for fixture and public pages.
   - If the import fails (for example on the signed-in admin), place the §2 screenshots on
     labelled frames instead. Never skip this page.
3. **Wiki summary:** a rollup per Area, with `W-*` IDs, severity counts and the Notion link.
4. **Sitemap & flows:** from the approved Phase B.
5. **Foundations:** Figma variables (`figma_setup_design_tokens`, batch tools) for colour
   (with modes), type scale, spacing, radius and motion.
   - WCAG 2.2 AA: 4.5:1 for body text, 3:1 for UI and large text.
   - Scrim contrast checked over both light and dark photos.
6. **Components:** real Component Sets with Auto Layout and bound variables, not detached
   groups.
   - States: default, hover, focus, active, disabled, loading, error.
   - A short usage note for each.
7. **Screens:** every to-be page at 375 and 1440, built from page 6 components with real
   fixture content (no lorem ipsum).
   - Core states get full frames.
   - Edge states go into labelled State Matrix frames per flow, unless the layout changes
     materially. Edge states: empty, loading, error, offline, expired, wrong PIN, huge
     batch, no-preview file, touch select mode.
8. **Behaviour specs:** for each screen, every control → API endpoint (from `docs/API.md`)
   → loading behaviour → failure and retry → keyboard and focus map → exact microcopy.

**Quality loop**, after every page:

1. Capture with `figma_capture_screenshot`.
2. Check for:
   - clipped or overlapping text
   - unbound hard-coded colours
   - hug-vs-fill mistakes
   - contrast failures
3. Fix, at most 3 iterations.
4. Run `design:design-critique` and `figma-console:accessibility-review`, plus Impeccable if
   installed.
5. On Screens, run `figma-console:grade-generation`.

The page passes only with zero contrast failures, zero clipped text and zero unbound
colours.

**STOP gates:**

- **STOP 1:** after pages 1–4 and the direction.
- **STOP 2:** after pages 5–6.
- **STOP 3:** after pages 7–8, with agy reviewing the exported screenshots first.

## 7. Skills by step (load each one only when its step starts)

| Step | Use |
| --- | --- |
| §2 observe | `anthropic-skills:built-in-browser`, `rea` MCP (runtime only) |
| Phase A | Notion MCP, `design:ux-copy` (copy rows), `design:user-research` / `product-management:synthesize-research` (structuring), `security-audit` only for rows tagged as security |
| Phase N | `WebSearch`, built-in browser for the registry searches |
| Phase B | `product-management:write-spec`, `figma:figma-generate-diagram` (when mirroring into Figma) |
| Phase C foundations / components | `figma:figma-use`, `figma:figma-generate-library`, `figma-console:design-tokens-sync`, `design:design-system`, Refactoring UI, Emil Kowalski motion |
| Phase C screens | `figma-console:generate-with-design-system`, `figma:figma-generate-design`; `design-taste-frontend` and `minimalist-ui` as **restraint guidance only** (ignore their React/HTML output instructions; the target is Figma) |
| Phase C review | `design:design-critique`, `design:accessibility-review`, `figma-console:grade-generation`, Impeccable, Vercel Web Interface Guidelines |
| End | `verify-and-stop`, `handover` |

Before depending on a skill, check that it exists (the skill list, or `ListSkills`).
Inspiration sources in Notion's Resources database (Mobbin, Refero, Dark.Design,
userinterface.wiki, Laws of UX) may be consulted **only** to settle a specific pattern
question, not browsed.

## 8. Second opinions

- **`advisor` tool:** call it before each phase, and before declaring done.
- **agy (Antigravity CLI, Gemini 4 Hydrogen):** use it at the end of Phases A, B and C, and
  only on exported local files. It cannot see Notion or Figma.
  - Write `_discovery/phase-<x>-review-bundle.md` (summary plus screenshot paths).
  - Run it from PowerShell, or from Bash with `/cygdrive/c/...` paths, because Git Bash
    `cd` fails here:

    ```
    agy -p "Critique these exact files for gaps, contradictions, missing user states and usability flaws: <absolute paths>. Critique only: do not plan, explore other files, or edit anything." --mode plan --add-dir <every folder it must read> --json-schema '{"type":"object","properties":{"findings":{"type":"array","items":{"type":"object","properties":{"where":{"type":"string"},"problem":{"type":"string"},"fix":{"type":"string"}},"required":["where","problem","fix"]}}},"required":["findings"]}' --output-format json --print-timeout 400s
    ```

  - Read the `findings` critically. Fix the real ones and note any you reject, with the
    reason. Never paste agy's output into a deliverable.
- **Gemini Neon** (AI Studio in the user's Chrome, `claude-in-chrome`): use it at most
  twice, for the hardest judgement calls (the IA direction, the visual direction). Give it
  the exported bundle text and one precise question. Never give it secrets.

## 9. Style, cleanup and handover

- **Chat:** caveman ultra for status updates. At every STOP gate and decision, write clear,
  complete English with exact counts, `W-*` / `file:line` citations, and the `code-only`
  gaps.
- **Everything written into Notion, Figma or `docs/v3/`** is in normal, clear English.
- Keep the task list current. Report numbers, not adjectives.

**Before declaring done:**

1. The production test drop is gone (verify it).
2. `git status` shows no changes outside `docs/v3/`.
3. Every Figma write went to the target file only.
4. `docs/v3/NEXT-SESSION.md` contains:
   - the Notion database URL and row count
   - the Figma file URL and page list
   - the token and component naming conventions
   - the chosen name and its screening evidence
   - the remaining unknowns
   - a self-contained prompt for the design-to-code session, which follows the repo rules:
     branch → PR → merge, `npm test` green, `docs/API.md` and `docs/CHANGELOG.md` updated,
     production probed after merge, and never `npm run deploy`.
