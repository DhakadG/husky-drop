# Changelog

Newest first. Read this before touching the project — it says why things are
the way they are. Goal-by-goal status for the September round lives in
[archive/STATUS-2026-09.md](archive/STATUS-2026-09.md); design lives in [ARCHITECTURE.md](ARCHITECTURE.md).

## 2027-01-01 — When R2 is switched off, say so

- From 29 December to 1 January Cloudflare refused every R2 call ("Please enable R2", 10042). The album index, the backup and the Google Photos job failed, and so did the job watcher, which reads the library state from the same bucket. So no mail went out for three days. It now reports "Cloudflare storage (R2)" as its own line and still looks at the rest.
- The Drive change feed kept running without the bucket. No album could tell which files were its own, so 250 changes at a time counted as "0 shares affected" and the cursor moved past them. It now waits until the bucket answers. The daily full walk picks up what was skipped.

## 2026-12-24 — Copy a shared shoot to my Drive

- "Copy to Drive" on `/library/get` puts the chosen folders and files of a shared link into a folder of the owner's Drive. Google makes the copies, so no bytes pass through the browser or the Worker.
- The page asks folder by folder, ten files at a time and one request after another. Google's limit is on the account: more at once only brings more refusals.
- Each copy carries the ID and version of its original (`appProperties`), and the Worker looks before it copies. So a lost answer, a stopped copy or another try tomorrow does not copy again what is there. (An answer lost while Google still works on a big file can end in a second copy; nothing is lost.) A file that changed since then is copied beside the older copy; nothing is replaced or deleted.
- When Google says "too fast", the page waits up to two minutes and tries again. When that does not help, it says so: Google copies at most 750 GB a day for one account.
- "In your Drive" is said only when it is all there. Folders that could not be read, files that the owner protects and files that Google refused are named, because somebody may delete the original on the strength of it. The download manager does the same.
- The copy keeps the file's date. It stays out of the timeline unless the owner unticks that, by a rule for the new folder.

## 2026-12-24 — Get a shoot from a shared Drive link

- New page `/library/get`, for the owner. Somebody shares a Drive folder with hundreds of gigabytes of footage; the owner pastes the link, ticks folders and files, and switches file types on and off. The files that cameras write for themselves (XML, THM, LRV, LRF and the like) are left out from the start. A choice for a type is remembered for the next shoot.
- The page reads the folders itself, four at a time, and shows what it has so far. The Worker keeps nothing: `GET /api/library/get/open` and `/list` pass Drive's answer on. `open` comes first, because Drive answers a folder that is not shared with us with an empty list.
- Older links carry a resource key. It goes to Drive in its own header, for the folder and for shortcut targets.
- **The download manager.** "Download" asks for a folder on the disk (File System Access, so Chrome and Edge) and makes a folder there with the name of the shoot, with the shoot's own folders in it. No ZIP. A queue with one to six files at once, a speed limit, pause, "next", skip and try again; per file and for the whole shoot it shows bytes, speed and time left.
- It goes on after everything we could think of: a dropped line, a change of network that leaves a request hanging (30 seconds without a byte), an ended sign-in, a full disk, a closed tab, a crash. Each request asks for `bytes=<what is on the disk>-` with the ETag of the first answer, and an answer that is not exactly that place of that file is not written. So a file that changed in Drive starts over and never becomes two halves of two files.
- A browser keeps what is written only once the file is closed, and opening it again copies it. So a file is closed at 1 GB, 2 GB, 4 GB and so on: a crash costs at most the part since then, and the copying stays small next to the download. Pause closes it too.
- IndexedDB remembers each shoot: folder, files, and which of them arrived, by ID and MD5. "Go on" continues it, "What's new" reads the folder again and takes only new and changed files. Files that were there before are left alone, also when name and size are the same: cameras use names again, and raw files are often equally long. When a file changed in Drive, the old bytes go before the new version is noted, or a crash in between would mix the two. Two tabs cannot write the same shoot.
- Google's lasting refusals (the file was downloaded too often today; flagged as harmful) now have codes of their own, so the queue does not keep trying.
- What a browser cannot do: keep the files' dates, or compare checksums cheaply. rclone does both. Firefox and Safari cannot write into folders at all; there each file has its own download button.
- The other way out: rclone. The page saves a list of the chosen files (`--files-from-raw`, with the names as they are in Drive) and gives the command. The shared folder goes in as `remote,root_folder_id=…:` and not as a flag, because a flag would hit the target too when that is a Drive. Copies to Drive come next.
- It is a page of its own and not a view of the library: a long download must not end because somebody opened another folder.

## 2026-12-24 — After a second look at today's changes

- A drop link that closes no longer stops files that already have their upload address: they finish. Only files that had not started are stopped, and the toast that told guests to press Retry is gone in that case.
- A change in Drive no longer overwrites the changes that a failed index job still had to read.
- "Load next files" says "200 of 640 shown" only for a folder without subfolders. The total counts subfolders, so in other folders it never came out right.

## 2026-12-24 — Drive that does not answer does not empty an album

When a photo changed and Google Drive did not answer for it (429 or 5xx), the album index took it for deleted. The job now fails and is tried again; only a real "not found" removes a file.

## 2026-12-24 — "Not the same person" is remembered

Dismissing a suggested match on the People page did nothing: the server read the request's content only for POST. It is read for DELETE too, and a dismissed match stays away on the following nights unless it names another account.

## 2026-12-24 — A drop link that closes while someone sends

- When a link closed or was paused midway, every waiting file asked the server, failed and showed its own message. Now the first refusal stops the rest, one notice says that the link closed, and the receipt says to ask the owner instead of "retry before you close this tab".
- "Retry failed" also sent files that the guest had cancelled, and files that were already in Drive. It now sends only what failed.
- A refusal from Google Drive for one piece of a file (403) was shown as "this link is closed". It is now shown as a server problem.

## 2026-12-24 — An index that ran out of steps says so

An album index stops after 5,000 steps so that it cannot run for ever. Such a job was marked done, with files missing. It is now marked failed, with the reason, and the album still counts as not fully read.

## 2026-12-24 — A third of the old stylesheet

`style.css` was written for all old pages and today only the album page loads it. Every rule for a class or id that the album page and its scripts never name is gone: 224 KB became 70 KB. Class names that scripts put together (`pswp__button--…`, `is-…`) were kept.

## 2026-12-24 — The album page loses its old half

`share.js` still held the old album page behind `V3` branches: its breadcrumbs, summary chips, folder cards, "gone" screens and the custom cursor. They could no longer run and are gone, with the parts of `share-fx.js` that served them.

## 2026-12-24 — The drop page loses the old court

The basketball court of the old drop page (glass board, net, bench, scoreboard) was still downloaded and partly updated on every visit, but never shown. Its six modules, two tests, hidden elements and the `V3` branches in `drop*.js` are gone. The page behaves as before.

## 2026-12-24 — Error mails have a ceiling

- The page in an error report is whatever the sender says, so made-up pages could fill the owner's inbox. All pages together now make at most ten mails an hour. Reports that guests write by hand have their own ten. The log keeps everything.
- A crash of the nightly image rules is written to the log, like that of every other nightly job.

## 2026-12-24 — A mail when guests stand before a closed door

- When Google no longer accepts the sign-in to Drive, the check at 08:10 and 22:45 UTC sends one mail, and one when it is back. Until now only the admin pages said so.
- A drop that reaches its limit and pauses itself tells the owner at once, also when its own mails are off. Several files that hit the limit together make one mail.

## 2026-12-24 — No more session replay

Microsoft Clarity is removed. It recorded clicks, scrolling and the content of every page, also of `/admin` and `/library`, and an album handed it the e-mail address and name of a guest who had signed in. The plan for v3 already said that it goes (D3). The privacy page, the content security policy and the settings no longer name it. Cloudflare Web Analytics, which sets no cookies, stays. What Clarity recorded before is kept at Microsoft until the project is deleted there.

## 2026-12-24 — A drop tells guests less

- The check for files that are already there answered with the name of the guest who sent the file, the time and its Drive id. It now says only "new" or "duplicate"; the page never used the rest.
- A finished upload was recorded for any Drive file that carried no mark of a drop, so somebody with the address of a drop could write other files of the owner into its history and mail. The file must now carry the mark of that drop, which is set when an upload starts, after the PIN and the sign-in.

## 2026-12-24 — Live progress only from uploads that started

The connection that carries upload progress asked for no password and no sign-in, so anybody with the address of a drop could show invented uploads on the Live page and start mails about them. A message now counts only for a session that started an upload to that drop, and starting one checks both. A visit in which every file is already in Drive starts no upload, so it no longer appears under Live; it is still in Activity.

## 2026-12-24 — The admin token is in no address any more

The runner that makes video previews opened its live connection with `?token=`, so the admin token stood in a web address, and logs keep addresses. It now goes in the `Authorization` header like every other call of the runner, and the Worker no longer reads it from the address. A run that started before this change loses its live status and goes on working.

## 2026-12-24 — Originals stay out of shared caches

An original that opens in the viewer was sent as `public, max-age=86400`. A cache between Cloudflare and the guest, such as the proxy of a company, was allowed to keep the photo for a day and hand it to somebody else, also after the album closed. Guests now get `private`. The copy in our own edge cache stays `public`, because Cloudflare stores nothing else: it has an internal key, and the Worker looks at the token, the album and the sign-in before it asks for it.

## 2026-12-24 — What the review found before the merge

CodeRabbit read the changes from "Sign out everywhere" to "Upload sessions are recorded again" as one. Fixed:

- **Delete data** could reach the wrong person, when a join finished behind the open question and the page moved on. The question now belongs to the person it names.
- It took a list of favourites by its device, also when the list names another account; and lines of the log with a longer address that ends the same way.
- It could miss what was in memory: an upload on its way, the mail about it, and completed files that a running flush already had in its hands. Those came back after "deleted". No list is written by a flush while a deletion runs.
- **Closing a redirect share** took a folder away from another open share with the same folder. That share's guests then stood before a closed door.
- When Drive opened one folder and refused another, the first stayed public and no share knew. Now it is all or none, for a new share, an edit and a visit. An edit that Drive refuses leaves the folders that were open as they were.
- The nightly job wrote a share back as it had read it, over an edit made in between.
- Library: `2024-13-01` is not a date; a year on "On this day" stays when its picture fails; the map follows a change in height; "See all" counts with the filters that stay on.
- A slow press on "Sign out everywhere" no longer takes a newer one back.

## 2026-12-24 — The gallery and the library open sooner

Measured on a model of a slow phone (200 KB/s, 150 ms, a processor four times slower; middle of three runs, fixture data):

| | before | after |
| --- | --- | --- |
| Gallery, first large picture | 4.6 s | 3.6 s |
| Library, first paint | 1.5 s | 0.9 s |

- `share-v3.html` names its modules and the sheets behind `share-v3.css`, so they load side by side. `share-v3-test.mjs` says when one is missing.
- Swiper loads with the photo viewer, and the backup fingerprint script only when the first one is blocked (`load-script-v3.js`). That is 54 KB less for each gallery visit.
- gsap no longer holds back the first paint of the library.
- Tried and left out: the same list of modules on the drop page and the admin gained nothing that could be measured, and low priority for modules made the content later.
- Left as it is: the fingerprint script keeps a slow phone busy for about a second on the drop page. Starting it later moves that second but does not remove it, and blocking a device depends on it.

## 2026-12-24 — Names for a screen reader

- Each page was scanned with axe-core at 1280 and 375 px, and again with the viewer, sheets and menus open.
- On a phone the plus buttons of the admin had no name, because their words were hidden for everyone. They are hidden from sight only.
- The drop area is no longer a button with buttons inside. A mouse can still press anywhere in it; the keyboard uses "Choose files". Enter on that button no longer asks for the files twice.
- The photo viewer has a name, its thumbnails are buttons again (Swiper called them groups), and its bar is not a second page header.
- The drop page keeps a main heading while files go up and on the receipt.
- A photo without a preview, and a RAW, say so in their name. The map no longer calls its places "Folders".
- Known: the items of an open row menu are outside the page regions. They open from a button and take the focus, so this is left.

## 2026-12-24 — The old pages are gone

- `?ui=2` no longer brings back the pages from before v3. The value is ignored, so old links and bookmarks open the page there is. Commit `01c7854` is the last one that has them.
- 28 files, about 420 KB: six pages, 17 modules of the old admin, two stylesheets and the old droplet icons.
- Before that, each call the old admin made to the server was compared with the new one: nothing is missing. That comparison is how the missing upload sessions were found (below).
- A wrong address below `/admin` goes to `/admin`. It used to go to the old admin.
- Tests that read the old markup are removed or read the new pages; the tests of the engines stay.
- Still there, for a later change: the branches for the old pages inside `share.js` and `drop.js`, the court of the old drop page, and `style.css`, which the gallery and its viewer use.

## 2026-12-24 — Upload sessions are recorded again

- The new drop page did not load `drop-trekker.js`, which reports retries, errors, lost connections and finished files. Since it became the default on 22 December, "Upload sessions" and "Failed" of a drop stayed empty for new uploads. The uploads themselves were fine.
- The page loads it again. It no longer records clicks and where they were: nothing the owner sees needs them. A test holds the page to both.

## 2026-12-24 — A map of the library

- `/library/map` shows where photos were taken, in groups. A group opens closer; when its photos are within about a kilometre they show as photos. Each step is an address, so Back goes out again.
- It is drawn in the page, with lines of latitude and longitude and a scale. There are no tiles from a map service on purpose: with them, that service would learn where the owner's photos were taken. There are no coastlines yet.
- Groups are named after the folders of their photos, so no service has to turn a place into a name. The cards under the map are the same links, for the keyboard and for screen readers.
- Searches have a new filter `at` (`south,west,north,east`): a piece of the map. "Filters" and a typed search on the map stay inside it.
- Rows from before the index kept places show as "after the next nightly read".

## 2026-12-24 — The search understands what is typed

- "Videos of Sana last month" becomes three filters: a type, a person and dates. They show as the usual chips, so each can be taken away.
- It knows tagged people, photos, videos, RAW, favourites, and dates such as "24 Dec 2024", "June 2024", "2019 to 2021", "since 2020", "last week" and "past 7 days". Weeks begin on Monday.
- Folders, file names and cameras were found as words already, so those words stay in the box.
- A folder of the typed name wins, and so does a file name when the filters would find nothing.
- It runs in the page on the index. Nothing typed goes to a server or a model.

## 2026-12-24 — On this day

- The timeline opens with "On this day": one card for each earlier year with photos of today's date. It leads to that day. Without such photos nothing shows.
- Only the date inside a photo or video counts. The time a file came to Drive would put a whole upload on one day.
- Folders kept out of the timeline stay out of it. A favourite is the picture of its year.
- It comes from the index in the page, so there is no new request to the server except the small pictures.

## 2026-12-24 — The index keeps where a photo was taken

- The owner asked for a map of the library. Until now the index only said that a photo has a place, on purpose. Now it keeps the place, rounded to about 100 metres.
- Only the owner's library reads the index. Guests never get these rows: what an album shows of a place still follows the setting of that album.
- The nightly read fills it in. Rows from before have a 1, which means "has a place, not known yet".

## 2026-12-24 — Delete a guest's data

- The page of a person ends with "Delete data". It clears everything kept about them, in every drop and share: activity, sessions, telemetry, log lines, profile and picture, comments, favourites, album mails, and their name in the upload history and the viewer lists.
- It runs inside the live object and first writes what waits in memory. Otherwise the next flush, seconds later, would bring the name back.
- What says who somebody is goes last. When a step fails, the owner presses again, and the same person is still found.
- Files stay in Drive, with the name the guest typed written on them. So a drop that reads its files from Drive again shows that name again. Totals, a block, and a wish for no more album mails stay too. Older backups can still hold the data. The question before the delete says so.
- A device that two accounts used belongs to the one that signed in there last, and is left alone when the other one is deleted.

## 2026-12-24 — Close a link now

- The menu of a drop and of an album has "Close now". Guests see the page of a closed link at once, with the way to reach the owner; Pause says the link comes back. Undo brings the old closing date back, or none.
- Pictures, downloads and ZIP tickets given out before stop too, because each of them asks for the state of the album. A picture the guest's browser already has stays there. A file that is on its way into Drive can still arrive.
- Found on the way: an album that sends guests to Drive opens its folder there for everybody with the address. That access went away on a pause, but not when the album was archived, and after the closing date only when somebody visited. Now it goes with each of them, and the nightly run closes what is left.

## 2026-12-24 — Sign out everywhere

- System > Settings has "Sign out everywhere". A lost phone or a forgotten browser stayed signed in for up to seven days, and the only cure was a new admin token.
- The owner's cookie now says when it was made, and that time is signed. Pressing the button keeps one moment in KV; what was made before it counts no more. Cookies from before this change have no time and still work until the button is pressed.
- Each server asks KV at most twice a minute, because every picture in the library checks the cookie. So it can take up to two minutes until all of them know. The live object knows at once and closes the live connection of open admin pages.
- When KV does not answer, nobody gets in with a cookie. Runners use the token and never ask.
- The moment is not in the daily backup.

## 2026-12-24 — Upload in the library

- The library has an Upload button. In a folder it sends there; on the timeline, Videos, Favourites and the first page it asks which of the folders used last. Folders of other people have none.
- Checked before a byte leaves: photo or video, not empty, not in the folder already (name and size), and room in Drive. The rest goes at once, and the card lists what was left out and why.
- It runs on the engine of the drop page: how many files at once, pieces, resume after a network change. `drop-drive.js` holds what both share. The card stays while the owner looks around; Stop keeps what Drive has, and Go on continues there.
- HEIC and RAW come without a type from many browsers. The type is made from the name, because the library lists only what Drive knows as a photo or a video. The file keeps its own date.
- After a reload the page forgets what was on its way. Picking the same files again sends only those that are not there.
- Drop page: a file above the limit of the link is left out at once. Before, the server's refusal paused the whole queue until the guest pressed Resume.

## 2026-12-24 — Undo or a question before everything that destroys

- These did their work at once and now ask first: cancel a run, stop the video previews, run a rule now, and disconnect Google Photos.
- These have Undo now: "Cancel all" for a guest, and taking a name or a device off an account.
- What already asked or had Undo stays as it is: deleting links and comments, the trash, blocking, the archive jobs, favourites, people and the timeline. Pausing and archiving have Undo, and their opposites are one press away.
- An older fault came out in the test: after a cancel, "Retry" went on from what the browser had sent, and Drive keeps less than that. It asks Drive now. A file canceled before its session existed could also go twice at the same time when it was tried again at once. And a late answer for a session could replace the one in use; the first address stays now.

## 2026-12-24 — A mail when a background job fails

- Before this, a nightly job could fail or stop for weeks, and only the System page knew. Now the Worker looks twice a day at the jobs on GitHub, the backup, the nightly read of the library and the album lists. One mail for each trouble, and one when it is over.
- The watcher runs in the Worker's own cron. On GitHub it would sleep together with what it watches.
- An answer that did not come changes nothing. If GitHub answers nothing two times in a row, that is a trouble of its own, since an expired token looks the same.
- What failed before the watcher existed is not mailed. A mail that Resend refuses goes out the next time.

## 2026-12-24 — New albums close in 14 days, numbers for a run, and one device blocked

- A new share closes in 14 days, as a drop does. This holds for the form, for an album made in the library, and in the server for a request that says nothing about it. "Keep open" in the form, or the switch in the library, leaves it without a closing date. The owner asked for this; before, a gallery stayed open on purpose. Shares that exist are not changed.
- The QR code of a new share is on the page as soon as the share is made. "Print or save" opens the poster and the files as before. The drawing is `qr-v3.js` now, and the library loads its script only when an album was made.
- Video previews: the number of videos in a run and of runners at once can be typed. Empty means automatic. The server keeps to 5,000 and 20, and cuts a broken number to a whole one.
- Blocking lists every account and device, all of them chosen, and each can be left out. A browser fingerprint that a device left out has too is not blocked, since that would block it as well. The dialog says that a device alone is easy to get around. Somebody with a part blocked shows as "Partly blocked", and "Block more" lists what is still open.

## 2026-12-24 — Choose many photos with Shift or a drag

- In the library, in albums and on the video previews page, Shift and a press choose everything from the last one up to there. A drag with the mouse does the same, and going back gives the others their old state.
- In the library, Shift or holding a photo with a finger starts choosing by itself. Before, Shift did nothing until "Select" was pressed, and there was no way to drag. The old previews page had both, and the new one had lost them.
- The mouse drags only while choosing, so a photo can still be dragged out of the page otherwise. An album without downloads stays without choosing.
- All three use `choose-many-v3.js`. Holding, and scrolling at the edges, come from `share-selection-engine.js`, as in albums before. Fingers in albums work as they did.
- Tried in Chrome with real mouse and touch input on the sample pages.

## 2026-12-24 — The drop page finds the upload speed by itself

- `drop-speed.js` measures what really goes up each second and looks for the fewest files at once that fill the connection. More at once stay only when they bring more. Before, the number grew on every steady connection, also when that brought nothing.
- The size of the pieces follows the speed of one file, about 12 seconds each, always a multiple of 256 KB. Before, the size could be no multiple with some numbers of files, and Drive then started the file again.
- When the connection becomes much faster or slower, the search starts again, and files that are too many stop and go on later from where Drive is. A request that dies on a fast connection is noticed after 6 seconds, was 20.
- A lost network costs a file none of its retries, also when the phone does not say that it is offline: then nothing moves for any file, and each asks again every few seconds. Back online, requests from before are dropped at once and go on from where Drive is, and only failed files start again. Before, files that the guest had canceled, or that were in Drive already, went too.
- Speed counts bytes that went, so a resumed file no longer shows as a jump.
- The speed presets are gone, and drops that had one use the engine too.
- One file still uses one lane, because Drive takes the pieces of a file one after the other. So a single big video is as fast as one connection to Google is.
- Tried in Chrome with 160 files of 24 MB and a slowed-down stand-in for Drive (40 MB/s, then 1.5 MB/s, offline, then 40 MB/s again). In the first ten seconds after the return: 12 to 26 MB/s in three runs, was 0.1. In the next 15: 29 to 35 MB/s, was 3. On a connection that does not change, it is about as fast as the old automatic mode. Not yet tried: a real phone that leaves Wi-Fi.

## 2026-12-23 — Google Photos: choose the album, and see what went where

- Each part of a send has a list of the albums that Arukura made, with "New album" on top. Before, there was a text field behind a small button, and a name decided between an old and a new album. Two albums of one name could not be told apart, and a new one of an old name was not possible.
- The album is chosen by its key now. When it is not there any more, the server refuses, because photos in the wrong album cannot be taken back by the app.
- The album that a part went into last time is chosen already: a whole folder, a subfolder, or what one camera took. An album that held only a piece of it is not suggested.
- "What went where" lists each album with its folders, the number of files and the day. The list of jobs keeps 30, so this record is kept apart from them, and it stays when an album is deleted. It was made once from the older jobs.

## 2026-12-23 — The fill-in dialog of Google Photos helps now

- The picture in the dialog was broken: it asked for a size that the server does not have. The fixture server took any size, so nobody saw it. It is as strict as the real one now.
- The dialog was empty when the photos around were of several days. It now starts with the time of the nearest dated file, and says that this is a guess. Such a guess is never part of "Use suggestions", because that goes on into Drive.
- The camera is suggested too, when all photos with a name like it agree, or all in the folder. Pictures from messengers and screenshots get none. Maker and model come from the file of a neighbour.
- Up to four files beside it are shown with their time and camera. A press takes the details of one.

## 2026-12-23 — A sign-in page of its own

The owner's sign-in was a small card on an empty page, and it always led to the admin.

- It is a station now, like the front page: a departure board to choose where to go, the sign-in as a ticket, a signal that shows how far you are, and a train that leaves when you are in.
- **It brings you back.** When a session ends in the library or on an admin page, the sign-in names it and returns there. The server accepts only addresses below `/admin` and `/library`. The lock page of the library is gone.
- **Shared device:** the session ends with the browser, after 12 hours at the latest.
- After too many wrong tokens the page counts down. It also says when the device is offline or Caps Lock is on, and helps a guest who came to the wrong door.

## 2026-12-23 — Small marks on the photos instead of badges

On small tiles the length badge covered the whole width and was cut off, so 1:05:00 read as 05:00. RAW had a box of 28 px, and "no preview" was a dark column.

- All marks are in `tile-marks-v3.css`, for the library and the albums. They have no boxes: white signs on a soft shade in the corner bottom left. The right side belongs to the buttons.
- They follow the width of the tile itself (container queries), not of the window. Under 56 px the digits go, and a line stays that is as long as the video on a scale from a second to an hour.
- RAW is a word now, and RAW+ is a RAW with its JPG or HEIC. "New" is a dot, Live Photo is its sign without the word. A file without a picture shows one quiet icon.

## 2026-12-23 — Clips of one or two seconds show again in the library

Three things hid short videos, all of them for the same reason: a short clip is over before the slow way is done.

- Drive makes no picture for a copy shorter than about a second, so the tile said "no preview" although the video plays. The page now takes a frame of the video itself, when Drive has none.
- A browser asks for an original in three parts and Drive takes about a second for each. A clip on the real library started after 3.6 to 9 seconds. An original up to 12 MB now comes whole in one request, in about 2.4 seconds, and stops when the mouse leaves. Clips under 3 seconds load once the page rests on them, at most four on a screen.
- A clip of 0.4 seconds was labelled 0:00. It is 0:01 now.

## 2026-12-23 — A page to fill in missing dates and cameras

"Without a date inside" and "Photos that name no camera" on the review page now list each photo with its picture. The owner takes the suggested date, fills in an own one, sends the photo as it is, or leaves it out.

- A suggestion always says where it comes from: the name of the file, the photos before and after it, or the folder. When those are of different days there is none.
- Filling in is kept on the device. Writing into Drive is a step of its own, first with one photo.
- A photo that was not written says why. Sending says how many filled-in details are not written yet.

## 2026-12-23 — Missing dates and cameras can be written into photos

Google Photos puts a photo without a date on the day of the upload, and its API cannot set one. The date has to be inside the file. The new job writes what the owner filled in and confirmed, into the photo in Drive. This changes the rule "Drive is only read": an import still only reads, and a confirmed detail is written.

- exiftool adds only what is missing, without encoding the picture again. The picture's data is compared for each photo, and a workflow proves it on real tools for each kind of file.
- The old version is kept in Drive before anything is written. Only the owner's files are changed; a file of somebody else gets the date in the copy that is sent.
- New bytes mean a new checksum, so the ledger of sent photos, "keep on purpose" and the library's date are told first. Exact copies are written together.
- Dates are not written while photos are sent, and the other way round.

The write to a real Drive is tested against a stand-in only.

## 2026-12-23 — Videos stand on the day they were taken

Drive tells no recording date of a video, so the timeline and the albums used the day of its last change. A nightly job (`video-dates.yml`) now reads the date from the files themselves with ffprobe. Drive is only read.

- Dates are kept by the content of a file (checksum and size) in `library/video-dates.json`. Copies share one, and a changed file is read again.
- iPhones write the time zone, so the clock where the video was taken is used. Other files give a moment in UTC, shown in the time zone of the browser. Some cameras write their own clock there and call it UTC; those videos can be some hours off.
- "Not read yet" and "has no date" are different. Only the second shows a video under *Without a date inside*.
- `GET /api/admin/images/source/:fileId` now passes `content-range` on. Without it ffprobe reads a video from start to end to find the details at its end; with it, a file of 234 MB took two short requests more.

## 2026-12-23 — Several folders go to Google Photos together

The page listed top folders only, one at a time. It is now a tree with a search field, and any number of folders and subfolders can be ticked. They go into one album, one for each folder or one for each camera. A file that two of them hold goes once.

One album over several folders has the name of the folder they are all in, or of the first one. It goes by that name, so it is added to when it is there already.

## 2026-12-23 — The owner chooses the Google Photos album

An album was always named after its folder. *Album* on the review page now takes any name, and offers the albums that Arukura made before. A folder can so be added to the album of a trip, and folders that belong together end in one album.

- `jobs.json` keeps the name of each album. Names of older albums are read once from the plans of their jobs.
- An album with a chosen name is known by that name and not by its folder, so sending another folder there adds to it.
- Google lets an app add only to albums that the app made itself.

## 2026-12-23 — Copies can go to the trash where you see them

