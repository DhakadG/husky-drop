import { SHARE, copyBox, linkUrl, showQr } from "./admin-actions-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { dropDraft, mountForm } from "./admin-form-v3.js";

// New drop (/admin/create?ui=3): the form, then the link to send.

function made(answer, v) {
  const label = v.label.trim();
  const qr = h("button", "c-button is-secondary", i3("qr"), "Show QR code");
  qr.type = "button";
  qr.addEventListener("click", () => showQr(answer.slug, label));
  const open = h("a", "c-button is-primary", i3("external"), "Open drop");
  open.href = `/admin/links/${encodeURIComponent(answer.slug)}?ui=3`;
  const extra = [];
  if (answer.share) extra.push(h("div", "a3-made-share", h("p", "t-label", "Gallery link for the same folder"), copyBox(linkUrl(answer.share.slug, SHARE))));
  if (answer.shareError) extra.push(h("div", "c-notice is-warn", i3("alert", "c-notice__icon"), h("span", "c-notice__text", `The drop works, but the gallery link was not made: ${answer.shareError}`)));
  $("made").replaceChildren(h("span", "a3-first-icon is-ok", i3("check")), h("h2", "t-heading", `${label} is ready`),
    h("p", "t-body-small", `Send this link to your guests. Files land in the Drive folder “${v.folderName || label}”.`), copyBox(linkUrl(answer.slug)), h("div", "a3-made-acts", qr, open), ...extra);
}

function step(done) {
  $("create-title").textContent = done ? "Drop created" : "New drop";
  $("create-acts").hidden = $("create-slot").hidden = done;
  $("made").hidden = !done;
}

export function openCreate(owner, added) {
  step(false);
  mountForm($("create-slot"), { owner, saved: (answer, v) => {
    made(answer, v);
    step(true);
    scrollTo(0, 0);
    $("create-title").focus({ preventScroll: true });
    added();
  } });
}

$("create-cancel").addEventListener("click", dropDraft);
