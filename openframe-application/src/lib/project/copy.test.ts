import { expect, it } from "vitest";
import { clipForAsset, createProject, createTextClip } from "./defaults";
import { bringSources, copyProject } from "./copy";

it("copies every edit independently while preserving internal references", () => {
  const p = createProject({ name: "Original" });
  p.tracks[0].clips.push(createTextClip("Hello", 0, 60));
  const copy = copyProject(p, " Alternate ");
  expect(copy.id).not.toBe(p.id);
  expect(copy.name).toBe("Alternate");
  expect(copy.tracks).toEqual(p.tracks);
  copy.tracks[0].name = "Changed";
  expect(p.tracks[0].name).toBe("Main");
});

it("rejects empty names and identities that could overwrite the source", () => {
  const p = createProject();
  expect(() => copyProject(p, " ")).toThrow();
  expect(() => copyProject(p, "x".repeat(121))).toThrow();
  expect(() => copyProject(p, "Other", p.id)).toThrow();
});

it("brings the media a pasted clip uses, once, and nothing else (ADR-155)", () => {
  const file = (id: string) => ({ id, kind: "video" as const, name: `${id}.mp4`, src: `${id}.mp4`, duration: 5, hasVideo: true, hasAudio: true });
  const from = { ...createProject(), assets: [file("used"), file("other")] };
  const clip = clipForAsset(from.assets[0], 0, from.fps);
  const to = bringSources(createProject(), from, [clip]);
  expect(to.assets.map((a) => a.id)).toEqual(["used"]);
  expect(bringSources(to, from, [clip])).toBe(to);
});
