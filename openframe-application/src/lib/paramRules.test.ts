import { describe, expect, it } from "vitest";
import { runCommand } from "./commands";
import { createProject } from "./project/defaults";
import type { Project } from "./project/types";

type A = Record<string, unknown>;
const run = (p: Project, ...steps: [string, A][]) => steps.reduce((q, [c, a]) => runCommand(q, c, a), p);
const clips = (p: Project) => p.tracks.flatMap((t) => t.clips);

function setup() {
  let p = createProject();
  p.assets = [{ id: "v", kind: "video", name: "v.mp4", src: "v.mp4", duration: 20, width: 1920, height: 1080, fps: 30, hasVideo: true, hasAudio: true }];
  p = run(p, ["add_media_clip", { asset_id: "v", start: 0, duration: 4 }], ["add_text", { text: "Hi", start: 0, duration: 2 }], ["add_shape", { kind: "rounded_rectangle", start: 0, duration: 2 }]);
  const id = (type: string) => clips(p).find((c) => c.type === type)!.id;
  const video = id("video");
  p = run(p, ["add_effect", { clip_id: video, type: "blur" }], ["set_border", { clip_ids: [video] }]);
  const set = (clip: string, path: string, value: number, more: A = {}) => () => runCommand(p, "set_param", { clip_ids: [clip], path, value, ...more });
  return { video, text: id("text"), shape: id("color"), set };
}

describe("what set_param takes (ADR-152)", () => {
  it("sends the fields that move other clips to their own commands", () => {
    const { video, set } = setup();
    for (const [path, command] of [["start", "move_clip"], ["duration", "trim_clip"], ["in", "trim_clip mode slip"], ["speed", "set_speed"], ["speedCurve.points", "set_speed curve"], ["transitionOut.duration", "set_transition"], ["animIn.duration", "set_animation"]])
      expect(set(video, path, 1), path).toThrow(`use ${command}`);
  });

  it("refuses a path nothing reads, naming the one meant", () => {
    const { video, text, set } = setup();
    expect(set(video, "bogus", 1)).toThrow(/unknown parameter bogus/);
    expect(set(video, "transform.bogus", 1)).toThrow(/unknown parameter transform\.bogus/);
    expect(set(video, "transform.rotatoin", 1)).toThrow(/did you mean transform\.rotation\?/);
    expect(set(video, "scale", 1)).toThrow(/did you mean transform\.scale\?/);
    expect(set(video, "tranform.x", 1)).toThrow(/did you mean transform\.x\?/);
    expect(set(text, "volume", 1)).toThrow(/unknown parameter volume/);
  });

  it("refuses a value out of range, and one the file loader would change", () => {
    const { video, text, shape, set } = setup();
    for (const [id, path, value] of [
      [video, "opacity", 7], [video, "volume", -2], [video, "pan", 2], [video, "crop.left", 5], [video, "crop.top", -0.1], [video, "transform.scale", -1], [video, "fadeIn", -10], [video, "fadeOut", 2.5],
      [video, "eq.low", 40], [video, "adjust.exposure", 900], [video, "adjust.grain", -5], [video, "effects.0.amount", 1e6], [video, "border.width", -3], [text, "style.size", 0], [text, "style.weight", 5000], [shape, "shape.radius", -5], [shape, "shape.width", 1e6],
    ] as const) expect(set(id, path, value), `${path} ${value}`).toThrow();
  });

  it("still takes what is past the nominal range on purpose, and a part at its default", () => {
    const { video, text, shape, set } = setup();
    for (const [id, path, value] of [
      [video, "transform.x", 1.4], [video, "transform.y", -2], [video, "transform.scale", 12], [video, "transform.rotation", 1080], [video, "volume", 6], [video, "fadeIn", 15], [video, "crop.left", 0.4], [video, "crop.feather", 20], [video, "eq.mid", -12],
      [text, "style.weight", 300], [text, "style.lineHeight", 0.9], [shape, "shape.radius", 0], [shape, "shape.draw", 1], [shape, "shape.radius", 0.5],
    ] as const) expect(set(id, path, value), `${path} ${value}`).not.toThrow();
    expect(set(video, "opacity", 2, { at: 1, hold: true })).toThrow(/0\.\.1/);
  });
});
