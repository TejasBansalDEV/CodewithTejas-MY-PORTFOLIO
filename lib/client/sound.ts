"use client";
/** Small sounds made from scratch with Web Audio. Off until someone asks. */
let ac: AudioContext | null = null;
const on = () => localStorage.getItem("sound") === "on";

function burst(length: number, freq: number, q: number, gain: number, after = 0) {
  if (!on()) return;
  ac ??= new AudioContext();
  if (ac.state === "suspended") void ac.resume();
  const n = Math.floor(ac.sampleRate * length);
  const buf = ac.createBuffer(1, n, ac.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 3;
  const src = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  src.buffer = buf;
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.value = gain;
  src.connect(f).connect(g).connect(ac.destination);
  src.start(ac.currentTime + after);
}
export const sounds = {
  key: () => burst(0.045, 1700 + Math.random() * 900, 1.2, 0.09),
  lamp: () => {
    burst(0.03, 2600, 3, 0.5);
    burst(0.05, 900, 2, 0.45, 0.035);
  },
  paper: () => burst(0.28, 3200, 0.5, 0.12),
  robot: () => [660, 880, 990].forEach((f, i) => burst(0.09, f, 24, 1.6, i * 0.09)),
};
