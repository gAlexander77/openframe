import { describe, expect, it } from "vitest";
import { cleanLens, lensShape, toFilmed, toStraight } from "./lens";

const wide = 16 / 9;

describe("lens correction", () => {
  it("goes there and back inside the picture, either way round and at any shape", () => {
    for (const aspect of [wide, 1, 9 / 16])
      for (const amount of [-100, -30, 0, 15, 60, 100])
        for (const fill of [true, false]) {
          const s = lensShape({ amount, fill }, aspect);
          for (const [u, v] of [[0.5, 0.5], [0.1, 0.2], [0.93, 0.5], [0.5, 0.04], [0.97, 0.98]]) {
            const f = toFilmed(s, u, v), back = toStraight(s, f.u, f.v);
            if (Math.min(f.u, f.v, 1 - f.u, 1 - f.v) < 0) continue; // the empty edge
            expect(back.u).toBeCloseTo(u, 6);
            expect(back.v).toBeCloseTo(v, 6);
          }
        }
  });

  it("leaves the picture alone at 0", () => {
    expect(toFilmed(lensShape({ amount: 0, fill: true }, wide), 0.13, 0.9)).toEqual({ u: 0.13, v: 0.9 });
  });

  it("filled, reaches every edge and never past one; else shows all of the picture", () => {
    for (const aspect of [wide, 9 / 16]) for (const amount of [-80, 25, 100]) {
      const filled = lensShape({ amount, fill: true }, aspect), whole = lensShape({ amount, fill: false }, aspect);
      let least = 1;
      for (let i = 0; i <= 20; i++) for (const [u, v] of [[i / 20, 0], [0, i / 20]]) {
        const a = toFilmed(filled, u, v);
        expect(Math.min(a.u, a.v)).toBeGreaterThan(-1e-9);
        least = Math.min(least, a.u, a.v);
        const b = toStraight(whole, u, v);
        expect(Math.min(b.u, b.v)).toBeGreaterThan(-1e-9);
      }
      expect(least).toBeLessThan(1e-9);
    }
  });

  it("straightens a line a fisheye bent", () => {
    // A straight line as a fisheye of the same angle films it, then corrected.
    const s = lensShape({ amount: 60, fill: false }, wide);
    const line = Array.from({ length: 21 }, (_, i) => toFilmed(s, 0.15 + (0.7 * i) / 20, 0.1));
    expect(Math.max(...line.map((p) => p.v)) - Math.min(...line.map((p) => p.v))).toBeGreaterThan(0.03);
    const right = line.map((p) => toStraight(s, p.u, p.v).v);
    expect(Math.max(...right) - Math.min(...right)).toBeLessThan(1e-9);
  });

  it("drops what is not a correction from a file, and keeps one in range", () => {
    expect(cleanLens({ amount: "x" })).toBeUndefined();
    expect(cleanLens(null)).toBeUndefined();
    expect(cleanLens({ amount: 400 })).toEqual({ amount: 100, fill: true });
    expect(cleanLens({ amount: 20, fill: false })).toEqual({ amount: 20, fill: false });
  });
});
