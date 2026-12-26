// The voice alone, out of any noise (CapCut's Isolate voice, Premiere's
// Enhance Speech, Resolve's Voice Isolation): the signal side of
// DeepFilterNet3 (Schröter et al., 2023; MIT or Apache-2.0), written from its
// papers and its libDF. The network itself runs in engine/denoise.worker.ts;
// this file makes what it reads (loudness in 32 bands, the lowest 96 bins)
// and does what it answers: a gain per band, and for the lowest 4.8 kHz a
// short complex filter over time that also rebuilds the voice's harmonics.
//
// Stereo is heard as its sum and its difference, each cleaned on its own.
// The result is on the same samples as what came in: the transform's half
// window and the network's look ahead are both taken out.

import { fft } from "./beats";

/** The model's own rate; other sounds are resampled to it. */
export const VOICE_RATE = 48000;

const N = 960, HOP = N / 2, BINS = HOP + 1;
/** Bins in each of the network's 32 loudness bands. */
const BANDS = [2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 2, 5, 5, 7, 7, 8, 10, 12, 13, 15, 18, 20, 24, 28, 31, 37, 42, 50, 56, 67];
/** Bins filtered over time, by five frames: two before to two after. */
const LOW = 96, ORDER = 5, AHEAD = 2;

/** The Vorbis window: squared, it overlap-adds to one at half a window. */
const WINDOW = Float64Array.from({ length: N }, (_, i) => Math.sin((Math.PI / 2) * Math.sin((Math.PI * (i + 0.5)) / N) ** 2));

// 960 = 15 x 64: fifteen transforms of 64, joined by one of 15.
const COS = Float64Array.from({ length: N }, (_, i) => Math.cos((2 * Math.PI * i) / N));
const SIN = Float64Array.from({ length: N }, (_, i) => -Math.sin((2 * Math.PI * i) / N));
const partRe = Array.from({ length: 15 }, () => new Float64Array(64));
const partIm = Array.from({ length: 15 }, () => new Float64Array(64));

/** The 960-point transform of `re` + i `im`, in place. */
export function fft960(re: Float64Array, im: Float64Array) {
  for (let r = 0; r < 15; r++) {
    const pr = partRe[r], pi = partIm[r];
    for (let m = 0; m < 64; m++) (pr[m] = re[15 * m + r]), (pi[m] = im[15 * m + r]);
    fft(pr, pi);
  }
  for (let k = 0; k < N; k++) {
    let a = 0, b = 0;
    for (let r = 0, t = 0; r < 15; r++, t = (t + k) % N) {
      const x = partRe[r][k & 63], y = partIm[r][k & 63];
      a += x * COS[t] - y * SIN[t];
      b += x * SIN[t] + y * COS[t];
    }
    re[k] = a;
    im[k] = b;
  }
}

/** What the network answers for `frames` frames. */
export interface VoiceAnswer {
  /** [frame][band]: the gain. */
  mask: Float32Array;
  /** [tap][frame][bin][re, im]: the low bins' filter. */
  filter: Float32Array;
}
/** The network: [frame][band] loudness, and [re, im][frame][bin] low bins. */
export type VoiceNet = (loudness: Float32Array, low: Float32Array, frames: number) => Promise<VoiceAnswer>;

/**
 * The voice in one or two channels at VOICE_RATE, sample for sample. The
 * network starts afresh, so its first seconds are its worst.
 */
export async function voiceOf(channels: Float32Array[], net: VoiceNet): Promise<Float32Array[]> {
  const [l, r] = channels;
  // A voice in the middle is whole in the sum of the sides and one wired
  // backward in their difference, however loud the noise in the other is.
  const parts = r ? [l.map((v, i) => (v + r[i]) / 2), l.map((v, i) => (v - r[i]) / 2)] : [l];
  // Two equal sides are one.
  if (r && !parts[1].some((v) => v)) parts.pop();
  const [a, b = a] = parts;
  // Half a window of silence in front, so the first sample is in two windows.
  const T = Math.ceil(a.length / HOP) + 1;
  // Two real channels are one complex signal, and come apart again; one is
  // both halves of it.
  const spec = Array.from({ length: 4 }, () => new Float32Array(T * BINS));
  for (let t = 0; t < T; t++) into(a, b, t, spec);
  const answers: VoiceAnswer[] = [];
  for (let c = 0; c < parts.length; c++) answers.push(await net(...heard(spec[2 * c], spec[2 * c + 1], T), T));

  const out = parts.map(() => new Float32Array(a.length));
  const yr = new Float64Array(BINS * 2), yi = new Float64Array(BINS * 2);
  for (let t = 0; t < T; t++) {
    answers.forEach(({ mask, filter }, c) => answered(spec[2 * c], spec[2 * c + 1], mask, filter, t, T, yr, yi, c * BINS));
    back(yr, yi, t, out);
  }
  if (!r) return out;
  const [sum, difference] = out;
  return difference ? [sum.map((v, i) => v + difference[i]), sum.map((v, i) => v - difference[i])] : [sum, sum.slice()];
}

