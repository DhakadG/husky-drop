// The landing page: the report dialog, and a visitor's own photo in the train. The photo never leaves the page.
import { installReport } from "./report-v3.js";

installReport();

const $ = (id) => document.getElementById(id);
const say = (text) => { $("seat-say").textContent = text; };
const size = (n) => (n < 1e6 ? `${Math.max(1, Math.round(n / 1e3))} KB` : `${(n / 1e6).toFixed(1)} MB`);

async function board(file) {
  if (!file?.type.startsWith("image/")) return say("Only a photo can take a window here. A real drop link takes any file.");
  const url = URL.createObjectURL(file);
  const picture = Object.assign(new Image(), { src: url, alt: "", className: "st-photo" });
  try {
    await picture.decode();
  } catch {
    return say(`This browser can’t draw ${file.name}. A drop link still delivers it, and an album makes a preview.`);
  }
  for (const seat of document.querySelectorAll("[data-you] .l4-window, .l4-frame")) seat.replaceChildren(picture.cloneNode());
  const [name, count, bytes] = document.querySelector("[data-you] .l4-plate").children;
  name.textContent = "You";
  count.textContent = "1 original";
  bytes.textContent = size(file.size);
  document.querySelector("[data-you-size]").textContent = size(file.size);
  say("Your photo is on board. It stays on this device: nothing was uploaded.");
}

$("seat-pick").addEventListener("click", () => $("seat-file").click());
$("seat-file").addEventListener("change", (e) => board(e.target.files[0]));
addEventListener("dragover", (e) => e.preventDefault());
addEventListener("drop", (e) => {
  e.preventDefault();
  if (e.dataTransfer.files.length) board(e.dataTransfer.files[0]);
});
