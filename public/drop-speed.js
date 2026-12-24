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

const windowOf = (skip) => ({ skip, secs: 0, bytes: 0, files: 0 }); // `skip`: seconds after a change that do not count

export class Speed {
  before = null; // while a step is tried: { lanes, score } to go back to
  climbing = true;
  score = 0; // what the link gives, bytes a second, files counted in
  laneBps = 0;
  last = 0; // time of the last tick
  wait = 0; // seconds to hold
  deaf = 0; // until then "too many" is old news
  odd = 0; // windows in a row that were far from `score`
  sums = windowOf(1);

  // `memory`: bytes that may be on the way together, `largest`: the largest piece.
  constructor({ max, memory, largest, slow = false }) {
    this.start = Math.min(max, slow ? 2 : START);
    Object.assign(this, { max, memory, largest, lanes: this.start });
  }

  // The next piece of a file: about 12 seconds of one lane, so that a full lane seldom waits for an answer.
  piece() {
    const want = this.laneBps ? Math.max(MB, this.laneBps * PIECE_SECONDS) : FIRST_PIECE;
    return Math.max(1, Math.floor(Math.min(want, this.largest, this.memory / this.lanes) / UNIT)) * UNIT;
  }

  // Once a second. `t` in ms, `bytes` and `files` since the last tick, `limited`: Drive said "too many",
  // `running`: files on the way, `waiting`: files that could start.
  // Says "slower" or "faster" when the link is another one.
  tick({ t, bytes, files = 0, limited = false, running, waiting }) {
    const secs = (t - this.last) / 1000;
    const gap = !this.last || secs > WINDOW; // the computer slept, or nothing was on the way
    this.last = t;
    if (limited && t > this.deaf) return this.halve(t);
    if (!gap && running) this.learnLane(bytes / secs / running);
    // Lanes say something only when exactly that many are used.
    if (gap || running !== this.lanes || !waiting) return this.clear(0);
    return this.sums.skip-- > 0 ? "" : this.add(secs, bytes, files);
  }

  learnLane(bps) {
    this.laneBps = this.laneBps ? this.laneBps * 0.6 + bps * 0.4 : bps;
  }

  add(secs, bytes, files) {
    this.sums.secs += secs;
    this.sums.bytes += bytes;
    this.sums.files += files;
    if (this.sums.secs < WINDOW) return "";
    const now = (this.sums.bytes + this.sums.files * FILE_WORTH) / this.sums.secs;
    return this.climbing || this.before ? this.judge(now) : this.watch(now, this.sums.secs);
  }

  // A step has to bring a fifth of what it adds in lanes, else it is noise or a full link.
  judge(now) {
    if (!now) return this.restart(""); // a dead link says nothing about lanes
    const { before } = this;
    if (before && now < before.score * (1 + 0.2 * (this.lanes / before.lanes - 1))) {
      Object.assign(this, before);
      return this.hold(HOLD, 1);
    }
    this.score = now;
    this.before = null;
    return this.climbing && this.lanes < this.max ? this.step(this.lanes * 2) : this.hold(HOLD, 0);
  }

  // Between two searches.
  watch(now, secs) {
    this.score ||= now; // after "too many" nothing is known yet
    this.odd = now < this.score / 2 || now > this.score * 2 ? this.odd + 1 : 0;
    if (this.odd > 1) return this.restart(now < this.score ? "slower" : "faster");
    if (!this.odd) this.score = this.score * 0.7 + now * 0.3;
    this.wait -= secs;
    const again = this.wait <= 0 && !this.odd && this.lanes < this.max;
    return again ? this.step(this.lanes + Math.max(1, Math.round(this.lanes / 4))) : this.clear(0);
  }

  // Each of these ends a tick.
  clear(skip) {
    this.sums = windowOf(skip);
    return "";
  }
  hold(secs, skip) {
    Object.assign(this, { climbing: false, before: null, wait: secs });
    return this.clear(skip);
  }
  step(to) {
    this.before = { lanes: this.lanes, score: this.score };
    this.lanes = Math.min(this.max, to);
    return this.clear(1);
  }
  halve(t) {
    this.deaf = t + 5000; // the other files of the same moment are refused too
    this.lanes = Math.max(1, Math.floor(this.lanes / 2));
    this.score = 0;
    return this.hold(REST, 1);
  }
  restart(word) {
    Object.assign(this, { lanes: this.start, before: null, climbing: true, score: 0, odd: 0 });
    this.clear(0);
    return word;
  }
}
