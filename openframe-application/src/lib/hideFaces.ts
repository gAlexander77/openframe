// Hide faces (ADR-183): the hiding belongs to the media file, kept on its asset
// in the picture's own coordinates and source seconds. The engine paints it on
// each frame as it is read from the file (engine/faceCover.ts), before anything
// is made of that frame, so whatever shows the file shows it covered.
//
// - facePaths links the finds of one shot into a path a face, over the looks
//   that missed it and a little past both ends.
// - addLooks turns them into covers, and remembers which seconds were looked at.
// - coverAt is what a frame is covered with: the whole of it, when nobody has
//   looked at that second. Nothing here can show a face by being missing.
// lib/facesShown.ts says what of it a timeline shows.

import type { Face } from "./analysis/faces";
import type { Rect01 } from "./analysis/subject";
import { thin } from "./analysis/track";
import type { Asset, FaceHiding, HiddenFace, Project } from "./project/types";

export type HideStyle = FaceHiding["style"];

/** The faces found in the frame at source second t. */
export interface FaceLook {
  t: number;
  faces: Face[];
}

/** One face through one shot: where it was found, and from when to when it is
 * hidden (source seconds, `to` not included). */
export interface FacePath {
  spots: ({ t: number } & Rect01)[];
  from: number;
  to: number;
  /** How sure the detector was at its surest. */
  best: number;
}

/** Hidden this long before a face is first found and after it is last found,
 * seconds: it turns away or leaves before it is out of sight. */
const HOLD = 0.4;
/** A face missed for up to this long is hidden all the while. */
const BRIDGE = 1.5;
/** A face is followed while the detector is at least this sure of it, and
 * hidden when it was SURE of it once. One it was only near sure of is told. */
export const LEAST = 0.4;
export const SURE = 0.6;
export const NEAR = 0.5;

/** How far apart two boxes are, in their own sizes; far when one is much larger. */
function apart(a: Rect01, b: Rect01): number {
  const [aw, bw, ah, bh] = [a.right - a.left, b.right - b.left, a.bottom - a.top, b.bottom - b.top];
  if (Math.max(aw / bw, bw / aw) > 2.5) return Infinity;
  return Math.hypot((a.left + a.right - b.left - b.right) / (aw + bw), (a.top + a.bottom - b.top - b.bottom) / (ah + bh));
}

/** The paths of the faces in `looks` (in order), none across a cut. */
export function facePaths(looks: FaceLook[], cuts: number[]): FacePath[] {
  const edges = [-Infinity, ...cuts, Infinity], out: FacePath[] = [];
  for (let s = 0; s + 1 < edges.length; s++) {
    const [a, b] = [edges[s], edges[s + 1]], shot: FacePath[] = [];
    for (const { t, faces } of looks.filter((l) => l.t >= a && l.t < b)) {
      const open = shot.filter((o) => t - o.spots.at(-1)!.t <= BRIDGE);
      const near = open.flatMap((o) => faces.map((f) => ({ o, f, d: apart(o.spots.at(-1)!, f) }))).filter((x) => x.d <= 2).sort((x, y) => x.d - y.d);
      const used = new Set<unknown>();
      for (const { o, f } of near) {
        if (used.has(o) || used.has(f)) continue;
        used.add(o).add(f);
        o.spots.push({ t, ...f });
        o.best = Math.max(o.best, f.score);
      }
      for (const f of faces) if (!used.has(f)) shot.push({ spots: [{ t, ...f }], from: 0, to: 0, best: f.score });
    }
    for (const o of shot) out.push({ ...o, from: Math.max(a, o.spots[0].t - HOLD), to: Math.min(b, o.spots.at(-1)!.t + HOLD) });
  }
  return out;
}

/** Which of a path's spots is the first at or after source second t. */
function after({ spots }: FacePath, t: number): number {
  let lo = 0, hi = spots.length;
  while (lo < hi) spots[(lo + hi) >> 1].t < t ? (lo = ((lo + hi) >> 1) + 1) : (hi = (lo + hi) >> 1);
  return lo;
}

/** Where a path's face is at source second t: straight between the looks. */
function spotAt(path: FacePath, t: number): Rect01 {
  const i = after(path, t), [a, b] = [path.spots[i - 1], path.spots[i]];
  if (!a || !b) return a ?? b;
  const k = (t - a.t) / (b.t - a.t), mix = (p: keyof Rect01) => a[p] + (b[p] - a[p]) * k;
  return { left: mix("left"), right: mix("right"), top: mix("top"), bottom: mix("bottom") };
}

/** Seconds before and after a moment: more than half the time between looks. */
const WINDOW = 0.15;

/** Where it may be: all it passes between a look before and a look after, as
 * one of them can catch half a face, and more the longer it was not found. */
