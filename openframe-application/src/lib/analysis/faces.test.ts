import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { distinct, facesFrom, facesInput, inFocus, overlap, led } from "./faces";

/** An answer of the detector for a W x H picture that sees nothing. */
const blank = (W: number, H: number) =>
  Object.fromEntries([8, 16, 32].flatMap((s) => {
    const n = (W / s) * (H / s);
    return [[`cls_${s}`, new Float32Array(n)], [`obj_${s}`, new Float32Array(n)], [`bbox_${s}`, new Float32Array(n * 4)]];
  }));

it("ships the detector it was measured with, and its license", () => {
  expect(createHash("sha256").update(readFileSync("public/models/face_detection_yunet_2026may.onnx")).digest("hex")).toBe("ebafce4e3c118d6554634be5c27ab333b4c047a9a8c3faf1d7cf93101c22f0f0");
  expect(existsSync("public/models/LICENSES.txt")).toBe(true);
});

it("gives the detector blue, green and red planes, padded to 32", () => {
  const { data, w, h } = facesInput([10, 20, 30, 255, 40, 50, 60, 255], 2, 1);
  expect([w, h, data.length]).toEqual([32, 32, 3 * 32 * 32]);
  expect([data[0], data[1], data[2], data[1024], data[2048], data[2049]]).toEqual([30, 60, 0, 20, 10, 40]);
});

it("reads a face's box from its cell, in fractions of the picture and not of its padding", () => {
  // 100 x 50 given as 128 x 64: cell (3, 1) of the 16 px grid.
  const out = blank(128, 64), i = 1 * 8 + 3;
  out.cls_16[i] = 0.9;
  out.obj_16[i] = 0.4;
  out.bbox_16.set([0.5, 0.25, Math.log(2), Math.log(1)], i * 4);
  const [f, ...more] = facesFrom(out, 100, 50, 128, 64, 0.5);
  expect(more).toEqual([]);
  expect(f.score).toBeCloseTo(0.6);
  // Its middle is at (56, 20) px, 32 x 16 px large.
  expect([f.left, f.right, f.top, f.bottom].map((v) => +v.toFixed(3))).toEqual([0.4, 0.72, 0.24, 0.56]);
  expect(facesFrom(out, 100, 50, 128, 64, 0.7)).toEqual([]);
});

it("keeps the surest of the boxes on one face", () => {
  const at = (left: number, score: number) => ({ left, right: left + 0.2, top: 0, bottom: 0.2, score });
  expect(distinct([at(0, 0.6), at(0.02, 0.9), at(0.5, 0.7)]).map((f) => f.score)).toEqual([0.9, 0.7]);
  expect(overlap(at(0, 1), at(0.1, 1))).toBeCloseTo(1 / 3);
  expect(overlap(at(0, 1), at(0.3, 1))).toBe(0);
});

it("leaves out a face that is out of focus, however large, and not one that is dark or large", () => {
  // Two patches of a 160 x 90 picture: `a` with stripes, `b` with what it is given.
  const w = 160, h = 90, a = { left: 0.05, right: 0.2, top: 0.2, bottom: 0.5 }, b = { left: 0.4, right: 0.9, top: 0.1, bottom: 0.9 };
  const kept = (value: (x: number) => number) => {
    const rgba = new Uint8ClampedArray(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      const x = i % w;
      rgba.fill(x < 60 ? 120 + 80 * Math.sin(x) : value(x), i * 4, i * 4 + 3);
    }
    return inFocus([a, b], rgba, w, h);
  };
  expect(kept((x) => 120 + 80 * Math.sin(x / 8))).toEqual([a]);
  expect(kept((x) => 30 + 15 * Math.sin(x))).toEqual([a, b]);
  expect(kept((x) => 120 + 80 * Math.sin(x / 1.5))).toEqual([a, b]);
});

it("a crop narrower than a face has its best place in the middle of it", () => {
  const map = led({ w: 100, h: 10, v: new Float32Array(1000), t: 0 } as never, [{ left: 0.3, right: 0.6, top: 0, bottom: 1 }]) as { v: Float32Array };
  const held = (from: number, wide: number) => { let sum = 0; for (let y = 0; y < 10; y++) for (let x = from; x < from + wide; x++) sum += map.v[y * 100 + x]; return sum; };
  const best = (wide: number) => Array.from({ length: 100 - wide }, (_, x) => x).reduce((a, b) => (held(b, wide) > held(a, wide) + 1e-4 ? b : a));
  expect(best(14) + 7).toBeCloseTo(45, -1);
  expect(Math.abs(best(14) + 7 - 45)).toBeLessThanOrEqual(1);
  // One that holds all of it has no reason to move.
  expect(held(25, 40)).toBeCloseTo(held(29, 40), 3);
});
