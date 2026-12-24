// A made-up shoot behind a shared link, for /library/get. The bytes of a file follow from its ID.
const FOLDER = { folder: true };
const file = (id, name, size, more = {}) => ({ id, name, size, mime: "", at: Date.UTC(2026, 10, 14, 9), md5: `md5-${id}`, ...more });
const card = (tag, n, size) => Array.from({ length: n }, (_, i) => {
  const name = `C${String(i + 1).padStart(4, "0")}`;
  return [file(`fx${tag}-mp4-${i}`, `${name}.MP4`, size + i * 1000), file(`fx${tag}-xml-${i}`, `${name}M01.XML`, 1800), file(`fx${tag}-thm-${i}`, `${name}T01.JPG`, 9000)];
}).flat();

const SHOOT = "fixture-shoot";
export const TREE = {
  [SHOOT]: [
    { id: "fx-cam-a", name: "Camera A", ...FOLDER }, { id: "fx-cam-b", name: "Camera B (drone)", ...FOLDER }, { id: "fx-photos", name: "Photos", ...FOLDER },
    { id: "fx-sound", name: "Sound", ...FOLDER }, { id: "fx-broken", name: "Behind the scenes", ...FOLDER }, { id: "fx-empty", name: "Empty", ...FOLDER },
    file("fx-doc", "Shot list", 0, { mime: "application/vnd.google-apps.document", no: "google" }), file("fx-gone", "Old edit.mp4", 0, { no: "gone" }), file("fx-lut", "S-Log3 to 709.cube", 850_000),
  ],
  "fx-cam-a": [{ id: "fx-a1", name: "CARD 1", ...FOLDER }, { id: "fx-a2", name: "CARD 2", ...FOLDER }, { id: SHOOT, name: "Back to the top", ...FOLDER }],
  "fx-a1": card("a1", 12, 3_000_000),
  "fx-a2": card("a2", 9, 2_000_000),
  "fx-cam-b": Array.from({ length: 8 }, (_, i) => [file(`fxb-${i}`, `DJI_00${i}.MP4`, 1_500_000), file(`fxb-lrf-${i}`, `DJI_00${i}.LRF`, 90_000), file(`fxb-srt-${i}`, `DJI_00${i}.SRT`, 4000)]).flat(),
  "fx-photos": Array.from({ length: 230 }, (_, i) => [file(`fxp-${i}`, `DSC0${1000 + i}.ARW`, 60_000), file(`fxj-${i}`, `DSC0${1000 + i}.JPG`, 9000)]).flat(),
  "fx-sound": [file("fxs-1", "ZOOM0001.WAV", 700_000), file("fxs-2", "zoom0001.wav", 700_000), file("fxs-3", 'Take: "one"?.wav', 0)],
  "fx-empty": [],
};
let broken = 0;

// The bytes, and a network that misbehaves on request: get/net?mode=cut|hang|whole|off|401|ok&n=<times>. salt=1 changes every file in Drive.
export const net = { mode: "ok", left: 0, salt: 0, log: [] };
const PATTERN = Buffer.from(Array.from({ length: 65_521 }, (_, i) => (i * 131 + (i >> 5)) & 255));
const byId = (id) => Object.values(TREE).flat().find((f) => f.id === id) || (id === "fixture-one-file" ? { size: 5_000_000 } : id === "fxk-1" ? { size: 400_000 } : null);
export function bytesOf(id, from, to) {
  const shift = ([...id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 7) + net.salt * 977) % PATTERN.length;
  const out = Buffer.alloc(to - from);
  for (let at = 0; at < out.length;) at += PATTERN.copy(out, at, (from + at + shift) % PATTERN.length);
  return out;
}

async function send(response, id, at, stop) {
  if (at >= stop || response.destroyed) return;
  const to = Math.min(stop, at + 65_536);
  response.write(bytesOf(id, at, to));
  await new Promise((done) => setTimeout(done, net.slow || 0));
  return send(response, id, to, stop);
}

