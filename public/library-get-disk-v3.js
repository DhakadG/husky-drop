// Where a download lands: files in a folder of the owner's disk (File System Access). What is
// written counts only once the file is closed. A closed file goes on later, but then the browser
// copies it first; hence the checkpoints, further apart as the file grows.
const CHECKPOINT = 1024 ** 3;
const BUFFER = 4 * 1024 ** 2;

const missing = (error) => {
  if (error.name === "NotFoundError") return null;
  throw error;
};
const fail = (why) => Object.assign(new Error(why), { why });

async function folderAt(dir, names) {
  const [name, ...rest] = names;
  return name === undefined ? dir : folderAt(await dir.getDirectoryHandle(name, { create: true }), rest);
}

const besides = (name, id) => {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? `${name.slice(0, dot)} (${id.slice(-6)})${name.slice(dot)}` : `${name} (${id.slice(-6)})`;
};

// Somebody else's file is never written over, nor taken for this one: cameras use names again, and raw
// files are often equally long. The name with the file's ID in it can only be ours.
const freeName = async (folder, f) => ((await folder.getFileHandle(f.name).catch(missing)) ? besides(f.name, f.id) : f.name);

async function empty(handle) {
  const out = await handle.createWritable({ keepExistingData: false });
  await out.close();
}

// `mark` is what we wrote down about this file: { rev, name }. `note` writes it down before the file
// is made, so a crash in between never leaves one that nobody knows.
export async function openSpot(dir, f, mark, note) {
  const folder = await folderAt(dir, f.dirs);
  const name = mark?.name || (await freeName(folder, f));
  if (!mark?.name) await note({ rev: "", name });
  const handle = await folder.getFileHandle(name, { create: true });
  if (mark?.rev !== f.rev) {
    // First the old bytes go, then the new version is noted. The other way round, a crash in between
    // would leave the old file with the new mark, and the rest would be added to it.
    if ((await handle.getFile()).size) await empty(handle);
    await note({ rev: f.rev, name });
  }
  const { size } = await handle.getFile();
  return { name, handle, have: mark?.rev === f.rev && size <= f.size ? size : 0 };
}

async function writer(handle, at) {
  const out = await handle.createWritable({ keepExistingData: at > 0 });
  if (at) await out.seek(at);
  return out;
}

// Takes the bytes in order. `got` is what came in, `saved` what a crash cannot take away.
export async function openSink(handle, at, size, checkpoint = CHECKPOINT) {
  let out = await writer(handle, at);
  let held = [];
  let holding = 0;
  const sink = { got: at, saved: at, busy: false };
  const flush = async () => {
    if (!holding) return;
    const data = new Blob(held);
    held = [];
    holding = 0;
    await out.write(data);
  };
  const working = async (run) => {
    sink.busy = true; // a slow disk is no stalled network
    try {
      await run();
    } finally {
      sink.busy = false;
    }
  };
  const settle = async () => {
    await flush();
    await out.close();
    sink.saved = sink.got;
  };
  sink.add = async (chunk) => {
    if (sink.got + chunk.byteLength > size) throw fail("changed");
    held.push(chunk);
    holding += chunk.byteLength;
    sink.got += chunk.byteLength;
    if (holding >= BUFFER) await working(flush);
    if (sink.got < size && sink.got - sink.saved >= Math.max(checkpoint, sink.saved)) {
      await working(async () => {
        await settle();
        out = await writer(handle, sink.got);
      });
    }
  };
  sink.restart = async () => {
    held = [];
    holding = 0;
    await out.truncate(0);
    await out.close(); // an earlier checkpoint must not stay under the new file's mark
    sink.got = sink.saved = 0;
    out = await writer(handle, 0);
  };
  sink.close = () => working(settle);
  return sink;
}
