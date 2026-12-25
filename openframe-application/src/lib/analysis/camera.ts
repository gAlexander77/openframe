// How the camera moved between two frames: shift, roll and zoom (a
// similarity), for stabilization. The picture is cut into cells; the most
// textured point of each is followed into the next frame (Lucas and Kanade,
// coarse to fine), and the one motion most of the cells agree on is the
// camera's (random sample consensus, then a robust fit). A subject walking
// through, or water in a corner, moves its own cells and is outvoted.

/** Analysis frames: the long side, in pixels. */
export const LONG_SIDE = 512;
/** One followed point a cell of this many pixels. */
const CELL = 32;
/** Half the followed patch. */
const R = 7;
const LEVELS = 4;

/** The size frames are read at: square pixels, both sides even at every level. */
export function cameraSize(width: number, height: number): { w: number; h: number } {
  const k = LONG_SIDE / Math.max(width, height), m = 2 ** (LEVELS - 1);
  return { w: Math.max(CELL * 2, Math.round((width * k) / m) * m), h: Math.max(CELL * 2, Math.round((height * k) / m) * m) };
}

/** A gray frame at full, half, quarter and eighth size. */
export interface View {
  w: number;
  h: number;
  levels: Float32Array[];
  /** How well each cell has followed the camera so far, 0 to 1 (set by
   * cameraMove). */
  trust?: Float32Array;
}

export function viewOf(gray: ArrayLike<number>, w: number, h: number): View {
  const levels = [Float32Array.from(gray)];
  for (let l = 1; l < LEVELS; l++) {
    const a = levels[l - 1], aw = w >> (l - 1), bw = w >> l, bh = h >> l, b = new Float32Array(bw * bh);
    for (let y = 0; y < bh; y++)
      for (let x = 0; x < bw; x++) {
        const i = 2 * y * aw + 2 * x;
        b[y * bw + x] = (a[i] + a[i + 1] + a[i + aw] + a[i + aw + 1]) / 4;
      }
    levels.push(b);
  }
  return { w, h, levels };
}

/** The picture's motion from one frame to the next, about the frame's
 * center: a point at p goes to scale * turned(p) + (dx, dy). Analysis
 * pixels, radians. */
export interface CameraMove {
  dx: number;
  dy: number;
  roll: number;
  scale: number;
  /** The mean shift of the points that follow it: all to go by when too few
   * do to tell a turn. */
  shift: [number, number];
  /** How much of the picture follows it, 0 to 1, its edges counting most. */
  share: number;
}

/** Least texture (gray levels squared a pixel, in the weaker direction) a
 * point needs to be followed: noise alone has less. */
const TEXTURE = 0.3;

/** The most textured point of every cell, full-size pixels. */
function points(v: View): number[] {
  const g = v.levels[1], w = v.w >> 1, h = v.h >> 1, c = CELL >> 1, r = R >> 1, edge = r + 2;
  const xx = new Float32Array(w * h), yy = new Float32Array(w * h), xy = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++)
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x, gx = (g[i + 1] - g[i - 1]) / 2, gy = (g[i + w] - g[i - w]) / 2;
      xx[i] = gx * gx;
      yy[i] = gy * gy;
      xy[i] = gx * gy;
    }
  const out: number[] = [];
  for (let cy = 0; cy + c <= h; cy += c)
    for (let cx = 0; cx + c <= w; cx += c) {
      let best = TEXTURE, bx = -1, by = -1;
      for (let y = Math.max(cy, edge); y < Math.min(cy + c, h - edge); y += 3)
        for (let x = Math.max(cx, edge); x < Math.min(cx + c, w - edge); x += 3) {
          let a = 0, b = 0, m = 0;
          for (let j = y - r; j <= y + r; j++)
            for (let i = j * w + x - r, end = i + 2 * r; i <= end; i++) {
              a += xx[i];
              b += yy[i];
              m += xy[i];
            }
          const weak = ((a + b) / 2 - Math.sqrt(((a - b) / 2) ** 2 + m * m)) / (2 * r + 1) ** 2;
          if (weak > best) {
            best = weak;
            bx = x;
            by = y;
          }
        }
      if (bx >= 0) out.push(2 * bx, 2 * by);
    }
  return out;
}

const SIDE = 2 * R + 1, AREA = SIDE * SIDE;
const patch = new Float32Array(AREA), gradX = new Float32Array(AREA), gradY = new Float32Array(AREA), wide = new Float32Array((SIDE + 2) ** 2);

/** The square of `side` pixels around (x, y), between pixels too; the edge
 * is repeated past the picture. Returns its mean. */
