# Google Photos

Photos from a drop or from any Drive folder go to the owner's Google Photos, into
albums, after a review. This page says what Google allows, what was decided, and what
is built. Limits were read from Google's pages on 2026-12-23.

## What is built

| Step | State |
| --- | --- |
| 1. Connect: the button in Settings, its own token | built |
| 2. Plan: choose one or more folders, see what would go and what stays out, untick, choose the albums | built, `/library/photos` |
| 3. Run: a GitHub job like the other ones, with a ledger so nothing goes twice | built, waits for its first real run |
| 4. A drop link that prepares a plan when its uploads are done. It never uploads by itself | later |
| 5. Cleaning up after the upload: an album "To delete", since no app may delete | later |

## Connecting

Settings, **Google Photos**, *Connect Google Photos*. Google asks once and warns that the
app is not verified, which is normal for an app with one user: *Advanced*, then continue.
Leave every box ticked. If the card then says that Google Photos is switched off for this
app, its button opens the page in Google Cloud where the Photos Library API is enabled.

- Same Google client and the same return address as admin sign-in, so there is nothing to
  add in Google Cloud except the API.
- Permission to add, to see what the app added, and to edit that. Nothing else in the
  library can be seen.
- The token is separate from the one for Drive. It is encrypted (AES-GCM, key from
  `ADMIN_TOKEN`) in R2 at `library/photos/token.json` and never leaves the Worker. After a
  change of `ADMIN_TOKEN`, connect again.
- *Disconnect* forgets our copy. It does not ask Google to revoke anything, because that
  can end the Drive permission of the same client.
- While the Google app is in "Testing", permissions end after 7 days. "In production"
  has no such limit and needs no review for personal use.

## A run

*Send* on the review page makes a job: `src/photos-jobs.js` keeps it in R2, GitHub runs
`send-photos.yml`, and `scripts/send-photos.mjs` works through it, 20 files at a time.

1. The runner asks for the next files. The Worker reads each one's checksum from Drive and
   says which are in Google Photos already.
2. For each other file the Worker opens an upload address at Google. The runner reads the
   original through the Worker in pieces of 64 MB and sends them there itself. It never
   gets a Google token.
3. The Worker makes the items, in one call for each batch, and moves the place of the job on.

| When | Then |
| --- | --- |
| the answer to step 3 is lost | the files are marked "creating"; the album is read before anything is made again |
| the runner's time is up (4.5 hours) | another run goes on at the same place |
| 9,000 requests in a day | the job waits until 08:10 UTC, just after midnight in California, when Google counts anew |
| the day ends in the middle of a batch (9,700 requests) | the job waits too; that batch starts again |
| the owner presses *Stop* in the middle of a batch | none of its files count as failed; *Continue* takes them again |
| two photos of one batch have the same name | Google gets the second as "name (2)", so a lost answer can’t mix them up |
| a run falls silent for 6 hours | the next wake, at 08:10 or 22:45 UTC, starts it again |
| Google or Drive refuses a whole batch | the job stops and says why; *Continue* goes on |
| the owner deleted a photo in Google Photos | it is not sent again |
| the owner deleted the album | it is made anew |
| the same folder is sent again | only new files go, into the same albums |

R2 keys below `library/photos/`: `token.json`, `jobs.json`, `plan/<job>.json`,
`sent/<checksum>-<bytes>` and `item/<item>` (the ledger, both ways).

Not proven until the first real run: that Google takes the pieces without a token, as its
examples show, how a Live Photo and its video look, and a batch of very large videos: the time is
looked at between batches only, so 20 of them have to fit into the last half hour.

## What Google allows

| | |
| --- | --- |
| Requests | 10,000 a day for the project, uploads included |
| New items | 50 in one call, one call at a time for each account |
| Photo, video | up to 200 MB, up to 20 GB |
| Album | up to 20,000 items; only albums the app made can be filled |
| Description | under 1,000 characters |
| Date and place | cannot be set, they come from inside the file |
| Deleting | not possible for an app. It can only take items out of its own albums |
| Storage | everything counts at its full size, and Photos shares its space with Drive |
| Resuming | an upload address lives 7 days, an upload token 1 day |

## Decisions

- **Drive is only read.** Originals are never changed, moved or deleted by an import.
- **Nothing starts by itself.** A plan is reviewed and started by the owner. An upload
  cannot be undone by the app, so the first run is about 50 files.
- **Kept out:** what is hidden from the timeline (`public/library-hidden-data-v3.js`, the
  same rule), all copies but one of an exact duplicate inside the chosen folder, and RAW
  files. A RAW file with a JPEG beside it is covered by the JPEG. The others are counted.
- **Originals, not previews.** The small previews of the website are never uploaded.
  Videos, HEIC, HDR photos and smaller JPEGs go as they are. Only a large JPEG is made
  smaller, to 16 megapixels, with its date, place and colours.
- **Who took it** comes from the uploader of the drop or "Uploaded by" in Drive, and the
  camera. The people tags of the library say who is *in* a photo, so they are not used.
- **The ledger comes first.** Each file is noted by its checksum before Google is asked to
  make an item. After a timeout the album is read before anything is tried again. A file
  that is there already is added to the new album instead of uploaded again.
- **One runner.** Files can be prepared side by side, but one caller makes the items.
- **Quota:** a run stops near 9,000 requests and goes on the next day.
- **The repository is public, and so are its job logs.** They hold counts and short codes,
  never a file, folder, album or person, and no upload address.
