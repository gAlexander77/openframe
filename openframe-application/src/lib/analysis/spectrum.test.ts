import { describe, expect, it } from "vitest";
import { bandEdge, finishAnalysis, levelsAt, LOOKBACK, measurePiece, type SoundAnalysis } from "./spectrum";

const RATE = 48000, FPS = 30;

/** Measured as engine/soundLevels.ts measures a stretch from frame 0. */
function analyze(seconds: number, sample: (t: number) => number | [number, number]): SoundAnalysis {
  const n = Math.round(seconds * RATE), l = new Float32Array(LOOKBACK + n), r = new Float32Array(LOOKBACK + n);
  for (let i = 0; i < n; i++) {
    const v = sample(i / RATE);
    [l[LOOKBACK + i], r[LOOKBACK + i]] = Array.isArray(v) ? v : [v, v];
  }
  const frames = Math.floor(seconds * FPS);
  const ends = Array.from({ length: frames }, (_, f) => Math.round(((f + 1) / FPS) * RATE));
  return finishAnalysis({ from: 0, frames, fps: FPS, ...measurePiece(l, r, ends, RATE) });
}
const loudest = (l: Float32Array) => l.indexOf(Math.max(...l));
const sine = (hz: number, gain = 0.5) => (t: number) => gain * Math.sin(2 * Math.PI * hz * t);
const o = { fall: 0.45 };

describe("the spectrum under a visualizer", () => {
  it("raises the bar whose range holds the tone, from bass to treble", () => {
    for (const hz of [55, 82, 110, 220, 440, 1000, 2500, 6000, 12000]) {
      const n = 32, a = analyze(0.6, sine(hz)), i = loudest(levelsAt(a, 15, n, o)), width = a.high - a.low;
      const lo = bandEdge(a.low + (i * width) / n), hi = bandEdge(a.low + ((i + 1) * width) / n);
      expect([hz, hz >= lo * 0.97 && hz <= hi * 1.03]).toEqual([hz, true]);
    }
  });

  it("jumps on the frame a hit is in, not before it, and falls after", () => {
    // A click in the last quarter of frame 20.
    const at = (20 + 0.8) / FPS;
    const a = analyze(1.4, (t) => (t >= at && t < at + 0.004 ? Math.sin((t - at) * 2 * Math.PI * 1000) : 0));
    const height = (f: number) => Math.max(...levelsAt(a, f, 24, o));
    expect(height(19)).toBe(0);
    expect(height(20)).toBeGreaterThan(0.5);
    const after = [21, 24, 27, 30, 33, 36].map(height);
    expect(after).toEqual([...after].sort((x, y) => y - x));
    expect(height(20 + Math.ceil(0.45 * FPS) + 2)).toBe(0);
  });

  it("falls at the speed asked for", () => {
    const a = analyze(3, (t) => (t < 0.5 ? sine(440)(t) : 0));
    const f = 15 + 9;
    expect(Math.max(...levelsAt(a, f, 24, { fall: 0.2 }))).toBe(0);
    expect(Math.max(...levelsAt(a, f, 24, { fall: 1.5 }))).toBeGreaterThan(0.8);
  });

  it("fills the height for a quiet song as for a loud one, but not for near silence", () => {
    const at = (gain: number) => Math.max(...levelsAt(analyze(0.6, sine(440, gain)), 15, 24, o));
    expect(at(0.8)).toBeCloseTo(1, 1);
    expect(at(0.03)).toBeCloseTo(1, 1);
    expect(at(0.0002)).toBeLessThan(0.45);
    expect(at(0)).toBe(0);
  });

  it("fills the width with the pitches there are", () => {
    // As music is: a pitch four times higher is a quarter as loud.
    const chord = (...hz: number[]) => analyze(0.6, (t) => hz.reduce((s, h) => s + sine(h, 6 / h)(t), 0));
    const voice = chord(120, 240, 500, 1100, 2400, 5000);
    expect(bandEdge(voice.low)).toBeGreaterThan(80);
    expect(bandEdge(voice.low)).toBeLessThan(122);
    expect(bandEdge(voice.high)).toBeGreaterThan(5000);
    expect(bandEdge(voice.high)).toBeLessThan(9000);
    const wide = chord(45, 200, 1000, 4000, 14000);
    expect([wide.low < 6, wide.high > 122]).toEqual([true, true]);
    expect(analyze(0.6, sine(1000)).high - analyze(0.6, sine(1000)).low).toBeGreaterThanOrEqual(64);
  });

  it("hears a sound that is out of phase between left and right", () => {
    const a = analyze(0.6, (t) => [sine(440)(t), -sine(440)(t)]);
    expect(Math.max(...levelsAt(a, 15, 24, o))).toBeGreaterThan(0.9);
  });

  it("shows nothing outside what was measured, or with nothing measured", () => {
    const a = analyze(0.6, sine(440));
    expect(Math.max(...levelsAt(a, 200, 8, o), ...levelsAt(a, -5, 8, o), ...levelsAt(null, 5, 8, o))).toBe(0);
  });

  it("as a waveform, a hit starts in the middle and moves outward", () => {
    const a = analyze(2, (t) => (t > 0.5 && t < 0.54 ? sine(300, 0.8)(t) : 0));
    const w = { fall: 0.05, waveform: true };
    const [now, later, last] = [16, 26, 36].map((f) => loudest(levelsAt(a, f, 28, w)));
    expect(now).toBeLessThanOrEqual(1);
    expect(later).toBeGreaterThan(now + 3);
    expect(last).toBeGreaterThan(later + 3);
  });
});