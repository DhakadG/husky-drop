// The download manager's queue against a disk and a network that misbehave. The disk is a fake with the
// one trait that matters: what is written to a file counts only once the file is closed.
import assert from "node:assert/strict";
import { createQueue } from "../public/library-get-queue-v3.js";

const events = new EventTarget();
globalThis.addEventListener ??= events.addEventListener.bind(events);
globalThis.removeEventListener ??= events.removeEventListener.bind(events);

// ---- Disk ----

const named = (name) => Object.assign(new Error(name), { name });
function disk() {
  const all = new Map(); // path to bytes
  const state = { all, full: Infinity, closes: 0 };
  const dir = (path) => ({
    getDirectoryHandle: async (name) => dir(`${path}${name}/`),
    async getFileHandle(name, { create } = {}) {
      const at = path + name;
      if (!all.has(at) && !create) throw named("NotFoundError");
      if (!all.has(at)) all.set(at, new Uint8Array());
      return {
        getFile: async () => new Blob([all.get(at)]),
        async createWritable({ keepExistingData }) {
          let data = keepExistingData ? Buffer.from(all.get(at)) : Buffer.alloc(0);
          let pos = 0;
          return {
            seek: async (n) => void (pos = n),
            truncate: async (n) => void (data = data.subarray(0, n)),
            async write(blob) {
              const more = Buffer.from(await blob.arrayBuffer());
              if (pos + more.length > state.full) throw named("QuotaExceededError");
              data = Buffer.concat([data.subarray(0, pos), more, data.subarray(pos + more.length)]);
              pos += more.length;
            },
            close: async () => void (state.closes++, all.set(at, new Uint8Array(data))),
          };
        },
      };
    },
  });
  return Object.assign(state, { root: dir("") });
}

// ---- Network ----

const MB = 1024 ** 2;
const content = (seed, size) => Buffer.from(Uint8Array.from({ length: size }, (_, i) => (i * 31 + seed * 7 + (i >> 8)) & 255));
const net = { files: new Map(), asked: [], plan: [] };
const serve = (id, seed, size) => net.files.set(id, { body: content(seed, size), etag: `"${seed}"` });
const answer = (body, status, headers) => new Response(body, { status, headers });

// Each request takes the next step of net.plan: "ok", { cut: bytes }, "hang", "whole", "late", a status, or a function.
function stream(bytes, step, signal) {
  let at = 0;
  return new ReadableStream({
    async pull(c) {
      if (step === "hang" && at) await new Promise((_, stop) => signal.addEventListener("abort", () => stop(signal.reason)));
      if (step.cut && at >= step.cut) return c.error(new TypeError("network"));
      if (at >= bytes.length) return c.close();
      const to = Math.min(bytes.length, at + 64 * 1024, step.cut || Infinity);
      c.enqueue(new Uint8Array(bytes.subarray(at, to)));
      at = to;
    },
  });
}
globalThis.fetch = async (url, { headers, signal }) => {
  const id = url.slice(1);
  let step = net.plan.shift() ?? "ok";
  if (typeof step === "function") step = step() ?? "ok";
  const { body, etag } = net.files.get(id);
  let from = Number(/^bytes=(\d+)-$/.exec(headers.range)[1]);
  net.asked.push([id, from, headers["if-range"] || ""]);
  if (step === "lost") throw new TypeError("Failed to fetch");
  if (typeof step === "number") return Response.json({ error: "no", code: "drive" }, { status: step });
  if (step.code) return Response.json({ error: "no", code: step.code }, { status: 502 });
  if (step === "html") return answer("<p>Sign in to this Wi-Fi", 200, { "content-type": "text/html" });
  const other = headers["if-range"] && headers["if-range"] !== etag;
  if (step === "whole" || other) return answer(stream(body, step, signal), 200, { etag, "content-length": body.length });
  if (step === "late") from += 10;
  return answer(stream(body.subarray(from), step, signal), 206, { etag, "content-range": `bytes ${from}-${body.length - 1}/${body.length}` });
};

// ---- Runs ----