function sample(g: Float32Array, w: number, h: number, x: number, y: number, side: number, out: Float32Array): number {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, r = side >> 1;
  const a = (1 - fx) * (1 - fy), b = fx * (1 - fy), c = (1 - fx) * fy, d = fx * fy;
  let sum = 0, o = 0;
  if (x0 - r >= 0 && y0 - r >= 0 && x0 + r + 1 < w && y0 + r + 1 < h) {
    for (let j = y0 - r; j <= y0 + r; j++)
      for (let i = j * w + x0 - r, end = i + side; i < end; i++) sum += out[o++] = a * g[i] + b * g[i + 1] + c * g[i + w] + d * g[i + w + 1];
  } else {
    const cx = (v: number) => Math.max(0, Math.min(w - 1, v)), cy = (v: number) => Math.max(0, Math.min(h - 1, v)) * w;
    for (let j = y0 - r; j <= y0 + r; j++)
      for (let i = x0 - r; i <= x0 + r; i++) sum += out[o++] = a * g[cy(j) + cx(i)] + b * g[cy(j) + cx(i + 1)] + c * g[cy(j + 1) + cx(i)] + d * g[cy(j + 1) + cx(i + 1)];
  }
  return sum / (side * side);
}

/** How exactly a sharp point follows the camera (analysis pixels). A looser
 * measure settles for a motion between the background's and the subject's. */
const EXACT = 0.15;
/** How much worse than pixel noise alone a patch is placed, as a variance. */
const SPREAD = 40;
const moved = new Float32Array(AREA);

/** Where the patch around (x, y) of `a` went in `b`, and how far off that
 * may be (its variance): a soft patch is placed less exactly than a sharp
 * one. null when lost. The patches' means are taken out, so a change of
 * light is not a move. */
function follow(a: View, b: View, x: number, y: number): [number, number, number] | null {
  let dx = 0, dy = 0, off = 0;
  for (let l = LEVELS - 1; l >= 0; l--) {
    const k = 1 / 2 ** l, w = a.w >> l, h = a.h >> l, px = (x + 0.5) * k - 0.5, py = (y + 0.5) * k - 0.5;
    sample(a.levels[l], w, h, px, py, SIDE + 2, wide);
    let mean = 0, mx = 0, my = 0;
    for (let j = 0, o = 0; j < SIDE; j++)
      for (let i = 0, p = (j + 1) * (SIDE + 2) + 1; i < SIDE; i++, o++, p++) {
        mean += patch[o] = wide[p];
        mx += gradX[o] = (wide[p + 1] - wide[p - 1]) / 2;
        my += gradY[o] = (wide[p + SIDE + 2] - wide[p - SIDE - 2]) / 2;
      }
    mean /= AREA;
    mx /= AREA;
    my /= AREA;
    let xx = 0, yy = 0, xy = 0, power = 0;
    for (let o = 0; o < AREA; o++) {
      const gx = (gradX[o] -= mx), gy = (gradY[o] -= my), p = (patch[o] -= mean);
      xx += gx * gx;
      yy += gy * gy;
      xy += gx * gy;
      power += p * p;
    }
    const det = xx * yy - xy * xy;
    // Flat at this size: the finer ones may still tell.
    if (det < 1e-3 * AREA * AREA) {
      if (l === 0) return null;
      continue;
    }
    dx *= k;
    dy *= k;
    let left = 0;
    for (let n = 0; n < 8; n++) {
      const m = sample(b.levels[l], w, h, px + dx, py + dy, SIDE, moved);
      let ex = 0, ey = 0;
      left = 0;
      for (let o = 0; o < AREA; o++) {
        const e = moved[o] - m - patch[o];
        ex += e * gradX[o];
        ey += e * gradY[o];
        left += e * e;
      }
      const sx = (yy * ex - xy * ey) / det, sy = (xx * ey - xy * ex) / det;
      dx -= sx;
      dy -= sy;
      if (sx * sx + sy * sy < (l ? 1e-3 : 1e-5)) break;
    }
    if (l === 0) {
      if (left > 0.4 * power) return null;
      const weak = (xx + yy) / 2 - Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy);
      off = EXACT * EXACT + (SPREAD * left) / AREA / weak;
    }
    dx /= k;
    dy /= k;
    if (!(Math.abs(dx) < a.w / 2 && Math.abs(dy) < a.h / 2)) return null;
  }
  const nx = x + dx, ny = y + dy;
  return nx >= 1 && ny >= 1 && nx < a.w - 2 && ny < a.h - 2 ? [nx, ny, off] : null;
}

/** A point farther off than this does not follow the motion at all. */
const AGREES = 1.5;
/** What a point says about the camera by where it is, from the center: a
 * subject stands in the middle, what runs round the edge is background. */
const say = (x: number, y: number, v: View) => 0.1 + Math.max(Math.abs(x) / v.w, Math.abs(y) / v.h) ** 3 * 8;
/** How much of a cell's trust comes from the last frame alone, what it is
 * before any, and what a cell with none still counts for. */
const FRESH = 0.2, UNKNOWN = 0.5, LEAST = 0.2;
/** The most a handheld camera turns (radians) or zooms (logarithm) from one
 * frame to the next; more is a wrong match. */
const MOST_ROLL = 0.2, MOST_ZOOM = 0.2;

/**
 * The camera's motion from `a` to `b`, or null when no motion explains
 * enough of the picture: a cut, a flash, a black or empty frame.
 */
