import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";
import { denoise } from "../lib/analysis/denoise";
import { encodeWav } from "../lib/wav";
import { denoiseWav } from "./denoise";

/** A Worker that runs the real denoise.worker.ts, once `start` lets it. */
const made: { terminated: boolean; started: boolean }[] = [];
let start = Promise.resolve();
class FakeWorker extends EventTarget {
  terminated = false;
  started = false;
  constructor() {
    super();
    made.push(this);
  }
  async postMessage(data: unknown) {
    await start;
    if (this.terminated) return;
    this.started = true;
    const scope = { onmessage: (_: { data: unknown }) => {}, postMessage: (m: unknown) => this.dispatchEvent(new MessageEvent("message", { data: m })) };
    vi.stubGlobal("self", scope);
    vi.resetModules();
    await import("./denoise.worker");
    scope.onmessage({ data });
  }
  terminate() {
    this.terminated = true;
  }
}
vi.stubGlobal("Worker", FakeWorker);
afterEach(() => void (start = Promise.resolve()));

const rate = 8000;
const sound = [0, 1].map((c) => Float32Array.from({ length: rate }, (_, i) => 0.02 * Math.sin(i * (7 + c)) + (i > 3000 && i < 6000 ? 0.4 * Math.sin(i / 5) : 0)));

it("cleans the sound in a worker, to the same file as before", async () => {
  expect(await denoiseWav(sound, rate, 0.75)).toEqual(encodeWav(denoise(sound, { strength: 0.75 }), rate));
  expect(made.at(-1)!.started).toBe(true);
});

it("stops the worker when canceled, and works again after", async () => {
  let go = () => {};
  start = new Promise((r) => (go = r));
  const cancel = new AbortController();
  const answer = denoiseWav(sound, rate, 0.75, cancel.signal);
  await vi.waitFor(() => expect(made.length).toBeGreaterThan(0));
  await Promise.resolve();
  cancel.abort();
  await expect(answer).rejects.toThrow("Canceled");
  expect(made.at(-1)!.terminated).toBe(true);
  go();
  expect((await denoiseWav(sound, rate, 0.75)).length).toBe(44 + rate * 4);
});

// Minutes of stereo take seconds: on the main thread that froze the editor (ADR-160).
it("is never run on the main thread", () => {
  expect(readFileSync("src/state/ai.ts", "utf8")).not.toMatch(/from "\.\.\/lib\/analysis\/denoise"/);
});