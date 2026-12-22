import { ask } from "./admin-actions-v3.js";
import { api } from "./admin-api-v3.js";
import { blockPerson } from "./admin-block-v3.js";
import { ago } from "./admin-data-v3.js";
import { $, draw, h, i3 } from "./admin-dom-v3.js";
import { face } from "./admin-faces-v3.js";
import { picture } from "./admin-shares-v3.js";
import { toast } from "./v3-feedback.js";

// The Comments tab of a share: read, hide, delete, and block who wrote spam.

let of = "";
let list = null; // null while loading
let failed = false;
let redraw = () => {};

export async function loadComments(slug, again) {
  if (of !== slug) list = null;
  of = slug;
  redraw = again;
  const found = await api(`/api/admin/shares/${encodeURIComponent(slug)}/comments`).catch(() => null);
  if (of !== slug) return; // moved on to another share meanwhile
  failed = !found;
  list = found?.comments || list || [];
}

async function moderate(comment, what, done) {
  const slug = of;
  try {
    await api(`/api/admin/shares/${encodeURIComponent(slug)}/comments`, "POST", { id: comment.id, do: what });
    toast(done);
  } catch {
    toast("Couldn’t save that. Try again.", { kind: "error" });
  }
  if (of !== slug) return;
  await loadComments(slug, redraw);
  redraw();
}

async function erase(comment) {
  if (await ask({ title: "Delete this comment?", body: `“${comment.text}” by ${comment.name} is gone for good. Hide it instead to keep it for yourself.`, ok: "Delete" })) await moderate(comment, "delete", "Comment deleted");
}

async function block({ name, who }) {
  const person = { key: who.email ? `email:${who.email}` : `device:${who.did}`, names: [name], emails: who.email ? [who.email] : [] };
  const found = await api(`/api/admin/people/${encodeURIComponent(person.key)}`).catch(() => null);
  if (!found) return toast("Couldn’t check which devices they use. Try again.", { kind: "error" });
  // The visitor log can miss the device that wrote this.
  await blockPerson(person, () => {}, { ...found, events: [...(found.events || []), { d: who.did, p: who.fp }] });
}

function act(icon, label, comment, action, kind = "is-secondary") {
  const button = h("button", `c-button ${kind} is-s`, i3(icon), label);
  button.type = "button";
  button.setAttribute("aria-label", `${label} the comment by ${comment.name}`);
  button.addEventListener("click", () => {
    button.disabled = true;
    action().catch(console.error).finally(() => (button.disabled = false));
  });
  return button;
}

function row(c) {
  const from = [c.name, c.who.email, c.flag && c.loc?.split(",")[0], c.fileName ? `on ${c.fileName.replace(/\.\w{2,5}$/, "")}` : "", ago(c.at)].filter(Boolean).join(" · ");
  return h("li", `a3-comment${c.flag ? " is-flagged" : ""}${c.hidden ? " is-hidden" : ""}`,
    h("span", "a3-comment-photo", c.picture ? picture(c.picture) : i3("image")),
    h("div", "a3-comment-words", ...(c.flag ? [h("span", "a3-comment-flag", i3("alert"), "Flagged: looks like spam (link)")] : []), h("span", "a3-comment-who t-caption", face(c.name, c.who.email, "is-24"), h("span", "", c.hidden ? `Hidden · ${from}` : from)), h("p", "t-body-small", c.text)),
    h("div", "a3-comment-acts",
      c.hidden ? act("eye", "Show", c, () => moderate(c, "show", "Guests see the comment again")) : act("eye-off", "Hide", c, () => moderate(c, "hide", "Comment hidden")),
      act("trash", "Delete", c, () => erase(c)),
      ...(c.flag ? [act("ban", "Block", c, () => block(c), "is-danger")] : [])));
}

function empty(share) {
  const say = (icon, title, body) => [h("div", "a3-first", h("span", "a3-first-icon", i3(icon)), h("h2", "t-heading", title), h("p", "t-body-small", body))];
  if (failed) return say("alert", "Couldn’t load the comments", "Reload the page to try again.");
  if (share.mode === "redirect") return say("drive", "This share opens Google Drive", "Guests go straight to the folder, so they can’t comment.");
  if (!share.comments) return say("message", "Comments are off", "Turn on Comments in Settings to let guests write under photos.");
  return say("message", "No comments yet", "What guests write under a photo shows up here.");
}

export function renderComments(share) {
  const n = list?.length || 0;
  $("tab-comments").textContent = n ? `Comments · ${n.toLocaleString()}` : "Comments";
  if (!list) return $("panel-comments").replaceChildren();
  draw($("panel-comments"), [of, list, failed, share.mode, share.comments], () => (n ? [h("ul", "a3-comments", ...list.map(row))] : empty(share)));
}