export function cameraMove(a: View, b: View): CameraMove | null {
  const from = points(a), p: number[] = [], q: number[] = [], v: number[] = [], vote: number[] = [], cell: number[] = [];
  const cx = (a.w - 1) / 2, cy = (a.h - 1) / 2, across = Math.ceil(a.w / CELL);
  // What has moved with the camera so far is what to go by. Where near and far
  // ground move apart, neither has the most points for long, and picking the
  // better one anew each frame would jump between them.
  const trust = a.trust ?? new Float32Array(across * Math.ceil(a.h / CELL)).fill(UNKNOWN);
  for (let i = 0; i < from.length; i += 2) {
    const to = follow(a, b, from[i], from[i + 1]);
    if (!to) continue;
    p.push(from[i] - cx, from[i + 1] - cy);
    q.push(to[0] - cx, to[1] - cy);
    v.push(to[2]);
    cell.push(Math.floor(from[i + 1] / CELL) * across + Math.floor(from[i] / CELL));
    vote.push(say(from[i] - cx, from[i + 1] - cy, a) * (LEAST + trust[cell.at(-1)!]));
  }
  const n = p.length / 2;
  if (n < 6) return null;
  // Points as complex numbers: q = (ar + i ai) p + (bx + i by).
  const off = (i: number, ar: number, ai: number, bx: number, by: number) => {
    const x = p[2 * i], y = p[2 * i + 1], ex = ar * x - ai * y + bx - q[2 * i], ey = ai * x + ar * y + by - q[2 * i + 1];
    return ex * ex + ey * ey;
  };
  let best = Infinity, m = [1, 0, 0, 0], seed = 1;
  const next = () => ((seed = (seed * 16807) % 2147483647) % n);
  const least = (a.w / 8) ** 2;
  for (let t = 0; t < 300; t++) {
    const i = next(), j = next();
    const x = p[2 * j] - p[2 * i], y = p[2 * j + 1] - p[2 * i + 1], d = x * x + y * y;
    if (d < least) continue;
    const s = q[2 * j] - q[2 * i], u = q[2 * j + 1] - q[2 * i + 1];
    const ar = (s * x + u * y) / d, ai = (u * x - s * y) / d;
    if (Math.abs(Math.atan2(ai, ar)) > MOST_ROLL || Math.abs(Math.log(Math.hypot(ar, ai))) > MOST_ZOOM) continue;
    const bx = q[2 * i] - (ar * p[2 * i] - ai * p[2 * i + 1]), by = q[2 * i + 1] - (ai * p[2 * i] + ar * p[2 * i + 1]);
    let cost = 0;
    for (let k = 0; k < n && cost < best; k++) {
      const e = off(k, ar, ai, bx, by);
      cost += (vote[k] * e) / (e + v[k]);
    }
    if (cost < best) {
      best = cost;
      m = [ar, ai, bx, by];
    }
  }
  // Fit them all, each by how well it agrees: what is left of the subject
  // (a head that sways slowly) counts less every round.
  let shift: [number, number] = [0, 0];
  for (let round = 0; round < 10; round++) {
    let sum = 0, px = 0, py = 0, qx = 0, qy = 0;
    const weight = Array.from({ length: n }, (_, i) => (vote[i] * v[i]) / (off(i, m[0], m[1], m[2], m[3]) + v[i]) ** 2);
    weight.forEach((k, i) => {
      sum += k;
      px += k * p[2 * i];
      py += k * p[2 * i + 1];
      qx += k * q[2 * i];
      qy += k * q[2 * i + 1];
    });
    px /= sum;
    py /= sum;
    qx /= sum;
    qy /= sum;
    shift = [qx - px, qy - py];
    let d = 0, r = 0, s = 0;
    weight.forEach((k, i) => {
      const x = p[2 * i] - px, y = p[2 * i + 1] - py, u = q[2 * i] - qx, t = q[2 * i + 1] - qy;
      d += k * (x * x + y * y);
      r += k * (u * x + t * y);
      s += k * (t * x - u * y);
    });
    const ar = r / d, ai = s / d;
    m = [ar, ai, qx - (ar * px - ai * py), qy - (ai * px + ar * py)];
  }
  const agree = p.filter((_, i) => i < n && off(i, m[0], m[1], m[2], m[3]) < AGREES * AGREES).length;
  if (agree < 6 || agree < n / 5) return null;
  let share = 0, all = 0;
  for (let y = CELL / 2; y < a.h; y += CELL) for (let x = CELL / 2; x < a.w; x += CELL) all += say(x - cx, y - cy, a);
  b.trust = trust.slice();
  cell.forEach((c, i) => {
    const follows = 1 / (1 + off(i, m[0], m[1], m[2], m[3]) / v[i]);
    b.trust![c] += FRESH * (follows - trust[c]);
    share += (say(p[2 * i], p[2 * i + 1], a) * follows ** 2) / all;
  });
  return { dx: m[2], dy: m[3], roll: Math.atan2(m[1], m[0]), scale: Math.hypot(m[0], m[1]), shift, share };
}
