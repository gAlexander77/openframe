// Motion tracking (CapCut's Tracking, Resolve's point tracker): follow a box
// from frame to frame by normalized cross-correlation of its picture in a
// window around where it last was, on small gray frames. The template
// adapts slowly while the match is good, so lighting and slow turns do not
// lose it. While the match is poor (the subject is hidden) the box holds
// still and the whole frame is searched for it, so one that comes back
// somewhere else is found again (ADR-164).
// BoxTracker gives the position alone; ShapeTracker the size and the angle
// too, for a mask (ADR-174).

/** A box in analysis pixels: top-left corner and size. */
export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Where the box's center is on a frame, and how well it matched (-1..1). */
export interface Tracked {
  x: number;
  y: number;
  score: number;
}

/** Below this the match is taken as lost and the box holds still. */
export const LOST = 0.5;
/** How well a lost subject must match to be taken as found again: more than
 * to keep following it, since the whole frame has more to mistake for it. */
const FOUND = 0.7;
/** At most this many template pixels a side: a big box is sampled sparser. */
const SAMPLES = 40;

export class BoxTracker {
  private readonly tpl: Float32Array;
  private readonly offs: Int32Array;
  private readonly bw: number;
  private readonly bh: number;
  private x: number;
  private y: number;

  /** `radius`: the most the box moves between frames, in pixels. */
  constructor(first: Uint8Array, private readonly width: number, private readonly height: number, box: Box, private readonly radius = Math.max(8, Math.round(width * 0.06))) {
    this.bw = Math.max(4, Math.min(width, Math.round(box.w)));
    this.bh = Math.max(4, Math.min(height, Math.round(box.h)));
    this.x = Math.max(0, Math.min(width - this.bw, Math.round(box.x)));
    this.y = Math.max(0, Math.min(height - this.bh, Math.round(box.y)));
    const step = Math.max(1, Math.ceil(Math.max(this.bw, this.bh) / SAMPLES));
    const offs: number[] = [];
    for (let j = 0; j < this.bh; j += step) for (let i = 0; i < this.bw; i += step) offs.push(j * width + i);
    this.offs = Int32Array.from(offs);
    this.tpl = this.patch(first, this.x, this.y);
  }

  /** The box's pixels at (x, y), mean removed, unit length. */
  private patch(gray: Uint8Array, x: number, y: number): Float32Array {
    const out = new Float32Array(this.offs.length);
    const at = y * this.width + x;
    let mean = 0;
    for (let k = 0; k < out.length; k++) mean += out[k] = gray[at + this.offs[k]];
    mean /= out.length;
    let norm = 0;
    for (let k = 0; k < out.length; k++) norm += (out[k] -= mean) ** 2;
    norm = Math.sqrt(norm) || 1;
    for (let k = 0; k < out.length; k++) out[k] /= norm;
    return out;
  }

  /** Correlation of the template with the frame's pixels at (x, y), reading
   * every `skip`th of them. */
  private score(gray: Uint8Array, x: number, y: number, skip = 1): number {
    const at = y * this.width + x;
    const n = Math.ceil(this.offs.length / skip);
    let s = 0, q = 0, c = 0;
    for (let k = 0; k < this.offs.length; k += skip) {
      const v = gray[at + this.offs[k]];
      s += v;
      q += v * v;
      c += v * this.tpl[k];
    }
    const sd = Math.sqrt(q - (s * s) / n);
    // The template is zero-mean, so the window's mean drops out of c.
    return sd > 1e-6 ? c / sd : 0;
  }

  /** Where the box is on the next frame. */
  next(gray: Uint8Array): Tracked {
    const r = this.radius;
    const x0 = Math.round(this.x), y0 = Math.round(this.y);
    const lx = Math.max(0, x0 - r), hx = Math.min(this.width - this.bw, x0 + r);
    const ly = Math.max(0, y0 - r), hy = Math.min(this.height - this.bh, y0 + r);
    let [best, bx, by] = this.peak(gray, lx, hx, ly, hy);
    if (best < LOST) {
      const again = this.find(gray);
      if (again[0] < FOUND) return { ...this.center(), score: best };
      [best, bx, by] = again;
    }
    // A parabola through the peak and its neighbors finds the fraction.
    const frac = (l: number, c: number, h: number) => {
      const d = l - 2 * c + h;
      return d < 0 ? Math.max(-0.5, Math.min(0.5, (l - h) / (2 * d))) : 0;
    };
    const fx = bx > 0 && bx < this.width - this.bw ? frac(this.score(gray, bx - 1, by), best, this.score(gray, bx + 1, by)) : 0;
    const fy = by > 0 && by < this.height - this.bh ? frac(this.score(gray, bx, by - 1), best, this.score(gray, bx, by + 1)) : 0;
    this.x = bx + fx;
    this.y = by + fy;
    // Adapt a little while the match is sure; never toward a poor match.
    if (best > 0.8) {
      const now = this.patch(gray, bx, by);
      let norm = 0;
      for (let k = 0; k < now.length; k++) norm += (this.tpl[k] = 0.9 * this.tpl[k] + 0.1 * now[k]) ** 2;
      norm = Math.sqrt(norm) || 1;
      for (let k = 0; k < now.length; k++) this.tpl[k] /= norm;
    }
    return { ...this.center(), score: best };
  }

