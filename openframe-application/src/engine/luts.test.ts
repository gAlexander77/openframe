import { beforeEach, expect, it, vi } from "vitest";
import type { PlanItem } from "../lib/render/plan";
import { memoryOwners } from "./memory";

const h = vi.hoisted(() => ({ reads: [] as (() => void)[] }));
vi.mock("../platform", () => ({ platform: { blobFor: (src: string) => new Promise((done, fail) => h.reads.push(() => (src === "gone" ? fail(new Error("moved")) : done(new Blob(["LUT_3D_SIZE 2\n" + "0 0 0\n".repeat(8)]))))) } }));
const { loadPlanLuts, lutFor } = await import("./luts");

const plan = (src: string) => [{ kind: "adjust", grade: { lut: { src } } }] as unknown as PlanItem[];
const read = () => vi.waitFor(() => { expect(h.reads).toHaveLength(1); h.reads.pop()!(); });
beforeEach(() => { memoryOwners.endSession(); h.reads.length = 0; });

it("has a table again after a closing project dropped it, while it was read or since", async () => {
  const loaded = loadPlanLuts(plan("a"));
  memoryOwners.endSession(); // during the read
  await read();
  await read();
  await loaded;
  expect(lutFor("a")).toBeDefined();
  memoryOwners.endSession();
  expect(lutFor("a")).toBeUndefined();
  const again = loadPlanLuts(plan("a"));
  await read();
  await again;
  expect(lutFor("a")).toBeDefined();
});

it("goes on without a table that cannot be read, saying so once", async () => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  for (let i = 0; i < 2; i++) {
    const loaded = loadPlanLuts(plan("gone"));
    await read();
    await loaded;
  }
  expect(lutFor("gone")).toBeUndefined();
  expect(warn).toHaveBeenCalledTimes(1);
});