# v3 audit — UI and UX: de-AI-ify the whole app

The goal: the app should look like a careful person designed it for the
people who use it — a relative sending holiday videos, a friend browsing an
album, the owner running it — not like a generated SaaS template.

What was looked at: the production landing page, closed-drop and
closed-share states, and admin sign-in (2026-11-18); the gallery and viewer
on the fixture server at desktop and 375 px; the drop page from source and
`docs/assets/readme/drop-page.png`; `style.css` (8,824 lines), `drop.css`,
`drop-side.css` and every HTML page.

---

## 1. First, a product decision

Everything below depends on one choice, so make it first:

- **A personal tool** (today's reality: one owner, guests arrive by link).
  The public pages exist to make guests trust a link and finish a task. No
  marketing, no "Create a drop link" button for strangers, no feature grid.
  The landing page becomes: whose drop this is, what to do if you were sent
  a link, and a quiet link to the admin.
- **A product for other people.** Then the landing page needs real
  positioning, pricing or a self-host guide, and multi-tenant auth — a much
  bigger v3.

This report assumes **personal tool**. Every recommendation still holds for
the product path; the landing page section would be rewritten.

---

## 2. Inventory: what reads as AI-generated today

Each item is something observed in the running app or the stylesheet. They
are all individually "fine"; together they are the template.

| Pattern | Where | Count / evidence |
| --- | --- | --- |
| Blue→cyan gradient on brand, buttons, headline text, borders | `--grad`, `--grad-text`, `--grad-logo`, `.grad-border`, primary `.btn` | 49 `linear-gradient` + 6 `radial-gradient` in `style.css`, 17 more in `drop.css` |
| Gradient headline words | landing: "…files, **straight into your Drive.**" | `.grad-text` |
| Floating blurred colour blobs behind every page | `.bg-fx` on index, admin, drop | 34 `filter: blur`, 28 `backdrop-filter` |
| Glassmorphism cards (white 62 % + blur + inner highlight) | `--glass`, `--shadow-card` (inset white line) | every panel |
| Tilted floating "product mock" card with glow | landing hero | `.hero-v3-visual`, `.hero-v3-glow` |
| Mono uppercase eyebrow above every heading | "SELF-HOSTED · YOUR DRIVE, YOUR RULES", "SHARED WITH YOU", "EXPIRED", "inbound collections", "right now" | 30 `text-transform: uppercase`, 64 `letter-spacing`, 128 mono references |
| Eyebrow → huge heavy title → grey subtitle, on every screen | admin panes, gates, gallery header | Unbounded at 700–800 weight |
| Icon in a tinted rounded square before every heading/feature | landing steps & features, gates, admin sign-in | `.icon-tile`, `.glass-tile` |
| "Three steps" numbered cards + four-up feature row with icons | landing | `.steps-v3`, `.strip-v3` |
| Pill chips for everything (stats, filters, status, facts) | gallery stats "5 files · 1 folder · 87.1 KB · 3 videos", status pill "secure drop", mono filter pills | 286 `border-radius` declarations |
| Status pill in the top bar ("secure drop", "link closed", "shared folder") | every guest page | `.status-pill` |
| Check-mark mono feature list | "✓ resumable uploads ✓ no size limits ✓ zero storage cost" | `.hero-v3-checks` |
| Marketing triads and slogans | "No accounts, no apps, no WhatsApp crunch", "Three steps, zero friction", "Fast by design", "Private by default", "built for friends, not customers" | copy |
| Custom cursor follower with labels | gallery: dot + lagging ring saying "view / play / open / scrub" | `share-fx.js` |
| Bouncy easing | `elastic.out`, `back.out(2.4)` pops and shakes | GSAP in `share-fx.js` |
| Skeleton shimmer on everything, including things that answer instantly | admin stat cards, lists, gallery | `skeleton.js` + inline skeletons in HTML |
| Toast for every event | drop page: added, resuming, live connected, offline, online, done | `toast()` ×3 implementations |
| Gimmick metaphor for a serious task | drop page as a basketball court with a physics net | ~2,200 lines |
| Stock generated mark | white droplet on blue→cyan squircle | `logo-mark.svg`, favicon |
| Display font chosen for "personality" | Unbounded (wide, geometric, very heavy) for every heading | 3 font families, 11 weights |
| Hundreds of one-off colours | 494 `rgba()` + 165 hex literals vs ~15 tokens | no real token system |

And the things that make it feel unfinished rather than generated:

- **Contrast fails WCAG AA** for most secondary text. On the page background
  `#eaf0f9`: `--muted` 3.7:1, `--faint` 2.1:1, accent-as-text 3.9:1, and the
  status colours used as text (green 2.4:1, red 3.0:1, amber 2.4:1). AA needs
  4.5:1 for body text.
- **Only 8 `:focus-visible` rules** in 8,824 lines; most controls have no
  visible keyboard focus. No dark mode (no `prefers-color-scheme` at all) —
  for a photo gallery, a dark surface is the expected default.
- **Copy that contradicts the code**: admin sign-in promises a 30-day
  session (it is 7), the landing says "encrypted", "zero storage cost",
  "self-hosted" (see 02 §Static pages).
- **Inconsistent layouts for the same state**: the closed-drop card is
  centred, the closed-share card is left-aligned, with the badge and icon
  floating in different places.
- **Cramped on phones**: at 375 px a gallery toolbar select pokes past its
  card's edge, and "Hover zoom" is offered on touch screens.

---

## 3. The v3 design language

Principles, in priority order:

1. **The content is the design.** Photos, file names, counts and progress
   carry the page. Chrome is quiet, neutral and small.
2. **One accent, used for one thing:** the primary action and keyboard
   focus. Status uses status colours; nothing else is coloured.
3. **Flat surfaces, real borders.** Elevation only for things that float
   (menus, dialogs, the viewer chrome).
4. **Say it plainly.** Sentence case, specific numbers, no slogans, no
   eyebrows, no "zero friction".
5. **Motion explains, never decorates.** 120–200 ms, ease-out, opacity and
   small translations; progress bars move linearly; no bounce, no elastic,
   no parallax, no cursor effects.

### 3.1 Tokens (replace the whole `:root` block)

```css
:root {
  /* type */
  --font: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  --font-mono: ui-monospace, "SF Mono", "Cascadia Mono", Menlo, monospace;
  --text-xs: 12px; --text-sm: 13px; --text-md: 15px; --text-lg: 18px;
  --text-xl: 22px; --text-2xl: 28px;
  --weight-regular: 400; --weight-medium: 500; --weight-semibold: 600;

  /* neutrals (light) — every text pair below passes 4.5:1 */
  --bg: #f7f7f8;        --surface: #ffffff;   --surface-2: #f1f1f3;
  --border: #e3e3e8;    --border-strong: #cfcfd6;
  --text: #17171c;      --text-2: #4a4a55;    --text-3: #63636f;

  /* one accent */
  --accent: #2456d6;    --accent-hover: #1c47b6;  --accent-text: #ffffff;
  --focus: 0 0 0 2px var(--surface), 0 0 0 4px var(--accent);

  /* status (text-safe variants) */
  --ok: #157347;  --warn: #8a5a00;  --err: #b42318;
  --ok-bg: #e9f6ef; --warn-bg: #fdf4e3; --err-bg: #fdecea;

  /* shape */
  --radius-sm: 4px; --radius: 8px; --radius-lg: 12px;
  --shadow-overlay: 0 8px 24px rgb(0 0 0 / 0.12), 0 1px 2px rgb(0 0 0 / 0.08);
  --space: 4px; /* use multiples: 8, 12, 16, 24, 32, 48 */

  --ease: cubic-bezier(0.2, 0, 0, 1);
  --fast: 120ms; --base: 180ms;
}
@media (prefers-color-scheme: dark) {
  :root {
    --bg: #0f0f12; --surface: #17171b; --surface-2: #1f1f24;
    --border: #2a2a31; --border-strong: #3a3a43;
    --text: #ececf1; --text-2: #b4b4bf; --text-3: #8e8e9a;
    --accent: #6d8dff; --accent-hover: #86a1ff; --accent-text: #0b0b0e;
    --ok: #4cc38a; --warn: #e2b34c; --err: #ff6b5f;
    --ok-bg: #12261c; --warn-bg: #2a2110; --err-bg: #2c1513;
  }
}
```

- **System font stack.** Zero bytes, native rendering, no Google request, no
  trend. If the owner wants one branded face, use it only for the wordmark.
  `font-variant-numeric: tabular-nums` on every number that changes (sizes,
  counts, timers, progress).
- **Mono only for data**: file sizes in admin tables, ids, log lines. Never
  for labels or buttons.
- Headings at **600**, not 800. The largest heading on a functional page is
  `--text-2xl` (28 px). Display sizes are for marketing pages, and there are
  none.
- **Per-link theming** (accent colour, background image, logo) stays, but the
  accent is checked for contrast on save and the background image is shown as
  a header band, not behind the whole page.

### 3.2 Components (one implementation each)

| Component | Spec |
| --- | --- |
| Button | 36 px high (44 px on touch), `--radius`, solid `--accent` for primary, `--surface` + `--border` for secondary, text-only for tertiary. No gradients, no shadows, no icons unless the icon *is* the label. |
| Input | 36/44 px, `--border`, focus ring `--focus`. Label above, help text below, error text in `--err`. |
| Card / panel | `--surface`, 1 px `--border`, `--radius-lg`, no shadow. |
| Table | The default for lists in admin: sticky header, 40 px rows, right-aligned numbers, row hover `--surface-2`, actions in a trailing "…" menu. |
| Progress | 4 px bar, `--accent` fill, linear transition; label beside it: "12 of 40 · 1.2 of 3.4 GB · about 6 min left". |
| Badge | Only for status: `ok / warn / err / neutral`, 12 px text on the `*-bg` colour. Not for facts. |
| Toast | Only for background events that need attention ("3 files failed — Retry"). Max one visible. |
| Dialog | Native `<dialog>`, replaces every `alert/prompt/confirm`. |
| Menu | Popover with the "…" trigger; rare and destructive actions live here. |
| Empty state | One sentence and, if there is one, one action. No illustration, no icon tile. |
| Skeleton | Only where a wait is expected (>300 ms typical) and the layout is known; never for a list that comes from cache. |

### 3.3 What to delete outright

`.bg-fx`, `.grad-text`, `.grad-border`, `.glass-*`, `--grad*`,
`--shadow-card` inset highlights, `.icon-tile` before headings, every
`.eyebrow`, `.status-pill` in guest top bars, `.hero-v3*`, `.steps-v3`,
`.strip-v3`, `share-fx.js` (cursor + GSAP), the court (unless kept as an
opt-in, see 02), the gradient logo squircle.

### 3.4 Copy rules

- Sentence case everywhere. No ALL-CAPS labels.
- No slogans, triads or "X, not Y" constructions. Say what happens:
  "Files go straight to {owner}'s Google Drive at full quality." —
  one sentence, then the task.
- Numbers over adjectives: "Up to 5 TB per file", not "no size limits".
- Errors: what happened + what to do, no codes in the main line.
  "This file didn't finish uploading. Retry" — code in a details toggle.
- Never describe the owner's internals to guests (streaming copies, admin
  dashboards, lanes, logs).