  /** The best match with the box's corner in these bounds: score, x, y. */
  private peak(gray: Uint8Array, lx: number, hx: number, ly: number, hy: number, skip = 1): [number, number, number] {
    let best = -2, bx = lx, by = ly;
    for (let y = ly; y <= hy; y++)
      for (let x = lx; x <= hx; x++) {
        const s = this.score(gray, x, y, skip);
        if (s > best) [best, bx, by] = [s, x, y];
      }
    return [best, bx, by];
  }

  /** The subject anywhere on the frame: every place with a seventh of the
   * template, then the best one in full. */
  private find(gray: Uint8Array): [number, number, number] {
    const mx = this.width - this.bw, my = this.height - this.bh;
    const [, x, y] = this.peak(gray, 0, mx, 0, my, this.offs.length > 200 ? 7 : 1);
    return this.peak(gray, Math.max(0, x - 1), Math.min(mx, x + 1), Math.max(0, y - 1), Math.min(my, y + 1));
  }

  center() {
    return { x: this.x + this.bw / 2, y: this.y + this.bh / 2 };
  }
}

/** A subject's position, how many times its first size it is, and how far it
 * has turned since (radians, clockwise). */
export interface Shaped extends Tracked {
  scale: number;
  turn: number;
}

/** A place, with the scale times the cosine and the sine of the turn. */
interface Pose {
  x: number;
  y: number;
  a: number;
  b: number;
  score: number;
}

/** How exactly the picture must tell the size for it to be taken: the
 * standard error of the box's corner, in pixels, from the noise left over.
 * Measured on 120 subjects (ADR-174): a looser limit let more sizes run off,
 * a tighter one gave up on more that grew. */
const SURE = 0.05;
/** The most the tracker's own error moves the box's corner over a shot. */
const ERROR = 0.5;

/** A size (or an angle) through a shot, held at `start` when nothing in it
 * takes the edge of a box `reach` pixels from its center further than the
 * tracker's own error does: a mask must not breathe on a subject that only
 * moves. */
export const settled = (v: number[], start: number, reach: number) => (v.some((x) => Math.abs(x - start) * reach > ERROR) ? v : v.map(() => start));

/**
 * Follows a box as BoxTracker does, and its size and angle with it (ADR-174):
 * from where that puts it, the position, size, angle and brightness that make
 * the subject's first picture this frame's are fitted at once, by least
 * squares, pixels that disagree (what is behind it) counting little. Where
 * the picture cannot tell the size, a bare wall or a blur, the size and angle
 * hold and the box moves as BoxTracker says.
 */
export class ShapeTracker {
  private readonly box: BoxTracker;
  private readonly passes: number;
  /** The points compared, from the box's center at its first size. */
  private readonly u: Float32Array;
  private readonly v: Float32Array;
  /** The subject's brightness at each, and its slope across and down. */
  private readonly tpl: Float32Array;
  private readonly tu: Float32Array;
  private readonly tv: Float32Array;
  private pose: Pose;
  private went = [0, 0];

  constructor(first: Uint8Array, private readonly width: number, private readonly height: number, box: Box) {
    this.box = new BoxTracker(first, width, height, box);
    const w = Math.max(4, box.w), h = Math.max(4, box.h), step = Math.max(1, Math.max(w, h) / SAMPLES);
    this.passes = Math.round(step);
    // Between whole pixels: their centers are at 0, 1, 2.
    this.pose = { x: box.x + box.w / 2 - 0.5, y: box.y + box.h / 2 - 0.5, a: 1, b: 0, score: 1 };
    const u: number[] = [], v: number[] = [], nx = Math.floor(w / 2 / step), ny = Math.floor(h / 2 / step);
    for (let j = -ny; j <= ny; j++) for (let i = -nx; i <= nx; i++) if (this.inside(this.pose.x + i * step, this.pose.y + j * step)) u.push(i * step), v.push(j * step);
    this.u = Float32Array.from(u);
    this.v = Float32Array.from(v);
    [this.tpl, this.tu, this.tv] = [0, 0, 0].map(() => new Float32Array(u.length));
    this.read(this.soft(first), this.pose, this.tpl, this.tu, this.tv);
  }

