# Phase A row spec (shared by all row-drafting agents)

Repo: `C:\Users\lost_husky\Downloads\Programs\VS Code Works\husky-drop`.
Discovery folder: `docs/v3/_discovery/` (written D below).

You draft rows for a Notion "feature wiki" of the current app, for a UI
redesign. Read-only on the repo: change nothing except your own output file
`D/rows/<your-file>.json`.

## Inputs

- `D/inventory.md`: decisions, runtime observations O1–O26 and the screenshot list.
- `D/raw/agent*.md`: code inventories with `file:line` evidence.
- `D/raw/agent2-findings.md`: the v3 finding index (B:/F:/T:/U:/H IDs).
- `D/screenshots/`: file names only (they encode area, state and viewport).
- Source files in `src/` and `public/`, when you need to confirm something.

## One row = one user-visible capability, section, control, flow, endpoint, job or e-mail

Go by role journey, then page, then section, then control. Do not write one
coarse row per file. Merge near-identical controls only when they behave
identically (e.g. "Copy link" on drop and share cards stays two rows because
they live in different areas).

## Output: a JSON array of row objects, exactly these keys

```json
{
  "feature": "short name, e.g. 'Viewer: Back button closes viewer'",
  "area": "<one Area value>",
  "role": ["<one or more Role values>"],
  "kind": "<one Kind value>",
  "what": "plain English, inputs -> outputs",
  "status": "<Status>",
  "verdict": "<Verdict>",
  "good": "what must survive, or exactly 'None'",
  "lacks": "self-contained plain English; never 'see H7'; '' if nothing",
  "observed": "<Observed via>",
  "evidence": "file:line refs, endpoints like 'POST /api/session', screenshot file names, O-numbers",
  "v3refs": "comma-separated IDs from agent2-findings, e.g. 'H8, B:share-media#1, U:§4.4', or 'none'",
  "severity": "<Severity>",
  "repro": "exact steps, ONLY for status=buggy rows whose bug is NOT already in v3refs; else ''",
  "need": "the user need served, ONLY for status missing or should-exist; else ''",
  "checks": ["friendliness check IDs this row answers, e.g. 'UP-3'; [] if none"]
}
```

## Allowed values (copy exactly; Area values use an EN DASH "–", not a hyphen)

- **area:** Landing, Legal, Drop – gate, Drop – upload, Drop – done, Share – gate, Share – gallery, Share – viewer, Share – download, Admin – overview, Admin – drops, Admin – shares, Admin – live, Admin – people/activity, Admin – pipelines/previews/images, Admin – logs, E-mail, Background jobs
  - Put admin sign-in and the nav shell under "Admin – overview".
  - Put pure server endpoints with no UI (auth, runner, websocket, transcoder callbacks, cron) under "Background jobs", with role System.
- **role:** Guest uploader, Guest viewer, Admin, System
- **kind:** page, section, component, control, flow, endpoint, job, e-mail
- **status:** works, buggy, confusing, missing, should-exist
- **verdict:** keep, change, cut, new
- **observed:** live+code, fixture+code, code-only
  - Use live+code only if that exact control or state appears in a production screenshot or an O-row.
  - Use fixture+code only if it appears in a `share-*` fixture screenshot.
  - Use code-only otherwise.
- **severity:** blocker, high, medium, low

## Rubric

- **Status**
  - **works:** does what it should.
  - **buggy:** wrong behaviour.
  - **confusing:** works, but users misread it.
  - **missing:** a part of an existing flow is absent.
  - **should-exist:** a new capability the redesign needs.
- **Verdict**
  - **keep:** survives as is in v3.
  - **change:** survives, redesigned.
  - **cut:** removed (court animation, fingerprinting, Clarity, decorative fx, per D1/D2/D3/D5).
  - **new:** only for missing or should-exist rows.
- **Severity**
  - **blocker:** data loss, security or privacy exposure, or a guest cannot complete the task.
  - **high:** the task is often failed or misread, or an error is invisible.
  - **medium:** friction or inconsistency.
  - **low:** polish.
- **Good:** what must survive. If nothing does, write exactly "None". Never invent praise.
- **Lacks:** self-contained plain English a designer understands without other docs.
- **Before marking any row buggy with severity blocker or high, open its `file:line` and confirm it.** If you cannot confirm it, downgrade the status to confusing, or drop the row.
- Decisions: D1 personal tool; D2 the court is retired, the default is a list-first uploader; D3 fingerprinting, LLM stitching and Clarity are removed; D4 redirect shares are deprecated; D5 the image `replace` mode is removed; D6 KV moves to D1; D8 Workflows.

## Friendliness checks (row `checks` uses these IDs)

Every check ID that belongs to your areas must be answered by at least one row.
If the current app falls short, add a missing or should-exist row.

| ID | Check |
| --- | --- |
| UP-1 | Uploader sees who asked for the files |
| UP-2 | what is allowed + limits |
| UP-3 | per-file progress with retry |
| UP-4 | honest ETA |
| UP-5 | clear completion receipt |
| UP-6 | what happens if the tab closes |
| GA-1 | Gallery above the fold: whose share |
| GA-2 | title |
| GA-3 | item count + total size |
| GA-4 | expiry |
| GA-5 | primary "Download all" |
| GA-6 | zero internal jargon (IDs, KV keys, HTTP codes) |
| GF-1 | PIN screen says why it is locked |
| GF-2 | wrong PIN: inline error, context kept, honest cooldown copy |
| GF-3 | expired / revoked / empty links say what happened + who to contact |
| BR-1 | no layout shift, aspect ratios kept |
| BR-2 | sort (date, name, size) + type filter (All, Photos, Videos, Files) |
| BR-3 | clear cards for non-image files (video length; PDF/ZIP/RAW card with direct download), never a broken image |
| BR-4 | folder navigation with visible "where am I" |
| VW-1 | ← → Esc; swipe, pinch, double-tap zoom |
| VW-2 | adjacent items preloaded |
| VW-3 | scrims behind controls |
| VW-4 | optional details drawer; GPS hidden by default |
| VW-5 | URL-synced item; Back closes viewer |
| VW-6 | focus returns to the thumbnail |
| SD-1 | explicit Select mode on touch |
| SD-2 | sticky bar: count, estimated size, Select all, Clear |
| SD-3 | original vs preview made clear |
| SD-4 | ZIP preparation progress |
| SD-5 | iOS / Android save guidance |
| AD-1 | create link ≤3 clicks |
| AD-2 | see who uploaded what ≤3 clicks |
| AD-3 | revoke a link ≤3 clicks |
| AD-4 | real URLs for every view (back/forward/middle-click) |
| AD-5 | no native alert/confirm |
| AD-6 | destructive actions have undo or typed confirmation |

## Final reply

Reply in under 120 words:
- the row count;
- the counts by status and by severity;
- which check IDs you answered;
- every source module (file name) your rows cite;
- any claim you dropped or downgraded after checking the code.
