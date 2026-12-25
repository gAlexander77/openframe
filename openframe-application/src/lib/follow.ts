// Pinning a layer to a tracked subject (CapCut's Tracking). The tracker
// (analysis/track.ts) gives the subject's path in the source picture; this
// carries it onto the canvas through the followed clip's own transform at
// each frame (its keyframes, stabilization and anchor included) and writes
// the pinned layer's position as keyframes, so it moves with the subject
// and stays editable. Position only: the layer keeps its scale and angle.
// A mask can follow instead (ADR-167): the same path, written on the mask's
// own x and y, in fractions of the picture it sits on.

import { gaussian, steadyPoint } from "./analysis/stabilize";
import { thin } from "./analysis/track";
import { pictureAspect, type Region } from "./align";
import { paramAt } from "./keyframes";
import { maskReach } from "./mask";
import { updateClip } from "./project/ops";
import type { AdjustmentClip, Clip, Id, Keyframe, Mask, Project, VideoClip, VisualClip } from "./project/types";
import { layerAt, type Layer } from "./render/plan";
import { fittedSize } from "./render/size";

/** A subject's path: source seconds, and its center in fractions of the
 * uncropped source picture. */
export interface Path {
  times: number[];
  x: number[];
  y: number[];
}

/** Where a layer's picture is placed: what onCanvas and inSource read. With
 * its source, points are carried through its stabilization too. */
export type Placed = Pick<Layer, "x" | "y" | "scale" | "scaleY" | "rotation" | "flipX" | "flipY"> & Partial<Pick<Layer, "source">>;

const steadyOf = (l: Placed) => (l.source?.kind === "video" ? l.source.steady : undefined);

/** Canvas pixels of a point of the clip's picture (fractions of its
 * uncropped source), as `layer` places it. */
export function onCanvas(p: Project, c: VisualClip, layer: Placed, u: number, v: number) {
  const { w, h } = fittedSize(p, c), steady = steadyOf(layer);
  const at = steady ? steadyPoint(steady, u, v) : { x: u, y: v };
  const lx = (at.x - 0.5) * w * layer.scale * (layer.flipX ? -1 : 1);
  const ly = (at.y - 0.5) * h * (layer.scaleY ?? layer.scale) * (layer.flipY ? -1 : 1);
  const rad = (layer.rotation * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad);
  return { x: p.width * (0.5 + layer.x) + cos * lx - sin * ly, y: p.height * (0.5 + layer.y) + sin * lx + cos * ly };
}

/** The picture point (source fractions) under canvas pixel (x, y). */
export function inSource(p: Project, c: VisualClip, layer: Placed, x: number, y: number) {
  const { w, h } = fittedSize(p, c);
  const dx = x - p.width * (0.5 + layer.x), dy = y - p.height * (0.5 + layer.y);
  const rad = (layer.rotation * Math.PI) / 180, cos = Math.cos(rad), sin = Math.sin(rad);
  const lx = cos * dx + sin * dy, ly = -sin * dx + cos * dy;
  const u = 0.5 + lx / (w * layer.scale * (layer.flipX ? -1 : 1)), v = 0.5 + ly / (h * (layer.scaleY ?? layer.scale) * (layer.flipY ? -1 : 1));
  const s = steadyOf(layer);
  return s ? { u: s[0] * u + s[1] * v + s[4], v: s[2] * u + s[3] * v + s[5] } : { u, v };
}

/** The picture the masks of `c` sit on at frame f (lib/mask.ts: fractions
 * of it, from its center), to canvas pixels and back: the visible picture,
 * or for an adjustment the canvas. Null where the clip shows nothing. */
function maskSpace(p: Project, c: VisualClip | AdjustmentClip, f: number) {
  if (c.type === "adjustment")
    return {
      toCanvas: (x: number, y: number) => ({ x: p.width * (0.5 + x), y: p.height * (0.5 + y) }),
      toMask: (q: { x: number; y: number }) => ({ x: q.x / p.width - 0.5, y: q.y / p.height - 0.5 }),
    };
  // The clip's frame, which its masks keep to, not the source stabilization
  // moves under it.
  const at = layerAt(p, c, f), l = at && { ...at, source: undefined };
  if (!l) return null;
  const { left, right, top, bottom } = l.crop, kw = 1 - left - right, kh = 1 - top - bottom;
  return {
    toCanvas: (x: number, y: number) => onCanvas(p, c, l, left + (0.5 + x) * kw, top + (0.5 + y) * kh),
    toMask: (q: { x: number; y: number }) => {
      const { u, v } = inSource(p, c, l, q.x, q.y);
      return { x: (u - left) / kw - 0.5, y: (v - top) / kh - 0.5 };
    },
  };
}

