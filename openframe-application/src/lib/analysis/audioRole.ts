// What a new sound is, speech or music, from how it sounds in its first
// minute (ADR-165). Three things tell them apart:
//
// - gaps: speech falls away between syllables and words. The share of 20 ms
//   slices under half the level of the second around them (Scheirer and
//   Slaney's low-energy frames, 1997), and how far a second falls below its
//   loudest moment. Heard above 200 Hz, so a hum under a voice hides nothing.
// - pulse: music's attacks come back after one beat, two and four.
// - tones: notes hold their pitch, a voice glides. How clearly the five
//   steadiest lines of the spectrum stand out over 2.4 s (continuous
//   frequency activation, Seyerlehner et al. 2007).
//
// Rain, wind and a room have none of them, and stay unset.

import { filter, biquad } from "../music/dsp";
import { estimateTempo, fft, onsetEnvelope } from "./beats";
import { levelsDb, percentile } from "./silence";

export interface AudioRoleGuess {
  role?: "dialog" | "music";
  reason: string;
  seconds: number;
  /** Share of the sound that is gaps between syllables, 0..1. */
  gaps: number;
  /** How far a second falls below its loudest moment, dB. */
  dip: number;
  /** How well its attacks repeat, 0..1 (estimateTempo). */
  pulse: number;
  /** How clearly pitches are held, 0..5. */
  tones: number;
}

/** Slices a second for the gaps. */
const SLICES = 50;

function gapsOf(pcm: Float32Array, rate: number): { gaps: number; dip: number } {
  const x = pcm.slice();
  for (let k = 0; k < 2; k++) filter(x, biquad("highpass", 200, rate));
  const db = levelsDb(x, rate, 1 / SLICES), peak = percentile(db, 95);
  const level = Array.from(db, (d) => 10 ** ((d - peak) / 20));
  let low = 0, around = 0;
  const half = SLICES / 2, n = level.length;
  for (let i = 0; i < Math.min(half, n); i++) around += level[i];
  for (let i = 0; i < n; i++) {
    // The second around slice i, cut at the ends.
    const [a, b] = [Math.max(0, i - half), Math.min(n, i + half)];
    if (i + half <= n && i) around += level[i + half - 1];
    if (i - half > 0) around -= level[i - half - 1];
    if (level[i] < (0.5 * around) / (b - a)) low++;
  }
  // Seconds that are themselves silent say nothing about the sound's own gaps.
  const dips: number[] = [];
  for (let s = 0; s + SLICES <= n; s += half) {
    const top = percentile(db.subarray(s, s + SLICES), 95);
    if (top > peak - 25) dips.push(top - percentile(db.subarray(s, s + SLICES), 10));
  }
  return { gaps: low / Math.max(1, n), dip: dips.length ? percentile(dips, 50) : 0 };
}

function tonesOf(pcm: Float32Array, rate: number): number {
  // Windows of 128 ms every 32: bins of 8 Hz, up to 3.1 kHz.
  const size = 2 ** Math.round(Math.log2(0.128 * rate)), hop = size >> 2, bins = Math.min(size >> 1, Math.round((3100 * size) / rate));
  const win = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size));
  const re = new Float64Array(size), im = new Float64Array(size), db = new Float64Array(bins);
  const SIDE = 10, block = Math.round((2.4 * rate) / hop);
  const held: number[] = [];
  let count = new Float64Array(bins), power = 0, frames = 0;
  for (let s = 0; s + size <= pcm.length; s += hop) {
    for (let i = 0; i < size; i++) {
      re[i] = pcm[s + i] * win[i];
      im[i] = 0;
    }
    fft(re, im);
    let sum = 0, top = 0;
    for (let k = 0; k < bins; k++) {
      db[k] = re[k] * re[k] + im[k] * im[k];
      power += db[k];
      top = Math.max(top, db[k]);
    }
    // Nothing 60 dB under the loudest counts: a file's own rounding has lines too.
    for (let k = 0; k < bins; k++) {
      db[k] = 10 * Math.log10(db[k] + top * 1e-6 + 1e-10);
      if (k <= 2 * SIDE) sum += db[k];
    }
    // A line stands 3 dB over the mean of the 160 Hz around it.
    for (let k = SIDE; k + SIDE < bins; k++) {
      if (k > SIDE) sum += db[k + SIDE] - db[k - SIDE - 1];
      if (db[k] - sum / (2 * SIDE + 1) > 3) count[k]++;
    }
    if (++frames < block) continue;
    // Lines there all through stand out from their neighbors, five bins either way.
    if (power / frames > 1e-3) {
      const peaks: number[] = [];
      for (let k = SIDE + 1; k + SIDE + 1 < bins; k++) {
        if (count[k] <= count[k - 1] || count[k] < count[k + 1]) continue;
        const [left, right] = [Math.min(...count.subarray(k - 5, k)), Math.min(...count.subarray(k + 1, k + 6))];
        peaks.push((count[k] - Math.max(left, right)) / frames);
      }
      held.push(peaks.sort((a, b) => b - a).slice(0, 5).reduce((a, b) => a + b, 0));
    }
    [count, power, frames] = [new Float64Array(bins), 0, 0];
  }
  return held.length ? percentile(held, 50) : 0;
}

/** The loudest moments have to pass this, dBFS, or there is nothing to hear. */
const QUIET_DB = -55;

/** Speech or music, or neither when it is not clear: unset costs a person a
 * click, wrong puts the sound on the wrong track and ducks the wrong one.
 * Speech over quiet music is speech, its gaps are still there; under loud
 * music they fill, and it is music.
 * ponytail: thresholds from about 330 files (ADR-165). A voice alone in a
 * steady rhythm (rap with no beat) reads as speech, a machine that hums a
 * chord as music; a trained classifier is the upgrade. */
export function classifyAudioRole(pcm: Float32Array, rate: number): AudioRoleGuess {
  const seconds = Math.min(60, pcm.length / rate), x = pcm.subarray(0, Math.ceil(seconds * rate));
  const heard = seconds >= 3 && percentile(levelsDb(x, rate, 1 / SLICES), 95) > QUIET_DB;
  if (!heard) return { reason: seconds < 3 ? "Too short to tell; role left unset" : "Too quiet to tell; role left unset", seconds, gaps: 0, dip: 0, pulse: 0, tones: 0 };
  const { gaps, dip } = gapsOf(x, rate), tones = tonesOf(x, rate);
  const pulse = estimateTempo(onsetEnvelope(x, rate, 100, 512).env, 100).pulse;
  // Held notes with no beat take longer to tell from one effect ringing out.
  const music = pulse + tones / 5 >= 0.92 && tones >= 1.35 && (pulse >= 0.4 || seconds >= 8), speech = gaps >= 0.24 && dip >= 15 && pulse < 0.25;
  const role = music === speech ? undefined : music ? "music" : "dialog";
  const reason = role === "dialog" ? "Gaps between syllables and words, and no steady beat: speech"
    : role === "music" ? (pulse >= 0.4 ? "A steady beat and held notes: music" : "Held notes and chords: music")
    : "Neither clearly speech nor music; role left unset";
  const r2 = (v: number) => Math.round(v * 100) / 100;
  return { ...(role ? { role } : {}), reason, seconds, gaps: r2(gaps), dip: r2(dip), pulse: r2(pulse), tones: r2(tones) };
}