// "On this day" above the timeline: one card for each earlier year with photos of today's date.
import { $, h } from "./admin-dom-v3.js";
import { index } from "./library-index-v3.js";
import { askAddress, onThisDay, readAsk } from "./library-search-data-v3.js";
import { thumb } from "./library-data-v3.js";

function card({ ago, name, date, cover }) {
  const img = Object.assign(h("img"), { src: thumb(cover), alt: "", loading: "lazy" });
  const el = Object.assign(h("a", "b3-day", img, h("span", "t-label", ago), h("span", "t-caption", name)), { href: askAddress({ ...readAsk(""), from: date, to: date }) });
  img.addEventListener("error", () => { img.style.visibility = "hidden"; }); // the day is still there to open
  el.dataset.go = "";
  return el;
}

let drawn = ""; // a redraw must not ask for the pictures again

export function drawDay(on) {
  const years = on && index.data ? onThisDay(index.data) : [];
  const box = $("this-day");
  // Who has scrolled before it was there is reading: nothing pushes the photos down.
  if (!years.length || (!drawn && scrollY > 200)) return void (box.hidden = true);
  const now = years.map((y) => `${y.date} ${y.cover.id} ${y.cover.rev}`).join();
  if (now !== drawn) $("this-day-list").replaceChildren(...years.map(card));
  drawn = now;
  box.hidden = false;
}
