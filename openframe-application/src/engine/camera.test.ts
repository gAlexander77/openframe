import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";
import type { Asset } from "../lib/project/types";
import { cameraMoves } from "./camera";

/** Frames of a texture that slides two pixels a frame, but for a cut. */
let frames = 24, sent = 0, answered = 0, mostWaiting = 0, terminated = 0;
vi.mock("./analyze", () => ({
  frameGrays: async (_: Asset, from: number, _to: number, w: number, h: number, onFrame: (t: number, g: Uint8Array) => unknown, _p: unknown, signal: AbortSignal) => {
    for (let i = 0; i < frames; i++) {
      signal.throwIfAborted();
      const off = 2 * i + (i >= 12 ? 5000 : 0);
      const gray = Uint8Array.from({ length: w * h }, (_, k) => {
        const x = (k % w) + off, y = Math.floor(k / w);
        return 128 + 40 * Math.sin(x / 7 + Math.sin(y / 9)) + 40 * Math.sin(y / 8 + Math.cos(x / 11 + (i >= 12 ? y / 5 : 0)));
      });
      await onFrame(from + i / 30, gray);
    }
  },
}));
/** A Worker that runs the real camera.worker.ts, a frame a turn. */
class FakeWorker extends EventTarget {
  scope = { onmessage: (_: { data: unknown }) => {}, postMessage: (m: unknown) => { answered++; this.dispatchEvent(new MessageEvent("message", { data: m })); } };
  ready = (async () => {
    vi.stubGlobal("self", this.scope);
    vi.resetModules();
    await import("./camera.worker");
  })();
  postMessage(data: unknown) {
    mostWaiting = Math.max(mostWaiting, ++sent - answered);
    this.ready = this.ready.then(() => new Promise((r) => setTimeout(r))).then(() => this.scope.onmessage({ data }));
  }
  terminate() {
    terminated++;
  }
}
vi.stubGlobal("Worker", FakeWorker);
const asset = { id: "a", kind: "video", name: "v", src: "v", duration: 1, width: 1280, height: 720, hasVideo: true, hasAudio: false } as Asset;

it("measures every frame against the one before it, in order, few at a time", async () => {
  const got = await cameraMoves(asset, 2, 3);
  expect(got).toMatchObject({ w: 512, h: 288 });
  expect(got.times).toHaveLength(24);
  expect(got.times[0]).toBe(2);
  expect(got.moves).toHaveLength(23);
  expect(got.moves.map((m, i) => (m ? 0 : i)).filter(Boolean)).toEqual([11]);
  for (const m of got.moves) if (m) expect(m.dx).toBeCloseTo(-2, 0);
  expect(mostWaiting).toBeLessThanOrEqual(10);
});

it("stops the worker when canceled, and measures again after", async () => {
  const cancel = new AbortController(), before = terminated;
  const answer = cameraMoves(asset, 0, 1, undefined, cancel.signal);
  setTimeout(() => cancel.abort(), 5);
  await expect(answer).rejects.toMatchObject({ name: "AbortError" });
  expect(terminated).toBe(before + 1);
  frames = 3;
  expect((await cameraMoves(asset, 0, 1)).moves).toHaveLength(2);
});

it("is never run on the main thread", () => {
  expect(readFileSync("src/state/ai.ts", "utf8")).not.toMatch(/cameraMove\b/);
});
