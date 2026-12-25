// Pinning a layer to a tracked subject (CapCut's Tracking). The tracker
// (analysis/track.ts) gives the subject's path in the source picture; this
// carries it onto the canvas through the followed clip's own transform at
// each frame (its keyframes, stabilization and anchor included) and writes
// the pinned layer's position as keyframes, so it moves with the subject
// and stays editable. Position only: the layer keeps its scale and angle.
// A mask can follow instead (ADR-167), growing, shrinking and turning with
// the subject too (ADR-174): keys on the mask's own numbers, in fractions of
// the picture it sits on.

import { gaussian, steadyPoint } from "./analysis/stabilize";
import { thin } from "./analysis/track";
import { pictureAspect, type Region } from "./align";
import { paramAt } from "./keyframes";
import { maskHandles, maskPath, maskReach } from "./mask";
import { getAsset, updateClip } from "./project/ops";
import type { AdjustmentClip, Clip, Id, Keyframe, Mask, Project, VideoClip, VisualClip } from "./project/types";
import { layerAt, resolveMasks, type Layer } from "./render/plan";
import { fittedSize, sourceSize } from "./render/size";

/** A subject's path: source seconds, and its center in fractions of the
 * uncropped source picture. */
export interface Path {
  times: number[];
  x: number[];
  y: number[];
  /** How many times its size at the start it is, and how far it has turned
   * since (radians, clockwise in the source). Absent: it does neither. */
  scale?: number[];
  turn?: number[];
  /** Source second the next shot starts at, where a cut ended the path
   * (ADR-179). Nothing is written from there on. */
  cut?: number;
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

/** How far a mask reaches on its picture (maskReach). A line or a band has no
 * ends: a sixth of the picture's height stands in. */
function boxOf(m: Mask, aspect: number) {
  const side = 1 / 12;
  return maskReach(m, aspect) ?? { left: m.x - side / aspect, right: m.x + side / aspect, top: m.y - side, bottom: m.y + side };
}

/** The part of `video` (source fractions) that mask `m` of `c` covers at
 * frame f, for the tracker to follow; null when the video is not under it. */
export function maskRegion(p: Project, c: VisualClip | AdjustmentClip, m: Mask, video: VideoClip, f: number): Region | null {
  const space = maskSpace(p, c, f), l = layerAt(p, video, f);
  if (!space || !l) return null;
  const r = boxOf(m, pictureAspect(p, c, f));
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
export function pointAt(path: Path, t: number): { x: number; y: number; scale: number; turn: number } {
  const { times } = path;
  const n = times.length;
  const between = (i: number, j: number, k: number) => {
    const at = (v: number[] | undefined, none: number) => (v ? v[i] + (v[j] - v[i]) * k : none);
    return { x: at(path.x, 0), y: at(path.y, 0), scale: at(path.scale, 1), turn: at(path.turn, 0) };
  };
  if (t <= times[0] || n === 1) return between(0, 0, 0);
  if (t >= times[n - 1]) return between(n - 1, n - 1, 0);
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  return between(lo, hi, (t - times[lo]) / (times[hi] - times[lo]));
}

/** The path's point on the source frame `video` draws as `layer`, or null
 * where it draws none, or one of the next shot. The plan looks frames up a quarter of one late
 * (render/plan.ts); read there, keys ran that far ahead of the subject. Slow
 * motion drawn between two frames is read as far between them. */
function drawnAt(p: Project, video: VideoClip, path: Path, layer: Layer | null) {
  if (layer?.source.kind !== "video") return null;
  const { time, next } = layer.source, fps = getAsset(p, video.assetId)?.fps || 60;
  const t = time + (next ? (next.time - time) * next.w : 0) - 0.25 / fps;
  // By the time the plan looks up, which decides the frame that is drawn.
  return path.cut !== undefined && t > path.cut - 0.25 / fps - 1e-6 ? null : pointAt(path, t);
}

/** The timeline frame the path ends before: its shot's last, or `end`. */
export function followedTo(p: Project, video: VideoClip, path: Path, from: number, end: number): number {
  if (path.cut === undefined) return end;
  let f = from;
  while (f < end && drawnAt(p, video, path, layerAt(p, video, f))) f++;
  return f;
}

/** A path with the frames the subject was not seen on (`lost`) carried
 * straight from where it went out of sight to where it was found again,
 * instead of held and then jumped. Never found again, it stays held. */
export function bridge(path: Path, lost: boolean[]): Path {
  const out = { ...path, x: [...path.x], y: [...path.y], ...(path.scale && { scale: [...path.scale] }), ...(path.turn && { turn: [...path.turn] }) };
  for (let i = 1; i < lost.length; i++) {
    if (!lost[i]) continue;
    const from = i - 1;
    while (i < lost.length && lost[i]) i++;
    if (i === lost.length) break;
    for (let j = from + 1; j < i; j++) {
      const k = (path.times[j] - path.times[from]) / (path.times[i] - path.times[from]);
      for (const v of [out.x, out.y, out.scale, out.turn]) if (v) v[j] = v[from] + (v[i] - v[from]) * k;
    }
  }
  return out;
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

/** Keyframes by the parameter's own name: a transform's x and y, or any of a
 * mask's numbers. */
export type PinKeys = { x: Keyframe[]; y: Keyframe[]; width?: Keyframe[]; height?: Keyframe[]; rotation?: Keyframe[] };

/** Position keys at frames `fs`, smoothed, then thinned to within a pixel of
 * the canvas. */
function positionKeys(p: Project, fs: number[], xs: number[], ys: number[]): { x: Keyframe[]; y: Keyframe[] } {
  const sx = smooth(xs), sy = smooth(ys);
  const keep = [...new Set([...thin(sx, 1 / p.width), ...thin(sy, 1 / p.height)])].sort((a, b) => a - b);
  return { x: keep.map((i) => ({ f: fs[i], v: tidy(sx[i]) })), y: keep.map((i) => ({ f: fs[i], v: tidy(sy[i]) })) };
}

/**
 * Position keyframes (clip-relative frames) that move `target` with the
 * path from timeline frame `from` to the end of the shorter clip: its
 * position there plus how far the subject has moved on the canvas since.
 */
export function pinKeys(p: Project, video: VideoClip, path: Path, target: VisualClip, from: number): PinKeys {
  const end = Math.min(video.start + video.duration, target.start + target.duration);
  const at = (f: number) => {
    const l = layerAt(p, video, f), s = drawnAt(p, video, path, l);
    if (!l || !s) return null;
    const q = onCanvas(p, video, l, s.x, s.y);
    return { x: q.x / p.width, y: q.y / p.height };
  };
  const ref = at(from);
  if (!ref) return { x: [], y: [] };
  const x0 = paramAt(target, "transform.x", from - target.start), y0 = paramAt(target, "transform.y", from - target.start);
  const fs: number[] = [], xs: number[] = [], ys: number[] = [];
  for (let f = from; f < end; f++) {
    const q = at(f);
    if (!q) continue;
    fs.push(f - target.start);
    xs.push(x0 + q.x - ref.x);
    ys.push(y0 + q.y - ref.y);
  }
  return positionKeys(p, fs, xs, ys);
}

/**
 * Keyframes that keep mask `nth` of `target` on the subject (ADR-174): it
 * moves, grows and turns as if drawn on it. The subject is seen as it lies on
 * the picture the mask sits on, through both clips' transforms, so a zoom on
 * the video grows an adjustment's mask over it, and a flip turns it the other
 * way. Only the numbers its shape has are written, and those that change
 * nothing by a pixel at its edge are not, unless there are keys to replace.
 */
export function maskKeys(p: Project, video: VideoClip, path: Path, target: VisualClip | AdjustmentClip, from: number, nth: number): PinKeys {
  const none = { x: [], y: [] };
  const { mask, moreMasks = [] } = resolveMasks(target, from - target.start), m = [mask, ...moreMasks][nth];
  if (!m) return none;
  const end = Math.min(video.start + video.duration, target.start + target.duration);
  const aspect = pictureAspect(p, target, from), src = sourceSize(p, video);
  // Its center, and a tenth of the source's height along its two axes, in
  // heights of the mask's picture.
  const at = (f: number) => {
    const l = layerAt(p, video, f), s = drawnAt(p, video, path, l), space = maskSpace(p, target, f);
    if (!l || !s || !space) return null;
    const c = (Math.cos(s.turn) * s.scale) / 10, d = (Math.sin(s.turn) * s.scale) / 10;
    const to = (x: number, y: number) => {
      const q = space.toMask(onCanvas(p, video, l, s.x + (x * src.h) / src.w, s.y + y));
      return { x: q.x * aspect, y: q.y };
    };
    const o = to(0, 0), arms = [to(c, d), to(-d, c)].map((q) => ({ x: q.x - o.x, y: q.y - o.y }));
    const long = arms.reduce((sum, a) => sum + a.x * a.x + a.y * a.y, 0);
    // A picture scaled to nothing has nothing on it to follow.
    return long > 0 && long < Infinity ? { ...o, arms, long } : null;
  };
  const ref = at(from);
  if (!ref) return none;
  const fs: number[] = [], seen: { x: number; y: number }[] = [], sizes: number[] = [], turns: number[] = [];
  for (let f = from; f < end; f++) {
    const q = at(f);
    if (!q) continue;
    // The one turn and size nearest to what became of both arms.
    let re = 0, im = 0;
    q.arms.forEach((a, i) => {
      re += ref.arms[i].x * a.x + ref.arms[i].y * a.y;
      im += ref.arms[i].x * a.y - ref.arms[i].y * a.x;
    });
    const last = turns.at(-1) ?? 0, turn = Math.atan2(im, re) - last;
    fs.push(f - target.start);
    seen.push(q);
    sizes.push(Math.hypot(re, im) / ref.long);
    turns.push(last + turn - 2 * Math.PI * Math.round(turn / (2 * Math.PI)));
  }
  const size = smooth(sizes), turn = smooth(turns), dx = m.x * aspect - ref.x, dy = m.y - ref.y;
  const xs = seen.map((q, i) => (q.x + size[i] * (Math.cos(turn[i]) * dx - Math.sin(turn[i]) * dy)) / aspect);
  const ys = seen.map((q, i) => q.y + size[i] * (Math.sin(turn[i]) * dx + Math.cos(turn[i]) * dy));
  const box = boxOf(m, aspect), edge = 1 / p.height / Math.max(((box.right - box.left) * aspect) / 2, (box.bottom - box.top) / 2);
  const written = (param: "width" | "height" | "rotation", v: number[], start: number, value: (v: number) => number) => {
    const keep = v.some((x) => Math.abs(x - start) > edge) ? thin(v, edge) : [];
    const stale = target.keyframes?.[`${maskPath(target, nth)}.${param}`]?.some((k) => k.f >= fs[0] && k.f <= fs.at(-1)!);
    const keys = keep.map((i) => ({ f: fs[i], v: tidy(value(v[i])) }));
    return keys.length || stale ? { [param]: keys.length ? keys : [{ f: fs[0], v: tidy(value(start)) }] } : {};
  };
  const has = maskHandles(m.shape);
  return {
    ...positionKeys(p, fs, xs, ys),
    ...(has.includes("e") ? written("width", size, 1, (k) => m.width * k) : {}),
    ...(has.includes("n") ? written("height", size, 1, (k) => m.height * k) : {}),
    ...written("rotation", turn, 0, (r) => m.rotation + (r * 180) / Math.PI),
  };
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
    const l = layerAt(p, video, f), q = drawnAt(p, video, path, l);
    if (!l || !q) continue;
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
 * path): they replace its keys for the same numbers over the frames that were
 * tracked. Those before and after stay: a layer may go on over another clip. */
export function pin(p: Project, targetId: Id, keys: PinKeys, moved = "transform"): Project {
  if (!keys.x.length) return p;
  const from = keys.x[0].f, to = keys.x.at(-1)!.f;
  return updateClip(p, targetId, (c) => {
    const k = { ...c.keyframes };
    for (const [param, own] of Object.entries(keys)) {
      const had = k[`${moved}.${param}`] ?? [];
      k[`${moved}.${param}`] = [...had.filter((x) => x.f < from), ...own, ...had.filter((x) => x.f > to)];
    }
    return { ...c, keyframes: k } as Clip;
  });
}
