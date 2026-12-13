# Phase A wiki — external critique (2026-12-12)

A second model reviewed the wiki for errors. Its input was a copy of `phase-a-rows.json` (the same data as the Notion database), the Phase A summary and spec, `docs/v3/*.md`, `src/` and `public/`. It had no secrets and no network access. It reported 49 findings and 7 gaps, and it said it checked 280 rows. Its raw output is not part of this repository.

I checked 7 of its claims against the code. The results:

| Claim | Result | Evidence |
| --- | --- | --- |
| W-412 is wrong: blocked browser storage does not stop the drop page | **Confirmed.** `public/public.js` loads before `drop.js` and replaces `localStorage` and `sessionStorage` with a safe wrapper. The summary also gives a wrong path (`src/drop-state.js`; the file is `public/drop-state.js`). | `public/public.js:10-44`, `public/drop.html:155` |
| W-037 is wrong: theme URLs are validated | **Confirmed.** The server keeps only `https:` URLs for the logo, background and CTA. | `src/util.js:89-98`, `src/util.js:353-362` |
| W-314 repro is wrong: a second job queues and does not fail | **Confirmed.** | `src/images-run.js:23`, `src/images-run.js:45-50` |
| W-047 is wrong: finished rows do not fade | **Confirmed.** `leaving` is filled but no render code reads it. | `public/drop-state.js:58`, `public/drop-queue.js:93-95` |
| W-386 understates the problem: `/api/complete` also skips the link-state check | **Confirmed.** `logComplete` checks the viewer, but it does not call `linkState`. | `src/drop-api.js:378-408` |
| Gap: the ban check does not cover the upload, progress, complete and track endpoints | **Confirmed.** The ban check covers only the routes in one regular expression. | `src/worker.js:210` |
| Gap: single-file download skips the PIN check | **Partly true.** `shareDownload` does not call `gatePin`, but the download token is issued only after the PIN check. The risk is a forwarded token, not a direct bypass. | `src/share-media.js:253-260` |

## Not checked yet

42 findings and 5 gaps are not checked. Their topics:
- duplicate rows that must merge;
- severity changes;
- schema errors, for example "missing" rows with the verdict "change" in place of "new";
- the claim that no friendliness check passes (the summary says 2 pass);
- gaps: the orphan sweep deletes active video thumbnails; Google Docs files stop ZIP downloads; viewers are tracked on open shares; expired shares stay in the active list; there is no same-origin check on guest routes.

## Effect on the Phase A deliverables

On 2026-12-12 the owner approved a sync. These changes are done:
- W-412, W-037, W-314, W-047 and W-386 are corrected in `phase-a-rows.json` (script `tools/patch-critique.mjs`) and in Notion.
- W-412 severity is medium (it was high). Severity counts are now blocker 7, high 48, medium 170, low 197. A Notion read-back shows the same counts.
- Top 15 item 8 no longer lists W-412.
- The ban-check gap and the 42 unchecked findings have no row yet.
