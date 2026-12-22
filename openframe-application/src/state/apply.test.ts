import { describe, expect, it } from "vitest";
import { createColorClip, createProject } from "../lib/project/defaults";
import { MADE_TEXT, madeText } from "./apply";

describe("Text tab cards made by a command", () => {
  it("adds each at the playhead and says which clips are new", () => {
    const p = createProject({ width: 1080, height: 1920 });
    p.tracks[0].clips = [createColorClip("#222222", 0, 300)];
    // Credits measure their lines on a canvas, which only a browser has: the drive adds them.
    for (const key of Object.keys(MADE_TEXT).filter((k) => k !== "credits")) {
      const r = madeText(p, key, 30)!;
      expect(r.clipIds.length, key).toBeGreaterThan(0);
      expect(r.clipIds).not.toContain(p.tracks[0].clips[0].id);
    }
    const counter = madeText(p, "counter", 30)!;
    const c = counter.project.tracks.flatMap((t) => t.clips).find((x) => x.id === counter.clipIds[0])!;
    // On a tall canvas the number sits in the upper third, as titles do.
    expect(c).toMatchObject({ type: "text", start: 30, counter: { from: 0, to: 100 }, transform: { y: -0.22 } });
    expect(madeText(p, "nope", 0)).toBeNull();
  });
});