export async function getBytes(request, response, id) {
  const size = byId(id)?.size;
  if (!size) return response.writeHead(404).end();
  const mode = net.left > 0 ? net.mode : "ok";
  net.left--;
  const etag = `"${id}-${net.salt}"`;
  const held = request.headers["if-range"];
  const whole = mode === "whole" || (held && held !== etag);
  const from = whole ? 0 : Number(/^bytes=(\d+)-$/.exec(request.headers.range || "")?.[1] || 0);
  net.log.push([id, from, mode]);
  if (mode === "off") return response.destroy();
  if (mode === "401") return response.writeHead(401, { "content-type": "application/json" }).end('{"error":"admin only"}');
  const range = !whole && request.headers.range;
  response.writeHead(range ? 206 : 200, { etag, "content-length": size - from, "content-type": "application/octet-stream", "content-disposition": "attachment", ...(range && { "content-range": `bytes ${from}-${size - 1}/${size}` }) });
  const half = mode === "cut" || mode === "hang";
  await send(response, id, from, half ? from + Math.floor((size - from) / 2) : size);
  if (mode === "cut") return response.destroy();
  if (mode !== "hang") response.end();
}

// Copies to Drive: what is where, by the ID of the original. slowcopy=<n> refuses that many, full=1 all.
const copies = new Map();
const refuse = { slow: 0, full: false };
export function postFixture(what, body) {
  const into = copies.get(body.in) || copies.set(body.in, new Map()).get(body.in);
  if (what === "folder") {
    if (!into.has(body.src)) into.set(body.src, `copy-${body.src}`);
    return { id: into.get(body.src) };
  }
  const there = body.files.filter((f) => into.get(f.id) === f.rev).map((f) => f.id);
  const failed = [];
  for (const f of body.files.filter((one) => !there.includes(one.id))) {
    if (f.name === "DJI_003.MP4") failed.push({ id: f.id, why: "owner" });
    else if (refuse.full) failed.push({ id: f.id, why: "full" });
    else if (refuse.slow-- > 0) failed.push({ id: f.id, why: "slow" });
    else into.set(f.id, f.rev);
  }
  return { wait: 60, done: body.files.filter((f) => !there.includes(f.id) && into.has(f.id)).map((f) => f.id), there, failed };
}

export function getFixture(what, params) {
  if (what === "copies") {
    if (params.has("slow")) Object.assign(refuse, { slow: Number(params.get("slow")), full: params.has("full") });
    return { copies: [...copies].map(([id, m]) => [id, [...m.keys()]]) };
  }
  if (what === "net") return Object.assign(net, { mode: params.get("mode") || "ok", left: Number(params.get("n")) || 0, slow: Number(params.get("slow")) || 0, salt: Number(params.get("salt")) || 0, log: params.has("keep") ? net.log : [] }) && {};
  if (what === "log") return { log: net.log };
  const id = params.get("id");
  if (what === "open") {
    if (id === "fixture-one-file") return { item: file(id, "Final cut.mp4", 5_000_000) };
    if (id === "fixture-unreadable") return { item: { id, name: "Not today", ...FOLDER } };
    return id === SHOOT ? { item: { id, name: "Wedding, day 2", ...FOLDER } } : { status: 404, error: "Google Drive does not show this folder", code: "access" };
  }
  if (id === "fixture-unreadable") return { status: 502, error: "Google Drive did not answer", code: "drive" };
  if (id === "fx-broken") return broken++ % 5 < 4 ? { status: 502, error: "Google Drive did not answer", code: "drive" } : { items: [file("fxk-1", "making of.mov", 400_000)], next: "" };
  const at = Number(params.get("cursor")) || 0;
  const all = TREE[id] || [];
  return { wait: 250, items: all.slice(at, at + 200).map((f) => (f.md5 && net.salt ? { ...f, md5: `${f.md5}-${net.salt}` } : f)), next: at + 200 < all.length ? String(at + 200) : "" };
}
