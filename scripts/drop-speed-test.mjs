// The upload engine on a made-up link: it has to find the speed that the best fixed number of lanes
// gives, and find it again when the link changes.
import assert from "node:assert/strict";
import { Speed } from "../public/drop-speed.js";

const MB = 1024 * 1024;
const LIMITS = { max: 12, memory: 2048 * MB, largest: 256 * MB };

// link(second) -> { cap: all lanes together, lane: one lane, trip: seconds that a file or piece waits }
const STEPS = 20; // a second
let seed = 7;
const noise = () => 0.92 + 0.16 * ((seed = (seed * 16807) % 2147483647) / 2147483647);

// One lane for a twentieth of a second. Returns the bytes; a full file or piece waits for its answer.
function move(l, most, size, piece) {
  if (l.wait > 0) {
    l.wait -= 1 / STEPS;
    return 0;
  }
  l.piece ||= piece;
  const n = Math.min(most, l.left, l.piece);
  l.left -= n;
  l.piece -= n;
  return n;
}
function answered(l, size, trip) {
  if (l.left > 0 && l.piece > 0) return 0;
  const whole = l.left <= 0;
  Object.assign(l, { free: true, piece: 0, wait: trip, left: whole ? size : l.left });
  return Number(whole);
}
function part({ cap, lane, trip }, lanes, want, piece, size) {
  while (lanes.length < want) lanes.push({ left: size, piece: 0, wait: trip });
  const busy = lanes.filter((l) => l.wait <= 0);
  const each = (Math.min(lane, cap / (busy.length || 1)) / STEPS) * noise();
  let bytes = 0;
  let files = 0;
  for (const l of lanes) {
    l.free = false;
    bytes += move(l, each, size, piece);
    if (busy.includes(l)) files += answered(l, size, trip);
  }
  for (const l of lanes.filter((x) => x.free).slice(0, Math.max(0, lanes.length - want))) lanes.splice(lanes.indexOf(l), 1);
  return [bytes, files];
}
// `seen`: MB of each second. `fixed`: that many lanes, without the engine.
function run({ link, size, secs, fixed = 0, limitedAt = -1 }) {
  const engine = new Speed(LIMITS);
  const [lanes, seen, words, used] = [[], [], [], []];
  for (let s = 0; s < secs; s++) {
    const parts = Array.from({ length: STEPS }, () => part(link(s), lanes, fixed || engine.lanes, engine.piece(), size));
    const [bytes, files] = [0, 1].map((k) => parts.reduce((n, x) => n + x[k], 0));
    seen.push(bytes / MB);
    const word = engine.tick({ t: (s + 1) * 1000, bytes, files, running: lanes.length, waiting: 99, limited: s === limitedAt });
    used.push(engine.lanes);
    if (word) words.push([s, word]);
    if (word === "slower" && !fixed) lanes.splice(engine.lanes); // the queue stops the lanes that are too many
  }
  return { seen, words, used, lanes: engine.lanes };
}
const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const best = (link, size, from, to) => Math.max(...Array.from({ length: 12 }, (_, i) => mean(run({ link, size, secs: to, fixed: i + 1 }).seen.slice(from, to))));

const LINKS = {
  "gigabit, one lane is slow": [{ cap: 110 * MB, lane: 10 * MB, trip: 0.4 }, 800 * MB],
  "home, two lanes fill it": [{ cap: 5 * MB, lane: 4 * MB, trip: 0.4 }, 60 * MB],
  "mobile": [{ cap: 1.2 * MB, lane: 0.5 * MB, trip: 0.8 }, 6 * MB],
  "many small files": [{ cap: 40 * MB, lane: 8 * MB, trip: 0.7 }, 0.3 * MB],
};
for (const [name, [at, size]] of Object.entries(LINKS)) {
  const link = () => at;
  const got = mean(run({ link, size, secs: 120 }).seen.slice(20));
  const top = best(link, size, 20, 120);
  assert.ok(got >= top * 0.9, `${name}: ${got.toFixed(2)} of ${top.toFixed(2)} MB/s`);
}
assert.ok(run({ link: () => LINKS["home, two lanes fill it"][0], size: 60 * MB, secs: 24 }).lanes <= 5, "lanes that bring nothing are not kept");

// Wi-Fi, then mobile data, then nothing, then Wi-Fi again.
const wifi = { cap: 60 * MB, lane: 6 * MB, trip: 0.4 };
const cell = { cap: 1.5 * MB, lane: 0.6 * MB, trip: 0.8 };
const none = { cap: 0, lane: 0, trip: 0.4 };
const trip = run({ size: 40 * MB, secs: 200, link: (s) => (s < 60 ? wifi : s < 120 ? cell : s < 130 ? none : wifi) });
assert.ok(trip.words.some(([s, w]) => w === "slower" && s < 70), "the slower link is seen within ten seconds");
assert.ok(mean(trip.seen.slice(80, 120)) >= 1.5 * 0.85, "it settles on the slower link");
assert.ok(mean(trip.seen.slice(150, 200)) >= best(() => wifi, 40 * MB, 20, 70) * 0.9, "and is at full speed 20 seconds after the good one is back");

// The good link fades out without a word, and a weak one takes over later.
const faded = run({ size: 40 * MB, secs: 160, link: (s) => (s < 40 ? wifi : s < 80 ? none : cell) });
assert.ok(Math.max(...faded.used.slice(55, 80)) <= 4, "a silent link gets no more lanes");
const weak = run({ size: 40 * MB, secs: 80, link: () => cell });
assert.ok(faded.lanes < LIMITS.max && mean(faded.seen.slice(100)) >= mean(weak.seen.slice(20)) * 0.9, "and then it is as fast as a start on the weak one");

// Drive says "too many": half the lanes, and no new try for a while.
const told = run({ size: 40 * MB, secs: 50, link: () => wifi, limitedAt: 40 });
assert.ok(told.lanes <= 6, "fewer lanes after Drive said too many");

const burst = new Speed(LIMITS);
for (let s = 1; s < 5; s++) burst.tick({ t: s * 1000, bytes: MB, running: 4, waiting: 9, limited: true });
assert.equal(burst.lanes, 2, "files refused together count once");
for (let s = 5; s < 50; s++) burst.tick({ t: s * 1000, bytes: MB, running: burst.lanes, waiting: 9 });
assert.equal(burst.lanes, 2, "and the rest after it is kept, also before the speed was known");

// Pieces.
const engine = new Speed(LIMITS);
assert.equal(engine.piece(), 8 * MB);
for (let s = 1; s < 60; s++) {
  engine.tick({ t: s * 1000, bytes: (s * 1234567) % (90 * MB), running: engine.lanes, waiting: 9 });
  assert.equal(engine.piece() % (256 * 1024), 0, "Drive takes multiples of 256 KB only");
  assert.ok(engine.piece() * engine.lanes <= LIMITS.memory && engine.piece() <= LIMITS.largest);
}
// A computer that slept, and the last files of a batch, say nothing about the link.
const calm = new Speed(LIMITS);
for (let s = 1; s < 30; s++) calm.tick({ t: s * 1000, bytes: 20 * MB, running: calm.lanes, waiting: 9 });
const { lanes } = calm;
calm.tick({ t: 9_000_000, bytes: 5, running: lanes, waiting: 9 });
for (let s = 1; s < 20; s++) calm.tick({ t: 9_000_000 + s * 1000, bytes: MB, running: 1, waiting: 0 });
assert.equal(calm.lanes, lanes);
console.log("drop-speed-test: ok");
