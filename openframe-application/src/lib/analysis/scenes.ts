// Scene cut detection for "Split scenes": a TypeScript port of the
// ContentDetector, its FlashFilter and the AdaptiveDetector from
// PySceneDetect (BSD 3-Clause, Copyright (C) 2014, Brandon Castellano; the
// full notice is in docs/AI tools.md). Same scores, same defaults, same
// first-frame and minimum-length rules as its main branch in 2026, so
// PySceneDetect's documentation and tuning advice apply here.
//
// Pure: per-frame HSV pixels in, a score per frame, cut frames out. The
// engine decodes frames small (src/engine/analyze.ts) and keeps only the
// scores, so an hour of video costs a few hundred kilobytes.
//
// ponytail: no edge component (PySceneDetect's default weight for it is 0
// anyway) and no Threshold/Hash/Histogram detectors; fades to black and
// gradual transitions wait for ThresholdDetector or TransNetV2.

/** HSV channel weights: hue, saturation, value. PySceneDetect's default is
 * equal weights; `luma_only` is (0, 0, 1). */
export type Weights = [number, number, number];
export const DEFAULT_WEIGHTS: Weights = [1, 1, 1];
export const LUMA_WEIGHTS: Weights = [0, 0, 1];

/** RGBA pixels to 8-bit HSV the way OpenCV does it (H 0..179, S and V
 * 0..255), three bytes per pixel. PySceneDetect's thresholds are in these
 * units. Reuses `out` when it is the right size. */
export function rgbaToHsv(rgba: ArrayLike<number>, out?: Uint8Array): Uint8Array {
  const n = rgba.length >> 2;
  const hsv = out && out.length === n * 3 ? out : new Uint8Array(n * 3);
  for (let i = 0, j = 0; i < n * 4; i += 4, j += 3) {
    const r = rgba[i];
    const g = rgba[i + 1];
    const b = rgba[i + 2];
    const v = Math.max(r, g, b);
    const d = v - Math.min(r, g, b);
    let h = 0;
    if (d > 0) {
      if (v === r) h = (60 * (g - b)) / d;
      else if (v === g) h = 120 + (60 * (b - r)) / d;
      else h = 240 + (60 * (r - g)) / d;
      if (h < 0) h += 360;
    }
    const h8 = Math.round(h / 2);
    hsv[j] = h8 >= 180 ? 0 : h8;
    hsv[j + 1] = v === 0 ? 0 : Math.round((255 * d) / v);
    hsv[j + 2] = v;
  }
  return hsv;
}

/** Where each plane of an I420 picture starts, and its row length. */
export interface PlaneAt { offset: number; stride: number }

/**
 * A decoded I420 picture as `w` x `h` RGBA, for frame scores: each pixel is
 * the mean of a 4 x 4 grid of samples over its part of the picture. Read
 * straight from the decoder's memory this costs a copy; drawn into a canvas
 * and read back a 1080p frame cost 14 ms, four times its decoding. Colors
 * are limited-range BT.709: scores compare frames of one file, so a file in
 * another matrix shifts both frames alike.
 */
export function smallFromI420(data: Uint8Array, planes: PlaneAt[], width: number, height: number, w: number, h: number, out: Uint8ClampedArray = new Uint8ClampedArray(w * h * 4)): Uint8ClampedArray {
  const [Y, U, V] = planes;
  for (let j = 0, o = 0; j < h; j++) {
    for (let i = 0; i < w; i++, o += 4) {
      let y = 0, u = 0, v = 0;
      for (let b = 0; b < 4; b++) {
        const sy = Math.min(height - 1, Math.floor(((j + (b + 0.5) / 4) * height) / h));
        const row = Y.offset + sy * Y.stride, cu = U.offset + (sy >> 1) * U.stride, cv = V.offset + (sy >> 1) * V.stride;
        for (let a = 0; a < 4; a++) {
          const sx = Math.min(width - 1, Math.floor(((i + (a + 0.5) / 4) * width) / w));
          y += data[row + sx];
          u += data[cu + (sx >> 1)];
          v += data[cv + (sx >> 1)];
        }
      }
      const l = 1.1644 * (y / 16 - 16), cb = u / 16 - 128, cr = v / 16 - 128;
      out[o] = l + 1.7927 * cr;
      out[o + 1] = l - 0.2132 * cb - 0.5329 * cr;
      out[o + 2] = l + 2.1124 * cb;
      out[o + 3] = 255;
    }
  }
  return out;
}
/** ContentDetector's frame score: the weighted mean, over H, S and V, of
 * the mean absolute per-pixel difference from the previous frame. */
