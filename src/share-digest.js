// "Tell viewers about new photos": one e-mail a night for each album with new
// files, to the guests who opened it with their Google account.
//
//   KV  follow:<slug>:<id>  metadata { mail, seen, told, made, site }: last visit, newest file
//                           a mail counted, when the share was made, and the address of this
//                           site. In the metadata, so that one list has everybody.
//       nomail:<id>         this guest wants no more of these, for every album
//
// <id> is keyed with the signing secret. It is the unsubscribe link, so it must not be guessed.
import { cleanText, escapeHtml, json, shareState } from "./util.js";
import { signedId } from "./auth.js";
import { appLog } from "./applog.js";
import { savedSettings } from "./settings.js";
import { getAllShares } from "./share-admin.js";
import { sharedIndex } from "./share-search.js";
import { liveStub } from "./store.js";

const VISIT_MS = 30 * 60_000;
const KEEP_S = 365 * 86400; // a guest who stays away for a year is forgotten
// ponytail: Resend's free plan sends 100 a day and the owner's own mails need some; the rest waits for the next night
const PER_NIGHT = 80;
const PREFIX = "follow:";

// The year counts from the last visit, so a mail does not make it longer.
const keep = (env, key, follower) => env.KV.put(key, "", { metadata: follower, expiration: Math.floor(follower.seen / 1000) + KEEP_S });

// The gates of the album are passed. `viewer` is null when it asks for no Google account.
export async function noteFollower(env, share, viewer, site) {
  if (!viewer || !(await savedSettings(env)).albumMail) return;
  const key = `${PREFIX}${share.slug}:${await signedId(env, `digest:${viewer.email.toLowerCase()}`)}`;
  const { metadata: was } = await env.KV.getWithMetadata(key);
  const now = Date.now();
  const same = was?.made === share.createdAt;
  if (same && now - was.seen < VISIT_MS) return;
  await keep(env, key, { mail: viewer.email, seen: now, told: same ? was.told : now, made: share.createdAt, site });
}

async function everyKey(env, prefix, cursor) {
  const page = await env.KV.list({ prefix, cursor });
  return page.list_complete ? page.keys : [...page.keys, ...(await everyKey(env, prefix, page.cursor))];
}

// Everybody to think of tonight. Who unsubscribed is left out here, before the limit of a night.
async function allFollowers(env) {
  const [rows, stopped] = await Promise.all([everyKey(env, PREFIX), everyKey(env, "nomail:")]);
  const no = new Set(stopped.map(({ name }) => name.slice("nomail:".length)));
  return rows.map(({ name, metadata }) => ({ key: name, slug: name.split(":")[1], id: name.split(":")[2], ...metadata })).filter((f) => !no.has(f.id));
}

const mayHear = async (env, { mail }) => {
  const r = await liveStub(env).fetch("https://live.internal/banned", { method: "POST", body: JSON.stringify({ email: mail.toLowerCase(), did: "", fp: "" }) });
  if (!r.ok) throw new Error(`the list of blocked guests did not answer (${r.status})`); // no answer is not a "no"
  return !(await r.json()).banned;
};

// The guests of one album who have something new, with how much and the newest of it.
async function dueOf(env, share, followers) {
  const index = await sharedIndex(env, share);
  if (!index) return [];
  const times = index.rows.filter((f) => index.shared.has(f.f)).map((f) => f.c);
  return followers.filter((f) => f.made === share.createdAt).map((f) => {
    const fresh = times.filter((at) => at > Math.max(f.seen, f.told));
    return { ...f, share, count: fresh.length, newest: fresh.reduce((a, b) => Math.max(a, b), 0) };
  }).filter((f) => f.count);
}

