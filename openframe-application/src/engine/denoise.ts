import { isDownloadFailure } from "../lib/matte";
import { wavHeader } from "../lib/wav";
import { workerRequest } from "../lib/workerRequest";
import type { PcmBlock } from "./analyze";
import type { NoiseRequest } from "./denoise.worker";
import { MiB } from "./memory";
import { modelWorker } from "./modelWorker";
// The noise reduction worker (denoise.worker.ts), from the main thread.

const managed = modelWorker("worker_denoise", () => new Worker(new URL("./denoise.worker.ts", import.meta.url), { type: "module" }));
let nextId = 1;
const ask = <T>(worker: Worker, message: NoiseRequest, options: Parameters<typeof workerRequest>[2]) => workerRequest<T>(worker, { ...message, id: nextId++ }, options);

/** The channels without their steady noise, as a WAV file. */
export const denoiseWav = async (channels: Float32Array[], rate: number, strength: number, signal?: AbortSignal) =>
  (await managed.run("denoise", 0, (worker, active) => ask<{ wav: Uint8Array<ArrayBuffer> }>(worker, { type: "steady", channels, rate, strength }, { signal: active }), signal)).wav;

/** The first-use download, for people. */
export const VOICE_MODEL_SIZE = "9 MB";

/** The sound with `strength` of everything but the voice gone, or of the
 * voice, as a WAV file's parts, and the part of it that was voice (0 to 1,
 * of the energy). `sound` opens once the model is there, and
 * is read a block at a time, as fast as they are cleaned. */
export function voiceWav(sound: (signal: AbortSignal) => AsyncIterable<PcmBlock>, remove: "background" | "voice", strength: number, onDownload: (x: number) => void, signal?: AbortSignal): Promise<{ parts: BlobPart[]; share: number }> {
  return managed.run("voice", 128 * MiB, async (worker, active) => {
    try {
      await ask(worker, { type: "load" }, { onDownload, signal: active });
    } catch (e) {
      if (active.aborted) throw e;
      const why = e instanceof Error ? e.message : String(e);
      throw new Error(
        isDownloadFailure(why, navigator.onLine)
          ? `Couldn't download the voice model (${VOICE_MODEL_SIZE}) from Hugging Face. Check the internet connection and try again; once downloaded it works offline. Taking out only hiss and hum needs no download.`
          : `The voice model couldn't run on this computer (${why}). Taking out only hiss and hum still works.`,
      );
    }
    const parts: BlobPart[] = [];
    let share = 0;
    for await (const { channels, rate, first, total } of sound(active)) {
      if (!first) {
        if (total * channels.length * 2 > 0xffffffff - 36) throw new Error("The clip is too long for one sound file (4 GB): split it and clean each part");
        parts.push(wavHeader(total, channels.length, rate));
      }
      const done = await ask<{ pcm: Uint8Array<ArrayBuffer>; share: number }>(worker, { type: "voice", channels, rate, first, total, remove, strength }, { signal: active, transfer: channels.map((c) => c.buffer) });
      // A blob, which the browser may keep on disk.
      parts.push(new Blob([done.pcm]));
      share = done.share;
    }
    return { parts, share };
  }, signal);
}