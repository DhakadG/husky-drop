// "Report a problem": one dialog for every v3 page. A page may pass `more`, which is asked for
// when the report goes out and adds what that page knows (last steps, state).
import { h, i3 } from "./share-tools-v3.js";

const KINDS = ["Something looks broken", "Files won’t upload or open", "Something shouldn’t be here", "Something else"];

async function deliver(report) {
  const res = await fetch("/api/client-error", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(report) }).catch(() => null);
  if (res?.ok) return "";
  return res?.status === 429 ? "That was a lot of reports. Wait a minute and try again." : "Couldn’t send your report. Check your connection and try again.";
}

function press(cls, label, run) {
  const button = h("button", `c-button ${cls}`, label);
  button.type = "button";
  button.addEventListener("click", run);
  return button;
}

function thanks(form, done) {
  const end = press("is-primary", "Done", done);
  const title = h("h2", "c-dialog__title t-heading", h("span", "r3-ok", i3("check-circle")), "Report sent");
  title.id = "report-title";
  const text = h("p", "c-dialog__body t-body-small", "Thanks. The owner gets your report.");
  text.setAttribute("role", "status");
  form.replaceChildren(title, text, h("div", "c-dialog__actions", end));
  end.focus();
}

export function openReport(more) {
  const kind = h("select", "t-body", ...KINDS.map((text) => h("option", "", text)));
  const words = Object.assign(h("textarea", "t-body"), { rows: 3, maxLength: 1000, placeholder: "What happened?" });
  const title = h("h2", "c-dialog__title t-heading", "Report a problem");
  title.id = "report-title";
  const error = h("p", "c-notice is-err", i3("alert", "c-notice__icon"), h("span", "c-notice__text"));
  error.setAttribute("role", "alert");
  error.hidden = true;
  const go = h("button", "c-button is-primary", "Send report");
  const form = h("form", "u3-form", title, h("p", "c-dialog__body t-body-small", "Tell the owner what’s wrong with this page."),
    h("label", "d3-field", h("span", "t-label", "What’s wrong"), h("span", "d3-input", kind, i3("chevron-down"))),
    h("label", "d3-field", h("span", "t-label", "Details (optional)"), h("span", "d3-input is-tall", words)),
    h("p", "t-caption u3-mail", "Your browser, this page’s address and what it was doing go with the report."), error,
    h("div", "c-dialog__actions", press("is-secondary", "Cancel", () => dialog.close()), go));
  const dialog = h("dialog", "c-dialog u3-profile r3-report", form);
  dialog.setAttribute("aria-labelledby", title.id);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    go.disabled = true;
    const problem = await deliver({ linkId: /^\/[ds]\/([^/]+)/.exec(location.pathname)?.[1] || "", url: location.pathname, ...more(), name: "manual-report", message: kind.value, details: words.value });
    if (!problem) return thanks(form, () => dialog.close());
    go.disabled = false;
    go.textContent = "Try again";
    error.lastChild.textContent = problem;
    error.hidden = false;
  });
  dialog.addEventListener("close", () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
}

export function installReport(more = () => ({})) {
  const open = () => openReport(more);
  document.getElementById("report-btn")?.addEventListener("click", open);
  return open;
}
