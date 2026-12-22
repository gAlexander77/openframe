// build_video's plan (ADR-158).
import { describe, expect, it } from "vitest";
import { createProject } from "./project/defaults";
import type { Project } from "./project/types";
import { planProblems, shotSource, shotTimes } from "./videoPlan";

const p: Project = {
  ...createProject(),
  assets: [
    { id: "v", kind: "video", name: "sea.mp4", src: "sea.mp4", duration: 10, width: 1920, height: 1080, hasVideo: true, hasAudio: true },
    { id: "s", kind: "audio", name: "song.mp3", src: "song.mp3", duration: 60, hasVideo: false, hasAudio: true },
  ],
};

describe("planProblems", () => {
  it("passes a sound plan", () => {
    expect(planProblems({ shots: [{ asset_id: "v", line: "Look." }, { color: "#000", title: "End", transition: "dissolve" }], music: { style: "ambient", drop_at_shot: 1 } }, p)).toEqual([]);
  });
  it("names every bad shot at once", () => {
    const got = planProblems({ shots: [{ transition: "dissolve", color: "#000", region: { x: 0, y: 0, w: 1, h: 1 } }, { asset_id: "nope" }, { asset_id: "v", in: 12, beats: 2, duration: 3, sound: "quack", transition: "swirl" }, { asset_id: "s", line: " " }, { asset_id: "v", file: "x.mp4", to_region: { x: 0, y: 0, w: 1, h: 1 } }] }, p);
    for (const part of ["shots[0]: a color has no picture", "shots[0]: the first shot", "shots[1]: no asset nope", "shots[2]: in 12 is past the end", "beats or duration", "no sound effect quack", "no transition swirl", "shots[3]: song.mp3 is sound only", "shots[3]: line has no words", "shots[4] needs one of", "shots[4]: to_region needs region", "beats need music"]) expect(got.join("\n")).toContain(part);
    expect(planProblems({ shots: [] }, p)).toEqual(["shots needs at least one shot"]);
    expect(planProblems({ shots: [{ asset_id: "v", beats: 2 }], music: { asset_id: "s", drop_at_shot: 1 } }, p)).toHaveLength(3);
  });
});

describe("shotTimes", () => {
  it("gives a line the room it needs, and leaves nothing empty", () => {
    const t = shotTimes([{ line: "a" }, { duration: 2 }, { line: "b", duration: 5 }, {}], [2, undefined, 1, undefined]);
    expect(t.map((x) => [x.start, x.end])).toEqual([[0, 2.45], [2.45, 4.45], [4.45, 9.45], [9.45, 12.45]]);
    expect(t.map((x) => x.line)).toEqual([0.15, undefined, 4.6, undefined]);
  });
  it("keeps a shot in beats on the beat when its line runs over", () => {
    expect(shotTimes([{ beats: 4 }, { beats: 2, line: "long" }], [undefined, 1.3], 0.5).map((x) => x.end)).toEqual([2, 4]);
  });
});

describe("shotSource", () => {
  it("reads earlier, then slower, then says what is missing", () => {
    expect(shotSource({ duration: 10 }, 2, 3)).toEqual({ in: 2, speed: 1, short: 0 });
    expect(shotSource({ duration: 10 }, 9, 3)).toEqual({ in: 7, speed: 1, short: 0 });
    expect(shotSource({ duration: 2 }, 0, 2.5)).toEqual({ in: 0, speed: 0.8, short: 0 });
    expect(shotSource({ duration: 1 }, 0, 5)).toMatchObject({ in: 0, speed: 0.6, short: 3.333 });
  });
});
