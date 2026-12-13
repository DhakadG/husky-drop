# Google Drive's weak spots, and where Arukura stands

Arukura has two jobs:

1. **Collect.** One link gathers everyone's originals into one Drive folder. Nobody has to send WhatsApp documents, hand over a pen drive, or pass a laptop around after a trip.
2. **Browse.** The owner's Drive becomes a fast photo and video library, for the owner and for anyone it is shared with.

Drive stays the storage and Arukura is the interface.

This list compares Drive's own web UI with what the repository does today (`src/`, `public/`, `.github/workflows/`), as of 2026-12-13.

Status key:

- **Solved:** shipped.
- **Partial:** shipped with gaps.
- **Open:** not built.
- **Designed:** drawn in Figma (Screens v2) but not built.

Sources for Drive behaviour:

- [Drive upload and storage limits](https://support.google.com/a/answer/172541) and [Drive file types and limits](https://support.google.com/a/answer/2490100) (Google Workspace Help).
- [Thumbnail previews for Drive videos](https://workspaceupdates.googleblog.com/2025/07/thumbnail-previews-show-video-progress-google-drive-videos.html) (Workspace Updates blog).
- "Still processing" videos: [FileRev](https://filerev.com/blog/still-processing-video-drive), [EaseUS](https://www.easeus.com/backup-recovery/google-drive-video-still-processing.html).
- Files Drive cannot preview: [Wondershare](https://repairit.wondershare.com/file-repair/unsupported-file-type-google-drive.html), [Canon community: no preview for CR3](https://community.usa.canon.com/t5/Camera-Software/No-Google-Drive-preview-for-Canon-CR3-files/td-p/434599).
- Shared folders that only offer download: [Mozilla support thread](https://support.mozilla.org/questions/1378631).

Treat the vendor pages as anecdotal.

## Collect: getting files in

| Drive pain | Arukura today | Status |
| --- | --- | --- |
| A guest needs a Google account, or the owner must make the folder public to everyone with the link | Drop link with a PIN or password, or optional Google sign-in. No account needed | Solved |
| Files arrive through WhatsApp (compressed), Telegram, AirDrop, pen drives, and get re-uploaded later from the owner's own device | Guests upload originals straight into the owner's Drive; the bytes never pass through the Worker | Solved |
| Large uploads fail on bad networks and start over | Resumable chunked sessions, a stall watchdog, resume after reopening | Solved |
| Duplicates when someone uploads twice | Preflight by name, size and modified time; a skipped row with "upload anyway" | Solved |
| One shared folder, everyone's files mixed together | One subfolder per uploader | Solved |
| No idea who sent what, or when | Live admin view, per-person activity, e-mail on finish | Solved |
| No expiry, cap or kill switch on a collecting folder | Expiry, size budget, pause, close, ban | Solved |
| The guest has no proof of what arrived | Receipt with partial outcomes | Partial: "Save receipt" is designed for the full-success case only |
| Folder upload on phones is clumsy | "A whole folder" button on desktop; phones depend on the browser | Partial |
| No upload request from a QR code at an event | — | Open: a QR code on the "created" screen is designed |

## Browse: looking at what is in Drive

| Drive pain | Arukura today | Status |
| --- | --- | --- |
| Square, cropped thumbnails; you can't judge a photo from the grid | Justified grid keeps each photo's aspect ratio; tile size S/M/L | Solved (grid) / Designed (View menu) |
| Slow grids: thumbnails trickle in from Google on every visit | Media ladder: browser cache → edge → R2 → Drive. Content-addressed thumbnails; a folder is pre-warmed when opened | Solved |
| "We're still processing this video": previews take hours, or never appear for big files | GitHub Actions transcoder makes a 720p preview; watched previews are cached in R2 | Solved |
| HEVC/MOV and other codecs don't play in the browser | Transcoded 720p preview; a "can't play here, download original" state | Solved / Designed |
| RAW (DNG, CR3, NEF, ARW) and HEIC show "No preview available" | Image pipeline decodes RAW/HEIC to WebP previews (`images.js`, `transcode-images.yml`) | Solved |
| Opening a photo is a heavy modal; the next photo loads slowly | Dedicated viewer with a filmstrip, keyboard, preloading of neighbours, and `?item=` deep links | Solved |
| EXIF and GPS: hard to see, and GPS is always exposed when shared | Info panel with EXIF; GPS hidden unless the owner allows it per share | Partial: the per-share GPS setting is designed, not built |
| Download all: Drive zips slowly into split 2 GB parts, often fails | Streamed ZIP64, up to 1,000 files per archive, then by folder | Solved |
| Shared folders look like a file manager, not an album | Album header, folder cards with counts, cover photos | Solved |
| No search by date or camera; no "photos only" filter | View menu: photos or videos, sort | Partial: date and camera filters are open |
| Shared viewers can't tell what is new | — | Open: a "new since your last visit" marker |
| No dark viewing mode for photos | Viewer is dark | Solved |
| Drive's UI is cluttered with Docs, Sheets and sidebar chrome | Media only; no document UI | Solved |

## For the owner (personal library use)

| Drive pain | Arukura today | Status |
| --- | --- | --- |
| Drive is a poor photo library for your own files | An owner can share their own Drive folders as galleries | Partial: there is no private "My library" view yet; it goes through share links |
| Storage is shared with Gmail and Photos, and full quotas fail silently | Budget per link; quota errors surface as a state | Partial: no Drive quota meter on Home |
| No overview of how much was received, and from whom | Home KPIs, 30-day chart, people | Solved |
| Duplicate files across folders | Dedupe endpoint and admin tools | Partial: no UI to review duplicates |

## agy deep research (2026-12-13)

agy (gemini-4-hydrogen-high, web-grounded) checked Reddit, the Drive Help Community, Hacker News and competitors: Google Photos, Dropbox File Requests, Pixieset, Immich, Ente. Its grounding links are redirect URLs, so they are not copied here.

It confirmed the tables above and added:

- **Drive's 24-hour playback and download quota** on shared files. Partial: R2-cached previews avoid it, but uncached originals still hit Drive. Pre-caching shared videos to R2 would close it.
- **Live and Motion Photos** split into a HEIC and a MOV. Open: pair them in the viewer.
- **Proofing:** guests mark favourites and download only those (Pixieset-style). Open.
- **Drive's 750 GB-per-day upload cap.** Surface it in admin when it is near.

Later bets it proposed:

- a map view from EXIF GPS;
- face or semantic search, with embeddings made in GitHub Actions;
- end-to-end encrypted albums;
- HLS multi-bitrate video;
- camera-roll sync;
- storage beyond Drive (S3/B2/R2);
- custom-domain portals.

## To-do: upcoming features, by value

All 16 items are in v3 (owner decision, 13 Dec 2026). Each has screens in Figma Screens v2; the Figma IDs in parentheses below are screen IDs from the manifest (search the frame label in Figma).

1. **[v3 now]** **Owner library view.** A private, signed-in `/library` that browses the owner's whole Drive with the gallery UI, with no share link needed. This is the "use Drive as storage, Arukura as the browser" promise. (Figma: LIB-01..32)
2. **[v3 now]** **Drive quota meter.** Show Drive usage on Home and warn before uploads start failing. (Figma: QTA-01..03)
3. **[v3 now]** **"New since last visit"** markers for share viewers, plus an optional e-mail digest. (Figma: NEW-01..03)
4. **[v3 now]** **Filters:** date range, camera, people (when the owner tags them), file type, and favourites. (Figma: LIB-03..13)
5. **[v3 now]** **QR code** for drop links, plus a printable poster for events. (Figma: QRC-01..02)
6. **[v3 now]** **Save receipt** on partial and failed outcomes (signed JSON or PDF of the manifest). (Figma: existing receipt frames)
7. **[v3 now]** **Per-share GPS switch**, wired to EXIF stripping in previews and in ZIPs. (Figma: CMT-08 and share settings)
8. **[v3 now]** **Duplicate review** UI (keep / trash, Drive trash only). (Figma: DUP-01..08)
9. **[v3 now]** **Slideshow** in the viewer, with music off by default. (Figma: SLD-01..06)
10. **[v3 now]** **Album covers and ordering** set by the owner. (Figma: ALB-01..03)
11. **[v3 now]** **Comments or likes** on photos, per share (an owner decision: it adds moderation). (Figma: CMT-01..08)
12. **[v3 now]** **Offline-first share viewing:** cache seen photos for the train (the service worker is partly there through the L0 cache). (Figma: OFF-01..08)
13. **[v3 now]** **R2 playback shield:** pre-cache the 720p previews of shared videos, so Drive's 24-hour playback quota never blocks viewers. (Figma: R2V-01..02)
14. **[v3 now]** **Live and Motion Photo pairing** in the viewer. (Figma: LIV-01..04)
15. **[v3 now]** **Favourites and proofing:** guests heart photos and download only those. (Figma: FAV-01..04)
16. **[v3 now]** **Daily-cap awareness:** warn in admin when uploads near Drive's 750 GB/day limit. (Figma: CAP-01)

## Facts for the build (checked in src/, 13 Dec 2026)

- No Drive search endpoint exists; `q=` is used only for listing (`'id' in parents`, folder mimeType, appProperties). Name search needs Drive `name contains`; date taken, camera and people need new fields on the share-index row.
- The share-index row (src/share-index.js fileRow) stores id, folder, name, size, mime, modified time, media rev, has-thumbnail, warm marker. No EXIF. Stored in R2 with a KV pointer. Camera data is fetched on demand from Drive imageMediaMetadata with a raw-EXIF fallback (src/exif.js).
- No service worker. public/share-cache.js caches folder-listing JSON with the Cache API (husky-media-v1). Offline viewing needs a new service worker.
- No Live or Motion Photo handling exists.
- Video preview state (ready, pending, failed) lives in the previews index (src/previews.js); viewers only see "ready". A "preparing" state for viewers is new.
- driveQuota() (src/drive.js) already calls about?fields=storageQuota and caches it in KV for 1 hour.
- Guests on PIN shares have no name; the device cookie is hd_did, the Google viewer cookie is hd_viewer. Comments need a name prompt stored per device.
- Owner-only routes reuse isAdmin() (src/worker.js), which accepts the hd_admin session cookie.
- Dedupe groups by Drive md5 rev plus size (dedupeShareFolder in src/share-index.js) and keeps the oldest copy.
- The Worker can trash files (driveTrashFile, PATCH trashed:true). The OAuth scope is full drive; it cannot trash files owned by others.
