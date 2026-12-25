// Tools that work for a while and then edit say a track is locked before the
// work, and as an error: they used to answer as if the edit had been made.

import { beforeEach, expect, it, vi } from "vitest";
import { LockedTrackError } from "../lib/commands";
import { clipForAsset, createProject } from "../lib/project/defaults";
import type { Asset } from "../lib/project/types";

const work = vi.hoisted(() => ({ exportStills: vi.fn() }));
vi.mock("../engine/export", () => work);
vi.mock("./toast", () => ({ toast: vi.fn(), dismiss: vi.fn(), updateToast: vi.fn() }));

import { autoAdjustClip } from "./autoColor";
import { matchColor } from "./colorMatch";
import { store } from "./store";

const asset: Asset = { id: "v", src: "v.mp4", name: "v", kind: "video", duration: 4, width: 1280, height: 720, fps: 30, hasAudio: false, hasVideo: true };
let ids: string[];
beforeEach(() => {
  const p = createProject();
  const clips = [clipForAsset(asset, 0, p.fps), clipForAsset(asset, 120, p.fps)];
  ids = clips.map((c) => c.id);
  store.load({ ...p, assets: [asset], tracks: [{ ...p.tracks[0], locked: true, clips }] });
});

it.each([
  ["auto_adjust", () => autoAdjustClip(ids[0])],
  ["match_color", () => matchColor(ids[0], { referenceClipId: ids[1] })],
])("%s refuses a clip on a locked track before it draws anything", async (name, run) => {
  const e = await run().catch((x: unknown) => x);
  expect(e).toBeInstanceOf(LockedTrackError);
  expect((e as Error).message).toContain(name);
  expect(work.exportStills).not.toHaveBeenCalled();
});
