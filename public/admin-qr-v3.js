import { DROP, canShare, copyBox, linkUrl, systemShare } from "./admin-actions-v3.js";
import { posterText } from "./admin-data-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { drawQr } from "./qr-v3.js";

// The QR code of a drop or a share: on screen, as a PNG and on an A4 poster.

function printPoster(link, kind, svg) {
  const url = linkUrl(link.slug, kind);
  const t = posterText({ ...link, pin: $("qr-pin").value }, kind.word, $("rail-name").textContent);
  $("poster").replaceChildren(
    h("p", "a3-poster-brand", h("span", "d3-mark"), "Arukura"), h("h1", "", t.title), h("h2", "", link.label), svg.cloneNode(true),
    h("p", "a3-poster-how", t.how), ...(t.pin ? [h("p", "a3-poster-pin", t.pin)] : []),
    h("p", "a3-poster-url", [url.replace(/^https?:\/\//, ""), t.until].filter(Boolean).join(" · ")),
  );
  window.print();
}
window.addEventListener("afterprint", () => $("poster").replaceChildren());

// `link.pin` is there only right after the link was made: later the server has a hash, not the PIN.
export function showQr(link, kind = DROP) {
  const url = linkUrl(link.slug, kind);
  const { svg, png } = drawQr(url, link.label);
  $("qr-title").textContent = link.label;
  $("qr-code").replaceChildren(svg);
  const open = Object.assign(h("a", "c-button is-secondary", i3("external"), "Open"), { href: url, target: "_blank", rel: "noopener" });
  const send = h("button", "c-button is-secondary", i3("share"), "Send");
  send.type = "button";
  send.addEventListener("click", () => systemShare(link, kind));
  $("qr-link").replaceChildren(copyBox(url), open, ...(canShare() ? [send] : []));
  $("qr-pin-row").hidden = !link.hasPin;
  $("qr-pin").value = link.pin || "";
  Object.assign($("qr-save"), { href: png, download: `${link.slug}-qr.png` });
  Object.assign($("qr-svg"), { href: `data:image/svg+xml,${encodeURIComponent(svg.outerHTML)}`, download: `${link.slug}-qr.svg` });
  $("qr-print").onclick = () => printPoster(link, kind, svg);
  $("qr").showModal();
}
