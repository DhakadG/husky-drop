// How many files go up at once, and in what pieces. No page and no clock of its own: the queue
// tells it once a second what moved, and scripts/drop-speed-test.mjs runs it on a made-up link.
//
// It looks for the fewest lanes that fill the link: more lanes stay only when they bring more. When
// the link becomes much faster or slower, for example Wi-Fi to mobile data, the search starts again.
// One file always uses one lane, because Drive takes the pieces of a file one after the other.

const UNIT = 256 * 1024; // Drive refuses a piece that is no multiple of this
const MB = 1024 * 1024;
const FILE_WORTH = 1 * MB; // a finished file counts like this many bytes: small ones wait more than they send
const START = 4;
const WINDOW = 3; // seconds that one answer needs
const HOLD = 25; // seconds until it tries one step more
const REST = 60; // the same after Drive said "too many"
const PIECE_SECONDS = 12;
const FIRST_PIECE = 8 * MB;

// `memory`: bytes that may be on the way together, `piece`: the largest piece.
export function createSpeed({ max, memory, piece, slow = false }) {
  const start = Math.min(max, slow ? 2 : START);
  let lanes = start;
  let before = null; // while a step is tried: { lanes, score } to go back to
  let climbing = true;
  let score = 0; // what the link gives, bytes a second, files counted in
  let laneBps = 0;
  let last = 0; // time of the last tick
  let sums = null;
  let wait = 0; // seconds to hold
  let odd = 0; // windows in a row that were far from `score`

  const clear = (skip = 1) => {
    sums = { skip, secs: 0, bytes: 0, files: 0 };
  };
  const hold = (secs) => {
    climbing = false;
    before = null;
    wait = secs;
  };
  const step = (to) => {
    before = { lanes, score };
    lanes = Math.min(max, to);
    clear();
  };
  const restart = () => {
    lanes = start;
    before = null;
    climbing = true;
    score = 0;
    odd = 0;
    clear(0);
  };
  clear();

  // A step has to bring a fifth of what it adds in lanes, else it is noise or a full link.
  function judge(now) {
    const worth = !before || now >= before.score * (1 + 0.2 * (lanes / before.lanes - 1));
    if (!worth) {
      ({ lanes, score } = before);
      hold(HOLD);
      return clear();
    }
    score = now;
    before = null;
    if (climbing && lanes < max) return step(lanes * 2);
    hold(HOLD);
    clear(0);
  }

  // Between two searches. Says "slower" or "faster" when the link is another one.
  function watch(now, secs) {
    odd = now < score / 2 || now > score * 2 ? odd + 1 : 0;
    if (odd > 1) {
      const word = now < score ? "slower" : "faster";
      restart();
      return word;
    }
    if (!odd) score = score * 0.7 + now * 0.3;
    wait -= secs;
    clear(0);
    if (wait <= 0 && !odd && lanes < max) step(lanes + Math.max(1, Math.round(lanes / 4)));
    return "";
  }

  return {
    get lanes() { return lanes; },
    get laneBps() { return laneBps; },
    // The next piece of a file: about 12 seconds of one lane, so that a full lane seldom waits for an answer.
    piece() {
      const want = laneBps ? Math.max(MB, laneBps * PIECE_SECONDS) : FIRST_PIECE;
      return Math.max(1, Math.floor(Math.min(want, piece, memory / lanes) / UNIT)) * UNIT;
    },
    // Once a second. `t` in ms, `bytes` and `files` since the last tick, `limited`: Drive said "too many",
    // `running`: files on the way, `waiting`: files that could start.
    tick({ t, bytes, files = 0, limited = false, running, waiting }) {
      const secs = (t - last) / 1000;
      const gap = !last || secs > WINDOW; // the computer slept, or nothing was on the way
      last = t;
      if (limited) {
        lanes = Math.max(1, Math.floor(lanes / 2));
        hold(REST);
        clear();
        return "";
      }
      if (gap) {
        clear(0);
        return "";
      }
      if (running) laneBps = laneBps ? laneBps * 0.6 + (bytes / secs / running) * 0.4 : bytes / secs / running;
      // Lanes say something only when exactly that many are used.
      if (running !== lanes || !waiting) {
        clear(0);
        return "";
      }
      if (sums.skip-- > 0) return "";
      sums.secs += secs;
      sums.bytes += bytes;
      sums.files += files;
      if (sums.secs < WINDOW) return "";
      const now = (sums.bytes + sums.files * FILE_WORTH) / sums.secs;
      if (climbing || before) {
        judge(now);
        return "";
      }
      return watch(now, sums.secs);
    },
  };
}
