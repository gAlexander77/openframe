// The sound under an audio visualizer, measured once for a whole stretch of
// the timeline (ADR-171): each frame's spectrum in fine log bands, and the
// loudness every 10 ms. What a visualizer shows at a frame is then read from
// these numbers alone, never from the frame drawn before it, so scrubbing
// backward, a still and the export all draw the same picture.

import { Fft } from "../music/dsp";

/** Fine bands a spectrum is kept in, evenly spaced in pitch. */
export const FINE_BANDS = 128;
/** The range people hear music and voices in: under 40 Hz is rumble, over
 * 16 kHz most files hold nothing. */
export const F_LOW = 40, F_HIGH = 16000;
export const bandEdge = (i: number) => F_LOW * (F_HIGH / F_LOW) ** (i / FINE_BANDS);

/** Two window lengths: 43 ms follows a hi-hat, but its 23 Hz bins cannot
 * tell bass notes apart, so under SPLIT_HZ a 171 ms window (the sound at an
 * eighth of the rate) reads them instead. */
const HIGH = 2048, LOW = 1024, DECIMATE = 8, SPLIT_HZ = 300;
/** Samples of sound before a frame's end that its spectrum reads. */
export const LOOKBACK = (LOW + 1) * DECIMATE;
/** Sound is measured in pieces that start on a multiple of this many
 * samples, so where a piece starts changes nothing. */
export const GRID = DECIMATE;

/** Music falls 4.5 dB an octave from 100 Hz to 4 kHz (docs/research/Music
 * generation 2026-10-19.md), which is 1.5 a band this wide; 3 lifts the
 * highs enough to be seen moving. */
const TILT_DB = 3;
/** What the height shows, from nothing to full: twice what the sound moves
 * by, within these, dB. A loud modern song moves by 10 dB, a voice by 30:
 * one range for both left the song's bars standing near the top. */
const RANGE_DB = [12, 40];
/** Bands quieter than the loudest are lifted half of what they lack, up to
 * this, dB: the shape of the sound stays, and every part of it moves. */
const LIFT_DB = 12;
/** Over 1, the bars between the loud ones stand lower. */
const CONTRAST = 1.6;
/** A sound quieter than this is not blown up to fill the height. */
const QUIET_DB = -52;
/** Loudness readings a second. */
export const LOUD_RATE = 100;
/** Seconds from a waveform's middle to its end. */
const WAVE_SECONDS = 1.6;
/** dB under the top at which a waveform is a tenth as tall: from the sound
 * too, up to 20, its true shape. */
const WAVE_DB = [8, 20];
/** Hundredths of a dB: silence, and what is not measured yet. */
export const FLOOR = -12000;

export interface SoundAnalysis {
  /** The first timeline frame measured, how many, and their rate. */
  from: number;
  frames: number;
  fps: number;
  /** FINE_BANDS per frame, tilted, in hundredths of a dB. */
  bands: Int16Array;
  /** The level that fills the height, dB: only the loudest frames reach it. */
  top: number;
  /** The fine bands that fill the width, [low, high): where the sound is. */
  low: number;
  high: number;
  /** dB from nothing to the full height, and added to each fine band. */
  range: number;
  lift: Float32Array;
  /** LOUD_RATE a second from frame `from`, hundredths of a dB, and its top. */
  loud: Int16Array;
  loudTop: number;
  loudRange: number;
}

/** Rises over three quarters of the window and falls over the last one: a
 * window that ends with its frame reads a hit in that frame at once. */
const windowOf = (n: number) => Float64Array.from({ length: n }, (_, i) => {
  const x = (i + 0.5) / n;
  return Math.sin((Math.PI / 2) * (x < 0.75 ? x / 0.75 : (1 - x) / 0.25)) ** 2;
});

/** For each band from `a` to `b`, the FFT bins it takes, by turns with
 * their weights. */
function binWeights(n: number, rate: number, a: number, b: number) {
  const hz = rate / n;
  return Array.from({ length: b - a }, (_, k) => {
    const lo = bandEdge(a + k) / hz, hi = bandEdge(a + k + 1) / hz;
    const steps = Math.max(4, Math.ceil((hi - lo) * 4));
    const w = new Map<number, number>();
    for (let s = 0; s < steps; s++) {
      const x = lo + ((s + 0.5) / steps) * (hi - lo), i = Math.floor(x), t = x - i;
      for (const [bin, v] of [[i, 1 - t], [i + 1, t]]) if (bin <= n / 2) w.set(bin, (w.get(bin) ?? 0) + (v * (hi - lo)) / steps);
    }
    return Float64Array.from([...w].flat());
  });
}

/** Every eighth sample, over a triangle 16 long: what would fold back onto
 * the bass is 50 dB down. */
