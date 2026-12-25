// Stabilization (CapCut's Stabilize, Premiere's Warp Stabilizer in its
// "position, scale, rotation" mode; ADR-170). camera.ts measures how the
// camera shifted, rolled and zoomed from each frame to the next; here its
// path is smoothed, and each frame gets the correction that puts it on the
// smooth path, with just enough zoom that no edge shows.
// ponytail: one motion for the whole picture. The lean of a wide lens and a
// rolling shutter's skew remain; a mesh of motions is the upgrade.

import type { CameraMove } from "./camera";
import type { Stabilize } from "../project/types";

export type StabilizeLevel = "least-crop" | "recommended" | "most-stable";
/** Smoothing (frames, at 30 fps) and the most zoom each level may use. */
export const LEVELS: Record<StabilizeLevel, { label: string; sigma: number; maxZoom: number }> = {
  "least-crop": { label: "Least cropping", sigma: 8, maxZoom: 1.08 },
  recommended: { label: "Recommended", sigma: 20, maxZoom: 1.15 },
  "most-stable": { label: "Most stable", sigma: 45, maxZoom: 1.3 },
};

export function gaussian(xs: number[], sigma: number): number[] {
  const r = Math.ceil(sigma * 3);
  const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  return xs.map((_, i) => {
    let s = 0, w = 0;
    const n = xs.length;
    for (let j = -r; j <= r; j++) {
      // Past the ends, reflect through the end point: a steady pan carries
      // on straight instead of bending back.
      const t = i + j;
      const v = t < 0 ? 2 * xs[0] - xs[Math.min(-t, n - 1)] : t >= n ? 2 * xs[n - 1] - xs[Math.max(2 * n - 2 - t, 0)] : xs[t];
      s += v * k[j + r];
      w += k[j + r];
    }
    return s / w;
  });
}

/** `gaussian` with a line fitted under the window instead of a level: the
 * same away from the ends. At them the path is not tied to where the shake
 * left the first and the last frame, which took up to half as much crop
 * again. */
function smoothLine(v: number[], sigma: number): number[] {
  const n = v.length, r = Math.ceil(sigma * 3), k = Array.from({ length: r + 1 }, (_, i) => Math.exp(-(i * i) / (2 * sigma * sigma)));
  return v.map((own, i) => {
    let s0 = 0, s1 = 0, s2 = 0, t0 = 0, t1 = 0;
    for (let j = Math.max(-r, -i), end = Math.min(r, n - 1 - i); j <= end; j++) {
      const w = k[Math.abs(j)], x = v[i + j];
      s0 += w;
      s1 += w * j;
      s2 += w * j * j;
      t0 += w * x;
      t1 += w * j * x;
    }
    const d = s0 * s2 - s1 * s1;
    return d > 1e-9 ? (s2 * t0 - s1 * t1) / d : own;
  });
}

/** The shift for the source frame showing at second `t` of a clip
 * stabilized before ADR-170, drawn as it always was. */
export function correctionAt(s: Stabilize, t: number): { x: number; y: number } {
  const n = s.x.length;
  if (!n) return { x: 0, y: 0 };
  const i = Math.min(Math.max(Math.floor((t - s.from) * s.rate + 0.5), 0), n - 1);
  return { x: s.x[i], y: s.y[i] };
}

/** What a stabilized clip shows of its source frame: the point (x, y) of the
 * clip's frame, 0 to 1 across it, is (a x + b y + e, c x + d y + f) of the
 * picture. */
export type Steady = [a: number, b: number, c: number, d: number, e: number, f: number];
export const UNMOVED: Steady = [1, 0, 0, 1, 0, 0];

/** That for the source frame showing at second `t` of a `w` by `h` picture:
 * the last one that starts by then, as the decoder picks it. Per frame,
 * never blended: shake can reverse every frame. */
export function steadyAt(s: Stabilize, t: number, w: number, h: number): Steady {
  const at = s.times ? s.times.findLastIndex((v) => v <= t + 1e-6) : Math.floor((t - s.from) * s.rate + 1e-3);
  const i = Math.max(0, Math.min(s.x.length - 1, at));
  const roll = ((s.rotation?.[i] ?? 0) * Math.PI) / 180, k = s.scale?.[i] ?? 1;
  const c = Math.cos(roll) / k, n = Math.sin(roll) / k, z = 1 / s.zoom;
  // The frame's point, back out of the zoom, the shift, the turn and the scale.
  const x = -0.5 * z - s.x[i], y = -0.5 * z - s.y[i];
  return [c * z, (n * h * z) / w, (-n * w * z) / h, c * z, c * x + (n * h * y) / w + 0.5, (-n * w * x) / h + c * y + 0.5];
}

/** The point of the clip's frame that shows (u, v) of its source. */
export function steadyPoint([a, b, c, d, e, f]: Steady, u: number, v: number): { x: number; y: number } {
  const det = a * d - b * c;
  return { x: (d * (u - e) - b * (v - f)) / det, y: (a * (v - f) - c * (u - e)) / det };
}

/** The least zoom at which a `w` by `h` picture turned by `roll` (radians),
 * scaled and moved by (dx, dy) still covers a frame of its own size. */
