// Beat detection for "Beat markers": spectral-flux onset strength, tempo by
// autocorrelation with a prior around 120 BPM, and Ellis's dynamic
// programming beat tracker (D. P. W. Ellis, "Beat Tracking by Dynamic
// Programming", J. New Music Research 36(1), 2007), as librosa's
// `beat_track` implements it. Our own code from the papers and librosa's
// documented behavior; no beat library (aubio is GPL, Essentia AGPL,
// madmom's models non-commercial: research/AI and automation.md §2.6).
//
// Pure: mono PCM in, beat times in seconds and a tempo out. musicStructure
// (at the end) adds bars, phrases, sections and the drop on top.
//
// ponytail: bars of four only, and one main tempo that others stay within a
// third of. A drummer alone with no backbeat, jazz and Latin above all, is
// still read wrong half the time (ADR-165 has the numbers); Beat This! (MIT,
// ONNX) is the upgrade.

import type { MusicPart } from "../project/types";
import { levelsDb, percentile } from "./silence";

// ---- FFT ---------------------------------------------------------------------

/** In-place radix-2 complex FFT. `re.length` must be a power of two. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j], re[i]];
      [im[i], im[j]] = [im[j], im[i]];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len >> 1; k++) {
        const a = i + k;
        const b = a + (len >> 1);
        const tr = re[b] * cr - im[b] * ci;
        const ti = re[b] * ci + im[b] * cr;
        re[b] = re[a] - tr;
        im[b] = im[a] - ti;
        re[a] += tr;
        im[a] += ti;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

// ---- onset strength ------------------------------------------------------------

export interface OnsetEnvelope {
  /** Onset strength per frame, >= 0. */
  env: Float32Array;
  /** Frames per second. */
  fps: number;
  /** Seconds to add to frame i / fps to get the time of the onset it marks. */
  offset: number;
  /** What starts at a frame and lasts, below 130 Hz (a kick, a bass note):
   * how far the level 30 to 80 ms later is over the one before. */
  kick: Float32Array;
  /** The same from 1.5 to 6 kHz: a snare or a clap. A kick's beater is as
   * bright, but over in 10 ms. */
  snare: Float32Array;
}

/** Band edges in Hz, evenly spaced on the mel scale: low frequencies get
 * as many bands as the crowded highs, like librosa's mel spectrogram. */
export function melEdges(bands: number, fMin: number, fMax: number): number[] {
  const mel = (f: number) => 2595 * Math.log10(1 + f / 700);
  const hz = (m: number) => 700 * (10 ** (m / 2595) - 1);
  const [a, b] = [mel(fMin), mel(fMax)];
  return Array.from({ length: bands + 1 }, (_, i) => hz(a + ((b - a) * i) / bands));
}

/**
 * Spectral flux: frame the audio with a Hann window (centered frames, one
 * every 1/fps seconds), sum the magnitudes into mel-spaced bands, compress
 * with a log, and add up the increases from the previous frame. An attack
 * raises energy across the bands at once, so it stands out; a held note
 * does not. Mel bands keep a kick drum from being outvoted by the hundreds
 * of linear bins a hi-hat's noise spreads over.
 */
export function onsetEnvelope(pcm: Float32Array, rate: number, fps = 100, fftSize = 1024, bands = 64): OnsetEnvelope {
  const hop = rate / fps;
  const frames = Math.max(0, Math.floor(pcm.length / hop) + 1);
  const half = fftSize >> 1;
  const win = new Float64Array(fftSize);
  let winSum = 0;
  for (let i = 0; i < fftSize; i++) winSum += win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / fftSize);
  // Bin range of each band; a band narrower than a bin takes its nearest bin.
  const edges = melEdges(bands, 30, Math.min(11000, rate / 2));
  const binOf = (f: number) => (f * fftSize) / rate;
  const lo: number[] = [];
  const hi: number[] = [];
  for (let b = 0; b < bands; b++) {
    let from = Math.ceil(binOf(edges[b]));
    let to = Math.ceil(binOf(edges[b + 1]));
    if (to <= from) [from, to] = [Math.round(binOf((edges[b] + edges[b + 1]) / 2)), 0];
    from = Math.min(half - 1, Math.max(1, from));
    lo.push(from);
    hi.push(Math.max(from + 1, Math.min(half, to)));
  }
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  let prev = new Float64Array(bands);
  let cur = new Float64Array(bands);
  const env = new Float32Array(frames), low = new Float32Array(frames), bright = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    const center = Math.round(f * hop);
    for (let i = 0; i < fftSize; i++) {
      const s = center - half + i;
      re[i] = s >= 0 && s < pcm.length ? pcm[s] * win[i] : 0;
      im[i] = 0;
    }
    fft(re, im);
    let flux = 0;
    for (let b = 0; b < bands; b++) {
      let sum = 0;
      for (let k = lo[b]; k < hi[b]; k++) sum += Math.sqrt(re[k] * re[k] + im[k] * im[k]); // Math.hypot is 4x slower
      // Mean magnitude in amplitude units (a full-scale sine reads about
      // 1), then log compression so quiet attacks count too.
      cur[b] = Math.log1p((100 * 2 * sum) / (hi[b] - lo[b]) / winSum);
      if (f > 0 && cur[b] > prev[b]) flux += cur[b] - prev[b];
      if (edges[b + 1] <= 130) low[f] += cur[b];
      else if (edges[b] >= 1500 && edges[b + 1] <= 6000) bright[f] += cur[b];
    }
    env[f] = flux / bands;
    [prev, cur] = [cur, prev];
  }
  const starts = (level: Float32Array) => {
    const over = (a: number, b: number) => mean(level.subarray(Math.max(0, a), Math.max(0, b)));
    return level.map((_, f) => Math.max(0, over(f + 3, f + 9) - over(f - 6, f - 1)));
  };
  // A centered window starts to see an attack before its center reaches
  // it, so the flux peaks early: by 8 ms on average with these settings,
  // measured on the click tracks in beats.test.ts (1024-point window at
  // 22.05 kHz, 100 fps).
  return { env, fps, offset: ONSET_LAG, kick: starts(low), snare: starts(bright) };
}

/** Seconds from a frame's center to the attack its flux peak marks. */
export const ONSET_LAG = 0.008;

// ---- tempo ---------------------------------------------------------------------

export interface TempoOptions {
  minBpm: number;
  maxBpm: number;
  /** Center of the log-normal tempo prior (librosa's start_bpm). */
  priorBpm: number;
  /** Width of the prior, octaves. */
  priorOctaves: number;
}

export const TEMPO_DEFAULTS: TempoOptions = { minBpm: 40, maxBpm: 240, priorBpm: 120, priorOctaves: 1 };

/** The beat period, from the autocorrelation of the onset envelope
 * weighted toward 120 BPM so the tracker prefers the tempo people tap over
 * its double or half. A beat also repeats after two and four of itself (a
 * bar), so those lags are added (Percival and Tzanetakis 2014): a drum
 * pattern of dotted eighths repeats at 4/3 of the beat as strongly as at
 * the beat, but not at the bar. Sub-frame accurate by parabolic
 * interpolation. `pulse` is how well the envelope repeats after one, two
 * and four beats, 0 (chance) to 1 (exactly). */
