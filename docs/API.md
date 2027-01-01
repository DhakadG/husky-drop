# API Reference

Base: the Worker origin. All request bodies are JSON. Errors use `{ "error":
"message" }` with an HTTP status. PIN-checking endpoints may return `429
{error, retryAfter}` plus a `Retry-After` header during lockout.

> **v2 additions (2026-07)** - summary of endpoints added by the transfer.zip
> adaptation pass; older sections below still apply unless noted:
>
> Public:
> - `POST /api/client-error` `{linkId?, uploader?, name, message, details?}` - rate
>   limited 5/min/IP via the Durable Object; logged as `clienterror` events. At most one mail
>   a page in 15 minutes and ten an hour in all.
> - `POST /api/preflight` `{linkId, pin, files:[{name,size,lastModified}]}` -
>   per file `{status:"new"|"duplicate"}` against the
>   drop's completed uploads (name + size, + lastModified when recorded). At
>   most 500 files per call (the client batches); matched against every
>   verified completion in the Durable Object's index, plus the recent KV rows.
> - `POST /api/share/list` accepts `order`: `new` | `old` | `size` | `added`, which lists
>   the folder from Drive in that order (send it with every `pageToken` of the
>   same listing); default is by name. A file has `taken` (the camera's clock, 0 when
>   it has none) and `added`. A subfolder has `pos` when the owner gave it a place.
> - `GET /api/share/meta/:slug` - public share-link metadata (no folder IDs).
>   `sort` is the order that the owner chose, or "".
>   `ownerName` is the display name from the settings (`OWNER_DISPLAY_NAME` until
>   one is saved), or "". `ownerPhoto` is there when a photo is set. `ownerContact`
>   (`mailto:` or `https:`) is there only when the link is not active. Drop links
>   carry the same three fields.
> - `GET /api/owner/photo?v=:at` - the owner's photo as a JPEG, cacheable for good:
>   a new photo has a new `v`. 404 when there is none.
> - `POST /api/share/verify` `{slug, pin}` - share PIN gate (same lockouts).
> - `POST /api/share/opened` `{slug, again?}` - share open counter (DO-batched).
>   `again: true` is sent when a guest signed in after the visit was counted:
>   it records the viewer and adds no second open.
> - `POST /api/share/list` `{slug, pin, folderIndex?, pageToken?}` - lists
>   files with 15-min signed download URLs + short-lived thumbnail URLs.
> - `POST /api/share/favs` `{slug, pin, on?, off?, from?}` - the guest's favourites.
>   `on` and `off` are file IDs to add and take out (200 of each at most, 2,000
>   favourites in all) and the answer is `{on: true}`. Without them the answer is
>   `{on, ids, indexed}`, and with `from` also `files`, signed like a listing, 200
>   from that place on. `on: false` means that the share takes no favourites or
>   that the browser sends no cookies. IDs that are not in the share are left out.
> - `GET /api/profile` - `{email, name, photo, google}` of the signed-in guest, or `{email: ""}`.
  `photo` is an address below or `""`; `google` tells whether the account has a photo.
- `PUT /api/profile` `{name, photo?}` - changes both. `photo` is a small JPEG data URL,
  `"google"` for the photo of the account, or `""` for none. Sets the sign-in cookie again,
  because the name travels in it. 401 without a sign-in, 429 above 10 a minute, 502 when
  Google does not send the photo.
- `GET /api/face/:id?v=` - a profile photo. The ID does not tell the account.
- `POST /api/share/comments` `{slug, pin, file, add?: {id, name, text}}` - the comments of
  one photo, oldest first: `{on, likes, me, faces, comments: [{id, name, photo, text, at, mine}]}`.
  `likes` counts the other guests who picked the photo (`null` when favourites are off),
  `faces` has the name and photo of up to five of them, and `me` is the signed-in guest
  or `null`. `add` posts one: `id` is made by the browser,
  so a comment that is sent twice is stored once. Text is cut at 500 characters. 400
  without a name, text or cookies, 404 when the photo left the share, 409 at 1,000
  comments in a share, 429 above 10 a minute, 503 when it was not stored.
  `on: false` means that the share takes no comments.