function mailTo(env, owner, { mail, id, site, share, count }) {
  const stop = `${site}/api/unsubscribe?u=${id}`;
  const link = `${site}/s/${encodeURIComponent(share.slug)}`;
  const label = cleanText(share.label || "a shared album", 120);
  const what = `${count.toLocaleString("en-GB")} new ${count === 1 ? "item" : "items"} in ${label}`;
  const who = owner || "The owner";
  const why = `You get this because you opened this album with your Google account. ${who} sends at most one a day for each album.`;
  return {
    from: env.NOTIFY_FROM,
    to: [mail],
    ...(env.NOTIFY_REPLY_TO && { reply_to: env.NOTIFY_REPLY_TO }),
    subject: what,
    text: `${what}\n\n${who} added them since your last visit.\n${link}\n\n${why}\nStop these e-mails: ${stop}`,
    html: `<!doctype html><html><body style="margin:0;background:#f4f2ee;font-family:'Segoe UI',system-ui,-apple-system,sans-serif;color:#1d1c1a;"><div style="max-width:480px;margin:0 auto;padding:32px 16px;"><p style="margin:0 0 16px;font-size:14px;font-weight:600;color:#12555c;">Arukura</p><div style="background:#ffffff;border-radius:16px;padding:24px;"><h1 style="margin:0 0 8px;font-size:20px;line-height:28px;">${escapeHtml(what)}</h1><p style="margin:0 0 20px;font-size:14px;line-height:20px;">${escapeHtml(who)} added them since your last visit.</p><a href="${escapeHtml(link)}" style="display:inline-block;background:#12555c;color:#ffffff;text-decoration:none;padding:12px 20px;border-radius:12px;font-size:14px;font-weight:600;">Open the album</a></div><p style="margin:16px 0 0;font-size:12px;line-height:18px;color:#5f5c56;">${escapeHtml(why)} <a href="${escapeHtml(stop)}" style="color:#5f5c56;">Stop these e-mails</a></p></div></body></html>`,
    headers: { "List-Unsubscribe": `<${stop}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" },
    tags: [{ name: "category", value: "album-digest" }],
  };
}

// The nightly run.
export async function sendDigests(env, ctx) {
  const settings = await savedSettings(env);
  if (!settings.albumMail || !env.RESEND_API_KEY || !env.NOTIFY_FROM || !env.MEDIA_BUCKET) return { sent: 0 };
  const [followers, shares] = await Promise.all([allFollowers(env), getAllShares(env)]);
  const open = shares.filter((share) => shareState(share) === "active" && share.mode !== "redirect");
  const due = (await Promise.all(open.map((share) => dueOf(env, share, followers.filter((f) => f.slug === share.slug)))))
    .flat().sort((a, b) => a.told - b.told); // who waits longest comes first
  const allowed = await Promise.all(due.slice(0, PER_NIGHT).map((f) => mayHear(env, f)));
  const list = due.filter((f, i) => allowed[i]);
  // A blocked guest would stay first in line for ever. An allowed visit remembers them again.
  await Promise.all(due.filter((f, i) => allowed[i] === false).map((f) => env.KV.delete(f.key)));
  if (!list.length) return { sent: 0 };
  const r = await fetch("https://api.resend.com/emails/batch", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json", "idempotency-key": `album-digest/${new Date().toISOString().slice(0, 10)}` },
    body: JSON.stringify(list.map((f) => mailTo(env, settings.name, f))),
  });
  if (!r.ok) {
    appLog(env, ctx, { level: "warn", area: "email", message: `The album e-mails were not sent (${r.status}). The next night tries again.`, detail: (await r.text()).slice(0, 300) });
    return { sent: 0 };
  }
  // The newest file and not the time: a file that the index finds later is still told.
  await Promise.all(list.map(({ key, mail, seen, made, site, newest }) => keep(env, key, { mail, seen, told: newest, made, site })));
  appLog(env, ctx, { area: "email", message: `Told ${list.length} guest${list.length === 1 ? "" : "s"} about new files${due.length > PER_NIGHT ? `; ${due.length - PER_NIGHT} wait for the next night` : ""}` });
  return { sent: list.length };
}

// POST /api/unsubscribe?u=<id>, from the page or straight from a mail program. `on=1` takes it back.
export async function unsubscribe(env, url) {
  const id = url.searchParams.get("u") || "";
  if (!/^[\w-]{32}$/.test(id)) return json({ error: "this link is not complete" }, 400);
  if (url.searchParams.get("on") === "1") await env.KV.delete(`nomail:${id}`);
  else await env.KV.put(`nomail:${id}`, "1");
  return json({ ok: true });
}

// Everything but "no more of these": who asked for quiet must not hear from us again after the next visit.
export async function dropFollower(env, email) {
  const theirs = (await everyKey(env, PREFIX)).filter(({ metadata }) => metadata?.mail?.toLowerCase() === email);
  await Promise.all(theirs.map(({ name }) => env.KV.delete(name)));
}
