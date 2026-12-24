import { SHARE, copyBox, linkUrl, shareOf } from "./admin-actions-v3.js";
import { api } from "./admin-api-v3.js";
import { showQr } from "./admin-qr-v3.js";
import { drawQr } from "./qr-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { dropForm } from "./admin-form-v3.js";
import { shareForm } from "./admin-share-form-v3.js";
import { toast } from "./v3-feedback.js";

// New drop (/admin/create?ui=3) and New share (/admin/create/share?ui=3): the
// form, then the link to send.

const KINDS = {
  drop: { form: dropForm, title: "New drop", done: "Drop created", list: "/admin/links", open: "Open drop", say: (v) => `Send this link to your guests. Files land in the Drive folder “${v.folderName || v.label.trim()}”.` },
  share: { form: shareForm, kind: SHARE, title: "New share", done: "Share created", list: "/admin/shares", open: "Open share", say: (v) => `Send this link to your guests. ${v.drive ? "It opens the folder in Google Drive." : "The gallery fills in while the folder is being read."}` },
};
let now = KINDS.drop;
let opening = 0;

function made(answer, v, of) {
  const label = v.label.trim();
  const { kind } = of;
  const qr = h("button", "c-button is-secondary", i3("qr"), kind === SHARE ? "Print or save" : "Show QR code");
  qr.type = "button";
  qr.addEventListener("click", () => showQr({ slug: answer.slug, label, hasPin: !!v.pin, pin: v.pin, requireAuth: v.access === "google", expiresAt: v.closes ? new Date(`${v.closes}T23:59:59`).getTime() : 0 }, kind));
  const open = h("a", "c-button is-primary", i3("external"), of.open);
  open.href = `${of.list}/${encodeURIComponent(answer.slug)}?ui=3`;
  // Guests need the link next, so it is copied already. A browser may refuse that; the button is there.
  navigator.clipboard?.writeText(linkUrl(answer.slug, kind)).then(() => toast("Link copied"), () => {});
  const another = h("a", "c-button is-ghost", i3("plus"), "Create another");
  another.href = `${kind === SHARE ? "/admin/create/share" : "/admin/create"}?ui=3`;
  const share = kind !== SHARE && !answer.share && h("a", "c-button is-secondary", i3("images"), "Share this folder");
  if (share) share.href = shareOf(answer.slug);
  const extra = [];
  if (answer.share) extra.push(h("div", "a3-made-share", h("p", "t-label", "Gallery link for the same folder"), copyBox(linkUrl(answer.share.slug, SHARE))));
  if (answer.shareError) extra.push(h("div", "c-notice is-warn", i3("alert", "c-notice__icon"), h("span", "c-notice__text", `The drop works, but the gallery link was not made: ${answer.shareError}`)));
  $("made").replaceChildren(h("span", "a3-first-icon is-ok", i3("check")), h("h2", "t-heading", `${label} is ready`),
    h("p", "t-body-small", of.say(v)), copyBox(linkUrl(answer.slug, kind)), ...(kind === SHARE ? [h("div", "a3-made-qr", drawQr(linkUrl(answer.slug, kind), label).svg)] : []), h("div", "a3-made-acts", ...[qr, share, open, another].filter(Boolean)), ...extra);
}

function step(done) {
  $("create-title").textContent = done ? now.done : now.title;
  $("create-acts").hidden = $("create-slot").hidden = done;
  $("made").hidden = !done;
}

// The folder of a drop, for a share of the same photos. It is made now if the drop has none yet.
async function fromDrop(of) {
  const slug = of === "share" && decodeURIComponent(location.hash).match(/^#drop:(.+)$/)?.[1];
  if (!slug) return null;
  try {
    const { folderId, folderName, label } = await api(`/api/admin/links/${encodeURIComponent(slug)}/folder`, "POST");
    return { label: label || folderName, folders: JSON.stringify([{ id: folderId, name: folderName }]) };
  } catch (error) {
    toast(`Couldn’t fill in the drop’s folder: ${error.message}`, { kind: "error" });
    return null;
  }
}

export async function openCreate(of, owner, added) {
  const kind = (now = KINDS[of]);
  const mine = ++opening;
  $("create-back").href = $("create-cancel").href = `${now.list}?ui=3`;
  $("create-back").setAttribute("aria-label", `All ${of}s`);
  $("create-send").setAttribute("form", now.form.id);
  $("create-send-text").textContent = `Create ${of}`;
  step(false);
  $("create-slot").replaceChildren();
  const prefill = await fromDrop(of);
  if (mine !== opening) return; // another page was opened meanwhile
  kind.form.mount($("create-slot"), { owner, prefill, saved: (answer, v) => {
    added();
    // The owner went on to something else while it was being saved.
    if (mine !== opening || $("made").closest("[data-view]").hidden) return toast(`${kind.done}: ${v.label.trim()}`);
    made(answer, v, kind);
    step(true);
    scrollTo(0, 0);
    $("create-title").focus({ preventScroll: true });
  } });
}
// While the folder of a drop is asked for there is no form yet.
export const repaintCreate = () => $("create-slot").firstChild && now.form.repaint();

export const createDone = () => !$("made").hidden;

export const hasDraft = (of) => !!KINDS[of]?.form.hasDraft();
// The form that was left half done, if any.
export const unfinished = () => Object.keys(KINDS).find(hasDraft);

$("create-cancel").addEventListener("click", () => now.form.dropDraft());
