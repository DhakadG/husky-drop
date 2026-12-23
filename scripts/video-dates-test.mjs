// The date inside a video: read from ffprobe's tags, stored by content, shown in the library.
import assert from "node:assert/strict";
import { buildIndex } from "../public/library-search-data-v3.js";
import { maybes } from "../public/library-photos-data-v3.js";
import { onClock } from "../public/share-order-v3.js";
import { listDates, saveDates } from "../src/library-dates.js";
import { dateOf } from "./lib/video-date.mjs";

const clock = Date.UTC(2026, 8, 14, 18, 20, 11);
const moment = Date.UTC(2026, 8, 14, 12, 50, 11);
const tags = (format, stream) => ({ format: { tags: format }, streams: [{ tags: stream }] });
assert.deepEqual(dateOf(tags({ creation_time: "2026-09-14T12:50:11.000000Z", "com.apple.quicktime.creationdate": "2026-09-14T18:20:11+0530" })), ["local", clock], "the clock where it was taken wins");
assert.deepEqual(dateOf(tags({}, { creation_time: "2026-09-14T12:50:11.000000Z" })), ["utc", moment]);
assert.deepEqual(dateOf(tags({ CREATION_TIME: "2026-09-14T12:50:11Z" })), ["utc", moment], "MKV writes it in capitals");
for (const empty of [{}, tags({ creation_time: "1904-01-01T00:00:00Z" }), tags({ creation_time: "1970-01-01T00:00:00Z" }), tags({ creation_time: "2999-01-01T00:00:00Z" })]) assert.deepEqual(dateOf(empty), ["local", 0], "an empty or wrong clock is no date");

// ---- Stored ----
let text = "";
const env = { MEDIA_BUCKET: { get: async () => (text ? { etag: "1", json: async () => JSON.parse(text) } : null), put: async (_key, now) => !!(text = now) } };
const post = (body) => saveDates(new Request("https://x/", { method: "POST", body: JSON.stringify(body) }), env);
assert.equal((await post({ local: { "a1-10": clock, "b2-10": 0 }, utc: { "c3-10": moment } })).status, 200);
assert.equal((await post({ utc: { "d4-10": moment, "bad key": moment, "e5-10": 0, "f6-10": "x", "g7-10": Date.now() + 9 * 86400_000 } })).status, 200);
const dates = await (await listDates(env)).json();
assert.deepEqual(dates, { local: { "a1-10": clock, "b2-10": 0 }, utc: { "c3-10": moment, "d4-10": moment } }, "added to what is there, without what is wrong");
assert.equal((await post({ utc: { "e5-10": 0 } })).status, 400);
assert.equal((await post(null)).status, 400);

// ---- In the library ----
const video = (id, rev, over) => ({ id, name: `${id}.mp4`, mime: "video/mp4", in: "f", size: 10, rev, at: Date.UTC(2020, 0, 1), added: 1, mine: 1, ...over });
const rows = [video("own", "a1"), video("copy", "a1"), video("none", "b2"), video("zone", "c3"), video("unread", "zz"), { ...video("still", "q9"), name: "still.jpg", mime: "image/jpeg" }];
const page = { folders: [{ id: "f", name: "Trip", in: "" }], files: rows };
const taken = (data) => Object.fromEntries(data.all.map((f) => [f.id, f.taken || 0]));
const data = buildIndex([page], [], new Set(), undefined, dates);
assert.deepEqual(taken(data), { own: clock, copy: clock, none: 0, zone: onClock(moment), unread: 0, still: 0 });
assert.equal(data.files[0].when, clock, "the timeline has the day it was taken");
assert.deepEqual(maybes(data.all).find((m) => m.id === "nodate").files.map((f) => f.id), ["none", "still"], "a video nobody has read is not said to miss its date");
assert.equal(rows[0].taken, undefined, "the pages stay as the server sent them");
assert.deepEqual(taken(buildIndex([page])), { own: 0, copy: 0, none: 0, zone: 0, unread: 0, still: 0 }, "and without the dates all is as before");
console.log("video-dates-test: ok");
