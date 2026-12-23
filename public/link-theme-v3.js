// The owner's colours and background picture on a drop link or an album. The
// colours are the owner's; whether text can be read on them is ours to keep.
const PLAIN = { accentColor: "#2f6bff", backgroundColor: "#eaf0f9" }; // what a link without a choice carries (src/util.js)
const PAPER = { light: "#f8f6f2", dark: "#161514" };
const INK = { light: "#191816", dark: "#f3f1ed" };
const READABLE = 4.5;
const CALM = 9; // the main text on the page, so that the paler text can be read too

// The cards, fields and lines on a page colour, as shares of the ink.
const LAYERS = { "--color-bg": 0, "--color-surface": 0.03, "--color-surface-2": 0.08, "--color-surface-raised": 0.06, "--color-border": 0.16, "--color-border-strong": 0.45 };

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

export function paintTheme(theme) {
  const root = document.documentElement;
  const { scheme, values } = colours(theme);
  if (scheme) root.style.colorScheme = scheme;
  for (const [token, value] of Object.entries(values)) root.style.setProperty(token, value);
  if (!/^https?:/i.test(theme.backgroundUrl || "")) return;
  root.style.setProperty("--link-picture", `url("${new URL(theme.backgroundUrl).href.replace(/["\\\n]/g, encodeURIComponent)}")`);
  document.body.classList.add("has-picture");
}
