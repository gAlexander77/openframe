import { describe, expect, it } from "vitest";
import { deflicker, FLICKER_H, FLICKER_W, lightAt, lightChange, patchesOf } from "./flicker";

/** What each frame looks like after its gain, from the light it was filmed in. */
const measured = (light: number[], cuts: number[] = []) => deflicker(light.slice(1).map((v, i) => (cuts.includes(i + 1) ? null : Math.log(v / light[i]))), 30);
const evened = (light: number[], cuts: number[] = []) => {
  const { gain } = measured(light, cuts);
  return light.map((v, i) => v * gain[i]);
};
const wobble = (xs: number[]) => Math.sqrt(xs.slice(1).reduce((s, x, i) => s + Math.log(x / xs[i]) ** 2, 0) / (xs.length - 1));

describe("flicker", () => {
  it("evens out mains light and a time lapse's exposures", () => {
    const mains = Array.from({ length: 90 }, (_, i) => 1 + 0.08 * Math.sin(i * 2.1));
    expect(wobble(evened(mains))).toBeLessThan(0.06 * wobble(mains));
    let seed = 5;
    const lapse = Array.from({ length: 90 }, () => 1 + 0.12 * (((seed = (seed * 16807) % 2147483647) / 2147483647) - 0.5));
    expect(wobble(evened(lapse))).toBeLessThan(0.15 * wobble(lapse));
  });

  it("leaves steady light, a slow fade, a lamp switched on and a flash alone", () => {
    const near = (got: number[], want: number[], by: number) => got.forEach((v, i) => expect(Math.abs(v / want[i] - 1)).toBeLessThan(by));
    const fade = Array.from({ length: 90 }, (_, i) => 1 - i / 150);
    near(evened(fade), fade, 0.015);
    const lamp = Array.from({ length: 90 }, (_, i) => (i < 45 ? 0.5 : 1));
    near(evened(lamp), lamp, 1e-3);
    const flash = Array.from({ length: 90 }, (_, i) => (i === 40 || i === 41 ? 1.8 : 1));
    near(evened(flash), flash, 1e-3);
  });

  it("takes light that swings again and again for flicker, however far, and says how much is left", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), of = (f: (i: number) => number) => Array.from({ length: 120 }, (_, i) => f(i));
    for (const light of [of((i) => (i % 3 ? 1 : 0.75)), of((i) => (i % 2 ? 1 : 0.75)), of((i) => 1 + 0.25 * Math.sin(i * 2.1)), of((i) => 1 + 0.25 * Math.sin(i * 0.63)), of(() => 1 + 0.7 * (rnd() - 0.5))]) {
      const got = evened(light);
      expect(wobble(got)).toBeLessThan(0.03 * wobble(light));
      expect(measured(light)).toMatchObject({ flashes: 0, strayed: expect.toSatisfy((x: number) => x > 0.1) });
      expect(measured(got).strayed).toBeLessThan(0.01);
    }
    // A flash and a lamp in such light are still there.
    const pumps = (i: number) => (i % 3 ? 1 : 0.75);
    const flash = evened(of((i) => pumps(i) * (i === 61 ? 2 : 1))), lamp = evened(of((i) => pumps(i) * (i < 60 ? 0.5 : 1)));
    expect(flash[61] / flash[70]).toBeGreaterThan(1.8);
    expect(lamp[90] / lamp[30]).toBeCloseTo(2, 1);
    expect(lamp[65] / lamp[55]).toBeGreaterThan(1.8);
  });

  it("counts the flashes it leaves, and reports only the frames it is asked about", () => {
    const light = Array.from({ length: 120 }, (_, i) => ([30, 45, 60].includes(i) ? 1.8 : 1) * (i > 80 ? 1 + 0.1 * Math.sin(i * 2.1) : 1));
    const changes = light.slice(1).map((v, i) => Math.log(v / light[i]));
    expect(deflicker(changes, 30, 0, 50)).toMatchObject({ flashes: 2, strayed: expect.closeTo(0, 3) });
    expect(deflicker(changes, 30, 90, 120)).toMatchObject({ flashes: 0, strayed: expect.closeTo(0.07, 2) });
  });

  it("starts again at a cut", () => {
    const light = Array.from({ length: 80 }, (_, i) => (i < 40 ? 1 : 1.15) * (1 + 0.05 * Math.sin(i * 2.1)));
    const got = evened(light, [40]);
    expect(got[39]).toBeCloseTo(1, 1);
    expect(got[40] / got[39]).toBeGreaterThan(1.1);
  });

  it("measures the light most of a frame shares, and sees a cut", () => {
    const frame = (light: number, subject: number, turned = false) =>
      patchesOf(Uint8Array.from({ length: FLICKER_W * FLICKER_H }, (_, i) => {
        const x = i % FLICKER_W, y = Math.floor(i / FLICKER_W);
        if (Math.abs(x - subject) < 8) return 20;
        return Math.min(255, (60 + (turned ? 120 - 2 * x + 2 * y : 2 * x)) * light);
      }));
    expect(lightChange(frame(1, 10), frame(1.1, 16))).toBeCloseTo(Math.log(1.1), 2);
    expect(lightChange(frame(1, 10), frame(1, 10, true))).toBeNull();
  });

  it("gives each source frame its own gain, and none outside", () => {
    const d = { from: 2, rate: 30, gain: [1.1, 0.9, 1.05] };
    expect([1.9, 2.01, 2.04, 2.09, 2.2].map((t) => lightAt(d, t))).toEqual([1, 1.1, 0.9, 1.05, 1]);
    expect(lightAt({ ...d, times: [2, 2.05, 2.2] }, 2.1)).toBe(0.9);
    expect(lightAt({ ...d, times: [2, 2.05, 2.2] }, 2.4)).toBe(1);
  });
});
