import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { blockTargets, nameOf } from "./admin-people-data-v3.js";
import { confirmDialog, toast } from "./v3-feedback.js";

// "Block": the dialog says exactly which accounts and devices it covers.
function lines({ emails, devices, shared }) {
  const li = (icon, text) => h("li", "", i3(icon), h("span", "", text));
  const names = new Map();
  for (const d of devices) names.set(d.name, (names.get(d.name) || 0) + 1);
  return [
    ...emails.map((e) => li("user", e)),
    ...[...names].map(([name, n]) => li("ban", n > 1 ? `${name} ×${n}` : name)),
    ...(shared ? [li("info", `${shared === 1 ? "1 device is" : `${shared} devices are`} left out: another account uses ${shared === 1 ? "it" : "them"} too.`)] : []),
  ];
}

// A plain button, so Enter in the reason field means Block and not Cancel.
$("block-cancel").addEventListener("click", () => $("block").close("cancel"));

// `detail` is the answer of /api/admin/people/:key when the caller has it already.
export async function blockPerson(p, done, detail) {
  const name = nameOf(p);
  let found = detail;
  try {
    found ||= await api(`/api/admin/people/${encodeURIComponent(p.key)}`);
  } catch {
    return toast("Couldn’t check which devices they use. Try again.", { kind: "error" });
  }
  const target = blockTargets(p.key, p.emails, found);
  if (!target.items.length) return toast("There is no account or device to block, only a typed name.", { kind: "error" });
  $("block-title").textContent = `Block ${name}?`;
  $("block-body").textContent = "They can’t open any of your drops or galleries with the accounts and devices below. You can unblock them later.";
  $("block-list").replaceChildren(...lines(target));
  $("block-reason").value = "";
  if (!(await confirmDialog($("block")))) return;
  try {
    await api("/api/admin/bans", "POST", { items: target.items, who: name, reason: $("block-reason").value.trim() });
    toast(`${name} is blocked. It can take up to 30 seconds.`);
  } catch {
    toast(`Couldn’t confirm that ${name} is blocked. Check the page, then try again.`, { kind: "error" });
  }
  await done();
}