- Use the owner's name when known ("{owner} is collecting photos for
  Jibhi & Koksar"); fall back to the link title.

---

## 4. Page by page

### 4.1 Landing (`/`)

Personal-tool version, one screen, no scrolling sections:

- Wordmark, small. Then: "This is {owner}'s file drop. If someone sent you
  a link, open it from your message — it starts with
  dropbox.losthusky.qzz.io/d/ or /s/."
- A text link "Owner sign-in" in the footer, plus Privacy and Terms.
- No hero mock-up, no features, no gradient. ~40 lines of HTML.

### 4.2 Gates and closed states (drop and share)

One shared template (`lib/gate.js`), centred card, max 400 px:

- Title in plain weight: "This link has expired." / "Enter the code to
  continue." / "Sign in with Google to continue."
- One sentence of context ("Ask {owner} for a new link.").
- One primary action; secondary as a text link.
- No eyebrow badge, no icon tile, no 64 px headline, no "Back to
  losthusky/drop" (guests did not come from there).

### 4.3 Drop page (`/d/:slug`)

Single column, max 680 px, works identically on phone and desktop:

1. **Header**: link logo (if set), title, one line "{owner} is collecting
   photos and videos. Full quality, straight to Google Drive." Expiry and
   size limit as plain text below in `--text-3`.
