// The owner's rules for what stays out of the timeline, one R2 object. Nothing
// moves in Drive. What the rules mean is in public/library-hidden-data-v3.js.
import { validId } from "./library-drive.js";
import { readJson, updateJson } from "./r2-json.js";
import { json } from "./util.js";

const RULES = "library/hidden.json";
const EMPTY = { folders: {}, files: {} };
const AS = { folders: ["all", "only", "show", ""], files: ["hide", "show", ""] };
const MOST = { folders: 5000, files: 20_000 };
const AT_ONCE = 2000; // 1,000 tiles, each with a RAW file

export const hiddenRules = async (env) => (await readJson(env, RULES, EMPTY)).value;

// { folders: [id] or files: [id], as }: "" takes the rule away.
export async function setHidden(request, env) {
  if (!env.MEDIA_BUCKET) return json({ error: "this needs the media bucket", code: "off" }, 503);
  const body = await request.json().catch(() => ({}));
  const kind = Array.isArray(body.folders) ? "folders" : "files";
  const ids = [...new Set(Array.isArray(body[kind]) ? body[kind] : [])].filter((id) => typeof id === "string" && validId(id));
  if (!ids.length || ids.length > AT_ONCE || !AS[kind].includes(body.as)) return json({ error: `name 1 to ${AT_ONCE} ${kind} and what to do with them` }, 400);
  const saved = await updateJson(env, RULES, EMPTY, (rules) => {
    const next = new Map(Object.entries(rules[kind] || {}));
    for (const id of ids) body.as ? next.set(id, body.as) : next.delete(id);
    return next.size > MOST[kind] ? null : { ...EMPTY, ...rules, [kind]: Object.fromEntries(next) };
  });
  if (saved) return json(saved);
  return saved === false ? json({ error: "another tab is saving too. Try again" }, 409) : json({ error: `up to ${MOST[kind].toLocaleString("en")} rules for ${kind}` }, 400);
}