function roomAt(path: FacePath, t: number): Rect01 {
  const i = after(path, t), away = Math.max(0, Math.min(...[path.spots[i - 1], path.spots[i]].flatMap((s) => (s ? [Math.abs(s.t - t)] : []))) - WINDOW), w = WINDOW + away;
  const all = [spotAt(path, t - w), spotAt(path, t + w), ...path.spots.slice(after(path, t - w), after(path, t + w))];
  const [left, right, top, bottom] = [Math.min(...all.map((s) => s.left)), Math.max(...all.map((s) => s.right)), Math.min(...all.map((s) => s.top)), Math.max(...all.map((s) => s.bottom))];
  const [x, y] = [((right - left) / 2) * away, ((bottom - top) / 2) * away];
  return { left: left - x, right: right + x, top: top - y, bottom: bottom + y };
}

// ---- covers ---------------------------------------------------------------------

/** An oval over a face: the detector's box ends at the ears, the brow and the
 * chin, so it is larger than that. */
const WIDER = 1.6, TALLER = 1.7;
/** Seconds between two places of a cover before those a straight line gives are left out. */
const STEP = 0.1;
/** Frame times and rows are rounded to the millisecond, and a proxy's frames may
 * be stamped one apart from their originals. */
const SLACK = 0.002;

/** A path as a cover's rows: second, middle x and y, half width and half height. */
function rowsOf(path: FacePath): number[] {
  const n = Math.max(1, Math.ceil((path.to - path.from) / STEP));
  const all = Array.from({ length: n + 1 }, (_, i) => {
    const t = path.from + ((path.to - path.from) * i) / n, r = roomAt(path, t);
    return [t, (r.left + r.right) / 2, (r.top + r.bottom) / 2, ((r.right - r.left) / 2) * WIDER, ((r.bottom - r.top) / 2) * TALLER];
  });
  const tol = Math.min(...all.map((r) => Math.min(r[3], r[4]))) / 25;
  const keep = [...new Set([1, 2, 3, 4].flatMap((k) => thin(all.map((r) => r[k]), tol)))].sort((a, b) => a - b);
  return keep.flatMap((i) => all[i].map((v) => +v.toFixed(3)));
}

/** The parts of source seconds [from, to) nobody has looked at. */
export function unseen(h: FaceHiding | undefined, from: number, to: number): [number, number][] {
  let rest: [number, number][] = [[from, to]];
  for (const [a, b] of h?.looked ?? []) rest = rest.flatMap(([x, y]) => ([[x, Math.min(y, a)], [Math.max(x, b), y]] as [number, number][]).filter(([p, q]) => q - p > SLACK));
  return rest;
}

/** `h` with source seconds [from, to) looked at and `paths` found there. */
export function addLooks(h: FaceHiding, from: number, to: number, paths: FacePath[]): FaceHiding {
  const ranges = [...h.looked, [+from.toFixed(3), +to.toFixed(3)] as [number, number]].sort((a, b) => a[0] - b[0]);
  const looked: [number, number][] = [];
  for (const [a, b] of ranges) {
    const last = looked.at(-1);
    if (last && a <= last[1] + SLACK) last[1] = Math.max(last[1], b);
    else looked.push([a, b]);
  }
  let id = Math.max(0, ...h.faces.map((f) => +f.id.slice(1) || 0));
  return { ...h, looked, faces: [...h.faces, ...paths.map((path) => ({ id: `f${++id}`, path: rowsOf(path) }))] };
}

/** An oval on a picture, in fractions of it. */
export interface Oval { x: number; y: number; rx: number; ry: number }

/** Whether anybody has looked at source second t. */
export const lookedAt = (h: FaceHiding, t: number) => h.looked.some(([a, b]) => t > a - SLACK && t < b - SLACK);

/** Where a cover is at source second t; null outside its time. */
export function ovalAt({ path }: HiddenFace, t: number): Oval | null {
  const n = path.length / 5;
  if (!(t > path[0] - SLACK && t < path[(n - 1) * 5] - SLACK)) return null;
  let lo = 0, hi = n - 1;
  while (hi - lo > 1) path[((lo + hi) >> 1) * 5] <= t ? (lo = (lo + hi) >> 1) : (hi = (lo + hi) >> 1);
  const a = lo * 5, b = hi * 5, k = Math.min(1, Math.max(0, (t - path[a]) / (path[b] - path[a] || 1))), mix = (i: number) => path[a + i] + (path[b + i] - path[a + i]) * k;
  return { x: mix(1), y: mix(2), rx: mix(3), ry: mix(4) };
}

/** What one frame of a file is covered with. `whole`: all of it, as nobody has
 * looked at it. The same `key` is the same cover. */
export interface Cover { style: HideStyle; ovals: Oval[]; whole?: true; key: string }

