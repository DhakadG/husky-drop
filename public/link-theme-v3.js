// The owner's colours and background picture on a drop link or an album. The
// colours are the owner's; whether text can be read on them is ours to keep.
const PLAIN = { accentColor: "#2f6bff", backgroundColor: "#eaf0f9" }; // what a link without a choice carries (src/util.js)
const PAPER = { light: "#f8f6f2", dark: "#161514" };
const INK = { light: "#191816", dark: "#f3f1ed" };
const READABLE = 4.5;
const CALM = 9; // the main text on the page, so that the paler text can be read too

// The cards, fields and lines on a page colour, as shares of the ink.
const LAYERS = { "--color-bg": 0, "--color-surface": 0.03, "--color-surface-2": 0.08, "--color-surface-raised": 0.06, "--color-border": 0.16, "--color-border-strong": 0.45, "--color-text-3": 0.76, "--color-text-2": 0.86, "--color-text": 1 };

const rgb = (hex) => {
  const s = hex.slice(1);
  const full = s.length < 6 ? [...s].map((c) => c + c).join("") : s;
  return [0, 2, 4].map((i) => parseInt(full.slice(i, i + 2), 16));
};
const light = (color) => {
  const [r, g, b] = color.map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export function contrast(a, b) {
  const [hi, lo] = [light(rgb(a)), light(rgb(b))].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}
const mix = (a, b, share) => `#${rgb(a).map((v, i) => Math.round(v + (rgb(b)[i] - v) * share).toString(16).padStart(2, "0")).join("")}`;

// `color`, moved towards `end` until it stands out enough from `other`.
function moved(color, end, other, enough) {
  const steps = Array.from({ length: 21 }, (_, i) => mix(color, end, i / 20));
  return steps.find((c) => contrast(c, other) >= enough) || end;
}
export const readable = (color, paper, ink) => moved(color, ink, paper, READABLE);
const onIt = (color) => (contrast(color, "#ffffff") >= contrast(color, "#000000") ? "#ffffff" : "#000000");
const chosen = (theme, key) => (/^#([\da-f]{3}|[\da-f]{6})$/i.test(theme[key] || "") && theme[key].toLowerCase() !== PLAIN[key] ? theme[key] : "");

// { scheme, values: { token: colour } }. A page colour decides between light and dark by itself.
export function colours(theme) {
  const wish = chosen(theme, "backgroundColor");
  const accent = chosen(theme, "accentColor");
  const scheme = wish && (contrast(wish, INK.light) >= contrast(wish, INK.dark) ? "light" : "dark");
  const page = wish && moved(wish, scheme === "light" ? "#ffffff" : "#000000", INK[scheme], CALM);
  const values = page ? Object.fromEntries(Object.entries(LAYERS).map(([token, share]) => [token, mix(page, INK[scheme], share)])) : {};
  if (!accent) return { scheme, values };
  const of = (way) => readable(accent, page || PAPER[way], INK[way]);
  const [a, b] = [of(scheme || "light"), of(scheme || "dark")];
  const both = (change) => `light-dark(${change(a, "light")}, ${change(b, "dark")})`;
  const deeper = (share) => both((c, way) => mix(c, INK[way], share));
  return { scheme, values: {
    ...values, "--color-accent": both((c) => c), "--color-focus-ring": both((c) => c), "--color-accent-hover": deeper(0.12), "--color-accent-pressed": deeper(0.24),
    "--color-accent-text": both(onIt), "--color-selection": both((c, way) => `${c}${way === "light" ? "29" : "33"}`),
  } };
}

// The drop page has two halves: a yellow board in the page colour and a blue
// coach in the accent. Each gets the ink that can be read on it.
const STATION = { board: "#ffcb05", coach: "#1d3f94" };
const ALERTS = { "--color-ok": ["#14532d", "#8fe3b0"], "--color-warn": ["#6b3a00", "#ffd873"], "--color-err": ["#a01a10", "#ffb3a8"] };
function half(wish) {
  const dark = contrast(wish, "#14120c") >= contrast(wish, "#ffffff"); // dark ink
  const ink = dark ? "#14120c" : "#ffffff";
  const paper = moved(wish, dark ? "#ffffff" : "#000000", ink, CALM);
  return { dark, ink, paper, at: (share) => mix(paper, ink, share) };
}
function tokens({ dark, ink, at }, press) {
  const alerts = Object.entries(ALERTS).map(([token, pair]) => [token, readable(pair[dark ? 0 : 1], at(0.08), ink)]);
  return {
    "--color-text": ink, "--color-text-2": at(0.86), "--color-text-3": at(0.76), "--color-surface": at(0.08), "--color-surface-raised": at(0.08), "--color-surface-2": at(0.16), "--color-border": at(0.3), "--color-border-strong": at(0.65),
    "--color-accent": press, "--color-accent-hover": mix(press, ink, 0.14), "--color-accent-pressed": mix(press, ink, 0.24), "--color-accent-text": onIt(press), "--color-focus-ring": press, "--color-selection": `${press}38`,
    ...Object.fromEntries(alerts),
  };
}

// { page, board, coach }: the tokens of each, or null when the owner chose nothing.
export function stationColours(theme) {
  const [page, accent] = [chosen(theme, "backgroundColor"), chosen(theme, "accentColor")];
  if (!page && !accent) return null;
  const board = half(page || STATION.board);
  const coach = half(accent || STATION.coach);
  const press = contrast(board.paper, coach.paper) >= 3 ? board.paper : coach.ink;
  return {
    page: {
      "--st-yellow": board.paper, "--st-blue": coach.paper, "--st-ink": board.ink,
      "--board-ink": board.ink, "--board-ink-lift": board.at(0.86), "--board-soft": board.at(0.86), "--board-lift": board.at(0.14), "--board-line": board.at(0.65), "--board-bone": board.at(0.14), "--board-lit": board.ink, "--board-focus": board.ink,
      "--coach-ink": coach.ink, "--coach-soft": coach.at(0.86), "--coach-pale": coach.at(0.76), "--coach-line": coach.at(0.3), "--coach-edge": coach.at(0.65), "--coach-lift": coach.at(0.14), "--coach-on": coach.paper,
      "--press": press, "--press-lift": mix(press, coach.ink, 0.14), "--press-ink": onIt(press),
    },
    board: tokens(board, board.ink),
    coach: tokens(coach, press),
  };
}

// A browser without light-dark() gets the one colour that fits now.
export const plainColour = (value, dark) => value.replace(/^light-dark\((.+), (.+)\)$/, dark ? "$2" : "$1");
const isDark = () => /dark/.test(document.documentElement.style.colorScheme || document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : ""));

function put(el, values) {
  const knows = CSS.supports("color", "light-dark(#000, #fff)");
  for (const [token, value] of Object.entries(values)) el.style.setProperty(token, knows ? value : plainColour(value, isDark()));
}

export function paintStation(theme) {
  const all = stationColours(theme);
  if (all) {
    put(document.documentElement, all.page);
    put(document.body, all.page);
    for (const el of document.querySelectorAll(".st-board")) put(el, all.board);
    for (const el of document.querySelectorAll(".st-coach")) put(el, all.coach);
  }
  paintPicture(theme);
}

export function paintTheme(theme) {
  const { scheme, values } = colours(theme);
  if (scheme) document.documentElement.style.colorScheme = scheme;
  put(document.documentElement, values);
  paintPicture(theme);
}

function paintPicture(theme) {
  if (!/^https?:/i.test(theme.backgroundUrl || "")) return;
  document.documentElement.style.setProperty("--link-picture", `url("${new URL(theme.backgroundUrl).href.replace(/["\\\n]/g, encodeURIComponent)}")`);
  document.body.classList.add("has-picture");
}
