// Noise reduction off the main thread (ADR-160): the voice alone, by a
// network (ADR-184, lib/analysis/voice.ts), or everything but steady noise,
// by the gate (lib/analysis/denoise.ts). The network's weights come once
// from Hugging Face and stay in the browser's cache; no sound leaves here.
//
// The network runs on the CPU: it takes seconds per minute of sound there,
// and the runtime is the one the other models already bring.

import * as ort from "onnxruntime-web/webgpu";
import wasm from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";
import { denoise } from "../lib/analysis/denoise";
import { VoiceCleaner, type VoiceNet } from "../lib/analysis/voice";
import { encodeWav } from "../lib/wav";

export type NoiseRequest =
  | { type: "steady"; channels: Float32Array[]; rate: number; strength: number }
  | { type: "load" }
  /** A clip's next samples, in order; `first` 0 begins a clip. */
  | { type: "voice"; channels: Float32Array[]; rate: number; first: number; total: number; remove: "background" | "voice"; strength: number };

/** DeepFilterNet3 (MIT or Apache-2.0) as one network over time: the
 * weights are the authors' own, checked against their release (ADR-184). */
const MODEL = "https://huggingface.co/soniqo/DeepFilterNet3-ONNX/resolve/63d8ba442ba900143c468b798e94a04009b2f0c9/deepfilter.onnx";
const BYTES = 8608859;
const SHA256 = "e1157049059434ae0d5857e32c812abea227b975e946b2eb64d001abbce156d3";

const post = (m: unknown, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

const intact = async (bytes: BufferSource) =>
  [...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))].map((b) => b.toString(16).padStart(2, "0")).join("") === SHA256;

async function weights(onProgress: (x: number) => void): Promise<Uint8Array> {
  const cache = await caches.open("voice-model").catch(() => null);
  const hit = await cache?.match(MODEL);
  if (hit) {
    const bytes = new Uint8Array(await hit.arrayBuffer());
    if (await intact(bytes)) return bytes;
  }
  const r = await fetch(MODEL);
  if (!r.ok || !r.body) throw new Error(`Failed to fetch the voice model (${r.status})`);
  const parts: Uint8Array<ArrayBuffer>[] = [];
  let got = 0;
  for (const reader = r.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    onProgress(Math.min(1, (got += value.length) / BYTES));
  }
  const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
  if (!(await intact(bytes))) throw new Error("Failed to fetch the voice model: what arrived is not the file it should be");
  await cache?.put(MODEL, new Response(bytes)).catch(() => undefined);
  return bytes;
}

let net: VoiceNet | null = null;
async function load(onProgress: (x: number) => void): Promise<VoiceNet> {
  const model = await weights(onProgress);
  ort.env.wasm.wasmPaths = { wasm };
  const session = await ort.InferenceSession.create(model, { executionProviders: ["wasm"] });
  return async (loudness, low, frames) => {
    const out = await session.run({ feat_erb: new ort.Tensor("float32", loudness, [1, 1, frames, 32]), feat_spec: new ort.Tensor("float32", low, [1, 2, frames, 96]) });
    return { mask: out.erb_mask.data as Float32Array, filter: out.df_coefs.data as Float32Array };
  };
}

let cleaner: VoiceCleaner | null = null;

self.onmessage = async (e: MessageEvent<NoiseRequest & { id: number }>) => {
  const m = e.data, id = m.id;
  try {
    if (m.type === "steady") {
      const wav = encodeWav(denoise(m.channels, { strength: m.strength }), m.rate);
      post({ id, type: "done", wav }, [wav.buffer]);
      return;
    }
    net ??= await load((progress) => post({ id, type: "download", progress }));
    if (m.type === "load") {
      post({ id, type: "ready" });
      return;
    }
    if (m.first === 0) cleaner = new VoiceCleaner(m.rate, m.total, m.remove, m.strength, net);
    const pcm = encodeWav(await cleaner!.push(m.channels), m.rate).slice(44);
    post({ id, type: "done", pcm, share: cleaner!.share }, [pcm.buffer]);
  } catch (err) {
    post({ id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};