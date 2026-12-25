import { describe, expect, it } from "vitest";
import { clipForAsset, createProject } from "./project/defaults";
import type { AudioClip } from "./project/types";
import { clipRetimer, needsRetime, type Pcm } from "./retime";

const SR = 48000, RATE = 44100, fps = { num: 30, den: 1 };
/** Four seconds of source: `wave` of the source second, in stereo. */
const source = (wave: (t: number) => number): Pcm => {
  const left = Float32Array.from({ length: 4 * RATE }, (_, i) => wave(i / RATE));
  return { data: [left, left.map((v) => v / 2)], rate: RATE, start: 0 };
};
const clip = (over: object): AudioClip => ({ ...clipForAsset({ id: "a", kind: "audio", name: "a", src: "a", duration: 4, hasAudio: true, hasVideo: false, size: 1 }, 0, createProject({ fps }).fps), ...over }) as AudioClip;
/** Seconds [from, to) of the timeline, in blocks, as the scheduler asks. */
function heard(c: AudioClip, pcm: Pcm, from: number, to: number, block = 0.5, start = 0) {
  const r = clipRetimer({ clip: c, start, fps, sr: SR }), out = new Float32Array(Math.round((to - from) * SR));
  for (let n = Math.round(from * SR), at = 0; at < out.length; ) {
    const len = Math.min(Math.round(block * SR), out.length - at);
    out.set(r.make(pcm, n, len)[0], at);
    n += len;
    at += len;
  }
  return out;
}
const crossings = (x: Float32Array) => x.reduce((n, v, i) => n + (i && x[i - 1] < 0 && v >= 0 ? 1 : 0), 0);

describe("a retimed clip's sound", () => {
  it("is asked for only where a node cannot play it", () => {
    expect(needsRetime(clip({}))).toBe(false);
    expect(needsRetime(clip({ speed: 2, changePitch: true }))).toBe(false);
    for (const over of [{ speed: 2 }, { reverse: true }, { pitch: 3 }]) expect(needsRetime(clip(over))).toBe(true);
  });

  it("runs backward from `in`, and says which source it reads", () => {
    // A tone that rises from 200 Hz: backward from second 3, it falls.
    const rising = source((t) => Math.sin(2 * Math.PI * (200 * t + 100 * t * t)));
    const c = clip({ in: 3, reverse: true, changePitch: true, duration: 90 });
    const x = heard(c, rising, 0, 2);
    expect(crossings(x.subarray(0, SR / 2)) / 0.5).toBeCloseTo(200 + 200 * 2.75, -1);
    expect(crossings(x.subarray(1.5 * SR)) / 0.5).toBeCloseTo(200 + 200 * 1.25, -1);
    const [from, to] = clipRetimer({ clip: c, start: 0, fps, sr: SR }).reads(0, SR / 2);
    expect(from).toBeCloseTo(2.5, 2);
    expect(to).toBeCloseTo(3, 2);
  });

  it("keeps its pitch at half speed, and both channels in step", () => {
    const tone = source((t) => 0.5 * Math.sin(2 * Math.PI * 440 * t));
    const c = clip({ speed: 0.5, duration: 240 });
    expect(crossings(heard(c, tone, 0.5, 2.5)) / 2).toBeCloseTo(440, -1);
    const [l, r] = clipRetimer({ clip: c, start: 0, fps, sr: SR }).make(tone, SR, SR / 2);
    expect(Math.max(...l.map((v, i) => Math.abs(v / 2 - r[i])))).toBeLessThan(1e-6);
  });

  it("is the same sound in blocks of any length, and wherever the clip starts", () => {
    const tone = source((t) => 0.5 * Math.sin(2 * Math.PI * 330 * t) + 0.2 * Math.sin(2 * Math.PI * 97 * t));
    const c = clip({ speed: 0.5, duration: 240 }), whole = heard(c, tone, 0, 2, 2);
    const most = (x: Float32Array) => x.reduce((m, v, i) => Math.max(m, Math.abs(v - whole[i])), 0);
    expect(most(heard(c, tone, 0, 2, 0.5))).toBeLessThan(1e-6);
    expect(most(heard(c, tone, 10, 12, 0.5, 10))).toBeLessThan(1e-3);
  });

  it("slows to a silent stop", () => {
    const tone = source((t) => 0.5 * Math.sin(2 * Math.PI * 440 * t));
    const x = heard(clip({ duration: 60, tapeStop: { duration: 1 } }), tone, 1, 2);
    expect(crossings(x.subarray(0, SR / 10)) / 0.1).toBeGreaterThan(380);
    expect(crossings(x.subarray(0.8 * SR, 0.95 * SR)) / 0.15).toBeLessThan(120);
    expect(Math.max(...x.subarray(-100).map(Math.abs))).toBeLessThan(0.01);
  });

  it("is silence where the source has none", () => {
    expect(clipRetimer({ clip: clip({ speed: 0.5 }), start: 0, fps, sr: SR }).make(null, 0, 100)[0].every((v) => v === 0)).toBe(true);
  });
});