- The review for Google Photos trashes the skipped copies of a folder, one or all. The file that goes is the one that stays in Drive, so the two pages cannot disagree. It is the same question, trash and *Undo* as on the page of duplicates.
- It also shows which files are in another folder as well. Most copies in a real Drive are.
- A folder says how many of its files are in Drive more than once, and `/library/duplicates?group=in:<folder>` shows only those.
- A copy that waits in a Google Photos job is not trashed until it was sent (409, code `sending`).

## 2026-12-23 — "To Google Photos" shows every file that does not go

"Stays out" was a list of counts. "Not going" now opens each reason and shows the files: what the owner left out, what is hidden from the timeline, second copies, RAW files, other formats and files that are too large. For copies it shows which one goes and which are skipped, and the owner can send the other one. The bytes are the same, so both cannot go.

- "Maybe not these" can be opened too, and has two new groups: photos without a date inside and photos that name no camera. The notice about dates opens the first one.
- Videos under 3 seconds are the last suggestion about what a file is. They are often worth sending.
- Of two copies the owner's own goes before one of somebody else, which is also the rule on the page of duplicates.

## 2026-12-23 — The timeline has a header for each day

The timeline was grouped by month only. Each day now has its own header, and it stays at the top while its photos scroll by. Search, favourites and videos keep months, because their results are spread over years. The width of the grids is asked once: with 150 days, asking each grid made the browser lay out the page 150 times.

A video stands on the day of its last change in Drive, because Drive tells no recording date.

## 2026-12-23 — Folders shared by link are in the index

The index of the library missed the files of most folders that other people share. It asked Drive for 20 folders in one question. Drive then leaves out folders shared by link and gives no error: one folder alone gives its files, two together give none. Each folder now has its own question, 20 at the same time. Search, the timeline, duplicates and "To Google Photos" see the files after the next full read.

## 2026-12-23 — Job logs hold counts and short reasons only

The jobs for previews, thumbnails and the image archive follow the same rule as "To Google Photos" now: a log says how many, how large and a short reason, and nothing about a single file. What failed is on the admin page, which gets it from the reports to the Worker; thumbnails report counts. A crash shows the lines of code without the text of the error. A test reads what every runner prints.

## 2026-12-23 — The folder list of "To Google Photos" counts subfolders

Most folders in the list said "0 photos". The number counted only the files directly in a folder, and photos of a trip are often one level down. It now counts the subfolders too, and folders with nothing to send are not in the list.

## 2026-12-23 — A daily backup of what only Arukura knows

Links, albums, people, favourites, comments, rules, settings and the list of Google Photos jobs were in Cloudflare only. A mistake there could not be undone. They now go into one file in the owner's Drive each day at 08:10 UTC: `_backup/arukura-state.json.gz`. It is the same file each time, and Drive keeps its versions of the last 30 days.

- When a part is suddenly less than half as large, the older file stays and a new one starts beside it. The log in the System tab says so.
- A read that fails stops the backup, so a half-read copy never replaces a whole one.
- PINs and account keys are left out. A link that had a PIN comes back paused.
- The file holds names and e-mail addresses, so nothing is written when the folder is shared with others.
- The mark for each photo that was sent to Google Photos is not in it yet: that is one object per photo and needs a job of its own.

`scripts/backup-test.mjs` fails when the app saves a new kind of key in KV and nobody decided whether it belongs in the backup. How to put things back is in the runbook.

## 2026-12-23 — A design check of the new screens

Sixteen screens were judged from pictures of sample data. What scored low is changed:

- **Activity on a phone** showed one guest under six rows of filters. The kinds are now one row that scrolls, and the four lists open with "Filters", which says how many are set. On a desktop everything is on one line.
- **To Google Photos:** the way back is above the title, and the button to connect or start is beside the choice of albums. The albums have a heading.
- **People:** the line under a name has room, and "Blocked" is a mark beside the name, on phones too. A guest known only by the device was never marked.
- **Smaller things:** numbers use the full width on Jobs and Video previews, bars and device facts line up, the folder picker shows its main button only when it can be pressed, the Info panel closes with an arrow, "Save offline" has its words on a phone, and the library on a phone has one search button.
- The line beside the name on a drop page is hidden when the link does not open. The page says why.

## 2026-12-23 — The last small gaps

31 rows of `docs/v3/FEATURE-GAPS.md`. Three stay open: W-234, W-290 and W-336.

- **"Make all now" on Video previews makes all.** It sent no number, and the server then takes 40. A run for chosen folders or videos is now as big as the choice; it was filled up to 40 with others.
- **Jobs say more:** past runs under Thumbnails and Album lists, how many runners are finished, an album list that is not complete or older than its folder, what is running now, and a count while old previews are cleaned up. It was all in the answer of `GET /api/admin/pipelines` already.
- **Video previews** show what the previews weigh, what was asked for, previews without a video, the speed of a run and what it just finished. The failed videos of one run can be tried again together.
- **Image archive:** photos per kind, the largest ones, what is done before in each folder, the settings of a job and a link to its log.
- **People:** a line under each name with opens, files, downloads, errors, devices and place, or Blocked. In Activity it is the device and the details.
- **Guests:** the drop page says beside the name whether it is live or offline. A wrong password shakes the card of an album again, unless the device asks for less motion.

## 2026-12-23 — What the code review found

**Google Photos**

- **Each request to Google counts once.** A run reports how many it made since it began, and the server adds the difference, so a repeated call or a lost answer no longer shifts the day's number. A file that does not fit into the day any more waits for the next one instead of failing.
- **Stop in the middle of a batch** no longer turns its files into failures; Continue takes them again. Every change of a job looks at its state in the same write, so the nightly wake cannot undo a Stop.
- **Two photos with one name in a batch** get different names at Google, so a lost answer cannot swap them. A file or an album counts as gone only when Google says so, not when it is busy.

**Pages**

- **Activity:** ranges are whole calendar days, also when the clocks change; two uploads that end together both count; the search finds the number of files that the line shows; "Most events" counts events and keeps two guests with one name apart. `/admin/activity` opens this tab.
- **A guest's "Files viewed"** covers 90 days, like the other numbers. It used to stop at the last few hundred events.
- **Live uploads:** files that were in Drive already are not "left", and failed ones are not "on the way".
- **A link with its own page colour** has text in all three strengths that can be read on it, also in browsers without `light-dark()`.
- **An upload that ends in a hidden tab** is noticed there, so the receipt shows the right time.
- **The To Google Photos page** keeps the keyboard on the same control when it is drawn again, keeps asking after a failed refresh, and says when a folder has more than 50,000 items.

## 2026-12-23 — The library's Info panel shows the camera details

- **Shutter, aperture, ISO and everything else the camera wrote** are in the library's Info panel, as in an album. They were only in albums.
- **One reader.** `fileInfo` in `src/share-media.js` answers for both; an album still hides the place when its owner said so. The panel parts moved to `share-viewer-details-v3.js`.
- **On a phone** a folder's page no longer slides sideways, and the search bar keeps its buttons at full size.

## 2026-12-23 — Folders are quicker to pick

Six rows of `docs/v3/FEATURE-GAPS.md` (W-221 to W-246).

- **Paste a Drive folder link or ID** in the picker, take one used lately (kept in the browser as `lhdb_recent_folders`, like the old pages), choose a row without opening it, or add several to a share in one go.
- **The server checks a pasted folder.** `GET /api/admin/drive/folders` answers 400 with a sentence for a file, a folder that is gone, and My Drive itself. A folder that somebody shared with the owner has no visible parents; it used to be left out of the path, so it could not be chosen.
- **Share this folder** on a new drop and in a drop's menu opens New share with the title and folder filled in. A share that was started earlier is kept, and offered, until something is changed.
- **The new link is copied by itself** where the browser allows it.

## 2026-12-23 — The lists say more, and lead to what happened

Thirteen rows of `docs/v3/FEATURE-GAPS.md` (W-188 to W-238).

- **Under the name of a drop or a share** are the facts that are set or happened: closing date, password, opens, upload visits, limits, files viewed, downloads, and what the index is doing. Nothing is shown for a zero. `public/admin-lists-data-v3.js` makes them, so the list and the page of a share say the same.
- **"Views" of a share are called opens**, as for drops, because files viewed now stand next to them.
- **View activity** in the menu of a link opens Activity for that link only. The address is `/admin/people?ui=3#drop:<slug>`, so it can be bookmarked.
- **Home** has the totals of all time. They cover the links that still exist; a deleted link takes its numbers with it.
- **The QR window** can copy, open and send the link, and save the code as SVG.
- **A drop's page** shows opens, upload visits, each guest's part, and a bar for every limit that is set.

## 2026-12-23 — The log says what is new

Four rows of `docs/v3/FEATURE-GAPS.md` (W-352, W-353, W-356, W-357).

- **Unread errors** of the last day are counted in the nav and on the Log tab, and listed by area above the log. They are asked for apart from the rows, because the rows follow the page's filter.
- **What is read is kept in the browser** (`hd_log_read`, the name the old pages use), so marks made there still count. Another device has its own.
- **Select** picks entries, with Shift for a range, to copy them or mark errors as read.

## 2026-12-23 — Activity and guest profiles tell the whole story again

Twenty rows of `docs/v3/FEATURE-GAPS.md` (W-258 to W-295).

- **Activity shows one card per person and day** with what they did in one line, and every step when opened. The flat list is one press away.
- **More counts as activity:** files viewed, uploads that started, files that could not be sent, drops that paused themselves, and the owner's own changes, which say "You". `SAY` in `public/admin-activity-data-v3.js` is the list. Progress, clicks and timing samples stay out.
- **Filters:** person, link, days, order, and chips for opens and downloads. A drop and a share can have the same slug, so links are kept apart by kind. "Today" starts at midnight for the reader; the server's days are UTC, so one more day is asked for. The numbers above the list follow the filters.
- **A guest's page** has their devices with network, screen, language and warnings, the drops and shares they used, and all numbers. A device that another account also uses is counted, not listed.
- **One big upload no longer hides everybody else.** The server gives the newest 200 events of a day, and the pages write up to five measurements per file sent, so 50 files could push out every visit of that day. Measurements (`EVENT_NOISE` in `src/util.js`) now count apart, for a day, for a guest and for the newest events. The page says when a day still had more.
- **Errors** on a guest's page also count files that could not be sent.

## 2026-12-23 — Home shows live uploads in full again

Seven rows of `docs/v3/FEATURE-GAPS.md` (W-251 to W-257).

- **A live row** has the percentage, the speed of the last minute, every file on its way with its own bar, how many wait, and links to the drop and its Drive folder. An upload that stalled can be taken off the list here.
- **Above the rows:** the speed of all uploads together and the files left. The nav says how many people are sending.
- **Finished this hour** lists what arrived and what stopped half way. `GET /api/admin/overview` gives it as `recent`, so it is there before the socket is.
- **Rows keep their place** (oldest first) and are written in place (`public/admin-live-v3.js`). They used to be sorted by the last message, so two uploads changed places every second, and a link in a row would have lost the focus.

## 2026-12-23 — The drop page tells guests everything again

Twelve rows of `docs/v3/FEATURE-GAPS.md`.

- **The list of files stays once sending ends.** It used to disappear with the last file, and with it "Upload anyway" for files that were already in Drive and Retry for canceled ones. The receipt no longer repeats failed files in a card of its own.
- **Progress:** percentage, speed, time left and the clock time it will be done, on phones too. A row says how much was sent, and why it waits. Skipped and canceled files no longer hold the train back.
- **The receipt** tells how long sending took. Time between a receipt and a retry does not count.
- **Phones** have the filters, and names get the full width of a row.
- **The owner's colours** paint the two halves (`stationColours` in `public/link-theme-v3.js`): the page colour the board, the accent the coach. Ink, lines, buttons and warnings follow, so they can always be read. Without a choice nothing changes.

## 2026-12-23 — Albums get back what the redesign dropped

Eleven rows of `docs/v3/FEATURE-GAPS.md`. Most of the engine was still there and no longer connected.

- **The owner's look:** accent, page colour and background picture count again (`public/link-theme-v3.js`). The page colour decides between light and dark, cards follow it, and a colour that nobody could read on it is moved until they can.
- **Folders:** cards show photos, videos, folders, size and last change, with the hover card for the rest. Every folder above the open one is a button.
- **View:** a slider for every tile size, five strengths of zoom on hover, sizes beside file names.
- **Phones:** search, View and Select stay in reach and hide while scrolling down. Each photo has its download button.
- **Header:** folder count, and days left once an album closes within two weeks.

## 2026-12-23 — Folders go to Google Photos as a job run

*Send* on the review page starts a GitHub job like the ones for previews. It goes on with the page closed, shows its progress there and under Jobs, and can be stopped and continued.

- **Try 50 first:** the first time, a sample from all albums is the main button, because no app can delete in Google Photos.
- **Nothing twice:** each file is noted by checksum before Google is asked to make it. When an answer is lost, the album is read before trying again. Sending the same folder later adds only what is new.
- **No Google key on GitHub:** the Worker opens an upload address for each file and makes the items itself. The runner only moves bytes, in pieces, so long videos need no disk. Its log is public and holds counts and codes only.
- **Originals:** everything goes as it is, except JPEGs of 10 MB and more, which become 16 megapixels when that saves at least a fifth. Date, place, camera and colours stay. HDR and motion photos are never touched.
- **Google's limits:** at 9,000 requests a day the job waits and goes on when Google counts anew, at 08:10 UTC. That is a second cron of the Worker, which does only this. One job at a time, because Google wants one caller for each account.

## 2026-12-23 — See what of a folder would go to Google Photos

*To Google Photos* on every folder of the library. It is a look only: nothing is uploaded yet.

- **Left out by itself:** what is kept out of the timeline, RAW files, second copies of the same file, and what Google Photos does not take. Each kind is listed with its number, so nothing disappears silently. Copies are compared inside the chosen folder only, or a photo whose kept copy is elsewhere would be missing from the album. Of two copies the one in a subfolder stays, because subfolders often say who took it.
- **Offered, not done:** screenshots, pictures from messengers, the moving half of Live Photos, videos under 3 seconds and very small pictures go out with one press each. Any single photo too.
- **Albums:** one for everything, one for each subfolder or one for each camera. The choice is kept on the device.
- **Said before, not after:** photos without a date inside, too little free space in the Google account, and albums over 20,000 items.

## 2026-12-23 — Google Photos can be connected

The first step of sending albums to Google Photos. Settings has a card that connects, checks and disconnects. Nothing is uploaded yet. The whole plan with Google's limits is in [GOOGLE-PHOTOS.md](GOOGLE-PHOTOS.md).

- **Its own permission:** the same Google client as Drive, but a separate token that can only add photos and change what this app added. It is encrypted in R2 and stays in the Worker, because the jobs run on GitHub in a public repository.
- **The return from Google:** the admin cookie is `SameSite=Strict` and does not come along, so the callback trusts only a signed state of ten minutes and the owner's address. It shares the return address of admin sign-in, so Google Cloud needs no new one.
- **Disconnect does not revoke:** Google may end the Drive permission of the same client with it.

## 2026-12-23 — A logo you can see, and it moves

- **Larger, and one rule for all pages:** the mark is 32px with the name in capitals beside it, where it was 24px with small text. On a phone the library keeps five 44px buttons next to it.
- **The palindrome:** in capitals the name reads the same both ways. Every 12 seconds the door rolls up and becomes the bar of the A, a light runs from the K to both ends, and all of it goes backwards. The logo rests in between, while a dialog is open, and for people who asked for less motion.
- **Icons:** every v3 page now has the same tab icon, a PNG for browsers without SVG icons, and the home-screen icon; the admin still showed the old droplet. The tab icon has a larger mark, because the door blurred at 16px.
- **[BRAND.md](BRAND.md)** has the rules and the files.

## 2026-12-23 — Six small sounds

- **Made in the page:** `sound-v3.js` builds six tones with Web Audio: tap, on, off, open, done and error. Nothing is downloaded and there is no new dependency. "Off" is "on" played backwards.
- **Only after a press:** one listener for the whole page. Keys that move through photos, background checks and hover stay silent, and so does everything while a video plays aloud or the slideshow runs. One exception: the end of an upload sounds by itself. Messages that only inform (`kind: "info"`) are silent.
- **On for the owner, off for guests.** The switch is in the footer of drops and shares, beside the owner's name in the library (on a phone under More), and in Settings. The choice is kept per device.

## 2026-12-23 — Everything that is pressed, opened or closed moves

Only dialogs, menus and the album's tools moved. Now one layer, `v3-motion.css`, covers the whole site. All of it is off with reduced motion.

- **Pressing:** every button, link button, card, tab and row gives way under the finger and comes back with a small bounce. Components name `scale` in their own `transition` list, because a shared rule would replace their colour transitions. Photo tiles are left out: the library measures their place. New tokens: `--dur-release` and `--ease-press`.
- **States:** the thumb of a switch stretches towards where it goes, hearts spring back, the line under a tab grows, and what folds opens to its own height.
- **Coming and going:** the viewer's Info and Tools panels, the slideshow, toasts, the bars for what is selected, and the library's sheets on a phone. What leaves goes through `leave()` in `motion-v3.js`: it is out of reach at once and gone after the fade.
- **From view to view:** a view fades or steps in only when you go there. Drive's answer, Refresh and scrolling never start a movement.

## 2026-12-23 — The nightly read of Drive finishes in one night

- The nightly read had a fifth of `INDEX_CHUNK` as its limit, which is 40 pages. A Drive of 76,000 files has about 180, and Drive forgets where a list stopped after some hours, so the read would have started over each night. On the paid plan it now reads until it is done, for at most 13 minutes; that Drive takes 9.5. Somebody else writing the state meanwhile does not end it any more.
- The Refresh box said "Not finished yet" while such a read was open, although changes are followed all the time. It now says so only when Drive was never read to the end. While a read runs, changes do wait: the answer has `reading: true`, and the box says that.

## 2026-12-23 — Folders open before Drive answers

The timeline opened from the index, but a folder still waited for Drive on each first visit.

- **From the index first:** `library-folder-data-v3.js` builds the folder from the index, in the shape of Drive's own answer: head, trail, folders and the first 200 files, in the order that Drive would use. When Drive answers, tiles and cards that are the same stay where they are, and the photo in the middle of the window does not move.
- **What waits for Drive:** Select, the order for guests, "Collect photos here" and files that are not photos or videos. The index does not know what may be changed. A folder in which the index knows nothing waits too: it can still hold a PDF.
- **When Drive does not answer,** the folder stays readable and says how it was made. When Drive says that the folder is gone, nothing old shows.
- The empty and failed states moved to `library-empty-v3.js`.

## 2026-12-23 — A Refresh button

The library already asks Drive what changed once a minute, but nobody could see that or start it.

- **One press** asks Drive for its changes and loads the open folder again. The old photos stay on the page meanwhile, at the same place. The box under the button says what came of it: up to date, what changed (with a way to "See what changed"), or what went wrong and how old the page is.
- **It never says "up to date" when Drive was not asked.** The answer has `waited: true` then, and an earlier error stays. `lost: true` says that Drive forgot our place in its changes.
- **A failed check** of the page itself puts a dot on the button. Before, it was only written to the console.
- **Read the whole Drive again** is a second choice, because it takes about ten minutes and is rarely needed.
- `POST /api/library/index/changes?now=1` waits 10 seconds since the last check and not 30. Otherwise about half of all presses would answer from the check before. It is not zero, because two readers at the same place write the same page of the index.

## 2026-12-23 — The library opens with what it knew

A measured load with everything in the browser's cache took 3.5 seconds. Drive was not the reason: 1.45 s went to our own 44 modules, found layer by layer over six round trips, 0.45 s to the question which read is current, and 0.4 s to 180 cached pages.

- **Modules side by side:** `library-v3.html` names every module in a `modulepreload`. `library-open-test.mjs` walks the imports and fails when one is missing. The files keep `max-age=0`: without hashes in their names, a longer life could mix two versions after a deploy.
- **Opens from last time:** `library-saved-v3.js` keeps the last index status and the list of video copies in this browser's Cache storage. The pages of the index come from the HTTP cache with `only-if-cached`, so an old cache never costs a second download. The server is asked at the same moment, and what it says replaces the saved state.
- **Sure or not:** `index.sure` is empty until the server has answered. Duplicates, Changes in Drive and Timeline folders wait for it, because a copy that was kept last time can be gone now.
- **Trash and hidden folders** are kept too, so nothing flashes back on a reload.
- **Signing out** clears it, and so does any 401, in the old admin as well. When a session ran out by itself, the last state can show for the moment until the server says 401.
- **First tap:** the viewer's code loads three seconds after the page, not on the first tap.

## 2026-12-23 — A quick close counts

- **Viewer:** X, Escape or Back while a photo was still opening did nothing, because PhotoSwipe drops a `close()` that comes during its opening. On a slow connection that was most quick closes. `closeAnyTime` in `share-viewer-engine.js` keeps the wish and closes when the opening ends. Forward right after Back takes it back. Escape needs its own line, because PhotoSwipe listens to keys only once it is open.

## 2026-12-23 — A bar that follows, five photo sizes, and a viewer that says how to leave

- **Library bar:** search, size, Filters and Select stay at the top. The bar leaves while you scroll down and comes back as soon as you scroll up. It never leaves while you search, pick photos or use the keyboard in it. In the timeline it names the month on the screen.
- **Photo sizes:** Tiny, Small, Medium, Large and Huge, in a menu that stays open so they can be compared. The tiles glide to their new places, and the photo in the middle of the window stays there. A tile that needs more than the 512 px picture gets the large one.
- **RAW icons:** two cards, the sensor's squares behind and the finished picture in front: a mountain for JPG, a lens for HEIC. A RAW file alone has only the squares. The words come out when the photo is pointed at. A RAW and a HEIC with one name now share a tile too, as RAW and JPG did.
- **Viewer:** a light, round close button at the top right, in the library and in shared albums. It takes the place of the back arrow at the left.
- **Shortcuts:** each key says what it does, in a row below the filmstrip. Before, bare keys lay on the photo. Space plays and pauses a video.

## 2026-12-23 — Video copies without the blocks and smears

MOV files showed artifacts. The originals are fine; the copy that the page plays was not.

- The size limit looked at the width only. A portrait 4K clip became 1280 × 2276 where a landscape one became 1280 × 720, with the same 2.4 Mbps for three times the pixels. Originals of 50 to 100 Mbps ended at about 2.5.
- A copy now has a short side of 1080 at most, up to 8 Mbps, and a slower encoder. On a hard sample that scored VMAF 90 where the old recipe scored 80. A 720p copy at 4 Mbps only reached 81.
- HDR video is converted to normal colours. Before, it was only cut to 8 bits, which looks grey and leaves bands in skies.
- H.264 originals of 1080p that fit are copied as they are, without a second encoding.
- The nightly runs make the old copies again, portrait 4K first, after the videos that have none. An old copy plays until its replacement is there.
- Until then the library starts with the original where it is 20 Mbps or less. Drive gave 27 to 54 Mbps in a test, so an original of phone 4K would stop all the time.
- An import to Google Photos must use the original, never these copies.

## 2026-12-23 — Folders and photos can stay out of the timeline

A shoot for somebody else belongs in Drive, but not between the owner's own photos.

- A folder has three settings, from its own page: in the timeline, out with all subfolders, or out only for what is right there. The nearest folder's rule wins, so one subfolder can be switched on again. Single photos have the same choice under Select.
- The rules hang on ids. New files follow their folder, and a file that moves follows its new one. Nothing changes in Drive.
- Timeline, Videos, Favourites, People, filters and the recent photos leave these files out and say how many, with a button to show them. Folders, Duplicates, Changes and a typed search still show everything.
- **Timeline folders** has all folders with a switch each, and suggests the ones that look like a shoot: 100 files or more, 30% of them RAW, all within three days. It only suggests, because the owner's own trips can look the same.
- Duplicates keeps the copy that shows in the timeline before an older one that does not. Without this, cleaning up would take the photo out of the timeline.
- Every switch builds the index again, which took over six seconds with 46,000 photos: nearly all of it wrote dates, one for each photo. Each day is now written once.
- The rule is one module without a DOM, so the import to Google Photos can ask the same question.

## 2026-12-23 — Duplicates finds other sizes and formats, and Helium can say which to keep

The Duplicates page knew only exact copies. Most doubles in a photographer's Drive are something else: a web export next to the original, or a HEIC next to its JPG.

- **Other sizes and formats** lists files with one name, one shape and one moment. A RAW with its JPG, a crop, and photos of a burst are left alone.
- These are never trashed from the list or all at once, because the smaller file can be the edited one. The owner compares them side by side, and the larger one goes only after "Keep this" on the smaller. The server asks Drive and checks with the same rule (`library-versions-data-v3.js`, used by both sides) before anything moves.
- A folder of exports can be left out as a whole. That touches no file, and "Put back" undoes it.
- **Ask Helium** compares the pictures of one group and marks the one to keep. It marks, it never moves. It gets small pictures, sizes and types, without names, and only after a click. No paid model takes over when the Gemini key is missing.
- The chips of the Duplicates page also opened the search filters. They do not any more.

## 2026-12-23 — The library has the albums' viewer: filmstrip, turning, motion, quality

The library's viewer showed one photo at a time and nothing else. The filmstrip, turning and the rest existed only in albums.

- The library now opens the same viewer (`share-viewer.js`): the filmstrip in 13 sizes, turning photos and videos, back and forward by 10, fullscreen, the transitions, the mark of the quality on the screen, and the list of shortcuts. Resting on a photo or zooming in loads the original; from 50 MB on it loads only when asked, in Info.
- It is one engine with two frames. The page names its frame (`page.frame` in `share-urls.js`): `share-viewer-v3.js` for albums, `library-frame-v3.js` for the library, which has the owner's bars and Info. The old album has none. The styles that both need moved from `style.css` to `viewer.css`. `scripts/library-player-test.mjs` fails when the library's frame lacks a part that the engine asks for.
- When the viewer reaches the end of a page and loads the next one, the filmstrip grows with it, in albums too. There it stopped at the first 200.
- Reloading a photo that was opened from the timeline, videos, favourites or search lost the photo: the address was read before the index had arrived.

## 2026-12-23 — The library notices what changes in Drive

Files deleted in Drive stayed in the timeline and in search until the next nightly read, as tiles that said "no preview".

- The library now follows Drive's list of changes: when it opens, each minute while it is open, and when a picture fails. Deleted files and everything in a deleted folder go, moved and renamed ones are right, new ones show, and files taken out of an album leave it. Tags and favourites hang on the file's id, so they follow a move and come back with a file from the trash.
- What changed is one more page of the stored index, not a second index. The whole read each night stays, for folders of other people that Drive's list leaves out.
- **Changes in Drive** is a new page. It compares the whole list from before the last nightly read with the list of now: deleted, moved (from where to where), renamed, copied (of what) and added. A deleted folder is one line with its number of files.
- The place in the list of changes is taken before a whole read starts, so nothing that happens during the read is lost. The library has its own place: the one of the albums moves on without it.
- "No picture" (404) and "Drive is busy" (503) are different answers now, for albums too. A tile asks a second time before it says "no preview". A failed picture alone never removes a file from the list.

## 2026-12-23 — Videos play in the library as they do in albums

The first v3 library had a bare `<video>` with the browser's own controls, and tiles did nothing under the mouse.

- A video plays when the mouse rests on its tile, and Shift scrubs through it. The viewer has the albums' player: poster, seek bar, sound, HD and fullscreen. While photos are being chosen, tiles stay still.
- It is the same code, not a copy. What it took from the album page is now in `share-urls.js`, its styles are in `player.css` (cut out of `style.css`), and `library-player-v3.js` gives a library row the shape of an album file. `scripts/library-player-test.mjs` fails when the library would load the album page.
- The time above the scrub bar always said `0:00 / 0:00`, in albums too: seconds went into a function that takes milliseconds.
- HD on a video whose original the browser cannot play (HEVC on many computers) ended in an error with no way back. It now returns to the copy, and HD is crossed out for that video.

## 2026-12-23 — The library uses the 720p copies of videos

The library said "Google Drive has no preview for some MP4, MOV files". Albums solved that long ago with our own 720p copies; the library never asked for them. More than nine in ten of the videos without a picture were in shared albums and had a copy already.

- Rows of videos get the picture, length and size of the copy where Drive has none, and the viewer plays the copy, so MOV and HEVC play in every browser.
- The list of copies is one request for the page (`GET /api/library/videos`). It is joined in the browser: folders and the index need the same list, and the stored index stays what Drive said.
- The nightly run makes copies only for shared albums. For the other videos the folder offers "Make previews". Those files wait in the index with their name and size, because the scan of the shares does not see them.
- A video that failed three times says so and is not offered again.

## 2026-12-23 — The viewer's tools are back in v3 albums

