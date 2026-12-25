import { expect, it } from "vitest";
import { runCommand } from "../lib/commands";
import { createProject } from "../lib/project/defaults";
import { mainTrack } from "../lib/project/ops";
import type { Project } from "../lib/project/types";
import { cannotTrack } from "./tracking";

it("a video's mask follows its own picture only, never another video's", () => {
  let p: Project = { ...createProject(), assets: [{ id: "a", kind: "video", name: "a.mp4", src: "a.mp4", duration: 20, width: 1920, height: 1080, fps: 30, hasVideo: true, hasAudio: false }] };
  p = runCommand(p, "add_media_clip", { asset_id: "a", start: 0, duration: 4 });
  p = runCommand(p, "edit_track", { action: "add", kind: "video", name: "Over" });
  p = runCommand(p, "add_media_clip", { asset_id: "a", start: 0, duration: 4, track_id: p.tracks.find((t) => t.name === "Over")!.id });
  const id = p.tracks.find((t) => t.name === "Over")!.clips[0].id;
  expect(mainTrack(p).clips).toHaveLength(1);
  p = runCommand(p, "set_mask", { clip_ids: [id], shape: "circle" });
  expect(cannotTrack(p, id, 10, "mask")).toBeNull();
  expect(cannotTrack(runCommand(p, "set_reverse", { clip_id: id, reverse: true }), id, 10, "mask")).toMatch(/plays forward/);
});