const file = (id, size, more) => ({ id, name: `${id}.mp4`, dirs: ["Card 1"], size, rev: `r-${id}`, url: `/${id}`, state: "queued", ...more });
function run(files, { drive = disk(), marks = new Map(), plan = [], lanes = 1, ...more } = {}) {
  Object.assign(net, { plan, asked: [] });
  let end;
  const over = new Promise((done) => (end = done));
  const queue = createQueue({ dir: drive.root, files, marks, note: async () => {}, stopped: end, stallMs: 60, backoff: () => 1, ...more });
  queue.lanes = lanes;
  queue.go();
  return { queue, drive, marks, over, files };
}
const same = (drive, path, id) => assert.ok(Buffer.from(drive.all.get(path)).equals(net.files.get(id).body), `${path} is ${id}, byte for byte`);
const quiet = console.warn;
console.warn = () => {};

serve("a", 1, 3 * MB + 17);
serve("b", 2, 900_000);
serve("c", 3, 0);

{ // All goes well, two at once, an empty file too.
  const { drive, over, files } = run([file("a", 3 * MB + 17), file("b", 900_000), file("c", 0)], { lanes: 2 });
  assert.equal(await over, "end");
  same(drive, "Card 1/a.mp4", "a");
  same(drive, "Card 1/b.mp4", "b");
  assert.equal(drive.all.get("Card 1/c.mp4").length, 0);
  assert.deepEqual(files.map((f) => f.state), ["done", "done", "done"]);
  assert.equal(net.asked.length, 2, "an empty file asks for nothing");
}

{ // Cut, hung, lost, a wrong place, a Wi-Fi sign-in page, a server that ignores Range: the file is still right.
  const plan = [{ cut: 1_000_000 }, "lost", "hang", 503, "late", { cut: 500_000 }, "whole"];
  const { drive, over } = run([file("a", 3 * MB + 17)], { plan });
  assert.equal(await over, "end");
  same(drive, "Card 1/a.mp4", "a");
  assert.deepEqual(net.asked[1], ["a", 1_000_000, '"1"'], "it goes on where it stopped, of the same file");
  const cafe = run([file("b", 900_000)], { plan: [{ cut: 500_000 }, "html"] });
  await cafe.over;
  same(cafe.drive, "Card 1/b.mp4", "b");
}

{ // A lost connection is waited out, however often; a server that keeps saying no is not.
  const lost = run([file("b", 900_000)], { plan: Array(40).fill("lost") });
  await lost.over;
  assert.equal(lost.files[0].state, "done");
  const no = run([file("a", 3 * MB + 17), file("b", 900_000)], { plan: Array(8).fill(502) });
  await no.over;
  assert.deepEqual(no.files.map((f) => [f.state, f.why]), [["failed", "drive"], ["done", ""]], "one bad file does not stop the others");
  no.queue.retry([no.files[0]]);
  no.queue.go();
  while (no.files[0].state !== "done") await new Promise((r) => setTimeout(r, 5));
  same(no.drive, "Card 1/a.mp4", "a");
}

{ // Pause keeps what is here, and a page that is opened again goes on from there.
  let queue;
  const first = run([file("a", 3 * MB + 17)], { plan: [{ cut: 2 * MB }, () => void queue.pause()] });
  queue = first.queue;
  while (queue.running) await new Promise((r) => setTimeout(r, 5));
  await queue.pause();
  assert.equal(first.drive.all.get("Card 1/a.mp4").length, 2 * MB);
  assert.equal(first.files[0].state, "queued");
  const next = run([file("a", 3 * MB + 17)], { drive: first.drive, marks: first.marks });
  await next.over;
  assert.deepEqual(net.asked, [["a", 2 * MB, '"1"']]);
  same(next.drive, "Card 1/a.mp4", "a");
  const again = run([file("a", 3 * MB + 17, { state: "done" })], { drive: first.drive, marks: first.marks });
  await again.over;
  assert.equal(net.asked.length, 0, "a file that arrived is not asked for");
}

{ // Changed in Drive while half of it was here: from the start, never two halves of two files.
  const half = run([file("a", 3 * MB + 17)], { plan: [{ cut: 2 * MB }, 401] });
  assert.equal(await half.over, "signin");
  serve("a", 9, 3 * MB + 17);
  const same2 = run([file("a", 3 * MB + 17)], { drive: half.drive, marks: half.marks });
  await same2.over;
  same(same2.drive, "Card 1/a.mp4", "a");
  serve("a", 1, 3 * MB + 17);
  const read = run([file("a", 3 * MB + 17, { rev: "new" })], { drive: half.drive, marks: half.marks });
  await read.over;
  assert.equal(net.asked[0][1], 0);
  same(read.drive, "Card 1/a.mp4", "a");
  const longer = run([file("a", 5000)]);
  await longer.over;
  assert.equal(longer.files[0].why, "changed", "another size than Drive listed");
}

