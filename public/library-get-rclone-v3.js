// The rclone way out: a list of the chosen files and the command that takes them.
import { $ } from "./admin-dom-v3.js";
import { goodRemote, listName, rcloneCommand, rcloneFile, rcloneList } from "./library-get-data-v3.js";
import { toast } from "./v3-feedback.js";

const REMOTE = "arukura-rclone";
let shoot = null; // { link, name, files, single }

const listFile = () => `${listName(shoot.name)}.txt`;
function command() {
  const say = { link: shoot.link, name: shoot.name, remote: $("remote").value.trim(), to: $("save-to").value.trim(), list: listFile() };
  return shoot.single ? rcloneFile(say) : rcloneCommand(say);
}

function paint() {
  const good = goodRemote($("remote").value.trim());
  $("remote").setAttribute("aria-invalid", String(!good));
  $("command").textContent = good ? command() : "Type the name of your Drive in rclone first. “rclone listremotes” shows it.";
  $("copy-command").disabled = !good;
}

export function openRclone(next) {
  shoot = next;
  const { lost } = rcloneList(shoot.files);
  $("remote").value ||= localStorage.getItem(REMOTE) || "gdrive";
  $("save-to").value = shoot.single ? "." : listName(shoot.name);
  $("save-list").closest("li").hidden = shoot.single;
  $("save-list").lastElementChild.textContent = listFile();
  const keyed = shoot.single && shoot.link.key; // rclone cannot send the key of a single file
  $("rclone-say").textContent = keyed ? "This is an older link. Open it once in Google Drive with the account that rclone uses, or rclone may not find the file." : lost ? `${lost} ${lost === 1 ? "file has" : "files have"} the same name and folder as another one. rclone can’t tell them apart, so it gets one of each.` : "";
  paint();
  $("rclone-box").showModal();
}

function save() {
  const url = URL.createObjectURL(new Blob([rcloneList(shoot.files).text], { type: "text/plain" }));
  Object.assign(document.createElement("a"), { href: url, download: listFile() }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

for (const id of ["remote", "save-to"]) $(id).addEventListener("input", paint);
$("save-list").addEventListener("click", save);
$("copy-command").addEventListener("click", async () => {
  localStorage.setItem(REMOTE, $("remote").value.trim());
  const done = await navigator.clipboard.writeText($("command").textContent).then(() => true, () => false);
  $("rclone-say").textContent = done ? "Copied." : "Copying didn’t work. Select the command and copy it.";
  if (done) toast("Command copied");
});