The new viewer kept the engine of the old one and left out most of its toolbar. The keys for turning, the filmstrip, motion and fullscreen still worked, but nothing on the screen said so, and `?` and `P` were switched off.

- **Tools** in the top bar (a sheet on phones): turn left and right, straighten, ten back or forward, fullscreen, filmstrip on or off and its 13 sizes, the 22 ways to change between items and their speed, and the list of shortcuts. Turn right and fullscreen are also in the bar itself.
- The bar says which quality is on the screen (preview, high, full with its size in pixels) with the progress of the full one, and has "Load original" for heavy files.
- Info shows shutter, aperture and ISO side by side, and "All details" has every field Drive and the file report. v3 showed eight of about forty.
- `P` opens Info: the panel beside the photo always stays while you browse, so there is nothing to pin.
- Shortcuts stopped after a click on any button, because a focused button counted as a text field. In v3 it does not.
- `scripts/share-v3-test.mjs` fails when one of these tools goes missing or a key is switched off.

## 2026-12-23 — Fix: the drop page was dead after an interrupted upload

A guest who came back to a drop with files that were not finished got the v3 page without working buttons: the banner about those files wrote its number into an element that the v3 page did not have, and the error stopped the page before the file pickers were connected. The banner says the number again, and a missing element no longer stops the page.

## 2026-12-23 — People matching uses Gemini Helium

- The nightly search for guests who look like a known account, and "Look for matches", ask `gemini-helium` in place of `gemini-3.6-flash`. The key is the same, and `GEMINI_MODEL` still overrides the model.
- Helium thinks before it answers, and thinking can use up the output limit. It is told to think little, and the limit went from 4,000 to 16,000 tokens.
- An answer that was cut off or was not JSON counted as "no matches" and **emptied the saved list** without an error. Now it is an error in the log and the list stays.
- The log line names the model that answered.

## 2026-12-23 — v3 admin: last pieces of the old pages

- The chart on Home can show files, people uploading, drop page opens, album opens and downloads again, not only what was received.
- A drop without a Drive folder (Drive was away when it was made) has a button that makes the folder. v3 only said that it was being made.

## 2026-12-23 — v3 admin: image archive

`/admin/images` is a v3 page now, one step below System, Jobs. Choose folders, see at once how much smaller their photos get, and start. Jobs and rules are on the same page.

- Five ready-made choices are in front, and the other settings are under "More settings".
- **Overwriting originals is gone from this page.** Putting originals away saves the same space in an album and can be undone; overwriting could not be. A job or rule of the old page that overwrites is still listed, and it can be cancelled, turned off or deleted here, not started.
- The page stops before the server would drop something without a word: more than 20 folders, more than 200 left-out folders, or a name pattern that is not valid (it was saved as "leave out nothing").
- A job whose photos are half moved offers "Finish moving" only. Undo looks at the job's old mode, so an undo half-way left originals in `_archive`.
- Undo and moving stop when a round gets no further, and say how many photos are left.
- "Try one photo" compares the original with the smaller one in the browser. Nothing is stored.

## 2026-12-23 — v3 admin: video previews

`/admin/previews` is a v3 page now, one step below System, Jobs. It says how many videos have a small copy for guests, shows a run while it goes (every file, over the same live socket as uploads), and lists the folders of each album with what is ready, waiting and failed.

- Choose folders, or a whole album, and start them. The server takes 50 folders in one request and dropped the rest without a word; the page stops at 50.
- "Try again" on a failed video clears its tries and starts a run for it. The old page only cleared them and waited for the night.
- Numbers that need a look in Drive show a dash until Drive was read, not 0.
- Errors from the run and cancel calls came back as `reason`, which v3 did not show. It does now.

## 2026-12-23 — v3 admin: join two profiles of one person

People has a fourth tab, Matches: guests without a sign-in who look like someone with an account, how sure the nightly guess is, and why. "Same person" joins them and can be undone from the message; "Not the same" drops the guess. A guest's own page can join them with an account by hand, and an account's page lists what was joined, each with a button to separate it. The old page asked nobody before it threw a guess away when the join had failed; now the guess stays until the join is saved.

A name that only one account ever typed is joined by the server itself, so separating it does nothing. The page says so now.
## 2026-12-23 — System, Jobs: every click opened an album

- The name of an album in the lists on this page had the click area that a table row has, but its row was not the box for it. So the last album's link lay over the whole page, and every link and button on it opened that album. Only the name is the link now.
- "Run now" works on a workflow that GitHub switched off (it does that to a quiet repository after 60 days). `src/runners.js` switches it on and starts it. Before, the row had no button and waited for the night.

## 2026-12-22 — Arukura v3 is the default

- Every page opens in the v3 design. `?ui=2` at the end of an address opens the old page, and links with `?ui=3` keep working. To go back for everyone, turn the one line in `src/worker.js` around.
- Three screens exist only in the old admin: the image archive, the preview list and Merge profiles. The v3 admin sent people to them by leaving `?ui=3` out, which would now loop, so it adds `?ui=2`. The old admin keeps the parameter while you move around in it.
- "Watch it live" in the upload e-mail points at `/admin/live`, which v3 did not know. It opens Home, where the live uploads are.
- A failed Google sign-in on an album keeps its message when the guest came from a link to one photo.

## 2026-12-22 — v3 admin: the whole screen, and a Jobs page that answers

Every v3 admin page stopped at 1160 px, so more than half of a large screen stayed empty. Pages now go up to 2200 px: Home puts the live list, the chart and the activity beside each other, and the forms use two columns.

System, Jobs had one list and sent the owner to the old page for the rest. It now has the totals, the jobs, each open album with its file list, the last runs on GitHub, the check for changes in Drive and the clean-up of old previews. A job that has not moved for five minutes says "Stopped" and has a Continue button; before, it said "Running" for as long as it hung. A nightly run that GitHub switched off says so.

Smaller things from a walk through every page: a page no longer asks for its data twice when it opens, "Can't reach the Worker" goes away when the Worker answers, an ended drop does not offer Pause, all dates are written the same way, and the preview beside the drop form shows the new drop page.

## 2026-12-22 — Arukura v3: the station, a new look for the landing and drop pages

The house was generic: it said nothing about sending photos. The new idea is a railway station. The link is the engine, each coach is one person, each window one of their photos. The board is yellow, the coaches blue.

- **Its own stylesheet.** `station-v3.css` gives the v3 tokens other values under `body.st3`, so buttons, fields and dialogs follow. The gallery, library and admin keep `tokens-v3.css`.
- **Landing page.** A visitor can put a photo of their own in the train; it stays in the browser. The two pictures under "A chat app sends the small one" have areas of 40 to 1, like the files.
- **Drop page.** The board says whose drop it is and how far it is, the coach takes the files. Password, sending, receipt and closed links use the same two halves. The progress ring is an engine on its line.
- The scenes in `scenes-v3.svg` are drawings that stand in for real photos.
- **The 3D storehouse is gone** from all three pages, with `kura-v3.js` and three.js (136 KB compressed).
- Type: Anek Latin, self-hosted like Figtree. The two small font files hold only the letters of the name in Devanagari and Katakana.

## 2026-12-22 — The new privacy and terms pages open

- `/privacy?ui=3` and `/terms?ui=3` showed the old pages in production. Both paths are also files in `public/`, so Cloudflare served the file and the Worker never saw the request. `run_worker_first` now lists them, which also gives both pages the security headers of every other page.

## 2026-12-22 — Photo rows end at the edge

- **Rows in the library stopped short of the right edge on scaled displays.** At 125% the grid is often a fraction of a pixel wide, and `clientWidth` rounds that up. Each row was then too wide by less than a pixel, so its last photo wrapped onto the next line. The width is now rounded down.
- Albums lay their rows out again when the page changes width without a window resize, such as when a scrollbar appears.

## 2026-12-22 — Library: Videos shows the videos

The Videos page asked Google Drive for "every video I own", and for a large Drive the answer came back empty, so the page said "No videos yet" beside a Timeline with thousands of them. It now reads the same index as Timeline, Search and Favourites. `GET /api/library/list?folder=videos` is gone.

Three smaller library fixes: the two folders that Arukura fills with preview copies are no longer listed among the owner's folders, the viewer shows "9 / 200+" while more files are still to load, and folder cards are wider so names can be read.

## 2026-12-22 — The nightly preview runs stopped and nobody noticed

GitHub stops the schedule of a public repository after 60 days without activity. On 7 December it did that to `transcode-previews` and `transcode-share-previews`: no new video, HEIC or RAW file got a preview after that, and "Run now" could not start them either. The Worker's nightly cron now looks at the workflows and switches on the ones GitHub put to sleep. A workflow that was switched off by hand stays off. `GET /api/admin/pipelines` lists what is off in `github.off`.

## 2026-12-22 — Share index: a job no longer stops before its first step

On 22 December the nightly index of all four open shares started at 04:15 and did nothing for 17 hours. A new job is written to KV, and its first step read the list from KV again. That read may be a minute old; when it did not show the job, the step quit without an error and the share stayed "Running" until the next night. The starter now hands the job to the step, and each step hands it to the next.

## 2026-12-22 — Arukura v3: fixes from the last design review

- **The photo viewer kept its buttons under the open comments.** Like, slideshow, link, info and download were there but could not be seen or pressed on a wide screen. The bar now ends where the comments begin, and on a tablet it leaves out what a phone leaves out.
- An album saved offline with files missing shows a warning. Before, it had a green check mark beside "could not be saved".
- The QR dialog closes with an X in the corner, like the other panels.
- On a phone the row of buttons under the album name starts at the left, also when the album has no favourites.

## 2026-12-22 — Arukura v3: the library without a network

The line at the top says how old the list is, and a picture that did not load before the connection went says "Not saved offline". It is asked for again when the network returns. The design shows a library saved for offline use ("Cached 3 hours ago"); the library saves nothing, so after a reload without a network the page does not open.

## 2026-12-22 — Arukura v3: the storehouse in 3D

One scene (`kura-v3.js`) on three pages: the landing page (turns with the scroll while photos fly into the slot), the receipt on a wide screen (the guest's own photos go in, once) and an empty admin home (follows the pointer).

- **It is an extra.** The drawing, the stack of photos or the icon is in the page and stays when the visitor wants less motion, saves data, has less than 4 GB of memory, has no WebGL, or when the file does not load. It loads after the page and only when the place for it is on screen. It draws only while it is visible.
- three.js is self-hosted, because the page policy allows no other source, and cut down to the parts in use: 136 KB compressed. `public/vendor/README.md` has the version and the command.
- Phones show the stack on the receipt: there the scene would push the result down.

## 2026-12-22 — Arukura v3: "Report a problem" asks what is wrong

On every v3 page the link in the footer opens a dialog with a list and a text field, instead of sending an empty report at once. The words go to the System log and into the owner's e-mail.

- **A failed report says so.** The drop page said "Report sent" whatever happened.
- A report has its own e-mail limit of one per page in 15 minutes. Before, an automatic error report from the same page could use it up.
- The design says "Nothing about you is shared except what you wrote". That is not true: the browser, the address and the state of the page go with it. The dialog says that instead.

## 2026-12-22 — Arukura v3: landing page, privacy and terms

`/`, `/privacy` and `/terms` have v3 pages behind `?ui=3`. The landing page has no scripts of its own.

- **The legal text is complete.** The design shows a few short paragraphs. The new pages use its layout and its "In short" box, and keep every sentence of the current pages; `landing-test.mjs` fails when one is missing. Change both files until v2 is gone.
- **Some claims are softer than in the design**, where the code or Google's behaviour does not support them: "720p preview made for every video", "Split 2 GB ZIPs that often fail", "No preview available". The design answers one of its six questions; the other five answers describe what the code does.
- The photos are drawn. The design's photos have no recorded licence, and this repository is public.
- **Search engines**: `/d/*`, `/s/*`, `/admin*` and `/library*` now send `X-Robots-Tag: noindex, nofollow`, in v2 too. They are not disallowed in `robots.txt`, unlike in the design, because a crawler that may not open a page never sees that header. `sitemap.xml` lists the three public pages under `arukura.losthusky.qzz.io`.
- "Create a drop link" opens `/admin/create`. The design's `?next=` does not exist.

## 2026-12-22 — Arukura v3: motion

The movements from the "Behaviour v2" page of the design, in `v3-motion.css` and `motion-v3.js`.

- A photo grows out of its tile and goes back into it. A copy of the picture moves over the page, so the viewer itself opens and closes at once, and nothing in it waits for an animation. Videos, turned photos and photos whose tile is not on screen only fade.
- The View sheet on phones slides up and follows the finger down. It has one height, its content; the design has two.
- Choosing a tile size moves the photos to their new places. Dialogs, menus, the download dock, the offline line, new upload rows, the photos on the receipt and changed numbers on Home come in with a short movement.
- **The Undo message was wrong**: its bar stood still at 62%, and the five seconds went on while someone was reading it. Now the bar runs down, and both wait while the pointer or the focus is on the message.
- A wrong PIN no longer shakes the page. The PIN is selected, so the next try replaces it.
- With "reduce motion" on, nothing moves, and every page ends in the same state.
- Not here: the three turning 3D scenes (landing page, receipt, first run of the admin page).

## 2026-12-22 — Arukura v3: Drive storage and the daily limit

Home has a tile with the space on Drive, and warns from 90% on.

- **A full Drive closes the drops.** Before, a guest could open the page and then every file was refused. Now the v3 page says "Not accepting files right now". Full means that only the 5 GB reserve is left, the same rule that refuses files.
- The number is an hour old at most. While Drive is full it is asked every five minutes, so drops open soon after there is space.
- **The daily limit** is 750 GB for one Google account. Home warns from 675 GB on. It counts what came through drops, by UTC day; Google does not tell its own count, or when it starts again, so no time is named. The design shows one.
- The design also has a page for preview jobs. The Jobs page already shows running, ready and failed video previews.

## 2026-12-22 — Arukura v3: QR code as PNG and as a poster

"Show QR code" on a drop or a share has the address, "Download PNG" and "Print poster". The poster is one A4 page for an event: what to do, the code, the PIN and the closing date.

- **The owner types the PIN for the poster.** The server has only a hash of it. Right after a link is made, the field is already filled.
- PNG instead of SVG, because chat apps and most printers' software do not take SVG.
- The code has the empty edge of four modules that scanners need, and is black on white in the dark theme too.
- The poster has its own print rules in `admin-drops-v3.css`. Other admin pages print as before.

## 2026-12-22 — Arukura v3: e-mail about new photos

Settings has "Tell viewers about new photos". When it is on, a guest who opened an album with their Google account gets one e-mail when it has new files, at most one a night for each album.

- **It starts off**, unlike in the design. These mails go to real people, so the owner turns them on. Only guests who visit after that are remembered, so nobody gets mail about old photos.
- **A guest is remembered after the sign-in and the PIN**, not when the page opens. The older list of viewers also has people who never got in.
- **The nightly run** sends one batch, 80 at most, because the free Resend plan has 100 a day and the owner's own mails need some. The rest waits. A batch that Resend refuses goes out the next night.
- **Nothing twice**: what counts is the newest file that a mail told of, not the time of the mail. A file that the index finds a day later is still told, unless a mail already told of a newer one.
- Files that came after the last run of the index are told a night later.
- **Unsubscribe** is for all albums. The link opens a page and changes nothing by itself, because mail programs open links to check them. The button in Gmail works too.
- The mail has the album name and a number, no photos and no file names.
- An address is forgotten a year after the last visit, mails or not.
- Blocked guests and closed, paused or redirect shares get nothing.

## 2026-12-22 — Arukura v3: "New" since the last visit

A guest who comes back sees "New" on what arrived, and "26 new since your last visit on 8 Dec" above the album. "Show new" opens all of it, from every folder. Sorted by date added, a line divides the new files from the ones seen before.

- **New means new on Drive**: the file was created there after the last visit. The date in the photo does not count, so old photos that are uploaded today are new. An old Drive file that is moved into the album is not.
- **The last visit stays in the browser**, in the server's time. Another device has its own. Within half an hour it is still the same visit, so a reload keeps the badges.
- **A visit counts from the first listing**, not from the page: somebody who stops at the PIN has seen nothing.
- The number needs the share index. Until the album is read, only the badges show.
- Settings has a switch for all of it. It starts on.
- An offline copy that is out of date now says how many files were added.

## 2026-12-22 — Arukura v3: save an album offline

"Save offline" keeps an album on the device: every folder, two sizes of each photo, and the 720p previews of videos if the guest wants them. With no signal the same link opens the copy.

- **The network always comes first** for pages, scripts and lists. The copy answers only when a request gets no answer at all, so a deploy is never hidden behind an old copy. Photos and videos come from the copy first, because one version of a file never changes.
- **The service worker (`sw.js`) is there only for guests who save.** It covers `/s/` and nothing else. The RUNBOOK says how to take it back.
- **The copy ends with the album.** It is deleted after the last day of the album, when the album is paused, closed or gone, when its PIN changes, and when the guest signs out or uses another account. A device that stays offline knows only the last day.
- **Downloads off means no copy**, for an album and for a single photo.
- A PIN album asks for its PIN offline too.
- A save can pause and continue, and it skips what is already there. A full device keeps what it has and offers to save only the photos.
- "About 1.2 GB" is an estimate from the number of photos and the length of the videos. The server does not know the size of a preview.
- **"Videos only on Wi-Fi"** shows only on devices that tell the browser about their connection. Safari and Firefox do not. Without Wi-Fi the photos are saved and the videos wait for "Save videos".
- When the album changes, the page says so and offers an update.

## 2026-12-22 — Arukura v3: "Preparing a preview"

A video that the browser cannot play, and that still waits for its 720p preview, now says that the preview is being made. Before, it said only that the format cannot play, as if nothing would change. A video whose preview failed keeps the old text. The text says "later" and not "in a few minutes" as in the design, because previews can wait for the nightly run.

## 2026-12-22 — Arukura v3: Live Photos

An iPhone saves a Live Photo as two files, a photo and a short clip. A gallery now shows them as one photo with a LIVE badge. Hold the photo in the viewer, or press the LIVE button, and the clip plays without sound.

- **What counts as a pair**: one folder, one name, a `.MOV` of at most 5 seconds, saved within a day of the photo. Anything less certain stays a separate video, because hiding a real video is worse than showing a clip twice.
- **Downloads keep both files**: a selection and a ZIP include the clip, and Info has a button for the clip alone. A link to the clip opens its photo.
- **"Motion clip isn't in the album"** from the design is not built. Drive does not say that a photo was a Live Photo, so a photo without a clip looks the same as any other. A clip that is there but does not play says so.
- With reduced motion the photo stays still.

## 2026-12-22 — Arukura v3: slideshow

"Slideshow" beside "View" plays the open folder over the whole screen, and the viewer can start it from the photo that is open. Settings: 3, 5 or 10 seconds, music, whole videos, shuffle and loop.

- **Music is off** at every start. It is slow chords that the browser makes, so there is no file to load and no licence to keep.
- **Videos** play to the end, with sound where the browser allows it. A clip that the browser cannot play shows its poster for as long as a photo.
- **Reduced motion**: photos change without a fade and do not move.
- One photo that does not load is skipped. After three in a row it pauses and says so.
- The screen stays on while it plays, and it pauses when the tab is hidden.

## 2026-12-22 — Arukura v3: profile names and photos

A guest who signs in with Google gets a profile with the name and photo of the account. "Edit profile" changes both, on galleries and on drops. The photo is beside likes, comments and "Commenting as" for guests, and beside viewers, picks, comments and people for the owner.

- **Changes stay.** Signing in again updates only what the guest never changed.
- **The photo is copied** and served from here. A Google address in the page would tell Google who looks at which album, and would tie the comment to an account.
- **Other guests never get the account.** The ID in a photo address is keyed with the signing secret. The owner still sees the e-mail address next to a changed name.
- **Old comments follow**: they show the name and photo of today.
- A sign-in from before this change gets its profile at the first visit.
- Guests without a sign-in keep the typed name and their initials. The comment form offers the sign-in.

Faces beside a like need comments to be on, because that is where guests are told that their name shows.

## 2026-12-22 — Arukura v3: likes and comments

Guests can write under a photo and see how many people like it. The owner reads everything in a new "Comments" tab of the share, and can hide or delete a comment or block its writer.

- **Off until the owner turns it on**, for each share. Shares that never had it show no button. A share that had it and lost it says so in the drawer.
- **Guests see names and words only.** The account and device behind a comment are stored for the owner, because a block needs them. A browser without cookies cannot comment.
- **Spam** is only marked, never removed: a comment with a link in it gets a badge and a "Block" button in the owner's list.
- **No network**: the comment waits in the browser and goes out later. The browser gives each comment its ID, so a comment that is sent twice is stored once.
- A like is the same thing as a favourite. The count can be a minute old for other guests.

One share takes 1,000 comments. They are one object in storage, removed with the share.

## 2026-12-22 — Arukura v3: icons beside options

People had to read every option before they could choose one. Options now have an icon where that is quicker than reading: the sort lists, the guest's View sheet, the filters of People and Log, the access choices, the switches and the look-alike fields of the drop and share forms. Tabs, tile sizes and number cards stay words only, because an icon there takes room and tells nothing new.

Lists with many options stay native selects (`c-pick` in `v3-inputs.css`). A browser with a styleable select shows the icons; any other browser shows the same list with words only.

Fifteen icons were added to `icons-v3.svg` from Lucide. They are not in Figma yet.

## 2026-12-22 — Arukura v3 library: design fixes

Duplicates, album order and favourites were compared with the design again. "Done" on the order screen is in the header, so a long list does not hide it. On a phone the copies of a photo are small tiles, and the tab "More" is marked when the open page is inside it.

## 2026-12-22 — Arukura v3: second review round

Fixes from the CodeRabbit review of #213.

- **Nothing private in a shared cache**: originals from the library now say `private`. They said `public` before.
- **Two tabs**: the first save of a list no longer replaces the one another tab just made, and only one tab at a time can clean up duplicates.
- **Albums**: a filter inside an album finds its photos, sending a batch again adds nothing twice, "Date added" is the day a photo came into the album, and a page of lost photos no longer hides the pages after it. The first needs a new read of the library index.
- **Search in a share** knows the date added and the date taken, after the share is indexed again.
- **People**: undo brings back the same person, an upload is never given to a later visitor, and a block looks at every session of a shared browser.
- **Library pages**: late answers no longer change another dialog or replace newer tags, the order screen waits for all folders, and the viewer follows a new order.
- **Admin**: a cancelled run is not shown as running, and a double click on "Try again" does not list log lines twice.

## 2026-12-22 — Arukura v3 library: the owner's favourites

- **The library has favourites**: a page of its own, a filter, an action on a selection, and a heart in the viewer.
- They are the owner's own list and have nothing to do with the picks of guests. No share shows them.
- A RAW file and its JPG go together. When a duplicate goes to the trash, the copy that stays becomes the favourite.

## 2026-12-22 — Arukura v3: guest favourites and picks (PR 14)

- **Guests can heart photos in a v3 share.** They can open only their favourites and download those as a ZIP. The
  owner sees the picks of every guest in a new tab of the share, and can download them.
- A guest is the Google account when the share asks for one, and the device otherwise. A guest without a name is
  "Guest 1", "Guest 2" and so on.
- Each guest has a small list of their own in R2, so two guests never overwrite each other. Taps are collected and sent
  once a second at most, because R2 takes about one write a second for one object.
- **File IDs come from the guest, so they are not trusted.** Nothing is signed or shown before the ID is found in the
  index of the share, below a folder that is still shared.
- It is on for every share, as in the design. "Likes and favourites" in the settings of a share turns it off.
- Deleting a share deletes its picks, so a new share at the same address starts empty.

## 2026-12-22 — Arukura v3: album covers and order (PR 13)

- **A shared folder in the library shows how guests see it.** The owner can choose the cover of the album or of a
  folder, sort by date taken, date added or name, and drag the folders into an order (or move them with the arrow keys).
- All of it is stored in the share, so two shares of one folder can differ. In the library a change goes to every
  share that contains the folder.
- **The owner's order comes first for guests.** A guest's own choice counts in that album only. Before, one choice
  counted everywhere, and it would have hidden the owner's order.
- Google Drive cannot sort by the time a photo was taken. The page loads the folder in the nearest order that Drive
  has, then the rest of the folder, and puts each photo in its place. A very large folder takes a while to settle.
- A chosen cover must be in the index of the share, so a deleted photo, or one from another folder, is never shown.
- Drive folder IDs stay private: guests get a place number for each folder, not the list.

## 2026-12-22 — Arukura v3 library: duplicates (PR 12)

- **A Duplicates page lists files that are in Drive more than once**, by Drive's own checksum and the size. The
  page finds them in the search index, so this costs no request to Drive.
- **The last good copy never goes.** The index can be a day old, so the server asks Drive again: the copy that
  stays must be there, belong to the owner, and have the same checksum as each copy that goes.
- The oldest copy of the owner stays unless another is chosen. A copy of somebody else is never the one kept,
  because that person can delete it.
- Albums that show a trashed copy switch to the kept one first. If an album cannot switch, its photo stays.
- Files with the same name and size but another checksum are shown last and are never offered for the trash.

## 2026-12-22 — Arukura v3 library: closer to the design

- Phone sheets have the design's larger title and a handle; pulling it down closes the sheet.
- While photos are picked, Filters and sorting are out of the bar, and the selection bar hides behind an open dialog.
- The actions menu follows the design's order, the link buttons have their icons, and the name field can be cleared.

## 2026-12-22 — Arukura v3 library: tag people (PR 11d)

- **The owner tags people by hand**; nothing looks at faces. Select photos, choose "Tag people", type a name.
- **Tags never reach a guest.** They are in one R2 object that only the owner's routes read.
- The People page shows everyone with their newest photo, and all photos below, so tagging can start there.
  People is a filter of the search too; two people means photos with both.
- A person exists as long as one photo has the tag, so a name typed wrong goes away with its last photo.
- A tag is on the file's id: it stays when the file is renamed or moved, and a copy does not have it.

## 2026-12-22 — Arukura v3: fixes from the review of the admin and library pages

- **Trash and undo report what Drive did**, also when the search index could not be told.
- An uploaded file is counted for the account of the start just before it. A browser can keep one session
  id for days, and the oldest start won before.
- Blocking looks at the newest 100 sessions of each device, not of all devices together, for other accounts
  that use the same browser.
- A shortcut and its target are two tiles. They share one id, so one of them vanished before.
- Pages of an unfinished index read are deleted only after the new state is saved.
- Search goes on by itself a minute after Drive asked for a pause, shows a file again that was put back in
  Drive, and can show all matching folders.
- Smaller ones: the log clears at once when a filter changes, the thumbnail job never shows the counts of an
  earlier run, "Load earlier" leaves no hole after a tab slept for days, Save waits for the photo, and a new
  link stays on the screen when the settings arrive late.

## 2026-12-22 — Arukura v3 library: share picked photos as an album (PR 11c)

- **An album is a Drive folder of shortcuts.** The photos are not copied or moved, and the owner can add or
  remove some later in Drive. Albums are made in the folder "Arukura albums".
- **Shortcuts are followed only in a folder that carries our mark** (`appProperties.arukuraAlbum`). In any
  other shared folder they stay hidden, because a shortcut can point to something that was never meant to
  be shared. The mark is read from Drive when a share is saved, never from the request.
- **An album is indexed whole each time.** Drive reports a change with the photo's real folder, not with
  the album, so the short path would have dropped the photo. Each photo also costs one request more.
- A photo in the trash leaves the album. If Drive fails to answer for a photo, the index run fails and
  is tried again later, instead of dropping the photo.
- An album cannot be a redirect share (guests would see shortcuts they cannot open), and "remove
  duplicates" refuses it, because it would trash photos in other folders.
- The PIN has six digits and is shown once: only its hash is kept.

## 2026-12-22 — Arukura v3 library: the photo viewer (PR 11b)

- **A click opens the photo here instead of in Google Drive.** Ctrl-click still opens Drive.
- **It has the look of the guest viewer but not its engine.** That one is built on share links, tokens
  and visitor statistics, and the library has none of them.
- **The address names the photo** (`?item=`), so Back closes the viewer and a reload opens it again.
  A photo that is not among those loaded so far is not searched for: the page opens without it.
- Photos show Drive's large picture; the original comes with Download. Videos play the original
  file. One that the browser cannot play offers Drive and Download; PR 18 adds previews.
- Info shows the camera, the day and the folder once the index was loaded in this tab.
- Near the end the next page is loaded, as in the folder.

## 2026-12-22 — Arukura v3 library: selecting photos, trash, download and error lines (PR 11a)

- **Trash takes only the owner's own files,** and the server checks each one in Drive, whatever the
  page says. Folders are refused. A shortcut goes to the trash itself, not the file it points to.
- **A tile of a RAW and a JPG counts as two files** in the total, the ZIP and the trash question.
- **Undo restores only what was moved.** Files that Drive refused are named in a second message.
- **The index keeps a list of trashed files** until its next read. Without it they would come back
  in search and the timeline after a reload.
- **A ZIP starts from a link that works for ten minutes,** as on shares. A form post would need no
  link, but the site's security policy forbids forms.
- **"Collect more into this folder"** makes a drop link with one subfolder per guest. More options
  opens the full form with the folder filled in. It is hidden where Drive does not let the owner add files, and in My Drive itself.
- When Drive asks us to slow down, the page keeps what it has, counts down 40 seconds and tries again.
- Reconnecting Drive still happens in the settings. "Cached 3 hours ago" and "Not saved offline"
  need the offline work of PR 19.
- PR 11 is four pull requests: this one, the photo viewer (11b), a selection shared as an album (11c)
  and people tags (11d).

## 2026-12-22 — Arukura v3 library: search, filters and timeline (PR 9)

- **The page searches, not the server.** It loads the index once and answers each key press itself.
  Names, folders, dates and cameras are searched. This suits tens of thousands of photos; a much
  larger Drive needs a search on the server.
- **The address holds the question** (`/library/search?q=&from=&to=&cam=&type=&in=`), so Back,
  reload and bookmarks work. Past searches stay in the browser.
- **The first visit starts the first read of Drive,** and results grow as it goes. The total is
  shown only when an earlier read gives one.
- **Filters opened inside a folder stay inside it.** The folder shows as a chip that can be removed.
- The timeline is the same view without a question. It comes with search because both need the index.
- A photo is dated by the camera's clock. Without one the time of the last change in Drive is used.
- On phones, Videos, Shared with me, storage and Admin moved to a More sheet.
- Not here yet: People and Favourites as filters (PR 11 and 14), and Live photos (PR 17).

## 2026-12-22 — Arukura v3 library: the index (PR 10)

Search, filters and the timeline need every photo of the Drive with its date and camera.

- **A separate index, not new fields on the share index.** The plan said to extend the share
  index, but that one only knows shared folders, and search covers the whole Drive.
- **Drive lists the whole Drive flat,** 1,000 rows a call, so a Drive with 20,000 photos is about
  20 calls. Every read starts from zero, and nothing is merged. The old index answers until the new one is complete.
- **Pages go to R2 as Drive gave them,** under `library/`, which the orphan sweep does not touch.
  The browser will search them; the Worker never holds the whole index.
- **Folders that other people shared are walked last,** because the flat list may leave out files inside them.
- **Two reads at once are safe.** The state is written only when nobody else changed it.
- The nightly cron reads again, but only after the owner has used search once.
- Only the fact that a photo has a place is stored, not the place.

## 2026-12-22 — Arukura v3 library: browsing (PR 8)

`/library`: the owner browses any folder of the connected Drive. It is a new page, so
it needs no `?ui=3`. Without the admin session it shows a sign-in link and no data.

- **Read live from Drive, nothing stored.** One listing for each page of 200 items.
  Drive gives no totals, so the header counts only when the last page is loaded and
  says "Showing the first 200 items" until then. Totals for a whole Drive, "12 new"
  and the Timeline in Figma need the index of PR 10.
- **Folder cards ask one by one, four at a time,** for a count and a picture. One
  request for all cards could pass the Worker's limit of outgoing calls.
- **Pictures are not written to R2.** The orphan sweep deletes what is in no share, so
  storing them would only cost writes. The edge and the browser keep them.
- **A RAW and a JPG with one name in one folder show as one photo.** With two of
  either kind nothing is paired, because the match would be a guess.
- **Drive answers 404 for "deleted" and for "not shared with you".** The page says
  both, where Figma says only "deleted".
- A photo opens in Google Drive until the library has its own viewer. Figma's Search,
  Select, Share as album, Upload and Favourites are absent until they work (PRs 9 to 14).

## 2026-12-22 — Arukura v3 admin: settings (PR 7d-2)

`/admin/settings?ui=3`: what guests see of the owner, and how new shares start.

- **The name no longer needs a deploy.** One KV record holds the name, contact link
  and photo. `OWNER_DISPLAY_NAME` stays the fallback until a name is saved.
- **"Message Lena" on pages of links that cannot open.** The contact link is sent
  only with such a link, so an open link does not hand out an address. The server
  accepts an email address or an `https://` address and nothing else.
- **The photo is 256 x 256.** The browser cuts and shrinks it before it is sent, so
  no original and no photo location reaches the server. Each photo has its own key,
  so guests can cache it for good and still see a new one.
- **Defaults only preset a new v3 share form.** Links that exist keep their setting.
- **The admin can be dark** when the device is dark. It is off until switched on.
- Drive disconnected: Figma draws a "Reconnect Drive" button. The refresh token is a
  Worker secret, which the Worker cannot change itself, so the page shows the two
  commands instead of a button that does nothing.
- Figma also draws switches for likes and comments. They come with those features.

## 2026-12-22 — Arukura v3 admin: jobs and log (PR 7d-1)

`/admin/pipelines?ui=3` (Jobs) and `/admin/logs?ui=3` (Log).

- **One list of jobs in words**, built in one place. The red dot, the Home tile and
  the page read the same list, so they cannot disagree. Home now also counts a failed
  thumbnail or video run; before, it only knew the share index.
- **A button only where the server can do it.** Figma draws "Pause" for thumbnails.
  They are made by a GitHub run, which can only be cancelled, so the button says
  Cancel. A new image-archive job can replace originals and is planned first, so its
  row links to the v2 page instead of "Run now".
- **"Nothing was started" is said out loud.** Several endpoints answer 200 with
  `dispatched: false` and a reason. The page shows the reason.
- A thumbnail run that crashed never reports its end. After 15 minutes without a
  report it no longer counts as running.
- A new GitHub run shows up only after some seconds. The row says "Starting…"
  meanwhile, so it is not started twice.
- **Every failed share index is in the log now**, also one that failed before its
  first step. "View in log" opens the log filtered on it.
- The log keeps the loaded lines when older ones cannot be loaded.

## 2026-12-22 — Arukura v3 admin: people, activity and blocking (PR 7c-3)

`/admin/people?ui=3` (People, Activity, Blocked) and `/admin/people/<key>?ui=3`.

- **Blocking a person is one step.** v2 has one button per account, cookie and
  fingerprint. The new dialog lists the account and every device it covers, and
  all of them are saved together or not at all.
- **Somebody else's device is never blocked by accident.** The tracker also finds
  devices by fingerprint, and two equal phones can share one. A device or
  fingerprint that another account uses is left out, and the dialog says so.
- **A block keeps the person's name** (new `who` column, added to the existing
  table on the next start). A blocked guest makes no new events and old ones go
  after 90 days, so the name could not be found later.