function slowed(x: Float32Array): Float32Array {
  const out = new Float32Array(Math.floor(x.length / DECIMATE));
  for (let i = 1; i < out.length; i++) {
    let s = 0;
    for (let k = 1 - DECIMATE; k < DECIMATE; k++) s += x[i * DECIMATE + k] * (DECIMATE - Math.abs(k));
    out[i] = s / (DECIMATE * DECIMATE);
  }
  return out;
}

/** Measures frames from stereo sound at one sample rate. */
function spectrumMeter(rate: number) {
  const split = Array.from({ length: FINE_BANDS }, (_, i) => bandEdge(i + 1)).findIndex((f) => f > SPLIT_HZ);
  const parts = [
    { n: LOW, step: DECIMATE, first: 0, win: windowOf(LOW), bins: binWeights(LOW, rate / DECIMATE, 0, split) },
    { n: HIGH, step: 1, first: split, win: windowOf(HIGH), bins: binWeights(HIGH, rate, split, FINE_BANDS) },
  ].map((p) => ({ ...p, scale: 1 / (2 * p.n * p.win.reduce((s, w) => s + w * w, 0)), fft: new Fft(p.n), re: new Float64Array(p.n), im: new Float64Array(p.n) }));
  const tilt = Float64Array.from({ length: FINE_BANDS }, (_, i) => TILT_DB * Math.log2(Math.sqrt(bandEdge(i) * bandEdge(i + 1)) / 1000));
  /** For a piece of sound, which measures the spectrum up to its sample
   * `end` (at least LOOKBACK) into `out` at `at`. */
  return (left: Float32Array, right: Float32Array) => {
    const sound = [[slowed(left), slowed(right)], [left, right]];
    return (end: number, out: Int16Array, at: number) => parts.forEach(({ n, step, first, win, bins, scale, fft, re, im }, j) => {
      // Left and right in one transform: |Z(k)|² + |Z(-k)|² is twice their
      // powers' sum, so sound out of phase between them still shows.
      const [l, r] = sound[j], from = Math.floor(end / step) - n;
      for (let i = 0; i < n; i++) {
        re[i] = win[i] * l[from + i];
        im[i] = win[i] * r[from + i];
      }
      fft.run(re, im);
      bins.forEach((w, b) => {
        let e = 0;
        for (let i = 0; i < w.length; i += 2) {
          const k = w[i], m = (n - k) % n;
          e += w[i + 1] * (re[k] * re[k] + im[k] * im[k] + re[m] * re[m] + im[m] * im[m]);
        }
        out[at + first + b] = Math.max(FLOOR, Math.round(100 * (10 * Math.log10(e * scale + 1e-12) + tilt[first + b])));
      });
    });
  };
}

/** The mean level of samples [a, b) of both channels, hundredths of a dB. */
function loudness(left: Float32Array, right: Float32Array, a: number, b: number): number {
  let e = 0;
  for (let i = a; i < b; i++) e += left[i] ** 2 + right[i] ** 2;
  return Math.max(FLOOR, Math.round(1000 * Math.log10(e / (2 * (b - a)) + 1e-12)));
}

let meter: { rate: number; of: ReturnType<typeof spectrumMeter> } | undefined;

/**
 * One piece of sound measured: a spectrum up to each of `ends`, and its
 * loudness from start to end. Its first LOOKBACK samples are the sound
 * before it, and samples are counted after those.
 */
export function measurePiece(left: Float32Array, right: Float32Array, ends: number[], rate: number): { bands: Int16Array; loud: Int16Array } {
  if (meter?.rate !== rate) meter = { rate, of: spectrumMeter(rate) };
  const read = meter.of(left, right), step = rate / LOUD_RATE;
  const bands = new Int16Array(ends.length * FINE_BANDS), loud = new Int16Array(Math.floor((left.length - LOOKBACK) / step));
  ends.forEach((end, i) => read(LOOKBACK + end, bands, i * FINE_BANDS));
  for (let j = 0; j < loud.length; j++) loud[j] = loudness(left, right, LOOKBACK + j * step, LOOKBACK + (j + 1) * step);
  return { bands, loud };
}

/** The value `share` of the way up a list, hundredths of a dB to dB; sound
 * that is not there (digital silence) does not count. */
function percentile(values: ArrayLike<number>, share: number): number {
  const heard = Int16Array.from(values).filter((v) => v > -9000).sort();
  return (heard[Math.floor(share * (heard.length - 1))] ?? FLOOR) / 100;
}

/** Frames looked at to scale a stretch. The viewer scales again at every
 * part measured, on the main thread: 2000 of them took 177 ms. */
const SAMPLES = 500;
/** Seconds a bar stands near its last peak, so the scale is made from the
 * highest of these: a steady hiss, read frame by frame, looks livelier than
 * its bars and left them standing at the top. */
const HOLD_SECONDS = 0.2;
/** A band this far under the top at its loudest is left out at the ends. */
const HEARD_DB = 26;
/** At least four octaves are shown, so a single note is still one bar. */
const MIN_WIDTH = 64;

