// What only Arukura knows, once a day in one file in the owner's Drive: links, albums, people,
// favourites, comments, rules, settings. Photos are in Drive already; what a job can make again is left out.
//
//   My Drive/_backup/arukura-state.json.gz   { at, kv: [{ key, value, metadata }], r2: { key: text } }
//
// Drive keeps the versions of the last 30 days. When a part is suddenly half as large, the old
// file stays as it is and a new one starts, so an accident never replaces a good copy.
// scripts/unpack-state.mjs turns the file into what Wrangler can put back.
import { accessToken, driveEnsureFolder } from "./drive.js";
import { appLog } from "./applog.js";

const FOLDER = "_backup";
const FILE = "arukura-state.json.gz";
const DRIVE = "https://www.googleapis.com/drive/v3/files";
const UPLOAD = "https://www.googleapis.com/upload/drive/v3/files";
const AT_ONCE = 100; // keys in one read of KV

const KV_KEYS = ["links:index", "shares:index", "settings:owner", "images:rules", "images:jobs"];
const KV_PREFIXES = ["link:", "share:", "profile:", "nomail:", "stats:", "sstats:"];
// With "/" as the delimiter: the lists themselves, not the pages of the index or a mark for every sent photo.
export const R2_PREFIXES = ["library/", "library/photos/", "library/photos/written/", "comments/", "favs/"];
const LEFT_OUT = new Set(["library/state.json", "library/photos/token.json"]); // made again each night; a key to an account

export async function listAll(store, options, before = []) {
  const page = await store.list(options);
  const all = [...before, ...(page.keys || page.objects)];
  const more = page.keys ? !page.list_complete : page.truncated;
  return more ? listAll(store, { ...options, cursor: page.cursor }, all) : all;
}

// A PIN never leaves, not even as its hash. Put back without one the link would be open, so it is paused.
function withoutPin(key, value) {
  if (!/^(link|share):/.test(key)) return value;
  const { pinHash, pinSalt, pinAlgo, ...rest } = JSON.parse(value);
  return JSON.stringify(pinHash || pinSalt || pinAlgo ? { ...rest, disabled: true, disabledReason: "Restored from a backup: set the PIN again" } : rest);
}

async function kvPart(env, keys) {
  const groups = Array.from({ length: Math.ceil(keys.length / AT_ONCE) }, (_, i) => keys.slice(i * AT_ONCE, (i + 1) * AT_ONCE));
  const read = await Promise.all(groups.map((group) => env.KV.getWithMetadata(group)));
  const found = read.flatMap((map) => [...map]).filter(([, entry]) => entry.value !== null); // deleted since the list
  return found.map(([key, { value, metadata }]) => ({ key, value: withoutPin(key, value), ...(metadata && { metadata }) }));
}

// ponytail: one read for each guest with favourites and each album with comments; move it to a runner at thousands of them
async function r2Part(env, prefix) {
  const objects = (await listAll(env.MEDIA_BUCKET, { prefix, ...(prefix.startsWith("library/") && { delimiter: "/" }) })).filter((o) => !LEFT_OUT.has(o.key));
  const texts = await Promise.all(objects.map(async ({ key }) => [key, await (await env.MEDIA_BUCKET.get(key))?.text()]));
  return texts.filter(([, text]) => text !== undefined);
}

// Any read that fails throws, and nothing is written. sizes: { part: characters }, as text, because Drive keeps only text beside a file.
export async function collectState(env) {
  const named = await Promise.all(KV_PREFIXES.map(async (prefix) => [prefix, (await listAll(env.KV, { prefix })).map((k) => k.name)]));
  const kv = await Promise.all([["own", KV_KEYS], ...named].map(async ([part, keys]) => [part, await kvPart(env, keys)]));
  const r2 = await Promise.all(R2_PREFIXES.map(async (prefix) => [prefix, await r2Part(env, prefix)]));
  const sizes = Object.fromEntries([...kv, ...r2].map(([part, rows]) => [part, String(JSON.stringify(rows).length)]));
  return { state: { at: Date.now(), kv: kv.flatMap(([, rows]) => rows), r2: Object.fromEntries(r2.flatMap(([, rows]) => rows)) }, sizes };
}

export const shrunk = (was, sizes) => Object.keys(sizes).filter((part) => Number(sizes[part]) * 2 < Number(was?.[part] || 0));

async function ask(tok, url, init = {}) {
  const r = await fetch(url, { ...init, headers: { authorization: `Bearer ${tok}`, ...init.headers } });
  if (!r.ok) {
    // Google uses 403 for a dozen things, and only the reason tells them apart.
    const { error } = await r.json().catch(() => ({}));
    throw new Error(`Drive answered ${r.status} ${error?.errors?.[0]?.reason || ""} to ${init.method || "GET"}: ${String(error?.message || "no reason given").slice(0, 200)}`);
  }
  return r.json();
}

async function send(tok, { old, folder, sizes, bytes }) {
  const meta = { appProperties: sizes, ...(!old && { name: FILE, parents: [folder] }) };
  const boundary = `hd-${crypto.randomUUID()}`;
  const head = `--${boundary}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${boundary}\r\ncontent-type: application/gzip\r\n\r\n`;
  const init = { method: old ? "PATCH" : "POST", headers: { "content-type": `multipart/related; boundary=${boundary}` }, body: new Blob([head, bytes, `\r\n--${boundary}--`]) };
  const saved = await ask(tok, `${UPLOAD}${old ? `/${old.id}` : ""}?uploadType=multipart&fields=id,size`, init);
  if (Number(saved.size) !== bytes.byteLength) throw new Error("Drive stored another size");
}

async function save(env) {
  const { state, sizes } = await collectState(env);
  const bytes = await new Response(new Blob([JSON.stringify(state)]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
  const tok = await accessToken(env);
  const { id: folder } = await driveEnsureFolder(env, FOLDER, "root");
  // It holds names and e-mail addresses.
  if ((await ask(tok, `${DRIVE}/${folder}?fields=shared`)).shared) throw new Error(`the folder ${FOLDER} is shared with others`);
  const q = `'${folder}' in parents and name='${FILE}' and trashed=false`;
  const { files } = await ask(tok, `${DRIVE}?${new URLSearchParams({ q, fields: "files(id,appProperties)", orderBy: "createdTime desc", pageSize: "1" })}`);
  const less = shrunk(files[0]?.appProperties, sizes);
  await send(tok, { old: less.length ? null : files[0], folder, sizes, bytes });
  return { less, entries: state.kv.length + Object.keys(state.r2).length };
}

export async function backupState(env, ctx) {
  if (!env.MEDIA_BUCKET || !env.GOOGLE_CLIENT_ID) return;
  try {
    const { less, entries } = await save(env);
    await env.KV.put("alerts:backup", String(Date.now())).catch(console.error); // src/job-alerts.js mails when this gets old
    const kept = less.length ? `. Much smaller than before: ${less.join(", ")}. The older file is kept beside it` : "";
    appLog(env, ctx, { level: less.length ? "warn" : "info", area: "drive", message: `backup saved: ${entries} entries${kept}` });
  } catch (error) {
    appLog(env, ctx, { level: "error", area: "drive", message: `the backup was not saved: ${error.message}` });
  }
}
