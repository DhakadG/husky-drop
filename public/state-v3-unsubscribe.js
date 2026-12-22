// unsubscribe-v3.html: stops the album e-mails, and takes that back.
const $ = (id) => document.getElementById(id);
let stopped = false;

$("stop-go").addEventListener("click", async () => {
  const button = $("stop-go");
  button.disabled = true;
  const r = await fetch(`${location.pathname}${location.search}${stopped ? "&on=1" : ""}`, { method: "POST" }).catch(() => null);
  button.disabled = false;
  if (!r?.ok) {
    $("stop-text").textContent = r?.status === 400 ? "This link is not complete. Open it from the e-mail again." : "That didn’t work. Check your connection and try again.";
    return;
  }
  stopped = !stopped;
  $("stop-title").textContent = stopped ? "You won’t get these e-mails" : "The e-mails are on again";
  $("stop-text").textContent = stopped ? "Your links keep working." : "At most one a day for each album with new photos.";
  button.textContent = stopped ? "Turn them on again" : "Stop these e-mails";
});
