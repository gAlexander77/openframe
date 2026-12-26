// Where the faces in a picture are: what the YuNet detector's answer means
// (Wu, Peng and Yu 2023; engine/faces.worker.ts runs it). Only where a face
// is, never whose.

import type { Rect01, SaliencyMap } from "./subject";

/** A face, fractions of the picture, and how sure the detector is (0..1). */
export interface Face extends Rect01 {
  score: number;
}

/** The detector reads pictures whose sides are multiples of this. */
export const PAD = 32;

/** The picture's three color planes as the detector takes them: blue, green
 * and red, 0..255, the picture at the top left and black to the next PAD. */
export function facesInput(rgba: ArrayLike<number>, w: number, h: number): { data: Float32Array; w: number; h: number } {
  const W = Math.ceil(w / PAD) * PAD, H = Math.ceil(h / PAD) * PAD, n = W * H, data = new Float32Array(3 * n);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4, o = y * W + x;
      data[o] = rgba[i + 2];
      data[n + o] = rgba[i + 1];
      data[2 * n + o] = rgba[i];
    }
  return { data, w: W, h: H };
}

/** How much two boxes share of what they cover together. */
export function overlap(a: Rect01, b: Rect01): number {
  const w = Math.min(a.right, b.right) - Math.max(a.left, b.left), h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
  if (w <= 0 || h <= 0) return 0;
  const area = (r: Rect01) => (r.right - r.left) * (r.bottom - r.top);
  return (w * h) / (area(a) + area(b) - w * h);
}

/** Of boxes on the same face, the surest one; surest first. */
export function distinct(faces: Face[]): Face[] {
  const out: Face[] = [];
  for (const f of [...faces].sort((a, b) => b.score - a.score)) if (out.every((o) => overlap(o, f) < 0.3)) out.push(f);
  return out;
}

/** The faces in the detector's answer for a `w` x `h` picture given to it as
 * `W` x `H` (facesInput): at each cell of three grids, how sure it is that a
 * face is there, and where from the cell its middle is and how large. */
export function facesFrom(out: Record<string, ArrayLike<number>>, w: number, h: number, W: number, H: number, least: number): Face[] {
  const found: Face[] = [];
  for (const s of [8, 16, 32]) {
    const cls = out[`cls_${s}`], obj = out[`obj_${s}`], box = out[`bbox_${s}`], cols = W / s;
    for (let i = 0; i < cols * (H / s); i++) {
      const score = Math.sqrt(Math.min(1, Math.max(0, cls[i])) * Math.min(1, Math.max(0, obj[i])));
      if (score < least) continue;
      const cx = ((i % cols) + box[i * 4]) * s, cy = (Math.floor(i / cols) + box[i * 4 + 1]) * s;
      const hw = (Math.exp(box[i * 4 + 2]) * s) / 2, hh = (Math.exp(box[i * 4 + 3]) * s) / 2;
      found.push({ left: (cx - hw) / w, right: (cx + hw) / w, top: (cy - hh) / h, bottom: (cy + hh) / h, score });
    }
  }
  return distinct(found);
}

/** How sure the detector has to be of a face for it to lead the framing, and
 * how large it is given the picture (its longer side, pixels). Measured on 530
 * labeled pictures (ADR-183): twice as large found few more that matter. */
export const LEAD = 0.7;
export const LEAD_SIDE = 320;

/** A picture's size with its longer side `side`. */
export const sized = (w: number, h: number, side: number) => ({ w: Math.max(1, Math.round((w * side) / Math.max(w, h))), h: Math.max(1, Math.round((h * side) / Math.max(w, h))) });

/** The faces that are in focus: someone out of focus in front of the camera
 * is larger than the one the shot is about. Detail is measured against the
 * face's own contrast, so a dark face is not taken for a blurred one, and
 * its size, as a large face spreads the same detail over more pixels. */
export function inFocus<F extends Rect01>(faces: F[], rgba: ArrayLike<number>, w: number, h: number): F[] {
  if (faces.length < 2) return faces;
  const Y = (x: number, y: number) => 0.3 * rgba[(y * w + x) * 4] + 0.59 * rgba[(y * w + x) * 4 + 1] + 0.11 * rgba[(y * w + x) * 4 + 2];
  const detail = faces.map((f) => {
    let edges = 0, sum = 0, squares = 0, n = 0;
    for (let y = Math.max(1, Math.floor(f.top * h)); y < Math.min(h - 1, Math.ceil(f.bottom * h)); y++)
      for (let x = Math.max(1, Math.floor(f.left * w)); x < Math.min(w - 1, Math.ceil(f.right * w)); x++) {
        const v = Y(x, y);
        edges += (4 * v - Y(x - 1, y) - Y(x + 1, y) - Y(x, y - 1) - Y(x, y + 1)) ** 2;
        sum += v;
        squares += v * v;
        n++;
      }
    return n ? (Math.sqrt(edges / n) / (Math.sqrt(Math.max(0, squares / n - (sum / n) ** 2)) + 1)) * Math.sqrt(f.bottom - f.top) : 0;
  });
  const most = Math.max(...detail);
  return faces.filter((_, i) => detail[i] >= 0.4 * most);
}

/** What a picture is about when faces were found in it: those, and nothing
 * else that stands out, the middle of a face more than its edge (a crop narrower
 * than the face has it nowhere better otherwise, and stood still while half of it
 * left). The map itself without one. */
export function led<M extends SaliencyMap>(map: M, faces: Rect01[] = []): M {
  if (!faces.length) return map;
  const { w, h } = map, v = new Float32Array(w * h);
  const inner = (at: number, from: number, to: number) => 1 - 0.8 * Math.min(1, Math.abs((2 * at - from - to) / (to - from)));
  for (const f of faces)
    for (let y = Math.max(0, Math.floor(f.top * h)); y < Math.min(h, Math.ceil(f.bottom * h)); y++)
      for (let x = Math.max(0, Math.floor(f.left * w)); x < Math.min(w, Math.ceil(f.right * w)); x++)
        v[y * w + x] = Math.max(v[y * w + x], inner((x + 0.5) / w, f.left, f.right) * inner((y + 0.5) / h, f.top, f.bottom));
  return { ...map, v, faces };
}

/** An RGBA picture a whole number of times smaller, each pixel the mean of
 * those it stands for. */
export function shrunk(rgba: ArrayLike<number>, w: number, h: number, by: number): { data: Uint8ClampedArray; w: number; h: number } {
  const W = Math.floor(w / by), H = Math.floor(h / by), data = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let r = 0, g = 0, b = 0;
      for (let j = 0; j < by; j++)
        for (let i = 0; i < by; i++) {
          const o = ((y * by + j) * w + x * by + i) * 4;
          r += rgba[o];
          g += rgba[o + 1];
          b += rgba[o + 2];
        }
      data.set([r / (by * by), g / (by * by), b / (by * by), 255], (y * W + x) * 4);
    }
  return { data, w: W, h: H };
}
