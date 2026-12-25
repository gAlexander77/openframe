import { describe, expect, it } from "vitest";
import { evenSpeeds, impacts } from "./action";

/** Scores at 24 fps, `base(i)` with some frames replaced. */
const shot = (seconds: number, base: (i: number) => number, at: Record<number, number> = {}) => {
  const n = Math.round(seconds * 24);
  return { times: Array.from({ length: n }, (_, i) => i / 24), scores: Array.from({ length: n }, (_, i) => at[i] ?? base(i)) };
};

describe("impacts", () => {
  it("finds the frame a ball is struck, and calls the flash and shake after it one", () => {
    const { times, scores } = shot(4, () => 1.5, { 48: 40, 49: 30, 51: 25, 80: 18 });
    expect(impacts(times, scores, 0, 4)).toEqual([2, 3.334]);
  });
  it("finds nothing in a fast pan, a still shot or a cut at the start", () => {
    expect(impacts(...pair(shot(3, () => 30, { 0: 0 })), 0, 3)).toEqual([]);
    expect(impacts(...pair(shot(3, () => 0.1)), 0, 3)).toEqual([]);
    expect(impacts(...pair(shot(3, () => 1, { 24: 60, 25: 20 })), 1, 3)).toEqual([]);
  });
  it("does not take every new picture of footage that holds its frames for a hit", () => {
    // Pictures change every third frame, by about the same amount.
    const held = (i: number) => (i % 3 ? 0.1 : 9 + (i % 2));
    expect(impacts(...pair(shot(4, held)), 0.5, 4)).toEqual([]);
    expect(impacts(...pair(shot(4, held, { 60: 38 })), 0.5, 4)).toEqual([2.5]);
  });
  it("keeps the strongest few, in order, inside the shot", () => {
    const { times, scores } = shot(6, () => 1, { 24: 20, 48: 50, 72: 30, 96: 40, 130: 90 });
    expect(impacts(times, scores, 0, 5)).toEqual([2, 3, 4]);
    expect(impacts(times, scores, 0, 5, 1)).toEqual([2]);
  });
});

const pair = (s: { times: number[]; scores: number[] }): [number[], number[]] => [s.times, s.scores];

describe("evenSpeeds", () => {
  it("says at which speeds film pictures share a timeline's frames evenly", () => {
    expect(evenSpeeds(24, 30)).toEqual([1.25, 0.625, 0.417]);
    expect(evenSpeeds(24000 / 1001, 60)).toEqual([1.251, 0.834, 0.626, 0.5, 0.417]);
  });
  it("says nothing where normal speed is even", () => {
    for (const [a, b] of [[30, 30], [30, 60], [24, 24], [29.97, 30], [59.94, 60], [60, 30], [59.94, 29.97], [48, 24], [120, 30]]) expect(evenSpeeds(a, b)).toEqual([]);
    expect(evenSpeeds(0, 30)).toEqual([]);
  });
});