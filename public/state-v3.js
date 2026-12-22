// Arukura v3 state page: one template for every link that cannot open, plus
// the site's own 404. No engine imports, so any v3 page can use it: call
// showState(stateKind(status, link, error), link) with a #state3 element.

// HTTP status + public link metadata -> which state page, or "" when the link
// can open. `status` 0 means the request never got an answer.
export function stateKind(status, link, error = "", now = Date.now()) {
  if (status === 0) return "offline";
  if (status === 404) return "notfound";
  if (status === 429) return "ratelimit";
  if (status === 403) return /paused/.test(error) ? "paused" : "banned";
  if (status === 410) return link?.expiresAt && link.expiresAt < now ? "expired" : "closed";
  if (status >= 400 || !link) return "error";
  if (link.state === "archived") return "closed";
  if (link.state === "expired" || link.expired) return "expired";
  if (link.budgetHit) return "budget"; // a budget stop is also "paused"
  if (link.paused || link.state === "paused") return "paused";
  if (link.driveDown) return "drive";
  return link.driveFull ? "full" : "";
}

const HOME = { icon: "arrow-right", label: "Go to Arukura", href: "/" };
const RETRY = { icon: "retry", label: "Try again" };
const CHECK = { icon: "retry", label: "Check again" };
const REPORT = { icon: "alert", label: "Report a problem", report: true };

// Without a contact link the service cannot reach the owner, so "Ask Lena" is a
// sentence here and the button does something the page can really do.
export function stateCopy(kind, link, wait = 60, share = false) {
  const who = link?.ownerName || "";
  const Who = who || "The owner";
  const ask = who || "whoever sent it";
  const drive = who ? `${who}’s Drive` : "Google Drive";
  const album = link?.label || "This link";
  const on = link?.expiresAt ? ` on ${new Date(link.expiresAt).toLocaleDateString(undefined, { day: "numeric", month: "short" })}` : "";
  // A gallery visitor never sent anything, so these say nothing about uploads.
  const gallery = {
    expired: `${album} closed${on}. Ask ${ask} for a new link.`,
    closed: `${Who} closed this album. Ask ${ask} for a new link.`,
    paused: `The album is on hold for now. Ask ${ask} when it reopens.`,
    error: "This one is on our side. Try again in a moment.",
  };
  const copy = {
    missing: { art: "no-results", title: "Page not found", body: "There is nothing at this address. Check it for a typo.", action: HOME },
    notfound: { art: "not-found", title: "Link not found", body: "Check the address for a typo, or ask the person who sent it.", action: HOME },
    expired: { art: "expired", title: "This link has expired", body: `${album} closed${on}. Files already sent are safe in ${drive}. Ask ${ask} for a new link.`, action: HOME },
    closed: { art: "expired", title: "This link is closed", body: `${Who} stopped collecting files${link?.label ? ` for ${link.label}` : ""}. Everything sent before is safe. Ask ${ask} for a new link.`, action: HOME },
    paused: { art: "paused", title: who ? `${who} paused this link` : "This link is paused", body: `Uploads are on hold for now. Files you already sent are safe in ${drive}. Ask ${ask} when it reopens.`, action: CHECK },
    budget: { art: "budget", title: "This link is full", body: `It reached the limit ${who || "the owner"} set. Files that arrived are safe. ${Who} can raise the limit.`, action: CHECK },
    drive: { art: "drive-off", title: "Uploads are paused", body: `${who ? `${who}’s Drive` : "The owner’s Drive"} is unavailable. Nothing was lost. Try again later, or tell ${ask}.`, action: RETRY },
    full: { art: "budget", title: "Not accepting files right now", body: `${who ? `${who}’s Drive` : "The owner’s Drive"} is full. Files that arrived are safe. Tell ${ask}, then try again later.`, action: CHECK },
    banned: { art: "banned", title: "You can’t open this link", body: "Access from this account or device isn’t allowed. If you think this is a mistake, report it.", action: REPORT },
    ratelimit: { art: "paused", title: "Too many tries", body: "For safety, this device has to wait a moment.", action: { ...RETRY, quiet: true }, wait },
    offline: { art: "offline", title: "Can’t reach this link", body: "Check your connection, then try again.", action: RETRY },
    error: { art: "drive-off", title: "Something went wrong", body: "This one is on our side. Try again in a moment. Nothing you sent is lost.", action: RETRY },
  }[kind];
  return share && gallery[kind] ? { ...copy, body: gallery[kind] } : copy;
}

// Static markup; every value goes in with textContent.
const FRAME = `<img class="s3-art" alt="" width="96" height="96" /><span class="s3-chip t-caption"></span><h1 class="s3-title"></h1><p class="s3-body t-body"></p><a class="c-button"><svg class="ico3" aria-hidden="true"><use></use></svg><span></span></a>`;

export function showState(kind, link, { wait, report, share } = {}) {
  const c = stateCopy(kind, link, wait, share);
  const el = document.getElementById("state3");
  el.innerHTML = FRAME;
  el.dataset.kind = kind;
  el.classList.remove("hidden");
  const q = (s) => el.querySelector(s);
  q("img").src = `/art-v3/${c.art}.svg`;
  const chip = link ? [link.ownerName, link.label].filter(Boolean).join(" · ") : "";
  q(".s3-chip").textContent = chip;
  q(".s3-chip").classList.toggle("hidden", !chip);
  q("h1").textContent = c.title;
  q(".s3-body").textContent = c.body;
  document.title = `${c.title} · Arukura`;

  let button = q(".c-button");
  if (!c.action.href) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "c-button";
    b.append(...button.childNodes);
    button.replaceWith(b);
    button = b;
    b.addEventListener("click", c.action.report ? report : () => location.reload());
  } else button.href = c.action.href;
  button.classList.add(c.action.report || c.action.quiet ? "is-secondary" : "is-primary");
  button.querySelector("use").setAttribute("href", `/icons-v3.svg#${c.action.icon}`);
  button.querySelector("span").textContent = c.action.label;
  if (["expired", "closed", "paused", "budget"].includes(kind)) {
    button.after(...contact(link));
    // It stopped while the page was open, and an open link carries no contact address.
    if (link?.state === "active" && link.slug) latest(link.slug, share).then((now) => button.isConnected && button.after(...contact(now)));
  }
  if (c.wait) countdown(button, q(".s3-body"), c.wait);
}

const latest = (slug, share) => fetch(`/api/${share ? "share/meta" : "link"}/${encodeURIComponent(slug)}`).then((r) => (r.ok ? r.json() : null)).catch(() => null);

// The server only stores mailto: and https: links; anything else is not made clickable.
function contact(link) {
  if (!/^(mailto:|https:\/\/)/.test(link?.ownerContact || "")) return [];
  const a = document.createElement("a");
  Object.assign(a, { className: "c-button is-secondary s3-contact", href: link.ownerContact, rel: "noopener noreferrer", textContent: `Message ${link.ownerName || "the owner"}` });
  if (!link.ownerContact.startsWith("mailto:")) a.target = "_blank";
  return [a];
}

function countdown(button, text, wait) {
  const until = Date.now() + wait * 1000;
  const tick = () => {
    const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
    button.disabled = left > 0;
    text.textContent = left ? `For safety, this device can try again in ${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}.` : "You can try again now.";
    if (!left) clearInterval(timer);
  };
  const timer = setInterval(tick, 1000);
  tick();
}
