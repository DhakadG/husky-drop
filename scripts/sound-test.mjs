// Sounds: only after a real press, never while switched off, and short and quiet.
import assert from "node:assert/strict";

const listeners = {};
const store = new Map();
const videos = [];
const made = [];
const toggle = { dataset: { sound: "off" }, setAttribute: () => {}, querySelector: () => null, closest: () => toggle, hasAttribute: () => true };
const node = { gain: { setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} }, frequency: { exponentialRampToValueAtTime() {} }, connect: (to) => to, start() {}, stop() {} };
Object.assign(globalThis, {
  addEventListener: (type, run) => { listeners[type] = run; },
  document: { querySelectorAll: (what) => (what === "video" ? videos : [toggle]), querySelector: () => null },
  localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
  AudioContext: class { currentTime = 0; resume = async () => {}; suspend = async () => {}; },
  OscillatorNode: function (ctx, { frequency }) { made.push(frequency); return node; },
  GainNode: function () { return node; },
});
const { sound, SOUNDS } = await import("../public/sound-v3.js");
const heard = async () => { await new Promise((r) => setTimeout(r, 60)); return made.splice(0); };
const button = { dataset: {}, closest: () => button, hasAttribute: () => false };
const press = (target, isTrusted = true) => listeners.click({ isTrusted, target });

press(button);
assert.deepEqual(await heard(), [], "a guest hears nothing until asked for");
press(toggle);
assert.deepEqual(await heard(), [620, 930], "switching on is heard");
assert.equal(store.get("arukura-sound"), "1");
press(button);
assert.deepEqual(await heard(), [1500]);
press(button, false);
assert.deepEqual(await heard(), [], "a press by a script is silent");
videos.push({ paused: false, muted: false });
press(button);
assert.deepEqual(await heard(), [], "nothing over a video");
videos.length = 0;
sound("done", true);
assert.equal((await heard()).length, 3);
press(toggle);
press(button);
assert.deepEqual(await heard(), [], "off is off");
for (const [name, tones] of Object.entries(SOUNDS)) for (const [, , length, loud, delay = 0] of tones) assert.ok(length + delay < 0.4 && loud <= 0.07, name);
console.log("sound-test: ok");
process.exit(0);