export function coverZoom(w: number, h: number, roll: number, scale: number, dx: number, dy: number): number {
  const c = Math.cos(roll), s = Math.sin(roll);
  const across = (w * Math.abs(c) + h * Math.abs(s)) / (w * scale - 2 * Math.abs(c * dx + s * dy));
  const down = (w * Math.abs(s) + h * Math.abs(c)) / (h * scale - 2 * Math.abs(c * dy - s * dx));
  return across > 0 && down > 0 ? Math.max(1, across, down) : Infinity;
}

/** A shot whose motion is read from less of the picture than this has no
 * background to go by, only its subject (a face before a bare wall), whose
 * own tilts and leans are not the camera's: its shift alone is used. */
const SURE = 1 / 6;
/** Rounds of smoothing between which the path is held inside the zoom. */
const ROUNDS = 24;

/**
 * A clip's corrections, from the camera's motion between its frames
 * (camera.ts, in pixels of a `w` by `h` frame; null is a cut, and each side
 * is smoothed by itself). What is smoothed is where the camera looks, its
 * roll and its zoom, so a meant pan, tilt or push-in stays one.
 *
 * Where the smooth path would need more zoom than the level allows, it is
 * held at the most that fits and smoothed again, over and over: it bends
 * early and slides along the limit, where cutting it off once would let the
 * shake back in.
 */
export function stabilization(moves: (CameraMove | null)[], w: number, h: number, level: StabilizeLevel, fps = 30): Required<Pick<Stabilize, "x" | "y" | "rotation" | "scale" | "zoom">> {
  const sigma = LEVELS[level].sigma * (fps / 30);
  // Short of the level's zoom by what rounding the numbers may add.
  const most = LEVELS[level].maxZoom - 2e-4;
  // The world point at the frame's center, the roll and the zoom's logarithm.
  const real: number[][] = [[0], [0], [0], [0]];
  const n = moves.length + 1, starts = [0, ...moves.flatMap((m, i) => (m ? [] : [i + 1]))];
  starts.forEach((from, k) => {
    const shot = moves.slice(from, (starts[k + 1] ?? n) - 1) as CameraMove[];
    const sure = shot.map((m) => m.share).sort((a, b) => a - b)[shot.length >> 1] >= SURE;
    if (k) real.forEach((v) => v.push(v[from - 1]));
    shot.forEach((m, j) => {
      const [x, y, r, z] = real.map((v) => v[from + j]);
      const roll = sure ? r + m.roll : r, zoom = sure ? z + Math.log(m.scale) : z, [dx, dy] = sure ? [m.dx, m.dy] : m.shift;
      const c = Math.cos(roll) * Math.exp(-zoom), d = Math.sin(roll) * Math.exp(-zoom);
      [x - c * dx - d * dy, y - c * dy + d * dx, roll, zoom].forEach((v, a) => real[a].push(v));
    });
  });
  const smooth = (path: number[][], by: number) => path.map((v) => starts.flatMap((from, i) => smoothLine(v.slice(from, starts[i + 1] ?? n), by)));
  /** Frame i's correction with the camera a share `k` of the way to `path`. */
  const fix = (path: number[][], i: number, k = 1) => {
    const [ox, oy, r, z] = path.map((v, a) => k * (v[i] - real[a][i]));
    const roll = real[2][i] + r, zoom = Math.exp(real[3][i] + z), c = Math.cos(roll) * zoom, d = Math.sin(roll) * zoom;
    return { roll: r, scale: Math.exp(z), dx: d * oy - c * ox, dy: -d * ox - c * oy };
  };
  const fits = (path: number[][], i: number, k = 1) => {
    const f = fix(path, i, k);
    return coverZoom(w, h, f.roll, f.scale, f.dx, f.dy) <= most;
  };
  /** The path with every frame brought back to the most that fits. */
  const held = (path: number[][]) => {
    const out = path.map((v) => [...v]);
    for (let i = 0; i < n; i++) {
      if (fits(path, i)) continue;
      let lo = 0, hi = 1;
      for (let t = 0; t < 14; t++) {
        const k = (lo + hi) / 2;
        if (fits(path, i, k)) lo = k;
        else hi = k;
      }
      out.forEach((v, a) => (v[i] = real[a][i] + lo * (v[i] - real[a][i])));
    }
    return out;
  };
  let path = smooth(real, sigma);
  if (path[0].some((_, i) => !fits(path, i))) {
    path = real;
    for (let t = 0; t < ROUNDS; t++) path = held(smooth(path, sigma / Math.sqrt(ROUNDS)));
  }
  const out = { x: [] as number[], y: [] as number[], rotation: [] as number[], scale: [] as number[], zoom: 1 };
  for (let i = 0; i < n; i++) {
    const f = fix(path, i), x = +(f.dx / w).toFixed(5), y = +(f.dy / h).toFixed(5), rotation = +((f.roll * 180) / Math.PI).toFixed(3), scale = +f.scale.toFixed(5);
    out.x.push(x);
    out.y.push(y);
    out.rotation.push(rotation);
    out.scale.push(scale);
    out.zoom = Math.max(out.zoom, coverZoom(w, h, (rotation * Math.PI) / 180, scale, x * w, y * h));
  }
  // Up, never down: a zoom rounded down uncovers an edge.
  return { ...out, zoom: Math.ceil(out.zoom * 1e4) / 1e4 };
}
