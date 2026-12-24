import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { showQr } from "./admin-qr-v3.js";
import { confirmDialog, toast } from "./v3-feedback.js";
import { copyLink } from "./v3-inputs.js";

// What the owner can do to a drop or a share, for the lists, the bulk bar and the detail pages.

export const DROP = { word: "drop", base: "/api/admin/links", rows: "links", path: "/d/" };
export const SHARE = { word: "share", base: "/api/admin/shares", rows: "shares", path: "/s/" };
const count = (n, kind) => (n === 1 ? kind.word : `${n} ${kind.word}s`);
export const linkUrl = (slug, kind = DROP) => `${location.origin}${kind.path}${encodeURIComponent(slug)}`;

export function copyBox(url) {
  const button = h("button", "c-copy-link__btn", i3("copy", "c-copy-link__ico-copy"), i3("check", "c-copy-link__ico-check"), h("span", "c-copy-link__label t-control", "Copy"));
  button.type = "button";
  button.dataset.k = "copy";
  copyLink(button, url);
  return h("div", "c-copy-link", i3("link"), h("span", "c-copy-link__url t-body-small", url.replace(/^https?:\/\//, "")), button);
}

// New share, with the folder of this drop filled in.
export const shareOf = (slug) => `/admin/create/share?ui=3#drop:${encodeURIComponent(slug)}`;

// The small facts under a name in a list.
export const noteLine = (notes) => h("span", "a3-notes t-caption", ...notes.map(([icon, text]) => h("span", `a3-note${icon === "alert" ? " is-bad" : ""}`, i3(icon), text)));

// The share sheet of the phone or computer, where there is one.
export const canShare = () => !!navigator.share;
export const systemShare = (link, kind = DROP) => navigator.share({ title: link.label, url: linkUrl(link.slug, kind) }).catch((error) => {
  if (error.name !== "AbortError") toast("Couldn’t open the share menu. Copy the link instead.", { kind: "error" }); // closing it is not an error
});

export function ask({ title, body, ok }) {
  const dialog = $("ask");
  $("ask-title").textContent = title;
  $("ask-body").textContent = body;
  $("ask-ok").textContent = ok;
  return confirmDialog(dialog);
}

export async function copy(slug, kind = DROP) {
  try {
    await navigator.clipboard.writeText(linkUrl(slug, kind));
    toast("Link copied");
  } catch {
    toast("Couldn’t copy the link. Open the page and copy it there.", { kind: "error" });
  }
}

// The answer to a change to a share leaves its index state and the visits of the last minutes out.
export const merge = (old, saved) => (saved.index === null ? { ...saved, index: old.index, stats: old.stats } : saved);

async function patch(state, links, body, kind) {
  const ok = [];
  for (const link of links) {
    try {
      const saved = await api(`${kind.base}/${encodeURIComponent(link.slug)}`, "PATCH", body);
      Object.assign(state.overview[kind.rows].find((l) => l.slug === link.slug) || link, merge(link, saved)); // a poll may have replaced the row
      ok.push(link);
    } catch (error) {
      console.warn("link change failed", link.slug, error.message);
    }
  }
  return ok;
}

const MOST = 100; // what deleteLinks takes

// Drops go in one call: see deleteLinks on the server. Shares go one at a time.
async function drop(state, links, kind) {
  const slugs = links.map((l) => l.slug);
  const call = kind === SHARE ? api(`${kind.base}/${encodeURIComponent(slugs[0])}`, "DELETE").then(() => ({ deleted: slugs })) : api(kind.base, "DELETE", { slugs });
  const { deleted = [] } = await call.catch((error) => {
    console.warn("delete failed", error.message);
    return {};
  });
  state.overview[kind.rows] = state.overview[kind.rows].filter((l) => !deleted.includes(l.slug));
  return links.filter((l) => deleted.includes(l.slug));
}

function report(ok, all, verb, undo, kind) {
  if (ok.length < all.length) toast(`Couldn’t change ${all.length === 1 ? all[0].label : `${all.length - ok.length} of ${count(all.length, kind)}`}. Try again.`, { kind: "error" });
  if (!ok.length) return;
  toast(`${ok.length === 1 ? ok[0].label : count(ok.length, kind)} ${verb}`, undo ? { kind: "undo", onAction: undo } : {});
}

// `redraw` runs after every change, so the list and the detail page both follow.
export function actions(state, redraw, kind = DROP) {
  const change = async (links, body, verb, back) => {
    const ok = await patch(state, links, body, kind);
    redraw();
    report(ok, links, verb, back && (() => {
      const left = ok.filter((l) => state.overview[kind.rows].some((x) => x.slug === l.slug)); // deleted since
      if (left.length) change(left, back, "changed back").catch(() => {});
    }), kind);
  };
  return {
    kind,
    // Pausing an already paused drop would overwrite why it was paused.
    pause: (links) => {
      const open = links.filter((l) => !l.disabled);
      if (!open.length) return toast("Those drops are already paused.", { kind: "info" });
      return change(open, { disabled: true }, "paused", { disabled: false });
    },
    close: (link) => change([link], { closeNow: true }, "is closed", { expiresAt: link.expiresAt || null }),
    resume: (links) => change(links, { disabled: false }, "is open again"),
    archive: (links) => {
      const rest = links.filter((l) => !l.archived);
      if (!rest.length) return toast("Those drops are already archived.", { kind: "info" });
      return change(rest, { archived: true }, "archived", { archived: false });
    },
    unarchive: (links) => change(links, { archived: false }, "taken out of the archive"),
    remove: async (links) => {
      if (links.length > MOST) {
        toast(`Delete at most ${MOST} at a time.`, { kind: "error" });
        return false;
      }
      const one = links.length === 1;
      const sure = await ask({
        title: one ? `Delete “${links[0].label}”?` : `Delete ${count(links.length, kind)}?`,
        body: `${one ? "The link stops" : "The links stop"} working right away. Files in Drive are not touched. This can’t be undone.`,
        ok: `Delete ${count(links.length, kind)}`,
      });
      if (!sure) return false;
      const ok = await drop(state, links, kind);
      redraw();
      report(ok, links, "deleted", null, kind);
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
  menu.style.transformOrigin = at.bottom + 4 + height > innerHeight ? "bottom right" : "top right";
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
  ["copy", "Copy link", () => copy(link.slug, act.kind)],
  canShare() && ["share", "Send link", () => systemShare(link, act.kind)],
  ["qr", "Show QR code", () => showQr(link, act.kind)],
  link.folderId && ["drive", "Open in Drive", `https://drive.google.com/drive/folders/${encodeURIComponent(link.folderId)}`],
  act.kind === DROP && ["images", "Share this folder", shareOf(link.slug)],
  ["activity", "View activity", `/admin/people?ui=3#${act.kind.word}:${encodeURIComponent(link.slug)}`],
  ...(extra.middle || []),
  !link.archived && link.state !== "expired" && (link.disabled ? ["play", "Resume", () => act.resume([link])] : ["pause", "Pause", () => act.pause([link])]),
  link.state === "active" && ["lock", "Close now", () => act.close(link)],
  link.archived ? ["inbox", "Unarchive", () => act.unarchive([link])] : ["archive", "Archive", () => act.archive([link])],
  ["trash", "Delete", extra.remove || (() => act.remove([link])), "is-destructive"],
];

export function saveCsv(name, text) {
  const a = Object.assign(h("a"), { href: URL.createObjectURL(new Blob([text], { type: "text/csv" })), download: `arukura-${name}-${new Date().toISOString().slice(0, 10)}.csv` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}
