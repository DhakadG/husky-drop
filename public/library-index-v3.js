// Loads the index of the whole Drive into the page, and has it read again.
import { api } from "./admin-api-v3.js";
import { buildIndex } from "./library-search-data-v3.js";

// state: "off" (not asked for yet), "loading", "reading" (Drive is being read) or "ready".
export const index = { state: "off", status: { live: null, next: null }, data: null, error: null };
let run = "";
let pages = [];
// Files moved to the trash from this page or since the last read.
export const gone = new Set();
export function hide(ids, yes) {
  for (const id of ids) {
    if (yes) gone.add(id);
    else gone.delete(id);
  }
  if (index.data) index.data = buildIndex(pages, index.status.skip, gone);
}
let changed = () => {};
export const whenIndexed = (fn) => (changed = fn);

function set(now) {
  Object.assign(index, now);
  changed();
}

async function loadPages({ live, next, skip, gone: lately = [] }) {
  for (const id of lately) gone.add(id);
  const read = live || next;
  if (!read) return;
  const kept = read.run === run ? pages : [];
  const missing = Array.from({ length: read.pages - kept.length }, (_, i) => api(`/api/library/index/${read.run}/${kept.length + i}`));
  const more = await Promise.all(missing);
  if (run === read.run && !more.length) return;
  [run, pages] = [read.run, [...kept, ...more]];
  index.data = buildIndex(pages, skip, gone);
}

async function take(status) {
  index.status = status;
  await loadPages(status);
}

async function readOn() {
  await take(await api("/api/library/index", "POST"));
  if (!index.status.next) return;
  changed();
  await readOn();
}

async function guard(state, work) {
  set({ state, error: null });
  try {
    await work();
    set({ state: "ready" });
  } catch (error) {
    console.warn("The search details did not load.", error.message);
    set({ state: "ready", error });
  }
}

export const readDrive = () => (index.state === "reading" ? null : guard("reading", readOn));

// The first visit to search or the timeline starts the first read.
export async function openIndex() {
  if (index.state !== "off" && !(index.error && !index.data)) return;
  await guard("loading", async () => {
    const status = await api("/api/library/index");
    await take(status).catch((error) => {
      if (error.code !== "replaced") throw error;
      return api("/api/library/index").then(take); // a newer read finished in between
    });
  });
  if (!index.error && !index.status.live) await readDrive();
}