- `POST /api/share/redirect` `{slug, pin}` - redirect-mode Drive URLs
>   (re-grants the anyone-reader permission if needed).
> - `GET /api/share/dl/:token` - streams one file from Drive through the
>   Worker; token is HMAC-signed, scope+slug+file+expiry bound. `?inline=1`
>   is honoured only for images, video and audio; every other type (HTML,
>   SVG, XML, scripts) is sent as an attachment. Every response carries a
>   `sandbox` CSP, and the public-download safety list applies either way,
>   judged by name as well as MIME type.
> - `GET /api/share/media/:slug/:fileId/:variant/:rev/:sig` - thumbnails
>   (`thumb-lo` 512px, `thumb-md` 1024px, `thumb-hi` 1600px) and the 720p
>   video preview (`video-720`, Range-aware) through the media cache ladder:
>   edge cache → R2 `MEDIA_BUCKET` → Drive. `rev` is the file's Drive md5
>   (or modified time), so the URL is stable for the life of the bytes and is
>   served `immutable` for 30 days; `sig` is an HMAC over slug+file with no
>   expiry, scoped to the share's `tokenEpoch`: removing a folder or changing
>   the PIN bumps it and retires every URL handed out before. The share's state and the viewer's sign-in are re-checked on every
>   request before any cache tier is consulted. Listings hand these out in
>   `thumbs` / `preview`; `/api/share/thumb/:token/:tier` remains for
>   listings cached before the switch.
> - `POST /api/share/stats` `{slug, pin}` - every folder's subtree totals
>   (`files, photos, videos, bytes, folders, oldest, newest`) plus a `cover`
>   thumbnail URL, keyed by the listing's stable `fid`. Answered from the
>   share-index blob in R2; `{indexed:false}` until the first index lands.
> - `POST /api/share/summary` answers from the same blob when the share is
>   indexed (`indexedAt` present) and only walks Drive otherwise.
> - `POST /api/share/search` with `{slug, pin, since, from?}` instead of `q` gives
>   what was added to the whole share after `since` (ms, Drive's `createdTime`),
>   newest first: `{indexed, total, files}`, 200 `files` from number `from`. A
>   listing carries the server's `now` for the next `since`.
> - `POST /api/share/search` `{slug, pin, q, folderToken?}` - file and folder
>   names below the share's current folders (or below `folderToken`), answered
>   from the share-index blobs, never Drive. Every word of `q` must occur in
>   the name (NFKC, case-insensitive; under 2 characters is a 400, as is a
>   redirect share). Returns `{indexed, complete, total, files, folders}`:
>   up to 200 `files`, newest first, shaped as in a listing plus `in` (folder
>   name, "" for a shared root) and `path` (folder ids from the album down); `w`/`h` are 0 unless a video preview supplies
>   them. Up to 20 `folders` `{fid, name, ls, path}`, `path` running from the
>   shared root's child to the folder itself. `{indexed:false}` until indexed.
> - Listing a share also runs the cheap change check in the background: one
>   Drive `changes.list` per `CHANGE_WINDOW_SEC` across the whole app; a hit
>   starts a targeted share-index job for exactly the ids that changed.
>
> Admin (cookie session `hd_admin` OR `Authorization: Bearer ADMIN_TOKEN`):
> - `POST /api/admin/login` `{token, shared?}` - sets HttpOnly cookie (7d; with `shared` until the browser closes, 12 h at most); login is
>   rate limited 5 / 15 min / IP. `POST /api/admin/logout` clears it.
> - `POST /api/admin/sign-out-everywhere` - every owner cookie made before now counts no more, this one too, within about two
>   minutes, and the live connection of open admin pages closes. The admin token and guests stay as they are.
> - `GET /api/admin/timeseries?days=30&slug=` - per-day rollups
>   `{rows:[{day,opens,sessions,files,bytes,shareOpens,downloads,servedBytes}]}`
>   from DO SQLite. `opens/sessions/files/bytes` are drop links only;
>   `shareOpens/downloads/servedBytes` are share links (`share:<slug>` rows).
> - `GET/POST /api/admin/shares`, `PATCH/DELETE /api/admin/shares/:slug` -
>   share-link CRUD (`{label, slug?, folders, mode, pin?, expiresDays,
>   allowZip}`; folders accepts Drive URLs or IDs, comma separated).
> - `PATCH /api/admin/links/:slug` now also accepts `disabled` (pause) and
>   settings `maxTotalBytes`, `maxTotalFiles`, `maxSessions` (budgets;
>   breaching one auto-pauses the link and returns `413`).
> - `POST /api/session` now also accepts `relativePath` (folder uploads) and
>   returns `507` when Drive free space (minus a 5 GB reserve) cannot fit the
>   file; paused links return `403`.
> - Admin live WebSocket `/api/admin/live` authenticates via the session
>   cookie; the `?token=` query parameter is gone.
> - `GET /api/link/:slug` additionally returns `paused`, `state`, and
>   `driveFreeGB`. `driveFull` is true when only the 5 GB reserve is left: the v3
>   page then says that the drop takes no files.
> - Events are stored in one rolling KV key (`events:recent`, cap 200) and
>   all counters flush through the Durable Object in batches (KV free-tier
>   safety); `ev:*` per-event keys are legacy and self-expire.

## Public

### `GET /d/:slug` (page)

Serves the drop page, `drop-v3.html`. A `ui` value in the address is ignored on every
page; `?ui=2` opened the pages from before v3 until 24 December 2026. The Google sign-in
round trip returns to `/d/:slug` without it. A blocked visitor gets a 403 page on `/d/` and `/s/`.

Any address the site does not have answers 404: the v3 "Page not found" page
when the request accepts `text/html`, an empty body otherwise.

### `GET /api/link/:slug`

Returns:

```json
{
  "slug": "trip",
  "label": "Spiti Trip",
  "requiresPin": true,
  "expiresAt": 1780000000000,
  "expired": false,
  "theme": {},
  "settings": {}
}
```

`driveDown` is true only when Google has revoked the owner's sign-in
(`invalid_grant`), so uploads cannot work; the v3 page shows a state page for
it. `theme` and `settings` drive the drop page. `folderId`, `pinHash`, and
`pinSalt` never leave the admin API.

### `POST /api/verify`

Body:

```json
{ "linkId": "trip", "pin": "1234" }
```

Returns `{ok:true}` or `403` wrong, `410` expired, `429` locked.

### `POST /api/session`

Body:

```json
{
  "linkId": "trip",
  "pin": "1234",
  "filename": "IMG_0001.MOV",
  "size": 1200000000,
  "mimeType": "video/quicktime",
  "uploaderName": "Riya",
  "sessionId": "browser-session-id"
}
```

Returns `{sessionUri}`. Validates link, PIN, file size and `sessionId` (one
stable id per browser session, required, 400 without it) before any Google
call. If `settings.perUploaderFolders` is enabled, the Worker finds or creates
`<chosen folder>/<uploaderName>/` and parents the file there.

### `GET /api/live/upload/:slug`

Uploader WebSocket endpoint. Preferred live-progress path because it does not
write to KV. The socket opens for every active drop, but a message counts only
for a `sessionId` that started an upload to this drop with `POST /api/session`,
which checks the PIN and the sign-in. Other messages are dropped without an answer.

The drop page sends:

```json
{
  "type": "progress",
  "sessionId": "browser-session-id",
  "slug": "trip",
  "label": "Spiti Trip",
  "uploader": "Riya",
  "files": [{ "name": "IMG.MOV", "size": 2000, "sent": 1000, "state": "uploading" }],
  "sent": 1000,
  "total": 2000,
  "state": "uploading"
}
```

### `POST /api/progress`

Compatibility fallback for heartbeat-style clients:

```json
{
  "linkId": "trip",
  "pin": "1234",
  "sessionId": "browser-session-id",
  "uploader": "Riya",
  "files": [{ "n": "IMG.MOV", "s": 2000, "sent": 1000, "st": "uploading" }],
  "sent": 1000,
  "total": 2000,
  "final": false
}
```

This validates the PIN, starts a session event if needed, and forwards the
snapshot to the Durable Object. `sessionId` is required (400 without it); the
relay runs after the `{ok:true}` ack. It does not store progress snapshots in KV.

### `POST /api/complete`

Body:

```json
{ "linkId": "trip", "filename": "IMG.MOV", "size": 2000, "mimeType": "video/quicktime", "uploader": "Riya", "fileId": "drive-file-id" }
```

Writes upload history, file event, and counters. Drive must know the file as an
upload of this drop (`appProperties.dropLink`), or the answer is 400.

### `POST /api/opened`

Body:

```json
{ "linkId": "trip" }
```

Page-open tracking. The client de-dupes per browser session.

## Admin

All admin endpoints require:

```text
Authorization: Bearer <ADMIN_TOKEN>
```

### `GET /api/admin/live`

Admin WebSocket endpoint (cookie-authenticated). On connect the server sends
`{type:"snapshot", active:[...], recent:[...]}`; afterwards it sends
coalesced deltas `{type:"patch", updated:[session], removed:[id], recent?}`
that the client merges by session id. Sockets are hibernatable, so an idle
dashboard costs nothing while no upload is running.

### `GET /api/admin/overview`

Returns:

```json
{
  "totals": { "links": 1, "opens": 2, "sessions": 3, "files": 4, "bytes": 5 },
  "links": [],
  "active": [],
  "recent": [],
  "events": []
}
```

`active` comes from the Durable Object snapshot. Durable history remains in KV.
`settings` is the record of `GET /api/admin/settings`, `ownerName` its name. `driveDown` is `true` when Google rejects
the stored refresh token, so uploads and galleries cannot work until it is
replaced (see RUNBOOK). Each link and share has `lastDay`: the newest UTC day
(`YYYY-MM-DD`) with any traffic, or `null`.

`GET /api/unsubscribe?u=<id>` is the page behind the link in an album e-mail; it
changes nothing. `POST` stops these e-mails for that guest, `&on=1` turns them on
again. `<id>` is keyed with the signing secret and does not expire.

`GET /api/admin/settings` returns `{name, contact, photoAt, allowZip, showLocation,
dark, newBadges, albumMail}`. `PUT` replaces all of it; add `photo` (a `data:image/jpeg;base64,` address
under 200,000 characters) for a new photo, or send `photoAt: 0` to remove it.
`contact` takes an email address or an `https://` address, else 400. `allowZip`
and `showLocation` only preset the v3 form for a new share. Changes reach every
guest after about a minute (KV).

`GET /api/admin/photos` says whether Google Photos is connected: `{on, at, problem, setup}`.
`problem` is `""`, `api` (the Photos API is off in Google Cloud, `setup` opens the page),
`expired` (connect again) or `away`. `GET /api/admin/photos/connect` sends the owner to
Google, which comes back through `/api/admin/auth/callback` to
`/admin/settings?photos=on|cancelled|late|account|part|failed`. `DELETE /api/admin/photos`
forgets the token. It is never part of an answer. See [GOOGLE-PHOTOS.md](GOOGLE-PHOTOS.md).

`GET /api/admin/photos/jobs` returns `{jobs, albums, went, last, asks, of}`: the last 30 jobs, newest first, the
albums that the app made as `{key, name, n, at}`, the last used first, which folder went into which album as
`{folder, album, name, n, at, gone?}` (`n` counts each file once), into which album each part of a send went last as `{part: {album, at}}`, and how many requests of today's limit are used. A job has `status` (`running`, `waiting`,
`stopped`, `done`), `trouble`, `total`, `sent`, `had` and `failed: {code: n}`. `POST` starts one:
`{folder, name, albums: [{to, name, files: [fileId], folders?, from?, part?}]}`, up to 50,000 files, 20,000 in an album.
`to` is the key of an album from the list, or `""` for a new one called `name`. `folders` names the folders that the files come
from, and `from` says which one for each file. `part` is what the page calls this part, for `last`. 409 `album` when that album is not there any more, and 409 `busy` while another one runs. `POST …/jobs/:id/stop` and `/continue`. For the runner:
`GET …/:id/next`, `POST …/:id/open` `{size, mime}`, `POST …/:id/store` `{place, files}`
(409 when that batch is stored already) and `POST …/:id/end` `{trouble?}`. Each also takes `run` and
`asks`, the requests to Google since that run began, so a repeated call counts once. `open` and `store` answer
409 `stopped` after Stop, and `open` 429 `day` when the file does not fit into the day any more.
`GET /api/admin/images/source/:fileId` answers a `Range`.

