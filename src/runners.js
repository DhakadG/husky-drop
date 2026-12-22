// Starts a GitHub workflow. GitHub switches the schedule of a quiet repository
// off, and then refuses a start too (422). Somebody asked for this run, so the
// workflow is switched on again and started once more.
export async function startWorkflow(env, file, inputs) {
  const repo = env.GITHUB_REPO || "DhakadG/husky-drop";
  const call = (path, method, body) => fetch(`https://api.github.com/repos/${repo}/actions/workflows/${file}/${path}`, {
    method,
    headers: { authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: "application/vnd.github+json", "user-agent": "husky-drop-worker", "content-type": "application/json" },
    ...(body && { body: JSON.stringify(body) }),
  });
  const start = () => call("dispatches", "POST", { ref: "main", inputs });
  const first = await start();
  if (first.status !== 422 || !(await call("enable", "PUT")).ok) return first;
  return start();
}
