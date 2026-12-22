import { linkUrl, showQr } from "./admin-actions-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { dropDraft, mountForm } from "./admin-form-v3.js";
import { copyLink } from "./v3-inputs.js";

// New drop (/admin/create?ui=3): the form, then the link to send.

function copyBox(path) {
  const button = h("button", "c-copy-link__btn", i3("copy", "c-copy-link__ico-copy"), i3("check", "c-copy-link__ico-check"), h("span", "c-copy-link__label t-control", "Copy"));
  button.type = "button";
  const url = new URL(path, location.origin).href;
  copyLink(button, url);
  return h("div", "c-copy-link", i3("link"), h("span", "c-copy-link__url t-body-small", url.replace(/^https?:\/\//, "")), button);
}

function made(answer, v) {
  const label = v.label.trim();
  const qr = h("button", "c-button is-secondary", i3("qr"), "Show QR code");
  qr.type = "button";
  qr.addEventListener("click", () => showQr(answer.slug, label));
  const open = h("a", "c-button is-primary", i3("external"), "Open drop");
  open.href = `/admin/links/${encodeURIComponent(answer.slug)}?ui=3`;
  const extra = [];
  if (answer.share) extra.push(h("div", "a3-made-share", h("p", "t-label", "Gallery link for the same folder"), copyBox(answer.share.url)));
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
