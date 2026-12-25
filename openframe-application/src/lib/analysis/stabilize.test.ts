import { expect, it } from "vitest";
import type { Stabilize } from "../project/types";
import type { CameraMove } from "./camera";
import { LEVELS, coverZoom, stabilization, steadyAt, steadyPoint } from "./stabilize";

const W = 512, H = 288;
const move = (m: Partial<CameraMove> = {}): CameraMove => ({ dx: 0, dy: 0, roll: 0, scale: 1, share: 0.8, shift: [m.dx ?? 0, m.dy ?? 0], ...m });
/** The move from the camera's place before to its place after: where the
 * world's center is in the frame, the roll and the zoom. */
type Pose = { x: number; y: number; roll: number; zoom: number };
function between(a: Pose, b: Pose): CameraMove {
  const roll = b.roll - a.roll, scale = b.zoom / a.zoom, c = Math.cos(roll) * scale, s = Math.sin(roll) * scale;
  return move({ dx: b.x - (c * a.x - s * a.y), dy: b.y - (s * a.x + c * a.y), roll, scale });
}
const movesOf = (path: Pose[]) => path.slice(1).map((p, i) => between(path[i], p));
const stored = (s: ReturnType<typeof stabilization>): Stabilize => ({ level: "recommended", from: 0, rate: 30, ...s });
/** Where a world point is in frame i once steadied, frame pixels. */
function seen(path: Pose[], s: ReturnType<typeof stabilization>, i: number, wx = 0, wy = 0) {
  const p = path[i], c = Math.cos(p.roll) * p.zoom, n = Math.sin(p.roll) * p.zoom;
  const q = steadyPoint(steadyAt(stored(s), (i + 0.25) / 30, W, H), (c * wx - n * wy + p.x) / W + 0.5, (n * wx + c * wy + p.y) / H + 0.5);
  return [q.x * W, q.y * H];
}
/** How far a world point's place strays from a straight line over three
 * frames, at most: shake, not a move. */
function shakeOf(path: Pose[], s: ReturnType<typeof stabilization>, wx: number, wy: number) {
  const at = path.map((_, i) => seen(path, s, i, wx, wy));
  return Math.max(...at.slice(1, -1).map((p, i) => Math.hypot(p[0] - (at[i][0] + at[i + 2][0]) / 2, p[1] - (at[i][1] + at[i + 2][1]) / 2)));
}
/** No corner of the clip's frame may look past the picture. */
function uncovered(s: ReturnType<typeof stabilization>) {
  let worst = 0;
  for (let i = 0; i < s.x.length; i++) {
    const [a, b, c, d, e, f] = steadyAt(stored(s), (i + 0.25) / 30, W, H);
    for (const [x, y] of [[0, 0], [1, 0], [0, 1], [1, 1]]) for (const v of [a * x + b * y + e, c * x + d * y + f]) worst = Math.max(worst, -v, v - 1);
  }
  return worst;
}
const shaky = (n: number, k = 1, pan = 0): Pose[] =>
  Array.from({ length: n }, (_, i) => ({ x: pan * i + 4 * k * Math.sin(i * 1.9), y: 3 * k * Math.cos(i * 1.3), roll: 0.02 * k * Math.sin(i * 0.9 + 1), zoom: 1 + 0.01 * k * Math.cos(i * 1.1) }));

it("cancels shift, roll and zoom shake alike, all over the picture", () => {
  const path = shaky(120), s = stabilization(movesOf(path), W, H, "recommended");
  for (const [x, y] of [[0, 0], [200, 100], [-200, 100]]) expect(shakeOf(path, s, x, y)).toBeLessThan(0.1);
  expect(uncovered(s)).toBeLessThanOrEqual(0);
  expect(s.zoom).toBeGreaterThan(1.01);
  expect(s.zoom).toBeLessThan(1.12);
});

it("keeps a meant pan, roll or push-in and crops nothing for one", () => {
  const path = Array.from({ length: 120 }, (_, i) => ({ x: -2 * i, y: 0, roll: 0.001 * i, zoom: 1.002 ** i }));
  const s = stabilization(movesOf(path), W, H, "recommended");
  expect(s.zoom).toBeLessThan(1.02);
  expect(Math.max(...s.rotation.map(Math.abs))).toBeLessThan(0.2);
  const pan = shaky(120, 1, 2), t = stabilization(movesOf(pan), W, H, "recommended");
  const at = pan.map((_, i) => seen(pan, t, i)[0]);
  for (let i = 1; i < 120; i++) expect(Math.abs(at[i] - at[i - 1] - 2 * t.zoom)).toBeLessThan(0.3);
});

it("stays within the level's zoom, covers every frame, and still steadies what it can", () => {
  const path = shaky(120, 2);
  for (const level of ["least-crop", "recommended", "most-stable"] as const) {
    const s = stabilization(movesOf(path), W, H, level);
    expect(s.zoom).toBeLessThanOrEqual(LEVELS[level].maxZoom);
    expect(uncovered(s)).toBeLessThanOrEqual(0);
    expect(shakeOf(path, s, 100, 50)).toBeLessThan(shakeOf(path, { ...s, x: s.x.map(() => 0), y: s.x.map(() => 0), rotation: s.x.map(() => 0), scale: s.x.map(() => 1), zoom: 1 }, 100, 50) / 2);
  }
});

it("smooths each side of a cut by itself", () => {
  const still = Array.from({ length: 30 }, () => move());
  const s = stabilization([...still, null, ...movesOf(shaky(40))], W, H, "recommended");
  expect(s.x).toHaveLength(71);
  expect(s.x.slice(0, 31).every((v) => v === 0)).toBe(true);
  expect(s.x.slice(31).some((v) => Math.abs(v) > 0.002)).toBe(true);
});

it("uses the shift alone where too little of the picture shows the camera", () => {
  const moves = movesOf(shaky(60)).map((m) => ({ ...m, share: 0.1 }));
  const s = stabilization(moves, W, H, "recommended");
  expect(s.rotation.every((v) => v === 0) && s.scale.every((v) => v === 1)).toBe(true);
  expect(s.x.some((v) => Math.abs(v) > 0.002)).toBe(true);
});

it("knows the least zoom that covers the frame", () => {
  expect(coverZoom(1600, 900, 0, 1, 0, 0)).toBe(1);
  // Shifted by a tenth, the picture must reach a tenth farther on that side.
  expect(coverZoom(1600, 900, 0, 1, 160, 0)).toBeCloseTo(1 / 0.8, 9);
  expect(coverZoom(1600, 900, 0.05, 1, 0, 0)).toBeCloseTo(Math.cos(0.05) + (16 / 9) * Math.sin(0.05), 9);
  expect(coverZoom(1600, 900, 0, 1, 900, 0)).toBe(Infinity);
});

it("finds a frame by its own time where the frame rate varies", () => {
  const s: Stabilize = { level: "recommended", from: 0, rate: 10, zoom: 1.2, x: [0, 0.01, 0.02], y: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], times: [0, 0.02, 0.2] };
  const x = (t: number) => +(0.5 - steadyPoint(steadyAt(s, t, W, H), 0.5, 0.5).x).toFixed(5);
  expect([-1, 0.01, 0.1, 0.19, 0.2, 9].map(x)).toEqual([0, 0, -0.012, -0.012, -0.024, -0.024].map((v) => v || 0));
});