{ // A crash costs what came after the last checkpoint, and no more.
  let queue;
  const drive = disk();
  const first = run([file("a", 3 * MB + 17)], { drive, checkpoint: MB, plan: [{ cut: 2.5 * MB }, "hang"], stallMs: 1e6 });
  queue = first.queue;
  while (net.asked.length < 2) await new Promise((r) => setTimeout(r, 5));
  assert.equal(drive.all.get("Card 1/a.mp4").length, 2 * MB, "kept at 1 MB and 2 MB");
  const kept = new Map(drive.all);
  await queue.pause();
  drive.all.clear();
  for (const [k, v] of kept) drive.all.set(k, v);
  const next = run([file("a", 3 * MB + 17)], { drive, marks: first.marks });
  await next.over;
  assert.equal(net.asked[0][1], 2 * MB);
  same(drive, "Card 1/a.mp4", "a");
}

{ // A crash while a changed file comes in again: never the old bytes under the new mark, however the change was noticed.
  const crash = async (more, drive, marks) => {
    const r = run([file("a", 3 * MB + 17, more)], { drive, marks, plan: ["hang"], stallMs: 1e6 });
    while (!r.files[0].got) await new Promise((done) => setTimeout(done, 5));
    const left = { drive: disk(), marks: structuredClone(marks) }; // what a dead tab leaves behind
    for (const [k, v] of drive.all) left.drive.all.set(k, v);
    await r.queue.pause();
    return left;
  };
  const resumed = async (more, { drive, marks }) => {
    await run([file("a", 3 * MB + 17, more)], { drive, marks }).over;
    same(drive, "Card 1/a.mp4", "a");
  };
  const whole = run([file("a", 3 * MB + 17)]);
  await whole.over;
  serve("a", 9, 3 * MB + 17);
  await resumed({ rev: "new" }, await crash({ rev: "new" }, whole.drive, whole.marks)); // Drive listed another version
  serve("a", 1, 3 * MB + 17);
  const half = run([file("a", 3 * MB + 17)], { plan: [{ cut: 2 * MB }, 401] });
  await half.over;
  serve("a", 9, 3 * MB + 17);
  await resumed({}, await crash({}, half.drive, half.marks)); // only the ETag tells
  serve("a", 1, 3 * MB + 17);
}

{ // Files that were there before are left alone, and one of the same size is not taken for this one.
  const drive = disk();
  drive.all.set("Card 1/a.mp4", new Uint8Array(5));
  drive.all.set("Card 1/b.mp4", new Uint8Array(900_000));
  const { over, marks } = run([file("a", 3 * MB + 17), file("b", 900_000)], { drive });
  await over;
  assert.equal(drive.all.get("Card 1/a.mp4").length, 5);
  same(drive, "Card 1/a (a).mp4", "a");
  same(drive, "Card 1/b (b).mp4", "b");
  assert.ok(drive.all.get("Card 1/b.mp4").every((n) => !n));
  assert.equal(marks.get("b").name, "b (b).mp4");
}

{ // A full disk and an ended sign-in stop everything and say why; Google's own refusals fail the file.
  const drive = disk();
  drive.full = 100_000;
  const full = run([file("a", 3 * MB + 17), file("b", 900_000)], { drive, checkpoint: MB });
  assert.equal(await full.over, "full");
  assert.equal(net.asked.length, 1, "the network is not to blame");
  assert.deepEqual([full.queue.running, full.files.map((f) => f.state)], [false, ["queued", "queued"]]);
  const quota = run([file("b", 900_000)], { plan: [{ code: "quota" }] });
  await quota.over;
  assert.deepEqual([quota.files[0].why, net.asked.length], ["quota", 1]);
}

{ // Skip, first, and the speed limit.
  const files = [file("a", 3 * MB + 17), file("b", 900_000)];
  const one = run(files, { plan: ["hang"], stallMs: 1e6 });
  one.queue.skip(files[0]);
  await one.over;
  assert.deepEqual(files.map((f) => f.state), ["skipped", "done"]);
  const start = Date.now();
  const slow = run([file("b", 900_000)]);
  slow.queue.rate = 3_000_000;
  await slow.over;
  assert.ok(Date.now() - start > 200, "0.9 MB at 3 MB/s");
}

console.warn = quiet;
console.log("library-get-queue-test: ok");
