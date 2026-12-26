import { readdirSync, readFileSync } from "node:fs";
import { expect, it } from "vitest";

// An encoder given a canvas on the GPU can read it half drawn, and nothing
// reports it (ADR-161). Only a real GPU shows the damage
// (scripts/drive/export-intact.js), so this holds the rule: a canvas that is
// encoded is a 2D one kept in memory, and WebGL pictures are read back.
/** The canvases a source file gives an encoder that may be on the GPU. */
function onTheGpu(code: string): string[] {
  const given = [...code.matchAll(/new (?:CanvasSource|VideoFrame|VideoSample)\(\s*([\w.]*canvas\w*)/gi)].map((m) => m[1]);
  return given.filter((name) => !new RegExp(`\\b${name.replace(/\./g, "\\.")}\\.getContext\\("2d", \\{[^}]*willReadFrequently: true`).test(code));
}

it("knows a canvas in memory from one on the GPU", () => {
  expect(onTheGpu(`const ctx = canvas.getContext("2d", { willReadFrequently: true })!; new CanvasSource(canvas, {})`)).toEqual([]);
  expect(onTheGpu(`const ctx = canvas.getContext("2d")!; new CanvasSource(canvas, {})`)).toEqual(["canvas"]);
  expect(onTheGpu(`new CanvasSource(comp.canvas, {})`)).toEqual(["comp.canvas"]);
  expect(onTheGpu(`new VideoSample(await comp.finishRead(read), {})`)).toEqual([]);
});

it("no encoder is given a canvas on the GPU", () => {
  // hdr.ts makes decoded frames, which are drawn again and never encoded as
  // they are (hdr.js looks for damage in them).
  const files = readdirSync("src/engine").filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts") && f !== "hdr.ts");
  expect(files.flatMap((f) => onTheGpu(readFileSync(`src/engine/${f}`, "utf8")).map((name) => `${f}: ${name}`))).toEqual([]);
});