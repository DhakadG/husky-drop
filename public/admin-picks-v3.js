import { api } from "./admin-api-v3.js";
import { $, draw, h, i3 } from "./admin-dom-v3.js";
import { face } from "./admin-faces-v3.js";
import { picture } from "./admin-shares-v3.js";
import { toast } from "./v3-feedback.js";

// The Picks tab of a share: what each guest marked as a favourite.

const ZIP_MAX = 1000; // files in one ZIP
let of = "";
let data = null; // { indexed, guests }
let failed = false;

const many = (n) => `${n.toLocaleString()} favourite${n === 1 ? "" : "s"}`;

async function savePicks(name, files) {
  const { url } = await api("/api/library/zip", "POST", { name, files });
  const a = h("a", "");
  Object.assign(a, { href: url, download: "" });
  document.body.append(a);
  a.click();
  a.remove();
}

async function download(button, { name, files }) {
  button.disabled = true;
  const parts = Array.from({ length: Math.ceil(files.length / ZIP_MAX) }, (_, i) => files.slice(i * ZIP_MAX, (i + 1) * ZIP_MAX));
  try {
    await Promise.all(parts.map((part, i) => savePicks(parts.length > 1 ? `${name} picks ${i + 1}` : `${name} picks`, part)));
    toast("The download has started");
  } catch {
    toast("Couldn’t start the download. Try again.", { kind: "error" });
  }
  button.disabled = false;
}

function guest(g) {
  const button = h("button", "c-button is-secondary is-s", i3("download"), "Download picks");
  button.type = "button";
  button.setAttribute("aria-label", `Download the picks of ${g.name}`);
  button.addEventListener("click", () => download(button, g).catch(console.error));
  return h("li", "a3-pick",
    h("div", "a3-pick-head", face(g.name, g.email), h("span", "a3-who", h("b", "t-label", g.name), h("span", "t-caption", [many(g.files.length), g.email].filter(Boolean).join(" · "))), button),
    h("div", "a3-pick-row", ...g.covers.map((src) => h("span", "a3-pick-photo", picture(src), h("span", "a3-pick-heart", i3("heart"))))));
}

function empty(share) {
  const say = (icon, title, body) => [h("div", "a3-first", h("span", "a3-first-icon", i3(icon)), h("h2", "t-heading", title), h("p", "t-body-small", body))];
  if (failed) return say("alert", "Couldn’t load the picks", "Reload the page to try again.");
  if (!data.indexed) return say("hourglass", "Reading the folder", "The picks show up here when it is done.");
  if (share.mode === "redirect") return say("drive", "This share opens Google Drive", "Guests go straight to the folder, so they can’t pick favourites.");
  if (!share.likes) return say("heart", "Favourites are off", "Turn on Likes and favourites in Settings to let guests pick photos.");
  return say("heart", "No picks yet", "When a guest taps the heart on a photo, it shows up here.");
}

export async function loadPicks(slug) {
  of = slug;
  data = null;
  failed = false;
  const found = await api(`/api/admin/shares/${encodeURIComponent(slug)}/picks`).catch(() => null);
  if (of !== slug) return; // moved on to another share meanwhile
  failed = !found;
  data = found || { indexed: true, guests: [] };
}

export function renderPicks(share) {
  const n = data?.guests.length || 0;
  $("tab-picks").textContent = n ? `Picks · ${n.toLocaleString()} guest${n === 1 ? "" : "s"}` : "Picks";
  if (!data) return $("panel-picks").replaceChildren();
  draw($("panel-picks"), [of, data, failed, share.mode, share.likes], () => (n ? [h("ul", "a3-picks", ...data.guests.map(guest))] : empty(share)));
}
