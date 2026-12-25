// Parameter paths and keyframe interpolation. Any numeric property of a clip
// can be animated by path ("transform.x", "opacity", "adjust.exposure",
// "effects.<effectId>.<param>"), so the inspector's keyframe diamond, the
// renderer and automation all address parameters the same way.

import type { Clip, Ease, Keyframe } from "./project/types";

/** Read a numeric value by path. Array segments match an element's `id`,
 * and an effect's params are reached through it: effects.<id>.<param>.
 * An element without params (a mask) holds the value itself. */
export function getPath(obj: unknown, path: string): number | undefined {
  let cur: unknown = obj;
  for (const seg of path.split(".")) {
    if (Array.isArray(cur)) {
      const el = cur.find((e) => (e as { id?: string }).id === seg) as
        | { params?: unknown }
        | undefined;
      cur = el && "params" in el ? el.params : el;
    } else if (cur && typeof cur === "object") {
      cur = (cur as Record<string, unknown>)[seg];
    } else return undefined;
  }
  return typeof cur === "number" ? cur : undefined;
}

/** Immutable set by path; returns a new object sharing untouched branches. */
export function setPath<T>(obj: T, path: string, value: number): T {
  const [seg, ...rest] = path.split(".");
  if (Array.isArray(obj)) {
    return obj.map((el) => {
      if ((el as { id?: string }).id !== seg) return el;
      const e = el as { params?: Record<string, number> };
      if (!rest.length) return el;
      return e.params ? { ...el, params: setPath(e.params, rest.join("."), value) } : setPath(el, rest.join("."), value);
    }) as T;
  }
  const o = (obj ?? {}) as Record<string, unknown>;
  return {
    ...o,
    [seg]: rest.length ? setPath(o[seg], rest.join("."), value) : value,
  } as T;
}

// Cubic bezier easing, solved for x by Newton's method then bisection — the
// same approach browsers use for CSS cubic-bezier().
function bezier(x1: number, y1: number, x2: number, y2: number, x: number): number {
  const cx = 3 * x1;
  const bx = 3 * (x2 - x1) - cx;
  const ax = 1 - cx - bx;
  const cy = 3 * y1;
  const by = 3 * (y2 - y1) - cy;
  const ay = 1 - cy - by;
  const sx = (t: number) => ((ax * t + bx) * t + cx) * t;
  const sy = (t: number) => ((ay * t + by) * t + cy) * t;
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx;
  let t = x;
  for (let i = 0; i < 8; i++) {
    const err = sx(t) - x;
    if (Math.abs(err) < 1e-6) return sy(t);
    const d = dx(t);
    if (Math.abs(d) < 1e-6) break;
    t -= err / d;
  }
  let lo = 0;
  let hi = 1;
  t = x;
  while (hi - lo > 1e-6) {
    if (sx(t) < x) lo = t;
    else hi = t;
    t = (lo + hi) / 2;
  }
  return sy(t);
}

/** A damped spring released at the start, settling on 1 (ADR-062): decay
 * 7 leaves 0.1% of the swing at the end, 2.25 swings overshoot ~21% once
 * and ring out. The tiny residue is folded in so it lands exactly on 1. */
function spring(x: number): number {
  const a = 7, w = 2.25 * 2 * Math.PI;
  const raw = (t: number) => 1 - Math.exp(-a * t) * (Math.cos(w * t) + (a / w) * Math.sin(w * t));
  return raw(x) + x * (1 - raw(1));
}

/** Robert Penner's easeOutElastic and easeOutBounce, as easings.net
 * draws them. */
function elastic(x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  return 2 ** (-10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
}

function bounce(x: number): number {
  const n = 7.5625, d = 2.75;
  if (x < 1 / d) return n * x * x;
  if (x < 2 / d) return n * (x -= 1.5 / d) * x + 0.75;
  if (x < 2.5 / d) return n * (x -= 2.25 / d) * x + 0.9375;
  return n * (x -= 2.625 / d) * x + 0.984375;
}

const CURVES: Record<Exclude<Ease, unknown[]>, (x: number) => number> = {
  linear: (x) => x,
  hold: () => 0,
  easeIn: (x) => bezier(0.42, 0, 1, 1, x),
  easeOut: (x) => bezier(0, 0, 0.58, 1, x),
  easeInOut: (x) => bezier(0.42, 0, 0.58, 1, x),
  spring,
  elastic,
  bounce,
};

/** The named eases a document may store (anything else is a bezier). */
export const NAMED_EASES = Object.keys(CURVES) as Exclude<Ease, unknown[]>[];

export function ease(kind: Ease | undefined, x: number): number {
  if (Array.isArray(kind)) return bezier(kind[0], kind[1], kind[2], kind[3], x);
  // A name from a newer file reads as linear rather than failing the frame.
  return (CURVES[kind ?? "linear"] ?? CURVES.linear)(x);
}

/** Value of a keyframed track at frame `f` (relative to the clip start).
 * Before the first key and after the last, the value holds. */
export function interpolate(keys: Keyframe[], f: number): number {
  if (keys.length === 0) return 0;
  if (f <= keys[0].f) return keys[0].v;
  const last = keys[keys.length - 1];
  if (f >= last.f) return last.v;
  let i = 0;
  while (keys[i + 1].f <= f) i++;
  const a = keys[i];
  const b = keys[i + 1];
  const x = (f - a.f) / (b.f - a.f);
  return a.v + (b.v - a.v) * ease(a.ease, x);
}

/** The value a parameter has at frame `f` of the clip, keyframes first. */
export function paramAt(clip: Clip, path: string, f: number): number {
  const keys = clip.keyframes?.[path];
  if (keys && keys.length) return interpolate(keys, f);
  // A mask without an opacity is whole.
  return getPath(clip, path) ?? (/^(mask|moreMasks)\..*\bopacity$/.test(path) ? 1 : 0);
}

/** Insert or replace the keyframe at `f`, keeping the list sorted. */
export function upsertKey(keys: Keyframe[] = [], key: Keyframe): Keyframe[] {
  const out = keys.filter((k) => k.f !== key.f);
  out.push(key);
  return out.sort((a, b) => a.f - b.f);
}
