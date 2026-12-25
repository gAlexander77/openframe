import { expect, it } from "vitest";
import { cameraMove, cameraSize, viewOf } from "./camera";

const { w, h } = cameraSize(1920, 1080);

/** A fixed random texture, soft enough to read between its pixels. */
const N = 512;
const noise = (() => {
  let s = 7;
  const r = Float32Array.from({ length: N * N }, () => ((s = (s * 16807) % 2147483647) / 2147483647) * 255);
  const blur = (a: Float32Array) => a.map((_, i) => (a[i] + a[(i + 1) % a.length] + a[(i + N) % a.length] + a[(i + N + 1) % a.length]) / 4);
  return blur(blur(r));
})();
const texture = (x: number, y: number) => {
  const u = x / 3 + N * 8, v = y / 3 + N * 8, x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
  const at = (a: number, b: number) => noise[(b % N) * N + (a % N)];
  return (at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx) * (1 - fy) + (at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx) * fy;
};

interface Move { dx?: number; dy?: number; roll?: number; scale?: number }
/** The scene once the camera has moved so, `subject` (a share of the width,
 * full height, its own texture) having gone its own way by (sx, sy). */
function view({ dx = 0, dy = 0, roll = 0, scale = 1 }: Move, subject = 0, sx = 0, sy = 0, color = (v: number) => v) {
  const g = new Float32Array(w * h), c = Math.cos(roll) / scale, s = Math.sin(roll) / scale;
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const px = x - (w - 1) / 2, py = y - (h - 1) / 2;
      g[y * w + x] = color(Math.abs(px - sx) < (subject * w) / 2 ? texture(px - sx + 700, py - sy + 700) : texture(c * (px - dx) + s * (py - dy), -s * (px - dx) + c * (py - dy)));
    }
  return viewOf(g, w, h);
}
const still = view({});

it("reads frames with square pixels, whatever the shape", () => {
  expect(cameraSize(1920, 1080)).toEqual({ w: 512, h: 288 });
  expect(cameraSize(1080, 1920)).toEqual({ w: 288, h: 512 });
});

it("measures shift, roll and zoom to a fraction of a pixel", () => {
  for (const m of [{ dx: 5.5, dy: -3.25 }, { roll: 0.05 }, { scale: 1.03 }, { dx: -9, dy: 4, roll: -0.03, scale: 0.98 }]) {
    const got = cameraMove(still, view(m))!;
    expect(Math.abs(got.dx - (m.dx ?? 0))).toBeLessThan(0.1);
    expect(Math.abs(got.dy - (m.dy ?? 0))).toBeLessThan(0.1);
    expect(Math.abs(got.roll - (m.roll ?? 0))).toBeLessThan(0.0005);
    expect(Math.abs(got.scale - (m.scale ?? 1))).toBeLessThan(0.0005);
    expect(got.share).toBeGreaterThan(0.5);
  }
});

it("goes by the background, not a subject that moves on its own", () => {
  const got = cameraMove(view({}, 0.4), view({ dx: 3, roll: 0.02 }, 0.4, -6, 2))!;
  expect(Math.abs(got.dx - 3)).toBeLessThan(0.15);
  expect(Math.abs(got.dy)).toBeLessThan(0.15);
  expect(Math.abs(got.roll - 0.02)).toBeLessThan(0.001);
});

it("stays with the ground it went by where near and far ground move apart", () => {
  // The upper half slides right and the lower left, evenly matched but for a
  // blind strip that favors the other one every frame.
  const frame = (i: number) => {
    const g = new Float32Array(w * h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const up = y < h / 2, blind = x < 96 && up === (i % 4 < 2);
        g[y * w + x] = blind ? 128 : texture(x - (up ? 1.5 : -1.5) * i, y + (up ? 0 : 900));
      }
    return viewOf(g, w, h);
  };
  const turns = (remember: boolean) => {
    let last = frame(0), n = 0, side = 0;
    for (let i = 1; i < 16; i++) {
      const next = frame(i), m = cameraMove(last, next)!;
      if (side && Math.sign(m.dx) !== side) n++;
      side = Math.sign(m.dx);
      last = next;
      if (!remember) last.trust = undefined;
    }
    return n;
  };
  expect(turns(false)).toBeGreaterThan(3);
  expect(turns(true)).toBe(0);
});

it("is not misled by a change of light", () => {
  const got = cameraMove(still, view({ dx: 4 }, 0, 0, 0, (v) => v * 0.9 + 20))!;
  expect(Math.abs(got.dx - 4)).toBeLessThan(0.1);
});

it("finds no motion across a cut, from a flat frame or from a frame of nothing", () => {
  expect(cameraMove(still, view({ dx: 1500, dy: 900 }))).toBeNull();
  const flat = viewOf(new Float32Array(w * h).fill(90), w, h);
  expect(cameraMove(still, flat)).toBeNull();
  expect(cameraMove(flat, flat)).toBeNull();
});
