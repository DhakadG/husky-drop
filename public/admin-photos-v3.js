// Settings: the connection to Google Photos (src/photos-auth.js).
import { ask } from "./admin-actions-v3.js";
import { api } from "./admin-api-v3.js";
import { $, draw, h, i3 } from "./admin-dom-v3.js";
import { toast } from "./v3-feedback.js";

const box = $("settings-photos");
let status = null; // the answer of the server, or { failed }
let asked = 0; // only the newest question counts

// What Google sent the owner back with. Only these words are ever shown.
const CAME_BACK = {
  on: ["Google Photos is connected.", "done"],
  cancelled: ["Google Photos was not connected.", "info"],
  late: ["That took too long. Connect again.", "error"],
  account: ["That is not the owner’s Google account. Choose the owner’s account.", "error"],
  part: ["Google left out a permission. Connect again and leave every box ticked.", "error"],
  failed: ["Google Photos did not connect. Try again.", "error"],
};
const SAYS = {
  api: "Connected, but Google Photos is switched off for this app. Switch it on at Google, wait a minute and check again.",
  expired: "Google ended the permission. Connect again.",
  away: "Connected, but Google Photos does not answer right now.",
};

const link = (cls, name, text, href) => Object.assign(h("a", `c-button is-s ${cls}`, i3(name), text), { href });
function button(cls, name, text, run) {
  const b = h("button", `c-button is-s ${cls}`, i3(name), text);
  b.type = "button";
  b.dataset.k = text;
  b.addEventListener("click", () => void run(b));
  return b;
}
const connect = (text) => link("is-primary", "images", text, "/api/admin/photos/connect");
const again = () => button("is-secondary", "refresh", "Check again", readPhotos);

async function disconnect(b) {
  if (!(await ask({ title: "Disconnect Google Photos?", body: "Arukura can’t send there until you connect it again. What is in Google Photos stays.", ok: "Disconnect" }))) return;
  b.disabled = true;
  try {
    asked += 1; // an older question must not bring the connection back
    status = await api("/api/admin/photos", "DELETE");
    toast("Google Photos is disconnected. What is in it stays.");
  } catch {
    toast("Couldn’t disconnect. Try again.", { kind: "error" });
  }
  await readPhotos();
  b.disabled = false; // nothing is drawn again when the answer is the same
}

function buttons({ on, problem, setup }) {
  if (!on) return [connect("Connect Google Photos")];
  const off = button("is-ghost", "close", "Disconnect", disconnect);
  if (problem === "expired") return [connect("Connect again"), off];
  if (problem === "api") return [Object.assign(link("is-primary", "external", "Switch it on", setup), { target: "_blank", rel: "noopener" }), again(), off];
  return problem ? [again(), off] : [off];
}

function words({ on, at, problem }) {
  if (!on) return "Lets this app add photos and albums to your Google Photos. It can’t see or delete what is there already.";
  return SAYS[problem] || `Connected since ${new Date(at).toLocaleDateString("en", { day: "numeric", month: "long", year: "numeric" })}. Nothing is added until you start it.`;
}

function render() {
  draw(box, status, () => {
    if (status.failed) return [h("p", "a3-hint t-caption", "Couldn’t ask for the state of Google Photos."), h("div", "x3-acts", again())];
    if (status.missing) return [h("p", "a3-hint t-caption", "This needs Google sign-in and the media bucket.")];
    return [h("p", `t-body-small x3-photos${status.problem ? " is-warn" : ""}`, words(status)), h("div", "x3-acts", ...buttons(status))];
  });
}

export async function readPhotos() {
  const mine = (asked += 1);
  const next = await api("/api/admin/photos").catch(() => ({ failed: true }));
  if (mine !== asked) return;
  status = next;
  render();
}

export function openPhotos() {
  const q = new URLSearchParams(location.search);
  const said = CAME_BACK[q.get("photos")];
  if (said) {
    q.delete("photos");
    history.replaceState(history.state, "", location.pathname + (q.size ? `?${q}` : ""));
    toast(said[0], { kind: said[1] });
  }
  void readPhotos();
}
