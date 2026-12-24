import { api } from "./admin-api-v3.js";
import { h, i3 } from "./admin-dom-v3.js";
import { face } from "./admin-faces-v3.js";
import { known, lastThing, nameOf, sureness } from "./admin-people-data-v3.js";
import { toast } from "./v3-feedback.js";

// People › Matches: visits without a sign-in that may belong to a known account. Only the owner joins them.

const PATH = "/api/admin/people/suggestions";
let list = null; // null until the server answered
let looking = false;
let failed = false;

export const matches = () => list;
export const matchState = () => [list, looking, failed];

export async function loadMatches() {
  try {
    list = (await api(PATH)).suggestions || [];
    failed = false;
  } catch {
    failed = true; // an older list stays
  }
}

const setAccount = (key, email) => api("/api/admin/people/merge", "POST", { key, email });

// Resolves to whether it was saved. `after` reloads the guests, `undone` runs after Undo.
export async function join(key, name, email, after, undone = after) {
  try {
    await setAccount(key, email);
  } catch {
    toast(`Couldn’t join ${name} with ${email}. Try again.`, { kind: "error" });
    return false;
  }
  toast(`${name} is now part of ${email}`, { kind: "undo", onAction: () => void split(key, name, undone) });
  // The answer is saved, so a suggestion about this visit has no use any more.
  list = list?.filter((x) => x.key !== key) ?? null;
  api(PATH, "DELETE", { key }).catch(() => {});
  await after();
  return true;
}

// Resolves to whether it was saved; `after` runs only then. With `email`, Undo joins the two again.
export async function split(key, name, after, email = "") {
  try {
    await setAccount(key, "");
  } catch {
    toast(`Couldn’t separate ${name}. Try again.`, { kind: "error" });
    return false;
  }
  toast(`${name} is on its own again`, email ? { kind: "undo", onAction: () => void join(key, name, email, after) } : {});
  await after();
  return true;
}

async function forgetGuess(key) {
  await api(PATH, "DELETE", { key });
  list = (list || []).filter((x) => x.key !== key);
}

async function look(repaint) {
  looking = true;
  repaint();
  try {
    const d = await api(PATH, "POST");
    if (d.skipped) toast("Matching needs an AI key on the server: GEMINI_API_KEY or ANTHROPIC_API_KEY.", { kind: "error" });
    else if (d.error) toast("The matching service is busy. Try again in a few minutes.", { kind: "error" });
    else toast(d.suggestions ? `${d.suggestions} possible ${d.suggestions === 1 ? "match" : "matches"} found` : "No matches found", { kind: d.suggestions ? "done" : "info" });
  } catch {
    toast("Couldn’t look for matches. Try again.", { kind: "error" });
  }
  await loadMatches();
  looking = false;
  repaint();
}

const UNKNOWN = "Unknown visit";

function button(cls, icon, text, run) {
  const el = h("button", `c-button is-s ${cls}`, i3(icon), h("span", "", text));
  el.type = "button";
  el.addEventListener("click", () => run(el));
  return el;
}

// The name opens the profile, to look at the files and visits before you answer.
const named = (name, key) => (key ? Object.assign(h("a", "t-label p3-open", name), { href: `/admin/people/${encodeURIComponent(key)}?ui=3` }) : h("b", "t-label", name));
const person = (role, name, email, note, key) => h("div", "p3-side", name === UNKNOWN ? h("span", "c-avatar is-40", i3("user")) : face(name, email, "is-40"), h("div", "", h("span", "t-caption", role), named(name, key), h("span", "t-caption", note)));

function card(x, people, reload, repaint) {
  const p = people.find((q) => q.key === x.key);
  const account = people.find((q) => q.key === `email:${x.email}`);
  const name = p ? nameOf(p) : UNKNOWN;
  const did = p ? [known(p) && p.places[0], [lastThing(p).what, lastThing(p).label].filter(Boolean).join(" · ")].filter(Boolean).join(" · ") : "Older than 90 days";
  const [level, text] = sureness(x.confidence);
  const busy = (run) => async (el) => {
    const both = el.parentElement.children;
    for (const b of both) b.disabled = true;
    await run();
    for (const b of both) b.disabled = false;
  };
  const no = async () => {
    await forgetGuess(x.key).catch(() => toast("Couldn’t save that. Try again.", { kind: "error" }));
    repaint();
  };
  // A weak guess, or one without a reason, does not ask to be pressed.
  const yes = button(level === "high" && x.reason ? "is-primary" : "is-secondary", "check", "Same person", busy(() => join(x.key, name, x.email, reload)));
  const not = button("is-secondary", "close", "Not the same", busy(no));
  yes.dataset.k = `yes-${x.key}`;
  yes.setAttribute("aria-label", `Same person: ${name} is ${x.email}`);
  not.setAttribute("aria-label", `Not the same: ${name} is not ${x.email}`);
  const sides = h("div", "p3-pair", person("Visit without sign-in", name, "", did, p?.key), i3("arrow-right"), person("Signed-in account", account?.names[0] || x.email, x.email, account?.names[0] ? x.email : "Google account", account?.key));
  return h("li", "a3-panel p3-match", sides, h("div", "p3-why", h("span", `p3-sure is-${level} t-caption`, text), h("p", "t-body-small", x.reason || "No reason given, so check before you answer.")), h("div", "p3-match-acts", yes, not));
}

// `reload` asks for the guests again and draws the page; `repaint` only draws it.
export function matchesPanel(people, reload, repaint) {
  const find = button("is-secondary", looking ? "hourglass" : "search", looking ? "Looking…" : "Look for matches", () => void look(repaint));
  find.disabled = looking;
  find.dataset.k = "look";
  const top = h("div", "p3-look", h("p", "p3-note t-body-small", i3("info"), h("span", "", "Guests who didn’t sign in, but look like someone who did. This is a guess from devices, places and times, made every night. Nothing is joined until you say so, and you can separate them again.")), find);
  if (!list && failed) return [top, h("div", "a3-first", h("p", "t-body-small", "Couldn’t load the matches."), button("is-secondary", "refresh", "Try again", () => loadMatches().then(repaint)))];
  if (!list) return [top, h("p", "a3-empty t-body-small", "Loading…")];
  if (!list.length) return [top, h("div", "a3-first", h("span", "a3-first-icon", i3("users")), h("h2", "t-heading", "No matches to check"), h("p", "t-body-small", "To join two profiles yourself, open the guest who didn’t sign in and choose their account."))];
  return [top, h("ul", "p3-matches", ...list.map((x) => card(x, people, reload, repaint)))];
}
