// Speech recognition off the main thread: Whisper via transformers.js, on
// WebGPU when the machine has it and WASM otherwise. Inference blocks for
// seconds at a time, so it gets a worker of its own (research §7.1). The
// model downloads once from Hugging Face and is cached by the browser; the
// audio never leaves the machine.

import { env, LogitsProcessor, LogitsProcessorList, pipeline, Tensor } from "@huggingface/transformers";
import { nobodySpeaks, writtenIn, type HeardLanguage } from "../lib/speechLanguage";
import { CIRCLES, whisperRules } from "../lib/whisperRules";

env.allowLocalModels = false;

type Msg =
  | { id: number; type: "load"; model: string }
  | { id: number; type: "transcribe"; audio: Float32Array; language: string | null; last?: string; translate?: boolean; offset: number };

type Asr = ((audio: Float32Array, opts: Record<string, unknown>) => Promise<{ chunks?: { text: string; timestamp: [number, number | null] }[] }>) & {
  processor: (audio: Float32Array) => Promise<{ input_features: Tensor }>;
  model: ((inputs: Record<string, Tensor>) => Promise<{ logits: Tensor }>) & {
    generation_config: { is_multilingual?: boolean; eos_token_id: number; decoder_start_token_id: number; no_timestamps_token_id: number; lang_to_id: Record<string, number> };
  };
};

let asr: Asr | null = null;
let loaded = "";
let device = "wasm";

const post = (m: unknown) => (self as unknown as Worker).postMessage(m);

async function load(id: number, model: string) {
  if (asr && loaded === model) return;
  const nav = navigator as Navigator & { gpu?: { requestAdapter(): Promise<unknown> } };
  const gpu = nav.gpu ? await nav.gpu.requestAdapter().catch(() => null) : null;
  device = gpu ? "webgpu" : "wasm";
  const files = new Map<string, number>();
  asr = (await pipeline("automatic-speech-recognition", model, {
    device: device as "webgpu" | "wasm",
    dtype: gpu ? { encoder_model: "fp32", decoder_model_merged: "q4" } : "q8",
    progress_callback: (p: { status: string; file?: string; loaded?: number; total?: number }) => {
      if (p.status === "progress" && p.file && p.total) {
        files.set(p.file, (p.loaded ?? 0) / p.total);
        const vals = [...files.values()];
        post({ id, type: "download", progress: vals.reduce((a, b) => a + b, 0) / vals.length });
      }
    },
  } as never)) as unknown as Asr;
  loaded = model;
}

/** The language spoken, as Whisper hears it, and whether anybody speaks: the
 * first thing it writes is a language's token, or the one for no speech. The
 * library never asks, and without a language it writes English (4.3.1),
 * whatever is spoken. */
async function spoken(audio: Float32Array): Promise<HeardLanguage> {
  const { model, processor } = asr!, { decoder_start_token_id: start, no_timestamps_token_id, lang_to_id: codes } = model.generation_config;
  const { input_features } = await processor(audio);
  const { logits } = await model({ input_features, decoder_input_ids: new Tensor("int64", BigInt64Array.from([BigInt(start)]), [1, 1]) });
  const said = Object.entries(codes).map(([token, i]) => ({ language: token.slice(2, -2), v: Number(logits.data[i]) }));
  const best = said.reduce((a, b) => (b.v > a.v ? b : a));
  let all = 0;
  for (const v of logits.data as Float32Array) all += Math.exp(Number(v) - best.v);
  // No speech is the token before the one for no timestamps.
  return { language: best.language, sure: 1 / said.reduce((sum, x) => sum + Math.exp(x.v - best.v), 0), silent: Math.exp(Number(logits.data[no_timestamps_token_id - 1]) - best.v) / all };
}

/** Keeps Whisper from going around in circles (lib/whisperRules.ts). */
class Rules extends LogitsProcessor {
  /** Where its own tokens begin; the library sets it for each stretch. */
  begin_index = 0;
  private passes = 0;
  private circles = 0;
  constructor(private seconds: number) { super(); }
  _call(ids: bigint[][], logits: Tensor) {
    const { eos_token_id: eos, no_timestamps_token_id } = asr!.model.generation_config, times = no_timestamps_token_id + 1;
    const seq = ids[0].slice(this.begin_index).map(Number), data = (logits as unknown as Tensor[])[0].data as Float32Array;
    if (!seq.length) { this.passes++; this.circles = 0; return logits; }
    const { earliest, again } = whisperRules(seq, times);
    data.fill(-Infinity, times, times + earliest);
    if (again !== undefined) { data[again] = -Infinity; this.circles++; }
    // It goes on from the last time it wrote. Less than a second further each
    // time, there is nothing there it can hear: this ends the sound.
    if (this.circles > CIRCLES || this.passes > this.seconds + 4) { data.fill(-Infinity); data[Number(eos)] = 0; }
    return logits;
  }
}

self.onmessage = async (e: MessageEvent<Msg>) => {
  const m = e.data;
  try {
    if (m.type === "load") {
      await load(m.id, m.model);
      post({ id: m.id, type: "ready", device });
      return;
    }
    if (!asr) throw new Error("no model loaded");
    const heard = asr.model.generation_config.is_multilingual ? await spoken(m.audio) : null;
    if (heard && nobodySpeaks(heard, m.audio.length / 16000)) return post({ id: m.id, type: "words", words: [] });
    const language = m.language ?? (heard ? writtenIn(heard, m.last) : undefined);
    const rules = new LogitsProcessorList();
    rules.push(new Rules(m.audio.length / 16000));
    const out = await asr(m.audio, {
      logits_processor: rules,
      return_timestamps: "word",
      chunk_length_s: 30,
      ...(language ? { language, task: m.translate ? "translate" : "transcribe" } : {}),
    }).catch((err: Error) => {
      // Music with no words can make the model write nothing, and the library
      // (4.3.1) then throws from its own decoder instead of answering no words.
      if (err.message.includes("token_ids must be a non-empty array")) return { chunks: [] };
      throw err;
    });
    const words = (out.chunks ?? []).map((c) => ({
      text: c.text,
      start: c.timestamp[0] + m.offset,
      end: (c.timestamp[1] ?? c.timestamp[0] + 0.3) + m.offset,
    }));
    post({ id: m.id, type: "words", words, heard });
  } catch (err) {
    post({ id: m.id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
