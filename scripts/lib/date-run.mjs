// One job of scripts/write-dates.mjs. `x`: { api, stamp, wait, say }: `api(path, init)` asks
// the Worker, `stamp` changes the bytes.
import { createHash } from "node:crypto";

const md5 = (bytes) => createHash("md5").update(bytes).digest("hex");
const oops = (code) => Object.assign(new Error(code), { code });
const post = (body) => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

async function said(r) {
  const body = (await r?.json().catch(() => null)) || {};
  return { ok: !!r?.ok || body.code === "stopped", body };
}

// An answer that got lost is asked for again: the Worker sees what it did already.
async function call(x, action, init, tries = 4) {
  const { ok, body } = await said(await x.api(`/api/admin/photos/dates/${x.job}/${action}`, init).catch(() => null));
  if (ok) return body;
  if (tries <= 1) throw oops(body.code || "away");
  await x.wait(5000);
  return call(x, action, init, tries - 1);
}

async function source(x, file, tries = 3) {
  const r = await x.api(`/api/admin/images/source/${file.id}`).catch(() => null);
  const bytes = r?.ok ? Buffer.from(await r.arrayBuffer().catch(() => new ArrayBuffer(0))) : null;
  if (bytes && md5(bytes) === file.md5) return bytes;
  if (tries <= 1) throw oops("source");
  await x.wait(3000);
  return source(x, file, tries - 1);
}

async function one(x, { place, file, set, fail }) {
  let made;
  try {
    if (fail) throw oops(fail);
    made = await x.stamp(await source(x, file), set, file.mime);
  } catch (error) {
    return call(x, "fail", post({ place, why: error.code || "write" }));
  }
  const put = call(x, `file?${new URLSearchParams({ place, from: file.md5, to: md5(made) })}`, { method: "PUT", headers: { "content-type": file.mime }, body: made });
  return put.catch((error) => {
    if (error.code !== "version") throw error;
    return call(x, "fail", post({ place, why: error.code })); // Drive keeps no old version of this one, so it stays as it is
  });
}

async function run(x, n = 0) {
  const row = await call(x, "next");
  if (row.status !== "running") return n;
  const { status } = await one(x, row);
  return status === "running" ? run(x, n + 1) : n + 1;
}

export function dater({ api, stamp, wait = (ms) => new Promise((r) => setTimeout(r, ms)), say = console.log }) {
  return async (job) => {
    const x = { api, stamp, wait, job };
    try {
      say(`${await run(x)} photos done`);
      return true;
    } catch (error) {
      const trouble = /^[a-z]{1,20}$/.test(error.code || "") ? error.code : "write";
      say(`stopped: ${trouble}`);
      await call(x, "end", post({ trouble })).catch(() => say("the Worker did not answer"));
      return false;
    }
  };
}
