import { describe, expect, it } from "vitest";
import { createProject } from "./defaults";
import { projectSummary } from "./summary";
import type { Asset } from "./types";

describe("projectSummary", () => {
  it("lists a project from the project alone", () => {
    const p = { ...createProject({ name: "Cut short" }), updatedAt: 5 };
    expect(projectSummary(p)).toEqual({ id: p.id, name: "Cut short", updatedAt: 5, width: p.width, height: p.height, duration: 0, clips: 0 });
  });
  it("says with which covers its picture was made", () => {
    const covers = (...off: boolean[]) => projectSummary({ ...createProject(), assets: [{ id: "a", hideFaces: { style: "blur", looked: [], faces: off.map((x, i) => ({ id: `f${i}`, path: [], ...(x ? { off: true as const } : {}) })) } } as unknown as Asset] }).covers;
    expect([covers(), covers(false), covers(false, true), covers(true, false), covers(false, false)]).toEqual(["a 0", "a 1", "a 2 f1", "a 2 f0", "a 2"]);
  });
});
