import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { defaultExportSettings, planExport } from "../lib/export";
import { createProject } from "../lib/project/defaults";
import type { ExportTarget } from "../platform/types";

const made = vi.hoisted(() => ({ exportProject: vi.fn() }));
vi.mock("../engine/export", () => made);
vi.mock("../engine/gif", () => ({ exportGif: vi.fn() }));
vi.mock("./toast", () => ({ toast: vi.fn() }));
vi.mock("../platform", () => ({ platform: { kind: "desktop", keptExports: { list: vi.fn(), open: vi.fn(), forget: vi.fn() } } }));

import { platform } from "../platform";
import { clearFinished, enqueue, exportQueue, forgetStopped, restoreQueue, resumeStopped } from "./exportQueue";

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
  made.exportProject.mockResolvedValue({ bytes: 1 });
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
  const keep = vi.fn(async (_name: string, _detail: string, _job: string) => undefined);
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
  await vi.waitFor(() => expect(exportQueue().at(-1)).toMatchObject({ name: "a.mp4", state: "failed" }));
  expect(abort).toHaveBeenCalled();
});
