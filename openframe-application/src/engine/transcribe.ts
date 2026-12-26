import { modelWorker } from "./modelWorker";
import { MiB } from "./memory";
// Auto captions: mix the timeline's sound to 16 kHz mono (the same
// scheduler export uses, so captions match what you hear), cut it at quiet
// moments into ~28 s windows, and run each through the Whisper worker.
// Everything runs on this machine; only the model weights are downloaded,
// once.

import { findSilences } from "../lib/analysis/silence";
import { monotonicWords, quietCuts, rms10ms, wholeWords, type Word } from "../lib/captions";
import { projectDuration } from "../lib/project/ops";
import type { Project } from "../lib/project/types";
import { framesToSeconds } from "../lib/time";
import { SURE, type HeardLanguage } from "../lib/speechLanguage";
import { onSound } from "../lib/transcript";
import { workerRequest } from "../lib/workerRequest";
import { scheduleAudio } from "./audio";

export interface AsrModel {
  id: string;
  label: string;
  /** Approximate first-use download. */
  size: string;
  englishOnly?: boolean;
}

// The `_timestamped` exports carry the cross-attention outputs word
// timestamps need (research §7.1).
export const ASR_MODELS: AsrModel[] = [
  { id: "onnx-community/whisper-tiny.en_timestamped", label: "Fast (English)", size: "41 MB", englishOnly: true },
  { id: "onnx-community/whisper-base.en_timestamped", label: "Balanced (English)", size: "77 MB", englishOnly: true },
  { id: "onnx-community/whisper-small.en_timestamped", label: "Accurate (English)", size: "249 MB", englishOnly: true },
  { id: "onnx-community/whisper-base_timestamped", label: "Balanced (any language)", size: "77 MB" },
  { id: "onnx-community/whisper-small_timestamped", label: "Accurate (any language)", size: "249 MB" },
];

const RATE = 16000;

/** The timeline's audible mix as 16 kHz mono, rendered in 10-second windows so
 * a long timeline never allocates one huge OfflineAudioContext. */
export async function timelineAudio16k(p: Project, from = 0, to?: number, signal?: AbortSignal): Promise<Float32Array> {
  const end = to ?? framesToSeconds(projectDuration(p), p.fps);
  const out = new Float32Array(Math.ceil((end - from) * RATE));
  const WINDOW = 10;
  for (let t = from; t < end; t += WINDOW) {
    if (signal?.aborted) throw new DOMException("Canceled", "AbortError");
    const len = Math.min(WINDOW, end - t);
    const ctx = new OfflineAudioContext({ numberOfChannels: 1, length: Math.ceil(len * RATE), sampleRate: RATE });
    const sched = scheduleAudio(ctx, ctx.destination, p, t, t + len, 0);
    try {
      await sched.done;
      signal?.throwIfAborted();
      const buf = await ctx.startRendering();
      out.set(buf.getChannelData(0), Math.round((t - from) * RATE));
    } finally { sched.stop(); }
  }
  return out;
}

const asrWorker = modelWorker("model_whisper", () => new Worker(new URL("./asr.worker.ts", import.meta.url), { type: "module" }));
let nextId = 1;

export interface TranscribeProgress {
  stage: "mixing" | "downloading" | "transcribing";
  /** 0..1 within the stage. */
  progress: number;
}

/** How to listen. Without a language, a model for any language tells for itself
 * which is spoken, in each stretch of up to 28 s; `translate` writes English
 * whatever it is. */
export interface Hear {
  model: string;
  language: string | null;
  translate?: boolean;
  /** The language last heard for sure, which decides a stretch too short to
   * tell. Written here as it is heard, so one listening shares one `Hear`. */
  last?: string;
}

/** Recognize the timeline's speech; words come back in timeline seconds. */
export async function transcribeTimeline(
  p: Project,
  opts: Hear,
  onProgress: (s: TranscribeProgress) => void,
  signal?: AbortSignal,
): Promise<Word[]> {
  opts = { ...opts };
  onProgress({ stage: "mixing", progress: 0 });
  const end = framesToSeconds(projectDuration(p), p.fps), words: Word[] = [];
  for (let at = 0; at < end; at += 60) {
    signal?.throwIfAborted();
    const lo = Math.max(0, at - 1), hi = Math.min(end, at + 61);
    const pcm = await timelineAudio16k(p, lo, hi, signal);
    const result = await transcribePcm(pcm, lo, opts, s => onProgress({ ...s, progress: (at + s.progress * (hi - at)) / end }), signal);
    words.push(...result.filter(w => w.start >= at && w.start < Math.min(end, at + 60)));
  }
  return monotonicWords(words);
}

/** Recognize speech in 16 kHz mono `pcm`; words come back in seconds from
 * `offset` (the time the first sample stands for). */
export async function transcribePcm(
  pcm: Float32Array,
  offset: number,
  opts: Hear,
  onProgress: (s: TranscribeProgress) => void,
  signal?: AbortSignal,
): Promise<Word[]> {
  const estimate = (opts.model.includes("small") ? 1024 : opts.model.includes("base") ? 384 : 192) * MiB;
  return asrWorker.run(opts.model, estimate, async (worker, active) => {
    const call = <T>(msg: Record<string, unknown>, onDownload?: (p: number) => void, transfer: Transferable[] = []) =>
      workerRequest<T>(worker, { ...msg, id: nextId++ }, { onDownload, transfer, signal: active });
    onProgress({ stage: "downloading", progress: 0 });
    await call({ type: "load", model: opts.model }, (x) => onProgress({ stage: "downloading", progress: x }), []);
    const total = pcm.length / RATE;
    const bounds = [0, ...quietCuts(rms10ms(pcm, RATE), total), total];
    const words: Word[] = [];
    for (let i = 0; i < bounds.length - 1; i++) {
      if (signal?.aborted) throw new DOMException("Canceled", "AbortError");
      onProgress({ stage: "transcribing", progress: i / (bounds.length - 1) });
      const a = Math.round(bounds[i] * RATE);
      const b = Math.round(bounds[i + 1] * RATE);
      const slice = pcm.slice(a, b);
      // Skip silent windows: Whisper hallucinates text ("Thank you.") on silence.
      let peak = 0;
      for (let j = 0; j < slice.length; j += 32) peak = Math.max(peak, Math.abs(slice[j]));
      if (peak < 0.01) continue;
      const r = await call<{ words: Word[]; heard?: HeardLanguage | null }>({ type: "transcribe", audio: slice, language: opts.language, last: opts.last, translate: opts.translate, offset: offset + bounds[i] }, undefined, [slice.buffer]);
      if (r.heard && r.heard.sure >= SURE) opts.last = r.heard.language;
      words.push(...wholeWords(r.words));
    }
    onProgress({ stage: "transcribing", progress: 1 });
    const quiet = findSilences(pcm, RATE, { minSilence: 0.15, padding: 0 }).ranges.map((r) => ({ start: r.start + offset, end: r.end + offset }));
    return onSound(monotonicWords(words), quiet);
  }, signal);
}
