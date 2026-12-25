import { expect, it } from "vitest";
import { runCommand } from "./commands";
import { checkProject } from "./designCheck";
import { createProject } from "./project/defaults";
import { mainTrack, setReverse } from "./project/ops";
import type { Project } from "./project/types";
import { strayFrames } from "./strayFrames";

/** One clip of a file that cuts at 4 s and 8 s, at 30 fps. */
function film(clip: { in: number; duration: number }, speed = 1): Project {
  let p: Project = { ...createProject({ fps: { num: 30, den: 1 } }), assets: [{ id: "a", kind: "video", name: "a.mp4", src: "a.mp4", duration: 20, width: 1920, height: 1080, fps: 30, hasVideo: true, hasAudio: false }] };
  p = runCommand(p, "add_media_clip", { asset_id: "a", start: 1, ...clip });
  if (speed !== 1) p = runCommand(p, "set_speed", { clip_id: mainTrack(p).clips[0].id, speed });
  return p;
}
const cuts = { a: [{ at: 4 }, { at: 8 }] };
const seen = (p: Project) => strayFrames(p, cuts).map((s) => [s.edge, s.at, s.frames, s.cut]);

it("finds a few frames of the file's next or last shot at a clip's ends", () => {
  expect(seen(film({ in: 3.9, duration: 2 }))).toEqual([["start", 30, 3, 4]]);
  expect(seen(film({ in: 6, duration: 2.1 }))).toEqual([["end", 90, 3, 8]]);
  expect(seen(film({ in: 3.9, duration: 4.2 }))).toEqual([["start", 30, 3, 4], ["end", 153, 3, 8]]);
  // Backwards the file's later shot comes first.
  const p = film({ in: 6, duration: 2.1 });
  expect(seen(setReverse(p, mainTrack(p).clips[0].id, true))).toEqual([["start", 30, 3, 8]]);
  // Twice as fast, the same tenth of a second of the file is half the frames.
  expect(seen(film({ in: 3.8, duration: 4 }, 2)).map(([edge, , frames]) => [edge, frames])).toContainEqual(["start", 3]);
});

it("leaves alone a clip that starts or ends on the cut, or shows both shots on purpose", () => {
  expect(seen(film({ in: 4, duration: 4 }))).toEqual([]);
  expect(seen(film({ in: 3.5, duration: 2 }))).toEqual([]);
  expect(strayFrames(film({ in: 3.9, duration: 2 }), {})).toEqual([]);
  // A quick cut may be a flash inside the action: only a sliver counts.
  const quick = { a: [{ at: 4, quick: true }] };
  expect(strayFrames(film({ in: 3.9, duration: 2 }), quick)).toHaveLength(1);
  expect(strayFrames(film({ in: 3.8, duration: 2 }), quick)).toEqual([]);
});

it("takes a file's own cut on a beat for a cut of the edit, not a sliver beside one", () => {
  // Starts at 1 s; the file cuts 6 frames in, at frame 36.
  const p = film({ in: 3.8, duration: 2 });
  expect(strayFrames(p, cuts)).toHaveLength(1);
  expect(strayFrames(p, cuts, [6, 36])).toEqual([]);
  expect(strayFrames(p, cuts, [30, 40])).toHaveLength(1);
  // One frame past a start on the beat is a slip of the hand.
  expect(strayFrames(film({ in: 3.967, duration: 2 }), cuts, [30])).toHaveLength(1);
});

it("is a warning in the check, naming the frames and the way out", () => {
  const p = film({ in: 3.9, duration: 2 }), id = mainTrack(p).clips[0].id;
  const found = checkProject(p, "any", { sourceCuts: cuts }).findings.find((f) => f.rule === "stray_frames")!;
  expect(found).toMatchObject({ level: "warning", clip_id: id, at: 1 });
  expect(found.message).toContain("3 frames of another shot at its start");
  // The fix works as written: the clip then starts on the file's cut.
  const { mode, ...args } = JSON.parse(/trim_clip (\{.*?\})/.exec(found.fix)![1]);
  expect(mode).toBe("slip");
  expect(strayFrames(runCommand(p, "slip_clip", args), cuts)).toEqual([]);
});