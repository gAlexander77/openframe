import { describe, expect, it } from "vitest";
import { led } from "./analysis/faces";
import { headFocus, headIn, headsOn, share } from "./heads";
import { clipForAsset, createProject } from "./project/defaults";
import type { Asset, VideoClip } from "./project/types";

const asset: Asset = { id: "a", kind: "video", name: "talk.mp4", src: "talk.mp4", duration: 10, width: 1920, height: 1080, fps: 30 } as Asset;

/** A 32 x 18 picture that is dark but for a block of it. */
const map = (x0: number, x1: number, y0: number, y1: number) => {
  const v = new Float32Array(32 * 18);
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) v[y * 32 + x] = 1;
  return { w: 32, h: 18, v };
};

describe("headsOn", () => {
  const p = { ...createProject({ width: 1920, height: 1080 }), assets: [asset] };
  const c = { ...clipForAsset(asset, 0, p.fps), id: "c", duration: 150 } as VideoClip;
  // The speaker sits left for the first half, then right.
  const looks = { c: { assetId: "a", times: [0, 1, 3, 4], maps: [map(4, 10, 3, 15), map(4, 10, 3, 15), map(22, 28, 3, 15), map(22, 28, 3, 15)] } };
  const heads = headsOn(p, [c], looks);

  it("answers fractions of the canvas, at timeline frames", () => {
    expect(heads.map((h) => h.at)).toEqual([0, 30, 90, 120]);
    for (const { box } of heads) for (const v of Object.values(box)) {
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThanOrEqual(1);
    }
  });
  it("is the upper half of what stands out", () => {
    const { box } = heads[0];
    expect((box.left + box.right) / 2).toBeCloseTo(7 / 32, 1);
    expect(box.top).toBeLessThan(0.3);
    expect(box.bottom).toBeLessThan(0.65);
  });
  it("is who is on screen then, not an average of the film", () => {
    const early = headIn(heads, 0, 60)!, late = headIn(heads, 60, 150)!;
    expect(early.right).toBeLessThan(0.45);
    expect(late.left).toBeGreaterThan(0.55);
    expect(headIn(heads, 40, 60)).toBeUndefined();
    expect(headIn([])).toBeUndefined();
    // The punch-in keeps each where it is, but not so far out that the picture ends.
    expect(headFocus(early).x).toBeLessThan(0.4);
    expect(headFocus(late).x).toBe(0.75);
  });
});

it("is the largest face where faces were found, whatever is guessed beside it", () => {
  const p = { ...createProject({ width: 1920, height: 1080 }), assets: [asset] };
  const c = { ...clipForAsset(asset, 0, p.fps), id: "c", duration: 150 } as VideoClip;
  const big = { left: 0.6, right: 0.7, top: 0.2, bottom: 0.4 }, small = { left: 0.1, right: 0.14, top: 0.2, bottom: 0.28 };
  const heads = headsOn(p, [c], { c: { assetId: "a", times: [0, 1, 3], maps: [led(map(4, 10, 3, 15), [small, big]), map(4, 10, 3, 15), map(4, 10, 3, 15)] } });
  const head = headIn(heads)!;
  for (const [k, v] of Object.entries(big)) expect(head[k as keyof typeof big]).toBeCloseTo(v);
  expect(head.faces).toHaveLength(2);
  expect(headIn(heads, 20)!.faces).toBeUndefined();
});

it("share turns canvas pixels into fractions", () => {
  expect(share(createProject({ width: 1000, height: 2000 }), { left: 100, right: 500, top: 200, bottom: 1000 })).toEqual({ left: 0.1, right: 0.5, top: 0.1, bottom: 0.5 });
});