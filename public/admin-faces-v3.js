// The photo guests chose, beside their name everywhere in the admin. One request
// for the whole visit; until it is here, and without a photo, the initials show.
import { api } from "./admin-api-v3.js";
import { h } from "./admin-dom-v3.js";
import { initials } from "./admin-home-v3.js";
import { paintAvatar } from "./owner-photo-v3.js";

let people = null;
let asked = null;

export function face(name, email, cls = "") {
  const el = h("span", `c-avatar ${cls}`.trim());
  el.setAttribute("aria-hidden", "true");
  const paint = () => paintAvatar(el, initials(name), people?.[(email || "").toLowerCase()]?.photo);
  paint();
  if (email && !people) {
    asked ??= api("/api/admin/profiles").then((found) => (people = found.people), () => (asked = null));
    asked.then(paint);
  }
  return el;
}