export function contentScore(prev: Uint8Array, cur: Uint8Array, weights: Weights = DEFAULT_WEIGHTS): number {
  let dh = 0;
  let ds = 0;
  let dv = 0;
  for (let i = 0; i < cur.length; i += 3) {
    dh += Math.abs(cur[i] - prev[i]);
    ds += Math.abs(cur[i + 1] - prev[i + 1]);
    dv += Math.abs(cur[i + 2] - prev[i + 2]);
  }
  const px = cur.length / 3;
  const sum = weights[0] * dh + weights[1] * ds + weights[2] * dv;
  return sum / px / (Math.abs(weights[0]) + Math.abs(weights[1]) + Math.abs(weights[2]));
}

/** How alike two small pictures of one size are whatever their light, -1 to 1:
 * the correlation of their gray. A flash or a lamp leaves it near 1. */
export function likeness(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let ma = 0, mb = 0, ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { ma += a[i] / a.length; mb += b[i] / a.length; }
  for (let i = 0; i < a.length; i++) { ab += (a[i] - ma) * (b[i] - mb); aa += (a[i] - ma) ** 2; bb += (b[i] - mb) ** 2; }
  return ab / (Math.sqrt(aa * bb) || 1);
}

export type FlashMode = "merge" | "suppress";

/**
 * PySceneDetect's FlashFilter over "is this frame's score above the
 * threshold" flags, starting at frame `first` (frame 0 has no previous
 * frame, so no score). `length` is the minimum scene length in frames.
 * - merge (default): cuts closer than `length` to the previous cut are
 *   merged; the group emits one cut at its last above-threshold frame once
 *   `length` calm frames have passed.
 * - suppress: a cut is dropped until `length` frames have passed since the
 *   last emitted cut.
 * Like PySceneDetect, the first cut must also be `length` frames from the
 * first frame.
 */
export function flashFilter(above: ArrayLike<boolean>, length: number, mode: FlashMode = "merge", first = 1): number[] {
  const cuts: number[] = [];
  if (!(length > 0)) {
    for (let f = first; f < above.length; f++) if (above[f]) cuts.push(f);
    return cuts;
  }
  let lastAbove = first;
  let mergeEnabled = false;
  let mergeTriggered = false;
  let mergeStart = first;
  for (let f = first; f < above.length; f++) {
    const lengthMet = f - lastAbove >= length;
    if (mode === "suppress") {
      if (above[f] && lengthMet) {
        lastAbove = f;
        cuts.push(f);
      }
      continue;
    }
    if (above[f]) lastAbove = f;
    if (mergeTriggered) {
      if (lengthMet && !above[f] && lastAbove - mergeStart >= length) {
        mergeTriggered = false;
        cuts.push(lastAbove);
      }
      continue;
    }
    if (!above[f]) continue;
    if (lengthMet) {
      mergeEnabled = true;
      cuts.push(f);
    } else if (mergeEnabled) {
      mergeTriggered = true;
      mergeStart = f;
    }
  }
  return cuts;
}

export interface ContentOptions {
  /** Score at or above which a frame starts a new scene. */
  threshold: number;
  /** Frames. */
  minSceneLen: number;
  filter: FlashMode;
}

export const CONTENT_DEFAULTS: ContentOptions = { threshold: 27, minSceneLen: 15, filter: "merge" };

/** ContentDetector: cut where the score crosses a fixed threshold. Returns
 * the frame indices that start a new scene. */
export function contentCuts(scores: ArrayLike<number>, options: Partial<ContentOptions> = {}): number[] {
  const o = { ...CONTENT_DEFAULTS, ...options };
  const above = Array.from(scores, (s) => s >= o.threshold);
  return flashFilter(above, o.minSceneLen, o.filter);
}

export interface AdaptiveOptions {
  /** How many times the neighbors' average score a frame must reach. */
  adaptiveThreshold: number;
  /** Neighbors on each side of the frame being judged. */
  windowWidth: number;
  /** A cut also needs at least this content score. */
  minContentVal: number;
  /** Frames. */
  minSceneLen: number;
}

export const ADAPTIVE_DEFAULTS: AdaptiveOptions = { adaptiveThreshold: 3, windowWidth: 2, minContentVal: 15, minSceneLen: 15 };

