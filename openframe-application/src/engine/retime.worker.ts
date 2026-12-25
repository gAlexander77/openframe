// Retimed sound (lib/retime.ts) made off the main thread: half a second of
// it took 45 ms there, three missed screen refreshes twice a second.

import { clipRetimer, type ClipRetimer, type Pcm, type RetimeSpec } from "../lib/retime";

const post = (m: unknown, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(m, transfer);
/** One a sounding clip: its grains go on from the block before. */
const streams = new Map<number, ClipRetimer>();

self.onmessage = (e: MessageEvent<{ id: number; stream: number; spec?: RetimeSpec; pcm: Pcm | null; n: number; len: number } | { end: number }>) => {
  const m = e.data;
  if ("end" in m) return void streams.delete(m.end);
  try {
    if (m.spec) streams.set(m.stream, clipRetimer(m.spec));
    const out = streams.get(m.stream)!.make(m.pcm, m.n, m.len);
    post({ id: m.id, type: "done", out }, out.map((ch) => ch.buffer));
  } catch (err) {
    post({ id: m.id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};

post({ id: 0, type: "ready" });