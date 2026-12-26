// The faces in a picture (ADR-183): where they are, never whose. Runs in a
// worker on the processor, in the web build and the desktop app alike.

import { modelWorker } from "./modelWorker";
import { MiB } from "./memory";
import { frameGrays } from "./analyze";
import { borrowImage } from "./media";
import { distinct, inFocus, LEAD, shrunk, sized, type Face } from "../lib/analysis/faces";
import { contentScore, likeness, rgbaToHsv, SCENE_DEFAULTS, sceneCuts } from "../lib/analysis/scenes";
import { strays, type FaceLook } from "../lib/hideFaces";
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
/** Seconds between two looks, or the first frame past that: every third one at
 * 24, 25 and 30 frames a second. */
const EVERY = 0.1;
/** Pictures as alike as this are of one shot (likeness). On nine real clips with
 * flashes, dips of the light and blended cuts put in: 256 of 287 flashes and dips
 * reach it, and no cut comes past 0.83. */
const SAME = 0.9;

/** A picture file's frames as frameGrays gives a video's: a still has one. */
async function pictures(asset: Asset, w: number, h: number, onFrame: (t: number, rgba: Uint8ClampedArray) => Promise<void>, onProgress?: (x: number) => void, signal?: AbortSignal) {
  const g = new OffscreenCanvas(w, h).getContext("2d", { willReadFrequently: true })!, end = asset.duration || 1;
  for (let t = 0; t < end - 1e-6; ) {
    signal?.throwIfAborted();
    const { value, at, until, release } = await borrowImage(asset, t);
    g.clearRect(0, 0, w, h);
    g.drawImage(value, 0, 0, w, h);
    release();
    await onFrame(at, g.getImageData(0, 0, w, h).data);
    t = until;
    onProgress?.(Math.min(1, t / end));
  }
}

/**
 * Every face in source seconds [from, to) of a video, or in all of a picture
 * (ADR-183): looked for eight to ten times a second, on the first and the last
 * frame of each shot, and on every frame between two looks when a face of one is
 * not near any of the other; at two sizes, with the cuts between the shots.
 * Slower than playing it.
 */
export async function scanFaces(asset: Asset, from: number, to: number, least: number, onProgress?: (x: number) => void, signal?: AbortSignal): Promise<{ looks: FaceLook[]; cuts: number[] }> {
  const { w, h } = sized(asset.width ?? CLOSE, asset.height ?? CLOSE, Math.min(CLOSE, Math.max(asset.width ?? CLOSE, asset.height ?? CLOSE)));
  const looks: FaceLook[] = [], times: number[] = [], scores: number[] = [];
  let hsv: Uint8Array | undefined, due = -Infinity;
  // The last six frames, tiny, and those that open no shot: the picture before
  // them is back right after, so it was a flash, or the light that changed.
  const near: Uint8Array[] = [], flashes = new Set<number>();
  type Frame = { t: number; rgba: ArrayLike<number>; far: ReturnType<typeof shrunk> };
  const find = async ({ t, rgba, far }: Frame) => looks.push({ t, faces: distinct([...(await findFaces(rgba, w, h, least, signal)), ...(await findFaces(far.data, far.w, far.h, least, signal))]) });
  // The frames since the last look, for one that finds a face elsewhere.
  let held: Frame[] = [];
  const look = async (frame: Frame) => {
    const before = looks.at(-1);
    await find(frame);
    if (before && held.length && strays(before.faces, looks.at(-1)!.faces)) {
      const last = looks.pop()!;
      for (const x of held) await find(x);
      looks.push(last);
    }
    held = [];
  };
  const onFrame = async (t: number, rgba: ArrayLike<number>) => {
    const far = shrunk(rgba, w, h, Math.max(1, Math.round(Math.max(w, h) / FAR))), was = hsv;
    hsv = rgbaToHsv(far.data);
    times.push(t);
    scores.push(was ? contentScore(was, hsv) : 0);
    const tiny = shrunk(far.data, far.w, far.h, Math.max(1, Math.round(Math.max(far.w, far.h) / 48))).data;
    if (near.push(Uint8Array.from({ length: tiny.length / 4 }, (_, i) => (tiny[i * 4] * 77 + tiny[i * 4 + 1] * 150 + tiny[i * 4 + 2] * 29) >> 8)) > 6) near.shift();
    const n = times.length - 3;
    if (scores[n] >= SCENE_DEFAULTS.minContentVal && near.slice(0, -3).some((a) => near.slice(-2).some((b) => likeness(a, b) >= SAME))) flashes.add(times[n]);
    // A frame unlike the last may be another shot's first, and that one the last
    // of its own: their faces are not to wait for the next look.
    const cut = scores.at(-1)! >= SCENE_DEFAULTS.minContentVal, last = cut ? held.pop() : undefined;
    if (last) await look(last);
    held.push({ t, rgba, far });
    if (t < due && !cut) return;
    due = t + EVERY - 1e-3;
    await look(held.pop()!);
  };
  if (asset.kind === "image") await pictures(asset, w, h, onFrame, onProgress, signal);
  else await frameGrays(asset, from, to, w, h, (t, _, rgba) => onFrame(t, rgba), onProgress, signal);
  const last = held.pop();
  if (last) await look(last);
  return { looks, cuts: sceneCuts(times, scores, { minScene: 0 }).filter((t) => !flashes.has(t)) };
}
