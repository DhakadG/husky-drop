// What this browser remembers of each shoot: the folder on disk, the chosen files, and which of
// them arrived. It stays here: the folder can only be opened by the browser that was given it.
let opening = null;
const done = (request) => new Promise((good, bad) => {
  request.onsuccess = () => good(request.result);
  request.onerror = () => bad(request.error);
});

function base() {
  opening ||= (() => {
    const request = indexedDB.open("arukura-get", 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("shoots", { keyPath: "id" });
      request.result.createObjectStore("marks");
    };
    return done(request);
  })();
  return opening;
}
const store = async (name, mode) => (await base()).transaction(name, mode).objectStore(name);
const range = (id) => IDBKeyRange.bound([id], [id, []]);

export const shootsKept = async () => (await done((await store("shoots", "readonly")).getAll())).sort((a, b) => b.at - a.at);
export const shootKept = async (id) => done((await store("shoots", "readonly")).get(id));
export const keepShoot = async (shoot) => done((await store("shoots", "readwrite")).put(shoot));

// Map of file id to { rev, name, done? }.
export async function marksOf(id) {
  const marks = await store("marks", "readonly");
  const [keys, values] = await Promise.all([done(marks.getAllKeys(range(id))), done(marks.getAll(range(id)))]);
  return new Map(keys.map(([, file], i) => [file, values[i]]));
}
export const keepMark = async (id, file, mark) => done((await store("marks", "readwrite")).put(mark, [id, file]));
export async function dropMarks(id, files) {
  const marks = await store("marks", "readwrite");
  await Promise.all(files.map((file) => done(marks.delete([id, file]))));
}
export async function dropShoot(id) {
  await done((await store("shoots", "readwrite")).delete(id));
  await done((await store("marks", "readwrite")).delete(range(id)));
}
