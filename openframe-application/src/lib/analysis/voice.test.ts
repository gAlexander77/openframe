import { expect, it } from "vitest";
import { fft960, resample, VoiceCleaner, voiceOf, type VoiceNet } from "./voice";

// The network answers for the model: `gain` in every band, and for the low
// bins a filter that takes the frame itself (tap 2 of 5) at that gain.
const answers = (gain: number | ((heard: Float32Array) => number)): VoiceNet => async (loudness, _low, frames) => {
  const g = typeof gain === "number" ? gain : gain(loudness);
  const filter = new Float32Array(5 * frames * 96 * 2);
  for (let i = 0; i < frames * 96; i++) filter[(2 * frames * 96 + i) * 2] = g;
  return { mask: new Float32Array(frames * 32).fill(g), filter };
};
const noise = (n: number, seed = 1) => Float32Array.from({ length: n }, () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 0.8);
const furthest = (a: Float32Array, b: Float32Array) => a.reduce((m, v, i) => Math.max(m, Math.abs(v - b[i])), 0);

it("transforms 960 points as the definition does", () => {
  const re = Float64Array.from(noise(960)), im = Float64Array.from(noise(960, 7)), x = re.slice(), y = im.slice();
  fft960(re, im);
  for (const k of [0, 1, 63, 64, 481, 959]) {
    let a = 0, b = 0;
    for (let i = 0; i < 960; i++) {
      const w = (-2 * Math.PI * i * k) / 960;
      a += x[i] * Math.cos(w) - y[i] * Math.sin(w);
      b += x[i] * Math.sin(w) + y[i] * Math.cos(w);
    }
    expect(re[k]).toBeCloseTo(a, 8);
    expect(im[k]).toBeCloseTo(b, 8);
  }
});

it("moves no sample and leaves each side its own, whatever the length", async () => {
  for (const n of [1, 479, 480, 12345]) {
    const l = noise(n), r = noise(n, 99);
    const [a, b] = await voiceOf([l, r], answers(1));
    expect(a.length).toBe(n);
    expect(furthest(a, l)).toBeLessThan(1e-5);
    expect(furthest(b, r)).toBeLessThan(1e-5);
    expect(furthest((await voiceOf([l], answers(1)))[0], l)).toBeLessThan(1e-5);
  }
});

it("finds a voice in the middle, or wired backward, however loud the noise across it is", async () => {
  // This network keeps what is quiet in most bands, a tone, and drops noise.
  const tone = answers((heard) => (heard.filter((v) => v < 0).length > heard.length / 2 ? 1 : 0));
  const voice = Float32Array.from({ length: 9600 }, (_, i) => 0.1 * Math.sin((2 * Math.PI * 1000 * i) / 48000) * Math.min(1, i / 2000, (9600 - i) / 2000));
  const loud = noise(9600), back = voice.map((v) => -v);
  for (const [l, r, minus] of [[voice, voice, -1], [voice, back, 1]] as const) {
    const [a, b] = await voiceOf([l.map((v, i) => v + loud[i]), r.map((v, i) => v + minus * loud[i])], tone);
    expect(furthest(a, l)).toBeLessThan(1e-4);
    expect(furthest(b, r)).toBeLessThan(1e-4);
  }
});

it("runs the network once for two equal sides", async () => {
  const x = noise(960), one = answers(1);
  let runs = 0;
  const [a, b] = await voiceOf([x, x], (...q) => (runs++, one(...q)));
  expect([runs, furthest(a, x) < 1e-5, furthest(b, x) < 1e-5]).toEqual([1, true, true]);
});

it("resamples in place: a tone stays the same tone at the same moment", () => {
  const tone = (rate: number, n: number) => Float32Array.from({ length: n }, (_, i) => Math.sin((2 * Math.PI * 5000 * i) / rate));
  for (const [from, to] of [[44100, 48000], [48000, 44100], [48000, 16000]]) {
    // From the middle of the sound, as a block is.
    const x = tone(from, from).subarray(1000);
    const y = resample(x, from, to, 1000, to / 4, to / 2);
    expect(furthest(y, tone(to, to / 2).subarray(to / 4))).toBeLessThan(1e-3);
  }
});

it("takes the voice out instead, by the strength", async () => {
  const x = noise(4800);
  const [y] = await new VoiceCleaner(48000, x.length, "voice", 0.75, answers(1)).push([x]);
  expect(furthest(y, x.map((v) => v / 4))).toBeLessThan(1e-5);
});

it("cleans a long clip in pieces: every sample in place, no seam, the background down by the strength", async () => {
  for (const rate of [48000, 44100]) {
    const total = 41 * rate + 17;
    // Faded in and out: a hard edge has more treble than resampling keeps.
    const x = Float32Array.from({ length: total }, (_, i) => Math.min(1, i / 500, (total - i) / 500) * (0.3 * Math.sin((2 * Math.PI * 440 * i) / rate) + 0.1 * Math.sin((2 * Math.PI * 9000 * i) / rate)));
    // Each block's network answers 1, then 0, then 1: what is kept changes at the joins.
    let block = 0;
    const cleaner = new VoiceCleaner(rate, total, "background", 0.5, (...a) => answers(block++ % 2 ? 0 : 1)(...a));
    const got: Float32Array[] = [];
    for (let at = 0; at < total; at += 7 * rate) got.push((await cleaner.push([x.slice(at, at + 7 * rate)]))[0]);
    expect(block).toBe(3);
    const y = new Float32Array(got.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of got) y.set(p, at), (at += p.length);
    expect(y.length).toBe(total);
    const join = 20 * rate, fade = 0.02 * rate;
    expect(furthest(y.subarray(0, join), x)).toBeLessThan(1e-3);
    expect(furthest(y.subarray(join + fade, 2 * join), x.subarray(join + fade).map((v) => v / 2))).toBeLessThan(1e-3);
    expect(furthest(y.subarray(2 * join + fade), x.subarray(2 * join + fade))).toBeLessThan(1e-3);
    // Across the join the gain slides from 1 to a half: never a jump.
    for (let i = join; i < join + fade; i++) expect(Math.abs(y[i] - x[i] * (1 - (i - join) / fade / 2))).toBeLessThan(2e-3);
  }
});
