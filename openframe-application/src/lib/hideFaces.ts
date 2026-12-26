// Hide faces (ADR-183): the hiding belongs to the media file, kept on its asset
// in the picture's own coordinates and source seconds. The engine paints it on
// each frame as it is read from the file (engine/faceCover.ts), before anything
// is made of that frame, so whatever shows the file shows it covered.
//
// One file has one record: every import of it in a project holds the same one
// (shareHiding, which the store runs on each document it takes in), so whoever
// has an asset has its covers. What a frame is covered with has one answer,
// coverAt, asked with the frame's own time and not the time that was wanted.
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
import { fileKey, fileOf } from "./mediaKind";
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
/** Of that, this much where a cut lies between, seconds. */
const OVER = 0.2;
/** A face missed for up to this long is hidden all the while. */
const BRIDGE = 1.5;
/** A face is followed while the detector is at least this sure of it, and
 * hidden when it was SURE of it once. One it was only near sure of is told. */
export const LEAST = 0.4;
export const SURE = 0.6;
export const NEAR = 0.5;

/** Finds of two looks are one face when they are this near, in their own sizes. */
const NEAREST = 1;
/** Unless another is within this of being as near, and what the face goes from one
 * look to the next: then nobody can tell. */
const DOUBT = 0.3;
/** Faces nobody can tell apart have one cover while they are this near. */
const TOGETHER = 0.7;
/** A face looked for in every frame and not found went from its last find to the
 * next one, however far that is, within this many seconds. */
const LEAP = 0.35;

/** How far apart two boxes are, in their own sizes; far when one is much larger. */
function apart(a: Rect01, b: Rect01): number {
  const [aw, bw, ah, bh] = [a.right - a.left, b.right - b.left, a.bottom - a.top, b.bottom - b.top];
  if (Math.max(aw / bw, bw / aw) > 2.5) return Infinity;
  return Math.hypot((a.left + a.right - b.left - b.right) / (aw + bw), (a.top + a.bottom - b.top - b.bottom) / (ah + bh));
}

/** The box around some. */
const around = (all: Rect01[]): Rect01 => ({ left: Math.min(...all.map((r) => r.left)), right: Math.max(...all.map((r) => r.right)), top: Math.min(...all.map((r) => r.top)), bottom: Math.max(...all.map((r) => r.bottom)) });

/** Whether a face of one look is near none of the other: it moves fast, or came
 * or went in between, and the frames between are to be looked at. */
export const strays = (a: Face[], b: Face[]): boolean => [[a, b], [b, a]].some(([x, y]) => x.some((f) => f.score >= SURE && !y.some((g) => apart(f, g) <= NEAREST)));

/** The paths of the faces in `looks` (in order), each of one shot and one person:
 * where two could be either, both paths end and new ones begin, so that a cover
 * taken off bares nobody else. A cut may be a flash, or a frame blended of both
 * shots, and then the faces of one side are seen on the other: covers reach a
 * little over it whatever it is, and until a face that was lost is found again
 * where it was. */