const re = new Float64Array(N), im = new Float64Array(N);

/** Frame `t` of two channels, as spectra: [re, im] of `a`, then of `b`. */
function into(a: Float32Array, b: Float32Array, t: number, [ar, ai, br, bi]: Float32Array[]) {
  const at = (t - 1) * HOP;
  re.fill(0);
  im.fill(0);
  for (let i = Math.max(0, -at), end = Math.min(N, a.length - at); i < end; i++) {
    re[i] = (a[at + i] * WINDOW[i]) / N;
    im[i] = (b[at + i] * WINDOW[i]) / N;
  }
  fft960(re, im);
  for (let k = 0, o = t * BINS; k < BINS; k++, o++) {
    const j = k ? N - k : 0;
    ar[o] = (re[k] + re[j]) / 2;
    ai[o] = (im[k] - im[j]) / 2;
    br[o] = (im[k] + im[j]) / 2;
    bi[o] = (re[j] - re[k]) / 2;
  }
}

/** The way back, both channels at once: the inverse is the transform of the
 * conjugate, whose real part is the first channel, and minus the rest the second. */
function back(yr: Float64Array, yi: Float64Array, t: number, [a, b]: Float32Array[]) {
  yi[0] = yi[HOP] = yi[BINS] = yi[BINS + HOP] = 0;
  for (let k = 0; k < BINS; k++) {
    const j = k ? N - k : 0, r1 = yr[k], i1 = yi[k], r2 = yr[BINS + k], i2 = yi[BINS + k];
    re[j] = r1 + i2;
    im[j] = i1 - r2;
    re[k] = r1 - i2;
    im[k] = -i1 - r2;
  }
  fft960(re, im);
  const at = (t - 1) * HOP;
  for (let i = Math.max(0, -at), end = Math.min(N, a.length - at); i < end; i++) {
    a[at + i] += re[i] * WINDOW[i];
    if (b) b[at + i] -= im[i] * WINDOW[i];
  }
}
/** Frame `t` of one channel as the network answered it, into y[to...]. */
function answered(xr: Float32Array, xi: Float32Array, mask: Float32Array, filter: Float32Array, t: number, T: number, yr: Float64Array, yi: Float64Array, to: number) {
  const at = t * BINS;
  for (let band = 0, k = 0; band < BANDS.length; band++) {
    const g = mask[t * BANDS.length + band];
    for (const end = k + BANDS[band]; k < end; k++) {
      yr[to + k] = xr[at + k] * g;
      yi[to + k] = xi[at + k] * g;
    }
  }
  yr.fill(0, to, to + LOW);
  yi.fill(0, to, to + LOW);
  for (let tap = 0; tap < ORDER; tap++) {
    const f = t + tap - (ORDER - 1 - AHEAD);
    if (f < 0 || f >= T) continue;
    for (let k = 0, x = f * BINS, o = (tap * T + t) * LOW * 2; k < LOW; k++, x++, o += 2) {
      yr[to + k] += xr[x] * filter[o] - xi[x] * filter[o + 1];
      yi[to + k] += xr[x] * filter[o + 1] + xi[x] * filter[o];
    }
  }
}

/** What the network reads: each band's loudness against its running mean,
 * and the low bins against their running size (a second's memory). */
function heard(re: Float32Array, im: Float32Array, T: number): [Float32Array, Float32Array] {
  const B = BANDS.length, loudness = new Float32Array(T * B), low = new Float32Array(2 * T * LOW);
  const mean = Float64Array.from(BANDS, (_, i) => -60 - (30 * i) / (B - 1));
  const size = Float64Array.from({ length: LOW }, (_, i) => 1e-3 - (9e-4 * i) / (LOW - 1));
  for (let t = 0; t < T; t++) {
    const at = t * BINS;
    for (let band = 0, k = 0; band < B; band++) {
      let e = 0;
      for (const end = k + BANDS[band]; k < end; k++) e += re[at + k] ** 2 + im[at + k] ** 2;
      const db = 10 * Math.log10(e / BANDS[band] + 1e-10);
      mean[band] = db * 0.01 + mean[band] * 0.99;
      loudness[t * B + band] = (db - mean[band]) / 40;
    }
    for (let k = 0; k < LOW; k++) {
      size[k] = Math.sqrt(re[at + k] ** 2 + im[at + k] ** 2) * 0.01 + size[k] * 0.99;
      const s = Math.sqrt(size[k]);
      low[t * LOW + k] = re[at + k] / s;
      low[(T + t) * LOW + k] = im[at + k] / s;
    }
  }
  return [loudness, low];
}

/** Zero crossings on each side of the resampler's sinc, and its Kaiser window. */
const REACH = 24, BETA = 9;
const bessel = (x: number) => {
  let s = 1, t = 1;
  for (let k = 1; t > s * 1e-12; k++) s += t *= (x / (2 * k)) ** 2;
  return s;
};
const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