export function estimateTempo(env: Float32Array, fps: number, options: Partial<TempoOptions> = {}): { bpm: number; period: number; pulse: number } {
  const o = { ...TEMPO_DEFAULTS, ...options };
  const n = env.length;
  // Smooth first (Gaussian, sigma 20 ms): onsets land on a frame grid, so a
  // period of 46.9 frames shows up as gaps of 46 and 47, which splits the
  // autocorrelation peak at the period but not at twice the period, and
  // the tempo would come out halved.
  const x = gaussianSmooth(env, 0.02 * fps);
  let mean = 0;
  for (const v of x) mean += v / n;
  for (let i = 0; i < n; i++) x[i] -= mean;
  const lo = Math.max(1, Math.floor((60 * fps) / o.maxBpm));
  const hi = Math.min(n - 2, Math.ceil((60 * fps) / o.minBpm));
  if (hi <= lo) return { bpm: 0, period: 0, pulse: 0 };
  // Lags past half the envelope rest on too little of it to say anything.
  const acf = new Float64Array(Math.max(hi + 2, Math.min(4 * hi + 3, n >> 1)));
  for (let lag = lo - 1; lag < acf.length; lag++) {
    let s = 0;
    for (let i = 0; i + lag < n; i++) s += x[i] * x[i + lag];
    acf[lag] = s / (n - lag);
  }
  // The peak near a multiple of the lag, which rounding moves by up to half of it.
  const around = (lag: number, r: number) => (lag + r < acf.length ? Math.max(...acf.subarray(lag - r, lag + r + 1)) : 0);
  let best = lo;
  let bestScore = -Infinity;
  for (let lag = lo; lag <= hi; lag++) {
    const bpm = (60 * fps) / lag;
    const prior = Math.exp(-0.5 * (Math.log2(bpm / o.priorBpm) / o.priorOctaves) ** 2);
    const score = (acf[lag] + around(2 * lag, 1) / 2 + around(4 * lag, 2)) * prior;
    if (score > bestScore) {
      bestScore = score;
      best = lag;
    }
  }
  const [a, b, c] = [acf[best - 1], acf[best], acf[best + 1]];
  const denom = a - 2 * b + c;
  const period = best + (denom < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / denom)) : 0);
  const power = x.reduce((sum, v) => sum + v * v, 0) / n;
  const pulse = power > 0 ? clamp01((around(best, 1) + around(2 * best, 2) + around(4 * best, 2)) / 3 / power) : 0;
  return { bpm: (60 * fps) / period, period, pulse };
}

/** The strongest of `xs` within three frames of `f`. */
function peakNear(xs: Float32Array, f: number): number {
  let m = 0;
  for (let j = Math.max(0, f - 3); j <= Math.min(xs.length - 1, f + 3); j++) m = Math.max(m, xs[j]);
  return m;
}

/** The fastest a song read at half its tempo is taken to be. */
const DOUBLE_MAX_BPM = 180;

/**
 * Was a fast song read at half its tempo? Kick and snare take turns on the
 * beats of nearly all popular music; read at half, one of them falls on the
 * beats and the other halfway between (rock at 168, drum and bass at 174,
 * both read near 85 by a prior centered on 120). Each has to be twice as
 * strong there and win most beats: a drummer's ghost notes and pushed kicks
 * fall between the beats of a slow song too.
 */
function readAtHalf(o: OnsetEnvelope, frames: number[]): boolean {
  if (frames.length < 2 * BEATS_PER_BAR) return false;
  const sides = (xs: Float32Array) => {
    const on = frames.slice(1).map((f) => peakNear(xs, f)), between = frames.slice(1).map((f, i) => peakNear(xs, Math.round((f + frames[i]) / 2)));
    const over = (a: number[], b: number[], next: number, share: number) =>
      mean(a) > 2 * mean(b) && a.filter((v, i) => v > 1.3 * Math.max(b[i], b[i + next] ?? 0)).length >= share * a.length;
    return (share: number) => ({ on: over(on, between, 1, share), between: over(between, on, -1, share) });
  };
  const kick = sides(o.kick)(0.5), snare = sides(o.snare)(0.55);
  return (kick.on && snare.between) || (kick.between && snare.on);
}

/** How far a song's own tempo is looked for around its main one (a third
 * faster or slower), in steps of half a percent. */
const TEMPO_REACH = 60;
const TEMPO_STEP = 0.005;
/** A tempo within this much of the main one is the main one. */
const TEMPO_SAME = 0.015;

/**
 * The beat period around every frame of a song whose tempo moves, or null
 * when one holds all through: the envelope's own repeat (beat, half bar and
 * bar, as estimateTempo adds them) in windows of eight seconds, one a
 * second, joined by the path that keeps to strong repeats and does not jump
 * for a window or two.
 */
export function localPeriods(env: Float32Array, fps: number, period: number): Float64Array | null {
  const n = env.length, W = Math.round(Math.max(8 * fps, 10 * period)), hop = Math.round(fps);
  if (!(period > 0) || n < 2 * W) return null;
  const x = gaussianSmooth(env, 0.02 * fps);
  const K = 2 * TEMPO_REACH + 1, ratio = (k: number) => Math.exp((k - TEMPO_REACH) * TEMPO_STEP);
  const maxLag = Math.min(W - 2, Math.ceil(4 * period * ratio(K - 1)) + 1), minLag = Math.floor(period * ratio(0));
  const steps = Math.floor((n - W) / hop) + 1;
  const JUMP = 0.04;
  let score = new Float64Array(K);
  const from: Int16Array[] = [];
  const acf = new Float64Array(maxLag + 2), w = new Float64Array(W);
  for (let s = 0; s < steps; s++) {
    let m = 0, power = 0;
    for (let i = 0; i < W; i++) m += x[s * hop + i] / W;
    for (let i = 0; i < W; i++) power += (w[i] = x[s * hop + i] - m) ** 2 / W;
    for (let lag = minLag; lag <= maxLag; lag++) {
      let sum = 0;
      for (let i = 0; i + lag < W; i++) sum += w[i] * w[i + lag];
      acf[lag] = power > 0 ? sum / (W - lag) / power : 0;
    }
    const read = (lag: number) => {
      const j = Math.floor(lag);
      return j + 1 <= maxLag ? acf[j] + (acf[j + 1] - acf[j]) * (lag - j) : 0;
    };
    // The best way here from any tempo, paying JUMP a step apart: one pass up, one down.
    const back = Int16Array.from({ length: K }, (_, k) => k), best = Float64Array.from(score);
    for (let k = 1; k < K; k++) if (best[k - 1] - JUMP > best[k]) [best[k], back[k]] = [best[k - 1] - JUMP, back[k - 1]];
    for (let k = K - 2; k >= 0; k--) if (best[k + 1] - JUMP > best[k]) [best[k], back[k]] = [best[k + 1] - JUMP, back[k + 1]];
    for (let k = 0; k < K; k++) {
      const p = period * ratio(k);
      best[k] += (read(p) + read(2 * p) + read(4 * p)) / 3;
    }
    from.push(back);
    score = best;
  }
  const path = new Array<number>(steps);
  path[steps - 1] = score.indexOf(Math.max(...score));
  for (let s = steps - 1; s > 0; s--) path[s - 1] = from[s][path[s]];
  const sorted = [...path].sort((a, b) => a - b), middle = sorted[steps >> 1];
  if (path.every((k) => Math.abs(k - middle) * TEMPO_STEP <= TEMPO_SAME)) return null;
  // Each window's period stands at its middle.
  return Float64Array.from({ length: n }, (_, i) => {
    const u = Math.min(steps - 1, Math.max(0, (i - W / 2) / hop)), j = Math.min(steps - 2, Math.floor(u));
    return period * ratio(path[j] + (path[j + 1] - path[j]) * (u - j));
  });
}

