// The sound under an audio visualizer measured off the main thread
// (ADR-171): its transforms took turns with the decoders there.

import { measurePiece } from "../lib/analysis/spectrum";

const post = (m: unknown, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);

self.onmessage = (e: MessageEvent<{ id: number; left: Float32Array; right: Float32Array; ends: number[]; rate: number }>) => {
  const { id, left, right, ends, rate } = e.data;
  try {
    const piece = measurePiece(left, right, ends, rate);
    post({ id, type: "done", ...piece }, [piece.bands.buffer, piece.loud.buffer]);
  } catch (err) {
    post({ id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};