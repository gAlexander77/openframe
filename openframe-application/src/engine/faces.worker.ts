// Finding faces off the main thread (ADR-183): the YuNet detector on the
// processor, through the ONNX runtime Remove background already brings. Both
// ship with the app, so this works offline and nothing leaves the computer.

import * as ort from "onnxruntime-web/webgpu";
import wasm from "onnxruntime-web/ort-wasm-simd-threaded.asyncify.wasm?url";
import { facesFrom, facesInput } from "../lib/analysis/faces";

/** opencv/opencv_zoo at eb9f4f2, MIT: public/models/LICENSES.txt. */
const MODEL = "/models/face_detection_yunet_2026may.onnx";

ort.env.wasm.wasmPaths = { wasm };
ort.env.wasm.numThreads = 1;

let session: Promise<ort.InferenceSession> | null = null;
const load = async () => {
  const got = await fetch(MODEL);
  if (!got.ok) throw new Error(`${MODEL} is missing (${got.status})`);
  return ort.InferenceSession.create(new Uint8Array(await got.arrayBuffer()), { executionProviders: ["wasm"] });
};

const post = (m: unknown) => (self as unknown as Worker).postMessage(m);

self.onmessage = async (e: MessageEvent<{ id: number; rgba: Uint8ClampedArray; width: number; height: number; least: number }>) => {
  const { id, rgba, width, height, least } = e.data;
  try {
    const s = await (session ??= load());
    const { data, w, h } = facesInput(rgba, width, height);
    const out = await s.run({ [s.inputNames[0]]: new ort.Tensor("float32", data, [1, 3, h, w]) });
    const planes = Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.data as Float32Array]));
    post({ id, type: "done", faces: facesFrom(planes, width, height, w, h, least) });
  } catch (err) {
    session = null;
    post({ id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};