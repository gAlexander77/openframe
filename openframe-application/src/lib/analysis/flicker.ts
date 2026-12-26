// Flicker (ADR-185): brightness that pumps from frame to frame, from mains
// light or a time lapse's exposures. Each frame's light is measured against the
// one before as the change most of the picture shares, so what moves through it
// has no say; the path that makes is smoothed, and each frame gets the gain that
// puts it on the smooth path.
// ponytail: one gain for the whole picture. The bands a rolling shutter draws
// under mains light stay; a gain a row is the upgrade.

import type { Deflicker } from "../project/types";

/** Frames are read this small, and compared by patches of 4 pixels. */
export const FLICKER_W = 64, FLICKER_H = 36;
const PATCH = 4;

/** The mean brightness of each patch of a gray frame. */
export function patchesOf(gray: ArrayLike<number>): Float32Array {
  const across = FLICKER_W / PATCH, out = new Float32Array(across * (FLICKER_H / PATCH));
  for (let i = 0; i < FLICKER_W * FLICKER_H; i++) out[Math.floor(i / FLICKER_W / PATCH) * across + Math.floor((i % FLICKER_W) / PATCH)] += gray[i] / PATCH ** 2;
  return out;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b), m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Once the light is evened out, patches this unlike the last frame's say
 * nothing about it: another shot, or a whip of the camera. */
const UNLIKE = 0.15;

/** How much brighter `b` is than `a` (the log of it), or null when they are not
 * the same shot. */
export function lightChange(a: Float32Array, b: Float32Array): number | null {
  const all: number[] = [];
  // Black and burnt out patches cannot say how the light changed.
  for (let i = 0; i < a.length; i++) if (Math.min(a[i], b[i]) > 12 && Math.max(a[i], b[i]) < 245) all.push(Math.log(b[i] / a[i]));
  if (all.length < a.length / 10) return 0;
  const by = median(all);
  return median(all.map((x) => Math.abs(x - by))) > UNLIKE ? null : by;
}

/** Light further than this from the smooth path (a fifth) is a flash or a lamp
 * switched on, and is left as it was filmed, unless it comes again and again. */
const MOST = 0.2;
/** Swings of the light by more than MOST within about two seconds that are still
 * flashes: each goes up and down, so three of them. More is flicker. */
const FLASHES = 6;

/** Where the light swings by more than MOST from its last high or low, and by
 * how much in all: once for a lamp switched on, twice for a flash. */
function swings(light: number[], shot: number[]): { at: number; by: number }[] {
  const out: { at: number; by: number }[] = [];
  let low = 0, high = 0, way = 0;
  light.forEach((v, i) => {
    if (i && shot[i] !== shot[i - 1]) [low, high, way] = [i, i, 0];
    if (v < light[low]) low = i;
    if (v > light[high]) high = i;
    if (way >= 0 && light[high] - v > MOST) [low, way] = [i, -1];
    else if (way <= 0 && v - light[low] > MOST) [high, way] = [i, 1];
    else {
      if (way) out[out.length - 1].by = light[high] - light[low];
      return;
    }
    out.push({ at: i, by: light[high] - light[low] });
  });
  return out;
}

/**
 * Each frame's gain, from the changes between frames (one fewer, null at a
 * cut) at `rate` frames a second. Of the frames `from` up to `to`: how far
 * their light strayed from its smooth path (a root mean square share), and the
 * flashes among them, which are left alone and do not count in that.
 */
