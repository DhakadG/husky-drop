// The owner's initial in a round badge, with their photo on top when there is one.
const SIDE = 256;
// The middle of a picture as a small square JPEG. Throws when the browser cannot read it.
export async function squareJpeg(file) {
  const picture = await createImageBitmap(file);
  const side = Math.min(picture.width, picture.height);
  const canvas = Object.assign(document.createElement("canvas"), { width: SIDE, height: SIDE });
  const ink = canvas.getContext("2d");
  ink.fillStyle = "#fff"; // a JPEG has no transparent parts
  ink.fillRect(0, 0, SIDE, SIDE);
  ink.drawImage(picture, (picture.width - side) / 2, (picture.height - side) / 2, side, side, 0, 0, SIDE, SIDE);
  picture.close();
  return canvas.toDataURL("image/jpeg", 0.85);
}

export function paintAvatar(el, initial, photo) {
  const now = `${initial} ${photo || ""}`;
  if (el.dataset.now === now) return; // painted again on every refresh; the picture must not blink
  el.dataset.now = now;
  el.textContent = initial;
  if (!photo) return;
  const img = Object.assign(document.createElement("img"), { alt: "", src: photo, className: "o3-photo" });
  img.addEventListener("error", () => {
    img.remove();
    if (el.dataset.now === now) delete el.dataset.now; // the next paint tries again
  });
  el.append(img);
}