function gaussianSmooth(env: ArrayLike<number>, sigma: number): Float64Array {
  const r = Math.max(1, Math.ceil(3 * sigma));
  const k = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-0.5 * ((i - r) / sigma) ** 2));
  const out = new Float64Array(env.length);
  for (let i = 0; i < env.length; i++) {
    let s = 0;
    for (let j = -r; j <= r; j++) if (i + j >= 0 && i + j < env.length) s += env[i + j] * k[j + r];
    out[i] = s;
  }
  return out;
}

// ---- beat tracking ---------------------------------------------------------------

export interface BeatOptions extends TempoOptions {
  /** How strongly beats keep to the tempo (librosa's default 100). */
  tightness: number;
  /** Drop weak beats at the start and end (silence, fade-out). */
  trim: boolean;
}

export const BEAT_DEFAULTS: BeatOptions = { ...TEMPO_DEFAULTS, tightness: 100, trim: true };

/** Ellis's DP: the best chain of beats that both lands on strong onsets and
 * keeps the spacing close to `period` (or to the one around each frame,
 * localPeriods). Returns beat frames. */
export function trackBeats(env: Float32Array, period: number, tightness = 100, trim = true, local?: Float64Array | null): number[] {
  const n = env.length;
  if (!n || !(period > 0)) return [];
  // Normalize, then smooth with a narrow Gaussian (sigma = period / 32).
  let mean = 0;
  for (const v of env) mean += v / n;
  let varSum = 0;
  for (const v of env) varSum += (v - mean) ** 2;
  const std = Math.sqrt(varSum / Math.max(1, n - 1));
  if (!(std > 0)) return [];
  const r = Math.round(period);
  const kernel = Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-0.5 * (((i - r) * 32) / period) ** 2));
  const onset = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let k = -r; k <= r; k++) if (i + k >= 0 && i + k < n) s += (env[i + k] / std) * kernel[k + r];
    onset[i] = s;
  }
  let maxOnset = 0;
  for (const v of onset) maxOnset = Math.max(maxOnset, v);

  // cum[i] = onset[i] + best over predecessors j in [i - 2p, i - p/2] of
  // cum[j] - tightness * log((i - j) / p)^2.
  const dMin = Math.max(1, Math.round(period / 2));
  const dMax = Math.round(2 * period);
  const cost = new Float64Array(dMax + 1);
  const price = (p: number) => {
    for (let d = dMin; d <= dMax; d++) cost[d] = -tightness * Math.log(d / p) ** 2;
  };
  price(period);
  const cum = new Float64Array(n);
  const back = new Int32Array(n).fill(-1);
  let first = true;
  for (let i = 0; i < n; i++) {
    if (local) price(local[i]);
    let best = -Infinity;
    let from = -1;
    for (let d = dMin; d <= dMax; d++) {
      const j = i - d;
      const cand = (j >= 0 ? cum[j] : 0) + cost[d];
      if (cand > best) {
        best = cand;
        from = j;
      }
    }
    cum[i] = onset[i] + best;
    // Nothing before the first real onset can be a beat.
    if (first && onset[i] < 0.01 * maxOnset) back[i] = -1;
    else {
      back[i] = from;
      first = false;
    }
  }

  // The last beat: librosa takes the latest local maximum of cum that is at
  // least half the median local-maximum score. We then take the strongest
  // peak within one period before it, because two chains with the same
  // period (beats and off-beats) end within a period of each other, and the
  // later one is not the better one.
  const peaks: number[] = [];
  for (let i = 0; i < n; i++) {
    const left = i > 0 ? cum[i - 1] : -Infinity;
    const right = i + 1 < n ? cum[i + 1] : -Infinity;
    if (cum[i] > left && cum[i] >= right) peaks.push(i);
  }
  if (!peaks.length) return [];
  const sorted = peaks.map((i) => cum[i]).sort((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)];
  let last = peaks[peaks.length - 1];
  for (let k = peaks.length - 1; k >= 0; k--) {
    if (2 * cum[peaks[k]] > median) {
      last = peaks[k];
      break;
    }
  }
  for (const i of peaks) if (i < last && i >= last - period && cum[i] > cum[last]) last = i;
  const beats: number[] = [];
  for (let b = last; b >= 0; b = back[b]) beats.push(b);
  beats.reverse();
  return trim ? trimWeak(beats, onset) : beats;
}

/** Drop leading and trailing beats whose onset strength is below half the
 * RMS over all beats: count-ins, fade-outs, and the phantom beat the DP
 * places one period after the music stops. (librosa smooths the strengths
 * first, which lets that phantom through.) */
function trimWeak(beats: number[], local: Float64Array): number[] {
  if (beats.length < 3) return beats;
  const threshold = 0.5 * Math.sqrt(beats.reduce((a, b) => a + local[b] ** 2, 0) / beats.length);
  let a = 0;
  let b = beats.length;
  while (a < b && local[beats[a]] <= threshold) a++;
  while (b > a && local[beats[b - 1]] <= threshold) b--;
  return beats.slice(a, b);
}

// ---- all together ------------------------------------------------------------------

export interface BeatResult {
  /** Beat times, seconds from the start of the PCM. */
  beats: number[];
  /** Tempo from the tracked beats (least-squares slope), 0 when none. */
  bpm: number;
}

/** The beats of an envelope, as frames, and the beat period: the tempo
 * found (or the one given), checked for half of it, then tracked, around
 * the song's own tempo where it moves. */
function hearBeats(on: OnsetEnvelope, o: BeatOptions, bpm?: number): { frames: number[]; period: number } {
  const { env, fps } = on;
  if (bpm) return { frames: trackBeats(env, (60 * fps) / bpm, o.tightness, o.trim), period: (60 * fps) / bpm };
  let period = estimateTempo(env, fps, o).period;
  const track = () => trackBeats(env, period, o.tightness, o.trim, localPeriods(env, fps, period));
  let frames = track();
  if (2 * ((60 * fps) / period) <= Math.min(o.maxBpm, DOUBLE_MAX_BPM) && readAtHalf(on, frames)) {
    period /= 2;
    frames = track();
  }
  return { frames, period };
}

export function detectBeats(pcm: Float32Array, rate: number, options: Partial<BeatOptions> = {}): BeatResult {
  const o = { ...BEAT_DEFAULTS, ...options };
  const on = onsetEnvelope(pcm, rate), { fps, offset } = on;
  const { frames, period } = hearBeats(on, o);
  const beats = frames.map((f) => Math.max(0, Math.round((f / fps + offset) * 1e4) / 1e4));
  const bpm = beats.length < 2 ? 0 : tempoOf(beats, (60 * fps) / period);
  return { beats, bpm: Math.round(bpm * 10) / 10 };
}

/** Tempo of a beat list: 60 / the least-squares slope of time vs index,
 * which averages out each beat's frame quantization. */
export function tempoOf(beats: number[], fallback = 0): number {
  const n = beats.length;
  if (n < 4) return fallback;
  const mi = (n - 1) / 2;
  const mt = beats.reduce((a, t) => a + t, 0) / n;
  let num = 0;
  let den = 0;
  beats.forEach((t, i) => {
    num += (i - mi) * (t - mt);
    den += (i - mi) ** 2;
  });
  return num > 0 ? (60 * den) / num : fallback;
}