export function facePaths(looks: FaceLook[], cuts: number[]): FacePath[] {
  const edges = [-Infinity, ...cuts, Infinity], nth = new Map(looks.map((l, i) => [l.t, i]));
  const made: { path: FacePath; shot: number; first: FacePath["spots"][0]; last: FacePath["spots"][0] }[] = [], kin: [FacePath, FacePath][] = [];
  for (let s = 0; s + 1 < edges.length; s++) {
    const [a, b] = [edges[s], edges[s + 1]], shot: FacePath[] = [], ended = new Set<FacePath>(), shared = new Set<FacePath>(), hurry = new Map<FacePath, number>();
    // How far a face goes in a second, in its own sizes: a new path has it from those it came of.
    const speed = (o: FacePath) => {
      const [p, q] = o.spots.slice(-2);
      return q ? apart(p, q) / (q.t - p.t) : hurry.get(o) ?? 0;
    };
    for (const { t, faces } of looks.filter((l) => l.t >= a && l.t < b)) {
      const open = shot.filter((o) => !ended.has(o) && t - o.spots.at(-1)!.t <= BRIDGE), used = new Set<unknown>();
      const near = open.flatMap((o) => faces.map((f) => ({ o, f, d: apart(o.spots.at(-1)!, f) }))).filter((x) => x.d <= 2).sort((x, y) => x.d - y.d);
      const start = (box: Rect01, best: number, from: FacePath[] = []) => {
        const path = { spots: [{ t, ...box }], from: 0, to: 0, best };
        shot.push(path);
        for (const o of from) kin.push([o, path]);
        hurry.set(path, Math.max(0, ...from.map(speed)));
        return path;
      };
      for (const { o, f, d } of near) {
        if (used.has(o) || used.has(f) || d > NEAREST) continue;
        const rivals = near.filter((y) => (y.o === o) !== (y.f === f) && !used.has(y.o) && !used.has(y.f) && (y.d < d + DOUBT + speed(y.o) * (t - y.o.spots.at(-1)!.t) || (y.o === o && shared.has(o))));
        const from = [...new Set([o, ...rivals.map((y) => y.o)])], finds = [...new Set([f, ...rivals.map((y) => y.f)])];
        for (const x of [...from, ...finds]) used.add(x);
        const sure = Math.max(...finds.map((x) => x.score)), together = finds.length > 1 && finds.every((x) => finds.some((y) => y !== x && apart(x, y) <= TOGETHER));
        const on = rivals.length || shared.has(o) ? together && from.find((x) => shared.has(x)) : o;
        for (const x of from) if (x !== on) ended.add(x);
        if (on) {
          on.spots.push({ t, ...around(finds) });
          on.best = Math.max(on.best, sure);
          for (const x of from) if (x !== on) kin.push([x, on]);
        } else if (together) shared.add(start(around(finds), sure, from));
        else for (const x of finds) start(x, x.score, from);
      }
      for (const f of faces) if (!used.has(f)) start(f, f.score);
    }
    for (const path of shot) {
      const [first, last] = [path.spots[0], path.spots.at(-1)!];
      made.push({ path: Object.assign(path, { from: Math.max(a - OVER, first.t - HOLD), to: Math.min(b + OVER, last.t + HOLD) }), shot: s, first, last });
    }
  }
  // Where one ends and another begins soon after, the face may be anywhere from
  // the one to the other: both cover all of that, and then no more than their own.
  for (const x of made) {
    const next = made.filter((y) => {
      const wait = y.first.t - x.last.t;
      if (!(wait > 0 && wait <= BRIDGE)) return false;
      const d = apart(x.last, y.first);
      return d <= 0.5 || (x.shot === y.shot && (d <= 2 || (d < Infinity && wait <= LEAP && nth.get(y.first.t)! - nth.get(x.last.t)! > 1)));
    });
    const t = Math.min(...next.map((y) => y.first.t)), soon = next.filter((y) => y.first.t === t), room = around([x.last, ...soon.map((y) => y.first)]);
    for (const y of soon) {
      x.path.spots.push({ ...room, t: x.last.t + 0.001 }, { ...room, t }, { ...x.last, t: t + 0.001 });
      x.path.to = Math.max(x.path.to, t);
      if (y.shot !== x.shot) continue;
      y.path.spots.push({ ...y.first, t: x.last.t - 0.001 }, { ...room, t: x.last.t }, { ...room, t: t - 0.001 });
      y.path.from = Math.min(y.path.from, x.last.t);
      if (apart(x.last, y.first) <= 2) kin.push([x.path, y.path]);
    }
  }
  // Sure of one of them is sure of the other.
  kin.sort((x, y) => x[1].from - y[1].from);
  for (const [x, y] of [...kin, ...kin.reverse()]) x.best = y.best = Math.max(x.best, y.best);
  for (const { path } of made) path.spots.sort((x, y) => x.t - y.t);
  return made.map((x) => x.path);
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
  const { left, right, top, bottom } = around(all), [x, y] = [((right - left) / 2) * away, ((bottom - top) / 2) * away];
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

/** `looked` with source seconds [from, to), joined where they touch. */
function withRange(looked: FaceHiding["looked"], from: number, to: number): FaceHiding["looked"] {
  const out: [number, number][] = [];
  for (const [a, b] of [...looked, [+from.toFixed(3), +to.toFixed(3)]].sort((x, y) => x[0] - y[0])) {
    const last = out.at(-1);
    if (last && a <= last[1] + SLACK) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** `h` with source seconds [from, to) looked at and `paths` found there. */
export function addLooks(h: FaceHiding, from: number, to: number, paths: FacePath[]): FaceHiding {
  const looked = withRange(h.looked, from, to);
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

/** A record's faces by the whole seconds they are in: an hour has thousands. */
const bySecond = new WeakMap<FaceHiding, Map<number, HiddenFace[]>>();
/** The faces with a cover at source second t, also one taken off, and where. */
export function facesAt(h: FaceHiding, t: number): { face: HiddenFace; oval: Oval }[] {
  let index = bySecond.get(h);
  if (!index) {
    index = new Map();
    for (const f of h.faces)
      for (let s = Math.floor(f.path[0] - SLACK); s <= f.path[f.path.length - 5]; s++) {
        const there = index.get(s);
        if (there) there.push(f);
        else index.set(s, [f]);
      }
    bySecond.set(h, index);
  }
  return (index.get(Math.floor(t)) ?? []).flatMap((face) => {
    const oval = ovalAt(face, t);
    return oval ? [{ face, oval }] : [];
  });
}

/** What the frame of a file at source second t, its own time, is covered with. */
export function coverAt(h: FaceHiding | undefined, t: number): Cover | undefined {
  if (!h) return undefined;
  const { style } = h;
  if (!lookedAt(h, t)) return { style, whole: true, ovals: [{ x: 0.5, y: 0.5, rx: 0.5, ry: 0.5 }], key: `whole ${style}` };
  const ovals = facesAt(h, t).flatMap(({ face, oval }) => (face.off ? [] : oval));
  return ovals.length ? { style, ovals, key: JSON.stringify([style, ovals]) } : undefined;
}

const names = new WeakMap<FaceHiding, number>();
let named = 0;
/** A name for a record as it is now, for what is drawn with it and kept; 0: none. */
export function hidingName(h: FaceHiding | undefined): number {
  if (!h) return 0;
  if (!names.has(h)) names.set(h, ++named);
  return names.get(h)!;
}

/** What each file held when it was last looked at (checkHidden in
 * state/missing.ts), by its address. */
const contents = new Map<string, string>();
export const fileHolds = (src: string, content: string): void => void contents.set(fileKey(src), content);
/** An asset's record, with nothing in it looked at when the file it was made from
 * has been overwritten by another since. */
function recordOf({ src, hideFaces: h }: Asset): FaceHiding | undefined {
  const now = h?.file && contents.get(fileKey(src));
  return h && now && now !== h.file ? { style: h.style, looked: [], faces: [] } : h;
}

/** Two records of one file as one: `a` as it is, and of `b` what lies in seconds
 * nobody has looked at for `a`. */
export function mergeHiding(a: FaceHiding, b: FaceHiding): FaceHiding {
  const more = b.looked.flatMap(([x, y]) => unseen(a, x, y));
  if (a === b || !more.length || (a.file && b.file && a.file !== b.file)) return a;
  let id = Math.max(0, ...a.faces.map((f) => +f.id.slice(1) || 0));
  const faces = b.faces.filter((f) => more.some(([x, y]) => f.path[0] < y && f.path[f.path.length - 5] > x)).map((f) => ({ ...f, id: `f${++id}` }));
  return { ...b, ...a, looked: more.reduce((l, [x, y]) => withRange(l, x, y), a.looked), faces: [...a.faces, ...faces] };
}

/** `p` with one record a file, of what it holds now: the same on every asset that
 * is an import of it. */
export function shareHiding<P extends Pick<Project, "assets">>(p: P): P {
  if (!p.assets.some((a) => a.hideFaces)) return p;
  const records = new Map<string, FaceHiding>(), of = (a: Asset) => records.get(fileOf(a));
  for (const a of p.assets) {
    const h = recordOf(a);
    if (h) records.set(fileOf(a), of(a) ? mergeHiding(of(a)!, h) : h);
  }
  if (p.assets.every((a) => a.hideFaces === of(a))) return p;
  return { ...p, assets: p.assets.map((a) => (a.hideFaces === of(a) ? a : { ...a, hideFaces: of(a) })) };
}

/** `p` with its files hiding what the same files among `others` hide as well. */
export const withHiding = (p: Project, others: Asset[]): Project => {
  const assets = shareHiding({ ...p, assets: [...p.assets, ...others] }).assets.slice(0, p.assets.length);
  return assets.every((a, i) => a === p.assets[i]) ? p : { ...p, assets };
};

/** What a project hides of the file at `src`, for one read by its address, or of
 * another with the same `content`: a copy, or a link to it. */
export const hidingAt = (p: Project, src: string, content?: string): FaceHiding | undefined =>
  (p.assets.find((a) => a.hideFaces && fileKey(a.src) === fileKey(src)) ?? p.assets.find((a) => content && a.hideFaces?.file === content))?.hideFaces;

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
export function fillCovers(g: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, x: number, y: number, w: number, h: number, c: Cover | undefined): void {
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

/** An asset's `hideFaces` as a file gives it. One that is there and not whole, in
 * whatever way, counts as nothing looked at, so all of the picture is covered:
 * only an asset without the field hides nothing. */
export function cleanHiding(raw: unknown): FaceHiding | undefined {
  if (raw === undefined) return undefined;
  const h = (raw ?? {}) as Partial<FaceHiding>, numbers = (x: unknown): x is number[] => Array.isArray(x) && x.every(Number.isFinite);
  // Its rows in order of time, each with a size.
  const whole = (f: HiddenFace | undefined) => !!f && typeof f.id === "string" && numbers(f.path) && f.path.length >= 10 && f.path.length % 5 === 0
    && f.path.every((v, i, all) => (i % 5 === 0 ? v < 1e6 && (i === 0 ? v > -1e6 : v >= all[i - 5]) : i % 5 < 3 || v > 0));
  const faces = Array.isArray(h.faces) ? h.faces : [], good = faces.filter(whole);
  const looked = Array.isArray(h.faces) && good.length === faces.length && Array.isArray(h.looked) ? h.looked.filter((r) => numbers(r) && r.length === 2 && r[1] > r[0]) : [];
  return { style: h.style === "pixelate" ? "pixelate" : "blur", ...(typeof h.file === "string" ? { file: h.file } : {}), looked, faces: good.map((f) => ({ id: f.id, path: f.path, ...(f.off === true ? { off: true as const } : {}) })) };
}
