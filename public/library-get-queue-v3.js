// The download manager's engine: a queue of files, a few at once, each going on where it stopped.
// No page here; library-get-manager-v3.js draws it, library-get-fetch-v3.js gets each file.
import { getWhole, rest, wrong } from "./library-get-fetch-v3.js";

const STOPS = { QuotaExceededError: "full", NotAllowedError: "permission", NotFoundError: "folder" };
const DEFAULTS = {
  changed() {},
  stopped() {},
  stallMs: 30_000, // after a change of network a request can hang without an error
  backoff: (n) => Math.min(30_000, 1000 * 2 ** n),
};

// files: [{ id, name, dirs, size, rev, url }], with state "queued" or "done". marks: Map of id to what
// was written down, note(id, mark) writes it. changed(soon) is for the page, stopped(why) for the end.
export class Queue {
  lanes = 3;
  rate = 0; // bytes a second, 0 for all there is
  running = false;
  moved = 0;
  why = "";
  #active = new Set();
  #next = 0; // when the speed limit lets the next bytes in
  #idle = [];

  constructor(options) {
    Object.assign(this, DEFAULTS, options);
  }

  count(bytes) {
    this.moved += bytes;
    this.changed();
  }
  async slow(bytes, signal) {
    if (!this.rate) return;
    this.#next = Math.max(Date.now(), this.#next) + (bytes / this.rate) * 1000;
    const ms = this.#next - Date.now();
    if (ms > 20) await rest(ms, signal);
  }

  #broke(f, error) {
    if (f.abort.signal.aborted) return void (f.state = f.skip ? "skipped" : "queued");
    const why = error.stop ? error.why : STOPS[error.name];
    f.state = why ? "queued" : "failed";
    if (why) return void this.pause(why);
    f.why = error.name === "NoModificationAllowedError" ? "inuse" : error.why || "disk";
    console.warn("A file did not arrive.", f.name, error.message);
  }

  #start(f) {
    Object.assign(f, { state: "going", why: "", waiting: false, abort: new AbortController() });
    this.#active.add(f);
    getWhole(this, f)
      .then(() => Object.assign(f, { state: "done", got: f.size }), (error) => this.#broke(f, error))
      .finally(() => {
        f.waiting = false;
        this.#active.delete(f);
        this.#fill();
        this.changed(true);
      });
  }

  #fill() {
    while (this.running && this.#active.size < this.lanes) {
      const f = this.files.find((one) => one.state === "queued");
      if (!f) break;
      this.#start(f);
    }
    if (this.#active.size) return;
    const over = this.running;
    this.running = false;
    for (const done of this.#idle.splice(0)) done();
    if (over) this.stopped("end");
  }

  go() {
    Object.assign(this, { running: true, why: "" });
    this.#fill();
    this.changed(true);
  }
  // Resolves when what is here has been written to the disk.
  pause(why = "") {
    const was = this.running;
    Object.assign(this, { running: false, why });
    for (const f of this.#active) f.abort.abort(wrong("paused"));
    this.changed(true);
    if (was && why) this.stopped(why);
    return this.#active.size ? new Promise((done) => this.#idle.push(done)) : Promise.resolve();
  }
  setLanes(n) {
    this.lanes = n;
    if (this.running) this.#fill();
  }
  putFirst(f) {
    this.files.splice(this.files.indexOf(f), 1);
    this.files.unshift(f);
    this.changed(true);
  }
  leaveOut(f) {
    f.skip = true;
    if (this.#active.has(f)) f.abort.abort(wrong("paused"));
    else f.state = "skipped";
    this.changed(true);
  }
  putBack(list) {
    for (const f of list) Object.assign(f, { state: "queued", why: "", skip: false });
    this.changed(true);
    if (this.running) this.#fill();
  }
}
