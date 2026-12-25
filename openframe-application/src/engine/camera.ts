// The camera's path through a clip (camera.worker.ts), from the main thread.

import { cameraSize, type CameraMove } from "../lib/analysis/camera";
import type { Asset } from "../lib/project/types";
import { workerRequest } from "../lib/workerRequest";
import { frameGrays, type Progress } from "./analyze";
import { modelWorker } from "./modelWorker";

const managed = modelWorker("worker_camera", () => new Worker(new URL("./camera.worker.ts", import.meta.url), { type: "module" }));
let nextId = 1;
/** Frames that may wait for the worker, so a slow one does not fill memory. */
const WAITING = 8;

/** The source seconds of every frame in [from, to) of `asset`, and how the
 * camera moved between them, in pixels of a `w` by `h` frame. */
export function cameraMoves(asset: Asset, from: number, to: number, onProgress?: Progress, signal?: AbortSignal) {
  const { w, h } = cameraSize(asset.width ?? 16, asset.height ?? 9);
  return managed.run("camera", 0, async (worker, active) => {
    const times: number[] = [], found: Promise<{ move: CameraMove | null }>[] = [];
    await frameGrays(asset, from, to, w, h, (t, gray) => {
      const move = workerRequest<{ move: CameraMove | null }>(worker, { id: nextId++, gray, w, h, first: !times.length }, { transfer: [gray.buffer], signal: active });
      // Reported below, or by the frame that waits for it.
      move.catch(() => {});
      times.push(t);
      found.push(move);
      return found.at(-1 - WAITING);
    }, onProgress, active);
    return { w, h, times, moves: (await Promise.all(found)).slice(1).map((m) => m.move) };
  }, signal);
}