export function coverAt(h: FaceHiding | undefined, t: number): Cover | undefined {
  if (!h) return undefined;
  const { style } = h;
  if (!lookedAt(h, t)) return { style, whole: true, ovals: [{ x: 0.5, y: 0.5, rx: 0.5, ry: 0.5 }], key: `whole ${style}` };
  const ovals = h.faces.flatMap((f) => (f.off ? [] : ovalAt(f, t) ?? []));
  return ovals.length ? { style, ovals, key: JSON.stringify([style, ovals]) } : undefined;
}

/** What an asset hides: its own, or that of the same file imported twice. */
export const hidingOf = (p: Project, a: Asset | undefined): FaceHiding | undefined =>
  a && (a.hideFaces ?? p.assets.find((x) => x.hideFaces && x.src === a.src)?.hideFaces);

/** `assets` of `p` to go on without the others, each still hiding its faces when
 * it was the other import of its file that said so. */
export const carryHiding = (p: Project, assets: Asset[]): Asset[] =>
  assets.map((a) => (a.hideFaces || !hidingOf(p, a) ? a : { ...a, hideFaces: hidingOf(p, a) }));

// ---- painting -------------------------------------------------------------------

/** Cells across a cover's longer side. The face itself is two thirds of it. */
const CELLS = 8;
/** The soft edge outside the oval, in its half axes. */
export const SOFT = 1.12;

/** A cover's cells on a picture `w` x `h` pixels large: the box they fill
 * around the oval and its soft edge, and how many there are. */
export function cellsOf(c: Cover, o: Oval, w: number, h: number) {
  const k = c.whole ? 1 : SOFT, bw = 2 * o.rx * w * k, bh = 2 * o.ry * h * k, long = Math.max(bw, bh);
  const [nx, ny] = [Math.max(1, Math.round((CELLS * bw) / long)), Math.max(1, Math.round((CELLS * bh) / long))];
  return { x: o.x * w - bw / 2, y: o.y * h - bh / 2, w: bw, h: bh, nx, ny };
}

/** Cover a small RGBA picture on the processor, always in cells: the contact
 * sheets an agent is shown. Every cell is the average of all its pixels. */
export function paintCells(px: Uint8ClampedArray, w: number, h: number, c: Cover): void {
  for (const o of c.ovals) {
    const g = cellsOf(c, o, w, h), sums = new Float64Array(g.nx * g.ny * 4);
    const each = (f: (i: number, cell: number) => void) => {
      for (let y = Math.max(0, Math.floor(g.y)); y < Math.min(h, g.y + g.h); y++) for (let x = Math.max(0, Math.floor(g.x)); x < Math.min(w, g.x + g.w); x++) {
        const u = (x + 0.5 - g.x) / g.w, v = (y + 0.5 - g.y) / g.h;
        if (u >= 0 && u < 1 && v >= 0 && v < 1 && (c.whole || Math.hypot(2 * u - 1, 2 * v - 1) <= 1)) f((y * w + x) * 4, (Math.floor(v * g.ny) * g.nx + Math.floor(u * g.nx)) * 4);
      }
    };
    each((i, at) => { for (let k = 0; k < 3; k++) sums[at + k] += px[i + k]; sums[at + 3]++; });
    each((i, at) => { for (let k = 0; k < 3; k++) px[i + k] = sums[at + k] / sums[at + 3]; });
  }
}

/** Flat ovals over the faces of a thumbnail drawn at (x, y), `w` x `h` large. */
export function fillCovers(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: Cover | undefined): void {
  if (!c) return;
  g.fillStyle = "#777";
  g.beginPath();
  if (c.whole) g.rect(x, y, w, h);
  for (const o of c.whole ? [] : c.ovals) {
    const [cx, cy] = [x + o.x * w, y + o.y * h];
    g.moveTo(cx + o.rx * w, cy);
    g.ellipse(cx, cy, o.rx * w, o.ry * h, 0, 0, 7);
  }
  g.fill();
}

// ---- in a saved project --------------------------------------------------------

/** An asset's `hideFaces` as a file gives it; what is not whole is dropped, and
 * what was dropped counts as not looked at, so it is covered. */
export function cleanHiding(raw: unknown): FaceHiding | undefined {
  if (raw === undefined || raw === null) return undefined;
  const h = raw as Partial<FaceHiding>, numbers = (x: unknown): x is number[] => Array.isArray(x) && x.every(Number.isFinite);
  const faces = (Array.isArray(h.faces) ? h.faces : []) as HiddenFace[];
  const good = faces.filter((f) => f && typeof f.id === "string" && numbers(f.path) && f.path.length >= 10 && f.path.length % 5 === 0);
  const looked = (Array.isArray(h.looked) ? h.looked : []).filter((r) => numbers(r) && r.length === 2 && r[1] > r[0]);
  return { style: h.style === "pixelate" ? "pixelate" : "blur", looked: good.length === faces.length ? looked : [], faces: good.map((f) => ({ id: f.id, path: f.path, ...(f.off === true ? { off: true as const } : {}) })) };
}
