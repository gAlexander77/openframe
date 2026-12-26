// The faces in a picture (ADR-183): where they are, never whose. Runs in a
// worker on the processor, in the web build and the desktop app alike.

import { modelWorker } from "./modelWorker";
import { MiB } from "./memory";
import { frameGrays } from "./analyze";
import { distinct, inFocus, LEAD, shrunk, sized, type Face } from "../lib/analysis/faces";
import { contentScore, rgbaToHsv, SCENE_DEFAULTS, sceneCuts } from "../lib/analysis/scenes";
import type { FaceLook } from "../lib/hideFaces";
import type { Asset } from "../lib/project/types";
import { workerRequest } from "../lib/workerRequest";

const managed = modelWorker("model_faces", () => new Worker(new URL("./faces.worker.ts", import.meta.url), { type: "module" }));
let nextId = 1;

/** The faces the detector is at least `least` sure of (0..1), surest first,
 * in a small RGBA picture. It sees faces from about 10 pixels high. */
export async function findFaces(rgba: ArrayLike<number>, width: number, height: number, least: number, signal?: AbortSignal): Promise<Face[]> {
  try {
    return await managed.run("yunet", 48 * MiB, async (worker, active) => (await workerRequest<{ faces: Face[] }>(worker, { id: nextId++, rgba, width, height, least }, { signal: active })).faces, signal);
  } catch (e) {
    signal?.throwIfAborted();
    throw new Error(`The face finder couldn't run on this computer (${e instanceof Error ? e.message : String(e)})`);
  }
}

let said = false;
/** The faces a framing goes by. Without them it goes by what stands out, as
 * it did before there was a detector, so a failure is only logged. */
export async function leadFaces(rgba: ArrayLike<number>, width: number, height: number, signal?: AbortSignal): Promise<Face[]> {
  try {
    return inFocus(await findFaces(rgba, width, height, LEAD, signal), rgba, width, height);
  } catch (e) {
    signal?.throwIfAborted();
    if (!said) console.warn("Framing without faces:", e);
    said = true;
    return [];
  }
}

/** A picture's longer side when no face may be missed, and the smaller one it
 * is looked at in as well, for faces that fill the frame. */
const CLOSE = 960, FAR = 320;
/** Seconds between two looks. */
const EVERY = 0.1;

/**
 * Every face in source seconds [from, to) of a video (ADR-183): looked for ten
 * times a second and on the first frame of each shot, at two sizes, with the
 * cuts between the shots. Slower than playing it.
 */
export async function scanFaces(asset: Asset, from: number, to: number, least: number, onProgress?: (x: number) => void, signal?: AbortSignal): Promise<{ looks: FaceLook[]; cuts: number[] }> {
  const { w, h } = sized(asset.width ?? CLOSE, asset.height ?? CLOSE, Math.min(CLOSE, Math.max(asset.width ?? CLOSE, asset.height ?? CLOSE)));
  const looks: FaceLook[] = [], times: number[] = [], scores: number[] = [];
  let hsv: Uint8Array | undefined, due = -Infinity;
  await frameGrays(asset, from, to, w, h, async (t, _, rgba) => {
    const far = shrunk(rgba, w, h, Math.max(1, Math.round(Math.max(w, h) / FAR))), was = hsv;
    hsv = rgbaToHsv(far.data);
    times.push(t);
    scores.push(was ? contentScore(was, hsv) : 0);
    // A frame unlike the last may be another shot's first: its faces are not
    // to wait for the next look.
    if (t < due && scores.at(-1)! < SCENE_DEFAULTS.minContentVal) return;
    due = t + EVERY - 1e-3;
    looks.push({ t, faces: distinct([...(await findFaces(rgba, w, h, least, signal)), ...(await findFaces(far.data, far.w, far.h, least, signal))]) });
  }, onProgress, signal);
  return { looks, cuts: sceneCuts(times, scores, { minScene: 0 }) };
}
