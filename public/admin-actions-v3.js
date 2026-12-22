import { api } from "./admin-api-v3.js";
import { $, h, i3, s } from "./admin-dom-v3.js";
import { confirmDialog, toast } from "./v3-feedback.js";

// What the owner can do to a link, shared by the list, its bulk bar and the detail page.

const base = "/api/admin/links";
const count = (n) => (n === 1 ? "drop" : `${n} drops`);
export const linkUrl = (slug) => `${location.origin}/d/${encodeURIComponent(slug)}`;

export function ask({ title, body, ok }) {
  const dialog = $("ask");
  $("ask-title").textContent = title;
  $("ask-body").textContent = body;
  $("ask-ok").textContent = ok;
  return confirmDialog(dialog);
}

export async function copy(slug) {
  try {
    await navigator.clipboard.writeText(linkUrl(slug));
    toast("Link copied");
  } catch {
    toast("Couldn’t copy the link. Open the drop and copy it there.", { kind: "error" });
  }
}

export function showQr(slug, label) {
  const q = qrcode(0, "M");
  q.addData(linkUrl(slug));
  q.make();
  const n = q.getModuleCount();
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  const svg = s("svg", { xmlns: "http://www.w3.org/2000/svg", viewBox: `-3 -3 ${n + 6} ${n + 6}`, role: "img", "aria-label": `QR code for ${label}`, "shape-rendering": "crispEdges" }, s("path", { d: `M-3 -3h${n + 6}v${n + 6}h-${n + 6}z`, fill: "#fff" }), s("path", { d, fill: "#000" }));
  $("qr-title").textContent = label;
  $("qr-code").replaceChildren(svg);
  const file = $("qr-save");
  file.href = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(svg))}`;
  file.download = `${slug}-qr.svg`;
  $("qr").showModal();
}

async function patch(state, links, body) {
  const ok = [];
  for (const link of links) {
    try {
      const saved = await api(`${base}/${encodeURIComponent(link.slug)}`, "PATCH", body);
      Object.assign(state.overview.links.find((l) => l.slug === link.slug) || link, saved); // a poll may have replaced the row
      ok.push(link);
    } catch (error) {
      console.warn("link change failed", link.slug, error.message);
    }
  }
  return ok;
}

// One call for all of them: see deleteLinks on the server.
async function drop(state, links) {
  const { deleted = [] } = await api(base, "DELETE", { slugs: links.map((l) => l.slug) }).catch((error) => {
    console.warn("delete failed", error.message);
    return {};
  });
  state.overview.links = state.overview.links.filter((l) => !deleted.includes(l.slug));
  return links.filter((l) => deleted.includes(l.slug));
}

function report(ok, all, verb, undo) {
  if (ok.length < all.length) toast(`Couldn’t change ${all.length === 1 ? all[0].label : `${all.length - ok.length} of ${count(all.length)}`}. Try again.`, { kind: "error" });
  if (!ok.length) return;
  toast(`${ok.length === 1 ? ok[0].label : count(ok.length)} ${verb}`, undo ? { kind: "undo", onAction: undo } : {});
}

// `redraw` runs after every change, so the list and the detail page both follow.
export function actions(state, redraw) {
  const change = async (links, body, verb, back) => {
    const ok = await patch(state, links, body);
    redraw();
    report(ok, links, verb, back && (() => {
      const left = ok.filter((l) => state.overview.links.some((x) => x.slug === l.slug)); // deleted since
      if (left.length) change(left, back, "changed back").catch(() => {});
    }));
  };
  return {
    // Pausing an already paused drop would overwrite why it was paused.
    pause: (links) => {
      const open = links.filter((l) => !l.disabled);
      if (!open.length) return toast("Those drops are already paused.");
      return change(open, { disabled: true }, "paused", { disabled: false });
    },
    resume: (links) => change(links, { disabled: false }, "is open again"),
    archive: (links) => {
      const rest = links.filter((l) => !l.archived);
      if (!rest.length) return toast("Those drops are already archived.");
      return change(rest, { archived: true }, "archived", { archived: false });
    },
    unarchive: (links) => change(links, { archived: false }, "taken out of the archive"),
    remove: async (links) => {
      const one = links.length === 1;
      const sure = await ask({
        title: one ? `Delete “${links[0].label}”?` : `Delete ${count(links.length)}?`,
        body: `${one ? "The link stops" : "The links stop"} working right away. Files already in Drive are not touched. This can’t be undone.`,
        ok: one ? "Delete drop" : `Delete ${count(links.length)}`,
      });
      if (!sure) return false;
      const ok = await drop(state, links);
      redraw();
      report(ok, links, "deleted");
      return ok.length > 0;
    },
  };
}

// ---- The one menu all rows share ----

// Call from the button's click: the browser opens the popover right after, and
// closes it on a second click or Escape and gives the focus back.
export function fillMenu(button, items) {
  const menu = $("row-menu");
  menu.replaceChildren(...items.filter(Boolean).map(([icon, text, run, cls = ""]) => {
    const el = h(typeof run === "string" ? "a" : "button", `c-menu__item ${cls}`.trim(), i3(icon), text);
    if (typeof run === "string") {
      el.href = run;
      if (run.startsWith("http")) Object.assign(el, { target: "_blank", rel: "noopener" });
    } else {
      el.type = "button";
      el.addEventListener("click", () => {
        menu.hidePopover();
        run();
      });
    }
    return el;
  }));
  const at = button.getBoundingClientRect();
  const height = menu.childElementCount * 36 + 14;
  menu.style.left = `${Math.max(8, at.right - 220)}px`;
  menu.style.top = `${at.bottom + 4 + height > innerHeight ? Math.max(8, at.top - 4 - height) : at.bottom + 4}px`;
}

export function moreButton(label, items) {
  const button = h("button", "c-icon-button a3-more", i3("more"));
  button.type = "button";
  button.setAttribute("aria-label", label);
  button.popoverTargetElement = $("row-menu");
  button.addEventListener("click", () => fillMenu(button, items()));
  return button;
}

export const linkItems = (link, act, extra = {}) => [
  ...(extra.first || []),
  ["copy", "Copy link", () => copy(link.slug)],
  ["qr", "Show QR code", () => showQr(link.slug, link.label)],
  link.folderId && ["drive", "Open in Drive", `https://drive.google.com/drive/folders/${encodeURIComponent(link.folderId)}`],
  ...(extra.middle || []),
  !link.archived && (link.disabled ? ["play", "Resume", () => act.resume([link])] : ["pause", "Pause", () => act.pause([link])]),
  link.archived ? ["inbox", "Unarchive", () => act.unarchive([link])] : ["archive", "Archive", () => act.archive([link])],
  ["trash", "Delete", extra.remove || (() => act.remove([link])), "is-destructive"],
];
