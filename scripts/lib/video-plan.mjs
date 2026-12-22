// How one video becomes the copy that plays in the browser. No ffmpeg here, so the
// numbers can be tested. A change that makes better copies raises COPY_VERSION in
// src/previews.js, and the nightly runs then make the old ones again.

export const BUDGET_PREVIEW_BYTES = 78 * 1024 * 1024; // of the 90 MB that a request may carry
const REMUX_BPS = 8_200_000;

// Measured on a 4K portrait clip with grain: the old copy (1280 wide, whatever the height, at
// 2.4 Mbps) scored VMAF 80, a 720p one at 4 Mbps 81, and this one 90 for a third more time.
const FULL = { side: 1080, crf: 21, video: 8_000_000, audio: 128_000 };

// A long video gets fewer pixels too: a small clean picture beats a large broken one.
const LONG = [
  { over: 8_128_000, ...FULL },
  { over: 3_500_000, side: 1080, crf: 22, audio: 128_000 },
  { over: 1_200_000, side: 720, crf: 24, audio: 96_000 },
  { over: 300_000, side: 480, crf: 28, audio: 64_000 },
  { over: 120_000, side: 360, crf: 30, audio: 48_000 },
  { over: 0, side: 240, crf: 32, audio: 32_000 },
];

export function planCopy(duration) {
  if (!(duration > 0)) return FULL;
  const total = Math.floor((BUDGET_PREVIEW_BYTES * 8) / duration);
  const { over: _, ...plan } = LONG.find(({ over }) => total >= over);
  return { ...plan, video: Math.max(40_000, Math.min(FULL.video, total - plan.audio)) };
}

// The short side is the limit, so a portrait video gets as many pixels as a landscape one.
const fitShort = (side) => `scale=w='if(gt(iw,ih),-2,trunc(min(${side},iw)/2)*2)':h='if(gt(iw,ih),trunc(min(${side},ih)/2)*2,-2)':flags=lanczos`;
const HDR = new Set(["arib-std-b67", "smpte2084"]); // HLG of phones, and PQ
// Without this an HDR video looks grey, and its skies fall apart into bands.
const TO_SDR = "zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv";

export function filters(side, transfer) {
  return [fitShort(side), ...(HDR.has(transfer) ? [TO_SDR] : []), "format=yuv420p"].join(",");
}
export const colourTags = (transfer) => (HDR.has(transfer) ? ["-color_primaries", "bt709", "-color_trc", "bt709", "-colorspace", "bt709"] : []);

const playsSound = (p) => !p.hasAudio || ["aac", "mp3"].includes(p.audioCodec);
const playsPicture = (p) => p.videoCodec === "h264" && p.pixels === "yuv420p" && !HDR.has(p.transfer);
const smallEnough = (p) => p.width > 0 && Math.min(p.width, p.height) <= FULL.side && Math.max(p.width, p.height) <= 2560
  && p.bitrate > 0 && p.bitrate <= REMUX_BPS && (p.duration * p.bitrate) / 8 <= BUDGET_PREVIEW_BYTES;

// True when every browser plays the original as it is: then it is copied, not encoded again.
export const fitsAsIs = (p) => playsPicture(p) && playsSound(p) && smallEnough(p);
