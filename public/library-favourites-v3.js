// The owner's favourites: the heart in the viewer, the action on a selection, and undo.
import { api } from "./admin-api-v3.js";
import { h, i3 } from "./admin-dom-v3.js";
import { filesOf } from "./library-data-v3.js";
import { favs, setFavs } from "./library-index-v3.js";
import { toast } from "./v3-feedback.js";

export const areFavs = (files) => files.length > 0 && files.every((f) => favs.has(f.id));
const saveFavs = async (body) => setFavs((await api("/api/library/favourites", "POST", body)).files);
const stay = (error) => toast(`The favourites stay as they were: ${error.message}.`, { kind: "error" });

export async function favourite(files, yes, onDone = () => {}) {
  // Only what changes, so that undo leaves the earlier favourites alone.
  const ids = filesOf(files).map((f) => f.id).filter((id) => favs.has(id) !== yes);
  try {
    if (ids.length) await saveFavs(yes ? { add: ids } : { remove: ids });
    onDone();
    const undo = () => saveFavs(yes ? { remove: ids } : { add: ids }).catch(stay);
    toast(yes ? "Added to favourites" : "Removed from favourites", { kind: "info", action: "Undo", onAction: undo });
  } catch (error) {
    stay(error);
  }
}

// The heart in the viewer's bar. `file` says which photo is on screen.
export function favButton(file) {
  const button = Object.assign(h("button", "vw3-icon b3-heart", i3("heart")), { type: "button", title: "Favourite" });
  button.setAttribute("aria-label", "Favourite");
  button.addEventListener("click", async (event) => {
    event.stopPropagation();
    const f = file();
    const yes = !favs.has(f.id);
    button.disabled = true;
    try {
      await saveFavs({ [yes ? "add" : "remove"]: filesOf([f]).map((one) => one.id) });
    } catch (error) {
      stay(error);
    }
    button.disabled = false;
    paintFav(button, file());
  });
  return button;
}
export const paintFav = (button, f) => button.setAttribute("aria-pressed", String(favs.has(f.id)));
