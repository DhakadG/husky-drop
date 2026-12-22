// Quiet music for the slideshow, made in the browser: slow chords, no file and no licence.
const CHORDS = [[220, 277.18, 329.63, 415.3], [185, 220, 277.18, 329.63], [146.83, 220, 277.18, 369.99], [164.81, 207.65, 246.94, 369.99]];
const SECONDS = 8;
const LOUD = 0.05;

export function createMusic() {
  const audio = new AudioContext();
  const out = audio.createGain();
  const soft = audio.createBiquadFilter();
  Object.assign(soft, { type: "lowpass" }).frequency.value = 900;
  soft.connect(out).connect(audio.destination);
  let step = 0;
  let next = audio.currentTime;

  function note(pitch, at) {
    const tone = audio.createOscillator();
    const swell = audio.createGain();
    tone.type = "triangle";
    tone.frequency.value = pitch;
    swell.gain.setValueAtTime(0, at);
    swell.gain.linearRampToValueAtTime(LOUD, at + SECONDS / 3);
    swell.gain.linearRampToValueAtTime(0, at + SECONDS + 2); // into the next chord
    tone.connect(swell).connect(soft);
    tone.start(at);
    tone.stop(at + SECONDS + 2);
  }
  function plan() {
    while (next < audio.currentTime + SECONDS) {
      const at = next;
      CHORDS[step % CHORDS.length].forEach((pitch) => note(pitch, at));
      step += 1;
      next += SECONDS;
    }
  }
  plan();
  const timer = setInterval(plan, 2000); // the clock stands still while suspended
  return {
    play: () => audio.resume(),
    pause: () => audio.suspend(),
    stop() {
      clearInterval(timer);
      return audio.close();
    },
  };
}
