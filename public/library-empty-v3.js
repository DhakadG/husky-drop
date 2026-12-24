// What a folder says when it is empty or cannot be opened.
import { $, h, i3 } from "./admin-dom-v3.js";
import { address, crumbs } from "./library-data-v3.js";
import { button, stage } from "./library-found-v3.js";
import { openCollect } from "./library-select-v3.js";
import { notice } from "./library-view-v3.js";

const EMPTY = {
  shared: ["Nothing shared with you", "Folders that other people share with you in Google Drive show here."],
};
export function empty({ id, list, head }) {
  const [title, body] = EMPTY[id] || ["Nothing in this folder yet", "Upload photos here, or send a drop link to collect them."];
  const up = !list && crumbs(head).at(-2);
  const acts = [];
  if (up) {
    const a = Object.assign(h("a", "c-button is-secondary", `Back to ${up.name}`), { href: address(up.id) });
    a.dataset.go = "";
    acts.push(a);
  }
  const mine = head.canAdd && !head.owner;
  if (mine) acts.push(button("c-button is-primary", () => $("upload").click(), i3("upload"), "Upload photos"));
  if (head.canAdd) acts.push(button("c-button is-secondary", openCollect, i3("inbox"), "Collect photos here"));
  if (head.link) acts.push(Object.assign(h("a", `c-button ${mine ? "is-secondary" : "is-primary"}`, i3("external"), "Open in Drive"), { href: head.link, target: "_blank", rel: "noopener noreferrer" }));
  stage("folder", title, body, ...acts);
}

const FAILED = {
  access: ["lock", "Can’t open this folder", "It was deleted, or it is not shared with you."],
  slow: ["clock", "Google Drive is busy", "It asked us to slow down. Try again in a minute."],
  disconnected: ["drive", "Arukura can’t reach your Drive", "Google took back Arukura’s access, or the sign-in ran out. Drop links and shares stop working until you connect it again."],
};
export function cantOpen(view, error, retry) {
  const [icon, title, body] = FAILED[error.code] || ["alert", "Can’t load this folder", "Check your connection and try again."];
  for (const id of ["bones", "cards", "grid", "files", "more", "recent-title", "cards-title", "sort-box", "view", "select", "arrange", "keep-out", "to-photos"]) $(id).hidden = true;
  $("title").textContent = view.head?.name || "Library";
  const again = button("c-button is-secondary", retry, i3("retry"), "Try again");
  const settings = Object.assign(h("a", "c-button is-primary", "Open settings"), { href: "/admin/settings?ui=3" });
  stage(icon, title, body, ...(error.code === "disconnected" ? [settings, again] : [again]));
}

export const noFolder = ({ error }) => ["access", "disconnected"].includes(error?.code); // then nothing old shows in its place

// Over a folder that comes from the index alone.
export function oldNote(view, go) {
  const text = `Google Drive did not answer. You see this folder as Arukura last read it: ${view.next ? "its first 200 photos and videos" : "its photos and videos"}, and no other files.`;
  return notice({ tone: "warn", icon: "alert", text, act: { label: "Try again", go } });
}
