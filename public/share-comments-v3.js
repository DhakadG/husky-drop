// Comments and likes of one photo, in the viewer's drawer. A comment that could
// not be sent waits in this browser and goes out when the network is back.
// Nothing here touches the DOM at import: the gallery loads it as well.
import { meta } from "./share-state.js";
import { paintAvatar } from "./owner-photo-v3.js";
import { h, i3 } from "./share-tools-v3.js";
import { editProfile } from "./v3-profile.js";
import { enabled as likesOn, flip, has } from "./share-favs-v3.js";

const LENGTH = 500;
const RETRY_MS = 15_000;
const TURN_MS = 200; // holding an arrow key asks for the last photo only
const NAME = "lhdb_name"; // the drop pages keep it under the same key

let api = null;
let view = null; // the open drawer
let sending = false;
let stuck = false; // the last try did not get through
let timer = 0;
let turn = 0;
const drafts = new Map(); // file id -> typed, not posted

// Off since ever: no button. Turned off later: the drawer says so, as long as it has likes to show.
export const offered = () => meta.comments === true || (meta.comments === false && likesOn());
const owner = () => api.owner() || "The owner";
const kept = (use, or) => {
  try {
    return use(localStorage) ?? or;
  } catch {
    return or; // storage is blocked: nothing outlives the page
  }
};
const nameNow = () => meta.viewer?.name || kept((box) => box.getItem(NAME), "");
const waitKey = () => `lhdb_comments:${api.slug}`;
let unsaved = []; // what waits when storage is blocked
const waiting = () => kept((box) => JSON.parse(box.getItem(waitKey())), unsaved);
function keepWaiting(list) {
  unsaved = list;
  kept((box) => (list.length ? box.setItem(waitKey(), JSON.stringify(list)) : box.removeItem(waitKey())));
}

const ask = (body) => fetch("/api/share/comments", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ slug: api.slug, pin: api.pin(), ...body }),
}).then(async (r) => ({ ok: r.ok, status: r.status, ...(await r.json().catch(() => ({}))) }), () => ({ ok: false, status: 0 }));

// ---- Sending ----

const later = ({ status }) => !status || status >= 500 || [401, 408, 429].includes(status);

async function deliver() {
  clearTimeout(timer);
  const [next] = waiting();
  if (!next || sending) return;
  sending = true;
  const answer = await ask({ file: next.file, add: { id: next.id, name: next.name, text: next.text } });
  sending = false;
  stuck = !answer.ok && later(answer);
  if (stuck) timer = setTimeout(deliver, RETRY_MS);
  else settled(next, answer);
  paint();
}

function settled(sent, answer) {
  keepWaiting(waiting().filter((c) => c.id !== sent.id));
  if (answer.ok && answer.on) {
    if (view?.file.id === sent.file) {
      view.answer = answer;
      turn += 1; // an older read must not take the new comment away
    }
  } else {
    if (!drafts.get(sent.file)) drafts.set(sent.file, sent.text); // refused: the words are not lost
    if (view?.file.id === sent.file && !view.text.value) view.text.value = sent.text;
    api.toast("Your comment was not posted", answer.ok ? `${owner()} turned comments off.` : answer.error === "blocked" ? "You can’t comment here." : answer.error || "Try again.", "err");
    if (answer.ok) meta.comments = false;
  }
  void deliver();
}

function post(event) {
  event.preventDefault();
  const text = view.text.value.trim();
  const name = nameNow() || view.name.value.trim();
  if (!name) return view.name.focus();
  if (!text) return view.text.focus();
  kept((box) => box.setItem(NAME, name));
  drafts.delete(view.file.id);
  view.text.value = "";
  view.naming = false;
  const id = Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => n.toString(16).padStart(2, "0")).join("");
  keepWaiting([...waiting(), { id, file: view.file.id, name, text, at: Date.now() }]);
  void deliver();
  paint();
  view.list.lastElementChild?.scrollIntoView({ block: "nearest" });
}

// ---- The drawer ----

const initials = (name) => name.split(/\s+/).filter(Boolean).map((word) => [...word][0]).slice(0, 2).join("").toUpperCase();

function since(at) {
  const minutes = Math.floor((Date.now() - at) / 60_000);
  if (minutes < 1) return "now";
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) return `${Math.floor(minutes / 60)} h`;
  return new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

function face(name, photo, cls = "") {
  const el = h("span", `c-avatar ${cls}`.trim());
  paintAvatar(el, initials(name), photo);
  return el;
}

function row({ name, text, at, photo }, sent = true) {
  const state = stuck || !navigator.onLine ? "waiting to send" : "sending…";
  return h("li", `m3-row${sent ? "" : " is-waiting"}`, face(name, photo),
    h("div", "", h("p", "m3-who", h("b", "", name), h("span", "", sent ? since(at) : `· ${state}`)), h("p", "m3-text", text)));
}

function field(label, input) {
  const box = h("label", "d3-field", h("span", "t-label", label), h("span", "d3-input", input));
  return box;
}

function control(props) {
  const el = Object.assign(h("input", "t-body"), { type: "text", autocomplete: "off", ...props });
  return el;
}

const plain = (cls, label, action, ...kids) => {
  const el = h("button", cls, ...kids);
  el.type = "button";
  if (label) el.setAttribute("aria-label", label);
  el.addEventListener("click", action);
  return el;
};