2. **Your name** field (prefilled from Google or last visit). Not required
   before choosing files; required before the first upload starts, with the
   field highlighted inline if empty.
3. **Drop zone**: dashed `--border-strong`, 160 px tall, "Drag photos and
   videos here, or **choose files** · choose a folder". On phones it is just
   two buttons.
4. **Transfer summary** (appears once files are added): one line
   "12 of 40 files · 1.2 of 3.4 GB · about 6 min left", one progress bar,
   Pause / Cancel as text buttons.
5. **File list**: a table — name (middle-truncated), size, status
   ("Uploading 64 %", "Done", "Already sent", "Failed — Retry"). Failed and
   in-progress rows first, finished ones collapse into "28 finished" with a
   toggle. Virtualised past ~200 rows.
6. **Done state**: replaces the summary: "All 40 files are in {owner}'s
   Drive. You can close this page." and "Send more".
7. Footer: Privacy · Report a problem (with a text box).

No canvas, no bench, no scoreboard, no Drive box, no toasts for routine
events. The engine (`drop-queue.js`, resume, ETA, folder walking) is reused
as-is behind the new view.

### 4.4 Gallery (`/s/:slug`)

- **Dark surface by default** (`color-scheme: dark` on this page only), with
  a light toggle; photos look better on dark, and every photo app does it.
