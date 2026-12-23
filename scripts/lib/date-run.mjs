// One job of scripts/write-dates.mjs. `api(path, init)` asks the Worker, `stamp` changes the bytes.
import { createHash } from "node:crypto";

const md5 = (bytes) => createHash("md5").update(bytes).digest("hex");
const oops = (code) => Object.assign(new Error(code), { code });

export function dater({ api, stamp, wait = (ms) => new Promise((r) => setTimeout(r, ms)), say = console.log }) {
  // An answer that got lost is asked for again: the Worker sees what it did already.
  async function call(job, action, init, tries = 4) {
    const r = await api(`/api/admin/photos/dates/${job}/${action}`, init).catch(() => null);
    const said = (await r?.json().catch(() => null)) || {};
    if (r?.ok || said.code === "stopped") return said;
    if (tries <= 1) throw oops(said.code || "away");
    await wait(5000);
    return call(job, action, init, tries - 1);
  }
  const post = (body) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  async function source(file, tries = 3) {
    const r = await api(`/api/admin/images/source/${file.id}`).catch(() => null);
    const bytes = r?.ok ? Buffer.from(await r.arrayBuffer().catch(() => new ArrayBuffer(0))) : null;
    if (bytes && md5(bytes) === file.md5) return bytes;
    if (tries <= 1) throw oops("source");
    await wait(3000);
    return source(file, tries - 1);
  }

  async function one(job, { place, file, set, fail }) {
    let made;
    try {
      if (fail) throw oops(fail);
      made = await stamp(await source(file), set, file.mime);
    } catch (error) {
      return call(job, "fail", post({ place, why: error.code || "write" }));
    }
    return call(job, `file?${new URLSearchParams({ place, from: file.md5, to: md5(made) })}`, { method: "PUT", headers: { "content-type": file.mime }, body: made });
  }

  async function run(job, n = 0) {
    const row = await call(job, "next");
    if (row.status !== "running") return n;
    const { status } = await one(job, row);
    return status === "running" ? run(job, n + 1) : n + 1;
  }

  return async (job) => {
    try {
      say(`${await run(job)} photos done`);
      return true;
    } catch (error) {
      const trouble = /^[a-z]{1,20}$/.test(error.code || "") ? error.code : "write";
      say(`stopped: ${trouble}`);
      await call(job, "end", post({ trouble })).catch(() => say("the Worker did not answer"));
      return false;
    }
  };
}
