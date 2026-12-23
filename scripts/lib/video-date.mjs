// The date inside a video, from the tags that ffprobe prints.
const EARLIEST = Date.UTC(1990, 0); // an empty clock says 1904 or 1970
const known = (ms) => ms >= EARLIEST && ms < Date.now() + 86400_000;

// ["local", ms], ["utc", ms], or ["local", 0] when the file has no date.
export function dateOf({ format = {}, streams = [] } = {}) {
  const tags = [format, ...streams].map((one) => Object.fromEntries(Object.entries(one.tags || {}).map(([key, value]) => [key.toLowerCase(), value])));
  const first = (key) => tags.map((t) => t[key]).find(Boolean) || "";
  // iPhones write the clock with its time zone: 2026-09-14T18:20:11+0530
  const own = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d)(?:\.\d+)?[+-]\d\d:?\d\d$/.exec(first("com.apple.quicktime.creationdate"));
  const local = own ? Date.parse(`${own[1]}Z`) : 0;
  if (known(local)) return ["local", local];
  const utc = Date.parse(first("creation_time"));
  return known(utc) ? ["utc", utc] : ["local", 0];
}
