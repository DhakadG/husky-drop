# Arukura motion spec (direction A2)

**Base rule.** Elements that enter use ease-out `cubic-bezier(0.22, 1, 0.36, 1)` over
150–250 ms. Exits are faster than entrances, about 70 % of the enter time. Only `transform`
and `opacity` animate. When Reduce Motion is on, every movement below becomes a 150 ms fade
in and a 110 ms fade out. Nothing snaps to 0 ms, except focus rings for mouse clicks.

Springs are written as stiffness / damping, mass 1. On the web, use a spring library or the
CSS `linear()` easing generated from the same values.

| # | Motion | Where in Arukura | Timing | Reduce Motion |
|---|---|---|---|---|
| 1 | Shared element | Gallery tile grows into the viewer and shrinks back to the same tile | Spring 340 / 30, about 260 ms in, 190 ms out | Crossfade 150 ms |
| 2 | Spring | 375 px View sheet, theme switch, admin drawer | Toggles 420 / 32; sheets 300 / 30 | Fade |
| 3 | Morph | Drop zone compacts into a 56 px "Add more" strip once files are queued; "Copy link" becomes "Copied" | 200 ms in / 150 ms out | Colour and opacity swap, 120 ms |
| 4 | Stagger | Gallery rows on folder open; new rows in the drop list; admin tables on load | 220 ms per item, 35 → 25 ms steps, at most 240 ms in total | One shared 150 ms fade |
| 5 | Layout (FLIP) | Failed rows move to the top; finished rows collapse into "28 finished"; tile size S/M/L | 240 ms (200 ms on reflow) | Instant reorder plus fade |
| 6 | Rolling numbers | "12 of 40", percentages, selection count, admin totals | 220 ms per change, at most one roll per 180 ms | Text swap with a 120 ms fade |
| 7 | Exit faster than enter | Menus, popovers, toasts 200 → 140 ms; dialogs and sheets 240 → 180 ms | as listed | 110 ms fade |
| 8 | Reduce Motion | Everywhere | 150 ms in / 110 ms out | — |
| 9 | Press feedback | Buttons, folder cards, photo tiles | scale 0.97 in 120 ms, back in 160 ms; none on keyboard activation | Colour change only |
| 10 | Sheet detents | 375 px View sheet, drawers, viewer pull-to-close | Spring 300 / 30; dismiss after 96 px of drag or a fast flick | Tap toggles between detents |
| 11 | Rubber-banding | Sheet past its top stop; viewer edges | Drag offset damped as d / (1 + 0.004·\|d\|); spring back | Hard stop at the edge |
| 12 | Hover lift | Desktop photo tiles and folder cards | 180 ms, after the pointer has rested 150 ms; tiles lift 2 px with a slightly deeper shadow | Shadow only |
| 13 | Progress | Drop transfer bar and per-row slivers; admin live bars | 220 ms per update; turns green over 280 ms on completion, then collapses | Direct update |
| 14 | Toast with undo | "3 files failed · Retry"; admin Pause and Archive | 240 ms in / 160 ms out; 5 s countdown that pauses on hover or focus | Fade |
| 15 | Skeleton to content | Gallery, admin tables | Skeleton only after 250 ms, then a 180 ms crossfade to content | Static skeleton |
| 16 | Header compaction | Gallery sticky bar becomes translucent over photos | Tied to the first 56 px of scroll | Snaps at 48 px |
| 17 | Focus ring | Every control | 120 ms in / 80 ms out on keyboard focus only | Instant |
| 18 | Drag to select | Gallery multi-select (long-press 420 ms on touch) | Selected tile shrinks to 0.94 on spring 440 / 32; the list scrolls at the edges | 2 px teal ring, no scale |
| 19 | Viewer swipe | Viewer slides and filmstrip | 240 ms snap with momentum; filmstrip centres the active item | 120 ms crossfade |
| 20 | Origin-aware menus | View, Download and row "…" menus | Grows from the trigger corner from scale 0.96, 180 ms in / 130 ms out | 120 ms fade |

**Figma.** Prototype items 1, 3, 5 and 10 with Smart Animate, using the spring presets above.
Every other row is specified here and on page 08.

**Web:**

| Motion | Built with |
|---|---|
| Shared element | View Transitions API |
| Layout | FLIP |
| Rolling numbers | Web Animations API |
| Everything else | CSS transitions, behind `prefers-reduced-motion` |
