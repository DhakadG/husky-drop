// The repository is public, and so is the log of each run. It may say how many and how it went,
// never which: no file, folder, album or person, no Drive id, and no text of an error, which can
// hold all of them. The admin page gets those from the reports to the Worker.
const REPLY = /\b(source|put|next|pending)\b[^\d]{0,24}\b(\d{3}|network)\b/;
const KNOWN = ["gain-map", "HEIC", "RAW", "ffmpeg", "encoder", "exceeds", "Drive reports", "ENOSPC", "timeout", "aborted", "fetch failed", "Command failed"];

export function reasonOf(error) {
  const text = String(error?.message || "");
  const [, what, status] = text.match(REPLY) || [];
  return what ? `${what} ${status}` : KNOWN.find((word) => text.includes(word)) || "other";
}

// Node prints the whole error of a crash. This keeps the lines of code and drops the text.
export function quietCrash() {
  const end = (error) => {
    const at = String(error?.stack || "").split("\n").filter((line) => /^\s+at /.test(line)).slice(0, 6);
    console.error([`stopped: ${reasonOf(error)}`, ...at].join("\n"));
    process.exit(1);
  };
  process.on("uncaughtException", end);
  process.on("unhandledRejection", end);
}
