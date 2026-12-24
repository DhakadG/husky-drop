import { api } from "./admin-api-v3.js";
import { $, h, i3 } from "./admin-dom-v3.js";
import { blockTargets, nameOf, onlyThese, stillOpen } from "./admin-people-data-v3.js";
import { confirmDialog, toast } from "./v3-feedback.js";

// "Block": the dialog lists the accounts and devices. All are chosen, and each can be left out.
let boxes = new Map(); // account or device -> its checkbox
function lines({ emails, devices, shared }) {
  const li = (icon, text, thing) => {
    const box = Object.assign(h("input"), { type: "checkbox", checked: true });
    boxes.set(thing, box);
    return h("li", "", h("label", "", h("span", "c-checkbox", box), i3(icon), h("span", "", text)));
  };
  const times = Map.groupBy(devices, (d) => d.name);
  const named = (d) => (times.get(d.name).length > 1 ? `${d.name} (${times.get(d.name).indexOf(d) + 1} of ${times.get(d.name).length})` : d.name);
  boxes = new Map();
  return [
    ...emails.map((e) => li("user", e, e)),
    ...devices.map((d) => li("smartphone", named(d), d)),
    ...(shared ? [h("li", "", i3("info"), h("span", "", `${shared === 1 ? "1 device is" : `${shared} devices are`} left out: another account uses ${shared === 1 ? "it" : "them"} too.`))] : []),
  ];
}
const chosen = (thing) => boxes.get(thing).checked;
function say() {
  const all = [...boxes.values()];
  const n = all.filter((box) => box.checked).length;
  $("block-go").disabled = !n;
  $("block-go").textContent = n === all.length ? "Block all" : `Block ${n}`;
}
$("block-list").addEventListener("change", say);

// A plain button, so Enter in the reason field means Block and not Cancel.
$("block-cancel").addEventListener("click", () => $("block").close("cancel"));

// `detail` is the answer of /api/admin/people/:key when the caller has it already.
export async function blockPerson(p, done, detail) {
  const name = nameOf(p);
  let found, bans;
  try {
    [found, { bans }] = await Promise.all([detail || api(`/api/admin/people/${encodeURIComponent(p.key)}`), api("/api/admin/bans")]);
  } catch {
    return toast("Couldn’t check which devices they use. Try again.", { kind: "error" });
  }
  const all = blockTargets(p.key, p.emails, found);
  const target = stillOpen(all, bans);
  if (all.items.length && !target.emails.length && !target.devices.length) return toast(`${name} is blocked already.`);
  if (!all.items.length) return toast("There is no account or device to block, only a typed name.", { kind: "error" });
  $("block-title").textContent = `Block ${name}?`;
  $("block-body").textContent = "They can’t open any of your drops or galleries with what is chosen below. You can unblock it later.";
  $("block-note").textContent = "A device alone is easy to get around, with another browser or cleared cookies. The account is the stronger block, on links that ask for a sign-in.";
  $("block-list").replaceChildren(...lines(target));
  say();
  $("block-reason").value = "";
  if (!(await confirmDialog($("block")))) return;
  const items = onlyThese(target, chosen);
  const some = [...boxes.values()].some((box) => !box.checked);
  try {
    await api("/api/admin/bans", "POST", { items, who: name, reason: $("block-reason").value.trim() });
    toast(`${some ? `What you chose of ${name}` : name} is blocked. It can take up to 30 seconds.`);
  } catch {
    toast(`Couldn’t confirm that ${name} is blocked. Check the page, then try again.`, { kind: "error" });
  }
  await done();
}
