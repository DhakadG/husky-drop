// Who is in a photo, as the owner tagged it by hand. Kept in one R2 object and
// sent only to the owner: a guest's page never learns that tags exist.
import { validId } from "./library-drive.js";
import { cleanText, json } from "./util.js";

const TAGS = "library/people.json"; // { people: [{ id, name, files: [fileId] }] }
const AT_ONCE = 2000; // 1,000 tiles, each with a RAW file
const PEOPLE_MAX = 500;
const same = (a, b) => a.toLowerCase() === b.toLowerCase();

async function load(env) {
  const obj = await env.MEDIA_BUCKET.get(TAGS);
  // An unreadable list must not be taken for an empty one: the next tag would replace it.
  return { etag: obj?.etag, people: obj ? (await obj.json()).people : [] };
}
const save = (env, people, etag) => env.MEDIA_BUCKET.put(TAGS, JSON.stringify({ people }), etag ? { onlyIf: { etagMatches: etag } } : undefined);

const idsOf = (list) => [...new Set(Array.isArray(list) ? list : [])].filter((id) => typeof id === "string" && validId(id));

// The new list, with the files that really changed, or null for a person that is not there.
export function tagged(people, { id, name, add, remove }) {
  const old = id ? people.find((p) => p.id === id) : people.find((p) => same(p.name, name));
  if (id && !old) return null;
  const person = old || { id: crypto.randomUUID().slice(0, 8), name, files: [] };
  const had = new Set(person.files);
  const off = new Set(remove);
  const added = add.filter((f) => !had.has(f));
  const files = [...person.files.filter((f) => !off.has(f)), ...added];
  const others = people.filter((p) => p !== old);
  // Nobody is listed without a photo, so a name typed wrong goes away with its last tag.
  return { id: person.id, added, removed: remove.filter((f) => had.has(f)), people: files.length ? [...others, { ...person, files }] : others };
}

async function change(env, ask, tries = 4) {
  const { people, etag } = await load(env);
  const next = tagged(people, ask);
  if (!next) return json({ error: "this person has no photos any more" }, 404);
  if (next.people.length > PEOPLE_MAX) return json({ error: `up to ${PEOPLE_MAX} people` }, 400);
  if (await save(env, next.people, etag)) return json(next);
  if (tries <= 1) return json({ error: "another tab is tagging too. Try again" }, 409);
  return change(env, ask, tries - 1);
}

const off = () => json({ error: "tags need the media bucket", code: "off" }, 503);
export const listPeople = async (env) => (env.MEDIA_BUCKET ? json({ people: (await load(env)).people }) : off());

// { id or name, add: [fileId], remove: [fileId] }
export async function tagPeople(request, env) {
  if (!env.MEDIA_BUCKET) return off();
  const body = await request.json().catch(() => ({}));
  const ask = { id: cleanText(body.id || "", 20), name: cleanText(body.name || "", 60), add: idsOf(body.add), remove: idsOf(body.remove) };
  const n = ask.add.length + ask.remove.length;
  if (!n || n > AT_ONCE) return json({ error: `name 1 to ${AT_ONCE} files` }, 400);
  if (!ask.id && !ask.name) return json({ error: "who is it?" }, 400);
  return change(env, ask);
}
