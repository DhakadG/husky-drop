// The Refresh button: asks Drive what changed, loads the open folder again and says
// what came of it. A read of the whole Drive is the slow second choice.
import { $, h, i3 } from "./admin-dom-v3.js";
import { button } from "./library-found-v3.js";
import { checkDrive, index, openIndex, readDrive } from "./library-index-v3.js";
import { refreshLine } from "./library-search-data-v3.js";

const box = $("refresh-menu");
let busy = false;

function act(icon, name, text, run) {
  const b = button("c-menu__item b3-refresh-act", run, i3(icon), h("span", "", h("span", "t-label", name), h("span", "t-caption", text)));
  b.disabled = busy || index.state === "reading";
  return b;
}

export function paintRefresh() {
  const { status, state, checked } = index;
  const spin = busy || state === "reading";
  const [icon, title, text, tone = ""] = refreshLine(index, busy, navigator.onLine);
  $("refresh").classList.toggle("is-busy", spin);
  $("refresh").classList.toggle("is-warn", !spin && !!checked.error);
  $("refresh").setAttribute("aria-label", !spin && checked.error ? "Refresh. The last check of Google Drive failed" : "Refresh from Google Drive");
  if (!box.matches(":popover-open")) return;
  $("refresh-say").className = tone && `is-${tone}`;
  $("refresh-say").replaceChildren(i3(icon, spin && icon === "refresh" ? "ico-spin" : ""), h("span", "", h("span", "t-label", title), h("span", "t-caption", text)));
  const see = Object.assign(h("a", "c-menu__item", i3("activity"), h("span", "", "See what changed")), { href: "/library/changes" });
  see.dataset.go = "";
  const whole = status.next ? ["Finish reading Drive", "Goes on where it stopped"] : ["Read the whole Drive again", "Takes about 10 minutes. Only when something is still missing."];
  $("refresh-acts").replaceChildren(...(checked.news && !spin ? [see] : []), ...(checked.error && !spin ? [act("retry", "Try again", "Ask Google Drive once more", refresh)] : []), act("drive", ...whole, readDrive));
}

let folderAgain = async () => {};
async function refresh() {
  if (busy) return;
  busy = true;
  paintRefresh();
  await openIndex(); // when even the first answer failed
  const [error] = await Promise.all([folderAgain().then(() => null, (e) => e), index.state === "reading" ? null : checkDrive("?now=1")]);
  if (error) index.checked = { at: error.seen, error, news: "" };
  busy = false;
  paintRefresh();
}

export function startRefresh(again) {
  folderAgain = again;
  box.addEventListener("toggle", () => box.matches(":popover-open") && (index.state === "reading" ? paintRefresh() : refresh()));
  box.addEventListener("click", (event) => event.target.closest("a") && box.hidePopover());
  paintRefresh();
}