- **Fixed: files count for the guest who sent them.** The tracker writes the
  "files saved" event itself and only knew the typed name, so an upload showed up
  as a second person without a device. It now takes the device and account from
  the start of the same upload. The v2 People and Activity pages change with it.
- Figma says that unblocking works at once. It can take 30 seconds, because each
  Worker keeps the answer that long, so the page says that.
- "Wrong passwords" is a lockout; single wrong tries are not recorded.
- The CSV export puts `'` before cells that a spreadsheet would run as a formula:
  guests type their own names.
- Merging profiles stays on the v2 page.

## 2026-12-22 — Arukura v3 admin: new share and share settings (PR 7c-2)

`/admin/create/share?ui=3`, and the Settings tab of a share.

- **One form engine for drops and shares** (`admin-forms-v3.js`). Each form only
  states its fields, its values and its address.
- **"Show photo location" is kept on the server.** When it is off, the location
  never leaves the Worker. The files themselves are not changed, so originals
  that guests save still contain it, and the form says so. Shares made before
  this keep showing the location; the new form starts with it off.
- **"Email me on first view"** works for guests who sign in with Google, while the
  share is open. The tracker keeps the last 50 viewers of a share, so on a busier
  one a guest who returns much later can cause a second mail.
- "Allow downloads" from Figma is called "Allow ZIP downloads", because that is
  what the server enforces. Turning off single downloads, and "Show file names",
  also need the v3 gallery, which is in another set of pull requests.
- Choosing "Open Google Drive instead of a gallery" asks first: Drive then shows
  the folder to anyone who has its address, whatever the password.
- **Fixed:** changing a share to another folder together with a closing date in
  the past took away Drive access and then refused the save. The date is now
  checked first.
- **Fixed:** the Save button at the end of the form could be pressed twice.

Review round (CodeRabbit), across the v3 admin:

- **A save belongs to the item it was started on.** Leaving the page, or opening
  another drop or share, while a save was running could write the answer to the
  wrong one or replace the new form. The form is locked while it saves.
- **"First view" mail for a guest who opened the page before signing in.** The visit
  was already counted, so the name never arrived. It is now sent on its own.
- **"Up to date with Drive" is only said when Drive answered.** Before, the list we
  already had was shown as if it had just been read.
- The share page counts today's visits too, and `lastDay` includes visits that are
  not in SQLite yet.
- Taking an upload off the live list is logged as `livedismiss`. It used to look
  like a guest who left without sending files.
- "Every day" is a choice of its own for reading a folder again. It used to mean
  "whatever the site does", which is now called "Default".
- `expiresAt: 0` is refused as a date in the past. Only `null` means never.

## 2026-12-22 — Arukura v3 admin: shares list and detail (PR 7c-1)

`/admin/shares?ui=3` and `/admin/shares/<slug>?ui=3`.

- **What is in a share comes from the stored index**, never from Drive, so the
  page is quick and shows what the last index run saw. It loads again by itself
  when a newer run has finished.
- **Views are visits.** The column counts how often the link was opened, not how
  many photos were looked at.
- Only guests who sign in with Google can be listed as viewers. The page says so
  when a share does not ask for a sign-in.
- Drops and shares use one set of actions (`admin-actions-v3.js`). Deleting is
  one share at a time, so the shared index is written once.
- Differences from Figma: "Password" instead of "PIN", as on the drop form; facts
  next to the link, as on a drop; a search field from nine shares up; on a phone
  a row has a menu instead of an arrow, and the whole row opens the share.
- The Comments tab and the
  "12 new" badge belong to the PRs that build comments and new-since-last-visit.

## 2026-12-22 — Arukura v3 admin: new drop and drop settings (PR 7b-2)

`/admin/create?ui=3` and the Settings tab of a drop share one form.

- **A closing date is a moment.** `POST` and `PATCH` for links and shares accept
  `expiresAt`. `expiresDays` counts from now, so a form that sends it back pushes
  the date out on every save. It still works; v2 uses it. The 30-day cap stays,
  to the minute, so the form offers 29 whole days.
- **A save sends only what was changed.** A limit of 1.15 GB shown rounded, or a
  colour the browser cannot show, is not rewritten by an unrelated save.
- **Access keeps both rules.** A drop can ask for Google sign-in and a password.
  The form shows that as a switch under Google sign-in.
- **What was typed survives a sign-in**, in `sessionStorage` and without the
  password.
- A drop made a moment ago may be missing from the overview for up to a minute
  (KV), so its page falls back to the drop's own record.
- Differences from Figma: the folder is optional, because the server makes one
  named after the drop; all parts are on one page, and the list on the left jumps
  to them; an Advanced part holds what v2 has and Figma does not.
- Left out, because nothing on the server backs them: allowed file types, a QR
  code on the guest page, the daily summary and the "Drive is nearly full"
  e-mail. "Skip files already in the folder" is always on, so it has no switch.

## 2026-12-22 — Arukura v3 admin: drops list and detail (PR 7b-1)

`/admin/links?ui=3` and `/admin/links/<slug>?ui=3`. The addresses are the v2
ones, so bookmarks survive the switch. The page changes screens without a
reload; an address with no v3 screen yet opens the v2 page.

- **Last activity is new data.** The overview sends `lastDay` per drop and share
  (`lastDays` in `live-analytics.js`, one indexed read each, no KV writes). The
  activity feed and the live list refine it to minutes. What the owner does is
  not counted.
- **Failed counts files, not problems.** The session API's `errors` also counts
  retries and lost connections. A file is failed when its last event is an
  error and it is not in the drop. Telemetry has no names, so a failure is tied
  to its uploader through the upload session id, and two guests' `IMG_0001.JPG`
  stay apart.
- **Deleting several is one call** (`DELETE /api/admin/links`). KV takes one write
  a second per key, so one call per link would have the shared index refused.
- **A stuck upload can be closed by hand** again, on the Sessions tab. PR 7a had
  left that out.
- When bulk pausing, drops that are already paused are skipped, so the reason they were paused stays.
- **Polls do not disturb the page.** `draw()` rebuilds a part only when its data
  changed and returns the focus.
- **Thumbnails** cost one Drive call each, so only rows on screen ask, at most
  four per person.
- Differences from Figma: archived drops sit under Ended with their own label;
  the detail page adds a file search and sort, and shows the facts on phones.
  Settings opened the v2 page until PR 7b-2.

## 2026-12-22 — Arukura v3 admin: shell, sign-in and home (PR 7a)

`/admin?ui=3` serves `admin-v3.html`. It is a new page, not a reskin: `admin.js`
wires every v2 tab by element id as it loads, so the two cannot share a page.
Drops, Shares, People and System open the v2 pages until their screens exist;
Library arrives with PR 8 and its link is a 404 until then.

- **Month to date compares equal days.** "+12% vs Nov" on 3 December means the
  first three days of each month. "Delivered" and the chart count bytes
  received through drops.
- **Polling is slower than v2 (60 s, not 15 s).** The overview walks every link
  in KV. Live rows come over the socket, so nothing visible waits for the poll.
  Jobs and the chart refresh every five minutes.
- **Drive disconnected** reads the check the drop page already uses
  (`driveDisconnected`). The button says "Check again", not "Reconnect" as in
  Figma: a new refresh token can only be set as a Worker secret today.
- **The wrong-account notice names no address.** Figma shows a masked owner
  e-mail, which would hint at it to any stranger who tries to sign in.
- The sign-in error in the URL picks one of our own sentences; its text is
  never shown.

Not carried over from v2 yet: the chart's metric picker and closing a stuck
upload by hand. Both stay on the v2 pages until PR 7d.

## 2026-12-22 — Arukura v3 viewer (PR 6)

- **New chrome, same engine.** `share-viewer-v3.js` draws the bars, the info
  panel and the failure panels. PhotoSwipe, the image tiers, the video session
  and the filmstrip are the ones v2 uses, so fixes there reach both pages.
- **Every item has an address.** Opening one adds `?item=<id>` as its own
  history entry: Back closes the viewer, Forward opens it again. A page opened
  on such a link first puts the album in the history, so closing never leaves
  the site. A PIN is still asked for first and is never in the link.
- **A search result links to its own folder**, so `/api/share/search` now
  returns the folder path of each file.
- **"Can't play" is checked, not guessed.** Browsers report a refused download
  and an unknown format with the same error code. The page asks the server for
  one byte and names the format only if the server hands the file over.
- **Not in the design, so no buttons:** rotate (`[` `]` `0`), fullscreen (`F`),
  hide filmstrip (`T`) and motion (`A`) keep their keys. The guide, the pinned
  info panel, filmstrip size and skip-10 buttons are gone from v3; skip 10 is
  still `,` and `.`. "Load original" for heavy photos moved into Info.
- **Photos open from the keyboard.** A v3 card takes focus and Enter opens it.
  In v2 only the select and download buttons could be reached.
- **Review fixes to the gallery:** the report button on a state page shows its
  own result, Retry no longer reads an old listing, and the grid gap follows
  the same 640 px rule as the stylesheet.
- **Signing in keeps your place.** The page remembers the whole address, so
  Google sign-in returns to the same page version, folder and item.
- **Left out:** "Location hidden by …". There is no setting that hides it yet,
  and saying so would be untrue: originals still carry their GPS data.
- **Known limit:** a linked item past the first 2,000 files of a folder reads
  as "not here any more".

Review round (CodeRabbit), the parts that explain themselves badly in code:

- A photo opened from search has its own folder in the address, so a reload or a
  copied link finds it. The history entry keeps the folder it was opened over
  (`at`), which is what Back and Forward compare.
- A linked item is looked up in the folder's files, not in the filtered tiles; a
  saved filter that hides it is set back to All. A page that fails to load is
  an error, not "that photo is not here any more".
- A folder link past the first listing page is found by reading on (folders
  come first in a listing), at most ten pages.
- "Download original" ignores the smaller-file preference; plain Download does not.
- A folder page that fails to load shows the error with Retry. It used to count
  as "no such folder" and drop the folder from the address.
- **Retrying a ZIP cannot reach a folder the owner has since taken out.** The
  ticket remembers the folders of the share; if one is gone, Retry starts over
  from what is in the share now.
- Not changed: Cancel reaches the server with the answer to a progress report, and
  after 59 of those only the final one is left (the cap keeps subrequests
  bounded). They go out every 2%, so that needs files larger than their listed
  size. The browser's own cancel always works.
- Not changed: a ticket still answers for its status for up to two hours after its
  share is deleted. It names only files the guest had asked for.

## 2026-12-22 — Arukura v3 gallery: select mode and ZIP progress (PR 5c)

- **"All" is a scope, not a list.** The gallery is paged, so a list of what is
  on screen was never the whole album. With `all: true` the server takes the
  files from the share index, keeps the folder paths in the archive, and the
  page sends only the exceptions. With a filter or a search on, Select all
  means the files shown, because the server's "all" knows neither.
- **Too many files is an answer, not a cut.** v2 silently stops at 1,000. A
  tracked request gets `413` with the count, and the page offers the album
  folder by folder.
- **Progress and Cancel.** The LiveTracker holds each ZIP's status in memory,
  with at most 60 reports per download and no KV writes. A lost status or a
  slow tracker never stops the download itself.
- **Retry sends only what is missing when the ZIP arrived whole** (`short`:
  some files would not open; they are listed in `MISSING FILES.txt`). After a
  broken or cancelled ZIP it sends everything, because browsers discard the
  partial file.
- **v2 is unchanged.** Requests without `track: true` get the same ticket and
  the same archive as before.
- **Not tested on Cloudflare:** noticing that a guest hung up, and the CPU time
  of a ZIP near 6 GB (estimated at 14 of the 30 seconds allowed).

## 2026-12-22 — Arukura v3 gallery: folders, View panel, search (PR 5b)

- **Search covers the whole album.** `POST /api/share/search` reads the share
  index in R2, never Drive, and only sees folders that are in the share now.
  Without an index the page filters the folder that is open and says so.
- **Results are a normal listing.** They go through `render()`, so the viewer,
  selection, sorting and tile size work on them. The real folder waits in
  `current.base` and comes back when the search is cleared.
- **View panel.** Show, tile size, sort, file names, zoom and download format
  in one place: a popover on wide screens, a sheet on phones. The new controls
  drive the old hidden ones, so stored preferences still apply. The two sheet
  heights in Figma are one sheet at its content height.
- **Files without a preview** show their type and name instead of an empty box.
- **Folder heads** say when the folder was last updated, from the folder stats.
- **Signed-in guests** see their account at the bottom, with Switch account.

## 2026-12-22 — Arukura v3 gallery: gate and album (PR 5a)

The gallery behind `/s/:slug?ui=3`. Screens: gallery gate, wrong, locked,
album, skeleton, empty, load error, offline, at 1200 and 375. Without the
parameter nothing changes: the v2 page was compared with `main` element by
element and is identical.

- **Same engine.** `share-v3.html` runs `share.js`; the v3 parts live in
  `share-v3.js`, imported only on that page. If the import fails, the page
  says so instead of staying on the skeleton.
- **v2 CSS one layer down.** `share-v3.css` imports `style.css` into
  `@layer v2`, so the viewer and hover previews keep working until PR 6. The
  PhotoSwipe and Swiper sheets go in the same layer: left outside it, they beat
  `style.css` and broke the viewer toolbar.
- **One PIN field, not four boxes.** The service knows whether a PIN is all
  digits but not how long it is. "4 tries left" is out for the same reason:
  the server does not send a count. A lockout does count down.
- **Load error.** A root listing that fails shows "Couldn't load this page"
  with Retry. v2 can show that as an empty album. A folder that fails before
  anything is painted gets the same block, and Retry opens that folder.
- **A lockout is a wait, not an error.** Amber with a clock and a countdown;
  only a wrong PIN is red.
- **Differs from Figma on purpose.** Loading rows are as tall as real photo
  rows so the page does not jump, and the footer stays at the bottom.
- **State pages for shares.** Same template, but the wording never mentions
  uploads. A paused share is now recognised (`state: "paused"`).
- **Offline line is literal.** It says downloads need a connection; it does
  not promise they will wait, because nothing queues them until PR 19.
- **`ownerName`** is in the share metadata, as it already was for drops.
- **Not here yet:** search and the final View sheet (5b), Select, "All" and
  ZIP states (5c).

## 2026-12-22 — New Arukura mark and clearer icons

The first mark was a plain house with a slot. It looked like a property logo
and its thin roof line disappeared at 16 px.

- **New mark.** A letter A drawn as the curved roof of a kura (storehouse),
  with one print kept inside: *aru*, there is; *kura*, storehouse. Flat feet
  and a gap round the print keep it clear at 16 px. `brand-mark-v3.svg` is
  still used as a CSS mask, so it follows the theme colour.
- **v3 pages get their own tab and home-screen icons**, `favicon-v3.svg` and
  `apple-touch-icon-v3.png`. The v2 pages keep the old ones.
- **15 icons redrawn.** Settings read as a sun, log out pointed back like "go
  back", and refresh was a copy of retry. The others were too fine at 18 px.
  They are ahead of Figma: update the masters before exporting the sprite.

## 2026-12-22 — Arukura v3 state pages (PR 4)

One template for every link that cannot open. Screens: ST-paused, ST-closed,
ST-budget, ST-ratelimit, and the "State pages" row (expired, drive, not
found, banned), at 1200 and 375.

- **One module.** `state-v3.js` has no engine imports, so the v3 gallery can
  use it. `stateKind()` turns an HTTP status and the link's public metadata
  into a state; `showState()` paints it. Budget is tested before paused, and
  archived before expired, because each also carries the other's flag.
- **On `/d/:slug?ui=3`:** not found, expired, closed, paused, full, Drive
  disconnected, blocked, offline and server error. The v2 page is unchanged.
- **Rate limited** is in the template, but no page load can reach it yet: the
  link endpoint has no limit, and a PIN lockout counts down on the gate.
- **Drive disconnected** is new: `GET /api/link/:slug` now has `driveDown`,
  true only when Google answers `invalid_grant`. A network fault leaves the
  link open.
- **Live for everyone: the 404 page.** An unknown address used to return an
  empty 404. A browser asking for a page now gets the "Page not found" state,
  still with status 404; missing scripts and images keep the bare one.
- **Blocked visitors** see the v3 page with `?ui=3`, still a 403.
- **Spec gaps kept on purpose.** "Ask Lena" and "Message Lena" are sentences,
  not buttons, and the Drive page does not say Lena was told: the service has
  no way to do either. The button does something real instead (check again, or
  go to Arukura). Copy says "limit", not "50 GB", because a link can also
  stop on its file or session count. Offline, server error and page not found
  have no Figma frame; they use the same template.
- **Not here.** Share links (PR 5) and deleted items (PR 6).

## 2026-12-22 — Archived links are closed on the server too

Archiving a link hid it behind a "closed" page, but only the page checked:
`verifyPin`, `createSession` and `loadActiveShare` tested for expired and
paused, so an archived drop still took uploads and an archived share still
listed and served files to anyone calling the API or holding an open tab.
`isClosed(state)` in `util.js` now covers both closed states, and those
endpoints answer 410. Metadata still answers 200 so the page can say why, and
a file already in Drive can still be logged as complete. Unarchiving opens the link again. Archiving a
redirect-mode share still leaves its Drive permission in place; pause it to
revoke that.

## 2026-12-14 — Arukura v3 drop page: receipt (PR 3c)

The end of a v3 drop (`?ui=3`). Screens: DRP-receipt-all-1440 and
DRP-receipt-failed-1440, plus the receipt group they were copied from
(375 all / partial / nothing, 1440 partial).

- **Three receipts, worked out in the page.** Once nothing is left to send,
  `drop-receipt-v3.js` shows "all arrived", "N of M arrived" or "none
  arrived". The engine has no partial phase (a settled queue with errors
  stays "attention"), so the kind comes from the queue; files already in
  Drive count as arrived for "all" and are listed apart for "some".
- **What it shows.** A fan of up to four of the guest's own photos with a
  check, warning or cross badge, a title and one line, then failed files (one
  summary row past three), skipped files, and Retry. "All arrived" offers
  Send more files and Save receipt.
- **Canceled and oversize files.** Files the guest canceled are left out of
  the receipt (they chose not to send them). Files over the link's limit
  are listed as skipped, not as failures, and Retry re-queues only files
  that can still arrive; the engine's Retry all would send the oversize file
  back for another 413. A file that is in Drive but whose log did not
  record ("warning") gets a note and stays in Retry, which finishes it
  without sending the bytes again.
- **Save receipt** builds a plain-text list of what arrived in the browser and
  downloads it. Nothing is sent anywhere.
- **Spec gaps kept on purpose.** The Figma all-1440 frame is a broken copy of
  the failed one (empty card, warning badge); the page follows the 375 "all"
  frame instead. There is no "Message Lena" button: the service has no way to
  reach the owner. Copy says "file", not "video", because the page does not
  know why a file failed.
- **Fixtures.** `?fx=all|some|none` settle the fake queue in each receipt.

## 2026-12-14 — Arukura v3 drop page: uploading (PR 3b)

The upload phase of the v3 drop page (`?ui=3`). Screens: DRP-up-{queued,
paused,resume,oversize,limit,drive,closed,duplicate}, at 1200 and 375.