/** AdaptiveDetector: a frame is a cut when its score stands out from its
 * neighbors' (ratio to their mean), which ignores the steady high scores of
 * a fast pan or handheld shake that fool a fixed threshold. */
export function adaptiveCuts(scores: ArrayLike<number>, options: Partial<AdaptiveOptions> = {}): number[] {
  const o = { ...ADAPTIVE_DEFAULTS, ...options };
  const w = o.windowWidth;
  const cuts: number[] = [];
  // Frame 0 has no score; frame k is the newest one seen and the judged
  // frame sits w frames behind it.
  let lastCut = 1;
  for (let k = 1 + 2 * w; k < scores.length; k++) {
    const target = k - w;
    let sum = 0;
    for (let i = k - 2 * w; i <= k; i++) if (i !== target) sum += scores[i];
    const avg = sum / (2 * w);
    const score = scores[target];
    let ratio = 0;
    if (Math.abs(avg) >= 1e-5) ratio = Math.min(score / avg, 255);
    else if (score >= o.minContentVal) ratio = 255;
    if (ratio >= o.adaptiveThreshold && score >= o.minContentVal && target - lastCut >= o.minSceneLen) {
      lastCut = target;
      cuts.push(target);
    }
  }
  return cuts;
}

/** Which of these consecutive frames starts the next shot, or -1: the first
 * cut adaptiveCuts finds, at either end of the run too, that is no flash.
 * After a flash the picture before it comes back; after a cut nothing seen
 * just before it does, for 0.3 s. A fifth of the change is enough to tell: under
 * a white flash the two shots differ by far less than either does from white
 * (measured on 47 real shots, ADR-179). `looks`: every frame, small, one byte
 * a pixel. */
export function nextShot(scores: number[], looks: Uint8Array[], fps: number): number {
  const apart = (a: Uint8Array, b: Uint8Array) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) / a.length;
  const own = scores.slice(1), usual = [...own].sort((a, b) => a - b)[own.length >> 1] ?? 0;
  const near = Math.ceil(fps * 0.3);
  // The detector judges a frame by two on each side of it: stand-ins there.
  const cuts = adaptiveCuts([0, usual, usual, ...own, usual, usual], { minSceneLen: 1 }).map((i) => i - 2);
  return cuts.find((i) => {
    const change = apart(looks[i - 1], looks[i]), before = looks.slice(Math.max(0, i - near), i), after = looks.slice(i, i + near);
    return before.every((b) => after.every((a) => apart(a, b) > change / 5));
  }) ?? -1;
}

/** The first gradual change of shot in these consecutive frames: a dissolve, or
 * a fade to or from one color, of 0.2 to 2.1 s. `mid` is the first frame past
 * its middle, `end` the first of the next shot alone, faded in as well after a
 * fade to black; null when these frames do not get there. Null without a change.
 * Through one, each frame is the first and the last mixed, further on every
 * time; movement is not. A light that comes on is, but leaves the same picture,
 * and after a flash that fades the picture before it is back. The numbers are
 * measured on 406 real shots (ADR-186). `looks` as for nextShot. */
