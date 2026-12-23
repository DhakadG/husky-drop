// A folder drawn from the index looks like Drive's own answer for it.
import assert from "node:assert/strict";
import { fileRow } from "../src/library-drive.js";
import { linkRow, mediaRow, treeRow } from "../src/library-index.js";
import { folderFromIndex, recentFromIndex } from "../public/library-folder-data-v3.js";
import { buildIndex } from "../public/library-search-data-v3.js";

const now = Date.UTC(2026, 11, 23);
const folder = (id, name, up) => ({ id, name, mimeType: "application/vnd.google-apps.folder", parents: up ? [up] : undefined, ownedByMe: !!up, owners: [{ displayName: "Someone" }] });
const photo = (id, up, day = 1, more = {}) => ({ id, name: `IMG_${id}.jpg`, mimeType: "image/jpeg", parents: [up], hasThumbnail: true, ownedByMe: true, size: "10", modifiedTime: new Date(now - day * 86400_000).toISOString(), createdTime: new Date(now - day * 86400_000).toISOString(), ...more });
const link = { id: "L", name: "IMG_2.jpg", mimeType: "application/vnd.google-apps.shortcut", parents: ["best"], shortcutDetails: { targetId: "2", targetMimeType: "image/jpeg" } };
const files = [photo("10", "trip", 1), photo("2", "trip", 3), photo("r", "ROOT", 9), photo("p", "previews", 1), photo("x", "trip")];
const data = buildIndex([{ folders: [folder("trip", "Trip", "ROOT"), folder("day", "Day 1", "trip"), folder("best", "Best", "ROOT"), folder("theirs", "Theirs"), folder("previews", "Previews", "ROOT")].map(treeRow), files: files.map(mediaRow), links: [linkRow(link)] }], ["previews"], new Set(["x"]));
const ids = (rows) => rows.map((f) => f.id).join();

const trip = folderFromIndex(data, "trip", "name");
assert.deepEqual(trip.folder, { id: "trip", name: "Trip", top: "drive", above: [] });
assert.equal(ids(trip.folders), "day");
assert.equal(ids(trip.files), "2,10", "numbers count as in Drive, and what is in the trash stays away");
assert.equal(ids(folderFromIndex(data, "trip", "new").files), "10,2");
assert.equal(trip.next, "");
// The keys that decide whether a tile can stay when Drive answers.
const drive = fileRow(files[1]);
for (const key of ["id", "rev", "name", "thumb", "w", "h", "dur", "taken", "at"]) assert.deepEqual(trip.files[0][key], drive[key], key);

assert.deepEqual(folderFromIndex(data, "day", "name"), null, "empty for the index can still hold a PDF: Drive has the word");
assert.deepEqual(folderFromIndex(buildIndex([{ folders: [treeRow(folder("trip", "Trip", "ROOT")), treeRow(folder("day", "Day 1", "trip"))], files: [mediaRow(photo("d", "day"))] }]), "day", "name").folder.above, [{ id: "trip", name: "Trip" }]);
const root = folderFromIndex(data, "root", "name");
assert.deepEqual([ids(root.folders), ids(root.files)], ["best,trip", "r"], "My Drive without what others share, and without the app's own folder");
assert.equal(folderFromIndex(data, "best", "name").files[0].self, "L", "the trash would take the shortcut, not the photo");
assert.equal(folderFromIndex(data, "nowhere", "name"), null);
assert.equal(ids(recentFromIndex(data, now)), "10,2", "added this week");

const many = buildIndex([{ folders: [treeRow(folder("big", "Big", "ROOT"))], files: Array.from({ length: 250 }, (_, n) => mediaRow(photo(String(n), "big"))) }]);
const big = folderFromIndex(many, "big", "name");
assert.deepEqual([big.files.length, big.next], [200, "index"], "one page, like Drive's");
assert.equal(folderFromIndex(many, "big", "new", "taken").files.length, 250, "an order that needs all has all");
console.log("library-folder-test: ok");
