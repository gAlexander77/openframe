// The camera's motion between a clip's frames, off the main thread
// (ADR-170): each frame is measured while the page decodes the next.

import { cameraMove, viewOf, type View } from "../lib/analysis/camera";

const post = (m: unknown) => (self as unknown as Worker).postMessage(m);
let last: View | null = null;

self.onmessage = (e: MessageEvent<{ id: number; gray: Uint8Array; w: number; h: number; first: boolean }>) => {
  const { id, gray, w, h, first } = e.data;
  try {
    const view = viewOf(gray, w, h);
    const move = first || !last ? null : cameraMove(last, view);
    last = view;
    post({ id, type: "done", move });
  } catch (err) {
    post({ id, type: "error", message: err instanceof Error ? err.message : String(err) });
  }
};