  next(gray: Uint8Array): Shaped {
    const was = this.pose, from = this.box.center(), box = this.box.next(gray), g = this.soft(gray);
    const moved = [box.x - from.x, box.y - from.y];
    // From where the box went, and on as the subject was going: a box that
    // has lost it to something alike, or to its growing, is not followed.
    const fits = [moved, this.went].map(([dx, dy]) => this.fit(g, was.x + dx, was.y + dy)).filter((p) => p !== null);
    const best = fits.sort((p, q) => q.score - p.score)[0];
    this.pose = best ?? { ...was, x: was.x + moved[0], y: was.y + moved[1], score: box.score };
    this.went = [this.pose.x - was.x, this.pose.y - was.y];
    if (best) this.learn(g);
    const { x, y, a, b, score } = this.pose;
    return { x: x + 0.5, y: y + 0.5, scale: Math.hypot(a, b), turn: Math.atan2(b, a), score };
  }

  /** The frame blurred to about the distance between the points, so what lies
   * between them counts. */
  private soft(gray: Uint8Array): Float32Array {
    const { width: w, height: h } = this, a = Float32Array.from(gray), b = new Float32Array(w * h);
    for (let n = 0; n < this.passes; n++) {
      for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) b[i] = (a[x ? i - 1 : i] + 2 * a[i] + a[x < w - 1 ? i + 1 : i]) / 4;
      for (let y = 0; y < h; y++) for (let x = 0, i = y * w; x < w; x++, i++) a[i] = (b[y ? i - w : i] + 2 * b[i] + b[y < h - 1 ? i + w : i]) / 4;
    }
    return a;
  }

  private inside(x: number, y: number) {
    return x >= 1 && y >= 1 && x < this.width - 2 && y < this.height - 2;
  }

  /** The frame's brightness at every point of the subject in a pose, NaN off
   * the picture, and its slope along the subject's own axes. */
  private read(g: Float32Array, { x, y, a, b }: Pose, out: Float32Array, du?: Float32Array, dv?: Float32Array) {
    const { u, v, width: w } = this;
    for (let k = 0; k < u.length; k++) {
      const px = x + a * u[k] - b * v[k], py = y + b * u[k] + a * v[k];
      if (!this.inside(px, py)) {
        out[k] = NaN;
        continue;
      }
      const x0 = Math.floor(px), y0 = Math.floor(py), fx = px - x0, fy = py - y0, i = y0 * w + x0;
      const at = (j: number) => (g[j] * (1 - fx) + g[j + 1] * fx) * (1 - fy) + (g[j + w] * (1 - fx) + g[j + w + 1] * fx) * fy;
      out[k] = at(i);
      if (!du || !dv) continue;
      const gx = (at(i + 1) - at(i - 1)) / 2, gy = (at(i + w) - at(i - w)) / 2;
      du[k] = a * gx + b * gy;
      dv[k] = a * gy - b * gx;
    }
  }

  /** How the subject is lit in `now`: now = gain * its picture + lift, and
   * how well they correlate. */
  private light(now: Float32Array): { gain: number; lift: number; score: number } {
    let n = 0, s = 0, q = 0, t = 0, r = 0, c = 0;
    for (let k = 0; k < now.length; k++) {
      const i = now[k], j = this.tpl[k];
      if (Number.isNaN(i)) continue;
      n++;
      s += i;
      q += i * i;
      t += j;
      r += j * j;
      c += i * j;
    }
    const own = r - (t * t) / n, its = q - (s * s) / n, both = c - (s * t) / n, gain = own > 1e-6 ? both / own : 0;
    return { gain, lift: (s - gain * t) / n, score: own * its > 1e-6 ? both / Math.sqrt(own * its) : 0 };
  }

  /** The pose near (x, y) that makes the subject's picture the frame's
   * (Gauss and Newton), or null where the frame does not tell it. */
  private fit(g: Float32Array, x: number, y: number): Pose | null {
    const { u, v, tpl, tu, tv, pose: was } = this, n = u.length, now = new Float32Array(n), size = Math.hypot(was.a, was.b);
    const far = Math.max(...[0, n - 1].map((k) => Math.hypot(u[k], v[k])));
    const p: Pose = { ...was, x, y };
    let gain = 1, lift = 0, sure = false;
    for (let round = 0; round < 20; round++) {
      this.read(g, p, now);
      if (!round) ({ gain, lift } = this.light(now));
      const off = now.map((i, k) => i - gain * tpl[k] - lift), left = off.filter((e) => !Number.isNaN(e)).map(Math.abs).sort();
      // Half of it has left the picture.
      if (left.length < Math.max(12, n / 2)) return null;
      // What is off by more than most of it is does not belong to it.
      const spread = 2.5 * Math.max(0.5, 1.4826 * left[left.length >> 1]);
      const m = Array.from({ length: 6 }, () => new Float64Array(6)), r = new Float64Array(6), d = p.a * p.a + p.b * p.b;
      let kept = 0, sum = 0;
      for (let k = 0; k < n; k++) {
        const e = off[k];
        if (Number.isNaN(e)) continue;
        const weight = 1 / (1 + (e / spread) ** 2) ** 2, gx = (gain * (p.a * tu[k] - p.b * tv[k])) / d, gy = (gain * (p.b * tu[k] + p.a * tv[k])) / d;
        const by = [gx, gy, gx * u[k] + gy * v[k], gy * u[k] - gx * v[k], -tpl[k], -1];
        kept += weight;
        sum += weight * e * e;
        for (let i = 0; i < 6; i++) {
          r[i] += weight * by[i] * e;
          for (let j = 0; j < 6; j++) m[i][j] += weight * by[i] * by[j];
        }
      }
      const inv = inverse(m);
      if (!inv) return null;
      const step = inv.map((row) => row.reduce((s, c, i) => s + c * r[i], 0));
      p.x -= step[0];
      p.y -= step[1];
      p.a -= step[2];
      p.b -= step[3];
      gain -= step[4];
      lift -= step[5];
      // A subject changes little from one frame to the next, and is not far
      // from where it was looked for: anything else is a wrong fit.
      const grown = Math.hypot(p.a, p.b) / size;
      if (!(grown > 0.8 && grown < 1.25 && Math.hypot(p.x - x, p.y - y) < 3 + far / 4)) return null;
      sure = Math.sqrt(Math.max(0.25, sum / kept) * Math.max(inv[2][2], inv[3][3])) * far < SURE * size;
      if (Math.abs(step[0]) + Math.abs(step[1]) + (Math.abs(step[2]) + Math.abs(step[3])) * far < 0.01) break;
    }
    this.read(g, p, now);
    p.score = this.light(now).score;
    return sure && p.score > FOUND ? p : null;
  }

  /** Take a tenth of how it looks now, so a slow change of light or of face
   * does not lose it. */
  private learn(g: Float32Array) {
    const [now, du, dv] = [0, 0, 0].map(() => new Float32Array(this.u.length));
    this.read(g, this.pose, now, du, dv);
    const { gain, lift, score } = this.light(now);
    if (score < 0.8) return;
    for (let k = 0; k < now.length; k++) {
      if (Number.isNaN(now[k])) continue;
      this.tpl[k] += 0.1 * ((now[k] - lift) / gain - this.tpl[k]);
      this.tu[k] += 0.1 * (du[k] / gain - this.tu[k]);
      this.tv[k] += 0.1 * (dv[k] / gain - this.tv[k]);
    }
  }
}