/** What fills the height and the width, from the whole stretch. The height
 * is its loudest moments, so a quiet song moves as much as a loud one, and
 * a quiet part of a song stays smaller than its loud part. The width is
 * where it has sound: a voice has none under 90 Hz, and without this the
 * middle of its bars stood still. */
export function finishAnalysis(a: Pick<SoundAnalysis, "from" | "frames" | "fps" | "bands" | "loud">): SoundAnalysis {
  const peaks: number[] = [], by: number[][] = Array.from({ length: FINE_BANDS }, () => []);
  const every = Math.max(1, a.frames / SAMPLES), hold = Math.round(HOLD_SECONDS * a.fps);
  for (let x = 0; x < a.frames; x += every) {
    const at = Math.floor(x);
    let top = FLOOR;
    for (let i = 0; i < FINE_BANDS; i++) {
      let v = FLOOR;
      for (let k = Math.max(0, at - hold); k <= at; k++) v = Math.max(v, a.bands[k * FINE_BANDS + i]);
      by[i].push(v);
      if (v > top) top = v;
    }
    peaks.push(top);
  }
  const top = percentile(peaks, 0.95);
  const tops = by.map((v) => percentile(v, 0.95)), heard = tops.map((v) => v > top - HEARD_DB);
  // How far the bands move in the louder half, not between a quiet intro
  // and the song: that stood every bar near the top once it began.
  const loudHalf = 100 * percentile(peaks, 0.5);
  const moves = by.flatMap((v, i) => (heard[i] ? [tops[i] - percentile(v.filter((_, k) => peaks[k] >= loudHalf), 0.3)] : [])).sort((x, y) => x - y);
  const range = Math.max(RANGE_DB[0], Math.min(RANGE_DB[1], 2 * (moves[moves.length >> 1] ?? 0)));
  const lift = Float32Array.from(tops, (v, i) => {
    const near = tops.slice(Math.max(0, i - 6), i + 7);
    return Math.max(0, Math.min(LIFT_DB, (top - near.reduce((s, x) => s + x, 0) / near.length) / 2, (top - v) / 2));
  });
  let low = Math.max(0, heard.indexOf(true)), high = heard.lastIndexOf(true) + 1 || FINE_BANDS;
  const more = Math.max(0, MIN_WIDTH - (high - low));
  low = Math.max(0, Math.min(FINE_BANDS - MIN_WIDTH, low - Math.floor(more / 2)));
  high = Math.max(high, low + MIN_WIDTH);
  const loudTop = percentile(a.loud, 0.98);
  const loudRange = Math.max(WAVE_DB[0], Math.min(WAVE_DB[1], 1.6 * (loudTop - percentile(a.loud, 0.4))));
  return { ...a, top, low, high, range, lift, loudTop, loudRange };
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/**
 * `n` levels, 0..1, at timeline frame `f`: the spectrum from its lowest band
 * to its highest, or the waveform from now back in time. A level is the
 * highest its band stood lately, less what it has fallen since (slowly at
 * first, as a thrown ball), so it depends on the sound before the frame and
 * not on what was drawn before it.
 */
export function levelsAt(a: SoundAnalysis | null, f: number, n: number, o: { fall: number; waveform?: boolean }): Float32Array {
  const out = new Float32Array(n);
  if (!a) return out;
  const now = f - a.from;
  // A waveform moves by itself: holding its peaks would smear them along it.
  const back = o.waveform ? 0 : Math.ceil(o.fall * a.fps), width = a.high - a.low;
  const top = Math.max(QUIET_DB, a.top), loudTop = Math.max(QUIET_DB, a.loudTop);
  for (let k = 0; k <= back; k++) {
    const at = now - k;
    if (at < 0 || at >= a.frames) continue;
    const drop = (k / (o.fall * a.fps)) ** 2;
    for (let i = 0; i < n; i++) {
      let v = FLOOR;
      if (o.waveform) {
        // The loudest reading in this bar's slice of the past.
        const end = ((at + 1) / a.fps) * LOUD_RATE, slice = (WAVE_SECONDS * LOUD_RATE) / n;
        const hi = Math.floor(end - i * slice), lo = Math.min(hi - 1, Math.floor(end - (i + 1) * slice));
        for (let j = Math.max(0, lo); j < hi; j++) v = Math.max(v, a.loud[j] ?? FLOOR);
        out[i] = clamp01(10 ** ((v / 100 - loudTop) / a.loudRange));
      } else {
        const lo = a.low + Math.floor((i * width) / n), hi = Math.max(lo + 1, a.low + Math.floor(((i + 1) * width) / n));
        for (let j = lo; j < hi; j++) v = Math.max(v, a.bands[at * FINE_BANDS + j] + 100 * a.lift[j]);
        out[i] = Math.max(out[i], clamp01(1 + (v / 100 - top) / a.range) ** CONTRAST - drop);
      }
    }
  }
  return out;
}
