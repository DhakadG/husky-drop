import { showState } from "./state-v3.js";

// state-v3.html is served for two things: a banned visitor on a link (403)
// and any address the site does not have (404). The path tells them apart.
const report = (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  fetch("/api/client-error", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ linkId: location.pathname.split("/")[2] || "", name: "manual-report", message: document.title, url: location.pathname }),
  })
    .then((r) => { if (!r.ok) throw new Error(String(r.status)); (button.querySelector("span") || button).textContent = "Report sent"; })
    .catch(() => { button.disabled = false; (button.querySelector("span") || button).textContent = "Couldn’t send. Try again"; });
};
document.getElementById("report-btn").addEventListener("click", report);
showState(/^\/[ds]\//.test(location.pathname) ? "banned" : "missing", null, { report });