/**
 * Samples [a, b) at the rate `to` of a sound at the rate `from` whose samples
 * from number `first` are `x`: a windowed sinc with no delay, so sample n
 * stands for the moment n / to. What `x` does not hold counts as silence.
 */
export function resample(x: Float32Array, from: number, to: number, first: number, a: number, b: number): Float32Array {
  const out = new Float32Array(b - a);
  if (from === to) {
    const s = Math.max(a, first), e = Math.min(b, first + x.length);
    if (e > s) out.set(x.subarray(s - first, e - first), s - a);
    return out;
  }
  // The places between samples repeat: 160 of them from 44.1 kHz to 48.
  const phases = to / gcd(from, to), up = from / gcd(from, to);
  const cut = Math.min(1, to / from) * 0.97, reach = Math.ceil(REACH / cut), top = bessel(BETA);
  const taps = Array.from({ length: Math.min(phases, b - a) }, (_, p) => {
    const phase = ((a + p) * up) % phases;
    return Float64Array.from({ length: 2 * reach }, (_, i) => {
      const d = i - reach + 1 - phase / phases, w = d / reach;
      return Math.abs(w) >= 1 ? 0 : cut * (d ? Math.sin(Math.PI * d * cut) / (Math.PI * d * cut) : 1) * (bessel(BETA * Math.sqrt(1 - w * w)) / top);
    });
  });
  for (let n = 0; n < b - a; n++) {
    const h = taps[n % phases], at = Math.floor(((a + n) * up) / phases) - reach + 1 - first;
    let v = 0;
    for (let i = Math.max(0, -at), end = Math.min(h.length, x.length - at); i < end; i++) v += x[at + i] * h[i];
    out[n] = v;
  }
  return out;
}

/** Seconds worked on at once, and around them what the network hears but
 * does not answer for: its memory starts empty in every block (ADR-184). */
const BLOCK = 20, BEFORE = 4, AFTER = 0.25;
/** Neighboring blocks fade into each other over this many seconds. */
const JOIN = 0.02;

/**
 * A clip's sound with `strength` of the background taken out, or of the
 * voice, in pieces, so a long clip is never whole in memory: push its `total`
 * samples in order, and get back what is finished. The last push returns the
 * rest.
 */
export class VoiceCleaner {
  /** The sound still needed, from sample number `start`. */
  private held: Float32Array[] = [];
  private start = 0;
  /** Samples given back, and what the last block says of the next ones. */
  private done = 0;
  private tail: Float32Array[] | null = null;
  /** Energy so far, of the sound and of the voice found in it. */
  private all = 0;
  private spoken = 0;

  /** The part of the sound so far that is voice, 0 to 1. */
  get share() {
    return this.all ? this.spoken / this.all : 0;
  }

  constructor(private readonly rate: number, private readonly total: number, private readonly remove: "background" | "voice", private readonly strength: number, private readonly net: VoiceNet) {}

  async push(channels: Float32Array[]): Promise<Float32Array[]> {
    this.held = channels.map((c, i) => (this.held[i] ? joined([this.held[i], c]) : c));
    const { rate, total } = this, span = (seconds: number) => Math.round(seconds * rate);
    const pieces: Float32Array[][] = [];
    while (this.done < total) {
      const a = this.done, b = Math.min(total, a + span(BLOCK)), end = Math.min(total, b + span(JOIN)), to = Math.min(total, end + span(AFTER));
      if (this.start + this.held[0].length < to) break;
      const from = Math.max(0, a - span(BEFORE)), at48 = Math.ceil((from * VOICE_RATE) / rate), to48 = Math.ceil((to * VOICE_RATE) / rate);
      const voice = await voiceOf(this.held.map((x) => resample(x, rate, VOICE_RATE, this.start, at48, to48)), this.net);
      const out = voice.map((v, c) => {
        const x = this.held[c].subarray(a - this.start), tail = this.tail?.[c];
        const y = resample(v, VOICE_RATE, rate, at48, a, end);
        for (let i = 0; i < y.length; i++) {
          this.all += x[i] ** 2;
          this.spoken += y[i] ** 2;
          y[i] = x[i] - this.strength * (this.remove === "voice" ? y[i] : x[i] - y[i]);
        }
        if (tail) for (let i = 0; i < tail.length; i++) y[i] = tail[i] + ((i + 0.5) / tail.length) * (y[i] - tail[i]);
        return y;
      });
      pieces.push(out.map((y) => y.subarray(0, b - a)));
      this.tail = end > b ? out.map((y) => y.slice(b - a)) : null;
      this.done = b;
      const keep = Math.max(this.start, b - span(BEFORE));
      this.held = this.held.map((x) => x.slice(keep - this.start));
      this.start = keep;
    }
    return channels.map((_, c) => joined(pieces.map((p) => p[c])));
  }
}

function joined(parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) out.set(p, at), (at += p.length);
  return out;
}