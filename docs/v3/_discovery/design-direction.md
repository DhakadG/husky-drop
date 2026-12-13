# Arukura design direction (Phase C gate)

Status: **Direction A (Kura) chosen 2026-12-13, then revised the same day after the owner's review (A2):** the gallery moves from dark to the same warm paper (`#F8F6F2`, subtle grain) as drop and admin; one sans family, Figtree (OFL), replaces the Newsreader serif; the accent becomes mineral teal `#135861` (dark `#58BAC4`) instead of indigo; motion follows a spring and shared-element spec. Verified tokens: `design-tokens-a2.json` (supersedes `design-tokens-a.json`). The "Fixed in every direction" polarity rule below is superseded for the gallery.


## Fixed in every direction

These come from `04-ui-ux.md` §3 and the approved Phase B. The directions do not vary them.

- **Polarity:**
  - The guest gallery is dark by default, with a light toggle, because photos read best on
    a neutral dark surface (W-110).
  - The guest drop page follows the system theme, light first. It is a form people fill in,
    often outdoors on a phone (W-075).
  - Admin has light and dark modes and follows the system (W-209).
- **Photo-first restraint:** neutral surfaces, 1 px hairline borders, no decorative chrome.
  Photos are never tinted, framed or rounded beyond 2 px.
- **One accent,** used for the primary action and keyboard focus only. Status has its own
  text-safe colours.
- **Contrast:** WCAG 2.2 AA. Body text 4.5:1; UI parts and large text 3:1. Scrims are
  checked over both light and dark photos.
- **Motion:** 120–200 ms, ease-out, opacity plus at most 8 px of translation. Progress
  moves linearly. `prefers-reduced-motion` removes the translation. No bounce, parallax or
  cursor effects (W-138, W-166).
- **Banned:** gradient blobs, glass, eyebrow labels, icon-tile grids, emoji as UI, custom
  cursors, bouncy motion, decorative mono pills (`04-ui-ux.md` §2; W-008, W-082, W-149).
- **One name everywhere:** Arukura. It replaces three product names (W-010).

## Direction A: Kura (the storehouse)

**North star:** a quiet storehouse. Warm paper for the parts you fill in, neutral
darkness for the photos.

| Aspect | Choice | Why |
|---|---|---|
| Surfaces | Warm off-white `#F6F4EF` and white cards on drop and admin. Neutral near-black `#0E0E10` in the gallery, never warm | Warmth tells guests this is a person's link, not a SaaS (D1). The gallery stays neutral so photo colour is true |
| Accent | Indigo `#2B4C7E` (ai-iro) | Ties to the Japanese name, and sits far from any photo-tone accent |
| Type | Titles in **Newsreader** (self-hosted, 2 weights); UI text in system sans; tabular numbers | A serif title gives the owner's line a voice (W-034). UI text stays system for speed |
| Density | Drop: roomy (16 px body, 56 px rows). Admin: 14 px, 40 px rows | The guest does one thing; the owner scans many |
| Signature | The owner's line ("Lena is collecting photos") set in the serif, top left of every guest screen | Answers "whose is this" first (Phase B four-question rule) |

## Direction B: Darkroom (neutral precision)

**North star:** the photos are the only colour on the screen.

| Aspect | Choice | Why |
|---|---|---|
| Surfaces | Cool neutral greys from the `04-ui-ux.md` token set (`#F7F7F8` / `#0F0F12`) on every surface | Already specified and contrast-checked; lowest risk to build |
| Accent | Blue `#2456D6` | Familiar "do this" colour; matches the current brand blue, so returning guests feel continuity |
| Type | System sans only, three weights; mono for sizes and IDs in admin tables | No web-font download, so slow phones render text at once |
| Density | Uniform: 15 px body everywhere, 40 px rows | One rhythm across drop, gallery and admin |
| Signature | None by design: no ornament anywhere, only the content | Maximum restraint, minimum identity |

## Direction C: Ledger (the archive manifest)

**North star:** every transfer is a record, and the page reads like a clean receipt.

| Aspect | Choice | Why |
|---|---|---|
| Surfaces | Pure white and true black, no greys between card and page; hard 1 px rules divide everything | Strong structure for big batches (W-047, file table) |
| Accent | Near-black for actions. Amber `#B26A00` only for state that needs attention | Status, not brand, carries the colour; failures are impossible to miss (W-048) |
| Type | **IBM Plex Sans** + **Plex Mono** (self-hosted) for counts, sizes and times | Numbers line up; the receipt feel suits "what arrived and what did not" (Phase B DROP.done) |
| Density | Dense everywhere: 13–14 px, 32 px rows | Fits the most rows on screen for 1,000-file batches and long logs |
| Signature | The drop receipt and admin tables look like a printed manifest, with ruled lines and totals | Distinct and useful, but colder for a guest sending family photos |

## Recommendation

**A, Kura.** It is the only direction where the brand comes from the name and serves a
need. The warm surfaces and the serif owner line answer "whose is this" on every guest
screen. The gallery stays neutral dark, so photos are untouched.

- **B** is the safe fallback: already specified, fastest to build, but anonymous.
- **C** is best for heavy admin use, but too cold for the guest who is sending photos.

Mixes that also work: **A's guest pages with B's admin**, or **A with C's mono numbers in
admin tables**.

**Thumbnail rule (2026-12-13, after the page 07 review):** grid photos keep 2 px corners. Small thumbnails, 56 px or less (file rows, folder cards, avatars in admin lists), use 4 px.
