// Small lists of the owner in R2, one JSON object each. A write is refused when
// another tab wrote since the read, and is then made again on the newer list.
export async function readJson(env, key, empty) {
  const obj = await env.MEDIA_BUCKET.get(key);
  // An unreadable list must not be taken for an empty one: the next write would replace it.
  return { etag: obj?.etag, value: obj ? await obj.json() : empty };
}

// `edit` gets the list and returns the new one, or null to leave it. Returns
// what is stored now, null when it was left, false when others kept writing.
export async function updateJson(env, key, empty, edit, tries = 4) {
  const { value, etag } = await readJson(env, key, empty);
  const next = edit(value);
  if (!next) return null;
  if (await env.MEDIA_BUCKET.put(key, JSON.stringify(next), etag ? { onlyIf: { etagMatches: etag } } : undefined)) return next;
  return tries > 1 ? updateJson(env, key, empty, edit, tries - 1) : false;
}
