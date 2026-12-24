// Where things are on the map: the projection, the groups of photos, the scale. No DOM.
// A box is [south, west, north, east] in degrees.

const WIDE = 85; // the map projection has no poles
const LEAST = 0.01; // the smallest piece of the world that fills the map, in degrees: about a kilometre
const APART = 84; // two groups are never closer than this, in pixels: a picture and some air

const north = (y) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;
const down = (lat) => {
  const a = (Math.max(-WIDE, Math.min(WIDE, lat)) * Math.PI) / 180;
  return (1 - Math.asinh(Math.tan(a)) / Math.PI) / 2;
};
const right = (lon) => (lon + 180) / 360;

export const isSpot = ([s, w, n, e]) => n - s < LEAST && e - w < LEAST;
export const placed = (f) => Array.isArray(f.gps);

export function boxOf(files) {
  const box = [90, 180, -90, -180];
  for (const { gps: [lat, lon] } of files) {
    box[0] = Math.min(box[0], lat);
    box[1] = Math.min(box[1], lon);
    box[2] = Math.max(box[2], lat);
    box[3] = Math.max(box[3], lon);
  }
  return box;
}

// How the box fills the map: `put` gives the pixels of a place, `seen` the box of the whole picture.
export function fit([s, w, n, e], width, height, edge = 56) {
  const [x0, x1, y0, y1] = [right(w), right(e), down(n), down(s)];
  const least = LEAST / 360;
  const size = Math.min((width - 2 * edge) / Math.max(x1 - x0, least), (height - 2 * edge) / Math.max(y1 - y0, least)); // pixels for the whole world
  const [left, top] = [(x0 + x1) / 2 - width / 2 / size, (y0 + y1) / 2 - height / 2 / size];
  const back = (x, y) => [north(top + y / size), (left + x / size) * 360 - 180];
  return { size, put: ([lat, lon]) => [(right(lon) - left) * size, (down(lat) - top) * size], seen: [...back(0, height), ...back(width, 0)] };
}

// Photos close together are one group, the biggest first. Each has the box of its photos.
export function groups(files, { put }) {
  const cells = Map.groupBy(files, (f) => put(f.gps).map((n) => Math.floor(n / APART)).join());
  const made = [];
  for (const list of [...cells.values()].sort((a, b) => b.length - a.length)) {
    const [x, y] = [0, 1].map((i) => list.reduce((sum, f) => sum + put(f.gps)[i], 0) / list.length);
    const near = made.find((g) => Math.hypot(g.x - x, g.y - y) < APART);
    if (near) near.files.push(...list);
    else made.push({ x, y, files: [...list] });
  }
  return made.map((g) => ({ ...g, box: boxOf(g.files) })).sort((a, b) => b.files.length - a.files.length);
}

const STEPS = [45, 30, 15, 10, 5, 2, 1, 0.5, 0.2, 0.1, 0.05, 0.02, 0.01, 0.005, 0.002, 0.001];

// The lines of latitude and longitude, about one for each 160 pixels.
export function lines({ size, seen: [s, w, n, e] }) {
  const step = STEPS.findLast((one) => (one / 360) * size >= 120) || STEPS[0];
  const between = (from, to) => Array.from({ length: Math.max(0, Math.floor(to / step) - Math.ceil(from / step) + 1) }, (_, i) => (Math.ceil(from / step) + i) * step);
  return { lats: between(Math.max(s, -WIDE), Math.min(n, WIDE)), lons: between(Math.max(w, -180), Math.min(e, 180)) };
}

// The longest round distance that fits in 120 pixels, at the middle of the map.
export function scaleBar({ size, seen: [s, , n] }) {
  const metres = (40_075_016 * Math.cos((((s + n) / 2) * Math.PI) / 180)) / size; // of one pixel
  const most = metres * 120;
  const ten = 10 ** Math.floor(Math.log10(most));
  const long = [5, 2, 1].map((n) => n * ten).find((m) => m <= most);
  return { width: long / metres, text: long >= 1000 ? `${(long / 1000).toLocaleString("en")} km` : `${long} m` };
}