- **One view module.** `drop-up-v3.js` paints a progress card (ring, "N of
  M", bytes and time left, speed), one notice for whatever stopped files,
  and a Files list with tabs (All, Sending, Failed, Skipped, Done) and
  thumbnails. `drop-render.js` hands over to it with a single `V3` check;
  the queue and its states are untouched.
- **"All" shows what still needs the guest.** Sending, failed, skipped and
  waiting files come first, then the last two finished; the rest fold into
  "N more finished", which opens Done.
- **Notices come from what actually happened.** A closed link, a full or
  disconnected Drive and a file over the link's size limit are read from the
  files' error codes; a full budget keeps its engine-owned notice. The
  "coming back to finish" banner now has a Choose files button.
- **Oversize files count as skipped.** The server answers a file over
  `maxTransferBytes` with 413, which the engine files as a budget stop
  (`E_BUDGET`, queue paused, budget notice). The v3 view tells them apart by
  the file's size against the link's limit: the row says "Too large for this
  link" with no Retry, it sits under Skipped, "Retry N failed" leaves it out,
  and the oversize notice replaces the budget one. The engine still pauses
  the queue on that 413 (v2 does the same), so the notice says "Press Resume
  to send the rest", and the engine's Retry all still re-queues the oversize
  file, which fails again. Both are engine work, not this reskin.
- **Phones.** One card row (ring, count, pause, cancel), Add more under it,
  no tabs or "Keep this tab open" hint, three unfinished rows and then
  "N finished" and "+ N more" inside the list card; either line opens the
  whole list in place and "Show less" closes it.
- **Checks.** `drop-v3-test` covers ids and icons; the view's branching
  (skipped vs failed, notices) is checked by the fixture states
  `?fx=oversize|closed|drive|duplicate|limit`, shot and scored per screen.
- **Spec gaps kept on purpose.** Figma has no Folder button or Cancel-all X on
  the desktop card; both stay because the live page has them. Figma's closed
  and Drive frames show rows as Waiting; the engine marks them failed with
  Retry, which is what the page shows. Videos get a film icon, not a frame.
- **Fixtures.** `/d/<fx-state>?fx=<state>` adds a test-only script
  (`test/dev-fixtures/v3/drop-fx.js`) that fills the real queue in that state,
  so each screen can be shot headless.

## 2026-12-14 — Arukura v3 drop page: gate and ready (PR 3a)

The first v3 screens on a live route, behind an opt-in: `/d/:slug?ui=3`
serves `drop-v3.html`. Without the parameter nothing changes for guests.
Screens: DRP-gate-{loading,locked,wrong,offline,dropped,cookies} and
DRP-ready-{loading,name,offline}, at 1200 and 375.

- **Reskin, not a rewrite.** The v3 page loads the same `drop.js` and engine
  modules. `<html data-ui="3">` (`V3` in `drop-utils.js`) switches the gate
  bodies, the ready screen and the icons; the queue, resume, live, state and
  court modules are untouched. The court, bench, drag-in batch and trekker
  are not in the v3 design, so the v3 page never starts them (drop.js still
  imports the modules; the trekker script is not loaded at all).
- **Icons.** The engine asks for v2 (Lucide) names. On the v3 page
  `uiIcon()` and `icon()` redirect through `drop-icons-v3.js` to the v3
  sprite; a name with no v3 twin (the Google mark) keeps the v2 sprite.
- **Files that arrive too early are held, not lost.** Dropped on the gate,
  they wait and start once the drop is unlocked; dropped before a name is
  typed, they are kept and the tray says so. On the old page a file dropped
  on the gate replaced the page with the photo.
- **Offline and blocked cookies are said up front.** The offline banner
  shows on the gate as well as the ready screen, and the sign-in gate warns
  when the browser blocks cookies.
- **CSP.** `font-src` now allows `'self'`: v3 serves Figtree from `/fonts`,
  and production blocked it (the fixture server's CSP already allowed it).
- **Checks.** `drop-v3-test` fails if a module that runs on the v3 page
  looks up an id the page lacks, if the page loads the court, or if an icon
  mapping points outside the v3 set. `smoke-test` covers the `?ui=3`
  route; the fixture server serves `/d/<fx-state>` for screenshots.
- **Spec gaps.** Figma's "4 tries left" needs a count `/api/verify` does not
  return yet, so the message has no count. The 375 ready frame shows "A
  whole folder"; phones still get no folder picker, as before. The
  Figma's cookies frame is the password gate ("use the password
  instead"); here the warning sits on the sign-in gate, since a link that
  needs Google has no password fallback. The
  uploading screens (PR 3b) and the receipt (PR 3c) come next; until then
  the upload phase on the v3 page is plain.

## 2026-12-14 — v3 guards before the first live screen

Two gaps that would bite as soon as a live page links the v3 files.

- **`light-dark()` fallback.** Browsers older than Safari 17.5 or Chrome 123
  do not support it, so every `--color-*` was invalid and guests saw
  unstyled colours. `tokens-v3.css` now ends with an
  `@supports not (color: light-dark(…))` block: light values on `:root`,
  dark values under `data-theme="dark"`. Generated from `tokens-v3.json`;
  `v3-tokens-test` checks both halves.
- **v3 icon references are checked.** `icon-audit-test` covers only
  `icons.svg`. `v3-components-test` now fails if any `icons-v3.svg#name` in
  `public/` or the v3 fixtures has no symbol.

## 2026-12-14 — Arukura v3 admin components (PR 2c)

The last three Figma component sets, so all 30 are now built.
Additive: no live page links them yet.

- `v3-admin.css`: KPI tile (plain, sparkline, alert), Live session (active
  with a pulsing dot, stale), Log line (error, warn, info). The log line is
  a `<button aria-expanded>` so it can expand later. Live session progress
  is a runtime input: `style="--progress: 68%"`.
- The pulse stops under reduced motion. The sparkline is drawn in the
  fixture page only, as `svg.chart-svg`, so no glyph SVG lands in
  `public/`.
- Fixture page `/__v3/admin.html`, scored against Figma: 7–8 for every
  set. The reviewer said the timestamp was monospace; it is Figtree with
  tabular numerals, as Figma specifies.
- The spec was read straight from Figma (6 KB). Only the set and variant
  names are kept, in `components-2c.json`, for the check.

## 2026-12-14 — Arukura v3 media and navigation components (PR 2b)

Eleven more Figma sets, built from `docs/v3/_discovery/components-2b.json`.
Additive: no live page links them yet.

- `v3-media.css`: Photo tile (11 badges), Folder card, Skeleton, Empty block.
  `v3-nav.css`: Breadcrumb, Library rail, Library tab bar, Admin rail, Tab
  bar. Each rail or bar is one structure; the active item is
  `aria-current="page"`. `v3-viewer.css`: viewer top bar, filmstrip,
  scrubber, info drawer, and the Selection dock.
- **State art** `public/art-v3/*.svg`: the 12 Figma `art/*` drawings, used
  by Empty block. The Figma export dropped the variable on the tinted
  discs; they are set back to `color/selection` (`#135861` at 16 %).
  These are fixed light-theme colours; dark versions come with the screens
  that need them.
- Fixture pages `/__v3/{media,nav,viewer}.html`, scored against Figma.
  Photo tile scores 6 after two passes. Every remaining note contradicts
  the Figma spec or the CSS, so the build follows Figma:
  - "square tiles, larger corners": Figma is 200 × 150 with a 4 px radius.
  - "filled play icon": no rule fills it; Figma icons are outlines.
  - "RAW + JPG should be a pill": it is, 20 px high with 3/7 px padding.
- `v3-components-test.mjs` now covers both spec files. It accepts
  `var(--x, fallback)`, which marks a component input set at runtime.

## 2026-12-14 — Arukura v3 primitives (PR 2a)

The first 16 of the 30 Figma component sets, built from a spec extracted from
Figma (`docs/v3/_discovery/components-2a.json`). Like PR 1 it is additive:
no live page links these files yet.

- **Four stylesheets, one per group**, so each stays small:
  `v3-controls.css` (Button, Icon button, Filter chip, Switch, Checkbox),
  `v3-inputs.css` (Search field, PIN input, Copy link), `v3-feedback.css`
  (Notice, Banner, Toast, Dialog, Menu) and `v3-display.css` (Tabs, Status,
  Avatar). Blocks are `.c-<set>` with `.is-<variant>` modifiers.
- **States follow the Figma "State layers" recipe**: a 2 px focus ring with a
  2 px gap on `:focus-visible` only, disabled at 42 % opacity, neutral hover
  `surface-2` and pressed `border`. These became tokens (`--focus-width`,
  `--focus-gap`, `--disabled-opacity`). Each pseudo-class also accepts a
  `data-state` attribute so fixture pages can show every Figma variant at once.
- **Native elements first**: `<dialog>` for Dialog, the `popover` attribute for
  Menu, a checkbox with `role="switch"` for Switch.
- **Two small modules**: `v3-inputs.js` (PIN entry, copy link) and
  `v3-feedback.js` (toast, confirm dialog). User text goes through
  `textContent` only.
- Fixture pages `/__v3/{controls,inputs,feedback,display}.html`. Each set was
  scored against its Figma master. Display needed one fix pass (Avatar was
  6, then 7). Controls, inputs and feedback scored 7 or higher first time;
  a check of the controls notes against the Figma spec found the CSS already
  matched.
- `scripts/v3-components-test.mjs` fails if a v3 stylesheet uses a variable
  that is not a v3 token or a raw colour, if a Figma set has no `.c-*` block,
  or if PIN input accepts non-digits.
- No Sheet component: Figma has no Sheet set, so §5's list was wrong.

## 2026-12-14 — Arukura v3 foundations: tokens, Figtree, icons, grain

First design-to-code PR for Arukura v3 (`docs/v3/DESIGN-TO-CODE.md` §5, PR 1).
Additive: no live page links these files yet, so production looks the same.
Each screen adopts them in its own PR.

- **`docs/v3/tokens-v3.json`** is the token source, exported from the Figma
  variables (`arukura/color-light`, `arukura/color-dark`, `arukura/scale`),
  text styles and shadow styles. Figma wins over `design-tokens-a2.json`,
  which had prose in place of some values and lacked `on-scrim`.
- **`public/tokens-v3.css`** declares each colour once with `light-dark()`,
  so light and dark cannot drift. It follows the OS theme, and
  `data-theme="light|dark"` overrides it. Names are `--color-*`, `--space-*`,
  `--radius-*`, `--elevation-*` and `--dur-*`, because the v2 stylesheet
  already uses `--accent` and `--shadow-card`. Type roles are `.t-*`
  classes. Reduced motion zeroes every duration.
- **Figtree** is the only family in the v3 frames (7,999 text layers,
  weights 400–600). It is self-hosted as one 20 KB variable WOFF2 (Latin,
  OFL, from `@fontsource-variable/figtree` 5.3.0). No Noto Sans JP: no v3
  frame uses it.
- **`public/icons-v3.svg`**: the 70 Figma icon masters exported as SVG
  symbols. It is separate from `icons.svg` so existing `<use>` ids stay valid.
- **Paper grain**: `scripts/grain-v3.mjs` writes a deterministic 128 px
  grayscale PNG (about 10 KB). The spec asked for 256 px; at 2.8 % opacity
  the repeat is invisible, and the file is a quarter of the size.
- **Fixture page** `test/dev-fixtures/v3/foundations.html`, served by the
  fixture server at `/__v3/`, shows every token in both themes.
- `scripts/v3-tokens-test.mjs` fails if the CSS, sprite, grain or font drift
  from the JSON.

## 2026-12-13 — Second host: arukura.losthusky.qzz.io

The service is being renamed Arukura, so the Worker now also serves
arukura.losthusky.qzz.io. The old host stays as an equal, not a redirect:
cookies, links already sent out and the GitHub runners are tied to it, and
Google sign-in on the new host needs redirect URIs added by hand first.
Notification e-mails now take their admin links from `SELF_ORIGIN` instead of
a hardcoded host. UI text is unchanged.

## 2026-10-07 — One `_share_previews` folder, not eleven

Drive had eleven `_share_previews` folders. The preview migration uploaded
twelve WebPs with `Promise.all`; each upload asked for the folder id, found
nothing cached in KV and nothing in Drive's search (which lags a fresh
create by seconds), and created its own folder. The previews still worked,
because the index stores file ids, but they were scattered across all
eleven. Every other find-or-create in the Worker (`_previews`, the image
archive's `_archive` / `_compressed` mirrors, per-uploader and folder-upload
subfolders) had the same shape.

- **`driveEnsureFolder` in `drive.js`** is now the only find-or-create. One
  isolate shares one in-flight lookup per name and parent, lookups return the
  oldest same-named folder so every caller converges, and a fresh create
  re-checks and trashes itself if an older copy appeared meanwhile. The drop
  side's uploader folders were already serialized through the Durable
  Object; they go through the same helper now as a second line.
- **`POST /api/admin/drive/merge-folders`** cleans up what already exists:
  it moves every duplicate's files into the oldest copy and trashes the
  empty duplicates. Moving keeps Drive ids, so nothing stored needs
  rewriting.
- A failed KV write of the cached folder id no longer fails the upload that
  triggered it.
- `scripts/drive-folder-race-test.mjs` runs twelve concurrent lookups against
  a fake Drive whose search lags, and checks the merge.

## 2026-10-07 — The net moves only when something touches it

The net twitched while nothing touched it. Each file dealt to a bench seat
called `kickNet()`, which shook the net as if the file had come out of it,
several times a second with small files. The net was also built in its woven
shape and only simulated once touched, so the first real touch let the whole
net sag and swing under gravity.

- Deals no longer touch the net; they start just under its mouth
  (`netMouth()` now uses the net's real depth). `kickNet()` is gone.
- `settleNet()` in `drop-court-physics.js` lets the net hang at rest before
  it is first drawn (about 15 ms, once), so a touch moves only what it
  touches.
- Only a ball in the net, the rim taking a hit, or a ball brushing the cords
  moves the net. Screenshots of the net taken 200 ms apart during bench
  deals with no shots: all six differed before, five of six identical
  after. `drop-court-physics-test` checks that a settled net left alone stays
  still.

## 2026-10-07 — A failing file never blocks the queue

Testing the court, two files that kept failing (HTTP 503) stopped the
whole batch: 0 of 34 files made it in 60 s. Two things compounded.

1. A failed chunk slept out its backoff (up to 30 s, eight times) **inside
   its lane**, so a file that kept failing held a lane for minutes.
2. The adaptive controller halved the lane count on **any** error in a
   sample, so one failing file pinned lanes at the minimum of two, both held
   by the failing files.

Fixes, all in `drop-queue.js` unless named:

- A transient failure (any chunk error, a network error, 408, 429, 5xx)
  **parks** the file: it goes back to the queue with a `retryAt`, frees its
  lane, and `pump()` skips it until the backoff ends (a timer wakes the
  queue). When it comes back, a probe asks Drive how much it kept, so the
  upload continues from there; a session Drive no longer knows starts over.
- A 404/410 session restarts at most three times per file, then counts as a
  failure with backoff. Before, the restart loop had no cap and no pause.
- Session creation failures (500, 429, network) are retried the same way.
  Before, one failed `/api/session` call failed the file outright.
- Retries of `/api/complete` run off the lane, since the bytes are already
  in Drive.
- `adaptive-concurrency.js` cuts lanes only when errors outnumber chunks
  that landed in the sample.
- Each 500-file preflight batch starts uploading as soon as its answer is
  in, instead of the whole folder waiting for every batch.

A fault-injecting mock (failures chosen by file name) ran every path in the
browser: 30 good files beside 4 failing ones finished in 9 s (0 in 60 s
before). Flaky 503s, cut connections (including mid-way through 20 MB
videos), a stalled chunk, session 500s and completion 500s all recovered,
with no offset mismatch. 400 and 413 fail fast with a reason. Pause and
resume, offline and back, duplicates in one pick, empty files and unicode
names all behave. With 600 files, 30 of them flaky, plus one always-503 and
one always-404 file, the 600 landed in 43 s, and the two bad files ended as
failed with a retry button after their retries ran out.
`admin-workflow-test` and `ui-v3-test` pin the controller rule and the
no-sleep-in-lane shape.

## 2026-10-07 — The court fits one screen (#170)

On a laptop the drop page was a column: a header (eyebrow, a 56 px title,
welcome, facts, sender) and the scoreboard took the top third, so the Drive
box and the bench sat below the fold, and the whole animation needed a
scroll. The scoreboard sized its cells to their contents, so the clock,
speed and byte counts shifted things every second, and a make scaled the
whole card. The log only listed what needed a look.

- **Two columns from 960 px.** A sticky side column holds who and what, the
  scoreboard and the log; the stage holds the board, the Drive box and the
  bench. The board is sized to the viewport height (between 400 and 600 px
  wide), so at 1440 × 900 and 1920 × 1080 the board, the hoop, the Drive box
  and the first row of the bench are all in view. The page still scrolls.
- **One column below 960 px, hoop first:** header, court, bench, scoreboard,
  log (the side and the stage use `display: contents`, and CSS `order` sets
  the sequence).
- **Scoreboard on a fixed grid.** Two equal cells (made, clock), tabular
  figures, fixed footer slots (sent, speed) and lanes in the top row. A make
  makes the card glow instead of scaling it. Over 6 s of a live upload, every
  scoreboard element moved by 0 px.
- **The Drive box no longer grows.** It keeps room for three arrivals, so
  the bench does not move when files land.
- **Log by status.** Chips with counts (failed, skipped, in Drive, waiting,
  all) pick the view, and the log opens on what most needs a look. Each file
  is a two-line row, newest first, capped at 150. Skipped rows show their
  "upload anyway" button on hover. Skipped files now read "in Drive since
  <date>".
- Board buttons stay on one line when the board is small (a container
  query), and the phone bench header fits one row of controls.
- The side column's styles moved to `drop-side.css` to keep `drop.css`
  under the module size limit.

## 2026-10-07 — A clock that holds still

Uploading 2,171 screenshots on production, the scoreboard clock jumped
between 5 and 54 minutes. It divided bytes left by a byte rate smoothed over
about two seconds, but small files are bound by the round trip each one costs,
not by bytes, and completions arrive in bursts.

- `drop-eta.js` estimates from the last 30 s: bytes left over the byte rate,
  and, once 20 or more files finished in that window, files left over the
  completion rate. The slower of the two wins, so a few big videos are timed
  by bytes and a pile of screenshots by completions.
- The shown value counts down in real time and drifts toward each new
  estimate over about 8 s instead of jumping to it.
- `drop-eta-test.mjs` covers both regimes, the window, and the smoothing.

## 2026-10-07 — Real shots, bursts, and a basket that collects

The first court scripted every shot the same way (fixed arc, a coin-flip
rim kiss, a straight drop) and threw one card per finished file. With a
thousand small screenshots finishing together that is a thousand identical
flights. This round makes the court behave like a basket and scale.

- **Shots are physics.** `drop-court-ball.js` flies each file as a ball in
  3D with gravity; the rim is a torus with restitution, the backboard a
  plane, and the net funnels and slows the ball while the ball stretches the
  net (two-way coupling with the existing cloth). An 18-entry shot book
  (swish, rainbow, drop-in, line drive, front-rim roll-in, back iron, rim
  kisses, rattle, roll-around, front-rim pop-up, bank, angle bank, high
  glass, glass-and-iron, lay-up...) only chooses aim, arc and spin; how it
  plays at the rim comes out of the collisions. A verified file always goes
  in: a soft rim turns outward bounces back in and lets a ball on the outer
  lip climb over, and arcs are raised until they clear the front of the
  rim. A file that failed for good is thrown as a brick and stays out.
  `drop-court-ball-test.mjs` plays 1000 shots of the real mix plus 150 of
  each type and checks every one goes in, each type plays like its name, and
  nothing tunnels through the iron or gets stuck.
- **Bursts.** Completions queue in `drop-court-shots.js`: at most four in
  the air, launches spaced with jitter, a backlog merged into bundles (a
  fanned stack with a ×N badge, up to 40 files), and more than 300 waiting
  are counted without a flight. MADE counts up in strides instead of
  flickering, one "+N" label absorbs a run of makes, and the scoreboard's
  pulse is rationed to one per 450 ms.
- **The basket is a place.** Files are dealt *out of the net* onto the
  bench. Made shots fall out of the bottom with real drift and bounce and
  pile on the floor; after three, the Drive box rises, swallows the pile and
  catches everything after, listing the latest arrivals by name (so the log
  keeps only what needs a look). The sender's name moved to a "Sending as"
  row in the header, since the Drive box is hidden at first.
- **Less header.** While files move, the eyebrow, welcome, facts and note
  fold away and the title shrinks; they return for the next batch.
- **Speed.** Cards and badges are painted once into sprites and stamped
  with drawImage (painting each card every frame was ~40 % of a frame);
  court geometry and seat boxes are cached instead of forcing layout on
  every frame and completion. 2,171 screenshots through 12 lanes hold
  ~100 fps with p95 frame time 17 ms and no long frames.
- The court redraws when anything above it changes height (a banner, the
  header, fonts); before, a late banner left the rim drawn over the board.

## 2026-10-06 — The drop page becomes a court

The drop page is rebuilt around the Figma "Nothing but net" design (v3 in the
Dumpyard file). The upload engine is untouched; this is the layer a sender
sees.

- **The backboard is the dropzone.** A frosted glass board (backdrop blur and
  saturation over arena lights, a painted rim highlight, a green tempered-glass
  cast) takes clicks and drops. The whole page accepts drops, not just the box.
- **Rim and net are drawn on one fixed, click-through canvas** placed from
  the board's box each frame, so scroll, resize and phones need no special
  cases. The net is rope cloth (`drop-court-physics.js`): 14 cords by 7 rings,
  diamond mesh, verlet integration, cords that resist stretch but not
  slack, and contact friction - friction, not the push, is what lets a card
  stretch a real net (about 1.25x) before it springs back.
  `scripts/drop-court-physics-test.mjs` fails if the net collapses at rest,
  stops stretching, snags the card, or the shot misses its apex.
- **The bench is the parallel uploads.** One seat per lane, `MAX_ACTIVE` of
  them (12 desktop, 8 phone); idle seats show how many lanes the adaptive
  controller has open. Seats are format cards (type, extension, name,
  progress), deliberately without image previews: decoding a dozen originals
  at once costs the sender more than it is worth.
- **A file is shot only after `/api/complete` confirms it.** `setState`
  now calls `st.onState`, the bench launches the card from its own seat, it
  flies a gravity arc, kisses the rim on off-centre shots, falls through the
  net and drops behind the Drive tray into its slot. MADE on the scoreboard
  subtracts cards still in the air, so it ticks when the file lands, never
  before Drive has it.
- **The batch.** While files are dragged in, a stack hangs off the pointer on
  a spring chain, leans with drag speed and swings when the hand stops; the
  board lights up with "Release to add N files". Browsers reveal only the
  count and MIME types mid-drag, so names, the extension tally and previews
  of the first three files (the only previews the page makes) appear on the
  catch right after the drop, before the stack is pulled into the glass.
- **One home per fact.** The scoreboard owns every total (made, bytes, time
  left with a finish time, speed sparkline, lanes, a per-file shot chart);
  the bench owns what is uploading; the log owns what needs a look (retry,
  upload anyway) and what landed; the tray owns where files go and the
  sender's name. The old progress ring, detail line, add-more bar and
  keep-open banner repeated these and are gone; the topbar pill hides once a
  transfer starts.
- Kept from the old page: gates, name and folder alias, files and folders,
  the collector's note (now a collapsible line), offline and budget states
  (now on the scoreboard), resume, pause, retry, cancel, show all, the done
  recap, the trust strip and report-a-problem.
- Reduced motion turns off flights, the net and the drag stack; every state
  still renders.
- The CSP gains `media-src 'self' blob:`. Without it, media fell back to
  `default-src 'self'` and the batch's video preview (a frame read from the
  sender's own file through a `blob:` URL) was blocked in production, so video
  cards silently stayed as format cards. Found by probing prod headers after
  the merge.

## 2026-09-23 — Review follow-ups (CodeRabbit on #136, #153, #161)

- Image jobs are idempotent per job on the store side, not only in the
  runner's memory: a replace-mode PUT for a file this job already replaced is
  a soft skip ("already replaced by this job"), and copy/archive trash an
  earlier copy made by this job before storing a new one (previously only on
  `x-retry`, and across every job). A batch re-sent after a lost response no
  longer adds items or progress twice.
- The fullscreen cursor rule uses `auto`: `revert` could inherit `none` from
  `.pswp` when a video wrapper inside the viewer went fullscreen.
- A stored share PIN checked while offline now says the server is out of
  reach instead of showing a bare PIN gate.
- Opening the viewer calls a failure a connection problem only when the
  module download failed; anything else goes to the crash reporter.
- The smoke test now sees the alert e-mails: none for "Failed to fetch", one
  for a real crash.

## 2026-09-23 — An audit keeps unhandled rejections and storage crashes out of the pages

Following the "Failed to fetch" alert, `scripts/promise-audit.mjs` parses
every browser script (espree, already installed with ESLint) and works out
which async functions can reject: an `await` of fetch, `json()`,
`import()` or another rejecting function, or a `throw`, outside try/catch.
It reports every place such a promise is dropped: a statement call,
`a && f()`, `void f()`, a `.then`/`.finally` chain without `.catch`, or an
async callback given to an event listener, observer or timer.

It found 26 more: the admin log, detail, people, sign-in, share create/edit,
link delete and folder-add fetches (a dropped connection left buttons
disabled or views half-drawn), `r.json()` on the drop and share landing
pages, the viewer's asset promotion chains, and a dynamic import in the
Activity tools. Each now handles the failure where it happens, with a
message where the user needs one. `promise-audit-test.mjs` fails if a new
one appears, and checks that the audit still flags a planted example.

Separately, `localStorage`/`sessionStorage` throw when a browser blocks
site data (and `setItem` throws on a full quota). Several modules read them
at load, which would stop the page before it rendered. A shim at the top of
`public/public.js` (loaded before every page's own scripts) now puts
never-throwing wrappers in their place: the real store while it works,
memory for the page view when it does not. The test runs the shim against a
blocked and a full store and checks each page's script order.

## 2026-09-23 — A dropped connection is no longer a "client error" alert

A guest on mobile data in Jaipur triggered an alert e-mail:
`unhandledrejection Failed to fetch` from `fetchMorePage`. The gallery
prefetches the next page when "Load next" scrolls into view, and nothing
handled a failed request, so a network blip became an unhandled rejection.
That call now swallows the failure (the click fetches again and shows "Could
not load. Try again" if it fails too). A sweep of the guest pages for
promises nobody awaited or caught found three more that threw on a network
drop with no message: the share PIN check, redirect-mode shares and opening
the viewer (its module loads on first use). Each now tells the guest to
check their connection. As a safety net, the client-error endpoint logs a
pure network failure ("Failed to fetch", "Load failed", "NetworkError...")
as a warning without an alert e-mail; real crashes still mail.

## 2026-09-23 — The viewer keeps going past the loaded page

The viewer only knew the files already paged into the gallery, so in a
1,400-photo folder it read "200 / 200" and stopped at the 200th photo as if
the folder ended. Within two photos of the end of a paged folder it now loads
the next page through the gallery's own "Load next" path and extends the
slides, so arrow keys and swipes carry on. It extends only when the gallery
appended the page (see "Load next" appends tiles), so slide numbers never
point at a different file.

## 2026-09-23 — "Newest first" and "Largest first" sort the whole folder

Drive pages arrived in name order, 200 at a time, and the gallery only
re-sorted what was loaded, so "Newest first" on a 1,400-photo folder showed
the newest of the alphabetically first 200. `/api/share/list` now takes
`order` (`new`, `old`, `size`) and asks Drive for the folder in that order
(modified time or size, folders first); the gallery sends it with every page
and reloads a paged folder when the sort changes. Listings are cached per
order.

## 2026-09-23 — "Load next" appends tiles instead of rebuilding the gallery

Every page of a big folder called `render()`, which emptied the gallery and
recreated every tile, image and listener (1,000 tiles by page five), made the
scroll position jump, and left the removed tiles observed by three
IntersectionObservers. A page that only extends what is on screen (one folder
in view, no new subfolders, and the sort puts the new files after the loaded
ones) now has its tiles appended; any other case still re-renders, and a
re-render first stops observing the tiles it removes.

## 2026-09-23 — The identity-matching model no longer sees e-mails or device ids

The nightly stitch sent every known account's e-mail address and every
visit's device or fingerprint id to Gemini or Anthropic, along with names,
places and device details. The prompt now uses opaque ids (accounts `A1..`,
visits `U1..`) mapped back on the Worker, so no e-mail address (Google OAuth
user data) or persistent identifier leaves; what matching needs (names,
places, device traits, links, times) stays. Disclosure of the provider is in
the privacy policy PR. `scripts/stitch-test.mjs` checks the prompt.

## 2026-09-23 — The privacy policy names every processor and identifier

The policy listed Google Drive, Cloudflare storage and the e-mail provider,
and said data is processed "only as needed", but the app also runs
Fingerprint (the `hd_fp` device id, next to the worker's `hd_did`, both
400-day cookies), injects Microsoft Clarity and Cloudflare Web Analytics into
every page, and sends visitor profiles to Gemini or Anthropic nightly for
identity matching. A new "Device identification and analytics" section
describes each of them, the processors paragraph points to it, and Retention
gives the real limits (activity 90 days, identity records until removed).
Visitors and Google's OAuth review read this page as the complete list.

## 2026-09-23 — Long compliant videos get a budgeted preview instead of failing

The video runner remuxes (copies without re-encoding) any 720p H.264/AAC
source under 2.6 Mb/s. A 45-minute recording at 2.4 Mb/s is about 800 MB,
far over the 88 MB upload limit: the remux failed the size check, and after
three nights the file was permanently "failed", even though this is exactly
the case the duration-based bitrate budget exists for. A source now counts as
remuxable only when duration x bitrate fits the budget, and a remux that
still comes out too big is transcoded to the budget once before any failure
is reported.

## 2026-09-23 — The API reviewer and the agent queue agree on surface fingerprints

`run.mjs` fingerprinted a surface from its numbered, header-prefixed prompt
body, while `queue.mjs` and `mark.mjs` hash the raw files joined by
newlines. The two never matched: after an agent pass marked every surface,
a `deep-review.yml` run re-reviewed all of them (the most expensive calls),
and afterwards the queue called every surface stale. `run.mjs` now uses the
same fingerprint, and `review-test.mjs` checks that a surface marked by
`mark.mjs` is skipped by `run.mjs`.

## 2026-09-23 — Fullscreen keeps a visible pointer

On desktop the gallery hides the system cursor and draws its own follower on
`<body>`. When the viewer or a video went fullscreen, only the fullscreen
element was painted, so the follower vanished while the system cursor stayed
hidden, and a guest could not see where the arrows, seek bar or exit button
were. Inside a fullscreen element the system cursor now comes back.

## 2026-09-23 — Video tiles no longer buffer originals for a poster

Video tiles without a Drive thumbnail pulled their own poster when they came
into view. For a video with no 720p preview yet, that pointed a `<video>` at
the original with `preload=auto`, three at a time, just to draw one frame,
spending the guest's data and the Worker's Drive egress. Posters are now
captured only from the 720p preview, and not at all with Save-Data on;
other tiles keep their chip and duration until hovered.

## 2026-09-23 — The viewer does not fetch originals on its own over metered connections

The viewer's full-resolution intent timer fetched the original of every photo
a guest dwelt on for about six seconds (typically 5-15 MB each), streamed
from Drive through the Worker. On a phone with mobile data, browsing 100
photos silently cost about a gigabyte. With Save-Data on, a 2g/3g connection
or a coarse pointer, the timer now stops at the high-resolution preview;
zooming in and "Load original" still fetch the original on request.

## 2026-09-23 — Gallery navigation keeps the latest request

`navigate()` returned at once while a folder was still loading. After a
Back press the URL already showed the parent while the child then painted,
and a second click did nothing, so guests clicked again and often opened the
wrong folder. The newest request now marks the in-flight one stale (it skips
its crumbs, history entry and paint) and runs as soon as that one settles.

## 2026-09-23 — Zip tickets no longer make one Drive call per file

`createShareZipTicket` awaited an uncached `driveFileMeta` for every selected
file, one after another, so a 400-photo zip spent 20-40 s on Drive round trips
before the download could start, and near the 1,000-file cap it ran into the
subrequest limit. Name, size, type and revision now come from the share's
index rows (`files.json`), and only files missing from the index are looked
up in Drive, 20 at a time through the metadata cache.

## 2026-09-23 — The video coverage crawl is bounded and says what it skipped

The coverage scan fanned out over every subfolder at every level at once,
which ran into the Worker's subrequest cap and Drive's rate limits on big
shares. A listing error just stopped that folder, so its videos silently
dropped out of coverage and the pending list, and folders deeper than three
levels were never scanned without anything saying so. The crawl now runs six
listings at a time from a queue, marks folders it could not read, counts
subfolders it skipped for depth, and the coverage panel lists both.

## 2026-09-23 — The index job no longer overwrites video runner reports

In its warm phase, a share-index chunk read `previews:index`, added video
durations it had looked up, and wrote the whole key back at the end of the
chunk. Any runner report that arrived in between (new previews, failure
counts, run totals) was lost, the same last-writer-wins problem #126 fixed
for the reports themselves. The chunk now sends only the durations, as a
patch through the Durable Object queue the reports use; an entry whose
preview was replaced meanwhile is left alone.

## 2026-09-23 — Pipelines polls no longer read every share's file list

The Pipelines tab polls every 10 s, and each poll read
`stats/<slug>.files.json` from R2 for every active gallery share (often
megabytes each) just to count files and pending WebP previews. The index job
now also records `files` and `wants` (the `[id, rev]` of files that want a
preview) in the stats pointer it already writes, and the poll counts from
that. Pointers written before this change use the old path until the share's
next index run.

## 2026-09-23 — Pipelines lists transcoder runs however busy CI is

The Pipelines tab read the repository's last 20 Actions runs and kept the
transcoder ones. On a day of PR pushes, CI, review and Skylos runs filled
those 20, so a running preview or video job was missing: no "Running now",
no Cancel button. It now asks for the last 5 runs of each transcoder workflow
(three requests, same timeout) and merges them.

## 2026-09-23 — The Overview shows the share side too

The landing tab's stat cards covered drop links only, so checking how a
gallery sent yesterday was doing meant opening the Shares tab and scanning
every card. Overview now adds "Gallery opens", "Downloads" and "Data served",
summed from the per-share stats the overview response already carried.

## 2026-09-23 — Activity finds the same person the People tab shows

The Activity tab built person keys in the browser (`device:<id>`,
`name:<typed>`) without the People tab's merges and aliases. After a device
was merged into an e-mail, the "profile" button on its cards found nobody and
did nothing, and one person was counted as several. The tracker now attaches
the resolved key (`k`, from the same `personKey` the People tab uses) to
every event it returns, and the Activity tab prefers it. A key with no
profile fills the People search instead of doing nothing.

## 2026-09-23 — A person's links open the link itself

On a People profile, "Drop links used" and "Shares viewed" only switched to
the Drop links or Shares tab, so the admin had to find the card again. They
now use the dashboard's existing actions: a drop link opens its detail view
and a share opens its editor.

## 2026-09-23 — A failed drop-link save keeps the admin's edits

`saveDetail` wrote "Save failed." and then re-rendered the whole detail view
from the server, which replaced the message and put every edited field back
to its old value, so the edits were lost with no visible error. A failed save
now leaves the form as edited and shows the server's error; a successful one
re-renders first and then says "Saved.", so the message is not wiped.

## 2026-09-23 — Inline share requests obey the download safety list

`shareDownload` checked the public-download safety list (executables,
scripts, installers, archives) only when `?inline=1` was absent. Since #110
inline is limited to image, video and audio MIME types, but the list also
blocks by extension, so a file named `holiday.jpg.exe` that Drive calls
`image/jpeg` was still served inline, and a browser that cannot render it
downloads it. The block now applies to inline requests too; the smoke test
covers that file.

## 2026-09-23 — The Activity tab can load all of today

The overview carries only the newest 60 events, and "Load earlier" asked for
`before=<today>`, which excludes today. On a busy day the morning's events
were therefore never loaded, into the tab, the CSV export or the
people-from-activity view, and each 15 s refresh pushed more out. The paging
cursor now starts at tomorrow, so the first "Load earlier" includes today,
and the merged list drops events that the overview and the loaded days both
contain.

## 2026-09-23 — "Select all" in a gallery selects what is on screen

`selectAll` added every loaded file of every folder listing, ignoring the
kind filter, so with "Show: photos" the hidden videos went into the zip. On a
folder with more than one page it also selected only the loaded 200 files
without saying so. It now selects the rendered (filtered) files, and when a
folder has more pages a toast says only the loaded files were selected.

## 2026-09-23 — Uploads that die mid-way stay visible on the Live tab

When an uploader's tab crashed or lost the network, the session turned
"stale" and the Live tab, which listed only `uploading` sessions, dropped it
at once. Two minutes later the tracker pruned it, leaving no trace. The one
upload the admin most needed to see was the one that disappeared. Stale and
failed sessions now stay in the list with a "disconnected" or "error" pill,
while the badge and metrics still count only live transfers. When the
tracker prunes an unfinished session, it goes into "Finished this hour" as
"stopped · X of Y files". `scripts/live-dismiss-test.mjs` covers the prune.

## 2026-09-23 — The image runner never re-encodes a file after a lost report

When a batch report failed three times, the runner went on to fetch the next
batch. `/next` works from `job.items`, which the lost report never updated,
so the same files came back. In Replace mode the recompressed file was encoded
again from its own lossy copy, adding a second generation of loss; Copy mode
left a duplicate in `_compressed`; and Archive mode reported the second move
as a failure. The runner now skips file ids it has already handled in this
run, and stops ("report failed - resume from the admin") when a batch cannot
be recorded. The held batch is sent with the stop report.

## 2026-09-23 — A finished share-index job no longer reverts to "running"

Found while checking #131 in production: job `si-mubu2kqi-6cne6q56` had
been "running" since 2026-09-21, although its cursor said `phase: "done"`.
It showed as indexing on the admin cards and blocked the orphan sweep.
Chunks of different shares run in parallel, and each wrote back the whole
`share-index:jobs` list it had read at its start. KV has no compare-and-set
and its reads can be a minute stale, so a job's "done" was overwritten by
another chunk's old copy. Job changes are now sent as ops (`{add}` /
`{patch}`) to the LiveTracker Durable Object, which applies them to a fresh
read one batch at a time, as it does for the preview reports (#126, #127). The
stuck job closes itself on its next stall-resume chunk.
`scripts/share-index-jobs-test.mjs` runs a finish in parallel with an add.

## 2026-09-23 — Dismissing a live upload session sticks

"dismiss" on the Live tab deleted the session in the Durable Object, but the
uploader's next progress frame, about a second later, re-created it, so the
card came straight back and the button looked broken. Dismissed session ids
are now remembered for ten minutes, and their frames still feed the upload
digest but are not stored or shown. `scripts/live-dismiss-test.mjs` covers
it.

## 2026-09-23 — Upload sessions with a skipped or failed file finish on the Live tab

The drop page told the Durable Object a session was "done" only when every
file had uploaded (`done + warning === count`). A session with a file skipped
by preflight, canceled or failed never finished there: it never showed under
"Finished this hour" and quietly dropped off the Live tab two minutes after
the last frame, while the uploader's page said "Delivered". The page now
reports "done" by the same rule as its own summary (nothing queued, checking
or uploading), and the session-close event says how many files failed or
were canceled.

## 2026-09-23 — Image-job undo says when files could not be restored

When some originals of an archive job could not be moved back (permissions
changed, file deleted by hand), undo left them out of `remaining`, so the loop
ended, the button said "undone" and the job was marked undone while those
files still sat in `_archive/`. The endpoint now returns `failed`, the job
stays "done" so undo can be retried (a successful retry clears the error),
the button says "undone, N could not be restored", and the job's
"failed only" view lists those files with the reason.
`scripts/image-undo-test.mjs` covers a failed undo and its retry.

## 2026-09-23 — The orphan sweep waits for complete share indexes

"Clear orphaned media" kept every R2 object referenced by a share's
`files.json`. A share still on its first walk, or whose last index failed
before writing that file, had no rows or only some, so all of its cached
thumbnails and watched video previews were deleted, and the next visitors paid
cold Drive fetches again. The sweep now answers 409 and names the shares
while any active gallery share has no complete index or has an index job
running. Closed shares do not hold it up. The smoke test checks that an
incomplete index blocks the sweep and nothing is deleted.

## 2026-09-23 — Removing a folder from a share retires its media URLs

Share media URLs carry an HMAC over slug + file id with no expiry, and the
media route checked neither the PIN nor whether the file was still shared.
Download refresh re-minted a token for any old one after a PIN check. A
guest who had loaded a gallery could therefore keep loading thumbnails, the
full WebP previews and 720p videos from a folder the owner had since removed,
and keep downloading its originals. Shares now carry a `tokenEpoch`, bumped
when a folder is removed or the PIN changes, and media signatures are made
and checked under `slug.epoch`. Epoch 0 signs exactly as before, so no
existing URL breaks until an edit calls for it. `/api/share/refresh-dl` now
answers 410 for a file that the share's index no longer lists.
`scripts/media-epoch-test.mjs` covers the epoch rules.

## 2026-09-23 — Wrong PINs no longer spend KV writes

Every wrong PIN wrote two KV keys, the per-IP counter (`bf:`) and the
per-link damping counter (`bfg:`). Scripted guessing from rotating IPs could
burn the daily KV write allowance, after which completion flushes, link edits
and index pointers fail app-wide. With the LiveTracker Durable Object bound,
attempts are now counted in its in-memory rate-limit buckets and KV is
written only when a lockout starts: the escalating per-IP level, and a
per-link generation for the 10-minute damping. The thresholds are unchanged
(5 per IP, 60 per link per hour). Without the binding (tests), the KV
counters still apply. Trade-off: a DO restart forgets partial counts, but
never a lockout, which stays in KV. `scripts/pin-counter-test.mjs` checks
that there are no KV writes before the fifth wrong PIN, and a lockout on it.

## 2026-09-23 — Folders removed from a share leave its index

The share index marks each share folder `root: true`, and pruning only
drops folders no root reaches. A folder taken out of a share kept its root
flag from earlier walks, so it and its files stayed in
`stats/<slug>.files.json` for good: the preview and thumbnail runners kept
working on it, its R2 media stayed out of the orphan sweep, and the change
feed still counted its ids as known. Every index chunk now clears `root` on
folders that are no longer in `share.folderIds` and prunes what that
orphans. `scripts/share-roots-test.mjs` covers it.

## 2026-09-23 — Parallel image-preview uploads keep their Drive ids

`putSharePreview` uploaded each WebP to Drive and then read-modify-wrote the
base `share-previews:index` KV key. Eight shards PUT at once, so concurrent
PUTs overwrote each other and some files lost their `d` Drive id: those
previews 404'd until a later run re-made them, each loss orphaned a WebP in
`_share_previews`, and bursts hit the one-write-per-second KV limit. The
index write now goes through the LiveTracker Durable Object like the video
reports (#126): PUTs are applied one batch at a time, a burst becomes one KV
write, and a replaced WebP is trashed after the write.
`scripts/share-preview-put-test.mjs` sends 16 concurrent PUTs through a slow
KV stub.

## 2026-09-23 — Parallel video runner reports no longer overwrite each other

Every video runner shard (up to 20 per run) posts batch reports to
`/api/admin/previews/report`, and each did a read-modify-write of the single
`previews:index` KV key. KV has no compare-and-set, so concurrent reports
erased each other: finished previews showed as queued until a Drive repair,
failure counts were lost (so broken files were retried forever), and run
totals came out low. The Worker now forwards reports to the LiveTracker
Durable Object, which applies them strictly one batch at a time and merges
reports that arrive meanwhile into a single KV write. Delta keys, as used by
share previews, were not used here: the admin actions that delete entries
from this index would have been undone by the deltas unioned on read.
`scripts/preview-report-test.mjs` sends 12 concurrent reports through a slow
KV stub and checks nothing is lost.

## 2026-09-23 — Changing a gallery share's folders indexes them right away

`patchShare` stored new `folderIds` without planning an index job, so a folder
added to a gallery share had no counts, cover or warm previews until the
nightly run, while the card still read "Indexed 3 h ago". A folder or mode
change on a gallery share now plans a full index job and runs its first chunk,
as creating a share does. If a job is already running it is left alone; the
nightly run picks up anything it missed.
`scripts/share-edit-index-test.mjs` checks both cases.

## 2026-09-23 — The folder picker lists more than 100 folders

`driveListFolders` asked Drive for 100 subfolders and ignored
`nextPageToken`, so in a folder with more children the drop, share and
image-archive pickers never showed anything after the 100th name; pasting an
ID was the only way in. It now follows pages of 1000, up to 5000 folders.
`scripts/folder-list-test.mjs` checks that every page is listed.

## 2026-09-23 — The log area filter covers every area that logs

The Logs tab's area dropdown was a hard-coded list without `share-index`,
`share-previews` or `people`, which 14 `appLog` calls use. Clicking one of
those areas in the alert strip set the select to a value it did not have, so
it fell back to "all areas" and showed every error. The three options are
added, and the strip adds an option on the fly for any area the list lacks.

## 2026-09-23 — A failed Drive revoke is retried instead of forgotten

Redirect shares make their folders "anyone with the link" in Drive. When one
was paused, deleted or expired, `driveRevokePermission` ignored the response
and `revokeSharePermissions` cleared `permissionIds` anyway, so a token
failure or a Drive 5xx left the folder public while the app said access was
gone, with nothing left to retry. The revoke now reports success (404 counts
as already gone). Failures go to `drive:revoke-pending` with an error in the
Logs tab, and the nightly cron retries them. Drive gives every "anyone" grant
on a folder the same permission id, so the retry skips any folder a share has
granted again since. `scripts/revoke-retry-test.mjs` covers both paths.

## 2026-09-23 — The PR review action is pinned to a commit

`pr-review.yml` ran `anomalyco/opencode/github@latest` with the Anthropic
key and a GitHub token in its environment, so whatever was published next
ran with both. It is now pinned to the v1.18.32 commit like every other action
in CI; bump the SHA on purpose.

## 2026-09-23 — Saving settings no longer pushes a link's expiry out

The drop-link and share settings forms show the time left as whole days,
rounded up, and every save sent that number back as `expiresDays`. Changing
only the label on a link with 2 days 3 hours left reset it to 3 days from now,
so any edit extended the link by up to a day. Both forms now send
`expiresDays` only when the field was changed; the server already leaves the
expiry alone when the field is absent.

## 2026-09-23 — A failed completion flush no longer loses upload counts

`flushOne` wrote `recent:<slug>` before `stats:<slug>` and decided which files
were new from the recent list. When the stats write failed (KV write limit,
transient error), the retry found every file already in the recent list and
skipped the counters, the day rollup and the activity event for good. The
counters, rollup and events are now written first, and only then are the
files marked recorded (the `completed_files` index) and the recent list
written. "New" is checked against that index as well, so re-synced files past
the 200-row recent cap no longer count twice either.
`scripts/completion-flush-test.mjs` fails a stats write and a recent write
and checks each retry counts once.

## 2026-09-23 — Admin pollers start once and rest while the tab is hidden

`unlock()` started the 15 s overview poll, the 1 s live tick and the chart
poll every time it ran, and it runs again when a 401 sends the admin back to
the sign-in screen. Each re-sign-in doubled every request. The timers now
start once, skip their work while `document.hidden`, and one refresh runs
when the tab becomes visible again.

## 2026-09-23 — Preflight dedupe sees every past upload, not the newest 200

`/api/preflight` matched dropped files only against the link's recent-uploads
list in KV, which is capped at 200 rows, and the server cut each request at
500 files. Re-dropping an older folder, or any folder bigger than 500 files,
uploaded duplicates. Every verified completion is now also written to a
`completed_files` table in the LiveTracker Durable Object (idempotent per
Drive file id), preflight asks that index and unions it with the KV rows
(which still cover uploads from before the index existed), and the drop page
sends files in batches of 500 with one combined "already in Drive" toast.
`scripts/preflight-index-test.mjs` checks matching beyond the old cap against
real SQLite.

## 2026-09-23 — The Overview chart no longer counts share downloads as uploads

Share traffic is rolled up in `day_stats` under `share:<slug>` with the same
columns as drop links, and `timeseries()` summed every slug. A guest
downloading a 4 GB ZIP added 4 GB to "Data received", and gallery visits
inflated "Link opens" - so the chart disagreed with the drop-only stat cards
above it. The series now keeps the two apart: drop links feed
opens/sessions/files/bytes, shares feed `shareOpens`, `downloads` and
`servedBytes`, and the chart gains a "Gallery opens" chip.
`scripts/timeseries-test.mjs` checks this against real SQLite (node:sqlite)
and the still-pending in-memory deltas.

## 2026-09-23 — Archive mode no longer hides originals when an upload fails

In archive mode `putImageResult` moved the original into `_archive/` first and
uploaded its replacement second. A Drive 5xx or a size mismatch after the move
left the folder - and any share gallery on it - without the photo, and the
runner's retry then failed permanently because the original was no longer
where the job expected it. The replacement is now stored and size-verified in
the original's folder first; only then does the original move (a failed move
trashes the new copy), and a retry finds the original wherever it already is.
`scripts/image-archive-order-test.mjs` asserts the order with a failing upload.

## 2026-09-23 — The image archive keeps gain-map HDR photos as they are

The share preview runner already skipped Apple Adaptive HDR / Ultra HDR JPEGs
(sharp flattens the gain map to SDR), but the image-archive runner never
checked, so an archive or replace job quietly turned every HDR photo into an
SDR one - and in those modes the SDR copy takes the original's place.
`transcode-images.mjs` now calls `hasGainMap()` before encoding and reports
"gain-map HDR: original kept", which the worker counts as a skip, not a
failure. `image-rules-test.mjs` checks both halves.

## 2026-09-23 — The Drive change feed no longer sticks after a big burst

`maybeCheckChanges` reads at most five pages (5,000 changes) per check. When
it stopped there with more to read, it wrote the *original* page token back,
so every later check re-read the same first five pages and never reached
anything newer - after one large image-archive job or a big drop, shares
silently stopped picking up edits until the token expired. It now saves the
next page token with `behind: true`, and a behind cursor skips the 5-minute
window so the backlog drains on the next visit. `smoke-test.mjs` fakes a
seven-page feed and asserts the cursor advances.

## 2026-09-23 — Pausing an image rule no longer changes what it does

The rule's pause/enable button re-posted the whole stored rule. Stored options
keep the name-exclusion regex under `excludeRe`, but `normalizeOptions` only
read `exclude`, so every toggle erased the regex - the next nightly run then
re-encoded (and in archive/replace mode moved or overwrote) exactly the files
the admin had excluded. The toggle also sent `confirm: "REPLACE"` for the
admin.

Now a POST with an existing rule id and no `options` only flips state; the
recipe is never re-normalised, and a replace rule can be paused without a
confirmation. `normalizeOptions` also accepts `excludeRe`, and "load recipe"
restores the regex and the unticked folders. `scripts/image-rules-test.mjs`
covers toggle and re-save.

## 2026-09-23 — Fingerprint bans actually block

`adminBans` lowercased every value before storing it, but Fingerprint Pro
visitor ids are mixed-case and `isBanned()` compares them exactly, so a
"block fingerprint" from the People tab never matched the device it was meant
for (the admin still saw it as blocked). Only e-mails are lowercased now.
`scripts/identity-ban-test.mjs` fails if a fingerprint id loses its case.

Fingerprint bans stored before this fix are lowercased and cannot be repaired
from the stored value - unblock and re-block those devices from their People
profile.

## 2026-09-23 — Uploaded HTML/SVG no longer renders on the app origin

The deep review found that `/api/share/dl/<token>?inline=1` served any Drive
file with its own MIME type, inline, and without a CSP (API responses never
got `SECURITY_HEADERS`). An `.svg` or `.html` dropped through a drop link and
then shared - the "share this drop's folder" flow does that in one click -
became script running on `dropbox.losthusky.qzz.io`, where the admin's session
cookie is in scope. The same parameter also skipped the public-download safety
list, so `setup.exe?inline=1` downloaded anyway.

Inline is now honoured only for image, video and audio types (the only things
the lightbox and `<video>` render); everything else goes out as an attachment
and through the safety list. Every file response carries a `sandbox` CSP as a
second layer. `smoke-test.mjs` covers both: an SVG must come back as an
attachment under a sandbox CSP, and a blocked `.exe` must stay 451 with
`?inline=1`.

## 2026-09-23 — Whole-file and whole-surface review pass (PR #107)

Every review tool pointed at this repo reads a diff. Nothing read the code that
is already here, which is where the interesting problems live - the lost-update
race in the shard reports sat in `main` for weeks and no diff review would ever
have looked at it.

`.github/workflows/deep-review.yml` (manual dispatch) runs two passes:

- **file** - all 133 source files, each read end to end, asked about
  correctness, edge and empty states, resource cost, security, what is missing,
  and dead weight.
- **surface** - the 14 feature areas from `scripts/review/surfaces.json`
  (each admin tab, the share gallery, the viewer, media delivery, indexing, the
  drop page, the platform), server and client files together, asked whether the
  surface is complete, connected, organised, honest, and sound across file
  boundaries.

The prompts carry `docs/CONTEXT.md`, the house rules and the file's import
graph, plus an explicit list of what will be discarded - "consider adding
tests", style opinions, and any suggestion to adopt a framework. Twelve
findings maximum per target, each needing a location, a triggering scenario, a
consequence and an applicable fix.

Results land on an orphan `reviews` branch as `INDEX.md`, `TOP.md` (the fix-it
list) and `PLAN.md` (the makeover backlog: missing features with where they
belong, things that should link to each other, layout changes), plus one file
per target. Targets are fingerprinted, so a re-run only pays for what changed.

The same rubric also runs without an API key: `scripts/review/queue.mjs` hands
out the 154 targets (surfaces first, then files biggest first), a session does
the reading and writes the same JSON into `review-out/`, and
`scripts/review/mark.mjs` records the fingerprint so the queue survives a
compaction and notices when a reviewed file changes later.

Measured with `--dry`: ~900k input tokens for the file pass, ~444k for the
surface pass. `scripts/review-test.mjs` checks the plumbing against a fake API
and fails if a module belongs to no surface. Needs one secret,
`ANTHROPIC_API_KEY`. See [REVIEW.md](REVIEW.md).

## 2026-09-23 — Repo orientation: CONTEXT.md, RUNBOOK.md, docs archive (PR #106)

Seven of the thirteen files in `docs/` described a version of this project that
no longer exists, and there was nothing that told you where anything was. Every
session started by reading the tree.

- **`docs/CONTEXT.md`** — the file to read at the start of a session. What the
  product is, the bindings, a file-by-file map of `src/`, `public/`,
  `scripts/` and the workflows, how the four main flows actually work (upload,
  browse, the media ladder, background jobs), the KV and R2 key inventory, the
  conventions that are load-bearing, the traps already paid for (KV has no
  compare-and-set, `waitUntil` caps at 30 s, a Worker cannot fetch its own
  hostname, Drive only returns the fields you ask for, …), the ship-it SOP and
  how to probe production.
- **`docs/RUNBOOK.md`** — operating the live service: health in one curl,
  re-index a share, resume a stalled job, dedupe a folder, drain the preview
  backlog, sweep R2, chase a failed upload, rotate a secret.
- **`CLAUDE.md`** at the repo root — the ground rules, pointing at CONTEXT.md.
- **`docs/README.md`** — an index of what each document answers.
- **`docs/archive/`** — `PLAN.md`, `GITHUB.md`, `SETUP-REQUIRED.md`,
  `STATUS.md`, the lightGallery comparison, the UI 3.0 redesign package and
  the transfer.zip audit, each with a line in the archive README saying what it
  was and what replaced it. Nothing was deleted; the folder with a space in its
  name was renamed because paths with spaces break scripts.
- **`scripts/docs-test.mjs`** — docs rot quietly, so this fails the build when
  a link stops resolving, when CONTEXT.md loses a section, or when it names a
  file that no longer exists (86 paths checked today). README's project map was
  already six modules out of date; it is current again.

## 2026-09-23 — The RAW preview backlog was a lost-update race (PR #104)

Every nightly run made two to five hundred previews and the backlog fell by a
fraction of that, so the same RAW files were decoded again the next night. The
runner was fine: eight shards reported their results to one KV key, each
doing a read-modify-write, and KV has no compare-and-set - whichever shard
wrote last erased what the other seven had recorded.

- Each shard now writes its own `share-previews:delta:<run>-<shard>` key.
  Readers union the deltas over the base index (per file, so the Drive id
  recorded at upload is not clobbered by the run's report), and dispatching a
  run folds them into the base and deletes them, which is safe because the new
  run's shards have not written anything yet. No extra KV writes.
- The WebP thumbnail runner reported the same way and had the same race; it
  only affected what the Pipelines tab displayed, and is fixed alongside.
- `smoke-test.mjs` reports from four shards at once and fails if any of them
  is lost.
- Follow-up: compaction no longer deletes the deltas. Deleting raced with a
  shard writing one between the read and the delete, which cost exactly one
  file (`KAR00355.ARW`) on the first night. They carry a three-day TTL and
  expire on their own; re-merging a delta already in the base changes nothing.

Backlog after the fix: 149 pending → 1, in a single run that reported 1,494
previews where the previous run had reported 75.

## 2026-09-23 — CI on every PR, shared loading skeletons (PR #101, #102)

- **CI** (`ci.yml`): lint and all test scripts now run on every pull request
  into main and on main. They had only ever run on a laptop.
- **PR review** (`pr-review.yml`): opencode reviews pull requests. The job
  skips itself until an `ANTHROPIC_API_KEY` secret exists, so it cannot turn
  PRs red on its own. CodeRabbit already reviews as a GitHub App.
- **Skylos** now runs on pull-request diffs only. The whole-repo run on main
  failed permanently on ~61 pre-existing `innerHTML` findings, and a check
  that is always red is a check nobody reads.
- **innerHTML audit.** Skylos reports ~61 "unsafe innerHTML" findings on this
  repo and nobody had gone through them. All of them are escaped, set with
  `textContent`, or not text at all - the one thing worth fixing was that
  nothing stopped the next one from being different. `scripts/innerhtml-audit-test.mjs`
  now fails the build when a value whose name says it carries user text (a
  Drive file or folder name, an uploader, a label, an error or log message, a
  typed filter, an email) reaches HTML without `esc()` / `escAttr()` /
  `escapeHtml()`. Thirteen reviewed exceptions are listed in the test with a
  reason each, and the escapers themselves are asserted.
- **Loading skeletons** (`public/skeleton.js`): one vocabulary - lines, rows,
  cards, photo tiles, folder tiles - sized like the real content so nothing
  jumps when data lands. Used by the share opening screen, folder navigation
  (only when a listing takes longer than 180 ms), folder tiles waiting on
  stats, the admin log, upload sessions and the Pipelines tab.

## 2026-09-21 — R2 holds thumbnails and watched video previews only (PR #98, #99)

R2 had grown to 17.9 GB, past the 10 GB free tier, and 11.74 GB of that was
10,257 `preview-webp` objects: 4096px WebP renditions the runner builds from
RAW/HEIC/TIFF originals. The bucket is now, by construction, for the two
page-load thumbnail tiers plus video previews people actually watch.

- `thumb-lo` / `thumb-md` are the only tiers read from or written to R2 on a
  page load. `thumb-hi` is served live from Google (`=s1600`), `preview-webp`
  streams from Drive's `_share_previews` folder, and both stay fast through
  Cloudflare's edge cache instead of through storage we pay for.
- `video-720` went back to being an on-demand R2 cache: a full (byte-0) play
  warms the preview into R2, so only watched videos get a durable copy and the
  30-day lifecycle ages out the rest. Fast seeking survives for the videos that
  get seeked.
- `putSharePreview` stores the WebP in Drive and records the Drive id in the
  index; the thumbnail runner no longer produces the hi tier; the
  "smaller (WebP)" download streams from Drive.
- `scripts/migrate-r2.mjs` plus two admin endpoints did the one-time,
  resumable move of the existing preview objects R2 → Drive with no re-encode,
  then swept the stale `thumb-hi` objects.
- **Warm-on-browse** (PR #98): opening a folder asks the Worker to pull that
  folder's heavy tiers into the edge cache, capped at 15 files. The Worker does
  the fetching, so a viewer's own bandwidth is never spent warming something
  they may not open; the client skips it entirely on data-saver or 2G.

Result: R2 fell from ~17.9 GB to ~2–3 GB with nothing becoming unviewable, and
RAW previews survived in Drive without being re-encoded.

## 2026-09-21 — Pipelines tab, folder dedupe, changes applied in any phase (PR #96)

- **Pipelines tab** in admin: one page for everything running in the
  background - share-index jobs with their live cursor, the RAW/HEIC preview
  runner, WebP thumbnail runs, video previews, the image-archive job, the
  Drive change feed and the last orphan sweep - plus the GitHub Actions runs
  behind them (with `GITHUB_TOKEN`), cancel buttons, and the existing
  Process now / Run now / Sweep actions. Polls every 10 s while something
  runs, 30 s otherwise. The thumbnail runner now reports progress
  (`share-index/thumbs-report`) and the orphan sweep notes its last result.
- **Folder dedupe** (`share-index/dedupe`): same md5 + size inside a folder
  subtree, oldest kept, the rest to Drive's trash, index updated by a
  targeted job. Dry run by default. Name-only matches are reported only.
- **Fix:** the share index asked Drive for file metadata without `trashed`, so a
  file moved to the trash (dedupe, admin trash, a user tidying up) kept its row
  until a full walk. Metadata now carries `trashed` and targeted jobs drop it.
- **Fix:** changes folded into a running index job during its warm phase were
  never applied and vanished when the job finished. Changes now apply in any
  phase and re-open the walk when folders are queued.

## 2026-09-21 — Upload preflight and session log, runner decode fixes, folder sort/filter/hover (PR #95)

Second design doc, [upload flow and loose ends](superpowers/specs/2026-09-20-upload-flow-and-loose-ends-design.md),
verified against the code before anything was changed. Most of §1 already
existed (instant listing, real XHR progress, stall abort + retry, 308
resume, Drive size check before "done", per-file telemetry in the DO). A
deliberate test upload on `/d/temp` reproduced exactly one thing: dropping
the same file again after a reload uploads a second copy.

- **`POST /api/preflight`** (§1.2): one batched request per drop of files
  before a byte leaves; matches completed uploads on name + size, and on
  `lastModified` when both sides recorded it (completions now store `lm`).
  Duplicates show as *already in Drive – skipped* with "upload anyway" on the
  row; items sit in a `checking` state (never `queued`) until the answer or
  a 6 s timeout, so a duplicate cannot start uploading first. Fails open.
- **Verifying state** on the happy path; stall watchdog 60 s → 20 s; error
  rows carry a short code (`E_STALL`, `E_NET`, `E_QUOTA`, …) with the raw
  message in the row's tooltip.
- **Upload sessions** panel on the link detail page (§1.5):
  `GET /api/admin/upload-sessions/:slug?type=&file=` reads the telemetry the
  page already flushes (DO table `telemetry_batches`, 30 days) grouped by
  browser session, so a "why did it fail" is a lookup.
- **Progress bar kept animating after delivery**: the stripe animation now
  runs only in the `uploading` phase; a delivered queue shows a still green
  bar, a paused/offline one a still striped bar. `checking` and `skipped`
  count towards the summary correctly (skipped files never send bytes).
- **Runner** (from the worker logs): iPhone HEICs failed in libheif
  ("Unsupported codec", "Non-existing depth image") — the HEVC plugin is
  installed and `pillow-heif` is the fallback decoder; R2 `put 500 (10001)`
  is retried; files every decoder refuses (Lightroom HDR DNGs) are recorded
  `skip:"unsupported"` and served as originals instead of failing nightly;
  one summary log line per report batch instead of one per file.
- **Thumbnail sizing** (§2): explicit per-tier caps + quality (lo 512/q75,
  md 1024/q78, hi 1600/q80) — the runner resizes before encoding. The
  ~1 MB average was the preview tier (left at 4096/q84 on purpose).
- **Duration** (§3.1): file rows keep Drive's `durationMillis` from the walk;
  the warm phase re-asks Drive for the original first (processing finishes
  later), then the preview file. Client badge fallback stays.
- **URL on refresh** (§3.2): regression contract in `share-viewer-test.mjs`;
  the #87 fix is the one deployed.
- **Folder gaps** (§4): `GET /api/admin/share-index/gaps/:slug` lists
  subfolders never walked and empty folders; icon-only tiles after a full
  index are empty folders by design.
- **Folder sort / filter / hover** (§5): sort applies to folders via their
  stats (newest, oldest, largest, most photos, most videos); a *Show:
  everything / photos / videos / other* filter hides files and folders
  without that kind; hovering a folder opens a card with cover, counts,
  size, date range and last change, positioned with the flip-then-clamp
  rule (`positionPreview()`, unit-tested).
- Viewer: guarded a late PhotoSwipe "change" after close (seen in the client
  error log).

## 2026-09-20 — WebP thumbnails, even folder grid, 5,000-file preview runs (PR #94)

- **Thumbnails are stored and served as WebP.** Drive only hands out JPEG
  derivatives; the new `thumbs` job in `transcode-share-previews.yml`
  (`scripts/transcode-share-thumbs.mjs`) pulls each one through the worker
  (`thumb-source`, which answers `204` once a WebP is already in R2),
  re-encodes with sharp (q80) and PUTs it under the same content-addressed
  key - lo + md for every file, hi for photos over 3 MB. Roughly a third of
  the bytes in R2 and on the wire. The Worker no longer pre-fills JPEG
  thumbnails in its warm phase (it still fills on a live cold miss); a
  finished share-index dispatches the runner instead.
- **Folder cards** are a uniform grid (`repeat(auto-fill, minmax(228px,1fr))`)
  with a fixed two-line name slot so counts and dates line up across the row;
  icon-only cards take the same box.
- Preview runner defaults raised to 5,000 files over 8 runners per run.

## 2026-09-20 — Drop creation can create the share too (PR #92)

Spec §7 of the [media-cache plan](superpowers/specs/2026-09-20-media-cache-ladder-design.md).
"Also create a share link for this drop's folder" in the drop form: the
Drive folder is created up front instead of lazily, a gallery share with the
drop's slug, sign-in setting and PIN is created on it, and its first
share-index run starts immediately - so the share is warm before the drop
link is even handed out. `createShareRecord()` is the one share-creation
path both the share form and the drop form use.

## 2026-09-20 — RAW / oversized previews and "smaller (WebP)" downloads (PR #91)

Spec §5, §5.1 and §6 of the
[media-cache plan](superpowers/specs/2026-09-20-media-cache-ladder-design.md).

- **`scripts/lib/image-decode.mjs`** is the one RAW/HEIC decode path, shared
  by the image-archive runner and the new share-preview runner. It carries
  the fidelity rules: `dcraw_emu -o 1` (explicit sRGB, never the tool's
  default), `copyMetadataUpright()` (the only way tags go back onto rotated
  pixels - orientation always cleared), and `hasGainMap()` (Apple Adaptive
  HDR / Ultra HDR markers; a bare MPF segment does not count).
- **`scripts/transcode-share-previews.mjs`** + `transcode-share-previews.yml`
  (nightly, sharded) make a WebP preview-equivalent (long edge 4096, q84,
  ICC kept, upright) for RAW / HEIC / TIFF and decodable photos ≥ 50 MB in
  indexed shares, PUT it to R2 as the `preview-webp` variant and report in
  batches (one KV write each). Gain-map HDR JPEGs are skipped on purpose and
  the original is served - honest fallback over silent SDR flattening.
- **Serving.** The WebP becomes the gallery's high-resolution tier for those
  files; ≥ 50 MB decodable originals no longer auto-load in the viewer - a
  **Load original (98 MB)** button in the asset ladder fetches the real bytes
  through the existing verified Range path.
- **Downloads.** A "Download: original / smaller (WebP)" control on the share
  page. Single downloads swap to the WebP via `?dl=<name>`; ZIPs (`format:
  "webp"`) stream previews straight from R2 and fall back to the original for
  anything not processed yet.
- Admin Shares pane: **Make RAW previews** dispatches the runner; a finished
  full share-index also dispatches it.

## 2026-09-20 — share-index: folder stats from R2, change detection, rich folder tiles (PR #87)

Spec §2, §2.1, §3, §3.1, §4 and §8.3 of the
[media-cache plan](superpowers/specs/2026-09-20-media-cache-ladder-design.md).
Opening a folder no longer walks Drive to count it.

- **`src/share-index.js`** - a `share-index` job walks a share's tree in
  chunks of `INDEX_CHUNK` subrequests (40 default; fits the Free plan), writes
  per-folder stats and the file list to R2 after every chunk (partially
  walked folders show real numbers at once), then pre-warms thumbnails into
  the cache ladder (512px always, 1600px for photos over 3 MB). Cursor and
  progress live in R2; KV is written only when a job starts and ends, so a
  23k-file walk costs four KV writes, not thousands. Each chunk re-invokes
  the Worker on its own `/continue` route; the nightly cron resumes anything
  dropped. The lock is per share, on its own `share-index:jobs` key.
- **`src/share-changes.js`** - one Drive `changes.list` cursor for the whole
  app, polled at most every `CHANGE_WINDOW_SEC` (5 min) from the background
  of a share listing. Changed ids are intersected with each share's known
  files *and folders* (a new file inside a known folder counts) and start a
  targeted job for just those ids. Expired tokens re-anchor; the scheduled
  full walk (`INDEX_SCHEDULE`, per-share override in the editor, forced
  monthly) is the safety net. `sweepOrphans` backs the admin "Clear orphaned
  media" button.
- **`/api/share/summary`** answers from the blob (zero Drive calls, zero KV
  writes) once a share is indexed; `/api/share/stats` hands the gallery every
  folder's subtree totals and cover, keyed by the listing's fid.
- **Folder tiles** show the newest photo, photo/video/folder counts, size and
  "Modified N ago" when stats exist, and stay icon + name otherwise. Names go
  through `textContent`; nothing from Drive is rendered as HTML.
- **Video tiles that said "video" instead of a length**: those originals have
  no `videoMediaMetadata` in Drive and their preview was made before the
  runner reported durations. The warm phase now reads the duration off the
  720p preview file (which Drive does describe) and backfills
  `previews:index`; as a fallback the tile badge fills in the moment the
  browser learns the duration on hover.
- **Deep link lost on reload** (follow-up to #85): the boot-time root hop
  called `pushState(pathname)` and wiped the hash before the restore ran.
  It no longer touches history, and the URL is re-synced to the crumbs after
  a restore.
- **Hover zoom** now respects the stuck toolbar at the top and the phone
  selection bar at the bottom, picks the roomier side when neither fits, and
  leaves oversized tiles centred.
- Creating a gallery share queues its first index; the share card shows
  "Indexed 2 h ago / Indexing… / Not indexed yet" and a **Process now** button.
- Follow-ups from the first prod run (PRs #88–#90): chunks are time-boxed to
  `INDEX_CHUNK_MS` (20 s) because background work is cut off at 30 s; the
  continuation goes through a `SELF` service binding because a Worker cannot
  fetch its own hostname (error 1042); stats count as complete once the walk
  ends rather than after every thumbnail is warm; warming runs six files at
  a time. The 23,669-file share walked in five chunks.

## 2026-09-20 — Media cache ladder: thumbnails and previews served from R2 behind the edge (PR #86)

Spec §1 + §8.3 groundwork of the
[media-cache plan](superpowers/specs/2026-09-20-media-cache-ladder-design.md).
Nothing here touches what is fast already; it removes the Drive round trip
from everything that has been seen once.

- **New `src/media-cache.js`** - `serveMedia()`: edge `caches.default` →
  R2 `MEDIA_BUCKET` → Drive, keyed `media/<fileId>/<variant>-<rev>` where
  `rev` is the Drive md5 (or modified time). A changed file gets a new key;
  old objects age out through the bucket's 30-day lifecycle rules. Ranged
  reads (video scrubbing) skip the edge and read R2 with `{ range }`; a
  `bytes=0-` open is treated as the whole file so it fills the caches.
- **Stable thumbnail URLs.** `/api/share/thumb/<token>/<tier>` rotated its
  signed token on every listing, which is why a reload re-downloaded every
  thumbnail: the browser never saw the same URL twice. Listings now hand out
  `/api/share/media/<slug>/<file>/<variant>/<rev>/<sig>` - same bytes, same
  URL, for every viewer - served `immutable` for 30 days, so the browser's
  own HTTP cache is the L0 tier with no JavaScript in the way. The signature
  has no expiry; the share's state and the viewer's sign-in are checked on
  every request, hit or miss, before any cache is consulted (§1.2).
- **720p video previews** ride the same ladder (`video-720`), keyed by the
  preview file's id so a regenerated preview gets a fresh URL. No parallel
  video path.
- `md5Checksum` is now part of the Drive listing and metadata fields.
- Bucket `husky-drop-media` created with 30-day expiry rules on `media/`
  and `stats/`; `MEDIA_BUCKET` binding in `wrangler.jsonc`. The code runs
  without the binding (edge + Drive only), so a downgrade fails soft.
- R2 Data Catalog and D1 were considered and skipped: the catalog is for
  Iceberg analytics engines, and D1 would replace the one-JSON-per-share
  stats blob with rows without removing any work from the read path.

## 2026-09-20 — Share gallery: hover zoom stays on screen, deep links survive a reload (PR #85)

First slice of the media-cache plan
([spec](superpowers/specs/2026-09-20-media-cache-ladder-design.md), §0).

- **Hover zoom clipped at the window edge.** The tile scales from its centre,
  so a first-column tile grew half off-screen. On `pointerenter` the tile
  measures itself against the viewport and snaps its `transform-origin` to
  whichever edge would clip (left/right/top/bottom), growing inward instead.
  Pure helper `hoverZoomOrigin()` in `share-gallery-layout.js`, unit-tested.
- **Refreshing inside a folder dropped to the root.** The folder path already
  lived in the URL hash (`#fid/fid`); nothing read it on boot. The gallery now
  walks the hash down from the root before the first paint, so a reload, a
  pasted deep link, and the round trip through Google sign-in all land back in
  the same folder. Browser back into a folder we had climbed out of via the
  breadcrumb used to fall to the root too - it rebuilds the path the same way.
- **Listings are kept in the browser Cache API** (`husky-media-v1`) for the
  same 5 minutes the in-page cache already honoured, so that reload paints
  from local data instead of re-listing Drive. New `share-cache.js`; the
  thumbnail bytes themselves move to the same store in the next slice.

## 2026-09-17 — Where the missing thumbnails and durations actually went (PR #80)

The tiles with no still are exactly the tiles whose badge reads "video", and
that is not a coincidence. `thumb` and `dur` came from one place only: Drive's
own `thumbnailLink` and `videoMediaMetadata`. Drive generates both itself, after
upload, and for a good number of these files it never did - so both were empty
while `size`, which comes straight off the file, was always right.

- Every one of those files now has a 720p H.264 preview, which Drive is
  perfectly happy to describe. A file missing Drive metadata now borrows the
  preview's: the duration and shape that ffprobe already measured on the runner
  and reports with the batch, and a thumbnail served from the preview file.
  Anything Drive did supply still wins.
- **Hover stopped producing a still at all** after PR #79: a poster attempt set
  a guard it never released and could mark the file as permanently unthumbable,
  so the hover-time capture was skipped afterwards. The guard is released after
  every attempt and a failed poster no longer disables hovering.
- Poster capture asked for metadata only, which stops at `readyState 1` and
  leaves no frame to draw. It asks for data now.
- **Hover zoom scaled the chrome with the tile**: at 1.5x the filename, checkbox
  and download button were 1.5x too. Each overlay scales back by the same
  factor from its own corner, so only the picture grows.

## 2026-09-17 — Share gallery: posters on load, hover card rebuilt (PR #79)

- **Videos with no Drive thumbnail stayed blank chips** until you pointed at
  them: grabbing a frame only happened inside the hover preview. Tiles now pull
  their own poster as they scroll into range, three at a time since each one
  downloads the 720p preview to decode a frame.
- **The progress bar only appeared on the first hover.** `attachBufferBar` ran
  only on the hover that first parented the video element, and the bar removed
  itself on every `pointerleave` - so from the second hover on there was none.
  It is rebuilt each time now.
- **And it was invisible anyway**: the bar sat at `z-index: 3`, under the
  caption's readability gradient at `4`. It goes above the caption, is taller,
  has its own dark track and a glow on the played portion, and the caption
  leaves room for it.
- **The play glyph is gone.** Hovering already plays the clip; the duration
  badge is what marks a video, so every video carries one - clips with no known
  duration read "video" - and it stays visible without hovering.
- **Hover zoom is now a choice**: auto, off, subtle, medium, large, in the
  gallery toolbar. Whatever is picked is scaled by the density slider, because
  growing a tile only helps when the tile is small: at the densest setting a
  tile has room and needs the detail, at the largest it already fills the row.
  Even "large" settles at 1.0 on full-size tiles.
- **Scrolling**: anchor and programmatic jumps are smoothed. The wheel is left
  alone on purpose - smoothing it changes how far a flick travels. The jitter
  was paint cost, so tiles are now layout/paint islands and off-screen ones skip
  rendering entirely.

## 2026-09-17 — Never transcode the same file twice (PR #78)

The worker decides what is pending from `previews:index`, and the index only
learns about a file once its batch report lands. Three ways that let a file be
done more than once, or counted more than once:

- **A report that never landed was thrown away.** `report()` cleared the buffer
  before sending and gave up after three attempts, so those results were lost
  and the files looked pending again on the next fetch - transcoded a second
  time, at full cost. Failed results are now put back for the next flush.
- **No runner-side memory.** A runner now keeps the ids it has claimed and drops
  them from later batches, whatever the server offers. If a whole batch comes
  back already-done, it stops rather than looping.
- **The run summary double-counted.** `run.done` and `run.bytes` were incremented
  per report, so a re-sent report inflated them, and a file that failed and then
  succeeded counted in both columns. Each file is now counted once, by its
  latest outcome.

Per-folder coverage was already right (`ready + waiting = videos` on every row);
these fix the run totals and the wasted work behind them.

## 2026-09-17 — Silent sources, honest stats, transcoding hero (PR #77)

- **ffmpeg exit 234 on videos with no audio.** `-c:a aac -b:a X -ac 2` was passed
  unconditionally, so for a source with no audio stream ffmpeg built an output
  audio stream with nothing feeding it and died with
  `aost#0:1/aac … Error initializing a simple filtergraph`. The probe now
  reports `hasAudio` and those files encode with `-an`. Any other encode failure
  is retried once without audio, which also covers channel layouts ffmpeg will
  not resample and codecs it cannot decode - a silent preview beats none.
  A silent H.264 720p file can now fast-remux too; it used to re-encode because
  the compliance check demanded an aac or mp3 track.
- **"3777 · 103%" ready out of 3654 videos.** Nothing was transcoded twice. The
  overview counted every preview in the index - including ones whose original
  has left the shares - and the dashboard showed that against the folder tree's
  video count. Coverage numbers now come from the tree only, the index size is
  reported separately, and previews outside the shares are counted as
  `orphans` and shown in the Coverage header. "Waiting" was hitting 0 for the
  same reason.
- **Duplicate previews in Drive.** A run cancelled between transcoding and its
  batch report gets redone next time, and `putPreview` always creates a new
  Drive file, so the old one was leaked forever. The report now trashes the
  preview it replaces.
- `-threads 2` on x264: six workers sharing four vCPUs were each trying to use
  every core.
- **Transcoding now** is rebuilt around one large progress bar and a large
  percentage to three decimals, with done/total, compression, throughput per
  minute, estimated time left and failures beside it.
- Finished files in the live feed no longer carry a chip that reads like a
  "transcode" button.
- Folder indent guides are coloured per depth, VS Code style, so nesting reads
  without counting pixels.

## 2026-09-17 — Coverage table: undo the global form styles (PR #76)

The folder checkboxes rendered as 48px slabs and selected rows smeared
sideways over the neighbouring columns.

- `input, select` sets `width: 100%`, `min-height: 48px` and 12px of padding for
  every field on the site. `.pick` set only width and height, so the height and
  padding still applied: a 48px checkbox that stretched every row with it. It
  now resets `min-height`, `padding` and `box-sizing` as well. The coverage search
  field had the same problem.
- `.tree-cell` was `display: flex` on a `<td>`, which takes the cell out of the
  table’s column layout - that is what pushed the selected rows’ background
  across the Share and Progress columns. The cell is a table cell again and a
  span inside it does the laying out; same for the progress cell.
- Rows are tighter: 4px of vertical padding, a 15px checkbox, smaller process
  buttons and a narrower progress bar, so more of the 115 folders fit on screen.

## 2026-09-17 — Previews: fan out to 20 runners, rebuilt coverage panel (PR #74)

Asking for 4,000 videos ran 300 of them, on one runner, for 50 minutes.

- **Run limits are honoured.** `startPreviewRun` clamped every request to 300
  regardless of what the admin typed. The ceiling is now 5,000, and the toolbar
  input says "videos" so the number means something.
- **The work is spread over runners.** GitHub gives a public repo 20 concurrent
  Linux runners, each 4 vCPU / 16 GB / 14 GB SSD with a 6-hour job cap, so the
  workflow is now a matrix of up to 20 jobs. Each runner asks the worker for the
  videos whose id hashes to its shard — a stable hash, not a slice of the list,
  because the list shrinks as the other runners report. A `plan` job warms the
  Drive tree cache first so 20 machines do not crawl Drive at once.
- **Per-runner concurrency follows the CPU count** (cores + 2, capped at 6 for
  the 14 GB disk) instead of a fixed 3. A worker spends much of its life on the
  network, so more workers than cores keeps ffmpeg fed.
- **One run, many runners, one live panel.** The Durable Object used to be reset
  by each runner's hello and keyed workers by slot number alone, so runners
  overwrote each other. It now tracks runners by shard, keys workers
  "shard:slot", and only calls a run over once the last runner leaves.
- **Stop a run** from the dashboard (`POST /api/admin/previews/cancel`). GitHub
  has no pause, so this cancels; whatever was already reported is kept.
- **Coverage panel rebuilt**: select-all with a mixed state, shift-click ranges,
  press-and-drag over the checkboxes, search, All/Waiting/Failed/Done filters, a
  real folder tree with collapsible subtrees and indent guides, a live "n
  folders · n videos" selection readout, and a 16px checkbox in place of the one
  that ate a row of height. Selection survives a rescan.
- The folder tree is rebuilt from parent ids. The scan walks sibling folders
  concurrently, so its list is not depth-first and indenting by depth alone
  nested folders under the wrong parent.
- **Runs panel**: runner count control, per-run failure count and a "retry this
  run's failures" button, and the toolbar no longer redraws under your caret
  while you are typing a limit.
- Panels in the tab had no gap between them; they do now.

## 2026-09-17 — Video previews tab: stop the flicker loop (PR #73)

The dashboard rebuilt the whole Video previews tab on every WebSocket tick and
every 20s poll, and each rebuild asked for a fresh Google Drive crawl of ~3,600
files. Clicking "retry" on a failed transcode landed in that loop, so the tab
flickered, reset folder checkboxes mid-click, and stalled on a scan that
Cloudflare eventually cut off with a 524.

- A poll or telemetry tick now patches the stat cards, live monitor, runs table
  and failed list in place. Only the first paint renders the whole tab, and the
  coverage table is left alone unless coverage itself reloaded.
- A refreshed overview keeps the folders it already has instead of dropping them
  and re-crawling. `?fresh=1` is now only about re-crawling Drive, which is the
  coverage endpoint's job; the overview always answers from cache.
- One Drive crawl at a time, bounded at 60s on the client so a hung scan fails
  into the inline retry strip instead of wedging every later scan.
- Retry / run / run-end refresh coverage from the cached tree (one KV read)
  instead of forcing a full re-crawl.
- The overview no longer invents coverage from the index: it reported "420 · 100%
  ready" while 3,200 videos had no preview. `videos` and `pending` are null until
  the crawl lands and the cards show "…". "Failed" counts files that used all 3
  tries, matching its label and the coverage numbers.
- A cancelled run no longer shows as "running" forever, and a runner that dies
  without saying goodbye stops pinning the dashboard to "live" (no telemetry for
  2 minutes = gone).
- Event handlers are delegated on the tab body and attached once, so swapping
  panels can neither lose them nor stack duplicates.

## 2026-09-19 — Activity v2, session continuity, previews cache (PR #81)

- **Activity tab** rebuilt: stats strip for the filtered set, filters for
  kind (drop/share/admin), person, link, range (today…14 d, pulls earlier
  days as needed), sort, search; three views - session cards, flat table
  (500 rows), per-person totals; CSV export; refresh; "clear filters".
  Person identity uses the device→account map, so the visit before the
  Google redirect and the one after are one card.
- Drop and share pages keep their session id in `sessionStorage`, so the
  sign-in reload continues the same session instead of starting a new one.
- Previews: the share tree cache has no TTL any more (overview answers
  instantly; scans refresh it); "finished" is logged and mailed once per
  run instead of once per parallel runner; stat shows "…" not "null".
- Log rows: compact dates, wider column; sidebar live-updates dot no longer
  squashed; icons drop their trailing margin when last in a control.
- `admin-activity-tools.js` holds the toolbar and table/people views.
- Stitch retries once after 20 s on Gemini 503/429 (PR #82).

## 2026-09-16 — Archive links, rules verdicts, overview skeleton fix (PR #69)

- Drop and share links can be **archived** (PATCH `{archived}`): closed to
  visitors like an expired link, folded into "Expired & archived" /
  "Archived" in the admin, nothing deleted.
- Fingerprint Rules Engine: with `FP_RULESET_ID` the Server API call
  evaluates the ruleset; `rule: block` shows as a risk tag with the rule.
- Fingerprint Pro (metered) runs once per device to seed `hd_fp`, then
  only for signed-out visitors and at most once a day (`hd_fpv`).
- Overview skeletons now clear on first render (`reconcile` strips them).
- Person timeline was hidden by the activity-tab CSS; device cells wrap
  instead of clipping; profile spacing tidied.

## 2026-09-16 — Log selection, profile v2, Server API v4 (PR #68)

- Alerts & log: click / shift-click / drag to select rows, copy as text,
  mark errors read (localStorage) - read errors leave the badge and strip.
- People profile: identity chips (typed names, linked cookies/fingerprints
  with unlink), meta row, device cards with grouped cells and risk tags.
- Fingerprint Server API v4 (`/v4/events/{id}`, Bearer). Agent calls tag
  each event with the link slug/kind and `linkedId` = signed-in e-mail.

## 2026-09-16 — Fingerprint verdicts (PR #67)

- Hello sends the Pro `event_id`; with `FP_SERVER_KEY` the worker fetches the
  Server API event and stores confidence, OS/browser version, device, city,
  ASN, VPN/proxy/Tor/datacenter, tampering, anti-detect, dev tools,
  high-activity, suspect score and velocity on the device row. Risk flags
  render as red tags in Devices; risky visits warn in the system log.
- Gemini model bumped to `gemini-3.6-flash` (2.5 retired for new keys).

## 2026-09-16 — Gemini + Fingerprint Pro (PR #64)

- Stitch uses Gemini (free AI Studio key, `GEMINI_API_KEY`) when set;
  Anthropic stays as the alternative.
- Fingerprint Pro agent (public key, region `ap`) is loaded first; the
  vendored open-source agent remains the ad-block fallback. CSP allows
  `fpjscdn.net` / `*.fpjs.io`. Visitor ids are now alphanumeric, not hex.

## 2026-09-16 — AI identity stitching (PR #63)

- Nightly (with the 22:45 cron) `src/stitch.js` sends known accounts and
  unsigned visits - OS, browser, screen, timezone, language, places, links,
  times, typed names - to Claude and stores merge *suggestions* with a
  confidence and reason. The People tab lists them with merge / dismiss;
  nothing merges automatically. Needs the `ANTHROPIC_API_KEY` secret.

## 2026-09-16 — Identity, sessions, bans (PR #62)

- **Fingerprint.** Drop and share pages load a vendored FingerprintJS v3
  (MIT) and keep the visitor id in `hd_fp`; events carry it as `p`. A
  fingerprint that ever signed in aliases to that account, so a device that
  clears cookies or opens a no-sign-in link is still recognised.
- **Sessions.** `/api/hello` records one row per device with client details
  (screen, tz, language, platform, browser, cores, memory, touch, network,
  installed-app, referrer). People profiles show them under Devices.
- **Bans.** Block a Google account, device cookie or fingerprint from the
  profile; blocked visitors get 403 on pages, upload sessions and share
  listing/downloads. List + unblock on the People tab.
- **Identify everyone signed in.** A Google session names the uploader/viewer
  even on links that do not require sign-in.
- **Folder alias.** Per-uploader folders are `Name -- Alias`; signed-in
  uploaders get their Google name locked in and only pick the alias.
- **People UI.** Cards are a fixed grid (uploads / views / last seen);
  unsigned visits and blocked entries fold into their own sections; profile
  gets Devices and block buttons.

## 2026-09-16 — People merge (PR #57)

- Admin can merge a device/typed-name profile into a Google account from
  the profile page (and unlink). Stored in a DO `aliases` table.
- Typed names that only one signed-in account has ever used alias to it
  automatically, so a name used on a link without sign-in still resolves.
- E-mail-shaped uploader names on older events count as the account (#54).
- Runner: darktable-cli gets isolated config/cache dirs and its stderr tail
  lands in the skip reason (#55, #56).

## 2026-09-16 — People, alerts, admin motion (PR #53)

- **People tab.** Visitors are stitched into one profile by Google account,
  falling back to a new anonymous `hd_did` device cookie, then the typed
  uploader name. The DO keeps an `identities` table (device → email) so a
  device that signs in later is attributed retroactively on read; nothing
  extra hits KV.
- **Activity** rows say whether they came from a drop link or a share and
  group by the same identity key; sessions link to the person's profile.
- **Alerts & log.** Client errors from drop/share pages now carry stack,
  breadcrumbs (last ~25 actions), a state snapshot (queue counts, online,
  paused, connection type) and land in the system log under `client`; the
  admin gets one e-mail per page per 15 min. The tab shows an alerts strip
  and a nav badge for errors in the last 24 h.
- **Motion.** Pane transitions, staggered list entrance, skeletons on the
  overview/people/logs, stat tick on change; all off under
  `prefers-reduced-motion`.
- **Fixes.** Sidebar lock/status row is a two-column grid so the button no
  longer collapses; `.ico` baseline fixed at the root.
- Diagnostics routes (`/people`, `/person`, `/log`, `/logs`) moved out of
  `live.js` into `live-diagnostics.js` to keep it under 500 lines.

## 2026-09-16 — HDR DNG fallback (PR #52)

- Runner tries `darktable-cli` when libraw and the embedded preview both
  fail - Lightroom HDR-merge DNGs (linear float) in the ARW test folder
  were the case. Reported as `via: darktable`.

## 2026-09-16 — System log, email digests, recurring rules, outcome switch (PR #51)

- **System log** tab (`src/applog.js`): job start/queue/finish/pause,
  every failed file, rule runs, Drive store failures, email attempts.
  Stored in the LiveTracker Durable Object's SQLite (`app_log`, capped at
  3000 rows) - zero KV writes. Filter by area and level, page older.
- **Email digest** (Resend, existing `NOTIFY_*`) when an image job or a
  video-preview run finishes; per-job "email me" toggle.
- **Recurring rules** (`src/images-rules.js`, `images:rules` key): save
  the current sources + recipe as a daily / weekly / monthly rule; the
  worker cron (`45 22 * * *` UTC) plans and starts (or queues) due rules.
  Run now / pause / load recipe / delete from the tab.
- **Switch outcome** on finished copy/archive jobs: copy → archive moves
  originals to `_archive/` and puts the copies in their place; archive →
  copy reverses it. Chunked; per-item `mode` tracked. Replace stays
  final.
- Sources: known share/drop-link folders in a grouped dropdown, recent
  picks as chips, Drive browser opened in the shared picker dialog.
- Drive picker (used by drops, shares and the archive): skeleton rows
  while loading, staggered fade-in, busy state on the clicked row, retry
  on error, "Added" state for folders already picked.
- Resolution / format / metadata are option cards with pixel size, use
  case and caveat instead of bare segmented buttons.
- Trial compare: the "before" pane is the original resampled to the
  output size without recompression, so 1:1 lines up and only encoding
  differs; original dimensions shown correctly.
- Job cards link the GitHub runner log(s) for the job.
- Icons: `.ico` uses `vertical-align: -0.2em` + `display: inline-block`;
  flex parents (buttons, chips, tabs, tools) drop the glyph margin and
  centre with `gap`.

## 2026-09-16 — Image archive v4 (PR #48)

- Flow is now scan → tune → start. `POST /api/admin/images/scan` returns
  compact per-file rows once; the recipe is estimated in the browser
  instantly (impact card, per-folder "will process", per-preset totals).
- Sources: one-click chips for share and drop-link folders; folder tree
  table with per-folder tick boxes (→ `excludeFolderIds`), images / size /
  type badges / already-done counts.
- Recipe: size-target preset, 2 MP step, processing speed 1–8 (runner
  pool; `parallel` in options), protections: skip RAW with `.xmp` sidecar
  (edited in Lightroom/darktable), skip files modified in the last N days,
  largest-first ordering, live regex validation, existing outputs in
  `_compressed` / `_archive` detected by name so re-runs never duplicate.
- **Try it on one photo**: encodes a scanned JPEG/PNG/WebP in the browser
  (largest or random) with a before/after wipe slider and a 1:1 toggle.
- Jobs: queue (start while one runs → queued, auto-started by the
  finishing job's last report), live rate and ETA, **undo** for copy and
  archive jobs (chunked), output-folder links, per-file `via`
  (libraw / embedded preview / libheif) and final quality badges, failed
  filter.
- Runner: worker pool (default 4), per-worker temp dirs, reports `via`,
  `q`, output `parent`.
- `src/images.js` split into planning + `src/images-run.js`.

## 2026-09-16 — Image archive: size target, sturdier runner (PR #46)

- Optional **size target per photo** (Advanced): the runner re-encodes at
  a nudged quality (up to 4 passes) until the file lands within ±30% of
  it - the first test run showed dark/smooth 24 MP frames compressing to
  0.2 MB at q82 while busy ones hit 1.5 MB.
- Runner: a failed batch report keeps its batch and retries (results were
  silently lost before); Drive-hop 502s on PUT retry once with `x-retry`,
  and the worker trashes any copy the first attempt stored, so no
  duplicates. ETA per file now reflects the measured ~6 s.
- Job file list shows in → out sizes.

## 2026-09-16 — Image archive v2 (PR #45)

- Tab rebuilt: three numbered steps on the left (folders, encoding,
  originals) and a sticky plan card on the right with a live "24 MP photo
  becomes ~X MB" sample, the dry-run digest as a before/after bar, and the
  start button. Preset cards, segmented controls for resolution / format /
  metadata, chip toggles for file types, switch toggles, an Advanced fold,
  mode cards with the REPLACE confirmation inside the danger card, job
  cards with progress bars. Scoped `.ia-*` form styles so the global
  48 px input / uppercase label rules no longer apply.
- Fixes from review: `_archive` / `_compressed` mirror the full relative
  path (leaf-name collisions merged unrelated folders); "strip" metadata
  really strips (sharp's `withMetadata()` keeps EXIF) - now `keepIccProfile`
  only; RAW EXIF is copied back from the true original on both the libraw
  and the embedded-preview path; pause and the time budget are checked per
  file, not per batch; start guards a missing plan.

## 2026-09-16 — Image archive (PR #44)

- New admin tab **Image archive** (`src/images.js`, `public/admin-images.js`,
  `scripts/transcode-images.mjs`, `transcode-images.yml`): pick Drive
  folders (browse or paste a link), recursive, presets (Web archive 8 MP
  q82 / recompress only / print-safe 12 MP / smallest AVIF 6 MP), resolution
  cap, quality, format (same / JPEG / WebP / AVIF), metadata (keep /
  strip GPS / strip), skip-under size, exclude regex, per-type toggles
  (JPEG, PNG, HEIC, TIFF, WebP, RAW), only-if-smaller. **Dry run** digest
  from Drive metadata: files, size now → expected, saving, ETA, by type,
  skip reasons, largest files. Modes for originals: copy to
  `_compressed/`, move originals to `_archive/`, or replace in place as a
  new revision (typed `REPLACE` confirmation; Drive keeps the old revision
  ~30 days). Pause (finishes current file) / resume / cancel; the runner
  reports every 8 files; a runner that hits its time budget leaves the job
  paused for resume.
- RAW handling: libraw (`dcraw_emu`) develop → TIFF → sharp; if libraw
  does not know the body (new Sony bodies), the embedded full-size JPEG
  preview is used instead; EXIF copied back with exiftool. HEIC via
  libheif. Every stored file is verified (size, dimensions) before it
  counts as done.
- Video transcoder `pending` now lists the `_previews` folder first and
  repairs the index from it, so a preview that exists in Drive is never
  made twice.
- Workflows on `actions/checkout@v5` + `setup-node@v5` (Node 24 runners).
- `wrangler.jsonc` carries the observability block enabled in the dashboard.

## 2026-09-16 — Video previews admin tab (PR #43)

- New admin tab **Video previews**: totals, per-share/per-folder coverage
  with progress bars, failed files with retry, last 20 runs with per-file
  detail, next scheduled run, active GitHub run link, "Run now" (limit),
  "Process selected" folders, per-folder "process". Polls every 20 s only
  while a run is active.
- KV thrift: everything lives in one key (`previews:index` = files +
  failed + runs + queue). `PUT` no longer writes KV; the Action reports in
  batches of 8 (one write each) and once at the end. The Drive coverage
  walk is memoised in isolate memory, never cached in KV.
- `GITHUB_TOKEN` secret (optional) lets the worker dispatch the workflow
  and read the active run; without it "Run now" queues for the schedule.
- Share viewer shows "optimising…" / "original" next to the controls when
  a video has no preview yet; the drop page's delivered card mentions the
  overnight streaming copy for videos. Trashing an original trashes its
  preview.

## 2026-09-16 — 720p video previews via GitHub Actions (PR #41)

- `src/previews.js` + `.github/workflows/transcode-previews.yml` +
  `scripts/transcode-previews.mjs`: a nightly (or manual) Action asks the
  worker for share videos without a preview, streams each original through
  ffmpeg (720p, H.264 CRF 27, ≤ 2.5 Mbps, faststart) and PUTs the result
  back. The worker stores previews in a private `_previews` folder under
  `DRIVE_PARENT_ID` (outside every shared folder, so "anyone with the link"
  grants never cover them) and keeps `previews:index` in KV. Only
  `ADMIN_TOKEN` leaves Cloudflare (as the `HUSKY_ADMIN_TOKEN` repo secret);
  Google credentials stay in the worker.
- Share listings add `preview`; hover playback and the viewer's first play
  use it. New **HD** button in the viewer controls switches to the original
  at the same timestamp.

## 2026-09-16 — Density slider v2, smooth playback bars (PR #39)

- Gallery density is continuous: 1-9 in quarter steps, tile size
  interpolated between the old nine stops. Mouse wheel over the slider
  nudges a step, double-click resets to Balanced. The text-input focus box
  that leaked onto the range is gone.
- Tile play glyph scales with the tile (`20cqw`, 18-44 px) instead of a
  fixed 40 px that swamped dense grids.
- Hover-preview played bar and the viewer seek bar update from
  `requestAnimationFrame` while playing; `timeupdate` alone fires ~4x/s and
  looked stepped.

## 2026-09-16 — Hot video tiles (PR #38)

- Video tiles actually inside the viewport (second, margin-less
  IntersectionObserver) switch their warm element to `preload="auto"` so the
  opening seconds are buffered before the pointer arrives; capped at 4, off
  under Save-Data, back to `metadata` when scrolled away. The remaining
  hover delay on 4K originals is Drive's ~0.7-1.3 s Range TTFB.

## 2026-09-16 — Media metadata memo (PR #37)

- `driveFileMetaCached`: share media routes (thumbnails, inline/Range
  downloads, file info) memoise Drive file metadata for 2 minutes per
  isolate. Every Range slice of a video was paying a full Drive metadata
  round trip (~400 ms) before the byte fetch; measured TTFB on a 1 MB slice
  was ~1 s.
- Hover preview no longer seeks to 0 on an element that is already at 0.

## 2026-09-16 — Share video efficiency + density slider (PR #36)

- Opening a hovered video in the viewer adopts the tile's already-buffered
  `<video>` (`adoptPreviewVideo`) instead of creating a new element, so the
  clip is not downloaded twice.
- Video tiles near the viewport keep a metadata-only element warm
  (`warmVideoTile`, capped at 12) so hover playback starts without a cold
  fetch; the warm lease is released when the tile scrolls away.
- Shift-scrub issues one accurate seek at a time and applies the latest
  pointer target on `seeked` (was: a `fastSeek` per animation frame, which
  piled up seeks and jumped between keyframes).
- Gallery density is now a bare icon-slider-icon row in the toolbar; the
  value shows as a tooltip over the thumb while hovering/dragging. The
  boxed "Gallery density" card and More/Detail sublabels are gone.

## 2026-09-15 — Trash a delivered upload (PR #35)

- Link detail → upload history → **remove**: moves the file to Drive trash,
  removes it from the history and counters (`DELETE
  /api/admin/uploads/:slug/:fileId`, confirm dialog). Used first to clean the
  verification files the September session uploaded into `temp`.

## 2026-09-15 — share-viewer.js split (PR #34)

- `share-viewer.js` (1.9k) → `share-viewer.js` (open, slide items,
  progressive image, rotation; 343) + `share-viewer-state.js` (`vs` for the
  viewer's reassigned scalars, `viewerChrome`) + `share-viewer-assets.js` +
  `share-viewer-video.js` + `share-viewer-panels.js` + `share-viewer-info.js`
  + `share-viewer-strip.js`. Every `public/` file is now under 500 lines.
  Verified on the fixture gallery: open/nav, video slide, motion + guide
  panels, rotate, asset ladder, strip, mobile dock + More sheet.

## 2026-09-15 — drop.js client split (PR #33)

- `public/drop.js` (1.36k, classic script) → ES modules: `drop.js` (boot,
  gate, main page, pickers, addFiles) + `drop-state.js` (constants,
  collections, and `st` for reassigned scalars) + `drop-queue.js` (upload
  engine) + `drop-render.js` + `drop-live.js` + `drop-resume.js` +
  `drop-report.js` + `drop-utils.js`. Identifier rewrite was tokenizer-aware
  (strings/comments/keys untouched). Verified with real uploads from
  localhost into Drive (5 files, incl. a 3 MB one), pause/offline toggles,
  and the retry/attention path with a stubbed session.

## 2026-09-15 — Live tab + link detail (PR #31)

- Live metric labels and the upload-history table header use the body face
  at 12px (no more 10–11px uppercase mono). Detail page: Copy is the filled
  head action; QR / Drive / Pause stay quiet.

## 2026-09-15 — Home polish (PR #30)

- Headline no longer hyphen-breaks ("original‑quality" is one word; `text-wrap:
  balance`). The visitor CTA is "See how it works"; "Create a drop link" is
  the secondary (owner) action. Feature strip icons use the same tile
  language as the step cards. Footer text passes contrast.

## 2026-09-15 — admin.js client split (PR #29)

- `public/admin.js` (1.7k, classic script) → ES modules: `admin.js` (boot,
  auth, tabs, live socket, stats, event delegation, QR; 570) +
  `admin-state.js` + `admin-chart.js` + `admin-live.js` + `admin-activity.js`
  + `admin-links.js` + `admin-shares.js` + `admin-detail.js` +
  `admin-folders.js`. Same lint contract as the share modules. Dead:
  `staticCard`, an unused `settingsOpen`.

## 2026-09-15 — share.js client split (PR #28)

- `public/share.js` (3.5k lines) → `share.js` (gate, navigation, rendering,
  cards, layout; 950) + `share-state.js` (shared state with live bindings +
  setters) + `share-viewer.js` (PhotoSwipe/Swiper; 1.9k) + `share-preview.js`
  + `share-select.js` + `share-download.js` + `share-beacon.js` +
  `share-utils.js`. Imports are exact (ESLint `no-unused-vars`/`no-undef`/
  `no-import-assign` on the modules, no page globals except public.js
  helpers). Two dead functions found and removed (`waitForVideoDuration`,
  `formatShortDate`).

## 2026-09-15 — Drop/share list cards (PR #27)

- Card order is head → stats → actions; actions are a footer row behind a
  hairline. Stats and meta use the body face at readable sizes (11.5–12.5px,
  no 9.5px uppercase mono). Status pill and budget warning colours pass
  4.5:1 on the glass. Action buttons are 36px tall (44px on touch), have
  focus rings and hover transitions; cards lift their border on hover.

## 2026-09-15 — Lint guard (PR #26)

- `npm run lint` (ESLint 9, `no-undef` / `no-unused-vars` / `no-redeclare`)
  runs first in `npm test`. Every identifier in `src/` and `public/` must
  resolve - the static check that would have caught #22. Cross-checked the
  #16/#18 split by diffing every function name in the pre-split files
  against the tree: all present (live.js ones under their new class names).
- Found by the linter: the create-drop-link error path referenced an
  undefined `button` and threw instead of showing the API error.

## 2026-09-15 — Admin overview pass (PR #24)

- Stat tiles: auto-fit grid (6 across on wide, 3×2 at 800px, 2 at phone),
  sentence-case body-face labels, one visual weight (the "Data received"
  accent tile is gone). Page titles are solid ink; gradient text is reserved
  for brand and CTAs.
- Activity rows lead with the action ("Browsed gallery") and put the actor
  and link in the subline; unknown `drop-*`/`share-*` types get a readable
  fallback instead of "Activity".
- Link/share cards: Details/Edit is the one filled button, Delete is quiet
  text at the far end until hovered, labels in the body face.
- Icon rail (901–1080px) hides the brand wordmark properly.

## 2026-09-15 — Drop page v4 (PRs #22–#23)

- **#22 hotfix.** `notifyEmail` import lost in the #18 split; every progress
  tick on links with start emails threw in the background relay. Smoke test
  now fails on programming errors surfaced via `console.error`.
- **#23 drop v4.** One column, one rhythm: header (collector / label /
  one-line facts instead of chips) → flow card (name with a live tick, then
  the dropzone with explicit "Choose files / Choose a folder" buttons) →
  transfer card → done card → footer (trust line + report). Once files are
  queued the dropzone yields to a slim "Add files / Add folder" row. Row
  errors are humanised (`humanError`): connection dropped, budget reached,
  server hiccup, link closed - never a stack-trace fragment; retry countdown
  carries the reason. Drive resumable sessions are minted for the browser's
  `Origin` header (under `wrangler dev` request.url carries the route host,
  so local uploads failed CORS).

## 2026-09-15 — Drop/share states (PRs #20–#21)

- **#20 hotfix.** `chip()` on the drop page still used retired icon names and
  threw after #19; audit test now fails on retired names at icon call sites.
- **#21 states.** Drop page: one `#gate` card renders loading (skeleton
  title), closed (404 / expired / paused / budget / offline / 5xx, each with
  its own copy, tone and a way back), Google sign-in and PIN (masked input
  with eye toggle, `one-time-code` autocomplete, checking state, shake +
  inline error on a wrong code, lockout countdown, 410/403 escalate to the
  closed card). Topbar pill is a real status: `checking / secure / live /
  paused / offline / closed` (the double dot came from `::before` plus a
  stray `<i>`). Offline is handled: uploads pause, a notice shows, and on
  `online` failed files re-queue and the pump resumes. `body[data-phase]`
  (ready / uploading / paused / offline / attention / done) compacts the
  dropzone while a transfer runs and colour-codes the transfer panel; step 1
  ticks once a name is entered. Share page: loading spinner, back link on
  the closed card with per-cause copy, "Continue with Google" wording shared
  with the drop page, folder-only roots get an "open a folder" hint. Admin:
  901–1080px uses an icon rail instead of a wrapped header block. Viewer:
  asset-ladder pill moves under the top bar below 1100px.

## 2026-09-15 — One icon system (PR #19)

- Every icon is now a Lucide stroke glyph from `public/icons.svg`, referenced
  as `<svg class="ico"><use href="/icons.svg#name"/></svg>` (HTML) or
  `uiIcon(name)` (JS). The sprite is generated by `npm run icons` from the
  `UI_ICON_NAMES` catalog in `public/public.js` via `lucide-static` (dev dep).
- Gone: ~40 hand-drawn fill glyphs with opacity backplates, 55 inline
  `<svg>` blocks across the HTML pages, `STAT_ICONS` markup, `.ico-fill` /
  `.duo`. The `file`=`image` and `shield-alert`=`alert` copy-paste bugs died
  with them. Token field eye toggles eye/eye-off; drop-page loading glyph spins.
- `scripts/icon-audit-test.mjs` now enforces: sprite == catalog, no inline
  glyph paths outside charts/rings, every referenced name exists.

## 2026-09-15 — Realtime feed + auth hardening (PRs #12–#16)

- **#12 auth.** HMAC keys no longer fall back to a constant when
  `ADMIN_TOKEN` is unset (`requireSecret` throws). Admin Google sign-in
  requires `ADMIN_TOKEN`; `email_verified` is enforced; Google failures are
  logged with status + body.
- **#13 worker hot path.** `/api/progress` and `/api/opened` ack before the
  Durable Object relays run (`ctx.waitUntil`, concurrent). No KV read per
  progress tick when the DO is configured. `sessionId` is required on
  `/api/progress` and `/api/session`. Drive quota preflight cached 30 s per
  isolate. `/api/drop/track` writes in one wave.
- **#14 LiveTracker.** Admin sockets get coalesced `patch` deltas instead of
  a full snapshot per tick; sorted snapshot cached. Hibernatable WebSockets
  (`state.acceptWebSocket`, attachment carries the session id);
  `recentDone` persisted; wake sends a fresh snapshot. Rate limiter evicts
  only expired buckets; folder-id cache TTL 6 h; `/events-days` one query.
- **#15 admin lists.** Link/share records read with `Promise.all`.
- **#16 split.** `live.js` (960 lines) → `live.js` + `live-analytics.js`
  (SQLite tables) + `live-digest.js` (`DigestQueue`), per the 500-line rule.
- **#18 split.** `share.js` (1434) → `share.js` / `share-admin.js` /
  `share-token.js` / `share-media.js` / `share-zip.js`; `worker.js` (1113) →
  `worker.js` / `drop-api.js` / `admin-api.js`; `live.js` hands completions
  to `live-completions.js` (`CompletionQueue`). Every `src/` file is now
  under 500 lines. `shareSigningKey` gets the same fail-loud secret rule as
  `auth.js` (it still had the `"dev"` fallback).

## 2026-09-15 — Housekeeping

- Repository trimmed to a single `main` branch on GitHub. All September
  feature branches merged and deleted; stale `codex/*` branches and their
  worktrees removed (their content was already in `main` under rebased
  hashes).
- Clerk viewer-auth experiment dropped for good. Viewer sign-in on `/d/` and
  `/s/` stays Google OAuth (`src/auth.js`). Nothing Clerk-related remains in
  the tree; `.dev.vars` / Worker secrets may still hold unused `CLERK_*`
  keys that can be deleted.
- `graphify-out/` (generated knowledge graph) is git-ignored.
- Workflow from here on: branch → PR → CodeRabbit review (`coderabbit review
  --agent --base main`, installed in WSL) → merge → GitHub integration deploys
  the Worker. `npm run deploy` is not part of the loop.

## 2026-09-14 → 15 — Reliability round (PRs #1–#9)

Triggered by: no emails for finished uploads, the upload page stuck on
"Uploading", 2–3 MB/s on a gigabit link, and admin tabs lost on refresh.

- **#1 Emails decided server-side.** The finished-upload digest used to fire
  only when the uploader's browser sent a WebSocket frame with `state: done`.
  `LiveTracker.flushDigests` now decides from Drive-verified `/api/complete`
  calls (8 s settle after done, 90 s idle otherwise). Google account name
  beats the typed name when sign-in is required.
- **#2 One-file-per-second bug.** Every `/api/session` resolved the
  uploader's Drive folder through a per-uploader lock in the Durable Object
  and then re-read a KV cache that had not propagated. `resolveFolderOnce`
  memoises folder ids in DO memory. Client: prefetch a Drive session for
  every open slot, chunks grow at >4 MB/s, `/api/complete` retries, queue
  title counts Drive-saved files as delivered.
- **#3 Admin routes.** `/admin/<tab>` and `/admin/links/<slug>` are real
  URLs; refresh and back keep the tab. Sign-in check is `GET /api/admin/me`
  instead of the full overview (the 3–5 s stall). Overview KV reads run in
  parallel.
- **#4 Drop/share UX.** PIN inputs are `type=text` masked with CSS so
  password managers stay quiet; number pad only for all-digit codes
  (`pinDigits`). Per-uploader-folder links hide the folder picker and flatten
  dropped trees.
- **#5 Overview wording + person timeline.** Plain-English labels
  everywhere; Activity groups one card per person per day across drops and
  shares.
- **#6 Informative emails.** Shared `notifyEmail()` layout: headline, facts,
  file list, dashboard button. Subjects no longer start with "LostHusky's
  DropBox:" — Gmail was soft-bouncing (`550-5.7.1 likely unsolicited`) on the
  Dropbox look-alike subject and two-line body; all delivered since. No DMARC
  needed. Retries carry an `Idempotency-Key`.
- **#7 Saturate fast links.** `pump()` capped bytes in flight at
  `concurrency × chunkSize`, so once chunks grew to 128 MB only 2–4 files ran.
  Parallelism is now a file count (≤12 desktop, ≤8 mobile) under a memory
  window. Queue uploads in folder/natural-name order; finished rows fade in
  place; keep-open banner and Pause hide when everything landed; started
  email says how much is queued; admin "Refresh snapshot" re-arms the socket.
- **#8 Drive picker.** Root crumb no longer duplicated ("My Drive / My
  Drive"), path wraps so the current folder is visible, last six folders
  offered as chips, "Share this drop's folder" button after creating a drop
  (`POST /api/admin/links/:slug/folder`).
- **#9** `docs/STATUS.md`.

Measured: 44 GB / 595 files from a Windows desktop in ~13 min (~56 MB/s avg,
peaks 86 MB/s) versus 2–3 MB/s before.

## 2026-08-11

- `DRIVE_PARENT_ID` moved from a Worker var to a secret.

## 2026-07-14 → 15 — Mobile and viewer hardening

- Local fixture server for share pages (`npm run dev:fixtures`) with
  deterministic media, so the gallery can be developed without Drive.
- Mobile responsive contracts for home, legal, drop, auth and admin pages;
  mobile viewer controls, smart gallery toolbar, two-phase blur slide
  transitions, ranged video streaming, viewer continuity fixes.

## 2026-07-09 → 13 — UI v3

- Full redesign of homepage, admin (unlock, overview, live, drop links,
  detail, activity, share links) and the public uploader; icon fidelity
  audit; Microsoft Clarity + inline-script CSP nonce.

## 2026-07-06 — v2

- transfer.zip-inspired feature set: speed engine (adaptive concurrency,
  resumable Drive sessions, folder upload), outbound share links (gallery +
  redirect modes, PIN, Google sign-in gate, ZIP), analytics, Cloudflare Web
  Analytics beacon, custom domain routing, API/security docs.

## 2026-06-24 — UI 2.0

- Light glassmorphic theme (Unbounded + Plus Jakarta Sans) replacing the dark
  amber theme; all JS hooks preserved.

## 2026-06-12 — v1

- Initial build: Cloudflare Worker control plane, KV metadata, Durable Object
  live progress, browser-to-Drive resumable uploads, PIN-protected drop
  links, admin dashboard, Resend notifications.