/**
 * A steady song keeps one beat phase. Where a part has no kick (an intro of
 * pads and off-beat hats), the tracker follows the hats and its beats run
 * half a beat off the line the rest of the song keeps: the promo's Liftoff
 * read its intro's beats and bars on the "and" (233 ms late at 128 BPM).
 * When most beats sit within a tenth of a beat of one straight line (one
 * tempo), a run of four or more off it is moved onto the line. A run that
 * gets more than half a beat away is another tempo and stays as tracked,
 * unless most of it lands on no onset (`heard`): a tracker left alone in a
 * fading end. A song that changes tempo is left as tracked.
 */
export function keepPhase(times: number[], heard: boolean[] = times.map(() => true)): number[] {
  const n = times.length;
  if (n < 16) return times;
  const gaps = times.slice(1).map((t, i) => t - times[i]).sort((a, b) => a - b);
  const p0 = gaps[gaps.length >> 1];
  if (!(p0 > 0)) return times;
  // Beat numbers: a gap of k periods counts k (a missing beat keeps the count).
  const idx = [0];
  for (let i = 1; i < n; i++) idx.push(idx[i - 1] + Math.max(1, Math.round((times[i] - times[i - 1]) / p0)));
  // The line, by consensus: from the beat whose line through its
  // neighbors (32 beats either way, so a tempo a little off still fits)
  // holds the most of them, then fitted by least squares to the beats near
  // it and grown, so a run that went off (the intro's) cannot tilt it.
  const near = (a: number, b: number, i: number) => Math.abs(times[i] - (a + b * idx[i])) < 0.12 * b;
  let best = -1, from = 0, a = 0, b = p0;
  for (let i = 0; i < n; i++) {
    const ai = times[i] - p0 * idx[i];
    let support = 0;
    for (let j = 0; j < n; j++) if (Math.abs(idx[j] - idx[i]) <= 32 && near(ai, p0, j)) support++;
    if (support > best) [best, from, a] = [support, i, ai];
  }
  let use = times.map((_, j) => Math.abs(idx[j] - idx[from]) <= 32 && near(a, p0, j));
  for (let pass = 0; pass < 5; pass++) {
    const xs = idx.filter((_, i) => use[i]), ys = times.filter((_, i) => use[i]);
    if (xs.length < 8) return times;
    const mx = xs.reduce((sum, x) => sum + x, 0) / xs.length, my = ys.reduce((sum, y) => sum + y, 0) / ys.length;
    let num = 0, den = 0;
    xs.forEach((x, i) => {
      num += (x - mx) * (ys[i] - my);
      den += (x - mx) ** 2;
    });
    if (!(den > 0)) return times;
    b = num / den;
    a = my - b * mx;
    const next = times.map((_, i) => near(a, b, i));
    if (next.every((x, i) => x === use[i])) break;
    use = next;
  }
  const off = times.map((t, i) => (t - (a + b * idx[i])) / b);
  if (off.filter((r) => Math.abs(r) < 0.1).length < 0.7 * n) return times;
  const out = times.slice();
  for (let i = 0; i < n; ) {
    let j = i;
    while (j < n && Math.abs(off[j]) >= 0.1) j++;
    const near = off.slice(i, j).every((r) => Math.abs(r) < 0.6), alone = heard.slice(i, j).filter(Boolean).length < (j - i) / 2;
    if (j - i >= 4 && (near || alone)) for (let k = i; k < j; k++) out[k] = Math.max(0, a + b * idx[k]);
    i = Math.max(j, i + 1);
  }
  return out;
}

/** Bins of a beat for steadyPulse, the beats of its windows, and the share of
 * windows that have to keep the pulse. */
const PULSE_BINS = 48, PULSE_BEATS = 16, PULSE_SHARE = 0.8;

/**
 * The one pulse a whole song keeps, near one of the `periods` (frames), or
 * null when it keeps none: its period, and a frame with a beat on it. Music
 * made to a click keeps one through dotted rhythms and off-beat parts that
 * lead a tracker astray. The envelope is folded over each period: with the
 * right one, nearly every stretch of 16 beats has its attacks at the same
 * point of the beat. A tempo that moves, or a beat that slips, puts them
 * somewhere else from then on.
 */
export function steadyPulse(env: Float32Array, fps: number, periods: number[]): { period: number; at: number } | null {
  const x = gaussianSmooth(env, 0.02 * fps), n = x.length;
  const fold = (p: number) => {
    const windows = Math.floor(n / (PULSE_BEATS * p)), total = new Float64Array(PULSE_BINS), shapes: Float64Array[] = [];
    for (let w = 0; w < windows; w++) {
      // Read between frames: at a whole number of them to a beat, some bins would get none.
      const sum = new Float64Array(PULSE_BINS);
      for (let k = 0; k < PULSE_BEATS; k++) for (let b = 0; b < PULSE_BINS; b++) {
        const at = (w * PULSE_BEATS + k + b / PULSE_BINS) * p, i = Math.floor(at);
        sum[b] += x[i] + (x[Math.min(n - 1, i + 1)] - x[i]) * (at - i);
      }
      const m = mean(sum), shape = sum.map((v) => v - m), power = Math.sqrt(mean(shape.map((v) => v * v)));
      // A held chord or silence has no attacks to put anywhere.
      if (!(power > 0.05 * m)) continue;
      shapes.push(shape.map((v) => v / power));
      shapes[shapes.length - 1].forEach((v, b) => (total[b] += v));
    }
    let top = 0;
    for (let b = 1; b < PULSE_BINS; b++) if (total[b] > total[top]) top = b;
    const near = (s: Float64Array) => Math.max(s[(top + PULSE_BINS - 1) % PULSE_BINS], s[top], s[(top + 1) % PULSE_BINS]);
    return { period: p, at: (top / PULSE_BINS) * p, score: total[top], windows: shapes.length, keep: shapes.filter((s) => near(s) > 0.5 * Math.max(...s)).length };
  };
  let best: ReturnType<typeof fold> | null = null;
  const search = (middle: number, reach: number, step: number) => {
    for (let k = -Math.round(reach / step); k * step <= reach; k++) {
      const f = fold(middle * (1 + k * step));
      if (!best || f.score > best.score) best = f;
    }
  };
  // Steps a tenth of a beat apart at the far end of the song, then finer.
  for (const p of periods) search(p, 0.02, (0.2 * p) / n);
  if (!best) return null;
  search((best as ReturnType<typeof fold>).period, (0.2 * periods[0]) / n, (0.02 * periods[0]) / n);
  const { period, at, windows, keep } = best as ReturnType<typeof fold>;
  return windows >= 4 && keep >= PULSE_SHARE * windows ? { period, at } : null;
}

/** A stretch of a song at one tempo, from `at` seconds to the next one's. */
export interface TempoPart {
  at: number;
  bpm: number;
}

/** The tempo a song keeps longest, of its parts up to `end` seconds. */
export function mainTempo(parts: TempoPart[], end: number): { from: number; to: number; bpm: number } {
  const spans = parts.map((p, i) => ({ from: p.at, to: parts[i + 1]?.at ?? end, bpm: p.bpm }));
  return spans.reduce((best, p) => (p.to - p.from > best.to - best.from ? p : best));
}

/** Fewest beats a stretch of its own tempo has: two bars. */
const TEMPO_PART_BEATS = 8;
/** How far from a straight line beats may run, in beats, before one tempo
 * no longer places them: 50 ms at 120 BPM, which an ear and a cut notice. */
const TEMPO_DRIFT = 0.1;