- **Header**: title, one line of facts in plain text ("214 photos · 18 videos ·
  6.1 GB · updated 2 days ago"), then actions on the right: **Download all**
  (shows size; ZIP limits explained in its menu), **Select**.
- **Toolbar** (one row, collapses into a "View" menu on phones): Sort
  (newest, oldest, name, size), Show (all, photos, videos), Size (S/M/L).
  Hover zoom, download format and density slider move into "View".
- **Folders**: rows (or 2-up cards) with a cover thumbnail, full name, counts
  and last change. No hover card.
- **Grid**: keep the justified layout (it is good). 2 px gaps, no rounded
  tile corners beyond 2 px, no hover scale. Hover shows name + size bottom-left
  and a select circle top-left; videos show duration bottom-right.
- **Viewer**: black background; top bar with ✕, file name, then Info,
  Download, "…" (rotate, slideshow settings, keyboard shortcuts). Filmstrip
  as a CSS scroll-snap row, hidden by default on phones. Info panel without
  GPS unless the owner enabled it.
- No custom cursor, no GSAP, no shake animation on a wrong PIN (show the
  error text).

### 4.5 Admin (`/admin`)

- **Navigation** (5 items, real links): Home, Drops, Shares, People, System.
  "New drop" and "New share" are buttons in the Drops/Shares headers, not
  nav items.
- **Home**: live transfers (if any) at the top as a compact table; then
  "Last 30 days" chart with axes and hover values; then recent activity as a
  plain list. Five stat cards become one row of four numbers with labels.
- **Drops / Shares**: tables, not cards. Columns: Name, Status, Files,
  Size, Last activity, Expires; actions: Copy link, Open, and a "…" menu
  (Edit, Pause, QR code, Archive, Delete). Click a row → detail page with
  tabs (Uploads, Sessions, Settings).
- **Forms** (create/edit): one column, grouped sections (Basics, Access,
  Limits, Appearance, Notifications) with Appearance and Limits collapsed by
  default; presets instead of raw chunk-size and concurrency fields.
- **System**: sub-tabs Pipelines (one table of jobs across share-index, image
  previews, video previews, thumbnails, archive), Image archive, Log.
- **Sign-in**: centred small card: "Sign in with Google" primary; "Use admin
  token" as a disclosure. Correct session length in the copy.
- Density: 13–14 px body, 40 px rows; numbers tabular; mono only in tables.

---

## 5. Accessibility baseline (part of "professional")

- Text contrast ≥ 4.5:1 (the token set above is chosen for it); check every
  link theme accent on save.
- Visible `:focus-visible` on every interactive element (`--focus`).
- Real `<a>` for navigation, `<button>` for actions, no nested interactive
  controls (the drop "board" today).
- Touch targets ≥ 44 px on coarse pointers.
- `prefers-reduced-motion` respected globally with one rule.
- Live regions only for summary changes ("12 of 40 uploaded"), not every
  row.
- Test with keyboard only and with VoiceOver/TalkBack on the drop page — it
  is the page strangers use.

---

## 6. How to roll it out without breaking things

1. **Tokens first** (one PR): add the new tokens beside the old ones, map
   old names to new values (`--ink` → `--text`, etc.), delete `.bg-fx`,
   gradients, glass. The whole app changes look in one step with no
   structural change. Delete `ui-v3-test.mjs`'s style assertions in the same
   PR (03 §Tests #3).
2. **Split the stylesheet** per page: `base.css` (tokens, reset, components),
   `drop.css`, `gallery.css`, `viewer.css`, `admin.css`. Each page loads
   base + its own.
3. **Guest pages**: gates → drop page → gallery → viewer, one PR each,
   each with a Playwright check at 375 px and 1280 px.
4. **Admin**: navigation and tables, then forms, then System.
5. **Landing, privacy, terms** last; they are quick.
6. Regenerate README screenshots from the fixture server at the end.