`POST /api/admin/photos/dates` `{edits: [{ids: [a file and its exact copies], taken?, make?, model?}]}` writes
missing details into up to 500 photos in Drive. `taken` is the clock where it was taken, `2026-09-14T18:20:11`.
409 while something is sent or written. The jobs are `dates` in the answer of `GET /api/admin/photos/jobs`:
`status`, `total`, `done` (written in Drive), `kept` (only for the copy that is sent) `failed: {code: n}` and
`fails: [[fileId, code]]`. For the runner: `GET …/:id/next`, `PUT …/:id/file?place=&from=&to=` with the new bytes and both checksums,
`POST …/:id/fail` `{place, why}` and `POST …/:id/end` `{trouble}`.

### `/api/library/*` (admin session; POST from the same origin only)

The owner's library at `/library`, read live from Drive (`src/library.js`).

- `GET /api/library/list?folder=&cursor=&order=` returns `{folder?, folders, files, next}`,
  200 items a page. `folder` is a Drive folder ID, `root`, `shared` (folders shared with
  the owner), `videos` (all own videos) or `recent` (own photos and videos added in the
  last 7 days, 24 at most). `order` is `name`, `new`, `old`, `size` or `added`, for real folders.
  The first page of a real folder has `folder: {id, name, owner, link, top, above}`: `above` is the
  trail, `top` is `drive` or `shared`. A folder row may have `shortcut`, `owner`
  or `locked` (the owner cannot open it). A file has `rev` for its picture.
- `GET /api/library/card?folder=` returns `{count, more, cover?: {id, rev}}`; `more` means
  over 1,000 items. `{closed: true}` means deleted or not shared.
- `GET /api/library/home` returns `{name, photo, quota, folders}` for the side bar.
- `GET /api/library/thumb/:id/:rev` is a picture 512 px on its long side; with `/max` at the end it is
  the large one for the viewer. Neither is stored in R2. 404 means that there is no picture, 503 to ask again.

- `POST /api/library/trash` `{ids}` moves 1 to 20 files to the Drive trash; `POST /api/library/restore`
  takes them out again. Both answer `{done, failed: [{id, why}]}`. Each file is checked in Drive
  first: `why` is `owner`, `folder`, `access`, `slow` or `drive`. A row with `self` is a shortcut,
  and `self` is the id to send, so that the file it points to stays.
