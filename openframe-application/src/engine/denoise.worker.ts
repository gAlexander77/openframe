// Noise reduction off the main thread (ADR-160): minutes of stereo are
// seconds of work, which froze the editor.

import { denoise } from "../lib/analysis/denoise";
import { encodeWav } from "../lib/wav";

const post = (m: unknown, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

self.onmessage = (e: MessageEvent<{ id: number; channels: Float32Array[]; rate: number; strength: number }>) => {
  const { id, channels, rate, strength } = e.data;
  try {
    const wav = encodeWav(denoise(channels, { strength }), rate);
    post({ id, type: "done", wav }, [wav.buffer]);
  } catch (err) {
    post({ id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};