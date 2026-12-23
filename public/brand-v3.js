// The logo moves for two seconds, every twelve. A timer and no endless CSS animation: that one kept the
// page at work twelve times a second, also while the logo stood still.
function move() {
  if (document.hidden || document.querySelector("dialog[open]")) return;
  const logos = document.querySelectorAll(".d3-brand");
  for (const el of logos) el.classList.add("is-moving");
  setTimeout(() => { for (const el of logos) el.classList.remove("is-moving"); }, 2000);
}
setTimeout(move, 1500);
setInterval(move, 12_000);
