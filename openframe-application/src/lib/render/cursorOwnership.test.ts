import { expect, it, vi } from "vitest";
import type { VideoSampleSink, EncodedPacketSink, VideoSample } from "mediabunny";
import { ReverseCursor, VideoCursor } from "../../engine/cursor";
const keys = { getKeyPacket: async () => ({ timestamp: 0 }) } as unknown as EncodedPacketSink;
it("lends the prepared head and closes it exactly once on advancing and disposal", async () => {
  const samples = [0, 1].map(timestamp => ({ timestamp, duration: 1, close: vi.fn() }));
  const sink = { async *samples() { for (const s of samples) yield s; } } as unknown as VideoSampleSink;
  const c = new VideoCursor(sink, keys, 0);
  expect(await c.frameAt(0)).toBe(samples[0]);
  expect(await c.frameAt(0.5)).toBe(samples[0]);
  expect(samples[0].close).not.toHaveBeenCalled();
  await c.frameAt(1);
  expect(samples[0].close).toHaveBeenCalledTimes(1);
  c.dispose(); c.dispose();
  await c.frameAt(2);
  expect(samples[1].close).toHaveBeenCalledTimes(1);
});
it("closes an arriving sample when disposal interrupts preroll", async () => {
  let deliver!: (s: VideoSample) => void;
  const pending = new Promise<VideoSample>(r => { deliver = r; });
  const arrived = { timestamp: 0, duration: 1, close: vi.fn() } as unknown as VideoSample;
  const ended = vi.fn();
  const sink = { async *samples() { try { yield await pending; } finally { ended(); } } } as unknown as VideoSampleSink;
  const c = new VideoCursor(sink, keys, 0);
  const preparing = c.frameAt(0);
  await new Promise(r => setTimeout(r, 0));
  c.dispose(); deliver(arrived);
  expect(await preparing).toBeNull();
  await c.frameAt(1);
  expect(arrived.close).toHaveBeenCalledTimes(1);
  expect(ended).toHaveBeenCalledTimes(1);
});

it("closes completed reverse prefetches when skipped or disposed and releases the input once", async () => {
  const bitmaps: { width: number; height: number; close: ReturnType<typeof vi.fn> }[] = [];
  const samples: { close: ReturnType<typeof vi.fn> }[] = [];
  vi.stubGlobal("createImageBitmap", vi.fn(async () => { const bitmap = { width: 16, height: 16, close: vi.fn() }; bitmaps.push(bitmap); return bitmap; }));
  const sink = { async *samples(from: number) {
    for (let i = 0; i < 2; i++) {
      const sample = { timestamp: from + i / 30, duration: 1 / 30, displayWidth: 16, displayHeight: 16, rotation: 0, close: vi.fn(), toCanvasImageSource: () => ({ width: 16, height: 16 }) };
      samples.push(sample); yield sample;
    }
  } } as unknown as VideoSampleSink;
  const release = vi.fn();
  const cursor = new ReverseCursor(sink, keys, 0, { width: 16, height: 16 }, { budget: 4096 }, release);
  try {
    await cursor.frameAt(10);
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(bitmaps.length).toBe(4);
    await cursor.frameAt(1); // The finished prefetch at ~10 s is discarded.
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(bitmaps.length).toBe(8);
    cursor.dispose(); cursor.dispose();
    await cursor.frameAt(0);
    expect(bitmaps.every(b => b.close.mock.calls.length === 1)).toBe(true);
    expect(samples.every(s => s.close.mock.calls.length === 1)).toBe(true);
    expect(release).toHaveBeenCalledTimes(1);
  } finally { cursor.dispose(); vi.unstubAllGlobals(); }
});

it("knows a reversed file's last frame past its end: one picture, decoded once (ADR-185)", async () => {
  vi.stubGlobal("createImageBitmap", vi.fn(async () => ({ width: 16, height: 16, close: vi.fn() })));
  let decoded = 0;
  const sink = { async *samples(from: number, to: number) {
    if (to > 9) decoded++;
    for (let i = Math.max(0, Math.floor(from)); i < Math.min(10, to); i++) yield { timestamp: i, duration: 1, displayWidth: 16, displayHeight: 16, rotation: 0, close: vi.fn(), toCanvasImageSource: () => ({ width: 16, height: 16 }) };
  } } as unknown as VideoSampleSink;
  const c = new ReverseCursor(sink, keys, 0, { width: 16, height: 16 });
  try {
    // The last frame is 9: the two after it in the file are not there.
    const got = await c.framesAt([11.25, 10.25, 9.25, 8.25, 7.25]);
    expect(new Set(got).size).toBe(3);
    expect(got[0]).toBe(got[2]);
    expect(decoded).toBe(1);
  } finally { c.dispose(); vi.unstubAllGlobals(); }
});

it("lends several frames as copies, keeps no more of the decoder's than its head, and copies each once (ADR-185)", async () => {
  const bitmaps: { close: ReturnType<typeof vi.fn> }[] = [], samples: { close: ReturnType<typeof vi.fn> }[] = [];
  vi.stubGlobal("createImageBitmap", vi.fn(async () => { const b = { width: 16, height: 16, close: vi.fn() }; bitmaps.push(b); return b; }));
  const open = () => samples.filter((s) => !s.close.mock.calls.length).length;
  let most = 0;
  const sink = { async *samples(from: number) {
    for (let i = Math.floor(from); i < 8; i++) {
      const sample = { timestamp: i, duration: 1, displayWidth: 16, displayHeight: 16, rotation: 0, close: vi.fn(), toCanvasImageSource: () => ({ width: 16, height: 16 }) };
      samples.push(sample);
      most = Math.max(most, open());
      yield sample;
    }
  } } as unknown as VideoSampleSink;
  const c = new VideoCursor(sink, keys, 0);
  try {
    const first = await c.framesAt([0, 1, 2, 3, 4]), second = await c.framesAt([1, 2, 3, 4, 5]);
    expect(second.slice(0, 4)).toEqual(first.slice(1));
    expect(second[0]).toBe(first[1]);
    expect(bitmaps.map((b) => b.close.mock.calls.length)).toEqual([1, 0, 0, 0, 0, 0]);
    // Past the file's end its last frame is one frame, however often it is asked for.
    expect(new Set(await c.framesAt([6, 7, 8, 9])).size).toBe(2);
    expect(most).toBeLessThanOrEqual(2);
    c.dispose();
    await c.frameAt(0);
    expect(bitmaps.every((b) => b.close.mock.calls.length === 1)).toBe(true);
    expect(open()).toBe(0);
  } finally { c.dispose(); vi.unstubAllGlobals(); }
});
