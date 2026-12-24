import { workerRequest } from "../lib/workerRequest";
import { modelWorker } from "./modelWorker";
// The noise reduction worker (denoise.worker.ts), from the main thread.

const managed = modelWorker("worker_denoise", () => new Worker(new URL("./denoise.worker.ts", import.meta.url), { type: "module" }));
let nextId = 1;

/** The channels cleaned, as a WAV file. */
export const denoiseWav = async (channels: Float32Array[], rate: number, strength: number, signal?: AbortSignal) =>
  (await managed.run("denoise", 0, (worker, active) =>
    workerRequest<{ wav: Uint8Array<ArrayBuffer> }>(worker, { id: nextId++, channels, rate, strength }, { signal: active }), signal)).wav;