/**
 * The tempos a song's beats keep, in order: one when a single straight line
 * holds them all, more where the tempo changes, climbs or wanders, or where
 * the beat slips (the same tempo twice, off the first one's line). Each
 * stretch is the longest its line holds: beats that leave it (the middle of
 * any nine, so a fill does not count) split it where two lines fit best.
 * `heard` says which beats land on an onset; the others are the tracker's
 * own and prove nothing.
 */
export function tempoParts(times: number[], heard: boolean[] = times.map(() => true)): TempoPart[] {
  const xs = times.map((_, i) => i).filter((i) => heard[i]);
  // Sums from the start, so the line through any run of beats costs nothing.
  const sums = [[0, 0, 0, 0, 0]];
  for (const i of xs) {
    const [x, y, xx, xy, yy] = sums[sums.length - 1], t = times[i];
    sums.push([x + i, y + t, xx + i * i, xy + i * t, yy + t * t]);
  }
  const line = (a: number, b: number) => {
    const n = b - a, [x, y, xx, xy, yy] = sums[b].map((v, k) => v - sums[a][k]);
    const den = xx - (x * x) / n, step = den > 0 ? (xy - (x * y) / n) / den : 0;
    return { step, start: (y - step * x) / n, error: Math.max(0, yy - (y * y) / n - step * (xy - (x * y) / n)) };
  };
  const out: TempoPart[] = [];
  const split = (a: number, b: number) => {
    const { step, start } = line(a, b);
    const off = xs.slice(a, b).map((i) => (times[i] - start - step * i) / step);
    const strays = off.some((_, i) => i >= 4 && i + 4 < off.length && Math.abs(off.slice(i - 4, i + 5).sort((p, q) => p - q)[4]) > TEMPO_DRIFT);
    if (strays && b - a >= 2 * TEMPO_PART_BEATS) {
      let at = a + TEMPO_PART_BEATS, least = Infinity;
      for (let k = a + TEMPO_PART_BEATS; k <= b - TEMPO_PART_BEATS; k++) {
        const e = line(a, k).error + line(k, b).error;
        if (e < least) [least, at] = [e, k];
      }
      split(a, at);
      split(at, b);
    } else if (step > 0) out.push({ at: round4(times[a ? xs[a] : 0]), bpm: Math.round((60 / step) * 10) / 10 });
  };
  if (xs.length >= TEMPO_PART_BEATS) split(0, xs.length);
  return out;
}

// ---- music structure (analyze_music) ---------------------------------------------
// Final Cut's beat grid is the model: song parts, bars, beats. The beats
// above are grouped into bars of four by the whole song's evidence
// (barPhase: kick, backbeat, chords, parts), bars into phrases of four, and
// the song into sections where its sound changes for good (Foote's
// novelty idea, measured as the change between the two bars before a bar
// line and the two after it). Sections are named by loudness: what is
// within a few dB of the loudest part is a drop, a quiet part before one
// an intro or build, a quiet part after one a breakdown. The drop agents
// want is the biggest rise into a loud section.

export const BEATS_PER_BAR = 4;
export const BARS_PER_PHRASE = 4;

export type SectionLabel = MusicPart;

export interface MusicSection {
  /** Seconds. */
  start: number;
  end: number;
  label: SectionLabel;
  /** Mean loudness of its beats, 0..1: 1 is the loudest beat of the song,
   * 0 is 24 dB or more below it. */
  energy: number;
}

export interface MusicStructure {
  /** The tempo; of its longest stretch when it does not hold. */
  bpm: number;
  /** The tempos the song keeps in turn, when one does not hold all through
   * (tempoParts): no single grid fits it, its own beats do. */
  tempo_changes?: TempoPart[];
  /** Seconds. */
  beats: number[];
  /** Each bar's first beat, seconds. */
  downbeats: number[];
  /** Every fourth bar line, starting where the sections change. */
  phrases: number[];
  /** Loudness of each beat, 0..1 as MusicSection.energy. */
  energy: number[];
  /** Strong onsets, on or off the beat (drum hits, stabs): cut points. */
  hits: number[];
  sections: MusicSection[];
  /** Start of the biggest rise (3 dB or more) into a loud section, or null. */
  drop: number | null;
  /** Every qualifying rise into a loud section, chronological seconds. */
  drops: number[];
  /** How far each drop rises over the two bars before it, dB (drops' order). */
  rises: number[];
  /** How sure each reading is, 0..1: tempo, the share of beats that land
   * on an onset; bars, how clearly one beat of four is accented (0 when
   * nothing tells them apart and the first beat was taken); sections, how
   * clearly the sound changes at each boundary (1 with none to find).
   * Whatever a hint gave is 1. */
  confidence: { tempo: number; bars: number; sections: number };
}

/** What is known about a piece already (a cue sheet, the composer's
 * notes), in its own seconds: it replaces what would be detected. */
export interface StructureHints {
  /** The tempo: beats are tracked at it. */
  bpm?: number;
  /** A bar's first beat, seconds: it sets which beat bars start on, and with
   * bpm the whole grid. */
  firstDownbeat?: number;
  /** The parts, each from its `at` to the next one's. */
  cues?: { at: number; label: SectionLabel }[];
}

/** dB the bars on each side of a bar line must differ by to start a section. */
export const SECTION_CHANGE_DB = 3;
/** Loudness span energy is measured over: 0 is this far below the loudest beat. */
const ENERGY_RANGE_DB = 24;

const round4 = (t: number) => Math.round(t * 1e4) / 1e4;
const round2 = (x: number) => Math.round(x * 100) / 100;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const mean = (xs: ArrayLike<number>) => {
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i];
  return xs.length ? s / xs.length : 0;
};

/** RMS of pcm[a, b) seconds, dB re full scale. */
function rmsDb(pcm: Float32Array, rate: number, a: number, b: number): number {
  const from = Math.max(0, Math.floor(a * rate));
  const to = Math.min(pcm.length, Math.max(from + 1, Math.floor(b * rate)));
  let s = 0;
  for (let i = from; i < to; i++) s += pcm[i] * pcm[i];
  return 10 * Math.log10(s / Math.max(1, to - from) + 1e-12);
}

/** A meter of power in `bands` mel bands (40 Hz to 11 kHz) through one
 * Hann window of `fftSize` samples centered where it is asked. */
function bandMeter(pcm: Float32Array, rate: number, fftSize = 2048, bands = 12) {
  const half = fftSize >> 1;
  const win = Float64Array.from({ length: fftSize }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / fftSize));
  const edges = melEdges(bands, 40, Math.min(11000, rate / 2)).map((f) => Math.min(half, Math.max(1, Math.round((f * fftSize) / rate))));
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  return (seconds: number): number[] => {
    const center = Math.round(seconds * rate);
    for (let i = 0; i < fftSize; i++) {
      const k = center - half + i;
      re[i] = k >= 0 && k < pcm.length ? pcm[k] * win[i] : 0;
      im[i] = 0;
    }
    fft(re, im);
    return Array.from({ length: bands }, (_, b) => {
      const lo = edges[b];
      const hi = Math.max(lo + 1, edges[b + 1]);
      let sum = 0;
      for (let k = lo; k < hi; k++) sum += re[k] * re[k] + im[k] * im[k];
      return sum / (hi - lo) / (fftSize * fftSize);
    });
  };
}

const toDb = (power: number) => 10 * Math.log10(power + 1e-12);

/** Strong onsets: peaks of the onset envelope two deviations above its
 * mean, at least 100 ms apart. */
