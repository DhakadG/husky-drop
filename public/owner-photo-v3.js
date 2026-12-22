// The owner's initial in a round badge, with their photo on top when there is one.
export function paintAvatar(el, initial, photo) {
  const now = `${initial} ${photo || ""}`;
  if (el.dataset.now === now) return; // painted again on every refresh; the picture must not blink
  el.dataset.now = now;
  el.textContent = initial;
  if (!photo) return;
  const img = Object.assign(document.createElement("img"), { alt: "", src: photo, className: "o3-photo" });
  img.addEventListener("error", () => img.remove());
  el.append(img);
}