/** The inverse of a symmetric matrix of least squares (Gauss and Jordan), or
 * null when it says nothing about one of its unknowns. */
function inverse(m: Float64Array[]): number[][] | null {
  const n = m.length, a = m.map((row, i) => [...row, ...row.map((_, j) => Number(i === j))]);
  for (let i = 0; i < n; i++) {
    const p = a[i][i];
    if (!(p > 1e-9)) return null;
    for (let k = i; k < 2 * n; k++) a[i][k] /= p;
    for (let j = 0; j < n; j++) {
      const f = a[j][i];
      if (j !== i && f) for (let k = i; k < 2 * n; k++) a[j][k] -= f * a[i][k];
    }
  }
  return a.map((row) => row.slice(n));
}

/**
 * Keyframes for a tracked path: the fewest points (Ramer-Douglas-Peucker)
 * whose straight segments stay within `tol` of every sample, so a steady
 * move is two keys and a wobble keeps its turns.
 */
export function thin(values: number[], tol: number): number[] {
  if (values.length <= 2) return values.map((_, i) => i);
  const keep = new Uint8Array(values.length);
  keep[0] = keep[values.length - 1] = 1;
  const stack: [number, number][] = [[0, values.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop()!;
    let far = -1, dist = tol;
    for (let i = a + 1; i < b; i++) {
      const line = values[a] + ((values[b] - values[a]) * (i - a)) / (b - a);
      const d = Math.abs(values[i] - line);
      if (d > dist) [far, dist] = [i, d];
    }
    if (far < 0) continue;
    keep[far] = 1;
    stack.push([a, far], [far, b]);
  }
  return [...keep.keys()].filter((i) => keep[i]);
}
