import { describe, expect, it } from "vitest";
import { runCommand } from "./commands";
import { adjustRgb, gradeCube, LUT_POINTS, type GradedClip } from "./gradeLut";
import { applyLut, formatCube, identityLut, parseCube } from "./lut";
import { findClip } from "./project/ops";
import { createProject } from "./project/defaults";
import type { Adjust, Project } from "./project/types";

const NONE: Adjust = {
  exposure: 0, brightness: 0, contrast: 0, saturation: 0, vibrance: 0, temperature: 0, tint: 0, highlights: 0,
  shadows: 0, whites: 0, blacks: 0, hue: 0, fade: 0, sharpen: 0, vignette: 0, grain: 0,
};
const near = (got: number[], want: number[]) => got.forEach((v, i) => expect(v, `${got} for ${want}`).toBeCloseTo(want[i], 3));

const film = () => {
  const p = runCommand(createProject(), "add_adjustment_clip", { start: 0, duration: 4 });
  return { p, id: p.tracks.flatMap((t) => t.clips)[0].id };
};
const slide = (p: Project, id: string, values: Partial<Adjust>) =>
  Object.entries(values).reduce((q, [key, value]) => runCommand(q, "set_param", { clip_ids: [id], path: `adjust.${key}`, value }), p);
const clipOf = (p: Project, id: string) => findClip(p, id)!.clip as GradedClip;

describe("adjustRgb, the shader's color on the CPU", () => {
  it("changes nothing with nothing set, and does what each slider says", () => {
    near(adjustRgb([0.2, 0.5, 0.8], NONE), [0.2, 0.5, 0.8]);
    near(adjustRgb([0.2, 0.2, 0.2], { ...NONE, exposure: 50 }), [0.4, 0.4, 0.4]);
    near(adjustRgb([0.3, 0.6, 0.1], { ...NONE, saturation: -100 }), [0.5001, 0.5001, 0.5001]);
    near(adjustRgb([0, 0.5, 1], { ...NONE, contrast: 100 }), [0, 0.5, 1]);
    near(adjustRgb([0.5, 0.5, 0.5], { ...NONE, temperature: 100 }), [0.6, 0.5, 0.4]);
    // Half a turn of the hue: gray stays, a color goes to its opposite.
    near(adjustRgb([0.5, 0.5, 0.5], { ...NONE, hue: 180 }), [0.5, 0.5, 0.5]);
    const turned = adjustRgb([0.7, 0.4, 0.4], { ...NONE, hue: 180 });
    expect(turned[0]).toBeLessThan(turned[1]);
  });
  it("fades a highlight from past white, as the shader does", () => {
    // Clamped before the fade, this white would come out at 0.94.
    near(adjustRgb([1, 1, 1], { ...NONE, exposure: 25, fade: 100 }), [1, 1, 1]);
    near(adjustRgb([1, 1, 1], { ...NONE, fade: 100 }), [0.94, 0.94, 0.94]);
    near(adjustRgb([0, 0, 0], { ...NONE, fade: 100 }), [0.12, 0.12, 0.12]);
  });
});

it("carries the curves over the hue into the LUT: one color changes, the others and gray stay (ADR-185)", () => {
  const { p, id } = film();
  const q = runCommand(p, "set_curve", { clip_id: id, channel: "hueSat", points: [[0, 0.5], [0.167, 0.5], [0.333, 0], [0.5, 0.5], [0.833, 0.5]] });
  const cube = gradeCube(q, clipOf(q, id), 0)!.lut;
  near(applyLut(cube, [0.25, 0.75, 0.25]), [0.5, 0.5, 0.5]);
  for (const c of [[0.75, 0.25, 0.25], [0.25, 0.25, 0.75], [0.5, 0.5, 0.5]] as [number, number, number][]) near(applyLut(cube, c), c);
  const off = runCommand(q, "set_curve", { clip_id: id, channel: "hueSat", points: [[0, 0.5], [0.5, 0.5]] });
  expect(() => runCommand(q, "set_curve", { clip_id: id, channel: "hueSat", points: [[0, 0.2], [0.5, 0.5], [1, 0.8]] })).toThrow(/hue 0 and hue 1 are the same color/);
  expect(clipOf(off, id).adjust.curves).toBeUndefined();
  expect(gradeCube(off, clipOf(off, id), 0)).toBeNull();
});

describe("gradeCube", () => {
  it("is null for a clip whose color changes nothing, a vignette included", () => {
    const { p, id } = film();
    expect(gradeCube(p, clipOf(p, id), 0)).toBeNull();
    expect(gradeCube(p, clipOf(slide(p, id, { vignette: 50 }), id), 0)).toBeNull();
  });
  it("holds the color at every grid point, survives the file, and names what it leaves out", () => {
    let { p, id } = film();
    p = slide(p, id, { contrast: 20, temperature: 30, vignette: 40, grain: 10 });
    p = runCommand(p, "set_curve", { clip_id: id, channel: "luma", points: [[0, 0], [0.25, 0.2], [0.75, 0.85], [1, 1]] });
    const { lut, leftOut, moving } = gradeCube(p, clipOf(p, id), 0)!;
    expect(leftOut).toEqual(["vignette", "grain"]);
    expect(moving).toBe(false);
    const read = parseCube(formatCube(lut));
    expect([read.kind, read.size]).toEqual(["3d", LUT_POINTS]);
    // Red fastest: the point one step along red, two along green.
    const i = (2 * LUT_POINTS + 1) * 3;
    near(applyLut(read, [1 / 32, 2 / 32, 0]), [...lut.data.slice(i, i + 3)]);
  });
  it("takes a moving color at the frame asked for, and says it moves", () => {
    let { p, id } = film();
    p = runCommand(p, "set_keyframes", { clip_ids: [id], path: "adjust.exposure", keys: [{ at: 0, value: 0 }, { at: 2, value: 50 }] });
    expect(gradeCube(p, clipOf(p, id), 0)).toBeNull();
    const at2 = gradeCube(p, clipOf(p, id), 60)!;
    expect(at2.moving).toBe(true);
    near(applyLut(at2.lut, [0.25, 0.25, 0.25]), [0.5, 0.5, 0.5]);
    // A vignette that moves is not in the LUT, so nothing in the LUT moves.
    const other = film();
    p = runCommand(slide(other.p, other.id, { contrast: 20 }), "set_keyframes", { clip_ids: [other.id], path: "adjust.vignette", keys: [{ at: 0, value: 0 }, { at: 2, value: 50 }] });
    expect(gradeCube(p, clipOf(p, other.id), 0)!.moving).toBe(false);
  });
  it("bakes in the clip's own LUT, and refuses when its file cannot be read", () => {
    const start = film();
    const invert = identityLut("3d", 2);
    invert.data.forEach((v, i) => (invert.data[i] = 1 - v));
    const p = runCommand({ ...start.p, luts: [{ id: "lut1", name: "invert.cube", src: "x", kind: "3d", size: 2 }] }, "apply_lut", { clip_id: start.id, lut_id: "lut1" });
    near(applyLut(gradeCube(p, clipOf(p, start.id), 0, invert)!.lut, [0.25, 0.5, 1]), [0.75, 0.5, 0]);
    expect(() => gradeCube(p, clipOf(p, start.id), 0)).toThrow(/could not be read/);
  });
});