function build(panel, close) {
  const title = h("h2", "c-viewer-info-title t-heading");
  const like = plain("c-button is-secondary is-s m3-like", "", () => flip(view.file), i3("heart"), h("span"));
  const faces = h("span", "m3-faces");
  const list = h("ul", "m3-list");
  const note = h("div", "m3-note");
  note.setAttribute("role", "status");
  const name = control({ name: "name", maxLength: 60, autocomplete: "name", placeholder: "Your name" });
  const text = control({ name: "comment", maxLength: LENGTH, placeholder: "Add a comment", enterKeyHint: "send" });
  text.addEventListener("input", () => drafts.set(view.file.id, text.value));
  const send = h("button", "m3-send", i3("arrow-up"));
  send.type = "submit";
  send.setAttribute("aria-label", "Post comment");
  const words = field("", text);
  words.lastChild.append(send);
  const as = h("p", "m3-as");
  const why = h("p", "m3-why", `Likes and comments show your name. ${owner()} can hide or delete comments.`);
  const who = field("Your name", name);
  const google = plain("c-button is-ghost is-s m3-google", "", () => api.signIn(), i3("user"), "Sign in with Google to use your photo");
  const go = h("button", "c-button is-primary", "Post comment");
  go.type = "submit";
  const form = h("form", "m3-form", why, who, as, words, go, google);
  form.noValidate = true;
  form.addEventListener("submit", post);
  panel.dataset.theme = "light";
  panel.replaceChildren(h("div", "c-viewer-info-head", title, close), h("div", "m3-likes", like, faces), note, list, form);
  // The viewer takes arrow keys and the wheel for itself.
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Tab") return;
    event.stopPropagation();
    if (event.key !== "Escape") return;
    event.preventDefault();
    close.click(); // the drawer first, the photo stays
  });
  panel.addEventListener("wheel", (event) => event.stopPropagation(), { passive: true });
  view = { panel, title, like, faces, google, note, list, form, why, who, as, words, go, send, name, text, file: null, answer: null, failed: false, naming: false };
}

function paintLike() {
  const others = view.answer?.likes;
  const near = view.answer?.faces || [];
  view.faces.replaceChildren(...near.map((p) => face(p.name, p.photo, "is-24")));
  view.faces.title = near.map((p) => p.name).join(", ");
  view.faces.hidden = !near.length;
  const mine = has(view.file.id);
  view.like.hidden = !likesOn() || others == null;
  view.like.classList.toggle("is-primary", mine);
  view.like.classList.toggle("is-secondary", !mine);
  view.like.setAttribute("aria-pressed", String(mine));
  const n = (others || 0) + (mine ? 1 : 0);
  view.like.lastChild.textContent = `${mine ? "Liked" : "Like"}${n ? ` · ${n.toLocaleString("en-GB")}` : ""}`;
}

function paintForm(on, name) {
  const naming = !name || view.naming;
  view.form.hidden = !on;
  view.form.classList.toggle("is-naming", naming);
  view.why.hidden = view.who.hidden = view.go.hidden = !naming;
  view.google.hidden = !naming || !!meta.viewer;
  view.as.hidden = view.send.hidden = naming;
  view.words.firstChild.textContent = naming ? "Comment" : "";
  view.as.replaceChildren(face(name, view.answer?.me?.photo, "is-24"), `Commenting as ${name}`, plain("m3-change", "", meta.viewer ? changeProfile : rename, "Change"));
}

async function changeProfile() {
  if (await api.profile(editProfile)) void load();
}

function rename() {
  view.naming = true;
  view.name.value = nameNow();
  kept((box) => box.removeItem(NAME));
  paint();
  view.name.select();
}

// What stands above the comments, or in their place.
function notice(on, count) {
  if (view.failed) return ["c-notice is-warn", "alert", "Couldn’t load the comments. Check your connection."];
  if (!view.answer) return null;
  if (!on) return ["c-notice is-neutral", "lock", `${owner()} turned comments off for this album.${likesOn() ? " Likes still work." : ""}`];
  if (!navigator.onLine) return ["c-banner is-offline", "wifi-off", "You’re offline. Your comments are sent when you’re back."];
  return count ? null : ["m3-none", "message", "No comments yet. Say something about this photo."];
}

export function paint() {
  if (!view?.panel.isConnected) return;
  const { answer, file } = view;
  const on = answer ? answer.on : meta.comments === true;
  const sent = answer?.comments || [];
  const mine = on ? waiting().filter((c) => c.file === file.id && !sent.some((s) => s.id === c.id)) : [];
  const count = sent.length + mine.length;
  view.title.textContent = count ? `Comments · ${count.toLocaleString("en-GB")}` : "Comments";
  view.list.setAttribute("aria-busy", String(!answer && !view.failed));
  view.list.replaceChildren(...sent.map((c) => row(c)), ...mine.map((c) => row({ ...c, photo: answer?.me?.photo }, false)));
  const say = notice(on, count);
  view.note.replaceChildren(...(say ? [h("div", say[0], i3(say[1]), h("span", "", say[2]))] : []));
  paintLike();
  paintForm(on, nameNow());
}

async function load() {
  const mine = ++turn;
  await new Promise((done) => setTimeout(done, view.answer ? 0 : TURN_MS));
  if (mine !== turn || !view?.panel.isConnected) return;
  const answer = await ask({ file: view.file.id });
  if (mine !== turn || !view) return;
  view.failed = !answer.ok;
  if (answer.ok) {
    view.answer = answer;
    if (answer.me && meta.viewer) meta.viewer.name = answer.me.name;
  }
  paint();
}

// Called when the drawer opens and at each photo while it is open.
export function fill(panel, file, close) {
  if (view?.panel !== panel) build(panel, close);
  Object.assign(view, { file, answer: null, failed: false });
  view.text.value = drafts.get(file.id) || "";
  paint();
  void load();
}

function back() {
  void deliver();
  if (view?.panel.isConnected) void load();
}

export function install(engine) {
  api = engine;
  addEventListener("online", back);
  addEventListener("offline", paint);
  addEventListener("g3-fav", paint);
}

// The gate is passed, so comments of the last visit can go out.
export const arrived = () => void deliver();
