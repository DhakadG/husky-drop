// People the owner tagged: the row of faces, the tag dialog, and undo.
import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { count, filesOf } from "./library-data-v3.js";
import { index, setPeople } from "./library-index-v3.js";
import { matchPeople } from "./library-search-data-v3.js";
import { toast } from "./v3-feedback.js";

const LISTED = 6;
let photos = [];
let chosen = null; // { id, name }, or { name } for somebody new
let finished = () => {};

async function saveTags(body) {
  const answer = await api("/api/library/people", "POST", body);
  setPeople(answer.people);
  return answer;
}

// ---- The row on the People page ----

export function faces({ who }, start) {
  const people = (index.data?.people || []).map((p) => {
    const picture = h("span", "b3-face", p.cover ? Object.assign(h("img"), { src: `/api/library/thumb/${p.cover.id}/${p.cover.rev}`, alt: "", loading: "lazy" }) : i3("user"));
    const on = who.includes(p.id);
    const a = Object.assign(h("a", "b3-person", picture, h("span", "t-label", p.name), " ", h("span", "t-caption", p.count.toLocaleString("en"))), { href: on ? "/library/people" : `/library/people?who=${p.id}` });
    a.setAttribute("aria-label", `${p.name} ${count(p.count, "photo")}`);
    if (on) a.setAttribute("aria-current", "true");
    a.dataset.go = "";
    return a;
  });
  const add = Object.assign(h("button", "b3-person", h("span", "b3-face is-add", i3("plus")), h("span", "t-label", "Add")), { type: "button" });
  add.setAttribute("aria-label", "Add a person: choose their photos first");
  add.addEventListener("click", start);
  return [...people, add];
}

// ---- Tagging ----

function row(icon, name, side, person) {
  const b = Object.assign(h("button", "b3-hit", i3(icon), h("span", "b3-hit-name", name), h("span", "t-caption", side)), { type: "button" });
  b.setAttribute("aria-pressed", String(!!chosen && chosen.id === person.id && chosen.name === person.name));
  b.addEventListener("click", () => {
    chosen = person;
    drawPeople();
    $("tag-go").focus();
  });
  return b;
}

function drawPeople() {
  const { found, fresh } = matchPeople(index.data?.people || [], $("tag-q").value);
  $("tag-count").textContent = found.length || !fresh ? count(found.length, "person", "people") : "Nobody has this name yet";
  $("tag-list").replaceChildren(...found.slice(0, LISTED).map((p) => row("user", p.name, count(p.count, "photo"), { id: p.id, name: p.name })), ...(fresh ? [row("plus", `Create “${fresh}”`, "", { name: fresh })] : []));
  $("tag-go").disabled = !chosen;
  $("tag-go").textContent = chosen ? `Tag as ${chosen.name}` : "Tag";
}

// Typing picks the first match, so a name and Enter are enough.
function typed() {
  const { found, fresh } = matchPeople(index.data?.people || [], $("tag-q").value);
  const first = found[0] && { id: found[0].id, name: found[0].name };
  chosen = $("tag-q").value.trim() ? first || { name: fresh } : null;
  $("tag-err").textContent = "";
  drawPeople();
}

export function openTags(files, onDone) {
  photos = files;
  finished = onDone;
  $("tag-title").textContent = `Tag ${count(files.length, "photo")}`;
  $("tag-q").value = "";
  typed();
  $("tag-box").showModal();
  $("tag-q").focus();
}

async function undo(body) {
  try {
    await saveTags(body);
  } catch (error) {
    toast(`The tags stay: ${error.message}.`, { kind: "error" });
  }
}

async function tag(event) {
  event.preventDefault();
  if (!chosen) return;
  const { name } = chosen;
  const mine = photos;
  $("tag-go").disabled = true;
  try {
    const { id, added } = await saveTags({ ...chosen, add: filesOf(photos).map((f) => f.id) });
    if (photos === mine) {
      $("tag-box").close();
      finished();
    }
    toast(added.length ? `Tagged as ${name}` : `Already tagged as ${name}`, added.length ? { action: "Undo", onAction: () => undo({ id, remove: added }) } : { kind: "info" });
  } catch (error) {
    if (photos === mine) $("tag-err").textContent = `Nothing was tagged: ${error.message}.`;
    else toast(`Nothing was tagged as ${name}: ${error.message}.`, { kind: "error" });
  }
  $("tag-go").disabled = false;
}

export async function untag(files, person, onDone) {
  try {
    const { removed } = await saveTags({ id: person.id, remove: filesOf(files).map((f) => f.id) });
    onDone();
    // The last photo takes the person with it, so undo sends the name too.
    toast(`Not ${person.name} any more`, { action: "Undo", onAction: () => undo({ id: person.id, name: person.name, add: removed }) });
  } catch (error) {
    toast(`The tags stay: ${error.message}.`, { kind: "error" });
  }
}

export function startTags() {
  $("tag-form").addEventListener("submit", tag);
  $("tag-q").addEventListener("input", typed);
  $("tag-clear").addEventListener("click", () => {
    $("tag-q").value = "";
    $("tag-q").focus();
    typed();
  });
  for (const id of ["tag-close", "tag-cancel"]) $(id).addEventListener("click", () => $("tag-box").close());
}