- `GET /api/library/file/:id` downloads a file, with Range. `?inline=1` shows photos, videos and audio
  in the page; every other type stays a download.
- `GET /api/library/info/:id` returns `{file, exif}` like `POST /api/share/file-info`, always with the
  location. It is asked for when the Info panel opens.
- `GET /api/library/get/open?id=&key=` returns `{item}`: what a shared Drive link leads to. `key` is the
  `resourcekey` of older links. 404 with `code: "access"` when Drive does not show it to the owner's account.
- `GET /api/library/get/list?id=&key=&cursor=` returns `{items, next}`, up to 1,000 of one folder, all file kinds. A folder is
  `{id, name, folder: true, key?}`, a file `{id, name, size, mime, at, md5, key?, no?, still?}`. Names are Drive's own, not cleaned. `no` says why there
  is nothing to download (`google`, `owner`, `gone`), `still` that the owner forbids copies. Shortcuts are followed.
- `GET /api/library/get/file/ID?key=` streams the bytes of a file behind a shared link, with `Range`, `ETag` and `If-Range` like
  `/api/library/file/ID`. An error carries `code`: `access`, `google`, `quota` (downloaded too often today), `abuse`, or `drive` (try again).
- `POST /api/library/get/folder` `{in, name, src}` returns `{id}`: the folder in `in` that stands for the shared folder `src`, made when it is not there.
- `POST /api/library/get/copy` `{in, files: [{id, key?, name, at, rev}]}`, up to 10, copies shared files into the folder `in` and returns
  `{done: [id], there: [id], failed: [{id, why}]}`. `there` was copied before, in the same version. `why` is `slow` (Google's speed or daily limit), `full`, `owner`
  (copies are switched off), `access` or `drive`.
- `POST /api/library/upload` `{folder, name, size, mime, made, pageOrigin}` returns `{sessionUri}`, the address
  the browser sends the bytes to. Only `image/*` and `video/*` (415). `made` is the date of the file in ms and
  becomes `modifiedTime`. 507 with `code: "full"` when Drive has no room. Bytes never pass through the Worker.
- `POST /api/library/zip` `{name, files: [{id, name, size}]}` (up to 1,000) returns `{url}`, a
  download link that works for 10 minutes and only with the admin session.
- `POST /api/library/album` `{name}` makes an empty album in the Drive folder "Arukura albums" and returns
  `{folder}`. `POST /api/library/album/add` `{folder, files: [{id, name}]}` (up to 20) adds photos to it as
  shortcuts and returns `{failed: [id]}`. Then share the folder with `POST /api/admin/shares`; an album can
  only be shared as a gallery.
- `GET /api/library/favourites` returns `{files: [fileId]}`, the owner's own favourites.
  `POST` `{add, remove}` changes them (2,000 IDs a call, 20,000 in all) and returns the new list.
- `GET /api/library/dates` returns `{local: {key: ms}, utc: {key: ms}}`: when videos were taken, by `<rev>-<size>`.
  `local` is the clock where it was taken, and 0 means that the file has no date. `utc` is a moment without a
  known time zone. `POST` adds up to 500 of them; the nightly runner does that.
- `GET /api/library/people` returns `{people: [{id, name, files: [id]}]}`, the owner's own tags. `POST` with
  `{id or name, add: [id], remove: [id]}` (up to 2,000 files) tags or untags and returns
  `{id, added, removed, people}`, where `added` and `removed` are the files that really changed. A person
  without photos is not kept.
- `POST /api/library/duplicates/trash` with `{keep, ids: [up to 4]}` moves copies of the file `keep` to the
  Drive trash and returns `{done, failed: [{id, why}]}`. Drive is asked first: a copy with another checksum or
  size (`changed`) or of another owner (`owner`) stays, and 409 means that `keep` itself is gone, or that a
  copy waits in a Google Photos job (code `sending`). Albums that show
  a copy get `keep` in its place, and people tags are copied to it. Undo is `POST /api/library/restore`.
  With `version: true` the files are other sizes or formats of `keep`: one name, shape and moment, and clearly
  fewer pixels. `picked: true` says that the owner chose `keep` by hand, and then the number of pixels does not matter.
- `POST /api/library/duplicates/ask` with `{ids: [2 to 6]}` shows Helium small pictures of these files and returns
  `{same: "same" | "edited" | "different", keep: id, why}`. Nothing is changed. 503 `off` without `GEMINI_API_KEY`,
  503 `busy`, 502 `unclear`, 422 `picture` when Drive has no picture of a file.
- `GET /api/library/duplicates` returns `{keys}`, the groups that the owner said are no duplicates, and `in:<folder id>` for folders whose small versions are left out; `POST` with
  `{key, apart: true or false}` adds or removes one. The groups themselves are found in the page, from the index.
- `POST /api/library/hidden` with `{folders: [id], as: "all" | "only" | "show" | ""}` or
  `{files: [id], as: "hide" | "show" | ""}` (up to 2,000) sets what stays out of the timeline; `""` takes the rule
  away. Returns all rules, `{folders: {id: as}, files: {id: as}}`, which `GET /api/library/index` also has as `hidden`.
- `GET /api/library/videos` returns `{copies: {fileId: [copyId, ms, w, h]}, failed: [id], asked: [id]}`, our own
  Our own copies of videos, 1080p at most (a fifth value of 1 marks an old, rough copy that will be made again). `POST` with `{files: [{id, name, size, mime}]}` (1 to 500 videos) asks for copies of
  videos that may be in no share, and starts a run where GitHub is connected; 202 `{ok, queued, dispatched, reason?}`.
- `GET /api/library/video/:id/:rev` streams the copy of a video, with Range. `:id` is the original; `:rev` is the
  first 16 letters and digits of the copy's id.
- `GET /api/library/index` returns `{live, next, old, skip, gone}`. `gone` lists files, folders and shortcuts that
  left since the last read; what is in a folder of the list is gone too. `old` is the finished index before this one. `live` is the finished index
  `{run, pages, files, at}`, `next` the read in progress `{run, pages, files, phase, of?}`; either
  can be null. `skip` lists the folders the app fills with previews.
- `POST /api/library/index` (same origin) reads Drive for up to 20 seconds, then answers like the
  GET. Repeat it until `next` is null. It starts a new read when none is in progress.
- `POST /api/library/index/changes` (same origin) asks Drive what changed since the last call and answers like
  the GET: changed rows are one more page of `live`, of two rows with one id the later is right. `more: true`
  means call again at once, `read: true` that only a whole read helps. Within 30 seconds (10 with
  `?now=1`, the Refresh button), or while a whole read runs, it answers with `waited: true` (and `reading: true` for the second reason) and does not ask Drive. `lost: true`: Drive forgot our place, and
  the last whole read is under an hour old, so only the owner can start the next one.
- `GET /api/library/index/:run/:n` returns page `n` of a read, `{folders, files, links: [[file, folder, shortcut]]}`. A file row is
  like in `list`, without `link` and without empty fields, plus `taken` (the camera's clock, as if in UTC),
  `cam`, `gps` (`[latitude, longitude]` to about 100 metres; rows from before 24 December 2026 have 1) and `mine`.
  404 `replaced` means that a newer read took its place.

Errors have a `code`: `access` (404), `slow` (429, Drive's rate limit),
`disconnected` (503) or `drive` (502).

`GET /api/admin/auth/login?next=<path>&shared=1` signs in with Google and returns to `next`, which may only be
a page below `/admin` or `/library`. `shared=1` is the short session of `POST /api/admin/login`.
 When sign-in fails, the owner comes back to `/admin` with `adminSigninError`.

### `POST /api/admin/live/close`

Body: `{id?, slug?}`. Returns `{ok, closed}`.

Dismisses stuck or abandoned live transfers from the admin dashboard. `id`
closes one session; `slug` without `id` closes every live session for that
link. This only clears live dashboard state; completed Drive files stay in
Drive. It is logged as `livedismiss`, an action of the owner.

### `GET /api/admin/link/:slug`

Returns `{link, uploads, count, totalBytes, active}`. With `?fresh=1` the list is
read from Drive again and `synced` says whether that worked; when it is `false`,
`uploads` is the list we already had.

### `POST /api/admin/links`

Body:

```json
{
  "label": "Spiti Trip",
  "slug": "spiti-26",
  "pin": "1234",
  "expiresDays": 14,
  "folderId": "",
  "folderName": "",
  "settings": { "perUploaderFolders": true },
  "notify": { "enabled": true, "start": true, "complete": false },
  "theme": { "logoUrl": "", "backgroundUrl": "", "accentColor": "#f2a33c" }
}
```

`settings` still takes `concurrency`, `chunkMB` and `adaptiveConcurrency`, but the drop page does not
use them: it measures the connection (`public/drop-speed.js`).

Blank folder means auto-create under `DRIVE_PARENT_ID` if configured.
`expiresAt` (ms) can replace `expiresDays`: see `PATCH`. Shares accept it too.

### `PATCH /api/admin/links/:slug`

Accepts any subset of `label`, `pin` (`""` clears), `expiresAt` (ms, `null` =
never; a moment that has passed is a 400), `expiresDays` (counted from now),
`closeNow: true` (closed from this moment, as if the date had passed), `settings`, `notify`, and `theme`. Returns the updated admin-shaped link.

### `DELETE /api/admin/links/:slug`

Deletes the link record. Drive files remain.

### `DELETE /api/admin/links`

Deletes several. Body: `{slugs}`, 1 to 100. Returns `{ok, deleted}`, where
`deleted` lists the slugs that are gone. Use this rather than one call per link:
KV takes one write a second to the shared index.

### `GET /api/admin/uploads/:slug`

Returns `{uploads, count, totalBytes}`.

### `DELETE /api/admin/uploads/:slug/:fileId`

Moves the file to Drive's trash (recoverable for 30 days), drops it from the
link's recent list and counters, and logs a `filedel` event. The file must
carry this link's `dropLink` property (403 otherwise). Returns `{ok, removed}`.

### Video previews (`/api/admin/previews/*`)

Used by `.github/workflows/transcode-previews.yml` (Bearer `ADMIN_TOKEN`).

- `GET /api/admin/previews/pending?limit=20` — videos in active shares with
  no preview yet: `{pending: [{id, name, size, mime}], indexed}`.
- `GET /api/admin/previews/source/:fileId` — streams the original.
- `PUT /api/admin/previews/:fileId` (body: MP4, ≤ 90 MB) — stores the preview
  in the private `_previews` folder under `DRIVE_PARENT_ID` with
  `appProperties.previewOf`, and records it in KV `previews:index`.
- `POST /api/admin/previews/report` — batch results from the Action
  (`{runId, trigger, startedAt, done[], skipped[], finishedAt?, pendingLeft?}`);
  reports are forwarded to the LiveTracker Durable Object, which applies
  them one batch at a time (a burst from parallel shards becomes one KV
  write) to the single `previews:index` key.
- `GET /api/admin/previews/overview[?fresh=1]` — totals, per-folder coverage
  for every active share, failed files, last 20 runs, the queue, the active
  GitHub run (when `GITHUB_TOKEN` is set) and `nextRunAt`. The Drive walk is
  memoised per isolate for 60 s; `fresh=1` bypasses it. No KV writes.
- `GET /api/admin/previews/coverage[?fresh=1]` — per-folder video coverage
  from a Drive crawl (six listings at a time, three levels deep), plus
  `unreadable` (folders whose listing failed) and `tooDeep` (subfolders past
  three levels, not scanned).
- `POST /api/admin/previews/run` `{limit?, folderIds?, fileIds?, retryFailed?}`
  — records the queue (served first by `pending`) and dispatches the
  workflow; 202 with `dispatched:false` + `reason` when it cannot.
- `POST /api/admin/previews/retry` `{fileIds?}` — clears failure counts
  (all when empty).
- `DELETE /api/admin/previews/:fileId` — trashes the preview so it is
  regenerated. Trashing an original via `/api/admin/uploads` also drops
  its preview.
- `POST /api/admin/previews/reindex` — rebuilds the file map from the folder.

Share listings then carry `preview` / `previewExpiresAt` (a 4-hour signed
`dl` token for the preview file) plus `previewState`
(`ready` | `queued` | `failed`) next to `dl`.

### Image archive (`/api/admin/images/*`)

Re-encode photos in chosen Drive folders (recursive) to a resolution cap
and quality, with a dry run first. All Drive writes happen in the worker;
`scripts/transcode-images.mjs` (workflow `transcode-images.yml`) does the
pixel work with sharp + libraw + libheif + exiftool.

- `GET /api/admin/images/sources` — folders the app already knows (shares,
  drop links) for one-click picking.
- `POST /api/admin/images/scan` `{folderIds[]}` — walks the folders
  (metadata only, no KV) and returns compact rows (`id, n, f, t, s, w, h,
  m, x, c, a` = name, folder index, type, size, width, height, modified,
  has .xmp sidecar, copy exists in `_compressed`, exists in `_archive`) plus
  the folder tree, so the admin estimates any recipe instantly.
- `POST /api/admin/images/plan` — options `{folderIds[], recursive, maxMp
  (0|4|6|8|12|16|24), quality 50-95, format same|jpeg|webp|avif, metadata
  keep|strip-gps|strip, minBytes, targetBytes, onlyIfSmaller, exclude
  (regex), types[], excludeFolderIds[], skipRecentDays, skipSidecar,
  largestFirst, parallel 1-8, mode copy|archive|replace}`. Walks the folders (metadata only) and stores
  a job (`status: planned`) with a digest: files, bytes now → expected,
  ETA, by type, skip reasons, largest files. One KV write.
- `GET /api/admin/images/jobs` — last 10 jobs (plan file lists omitted) +
  the active one.
- `POST /api/admin/images/jobs/:id/start` (`{confirm: "REPLACE"}` required
  for replace mode) / `pause` / `resume` / `cancel`. Start and resume
  dispatch the workflow when `GITHUB_TOKEN` is set; while another job runs
  the job is `queued` and starts from the finishing job's final report.
- `POST /api/admin/images/jobs/:id/undo` — copy jobs: trash the copies;
  archive jobs: move originals back and trash the copies. Chunked (60 per
  call, returns `remaining` and `failed`). Files that could not be restored
  are counted in `failed`, keep the job out of `undone` and are retried on the
  next call. Replace jobs: 409.
- `GET /api/admin/images/jobs/:id/items` — processed files with outcome.
- Runner: `GET …/:id/next?n=8`, `GET /api/admin/images/source/:fileId`,
  `PUT …/:id/file/:fileId` (header `x-format`; the worker applies the mode -
  new revision of the same id, move original to `_archive/<folder>/`, or
  new file in `_compressed/<folder>/` - and verifies the stored size),
  `POST …/:id/report` (batch; `stopped` marks the job paused, `finished`
  marks it done). One KV write per report.

### Rules, conversion, logs

- `GET /api/admin/images/rules`, `POST /api/admin/images/rules` (`{id?,
  name, every daily|weekly|monthly, enabled, notify, options, confirm}`),
  `DELETE /api/admin/images/rules/:id`, `POST …/rules/:id/run`. A POST with
  an existing `id` and no `options` only changes `enabled`/`notify`/`every`/
  `name` and leaves the stored recipe untouched. The cron trigger runs due
  rules via `runDueRules`.
- `POST /api/admin/images/jobs/:id/convert` `{to: copy|archive}` —
  chunked outcome switch for finished copy/archive jobs.
- `GET /api/admin/logs?limit&area&level&before` — app log rows from the
  Durable Object (`{id, at, level, area, message, detail}`).
- `GET /api/admin/shares/:slug` — one share for the v3 admin: `{share, folders,
  viewers}`. `folders` is one card per folder (`{id, name, files, videos, bytes,
  pending, failed, ready, covers}`), read from the stored index; `null` means not indexed yet.
  `pending` counts files whose preview is still to be made, `failed` videos whose
  preview was given up on. A share of a single
  folder shows its subfolders, and its loose files as a card of their own.
- `POST /api/admin/shares` without `expiresAt` and `expiresDays` closes the share in 14 days. `expiresAt: null`
  leaves it without a closing date.
- `POST /api/admin/shares` and `PATCH /api/admin/shares/:slug` also take
  `showLocation` (missing = shown; off keeps the photo location out of
  `POST /api/share/file-info`) and `emailOnFirst` (missing = off; one mail when a
  guest who signed in with Google opens the share for the first time). `POST`
  takes `indexSchedule` too.
- `PATCH /api/admin/shares/:slug` `{closeNow: true}` closes it from this moment. A share that sends guests to
  Drive (`mode: "redirect"`) also loses the public access to its folders there, as it does when paused or archived.
- `PATCH /api/admin/shares/:slug` also takes how guests see the share, and every answer with a share has it:
  `covers` (`{folderId: fileId}`, the entry of the shared folder is the album cover), `order` (folder IDs, first
  to last) and `sort` (`taken`, `taken-old`, `added`, `name`, `custom` or `""`). Each one replaces what was stored.
  A cover that is not in the share's index any more falls back to the automatic one.
- `GET /api/admin/profiles` — `{people: {<email>: {name, photo}}}`, the profiles of all guests who signed in.
- `GET /api/admin/shares/:slug/picks` — `{indexed, guests: [{name, email, covers, files: [{id, name}]}]}`, most picks
  first, from the 200 guests who picked last. `likes` in `POST` and `PATCH` turns favourites on or off
  (missing = on).
- `GET /api/admin/shares/:slug/comments` — `{comments}`, newest first: `{id, file, fileName, name,
  text, at, flag, hidden, loc, picture, who: {email, did, fp}}`. `flag` means that the text has a link in it.
- `POST /api/admin/shares/:slug/comments` `{id, do}` — `do` is `hide`, `show` or `delete`. `comments` in
  `POST` and `PATCH /api/admin/shares` turns comments on or off (missing = off).
- `GET /api/admin/shares/:slug/cover` — `{cover}`, a picture address for the
  shares list, or `""`.
- `GET /api/admin/media/:fileId/:rev` — a small thumbnail for the owner. The guest
  address is closed while a share is paused, ended or asks for a sign-in.
- `GET /api/admin/people?days` — visitor profiles from the last N days
  (default 90). Key is `email:<addr>`, `device:<hd_did>`, or `name:<typed>`.
- `GET /api/admin/people/:key` — that person's events, newest first, and their
  device rows (`sessions`). Devices are also matched by fingerprint, so a row
  can belong to another account. `file` and `sessionclose` events take their
  device and account from the `start` event of the same upload session. In the
  list, `problem` is the newest lockout or error `{t, s, l, at}`.
- `POST /api/admin/people/forget` `{key}` — deletes what is kept about that
  person: events, sessions, telemetry, log lines, profile, comments,
  favourites, album mails, and the names in upload history and viewer lists.
  Files in Drive, totals, blocks and unsubscribes stay. Returns `{ok, events,
  comments, favourites}`. After an error the same call goes on where it stopped.
- `POST /api/admin/people/merge` `{key, email}` — fold a `device:`/`name:`
  profile into a Google account (empty `email` unlinks). Typed names that
  only one signed-in account has ever used are merged automatically.

- `POST /api/hello` `{fp, slug, sessionId, meta}` — once per page load from
  drop/share pages: Fingerprint Pro visitor id (public key, `ap` region;
  vendored open-source agent as ad-block fallback) plus client details (screen,
  timezone, language, platform, browser, cores, memory, touch, network).
  Upserts the device row in the DO `sessions` table and, when the viewer is
  signed in, links the device and fingerprint to that account. With the
  `FP_SERVER_KEY` secret (Fingerprint secret key, region `ap`) the worker also
  pulls the Server API verdict for `fpEvent`: id confidence, OS/browser
  version, device, city/ASN, VPN/proxy/Tor/datacenter, tampering, anti-detect,
  dev tools, high-activity, suspect score, IP/country velocity. Risky visits
  log a warning under `people`; flags show on the profile's device rows.
  With `FP_RULESET_ID` the call also evaluates that Rules Engine ruleset
  (`rule_action.type` → `rule` / `ruleWhy` on the device row).
- `PATCH /api/admin/links/:slug` and `/api/admin/shares/:slug` accept
  `{archived: true|false}`; archived links report state `archived` and are
  closed to visitors: PIN, upload session, progress and everything that lists
  or serves a share answer 410, as for expired ones. The two metadata calls
  still answer 200 with the state, so the page can explain it, and an upload
  already in Drive can still be completed.
- `GET /api/admin/sessions?limit` — recent device rows.
- `GET|POST|DELETE /api/admin/people/suggestions` — Claude-proposed merges
  of unsigned visits into accounts (POST runs the pass now; DELETE `{key}`
  dismisses one). Also runs on the nightly cron when `GEMINI_API_KEY`
  (Google AI Studio, free tier; optional `GEMINI_MODEL`, default
  `gemini-helium`) or `ANTHROPIC_API_KEY` is set. An answer that can't be read returns
  `{error}` and keeps the saved list. Accepting = the normal merge call.
- `GET|POST|DELETE /api/admin/bans` `{kind: email|device|fp, value, reason}` or
  `{items: [{kind, value}], reason, who}` (at most 300) — blocked accounts and
  devices. `items` are saved together or not at all, with the same `at` and
  `who`, so the list can show them as one person. Banned visitors get 403 on `/d/`, `/s/`, session
  creation and share listing/downloads (cached 30 s per isolate). Only
  `email` values are lowercased; device and fingerprint ids are matched exactly.
- `POST /api/session` accepts `uploaderAlias`; per-uploader folders become
  `Name -- Alias`. A signed-in Google account names the uploader even on
  links that do not require sign-in.

Pages under `/d/` and `/s/` set an anonymous `hd_did` cookie (random 24 hex,
HttpOnly, 400 days). Events carry it as `d` and the signed-in Google e-mail
as `e`, the FingerprintJS id (client-set `hd_fp` cookie) as `p`; the Durable
Object's `identities`/`aliases` tables link device and fingerprint to the
account so older anonymous events are attributed once it signs in.

### share-index (`/api/admin/share-index/*`, `/api/admin/media/orphans`)

Folder stats + thumbnail pre-warm per gallery share (design spec §2/§4/§8.3).

- `GET /api/admin/share-index/jobs` - last 20 jobs with progress; `chunk` is
  the subrequest budget per invocation (`INDEX_CHUNK`); each chunk also stops after `INDEX_CHUNK_MS` (20 s) because background continuation is cut off at 30 s.
- `POST /api/admin/share-index/run` `{slug, full?}` - "Process now". `202`
  when a job started, `200 {started:false, reason:"already indexing"}` when
  that share is mid-walk (the lock is per share).
- `POST /api/admin/share-index/jobs/:id/continue` - runs one more chunk. The
  Worker calls this on itself after every chunk; the nightly cron resumes any
  running job that stalled.
- `GET /api/admin/share-index/status/:slug` - `{pointer, active, last}`.
- `POST /api/admin/share-index/check-changes` - force the change check. Reads
  at most 5 pages; when more remain it saves the next page token and
  answers `behind: true`, and the next check continues from there. While the media
  bucket does not answer it gives `skipped` and keeps the token.
- `POST /api/admin/media/orphans` `{cursor?, dryRun?}` - deletes R2 media
  objects no indexed share references (one bucket page per call; loop while
  `cursor` is returned). Answers 409 `{error, unready}` while any active
  gallery share has no complete index or an index job running.
- `GET /api/admin/share-index/previews/pending?limit=&shards=&shard=` -
  files in indexed shares that want a WebP preview-equivalent (RAW / HEIC /
  TIFF, or decodable images ≥ 50 MB) and have none for their current
  revision. `PUT /api/admin/share-index/preview/:fileId?rev=` uploads the WebP
  to Drive (`_share_previews`) and records its id in the index through the
  LiveTracker Durable Object, one batch of PUTs at a time; `POST
  /api/admin/share-index/preview-report` merges a runner batch into KV
  `share-previews:index` (gain-map HDR files are recorded as "keep the
  original"); `POST /api/admin/share-index/previews/run` dispatches
  `transcode-share-previews.yml`. Listings then carry `previewImage`,
  `previewImageUrl`, `previewImageBytes`, `heavy` and point `thumbs.max` at
  the WebP.
- `GET /api/admin/share-index/thumbs/pending`, `GET .../thumb-source/:id/:variant/:rev` (`204` when R2 already has a WebP, else Drive's JPEG), `PUT .../thumb/:id/:variant/:rev` (WebP) - the runner's WebP thumbnail loop.
- `GET /api/share/media/.../preview-webp/...?dl=<name>` serves the WebP as
  an attachment; `POST /api/share/zip-ticket` accepts `format: "webp"` and
  pulls previews from R2 for files that have one (originals otherwise).
- `POST /api/admin/links` accepts `createShare: true`: the folder is created
  synchronously and a gallery share (same slug, sign-in, PIN, expiry) is
  created on it and indexed; the response adds `share: {slug, url}` or
  `shareError`.
- Shares carry `indexSchedule` (`daily|weekly|monthly|null` = global
  `INDEX_SCHEDULE`) via `PATCH /api/admin/shares/:slug`; creating a gallery
  share starts its first index immediately.

Storage: KV `share-index:jobs` (written at job start/end only), KV
`share-stats:<slug>` pointer, R2 `stats/<slug>.json` (folders),
`stats/<slug>.files.json` (file rows), `stats/<slug>.job.json` (cursor), KV
`changes:cursor` (one Drive change token for the app).

### Share ZIP (`/api/share/zip*`)

`POST /api/share/zip-ticket` `{slug, pin, files: [{dl}], format?}` ->
`{ticket, url, expiresAt, count, blocked}`; `GET /api/share/zip/:ticket`
streams the archive. The ticket lives 15 minutes and a selection is cut at
1000 files.

With `track: true` the ticket lives 2 hours, the response adds `bytes`, and:

- **Folder scope.** `{slug, pin, format?, track: true, all: true,
  folderToken?, direct?: true, except?: [fileId]}` takes every indexed file in the share (or
  under that folder) that the share's folders reach today. Entry names keep the
  folder path below the scope (`Day 1/IMG_1.jpg`). `direct` leaves subfolders
  out. Adds `complete` (`false`:
  the index is partial and files may be absent). `409 {error: "not indexed",
  indexed: false}`; `400` for redirect shares.
- **Limit.** Over 1000 files (after `except`), scoped or selected: `413
  {error, count, limit: 1000}` and no ticket.
- **Download.** A file that will not open is tried twice, then left out and
  listed in `MISSING FILES.txt`. A file that breaks midway aborts the archive.
- `GET /api/share/zip-status/:ticket` -> `{state: "waiting"}` or `{state:
  running|done|short|failed|cancelled, sent, total, files, missing: [names, max
  50], missingCount}`. `sent`/`total` are file bytes. Updated at most once a
  second and every 2%. Held in memory only: it can read `waiting` again later.
- `POST /api/share/zip-cancel/:ticket` -> `{ok: true}`. A running download
  stops at its next report.
- **Retry.** `{slug, pin, track: true, retry: "<ticket>"}` -> a new ticket for
  the old one's missing files after `short`, and for all of its files after
  `failed`, `cancelled` or no final status (browsers discard a broken ZIP); `400
  {error: "nothing to retry"}` after `done`; `403` for another share's ticket;
  `410` if a folder has been taken out of the share since, so start over.

Status and cancel need only the ticket (`404` unknown or untracked, `503` when
the status tracker does not answer). Blocked
visitors get `403` on all of these.

### `GET /api/admin/upload-sessions/:slug?type=&file=&since=&limit=`

Per-file upload telemetry for one drop, grouped by browser session (30-day
DO table `telemetry_batches`), filterable by event type and file name.
`GET /api/admin/share-index/gaps/:slug` lists subfolders a completed index
never walked and folders that are simply empty.

`POST /api/admin/share-index/dedupe` `{slug, folder, dryRun?, limit?}` finds files
with the same Drive md5 and size inside one indexed folder subtree (`folder`
is an id, path or name). The oldest copy stays; with `dryRun:false` the rest go
to Drive's trash (recoverable for 30 days) and a targeted job drops them from
the index. Name-only matches are listed under `nameOnly`, never touched.

`POST /api/admin/share-index/thumbs-report` is the WebP thumbnail runner's
progress report (`{runId, shard, shards, made, had, failed, bytesIn, bytesOut,
total, finished}`), merged per run into `share-thumbs:runs`.

### Pipelines (`/api/admin/pipelines`)

`GET /api/admin/pipelines` is the admin **Pipelines** tab: share-index jobs
with their live cursor (phase, chunk, folders/files walked, warm progress,
queued folders, pending changes), the RAW/HEIC preview runner (indexed, kept
original, pending, last runs), the WebP thumbnail runs, video previews, the
image-archive job, the Drive change feed cursor and the last orphan sweep.
With `GITHUB_TOKEN` set it also lists recent GitHub Actions runs of the three
transcode workflows with per-shard jobs for the active ones.
`github.off` lists the kinds whose workflow GitHub does not run at the moment.
The nightly cron switches on those that GitHub stopped for inactivity.

The answer has `alerts` too: `{checkedAt, open: [{id, name, text, at}]}`, what the watcher
(`src/job-alerts.js`) found, or `null` before its first look.

`POST /api/admin/pipelines/cancel` `{runId}` cancels a GitHub run.

### `GET /api/admin/thumb/:fileId`

Returns Drive file preview metadata for admin-side preview/open actions.

### `POST /api/admin/drive/merge-folders`

`{name, dryRun?, limit?}` folds duplicate copies of one of the app's own
system folders (`name` is `_share_previews` or `_previews`) into the oldest
copy: each duplicate's children are moved (Drive ids are unchanged, so every
stored reference stays valid) and the emptied duplicate is trashed. `dryRun`
defaults to `true` and only counts. At most `limit` (default 200, max 500)
files move per call; repeat until `remaining` is 0. Also re-points the cached
folder id in KV at the keeper. Returns
`{name, dryRun, keeper, duplicates, moved, trashed, failed, remaining}`.

## Environment

Secrets:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REFRESH_TOKEN`
- `ADMIN_TOKEN`
- optional `RESEND_API_KEY`
- optional `NOTIFY_TO`
- optional `NOTIFY_FROM`
- optional `GITHUB_TOKEN` — fine-grained PAT (Actions: read & write on this
  repo) so the admin "Run now" button can dispatch the preview transcoder
  and show the active run. Without it, queued work waits for the schedule.

Vars:

- optional `DRIVE_PARENT_ID`
- optional `GITHUB_REPO` — `owner/repo` for the transcoder workflow
  (default `DhakadG/husky-drop`).
- optional `LINK_SLUGS` — comma-separated existing slugs for admin overview
  recovery/fast-path when KV list quota is exhausted.
