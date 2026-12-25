// A retimed clip's sound (ADR-028): ramps, reverse, pitch kept through a
// speed change, pitch shifts and tape stops. Output sample n (timeline, at
// the context's rate) plays the source sourceOffset() seconds from `in`,
// forward or backward, so sound follows exactly the time map the picture
// uses. Everything here comes from the clip's own values, so a worker makes
// the same samples as the page (engine/retime.ts).

import { sourceOffset } from "./project/ops";
import type { AudioClip, VideoClip } from "./project/types";
import { switchAt, tapeStopMap } from "./soundFx";
import { pitchShift, varispeed, wsola } from "./stretch";
import { framesToSeconds, type Rational } from "./time";

/** Does this clip's sound need the engine's retiming? Only plain forward
 * playback at 1x, or tape-style constant speed, can use playbackRate. */
export const needsRetime = (c: VideoClip | AudioClip) =>
  !!c.pitch || !!c.speedCurve || !!c.reverse || (c.speed !== 1 && !c.changePitch);

export interface RetimeSpec {
  clip: VideoClip | AudioClip;
  /** Timeline second the clip starts at. */
  start: number;
  fps: Rational;
  /** Samples a second made. */
  sr: number;
}

/** Decoded source sound from `start` seconds of the file. */
export interface Pcm {
  data: Float32Array[];
  rate: number;
  start: number;
}

export interface ClipRetimer {
  /** Source seconds, low to high, that make(_, n, len) reads. */
  reads(n: number, len: number): [number, number];
  /** Output samples [n, n + len) of each channel, from the source it reads.
   * Calls go on from one another: a jump starts the grains afresh. */
  make(pcm: Pcm | null, n: number, len: number): Float32Array<ArrayBuffer>[];
}

export function clipRetimer({ clip, start, fps, sr }: RetimeSpec): ClipRetimer {
  const fpsRate = fps.num / fps.den;
  const dir = clip.reverse ? -1 : 1;
  // A tape stop reads the clip's own time map at a slowing clock.
  const tape = clip.tapeStop ? tapeStopMap(framesToSeconds(clip.duration, fps), clip.tapeStop) : null;
  const warp = tape ? tape.warp : (u: number) => u;
  const pos = (n: number) => sourceOffset(clip, warp(n / sr - start) * fpsRate, fps) * sr;
  // Pitch kept (WSOLA) only where the clip asks and no tape stop runs:
  // a stopping tape's pitch falls with it.
  const tapeLike = clip.changePitch || !needsRetime(clip);
  const base = clip.pitch ? pitchShift(pos, sr, clip.pitch, !!clip.changePitch) : tapeLike ? varispeed(pos) : wsola(pos, sr);
  const retimer = tape && !tapeLike ? switchAt(base, clip.pitch ? pitchShift(pos, sr, clip.pitch, true) : varispeed(pos), Math.round((start + tape.start) * sr)) : base;
  return {
    reads(n, len) {
      const [yLo, yHi] = retimer.inputSpan(n, n + len);
      return dir > 0 ? [clip.in + yLo / sr, clip.in + yHi / sr] : [clip.in - yHi / sr, clip.in - yLo / sr];
    },
    make(pcm, n, len) {
      const [yLo, yHi] = retimer.inputSpan(n, n + len);
      const channels = pcm?.data.length ?? 1;
      // The input on the retimer's axis: position i is source in + dir*i/sr.
      const input = Array.from({ length: channels }, () => new Float32Array(Math.max(0, yHi - yLo)));
      if (pcm) {
        for (let i = 0; i < yHi - yLo; i++) {
          const x = (clip.in + (dir * (yLo + i)) / sr - pcm.start) * pcm.rate;
          const k = Math.floor(x);
          if (k < 0 || k + 1 >= pcm.data[0].length) continue;
          const f = x - k;
          for (let c = 0; c < channels; c++) input[c][i] = pcm.data[c][k] + (pcm.data[c][k + 1] - pcm.data[c][k]) * f;
        }
      }
      const out = Array.from({ length: channels }, () => new Float32Array(len));
      retimer.render(input, yLo, n, out);
      if (tape) {
        for (let i = 0; i < len; i++) {
          const g = tape.gain((n + i) / sr - start);
          if (g < 1) for (const ch of out) ch[i] *= g;
        }
      }
      return out;
    },
  };
}