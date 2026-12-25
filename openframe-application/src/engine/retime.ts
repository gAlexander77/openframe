// A retimed clip's sound, block by block, from retime.worker.ts.

import { clipRetimer, type ClipRetimer, type Pcm, type RetimeSpec } from "../lib/retime";
import { workerRequest } from "../lib/workerRequest";

let worker: Worker | null = null;
let ready = false;
let last = 0;

/** Start the worker, ahead of the first clip that needs it. It stays: idle,
 * it holds nothing but its code. */
export function warmRetimer() {
  if (worker || typeof Worker === "undefined") return;
  worker = new Worker(new URL("./retime.worker.ts", import.meta.url), { type: "module" });
  worker.addEventListener("message", (e) => { if (e.data.type === "ready") ready = true; });
  worker.addEventListener("error", () => { ready = false; });
}

/** One clip's retimer. Blocks are made in turn; `end` when no more come. A
 * clip begun before the worker is up stays on the page, whose first block
 * would otherwise be late, as does one the worker fails. */
export function retimeStream(spec: RetimeSpec): { reads: ClipRetimer["reads"]; make(pcm: Pcm | null, n: number, len: number): Promise<Float32Array<ArrayBuffer>[]>; end(): void } {
  const own = clipRetimer(spec), stream = ++last;
  let remote = ready ? worker : null, begun = false;
  return {
    reads: own.reads,
    async make(pcm, n, len) {
      if (remote) {
        try {
          const first = !begun;
          begun = true;
          return (await workerRequest<{ out: Float32Array<ArrayBuffer>[] }>(remote, { id: ++last, stream, pcm, n, len, ...(first ? { spec } : {}) })).out;
        } catch (e) {
          console.warn("retimed sound is made on the page:", e);
          remote = null;
        }
      }
      return own.make(pcm, n, len);
    },
    end() {
      if (begun) worker?.postMessage({ end: stream });
    },
  };
}