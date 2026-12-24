// The map of the library (/library/map): where photos were taken, in groups that open closer.
// Nothing is loaded from a map service, so nobody learns the places.
import { $, h, i3 } from "./admin-dom-v3.js";
import { count, isVideo, thumb } from "./library-data-v3.js";
import { drawNotes, indexFailed, stage } from "./library-found-v3.js";
import { index } from "./library-index-v3.js";
import { boxOf, fit, groups, isSpot, lines, placed, scaleBar } from "./library-map-data-v3.js";
import { askAddress, find, folderLine, readAsk, tally } from "./library-search-data-v3.js";
import { bones } from "./library-view-v3.js";

const inBox = (box) => ({ ...readAsk(""), at: box.join() });
const link = (cls, href, ...kids) => {
  const a = Object.assign(h("a", cls, ...kids), { href });
  a.dataset.go = "";
  return a;
};
const picture = (f) => {
  const img = Object.assign(h("img"), { src: thumb(f), alt: "", loading: "lazy" });
  img.addEventListener("error", () => img.replaceWith(i3("image")));
  return img;
};

function paper(view, width, height) {
  const canvas = Object.assign(h("canvas"), { width: width * devicePixelRatio, height: height * devicePixelRatio });
  const c = canvas.getContext("2d");
  const style = getComputedStyle($("map-box"));
  c.scale(devicePixelRatio, devicePixelRatio);
  c.strokeStyle = style.borderTopColor;
  c.fillStyle = style.color;
  c.font = `11px ${style.fontFamily}`;
  const { lats, lons } = lines(view);
  const line = (x0, y0, x1, y1) => {
    c.beginPath();
    c.moveTo(x0, y0);
    c.lineTo(x1, y1);
    c.stroke();
  };
  const name = (n, [plus, minus]) => `${Number(Math.abs(n).toFixed(3))}°${n > 0 ? plus : n < 0 ? minus : ""}`;
  for (const lat of lats) {
    const y = Math.round(view.put([lat, 0])[1]) + 0.5;
    line(0, y, width, y);
    c.fillText(name(lat, "NS"), 8, y - 5);
  }
  for (const lon of lons) {
    const x = Math.round(view.put([0, lon])[0]) + 0.5;
    line(x, 0, x, height);
    c.fillText(name(lon, "EW"), x + 5, 14);
  }
  return canvas;
}

// A group opens closer until its photos are within a walk; then they show as photos.
const target = ({ files, box }, all) => (files.length === all || isSpot(box) ? askAddress(inBox(box)) : `/library/map?at=${box.join()}`);
const coverOf = (files) => files.find((f) => f.thumb && !isVideo(f)) || files.find((f) => f.thumb) || files[0];

function drawMarks(files) {
  const box = $("map-box");
  const { clientWidth: width, clientHeight: height } = box;
  if (!width) return;
  const view = fit(boxOf(files), width, height);
  const found = groups(files, view).map((g) => ({ ...g, href: target(g, files.length), cover: coverOf(g.files), name: folderLine(g.files, index.data) || "Photos" }));
  const bar = scaleBar(view);
  const scale = h("span", "b3-map-scale t-caption", bar.text);
  scale.style.width = `${bar.width}px`;
  // The cards below are the same links, with names. So the map is for the eye and the pointer.
  const marks = found.map((g) => {
    const a = link("b3-mark", g.href, picture(g.cover), ...(g.files.length > 1 ? [h("span", "t-caption", g.files.length.toLocaleString("en"))] : []));
    Object.assign(a, { tabIndex: -1, title: `${g.name}: ${tally(g.files)}` });
    Object.assign(a.style, { left: `${g.x}px`, top: `${g.y}px` });
    return a;
  });
  box.replaceChildren(paper(view, width, height), ...marks.reverse(), scale);
  $("cards").replaceChildren(...found.map((g) => link("c-folder-card", g.href, h("span", "c-folder-card-thumb", picture(g.cover)), h("span", "c-folder-card-text", h("span", "c-folder-card-title t-label", g.name), h("span", "c-folder-card-meta t-caption", tally(g.files))), i3("chevron-right", "c-folder-card-chevron"))));
}

let shown = null;
let drawnAt = "";
const size = () => `${$("map-box").clientWidth} ${$("map-box").clientHeight}`;
new ResizeObserver(() => {
  if (!shown || $("map").hidden || size() === drawnAt) return;
  drawnAt = size();
  drawMarks(shown);
}).observe($("map-box"));

function noPlaces(waiting, { at }) {
  const back = at ? [link("c-button is-secondary", "/library/map", "Whole map")] : [];
  if (waiting) return stage("map-pin", "The places are on their way", `Arukura reads your Drive each night. The next read brings the places of ${count(waiting, "photo", "photos")}.`, ...back);
  stage("map-pin", "No places yet", at ? "No photo here has a place any more." : "Photos taken with location on show here.", ...back);
}

export function drawMap(view) {
  $("bones").hidden = true;
  $("stage").replaceChildren();
  drawNotes();
  $("title").textContent = "Map";
  if (!index.data) {
    if (index.error) return indexFailed();
    bones(false);
    return void ($("bones").hidden = false);
  }
  const all = find(index.data, { ...readAsk(""), at: "" }).files.filter((f) => f.gps);
  const files = find(index.data, view.ask).files.filter((f) => placed(f) && !f.hid);
  const waiting = all.filter((f) => !placed(f)).length;
  const later = waiting ? `${count(waiting, "more photo")} after the next nightly read` : "";
  $("sum").textContent = files.length ? [tally(files), later].filter(Boolean).join(" · ") : "";
  $("map").hidden = $("cards").hidden = !files.length;
  shown = files;
  if (!files.length) return noPlaces(waiting, view.ask);
  drawnAt = size();
  drawMarks(files);
  $("map-acts").replaceChildren(...(view.ask.at ? [link("c-button is-secondary is-s", "/library/map", i3("globe"), "Whole map"), link("c-button is-ghost is-s", askAddress(view.ask), i3("images"), `Show ${tally(files)}`)] : []));
}