export function deflicker(changes: (number | null)[], rate: number, from = 0, to = changes.length + 1): { gain: number[]; strayed: number; flashes: number } {
  const light = [0], shot = [0];
  for (const c of changes) {
    light.push(light[light.length - 1] + (c ?? 0));
    shot.push(shot[shot.length - 1] + (c === null ? 1 : 0));
  }
  // Slower than about a second is the scene's own light.
  const sigma = Math.max(6, 0.4 * rate), reach = Math.ceil(2.5 * sigma), n = light.length;
  const first = shot.map((s, i) => (i && shot[i - 1] === s ? -1 : i)), last = shot.map((s, i) => (shot[i + 1] === s ? -1 : i));
  for (let i = 1; i < n; i++) if (first[i] < 0) first[i] = first[i - 1];
  for (let i = n - 2; i >= 0; i--) if (last[i] < 0) last[i] = last[i + 1];
  const around = (i: number, r: number) => {
    const out: number[] = [];
    for (let j = Math.max(first[i], i - r); j <= Math.min(last[i], i + r); j++) out.push(j);
    return out;
  };
  // How far a frame may be off and still be flicker: as far as most of the
  // light's swings there go, where it swings again and again.
  const all = swings(light, shot);
  const limit = light.map((_, i) => {
    const a = Math.max(first[i], Math.min(i - reach, last[i] - 2 * reach)), near = all.filter((s) => s.at >= a && s.at <= Math.min(last[i], a + 2 * reach));
    return near.length > FLASHES ? Math.max(MOST, near.map((s) => s.by).sort((x, y) => x - y)[Math.floor(near.length * 0.75)]) : 0;
  });
  // The middle light around each frame: a flash does not move it, and a lamp
  // switched on moves it at once. Where the light swings back and forth, its
  // middle is one side or the other, so that of its mean over a few frames.
  // ponytail: a lamp switched on in light that swings so comes on over those
  // few frames; finding its frame by the light's own rhythm is the upgrade.
  const short = Math.round(rate / 10), mean = light.map((v, i) => { const js = around(i, short); return limit[i] ? js.reduce((s, j) => s + light[j], 0) / js.length : v; });
  const level = light.map((_, i) => median(around(i, Math.round(sigma)).map((j) => (limit[i] ? mean : light)[j])));
  const flash = light.map((v, i) => Math.abs(v - level[i]) > (limit[i] || MOST));
  let sum = 0;
  const gain = light.map((own, i) => {
    if (flash[i]) return 1;
    // A line fitted under the window, so a fade keeps its slope at its ends.
    let s0 = 0, s1 = 0, s2 = 0, t0 = 0, t1 = 0;
    for (const j of around(i, reach)) {
      if (flash[j] || Math.abs(level[j] - level[i]) > MOST) continue;
      const d = j - i, w = Math.exp((-d * d) / (2 * sigma * sigma));
      s0 += w; s1 += w * d; s2 += w * d * d; t0 += w * light[j]; t1 += w * d * light[j];
    }
    const det = s0 * s2 - s1 * s1, smooth = det > 1e-9 ? (s2 * t0 - s1 * t1) / det : own;
    const most = Math.min(Math.LN2, limit[i] || MOST), by = Math.min(most, Math.max(-most, smooth - own));
    if (i >= from && i < to) sum += (smooth - own) ** 2;
    return +Math.exp(by).toFixed(4);
  });
  return { gain, strayed: Math.sqrt(sum / Math.max(1, Math.min(n, to) - from)), flashes: flash.filter((x, i) => x && !flash[i - 1] && i >= from && i < to).length };
}

/** Stored gains from untrusted JSON; undefined when they cannot be used. */
export function cleanDeflicker(raw: unknown): Deflicker | undefined {
  const d = raw as Partial<Deflicker> | null | undefined, numbers = (v: unknown): v is number[] => Array.isArray(v) && v.length > 0 && v.every((x) => Number.isFinite(x));
  if (!d || typeof d !== "object" || !Number.isFinite(d.from) || !(d.rate! > 0) || !numbers(d.gain) || (d.times !== undefined && (!numbers(d.times) || d.times.length !== d.gain.length))) return undefined;
  return { from: d.from!, rate: d.rate!, gain: d.gain.map((g) => Math.min(2, Math.max(0.5, g))), ...(d.times ? { times: d.times } : {}) };
}

/** The gain of the source frame showing at second `t`; 1 outside what was
 * measured: the last one measured there says nothing about the next. */
export function lightAt(d: Deflicker, t: number): number {
  const i = d.times ? (t < d.times[0] - 0.5 / d.rate || t > d.times[d.times.length - 1] + 1.5 / d.rate ? -1 : Math.max(0, d.times.findLastIndex((v) => v <= t + 1e-6))) : Math.floor((t - d.from) * d.rate + 1e-3);
  return d.gain[i] ?? 1;
}