export function nextFade(all: Uint8Array[], rate: number): { from: number; mid: number; end: number | null } | null {
  // About 30 a second, as measured: of twice as many, two are so alike that
  // grain hides which way they go.
  const every = Math.max(1, Math.round(rate / 30)), looks = all.filter((_, i) => i % every === 0), fps = rate / every;
  const px = looks[0]?.length ?? 0, second = Math.round(fps);
  const apart = (a: Uint8Array, b: Uint8Array) => { let s = 0; for (let i = 0; i < px; i++) s += Math.abs(a[i] - b[i]); return s / px; };
  const spread = (a: Uint8Array) => { const m = a.reduce((s, v) => s + v, 0) / px; return { m, d: Math.sqrt(a.reduce((s, v) => s + (v - m) ** 2, 0) / px) }; };
  const stats = looks.map(spread);
  // How far apart two frames are where nothing moves: the calmest of them.
  const grain = looks.slice(1).map((l, i) => apart(looks[i], l)).sort((a, b) => a - b)[Math.floor(looks.length * 0.2)] ?? 0;
  let first: { from: number; mid: number; end: number; score: number } | null = null;
  for (let from = 2; from < looks.length && !(first && from >= first.end); from++)
    for (const length of [0.2, 0.27, 0.37, 0.5, 0.67, 0.9, 1.2, 1.6, 2.13]) {
      const end = from + Math.round(length * fps);
      if (end >= looks.length) break;
      const a = looks[from], b = looks[end], change = apart(a, b), plain = Math.min(stats[from].d, stats[end].d) < 4;
      if (change < (plain ? 10 : 20)) continue;
      // The same picture, brighter or darker.
      let alike = 0, square = 0;
      for (let i = 0; i < px; i++) {
        alike += (a[i] - stats[from].m) * (b[i] - stats[end].m);
        square += (b[i] - a[i]) ** 2;
      }
      if (!plain && alike / px / stats[from].d / stats[end].d > 0.7) continue;
      // At rest before or after, next to how fast it changes.
      const rest = Math.min(from >= 3 ? apart(looks[from - 3], a) : Infinity, end + 3 < looks.length ? apart(looks[end + 3], b) : Infinity) - grain;
      if (rest / 3 > (change / (end - from)) * 0.25) continue;
      let mid = 0, worst = 0;
      for (let j = from + 1; j < end && worst <= 0.3; j++) {
        const f = looks[j];
        let k = 0, off = 0;
        for (let i = 0; i < px; i++) k += (f[i] - a[i]) * (b[i] - a[i]);
        k /= square;
        for (let i = 0; i < px; i++) off += Math.abs(f[i] - a[i] - k * (b[i] - a[i]));
        worst = Math.abs(k - (j - from) / (end - from)) > 0.25 ? Infinity : Math.max(worst, off / px / change);
        if (!mid && k >= 0.5) mid = j;
      }
      if (worst > 0.3) continue;
      const back = (own: Uint8Array, near: Uint8Array[]) => near.some((l) => apart(own, l) < change / 3);
      if (back(a, looks.slice(end + 1, end + second)) || back(b, looks.slice(Math.max(0, from - second), from))) continue;
      const score = change / (0.02 + worst);
      if (!first || score > first.score) first = { from, mid: mid || end - 1, end, score };
    }
  if (!first) return null;
  const flat = (i: number) => stats[i].d < 4;
  let end: number | null = first.end;
  while (end < looks.length && flat(end)) end++;
  if (end > first.end && end < looks.length) {
    // Out of black, it may have to fade in first.
    const rise = nextFade(looks.slice(end - 3), fps);
    if (rise && rise.from <= 6) end = rise.end === null ? null : end - 3 + rise.end;
  }
  // The last frames may be anywhere in it still.
  if (end !== null && end >= looks.length - 3) end = null;
  return { from: first.from * every, mid: first.mid * every, end: end && end * every };
}

export interface SceneOptions {
  detector: "adaptive" | "content";
  /** ContentDetector threshold. */
  threshold: number;
  adaptiveThreshold: number;
  windowWidth: number;
  minContentVal: number;
  /** Seconds (PySceneDetect's 15 frames at 30 fps). */
  minScene: number;
  filter: FlashMode;
}

export const SCENE_DEFAULTS: SceneOptions = {
  detector: "adaptive",
  threshold: CONTENT_DEFAULTS.threshold,
  adaptiveThreshold: ADAPTIVE_DEFAULTS.adaptiveThreshold,
  windowWidth: ADAPTIVE_DEFAULTS.windowWidth,
  minContentVal: ADAPTIVE_DEFAULTS.minContentVal,
  minScene: 0.5,
  filter: "merge",
};

/** Cut times (seconds, the first frame of each new scene) from per-frame
 * scores. `times[i]` is frame i's timestamp; `scores[0]` is ignored. */
export function sceneCuts(times: ArrayLike<number>, scores: ArrayLike<number>, options: Partial<SceneOptions> = {}): number[] {
  const o = { ...SCENE_DEFAULTS, ...options };
  const n = Math.min(times.length, scores.length);
  if (n < 2) return [];
  const fps = (n - 1) / (times[n - 1] - times[0] || 1);
  const minSceneLen = Math.max(1, Math.round(o.minScene * fps));
  const frames =
    o.detector === "content"
      ? contentCuts(scores, { threshold: o.threshold, minSceneLen, filter: o.filter })
      : adaptiveCuts(scores, { adaptiveThreshold: o.adaptiveThreshold, windowWidth: o.windowWidth, minContentVal: o.minContentVal, minSceneLen });
  return frames.map((f) => times[f]);
}
