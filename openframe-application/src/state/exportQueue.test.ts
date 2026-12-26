import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { defaultExportSettings, planExport } from "../lib/export";
import { clipForAsset, createProject } from "../lib/project/defaults";
import type { Asset, FaceHiding } from "../lib/project/types";
import type { ExportTarget } from "../platform/types";

const made = vi.hoisted(() => ({ exportProject: vi.fn() }));
vi.mock("../engine/export", () => made);
vi.mock("../engine/gif", () => ({ exportGif: vi.fn() }));
vi.mock("./toast", () => ({ toast: vi.fn() }));
vi.mock("../platform", () => ({ platform: { kind: "desktop", keptExports: { list: vi.fn(), open: vi.fn(), forget: vi.fn() } } }));

import { platform } from "../platform";
import { cancelQueued, clearFinished, enqueue, exportQueue, forgetStopped, restoreQueue, resumeStopped, sayBare } from "./exportQueue";
import { store } from "./store";

const project = createProject({ name: "Cut" });
const plan = planExport(project, defaultExportSettings(project), { inPoint: null, outPoint: null });
const abort = vi.fn(async () => undefined);
const target = (name: string, keep?: ExportTarget["keep"]): ExportTarget => ({
  writable: { abort } as unknown as ExportTarget["writable"],
  displayName: `C:/Videos/${name}`,
  reveal: async () => undefined,
  keep,
});
const kept = vi.mocked(platform.keptExports!);
const states = () => exportQueue().map((x) => [x.name, x.state]);

beforeEach(() => {
  made.exportProject.mockImplementation(async () => ({ bytes: 1 }));
  kept.list.mockResolvedValue([{ key: "1-1", name: "a.mp4", detail: "1080p" }, { key: "2-2", name: "b.mp4", detail: "4K" }]);
  kept.forget.mockResolvedValue(undefined);
});
afterEach(async () => {
  for (const x of exportQueue()) if (x.state === "stopped") await forgetStopped(x.jobId);
  await vi.waitFor(() => {
    clearFinished();
    expect(exportQueue()).toEqual([]);
  });
  vi.clearAllMocks();
});

it("writes a queued export down with all it takes to make it again", async () => {
  const keep = vi.fn(async (_name: string, _detail: string, _job: string) => "9-9");
  await enqueue("Cut", project.id, { project, plan, target: target("Cut.mp4", keep), srt: "1" }).done;
  const [name, , job] = keep.mock.calls[0];
  expect(name).toBe("Cut.mp4");
  expect(JSON.parse(job)).toEqual(JSON.parse(JSON.stringify({ project, plan, srt: "1" })));
});

it("exports all the same when it cannot be written down", async () => {
  const keep = async () => {
    throw new Error("The disk is full.");
  };
  const { path } = await enqueue("Cut", project.id, { project, plan, target: target("Cut.mp4", keep) }).done;
  expect(path).toBe("C:/Videos/Cut.mp4");
});

it("lists what an earlier run left, and makes one only when asked", async () => {
  await restoreQueue();
  expect(states()).toEqual([["a.mp4", "stopped"], ["b.mp4", "stopped"]]);
  expect(made.exportProject).not.toHaveBeenCalled();
  clearFinished();
  expect(exportQueue()).toHaveLength(2);

  kept.open.mockResolvedValue({ target: target("b.mp4"), job: JSON.stringify({ project, plan, srt: null }) });
  await resumeStopped("2-2");
  await vi.waitFor(() => expect(states()).toEqual([["a.mp4", "stopped"], ["b.mp4", "done"]]));
  expect(made.exportProject.mock.calls[0].slice(0, 2)).toEqual([project, plan]);
});

