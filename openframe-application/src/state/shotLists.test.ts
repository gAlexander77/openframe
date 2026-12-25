import { beforeEach, expect, it, vi } from "vitest";

const saved = new Map<string, string>();
vi.stubGlobal("localStorage", { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => void saved.set(k, v) });
/** The module as a new session loads it. */
const session = async () => {
  vi.resetModules();
  return import("./shotLists");
};
const file = { src: "C:/clips/a.mp4", size: 100, duration: 9 }, how = { sensitivity: 0.5 };
const list = { shots: [{ start: 0, end: 4 }, { start: 4, end: 9, cuts: [6.1] }], every: [4, 6.1] };
beforeEach(() => saved.clear());

it("knows a file's shots in the next session", async () => {
  (await session()).keepShotList(file, how, list);
  expect((await session()).shotListOf(file, how)).toEqual(list);
});

it("does not take a replaced file, or other settings, for the same", async () => {
  (await session()).keepShotList(file, how, list);
  const s = await session();
  expect(s.shotListOf({ ...file, size: 101 }, how)).toBeUndefined();
  expect(s.shotListOf(file, { sensitivity: 0.9 })).toBeUndefined();
});

it("drops the oldest files from storage, never the newest", async () => {
  const s = await session(), long = { shots: list.shots, every: Array.from({ length: 20_000 }, (_, i) => i + 0.123) };
  for (let i = 0; i < 5; i++) s.keepShotList({ ...file, src: `${i}.mp4` }, how, long);
  expect(saved.get("ve.shotLists")!.length).toBeLessThanOrEqual(s.MOST);
  const next = await session();
  expect(next.shotListOf({ ...file, src: "0.mp4" }, how)).toBeUndefined();
  expect(next.shotListOf({ ...file, src: "4.mp4" }, how)).toEqual(long);
});

it("starts empty when what was saved cannot be read", async () => {
  for (const bad of ["{", "null", "[[1]]"]) {
    saved.set("ve.shotLists", bad);
    expect((await session()).shotListOf(file, how)).toBeUndefined();
  }
});