/** How much of a mask's box is taken as the subject: its corners are
 * mostly what is behind a round one, and the tracker keeps the box inside
 * the picture, so a smaller one can follow closer to its edges. */
const CORE = 0.7;

/** The part of `video` (source fractions) that mask `m` of `c` covers at
 * frame f, for the tracker to follow; null when the video is not under it.
 * A line or a band has no ends: a sixth of the picture's height stands in. */
export function maskRegion(p: Project, c: VisualClip | AdjustmentClip, m: Mask, video: VideoClip, f: number): Region | null {
  const space = maskSpace(p, c, f), l = layerAt(p, video, f);
  if (!space || !l) return null;
  const aspect = pictureAspect(p, c, f), side = 1 / 12;
  const r = maskReach(m, aspect) ?? { left: m.x - side / aspect, right: m.x + side / aspect, top: m.y - side, bottom: m.y + side };
  const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2, hw = ((r.right - r.left) / 2) * CORE, hh = ((r.bottom - r.top) / 2) * CORE;
  const at = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => {
    const q = space.toCanvas(cx + i * hw, cy + j * hh);
    return inSource(p, video, l, q.x, q.y);
  });
  const edge = (v: number) => Math.min(1, Math.max(0, v));
  const x = edge(Math.min(...at.map((q) => q.u))), y = edge(Math.min(...at.map((q) => q.v)));
  const w = edge(Math.max(...at.map((q) => q.u))) - x, h = edge(Math.max(...at.map((q) => q.v))) - y;
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}

/** The path's point at source second t: linear between samples, held
 * past either end. */
export function pointAt(path: Path, t: number): { x: number; y: number } {
  const { times } = path;
  const n = times.length;
  if (t <= times[0] || n === 1) return { x: path.x[0], y: path.y[0] };
  if (t >= times[n - 1]) return { x: path.x[n - 1], y: path.y[n - 1] };
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  const k = (t - times[lo]) / (times[hi] - times[lo]);
  return { x: path.x[lo] + (path.x[hi] - path.x[lo]) * k, y: path.y[lo] + (path.y[hi] - path.y[lo]) * k };
}

/** A path with the frames the subject was not seen on (`lost`) carried
 * straight from where it went out of sight to where it was found again,
 * instead of held and then jumped. Never found again, it stays held. */
export function bridge(path: Path, lost: boolean[]): Path {
  const x = [...path.x], y = [...path.y];
  for (let i = 1; i < lost.length; i++) {
    if (!lost[i]) continue;
    const from = i - 1;
    while (i < lost.length && lost[i]) i++;
    if (i === lost.length) break;
    for (let j = from + 1; j < i; j++) {
      const k = (path.times[j] - path.times[from]) / (path.times[i] - path.times[from]);
      x[j] = x[from] + (x[i] - x[from]) * k;
      y[j] = y[from] + (y[i] - y[from]) * k;
    }
  }
  return { times: path.times, x, y };
}

const tidy = (v: number) => Math.round(v * 1e5) / 1e5 || 0;

/** A binomial (1 4 6 4 1) smoothing that leaves the ends where they are:
 * the tracker's sub-pixel jitter would otherwise wobble the layer and keep
 * a keyframe on every frame. */
export function smooth(v: number[]): number[] {
  return v.map((x, i) => {
    if (i === 0 || i === v.length - 1) return x;
    if (i === 1 || i === v.length - 2) return (v[i - 1] + 2 * x + v[i + 1]) / 4;
    return (v[i - 2] + 4 * v[i - 1] + 6 * x + 4 * v[i + 1] + v[i + 2]) / 16;
  });
}

/**
 * Position keyframes (clip-relative frames) that move `target` with the
 * path from timeline frame `from` to the end of the shorter clip: its
 * position there plus how far the subject has moved on the canvas since.
 * Smoothed, then thinned to within a canvas pixel. With `mask` (its path,
 * lib/mask.ts maskPath) the mask moves instead, on the picture it sits on.
 */