function hitsOf(env: Float32Array, fps: number, offset: number): number[] {
  const m = mean(env);
  let v = 0;
  for (const x of env) v += (x - m) ** 2;
  const thr = m + 2 * Math.sqrt(v / Math.max(1, env.length));
  const gap = Math.round(0.1 * fps);
  const out: number[] = [];
  let last = -Infinity;
  for (let i = 0; i < env.length; i++) {
    if (env[i] < thr) continue;
    let peak = true;
    for (let j = Math.max(0, i - 5); j <= Math.min(env.length - 1, i + 5) && peak; j++) if (env[j] > env[i] || (env[j] === env[i] && j < i)) peak = false;
    if (!peak || i - last < gap) continue;
    out.push(round4(i / fps + offset));
    last = i;
  }
  return out;
}

/** RMS difference of two feature vectors, dB. */
const distance = (a: number[], b: number[]) => Math.sqrt(mean(a.map((x, i) => (x - b[i]) ** 2)));

/** Mean of feature rows [from, to). */
function meanRows(rows: number[][], from: number, to: number): number[] {
  const out = new Array(rows[0].length).fill(0);
  for (let i = from; i < to; i++) rows[i].forEach((v, k) => (out[k] += v / (to - from)));
  return out;
}

/** The twelve pitch classes sounding through one Hann window centered where
 * it is asked (130 Hz to 2 kHz, magnitudes so the loudest note does not
 * decide alone), less their mean: a drum, which is all of them, is none. */
function chromaMeter(pcm: Float32Array, rate: number, fftSize = 4096) {
  const half = fftSize >> 1;
  const win = Float64Array.from({ length: fftSize }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / fftSize));
  const re = new Float64Array(fftSize), im = new Float64Array(fftSize);
  const from = Math.ceil((130 * fftSize) / rate), to = Math.min(half, Math.floor((2000 * fftSize) / rate));
  const classOf = Array.from({ length: to }, (_, k) => (k ? ((Math.round(12 * Math.log2((k * rate) / fftSize / 440)) % 12) + 12) % 12 : 0));
  return (seconds: number): number[] => {
    const start = Math.round(seconds * rate) - half;
    for (let i = 0; i < fftSize; i++) {
      re[i] = (pcm[start + i] ?? 0) * win[i];
      im[i] = 0;
    }
    fft(re, im);
    const out = new Array<number>(12).fill(0);
    for (let k = from; k < to; k++) out[classOf[k]] += Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    return out;
  };
}

