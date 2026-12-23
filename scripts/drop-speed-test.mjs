// The upload engine on a made-up link: it has to find the speed that the best fixed number of lanes
// gives, and find it again when the link changes.
import assert from "node:assert/strict";
import { createSpeed } from "../public/drop-speed.js";

const MB = 1024 * 1024;
const LIMITS = { max: 12, memory: 2048 * MB, piece: 256 * MB };

// link(second) -> { cap: all lanes together, lane: one lane, trip: seconds that a file or piece waits }
// Returns MB a second, one number for each second. `fixed`: that many lanes, without the engine.
function run({ link, size, secs, fixed = 0, limitedAt = -1, make = createSpeed }) {
  let seed = 7;
  const noise = () => 0.92 + 0.16 * ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const engine = fixed ? null : make(LIMITS);
  const lanes = [];
  const seen = [];
  const words = [];
  const second = (s) => {
    let [bytes, files] = [0, 0];
    for (let i = 0; i < 20; i++) {
      const { cap, lane, trip } = link(s);
      const want = fixed || engine.lanes;
      while (lanes.length < want) lanes.push({ left: size, piece: 0, wait: trip });
      const busy = lanes.filter((l) => l.wait <= 0).length;
      const each = busy ? (Math.min(lane, cap / busy) / 20) * noise() : 0;
      for (const l of lanes) {
        if (l.wait > 0) {
          l.wait -= 0.05;
          continue;
        }
        if (l.piece <= 0) l.piece = engine ? engine.piece() : 32 * MB;
        const n = Math.min(each, l.left, l.piece);
        l.left -= n;
        l.piece -= n;
        bytes += n;
        if (l.left <= 0) {
          files++;
          Object.assign(l, { left: size, piece: 0, wait: trip });
        } else if (l.piece <= 0) Object.assign(l, { wait: trip, over: lanes.length > want });
      }
      for (const l of lanes.filter((x) => x.over || (x.left === size && lanes.length > want))) if (lanes.length > want) lanes.splice(lanes.indexOf(l), 1);
    }
    seen.push(bytes / MB);
    const word = engine?.tick({ t: (s + 1) * 1000, bytes, files, running: lanes.length, waiting: 99, limited: s === limitedAt });
    if (word) words.push([s, word]);
    if (word === "slower") lanes.splice(engine.lanes); // the queue stops the lanes that are too many
  };
  for (let s = 0; s < secs; s++) second(s);
  return { seen, words, lanes: engine?.lanes };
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

// Drive says "too many": half the lanes, and no new try for a while.
const told = run({ size: 40 * MB, secs: 50, link: () => wifi, limitedAt: 40 });
assert.ok(told.lanes <= 6, "fewer lanes after Drive said too many");

// Pieces.
const engine = createSpeed(LIMITS);
assert.equal(engine.piece(), 8 * MB);
for (let s = 1; s < 60; s++) {
  engine.tick({ t: s * 1000, bytes: (s * 1234567) % (90 * MB), running: engine.lanes, waiting: 9 });
  assert.equal(engine.piece() % (256 * 1024), 0, "Drive takes multiples of 256 KB only");
  assert.ok(engine.piece() * engine.lanes <= LIMITS.memory && engine.piece() <= LIMITS.piece);
}
// A computer that slept, and the last files of a batch, say nothing about the link.
const calm = createSpeed(LIMITS);
for (let s = 1; s < 30; s++) calm.tick({ t: s * 1000, bytes: 20 * MB, running: calm.lanes, waiting: 9 });
const { lanes } = calm;
calm.tick({ t: 9_000_000, bytes: 5, running: lanes, waiting: 9 });
for (let s = 1; s < 20; s++) calm.tick({ t: 9_000_000 + s * 1000, bytes: MB, running: 1, waiting: 0 });
assert.equal(calm.lanes, lanes);
console.log("drop-speed-test: ok");