export function pinKeys(p: Project, video: VideoClip, path: Path, target: VisualClip | AdjustmentClip, from: number, mask?: string): { x: Keyframe[]; y: Keyframe[] } {
  const end = Math.min(video.start + video.duration, target.start + target.duration);
  const at = (f: number) => {
    const l = layerAt(p, video, f);
    if (!l || l.source.kind !== "video") return null;
    const s = pointAt(path, l.source.time), q = onCanvas(p, video, l, s.x, s.y);
    return mask ? (maskSpace(p, target, f)?.toMask(q) ?? null) : { x: q.x / p.width, y: q.y / p.height };
  };
  const ref = at(from);
  if (!ref) return { x: [], y: [] };
  const moved = mask ?? "transform";
  const x0 = paramAt(target, `${moved}.x`, from - target.start), y0 = paramAt(target, `${moved}.y`, from - target.start);
  const fs: number[] = [], xs: number[] = [], ys: number[] = [];
  for (let f = from; f < end; f++) {
    const q = at(f);
    if (!q) continue;
    fs.push(f - target.start);
    xs.push(x0 + q.x - ref.x);
    ys.push(y0 + q.y - ref.y);
  }
  const sx = smooth(xs), sy = smooth(ys);
  const keep = [...new Set([...thin(sx, 1 / p.width), ...thin(sy, 1 / p.height)])].sort((a, b) => a - b);
  return { x: keep.map((i) => ({ f: fs[i], v: tidy(sx[i]) })), y: keep.map((i) => ({ f: fs[i], v: tidy(sy[i]) })) };
}

/**
 * Auto reframe: position keyframes (clip-relative frames) that keep the
 * subject at the canvas's center from timeline frame `from` to the clip's
 * end, as far as the picture covers the canvas: it never slides far
 * enough to show an edge. Smoothed like a camera operator's pan (a
 * Gaussian of `sigma` frames), then thinned to within a canvas pixel.
 * ponytail: the picture's stabilization and anchor offsets are left out
 * of the centering (they are small); rotation is ignored.
 */
export function centerKeys(p: Project, video: VideoClip, path: Path, from: number, sigma = 8): { x: Keyframe[]; y: Keyframe[] } {
  const fs: number[] = [], xs: number[] = [], ys: number[] = [];
  for (let f = from; f < video.start + video.duration; f++) {
    const l = layerAt(p, video, f);
    if (!l || l.source.kind !== "video") continue;
    const q = pointAt(path, l.source.time);
    const c = onCanvas(p, video, { ...l, x: 0, y: 0 }, q.x, q.y);
    const { w, h } = fittedSize(p, video);
    const roomX = Math.max(0, (w * l.scale - p.width) / (2 * p.width));
    const roomY = Math.max(0, (h * (l.scaleY ?? l.scale) - p.height) / (2 * p.height));
    fs.push(f - video.start);
    xs.push(Math.max(-roomX, Math.min(roomX, (p.width / 2 - c.x) / p.width)));
    ys.push(Math.max(-roomY, Math.min(roomY, (p.height / 2 - c.y) / p.height)));
  }
  if (!fs.length) return { x: [], y: [] };
  const sx = gaussian(xs, sigma), sy = gaussian(ys, sigma);
  const keep = [...new Set([...thin(sx, 1 / p.width), ...thin(sy, 1 / p.height)])].sort((a, b) => a - b);
  return { x: keep.map((i) => ({ f: fs[i], v: tidy(sx[i]) })), y: keep.map((i) => ({ f: fs[i], v: tidy(sy[i]) })) };
}

/** Write pinned keys on the target (`moved`: its transform, or a mask's
 * path): they replace its position keys from their first frame on; earlier
 * ones stay. */
export function pin(p: Project, targetId: Id, keys: { x: Keyframe[]; y: Keyframe[] }, moved = "transform"): Project {
  if (!keys.x.length) return p;
  const from = keys.x[0].f;
  return updateClip(p, targetId, (c) => {
    const k = { ...c.keyframes };
    for (const axis of ["x", "y"] as const) k[`${moved}.${axis}`] = [...(k[`${moved}.${axis}`] ?? []).filter((x) => x.f < from), ...keys[axis]];
    return { ...c, keyframes: k } as Clip;
  });
}
