import { expect, it } from "vitest";
import { classifyAudioRole } from "./audioRole";

const RATE = 8000;
const make = (seconds: number, f: (t: number) => number) => Float32Array.from({ length: seconds * RATE }, (_, i) => f(i / RATE));
const add = (...xs: Float32Array[]) => xs[0].map((v, i) => xs.reduce((s, x, k) => s + (k ? x[i] : 0), v));
const gain = (x: Float32Array, g: number) => x.map((v) => v * g);
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Someone talking: syllables of uneven length, each a buzz whose pitch
 * glides, in words with short pauses and sentences with longer ones. */
function voice(seconds: number, seed = 1) {
  const r = rng(seed), out = new Float32Array(seconds * RATE);
  for (let t = 0.3, n = 0; t < seconds - 0.5; n++) {
    const long = 0.09 + 0.14 * r(), from = 110 + 50 * r(), to = from * (0.8 + 0.35 * r()), loud = 0.5 + 0.5 * r();
    let phase = 0;
    for (let i = 0; i < long * RATE; i++) {
      const u = i / RATE / long, f = from + (to - from) * u;
      phase += (2 * Math.PI * f) / RATE;
      let v = 0;
      for (let h = 1; h <= 12; h++) v += Math.sin(h * phase) / (1 + Math.abs(h - 4));
      out[Math.floor(t * RATE) + i] += 0.12 * loud * Math.sin(Math.PI * u) * v;
    }
    t += long + (n % 11 === 10 ? 0.5 + 0.4 * r() : n % 3 === 2 ? 0.08 + 0.12 * r() : 0.02 + 0.03 * r());
  }
  return out;
}

const CHORDS = [[220, 261.63, 329.63], [174.61, 220, 261.63], [261.63, 329.63, 392], [196, 246.94, 293.66]];
/** Four chords in turn, each held `bar` seconds. */
const chords = (seconds: number, bar = 2) => make(seconds, (t) => {
  const u = t % bar;
  return CHORDS[Math.floor(t / bar) % 4].reduce((s, f) => s + 0.06 * (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(4 * Math.PI * f * t)), 0) * Math.min(1, u / 0.02, (bar - u) / 0.05);
});
/** Kick, snare and hat at 120 BPM. */
function drums(seconds: number) {
  const r = rng(9);
  return make(seconds, (t) => {
    const k = t % 1, s = (t + 0.5) % 1, h = t % 0.25, noise = r() * 2 - 1;
    return 0.6 * Math.sin(2 * Math.PI * 60 * k) * Math.exp(-k / 0.08) + 0.35 * noise * Math.exp(-s / 0.05) + 0.1 * noise * Math.exp(-h / 0.015);
  });
}
/** A tune sung over it: long notes with vibrato, a breath between lines. */
const singing = (seconds: number) => make(seconds, (t) => {
  const n = Math.floor(t / 0.5), u = t % 0.5, f = [440, 494, 523, 587, 523, 494, 440, 0][n % 8];
  let v = 0;
  for (let h = 1; h <= 5; h++) v += Math.sin(2 * Math.PI * h * f * t + 0.3 * h * Math.sin(2 * Math.PI * 5.5 * t)) / h;
  return f ? 0.12 * v * Math.min(1, u / 0.04, (0.5 - u) / 0.06) : 0;
});
const noise = (seconds: number, seed = 4) => { const r = rng(seed); return make(seconds, () => 0.1 * (r() * 2 - 1)); };
const role = (x: Float32Array) => classifyAudioRole(x, RATE).role;

it("calls a song music: with drums, sung over them, and of held chords alone", () => {
  expect(role(add(chords(16), drums(16)))).toBe("music");
  expect(role(add(chords(16), drums(16), singing(16)))).toBe("music");
  expect(role(chords(16))).toBe("music");
});

it("calls talking speech at any level, over a hum, over a room and over quiet music", () => {
  const v = voice(16);
  expect(role(v)).toBe("dialog");
  expect(role(gain(v, 0.1))).toBe("dialog");
  expect(role(add(v, make(16, (t) => 0.15 * Math.sin(2 * Math.PI * 60 * t))))).toBe("dialog");
  expect(role(add(v, gain(noise(16), 0.05)))).toBe("dialog");
  expect(role(add(v, gain(add(chords(16), drums(16)), 0.1)))).toBe("dialog");
});

it("never calls a voice under loud music speech", () => {
  expect(role(add(gain(voice(16), 0.3), chords(16), drums(16)))).not.toBe("dialog");
});

it("leaves what is neither unset: noise, a swell of it, a steady tone, a beep, silence, a short effect", () => {
  expect(role(noise(12))).toBeUndefined();
  expect(role(noise(12).map((v, i) => v * (0.3 + 0.7 * Math.sin((Math.PI * i) / (6 * RATE)) ** 2)))).toBeUndefined();
  expect(role(make(12, (t) => 0.3 * Math.sin(2 * Math.PI * 180 * t)))).toBeUndefined();
  expect(role(make(12, (t) => (t % 1 < 0.1 ? 0.3 * Math.sin(2 * Math.PI * 1000 * t) : 0)))).toBeUndefined();
  expect(role(new Float32Array(8 * RATE))).toBeUndefined();
  expect(role(chords(2))).toBeUndefined();
});

it("listens to a minute at most, and says why", () => {
  const g = classifyAudioRole(chords(65), RATE);
  expect(g.seconds).toBe(60);
  expect(g.reason).toMatch(/music/i);
  expect(classifyAudioRole(noise(8), RATE).reason).toMatch(/unset/);
});
