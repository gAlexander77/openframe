import { beforeEach, expect, it, vi } from "vitest";
const ipc = vi.hoisted(() => ({ invoke: vi.fn() }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: ipc.invoke, convertFileSrc: vi.fn(), Channel: class { onmessage?: (value: unknown) => void } }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));
vi.mock("@tauri-apps/api/webview", () => ({ getCurrentWebview: vi.fn() }));
vi.mock("@tauri-apps/plugin-dialog", () => ({ open: vi.fn() }));
import { desktop } from "./desktop";
beforeEach(() => { ipc.invoke.mockReset(); ipc.invoke.mockResolvedValue(undefined); });
it("calls every describer command, maps maxTokens, and delivers prepare progress through on_progress", async () => {
  await desktop.describer!.status(); expect(ipc.invoke).toHaveBeenLastCalledWith("describer_status");
  const progress = vi.fn(); await desktop.describer!.prepare(progress);
  expect(ipc.invoke).toHaveBeenLastCalledWith("describer_prepare", { on_progress: expect.any(Object) });
  const channel = ipc.invoke.mock.calls.at(-1)![1].on_progress;
  channel.onmessage({ stage: "model", fraction: 0.5, bytes: 10, total: 20 }); expect(progress).toHaveBeenCalledWith({ stage: "model", fraction: 0.5, bytes: 10, total: 20 });
  await desktop.describer!.ask({ images: ["jpeg"], prompt: "question", maxTokens: 300, schema: { type: "object" } });
  expect(ipc.invoke).toHaveBeenLastCalledWith("describer_ask", { request: { images: ["jpeg"], prompt: "question", max_tokens: 300, schema: { type: "object" } } });
  await desktop.describer!.ask({ images: [], prompt: "q" }); expect(ipc.invoke.mock.calls.at(-1)![1].request).toMatchObject({ schema: null, max_tokens: null });
  await desktop.describer!.stop(); expect(ipc.invoke).toHaveBeenLastCalledWith("describer_stop");
});
it("uses path, times, width and json exactly for native frames and persistence", async () => {
  await desktop.shotlog!.frames("source.mp4", [1, 2, 3], 768); expect(ipc.invoke).toHaveBeenLastCalledWith("shotlog_frames", { path: "source.mp4", times: [1, 2, 3], width: 768 });
  await desktop.shotlog!.load("source.mp4"); expect(ipc.invoke).toHaveBeenLastCalledWith("shotlog_load", { path: "source.mp4" });
  await desktop.shotlog!.save("source.mp4", "{}"); expect(ipc.invoke).toHaveBeenLastCalledWith("shotlog_save", { path: "source.mp4", json: "{}" });
});
it("measures with a numeric progress channel and cancels the job when its signal aborts", async () => {
  let resolve!: (v: unknown) => void;
  ipc.invoke.mockImplementation((name: string) => name === "shotlog_measure" ? new Promise(r => { resolve = r; }) : Promise.resolve());
  const abort = new AbortController(), progress = vi.fn();
  const task = desktop.shotlog!.measure("source.mp4", progress, abort.signal);
  expect(ipc.invoke).toHaveBeenLastCalledWith("shotlog_measure", { path: "source.mp4", job: expect.any(String), on_progress: expect.any(Object) });
  const { job, on_progress } = ipc.invoke.mock.calls[0][1]; on_progress.onmessage(0.3); expect(progress).toHaveBeenCalledWith(0.3);
  abort.abort(); expect(ipc.invoke).toHaveBeenLastCalledWith("shotlog_cancel", { job }); resolve({});
  await expect(task).rejects.toThrow();
  const count = ipc.invoke.mock.calls.length; abort.abort(); expect(ipc.invoke).toHaveBeenCalledTimes(count);
});
it("does not start an already canceled measurement and cleans up on native failure", async () => {
  const abort = new AbortController(); abort.abort();
  await expect(desktop.shotlog!.measure("a", vi.fn(), abort.signal)).rejects.toThrow(); expect(ipc.invoke).not.toHaveBeenCalled();
  const live = new AbortController(); ipc.invoke.mockRejectedValueOnce(new Error("decode failed"));
  await expect(desktop.shotlog!.measure("a", vi.fn(), live.signal)).rejects.toThrow("decode failed");
  live.abort(); expect(ipc.invoke).toHaveBeenCalledTimes(1);
});
it("hands a master's frames to its socket's worker, takes their memory back and passes on FFmpeg's words", async () => {
  const told: { open?: string; send?: string | Uint8Array; close?: true }[] = [];
  let worker!: { onmessage: (e: { data: unknown }) => void; terminate: ReturnType<typeof vi.fn> };
  vi.stubGlobal("Worker", class { onmessage = () => {}; terminate = vi.fn(); constructor() { worker = this; } postMessage(m: (typeof told)[number], transfer: Transferable[]) { told.push(structuredClone(m, { transfer })); } });
  try {
    ipc.invoke.mockImplementation(async (name: string) => (name === "master_begin" ? "ws://127.0.0.1:1/token" : { id: 7, displayName: "a.mov" }));
    const spec = { codec: "prores", width: 2, height: 2, fps: [30, 1], sound: false, alpha: false } as const;
    const open = async () => {
      const target = await desktop.createAgentExportTarget!("a", "mov");
      const made = target!.master!({ ...spec, fps: [30, 1] });
      await vi.waitFor(() => expect(told.at(-1)).toEqual({ open: "ws://127.0.0.1:1/token" }));
      worker.onmessage({ data: { opened: true } });
      return made;
    };
    let writer = await open();
    const frame = new Uint8Array([1, 2, 3]), written = writer.write(frame);
    expect(told.at(-1)).toEqual({ send: new Uint8Array([1, 2, 3]) });
    expect(frame.length).toBe(0); // moved, not copied
    const memory = new Uint8Array(3);
    worker.onmessage({ data: { answer: "", memory } });
    expect(await written).toBe(memory);
    const finished = writer.finish();
    worker.onmessage({ data: { answer: "1234" } });
    worker.onmessage({ data: { closed: true } });
    expect(await finished).toBe(1234);
    expect(worker.terminate).toHaveBeenCalled();

    writer = await open();
    const lost = writer.write(new Uint8Array(1));
    worker.onmessage({ data: { answer: "error: No space left on device" } });
    await expect(lost).rejects.toThrow("No space left on device");
    await expect(writer.write(new Uint8Array(1))).rejects.toThrow("No space left on device");
    const stopped = writer.stop();
    expect(told.at(-1)).toEqual({ close: true });
    worker.onmessage({ data: { closed: true } });
    await stopped;
  } finally {
    vi.unstubAllGlobals();
  }
});