it("says of one added before faces were hidden that they are bare in it", async () => {
  const asset: Asset = { id: "a", kind: "video", name: "a.mp4", src: "a.mp4", duration: 4, width: 1920, height: 1080, fps: 30, hasVideo: true, hasAudio: false };
  const with_ = (hideFaces?: FaceHiding) => ({ ...project, assets: [{ ...asset, hideFaces }], tracks: [{ ...project.tracks[0], clips: [clipForAsset(asset, 0, project.fps)] }] });
  const hiding: FaceHiding = { style: "blur", looked: [[0, 4]], faces: [] };
  let go = () => {};
  made.exportProject.mockImplementationOnce(() => new Promise((ok) => (go = () => ok({ bytes: 1 }))));
  store.load(with_());
  const first = enqueue("Cut", project.id, { project, plan, target: target("Empty.mp4") }), waiting = enqueue("Cut", project.id, { project: store.document(), plan, target: target("Bare.mp4") });
  expect(sayBare()).toBe(0);
  store.edit("Hide faces", () => with_(hiding));
  expect(sayBare()).toBe(1);
  enqueue("Cut", project.id, { project: store.document(), plan, target: target("Hidden.mp4") });
  expect(sayBare()).toBe(1);
  expect(exportQueue().map((x) => !!x.message)).toEqual([false, true, false]);
  await vi.waitFor(() => expect(states()[0]).toEqual(["Empty.mp4", "running"]));
  go();
  await first.done;
  // Said with the file as well.
  expect((await waiting.done).result.note).toMatch(/before faces were hidden/);
  expect(exportQueue()[1].message).toMatch(/before faces were hidden/);
  await vi.waitFor(() => expect(states()[2]).toEqual(["Hidden.mp4", "done"]));
  expect(exportQueue()[2].message).toBeUndefined();
});

it("keeps one whose folder is gone and says why", async () => {
  await restoreQueue();
  kept.open.mockRejectedValue("E:/Videos/a.mp4.part: The system cannot find the path");
  await resumeStopped("1-1");
  expect(exportQueue()[0]).toMatchObject({ state: "stopped", message: expect.stringContaining("cannot find the path") });
});

it("lets go of the file of one that cannot be read", async () => {
  await restoreQueue();
  kept.open.mockResolvedValue({ target: target("a.mp4"), job: "{" });
  await resumeStopped("1-1");
  expect(exportQueue()[0]).toMatchObject({ jobId: "1-1", state: "stopped", message: expect.stringContaining("JSON") });
  expect(abort).toHaveBeenCalled();
});

it("holds on to one that failed, to be made once what stopped it is put right", async () => {
  made.exportProject.mockRejectedValueOnce(new Error("The media is missing."));
  await enqueue("Cut", project.id, { project, plan, target: target("Cut.mp4", async () => "9-9") }).done.catch(() => undefined);
  await vi.waitFor(() => expect(exportQueue()[0]).toMatchObject({ jobId: "9-9", state: "stopped", message: "The media is missing." }));
  expect(kept.forget).not.toHaveBeenCalled();

  kept.open.mockResolvedValue({ target: target("Cut.mp4", async () => "9-9"), job: JSON.stringify({ project, plan, srt: null }) });
  await resumeStopped("9-9");
  await vi.waitFor(() => expect(states()).toEqual([["Cut.mp4", "done"]]));

  // Not written down, there is nothing to make it from again.
  made.exportProject.mockRejectedValueOnce(new Error("The disk is full."));
  enqueue("Cut", project.id, { project, plan, target: target("Cut 2.mp4") });
  await vi.waitFor(() => expect(states().at(-1)).toEqual(["Cut 2.mp4", "failed"]));
});

it("forgets one a person canceled", async () => {
  made.exportProject.mockImplementationOnce((_p, _plan, _target, _progress, signal: AbortSignal) => new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason))));
  const { jobId } = enqueue("Cut", project.id, { project, plan, target: target("Cut.mp4", async () => "9-9") });
  await vi.waitFor(() => expect(states()).toEqual([["Cut.mp4", "running"]]));
  cancelQueued(jobId);
  await vi.waitFor(() => expect(kept.forget).toHaveBeenCalledWith("9-9"));
  expect(states()).toEqual([["Cut.mp4", "canceled"]]);
});
