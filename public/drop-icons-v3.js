// The drop page's v2 icon names mapped to the v3 sprite (icons-v3.svg).
// The engine modules ask for v2 (Lucide) names; on the v3 page those calls
// are redirected here. A name missing from the map keeps the v2 sprite, so
// nothing breaks while later PRs reskin the rest. scripts/drop-v3-test.mjs
// checks every target exists in docs/v3/tokens-v3.json.
export const ICON3 = {
  "alert-triangle": "alert",
  "arrow-left": "arrow-left",
  "check": "check",
  "circle-alert": "alert",
  "circle-check": "check-circle",
  "clock": "clock",
  "cloud-upload": "upload",
  "eye": "eye",
  "eye-off": "eye-off",
  "film": "video",
  "folder-plus": "folder-plus",
  "image": "images",
  "info": "info",
  "loader-circle": "refresh",
  "lock-keyhole": "lock",
  "log-in": "arrow-right",
  "pause": "pause",
  "play": "play",
  "plus": "plus",
  "refresh-cw": "retry",
  "rotate-ccw": "retry",
  "triangle-alert": "alert",
  "user-round": "user",
  "wifi-off": "wifi-off",
  "x": "close",
};
