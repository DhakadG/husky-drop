import { $ } from "./admin-dom-v3.js";
import { trialEncode } from "./admin-images-plan.js";

// "Try one photo": the original and the smaller version on top of each other. Made in this browser; nothing is stored.

const box = $("trial");
let rows = [];
let cfg = null;
let urls = [];
let asked = 0;

const STAGE = { downloading: "Reading the photo from Drive…", decoding: "Opening the photo…", encoding: "Making it smaller…" };

function clear() {
  for (const url of urls) URL.revokeObjectURL(url);
  urls = [];
  $("trial-view").hidden = true;
}

async function show(row) {
  const mine = ++asked;
  clear();
  $("trial-name").textContent = `${row.n} · ${fmtBytes(row.s)}`;
  $("trial-next").disabled = true;
  try {
    const t = await trialEncode(row, cfg, (stage) => mine === asked && ($("trial-note").textContent = STAGE[stage]));
    if (mine !== asked) return;
    urls = [t.before.blob, t.after.blob].map((b) => URL.createObjectURL(b));
    [$("trial-before").src, $("trial-after").src] = urls;
    $("trial-was").textContent = `Original · ${fmtBytes(row.s)}`;
    $("trial-is").textContent = `Smaller · ${fmtBytes(t.after.blob.size)}`;
    const saved = Math.round((1 - t.after.blob.size / row.s) * 100);
    $("trial-note").textContent = `${saved > 0 ? `${saved}% smaller` : "Not smaller"}, ${t.after.w} × ${t.after.h} pixels. The real run packs a little better.${cfg.format === "avif" ? " Shown as JPEG, because a browser can’t make AVIF." : ""}`;
    $("trial-view").hidden = false;
  } catch (error) {
    if (mine === asked) $("trial-note").textContent = `Couldn’t try this photo: ${error.message}`;
  }
  if (mine === asked) $("trial-next").disabled = rows.length < 2;
}

export function openTrial(found, nextCfg) {
  rows = found;
  cfg = nextCfg;
  $("trial-split").value = 50;
  $("trial-view").style.setProperty("--split", "50%");
  box.showModal();
  if (rows.length) return show(rows[0]);
  asked++;
  clear();
  $("trial-name").textContent = "";
  $("trial-next").disabled = true;
  $("trial-note").textContent = "A browser can only open JPEG, PNG and WebP, and these folders have none.";
}

$("trial-split").addEventListener("input", (event) => $("trial-view").style.setProperty("--split", `${event.target.value}%`));
$("trial-real").addEventListener("change", (event) => $("trial-view").classList.toggle("is-real", event.target.checked));
$("trial-next").addEventListener("click", () => show(rows[Math.floor(Math.random() * rows.length)]));
box.addEventListener("close", () => {
  asked++;
  clear();
});
