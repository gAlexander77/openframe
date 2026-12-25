import { describe, expect, it } from "vitest";
import { exactRate, frameGrid, frameShift } from "./frameGrid";

describe("a file's frame grid", () => {
  it("takes a rate measured from rounded stamps for the one it is", () => {
    for (const fps of [29.973, 29.965, 29.97]) expect(exactRate(fps)).toBe(30000 / 1001);
    expect(exactRate(23.976)).toBe(24000 / 1001);
    expect(exactRate(24)).toBe(24);
    expect(exactRate(30)).toBe(30);
    expect(exactRate(59.95)).toBe(60000 / 1001);
    // A screen recording's own rate stays.
    expect(exactRate(27.31)).toBe(27.31);
  });

  it("finds frame 18,000 where it is, ten minutes in", () => {
    const grid = frameGrid({ fps: 29.973 })!, stamp = Math.round((18000 * 1001) / 30) / 1000;
    expect(grid.at(stamp)).toBeCloseTo(18000, 1);
    expect(Math.floor(grid.at(grid.time(18000)))).toBe(18000);
  });

  it("follows a file that starts partway through a frame", () => {
    // Cut without encoding again: the first frame is 2.785 s before the start.
    const first = -2.785, shift = frameShift(first, 29.97)!, grid = frameGrid({ fps: 29.97, frameShift: shift })!;
    expect(shift * 29.97).toBeCloseTo(0.53, 2);
    for (const n of [100, 1196]) {
      const stamp = first + n * (1001 / 30000), at = grid.at(stamp);
      expect(Math.abs(at - Math.round(at))).toBeLessThan(0.01);
      // The look-up lands in that frame, a quarter past its stamp.
      expect(grid.time(Math.round(at)) - stamp).toBeCloseTo(0.25 / 29.97, 4);
    }
  });

  it("says nothing about a file whose frames sit on whole frames, stamps rounded", () => {
    for (const n of [0, 1, 7, 1001]) expect(frameShift(Math.round((n * 1001) / 30) / 1000, 29.97)).toBeUndefined();
    expect(frameGrid({})).toBeNull();
  });
});