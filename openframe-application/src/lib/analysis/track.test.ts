import { expect, it } from "vitest";
import { BoxTracker, LOST, settled, ShapeTracker, thin } from "./track";

const W = 160, H = 90;
/** A fixed random texture (blurred once), like footage: detail everywhere. */
const TEX = 256;
const tex = (() => {
  let s = 11;
  const r = Float32Array.from({ length: TEX * TEX }, () => ((s = (s * 16807) % 2147483647) / 2147483647) * 255);
  return Float32Array.from(r, (_, i) => (r[i] + r[(i + 1) % r.length] + r[(i + TEX) % r.length] + r[(i + TEX + 1) % r.length]) / 4);
})();

/** A dark background with a textured 20 x 20 patch whose corner is at (px, py). */
function frame(px: number, py: number) {
  const g = new Uint8Array(W * H).fill(40);
  for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) {
    const X = Math.round(px) + x, Y = Math.round(py) + y;
    if (X >= 0 && X < W && Y >= 0 && Y < H) g[Y * W + X] = tex[y * TEX + x];
  }
  return g;
}

it("follows a moving patch frame by frame", () => {
  const path = Array.from({ length: 40 }, (_, i) => ({ x: 20 + i * 2, y: 30 + Math.round(8 * Math.sin(i / 5)) }));
  const t = new BoxTracker(frame(path[0].x, path[0].y), W, H, { x: path[0].x, y: path[0].y, w: 20, h: 20 });
  for (const p of path.slice(1)) {
    const r = t.next(frame(p.x, p.y));
    expect(r.score).toBeGreaterThan(0.9);
    expect(Math.abs(r.x - (p.x + 10))).toBeLessThan(0.6);
    expect(Math.abs(r.y - (p.y + 10))).toBeLessThan(0.6);
  }
});

it("holds still while the subject is hidden, then picks it up again", () => {
  const t = new BoxTracker(frame(50, 30), W, H, { x: 50, y: 30, w: 20, h: 20 });
  t.next(frame(52, 30));
  const hidden = t.next(new Uint8Array(W * H).fill(40));
  expect(hidden.score).toBeLessThan(LOST);
  expect(hidden.x).toBeCloseTo(62, 0);
  const back = t.next(frame(55, 31));
  expect(back.score).toBeGreaterThan(0.9);
  expect(back.x).toBeCloseTo(65, 0);
});

it("finds the subject again where it comes back, far from where it went", () => {
  const t = new BoxTracker(frame(20, 30), W, H, { x: 20, y: 30, w: 20, h: 20 });
  t.next(new Uint8Array(W * H).fill(40));
  const back = t.next(frame(121, 53));
  expect(back.score).toBeGreaterThan(0.9);
  expect(Math.abs(back.x - 131)).toBeLessThan(0.6);
  expect(Math.abs(back.y - 63)).toBeLessThan(0.6);
  expect(Math.abs(t.next(frame(123, 53)).x - 133)).toBeLessThan(0.6);
});

/** A round subject 32 across of `look`, at (px, py), `size` times that and
 * turned `turn` radians, over a texture that is not its own. */
const smooth = (x: number, y: number) => {
  const i = Math.floor(y) * TEX + Math.floor(x), fx = x - Math.floor(x), fy = y - Math.floor(y);
  return (tex[i] * (1 - fx) + tex[i + 1] * fx) * (1 - fy) + (tex[i + TEX] * (1 - fx) + tex[i + TEX + 1] * fx) * fy;
};
function subject(px: number, py: number, size = 1, turn = 0, look = (u: number, v: number) => smooth(60 + u / 3, 60 + v / 3)) {
  const c = Math.cos(turn) / size, s = Math.sin(turn) / size;
  return Uint8Array.from({ length: W * H }, (_, i) => {
    const x = (i % W) + 0.5 - px, y = Math.floor(i / W) + 0.5 - py, u = c * x + s * y, v = -s * x + c * y;
    return Math.hypot(u, v) < 16 ? look(u, v) : smooth(120 + (i % W) / 2, 130 + Math.floor(i / W) / 2);
  });
}
const inner = (x: number, y: number) => ({ x: x - 11, y: y - 11, w: 22, h: 22 });

it("follows a subject's size and angle with its place (ADR-174)", () => {
  const at = (i: number) => [40 + 1.5 * i, 45 + 6 * Math.sin(i / 8), 1 + i / 50, (i * Math.PI) / 180] as const;
  const t = new ShapeTracker(subject(...at(0)), W, H, inner(40, 45));
  for (let i = 1; i <= 40; i++) {
    const r = t.next(subject(...at(i))), [x, y, size, turn] = at(i);
    expect(Math.hypot(r.x - x, r.y - y)).toBeLessThan(0.3);
    expect(Math.abs(r.scale / size - 1)).toBeLessThan(0.015);
    expect(Math.abs(r.turn - turn)).toBeLessThan(0.015);
  }
});

it("holds the size and angle of a subject that only moves", () => {
  const t = new ShapeTracker(subject(40.3, 45), W, H, inner(40.3, 45));
  const seen = Array.from({ length: 40 }, (_, i) => t.next(subject(40.3 + 1.7 * (i + 1), 45 + 5 * Math.sin((i + 1) / 6))));
  const sizes = seen.map((r) => r.scale), reach = Math.hypot(22, 22) / 2;
  expect(sizes.some((s) => s !== 1)).toBe(true);
  expect(new Set(settled(sizes, 1, reach))).toEqual(new Set([1]));
  expect(new Set(settled(seen.map((r) => r.turn), 0, reach))).toEqual(new Set([0]));
  // A real change is left as it was seen, from its first frame.
  expect(settled([1, 1.01, 1.2], 1, reach)).toEqual([1, 1.01, 1.2]);
});

it("moves as BoxTracker does where the picture cannot tell the size", () => {
  // A shaded wall, a ramp with grain: the same at any size.
  const at = (i: number) => Uint8Array.from({ length: W * H }, (_, k) => 40 + (k % W) + (smooth(k % 200, 3 * i + 0.5) - 128) / 20);
  const box = new BoxTracker(at(0), W, H, inner(40, 45)), t = new ShapeTracker(at(0), W, H, inner(40, 45));
  for (let i = 1; i <= 20; i++) {
    const r = t.next(at(i)), b = box.next(at(i));
    expect(r).toMatchObject({ scale: 1, turn: 0, score: b.score });
    expect(Math.hypot(r.x - b.x, r.y - b.y)).toBeLessThan(1e-6);
  }
});

it("keeps only the turns of a path", () => {
  // A straight run, a corner, another straight run.
  const v = [0, 1, 2, 3, 4, 5, 4, 3, 2, 1];
  expect(thin(v, 0.1)).toEqual([0, 5, 9]);
  expect(thin([3, 3, 3, 3], 0.1)).toEqual([0, 3]);
  expect(thin([7], 0.1)).toEqual([0]);
});