/** 1 less the correlation of two chords' pitch classes: 0 the same chord, about 1 an unrelated one. */
function chordChange(a: number[], b: number[]): number {
  const [ma, mb] = [mean(a), mean(b)];
  let ab = 0, aa = 0, bb = 0;
  a.forEach((x, i) => {
    ab += (x - ma) * (b[i] - mb);
    aa += (x - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  });
  return aa > 0 && bb > 0 ? 1 - ab / Math.sqrt(aa * bb) : 0;
}

/** What tells a bar's first beat, for each beat. */
interface BarCues {
  /** The kick and the bass note (OnsetEnvelope.kick). */
  kick: number[];
  /** Snare and clap (OnsetEnvelope.snare), on two and four. */
  snare: number[];
  /** Onset strength over all bands. */
  accent: number[];
  /** How much the chord changes there (chordChange). */
  chord: number[];
  /** Where a part of the song starts, by how much the sound changes (0 elsewhere). */
  part: number[];
}

/**
 * The beat (0..3) bars start on, from the whole song's evidence, bar by
 * bar: where the kick and the accents fall, a snare on two and four, the
 * chord changing, and parts starting. Each bar's four beats are compared
 * with each other, so a loud chorus does not outvote the verses, and a cue
 * that says something else in every bar cancels itself out. Without a
 * winner the first beat starts the first bar: a steady loop's beats differ
 * only by rounding. `sure` is how far the winner leads, times the share of
 * the song (in eighths) that says the same.
 */
function barPhase(num: number[], cues: BarCues): { phase: number; sure: number } {
  const n = num.length, mod = (i: number) => ((i % BEATS_PER_BAR) + BEATS_PER_BAR) % BEATS_PER_BAR;
  const parts = cues.part.reduce((a, b) => a + b, 0);
  // Chords count where they are held for part of a bar, and change by nearly
  // nothing there; noise and drums alone change at every beat.
  const least = Array.from({ length: Math.floor(n / BEATS_PER_BAR) }, (_, g) => Math.min(...cues.chord.slice(g * BEATS_PER_BAR, (g + 1) * BEATS_PER_BAR)));
  const held = Math.max(0, 1 - 8 * percentile(least, 50));
  const total = (from: number, to: number) => {
    const score = [0, 0, 0, 0];
    let bars = 0;
    for (let g = from; g + BEATS_PER_BAR <= to; g += BEATS_PER_BAR, bars++) {
      const of = (xs: number[]) => xs.slice(g, g + BEATS_PER_BAR);
      // How far each beat stands over the bar's mean, against `scale`.
      const over = (v: number[], scale: number, weight: number) => {
        const m = mean(v);
        v.forEach((x, j) => (score[mod(num[g + j])] += weight * Math.max(-1, Math.min(1, (x - m) / Math.max(1e-9, scale)))));
      };
      const [kick, snare, accent, chord] = [of(cues.kick), of(cues.snare), of(cues.accent), of(cues.chord)];
      over(kick, Math.max(...kick), 1);
      over(accent, Math.max(...accent), 0.5);
      // A snare on both two and four, over both one and three, says one or
      // three (not which); a snare on a loud first beat says nothing.
      const pair = (a: number) => (Math.min(snare[a], snare[a + 2]) - Math.max(snare[1 - a], snare[3 - a])) / Math.max(1e-9, ...snare);
      for (let j = 0; j < BEATS_PER_BAR; j++) score[mod(num[g + j])] += Math.max(0, pair(1 - (j % 2)));
      over(chord, 0.5, 1.5 * held);
    }
    return score.map((x) => (bars ? x / bars : 0));
  };
  const score = total(0, n);
  // The parts vote together: sure of themselves by how much the sound changes at them.
  if (parts > 0) {
    const weight = 2 * Math.min(1, parts / (3 * SECTION_CHANGE_DB)) / parts;
    cues.part.forEach((v, i) => v && (score[mod(num[i])] += v * weight));
  }
  const winner = (xs: number[]) => xs.indexOf(Math.max(...xs));
  let best = winner(score);
  const home = mod(num[0] ?? 0);
  if (score[best] - score[home] < 0.2) best = home;
  const lead = score[best] - Math.max(...score.filter((_, ph) => ph !== best));
  const eighth = Math.max(2 * BEATS_PER_BAR, Math.ceil(n / 8 / BEATS_PER_BAR) * BEATS_PER_BAR);
  let agree = 0, heard = 0;
  for (let a = 0; a + eighth <= n; a += eighth) {
    const x = total(a, a + eighth);
    heard++;
    if (winner(x) === best) agree++;
  }
  return { phase: best, sure: clamp01(lead / 0.5) * (heard ? agree / heard : 0) };
}

/** The span [a, b) of beats left once leading and trailing beats with next
 * to no onset are dropped (the tracker's own trim also drops a quiet
 * intro's beats, which a song's parts need). */
function trimSilent(frames: number[], accent: (f: number) => number): [number, number] {
  if (frames.length < 3) return [0, frames.length];
  const rms = Math.sqrt(mean(frames.map((f) => accent(f) ** 2)));
  let a = 0;
  let b = frames.length;
  while (a < b && accent(frames[a]) < 0.1 * rms) a++;
  while (b > a && accent(frames[b - 1]) < 0.1 * rms) b--;
  return [a, b];
}

/** Index of the time in `ts` nearest `t`. */
function nearest(ts: number[], t: number): number {
  let k = 0;
  for (let i = 1; i < ts.length; i++) if (Math.abs(ts[i] - t) < Math.abs(ts[k] - t)) k = i;
  return k;
}

/** The music's beat grid and parts, from mono PCM; times are seconds from
 * the PCM's start. Hints (a cue sheet's tempo, downbeat or parts) replace
 * what would be detected. */
export function musicStructure(pcm: Float32Array, rate: number, options: Partial<TempoOptions & { tightness: number }> & StructureHints = {}): MusicStructure {
  const o = { ...BEAT_DEFAULTS, ...options };
  const duration = pcm.length / rate;
  const on = onsetEnvelope(pcm, rate), { env, fps, offset } = on;
  let period = o.bpm ? (60 * fps) / o.bpm : 0;
  const onsetAt = (f: number) => peakNear(env, f);
  const frameOf = (t: number) => Math.max(0, Math.min(env.length - 1, Math.round((t - offset) * fps)));
  const envMean = mean(env);
  const envSd = Math.sqrt(mean(Array.from(env, (x) => (x - envMean) ** 2)));
  /** Does a beat land on an onset? */
  const lands = (t: number) => onsetAt(frameOf(t)) > envMean + 0.5 * envSd;
  // With the tempo and a downbeat given, the grid is given: every beat from
  // the downbeat, both ways. Otherwise the tracker places the beats.
  let times: number[];
  // Where the tracker heard the beats: the music starts and ends there,
  // though keepPhase moves a run of them onto the song's line.
  let heard: number[] | undefined;
  if (o.bpm && o.firstDownbeat !== undefined) {
    const step = 60 / o.bpm;
    const first = o.firstDownbeat - Math.floor(o.firstDownbeat / step) * step;
    times = [];
    for (let k = 0; first + k * step < duration; k++) times.push(first + k * step);
  } else {
    const tracked = hearBeats(on, { ...o, trim: false }, o.bpm);
    period = tracked.period;
    heard = tracked.frames.map((f) => f / fps + offset);
    times = keepPhase(heard, heard.map(lands));
    const moves = o.bpm ? [] : tempoParts(times, times.map(lands));
    const pulse = moves.length > 1 ? steadyPulse(env, fps, [period, (60 * fps) / mainTempo(moves, duration).bpm]) : null;
    if (pulse) {
      const step = pulse.period / fps, first = pulse.at / fps + offset, grid: number[] = [];
      for (let t = first + Math.ceil((heard[0] - first) / step - 0.5) * step; t < heard[heard.length - 1] + step / 2; t += step) grid.push(t);
      // Its beats have to land on the attacks about as well as the tracked
      // ones, which go wherever those are: 0.95 of the strength and more on
      // songs made to a click, 0.83 at most on ones whose tempo moves.
      const strength = (ts: number[]) => mean(ts.map((t) => onsetAt(frameOf(t)))), landing = (ts: number[]) => ts.filter(lands).length / ts.length;
      if (strength(grid) >= 0.85 * strength(times) || landing(grid) >= 0.92 * landing(times)) [times, heard, period] = [grid, grid, pulse.period];
    }
  }
  if (heard) {
    const [ta, tb] = trimSilent(heard.map(frameOf), onsetAt);
    times = times.slice(ta, tb);
    // An intro with nothing to beat time by (a held pad) keeps the time of
    // the beats after it: counted back from them to where the sound starts.
    if (times.length >= 4 * BEATS_PER_BAR) {
      const step = 60 / tempoOf(times.slice(0, 8 * BEATS_PER_BAR)), level = levelsDb(pcm, rate, 0.05);
      const from = 0.05 * level.findIndex((d) => d > percentile(level, 95) - 45);
      while (times[0] - step >= from) times.unshift(times[0] - step);
    }
  }
  const frames = times.map(frameOf);
  const beats = times.map((t) => Math.max(0, round4(t)));
  const n = beats.length;
  const hits = hitsOf(env, fps, offset);
  // Tempo: the share of beats that land on an onset (a pad with no attacks
  // has a tempo nobody can hear).
  const landed = beats.map(lands);
  const tempoSure = o.bpm ? 1 : n ? landed.filter(Boolean).length / n : 0;
  const tempos = o.bpm ? [] : tempoParts(beats, landed);
  const bpm = o.bpm ?? (tempos.length > 1 ? mainTempo(tempos, duration).bpm : n < 2 ? 0 : Math.round(tempoOf(beats, (60 * fps) / period) * 10) / 10);
  if (n < 2 * BEATS_PER_BAR) {
    return { bpm, beats, downbeats: beats.slice(0, 1), phrases: beats.slice(0, 1), energy: beats.map(() => 1), hits, sections: [{ start: 0, end: round4(duration), label: "verse", energy: 1 }], drop: null, drops: [], rises: [], confidence: { tempo: round2(tempoSure), bars: 0, sections: 1 } };
  }
  const beatLen = 60 / bpm;
  const ends = beats.map((t, i) => (i + 1 < n ? beats[i + 1] : Math.min(duration, t + beatLen)));
  const db = beats.map((t, i) => rmsDb(pcm, rate, t, ends[i]));
  const top = Math.max(...db);
  const energy = db.map((d) => Math.round(clamp01((d - (top - ENERGY_RANGE_DB)) / ENERGY_RANGE_DB) * 100) / 100);

  // Per beat: the spectral shape over the beat plus its loudness, the
  // power of windows half a window apart across the beat (not a frame
  // grid, nor a few spots: either misses a hat between them in some beats
  // and not others, and that pattern repeats every few beats, which reads
  // as accents). A window starting on the beat gives its bass.
  const meter = bandMeter(pcm, rate);
  const span = 2048 / rate;
  const power = beats.map((t, i) => {
    // Windows inside the beat: one reaching past its end would hear the
    // next beat's attack, and a part's first beat would leak into its last.
    const [a, b] = [t + span / 2, Math.max(t + span / 2, ends[i] - span / 2)];
    const k = Math.max(2, Math.ceil((b - a) / (span / 2)) + 1);
    const ws = Array.from({ length: k }, (_, j) => meter(a + ((b - a) * j) / (k - 1)));
    return [...ws[0].map((_, band) => mean(ws.map((w) => w[band]))), 10 ** (db[i] / 10)];
  });
  // Levels compare in dB, averaged as power and floored 60 dB under the
  // loudest, so a band that is silent somewhere (the cut-off last beat's
  // hat) moves a mean by what it lost, not by a hundred dB.
  const floor = Math.max(...power.flat().map(toDb)) - 60;
  const dbOf = (v: number[]) => v.map((x) => Math.max(floor, toDb(x)));

  // Novelty: how much the two bars after a beat differ from the two before.
  const w = 2 * BEATS_PER_BAR;
  const nov = beats.map((_, i) => (i < w || i > n - w ? 0 : distance(dbOf(meanRows(power, i, i + w)), dbOf(meanRows(power, i - w, i)))));
  const novelty = (i: number) => nov[i];
  // A downbeat given decides where bars start; else the whole song does.
  let phase: number, barSure: number;
  if (o.firstDownbeat !== undefined) [phase, barSure] = [nearest(beats, o.firstDownbeat) % BEATS_PER_BAR, 1];
  else {
    const chordAt = chromaMeter(pcm, rate);
    // Two windows in each beat, past its attack: the chord, not the drum.
    const chords = beats.map((t, i) => {
      const [a, b] = [chordAt(t + 0.4 * (ends[i] - t)), chordAt(t + 0.8 * (ends[i] - t))];
      return a.map((x, k) => x + b[k]);
    });
    const two = (i: number) => chords[i].map((x, k) => x + (chords[i + 1] ?? chords[i])[k]);
    const p = barPhase(beats.map((_, i) => i), {
      kick: frames.map((f) => peakNear(on.kick, f)),
      snare: frames.map((f) => peakNear(on.snare, f)),
      accent: frames.map(onsetAt),
      chord: beats.map((_, i) => (i < 2 ? 0 : chordChange(two(i), two(i - 2)))),
      // A song changes part on a bar line: the peaks of novelty.
      part: nov.map((v, i) => (v >= SECTION_CHANGE_DB && nov.slice(Math.max(0, i - 2), i + 3).every((u) => u <= v) ? v : 0)),
    });
    [phase, barSure] = [p.phase, p.sure];
  }
  const barStarts: number[] = [];
  for (let i = phase; i < n; i += BEATS_PER_BAR) barStarts.push(i);
  const barOf = (i: number) => (i - phase) / BEATS_PER_BAR;
  const phraseOf = (i: number) => ((Math.round(barOf(i)) % BARS_PER_PHRASE) + BARS_PER_PHRASE) % BARS_PER_PHRASE;

  // Sections: bar lines where the two bars on either side differ most.
  // A two-bar average can peak a bar early during a build. Locate the
  // boundary with adjacent bars, retaining the longer window as evidence.
  const localNovelty = (i: number) => i < BEATS_PER_BAR || i + BEATS_PER_BAR > n ? 0
    : distance(dbOf(meanRows(power, i, i + BEATS_PER_BAR)), dbOf(meanRows(power, i - BEATS_PER_BAR, i)));
  // Given parts mark the cuts (their nearest beats, for phrases and rises).
  const cues = (o.cues ?? []).filter((c) => c.at > 0.05 && c.at < duration - 0.05).sort((a, b) => a.at - b.at);
  const cuts: number[] = [];
  if (cues.length) cuts.push(...cues.map((c) => nearest(beats, c.at)));
  else {
    const candidates = barStarts.map((i) => ({ i, nov: localNovelty(i) }))
      .filter((c) => c.nov >= SECTION_CHANGE_DB && novelty(c.i) >= SECTION_CHANGE_DB);
    for (const c of [...candidates].sort((a, b) => b.nov - a.nov)) {
      if (cuts.every((j) => Math.abs(j - c.i) >= 2 * BEATS_PER_BAR)) cuts.push(c.i);
    }
    cuts.sort((a, b) => a - b);
  }
  const sectionSure = cues.length || !cuts.length ? 1 : mean(cuts.map((i) => clamp01(0.5 + (localNovelty(i) - SECTION_CHANGE_DB) / (2 * SECTION_CHANGE_DB))));

  // Phrases start where the sections change (or else on the first bar).
  const phraseVotes = [0, 0, 0, 0];
  for (const i of cuts) phraseVotes[phraseOf(i)] += cues.length ? 1 : novelty(i);
  let pp = 0;
  for (let k = 1; k < BARS_PER_PHRASE; k++) if (phraseVotes[k] > phraseVotes[pp]) pp = k;
  const phrases = barStarts.filter((i) => phraseOf(i) === pp).map((i) => beats[i]);

  // A quieter timbral variation can matter on a phrase line even without
  // a large level jump. Require both scales to change, away from strong cuts.
  if (!cues.length) {
    for (const i of barStarts) {
      if (phraseOf(i) === pp && novelty(i) >= SECTION_CHANGE_DB / 3
        && localNovelty(i) >= 2 && cuts.every(j => Math.abs(j - i) >= w)) cuts.push(i);
    }
    cuts.sort((a, b) => a - b);
  }

  // Name the sections by loudness (given parts keep their names).
  const bounds = [0, ...cuts, n];
  const parts = bounds.slice(0, -1).map((a, k) => {
    const b = bounds[k + 1];
    const e = mean(energy.slice(a, b));
    const head = mean(db.slice(a, Math.min(b, a + w)));
    const tail = mean(db.slice(Math.max(a, b - w), b));
    return { a, b, e, rising: tail - head >= SECTION_CHANGE_DB };
  });
  const loudest = Math.max(...parts.map((s) => s.e));
  const high = parts.map((s) => s.e >= loudest - 0.15);
  // How much louder the two bars after a cut are than the two before.
  const riseAt = (i: number) => mean(db.slice(i, i + w)) - mean(db.slice(Math.max(0, i - w), i));
  // A drop is a loud part the music rises into, and the loud parts that
  // follow straight on from it. Loud alone is not one: a song at one level
  // all through had every part named a drop beside an empty list of drops
  // (ADR-159). One that opens loud and falls away next opens on its drop.
  const dropped: boolean[] = [];
  parts.forEach((s, k) => dropped.push(high[k] && (k ? dropped[k - 1] || riseAt(s.a) >= SECTION_CHANGE_DB : high[1] === false)));
  const label = (k: number): SectionLabel => {
    if (cues.length) return k ? cues[k - 1].label : (o.cues ?? []).find((c) => c.at <= 0.05)?.label ?? "intro";
    if (parts.length === 1) return "verse";
    if (dropped[k]) return "drop";
    if (high[k]) return "verse";
    const beforeDrop = k + 1 < parts.length && dropped[k + 1];
    if (beforeDrop && parts[k].rising) return "build";
    if (k === 0) return "intro";
    if (k === parts.length - 1 && parts[k].e < parts[k - 1].e) return "outro";
    if (high[k - 1]) return "breakdown";
    return beforeDrop ? "build" : "verse";
  };
  const sections: MusicSection[] = parts.map((s, k) => ({
    start: k === 0 ? 0 : cues.length ? round4(cues[k - 1].at) : beats[s.a],
    end: k === parts.length - 1 ? round4(duration) : cues.length ? round4(cues[k].at) : beats[s.b],
    label: label(k),
    energy: Math.round(s.e * 100) / 100,
  }));

  // The drops: every rise across a cut into a loud section (a drop given in
  // the cues counts however much it rises); the biggest is the drop.
  const drops: number[] = [];
  const rises: number[] = [];
  let drop: number | null = null;
  let rise = cues.length ? -Infinity : SECTION_CHANGE_DB;
  cuts.forEach((i, k) => {
    if (sections[k + 1].label !== "drop" || (cues.length && sections[k].label === "drop")) return;
    const r = riseAt(i);
    if (cues.length || r >= SECTION_CHANGE_DB) {
      drops.push(sections[k + 1].start);
      rises.push(Math.round(r * 10) / 10);
    }
    if (r >= rise) [drop, rise] = [sections[k + 1].start, r];
  });
  return { bpm, beats, downbeats: barStarts.map((i) => beats[i]), phrases, energy, hits, sections, drop, drops, rises, ...(tempos.length > 1 ? { tempo_changes: tempos } : {}), confidence: { tempo: round2(tempoSure), bars: round2(barSure), sections: round2(sectionSure) } };
}
