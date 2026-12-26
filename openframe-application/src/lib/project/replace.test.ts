import { expect, it } from "vitest";
import { clipForAsset, createProject } from "./defaults";
import { replaceClip, replaceProblem } from "./replace";
import type { Asset, VideoClip } from "./types";

const video = (id: string, duration: number): Asset => ({ id, src: `${id}.mp4`, name: id, kind: "video", duration, width: 1920, height: 1080, hasAudio: true, hasVideo: true });
const image: Asset = { id: "img", src: "img.png", name: "img", kind: "image", duration: 0, width: 800, height: 800, hasAudio: false, hasVideo: true };
const audio: Asset = { id: "aud", src: "a.wav", name: "a", kind: "audio", duration: 10, hasAudio: true, hasVideo: false };

it("keeps the clip's place, identity and look with the new source", () => {
  const p = createProject();
  const a = video("a", 10);
  const c = clipForAsset(a, 30, p.fps) as VideoClip;
  c.duration = 90;
  c.in = 2;
  c.transform.scale = 0.5;
  c.volume = 0.3;
  c.effects = [{ id: "fx", type: "blur", enabled: true, params: { amount: 10 } }];
  c.keyframes = { opacity: [{ f: 0, v: 0 }] };
  c.animIn = { type: "fade", duration: 10 };
  p.assets = [a];
  p.tracks[0].clips = [c];
  const next = replaceClip(p, c.id, video("b", 20)).tracks[0].clips[0] as VideoClip;
  expect(next).toMatchObject({ id: c.id, assetId: "b", start: 30, duration: 90, in: 0, volume: 0.3 });
  expect(next.transform.scale).toBe(0.5);
  expect(next.effects).toEqual(c.effects);
  expect(next.keyframes).toEqual(c.keyframes);
  expect(next.animIn).toEqual(c.animIn);
});

it("carries lens correction and noise reduction to another shot, not what was measured, and leaves no keys behind (ADR-185)", () => {
  const p = createProject(), a = video("a", 10), c = clipForAsset(a, 0, p.fps) as VideoClip;
  const keyed = [{ f: 0, v: 10 }, { f: 20, v: 60 }];
  Object.assign(c, { lens: { amount: 60, fill: true }, denoise: { amount: 40 }, deflicker: { from: 0, rate: 30, gain: [1, 1.1] }, shadow: { color: "#000", blur: 10, x: 0, y: 0, opacity: 1 } });
  c.keyframes = { "lens.amount": keyed, "denoise.amount": keyed, opacity: keyed, "shadow.blur": keyed };
  p.assets = [a];
  p.tracks[0].clips = [c];
  const next = replaceClip(p, c.id, video("b", 20)).tracks[0].clips[0] as VideoClip;
  expect(next).toMatchObject({ lens: c.lens, denoise: c.denoise });
  expect(next.deflicker).toBeUndefined();
  expect(Object.keys(next.keyframes!).sort()).toEqual(["denoise.amount", "lens.amount", "opacity"]);
  const still = replaceClip(p, c.id, image).tracks[0].clips[0];
  expect(still).not.toHaveProperty("lens");
  expect(Object.keys(still.keyframes!)).toEqual(["opacity"]);
});

it("shortens to a shorter source, keeps a still's length, and checks the kind", () => {
  const p = createProject();
  const a = video("a", 10);
  const c = clipForAsset(a, 0, p.fps) as VideoClip;
  c.duration = 150;
  c.speed = 2;
  p.assets = [a];
  p.tracks[0].clips = [c];
  // 2 s of source at 2x lasts 30 frames.
  expect(replaceClip(p, c.id, video("short", 2)).tracks[0].clips[0].duration).toBe(30);
  expect(replaceClip(p, c.id, image).tracks[0].clips[0]).toMatchObject({ type: "image", duration: 150 });
  expect(replaceProblem(c, audio)).toMatch(/video or a picture/);
  expect(() => replaceClip(p, c.id, audio)).toThrow();
});

it("drops the removed background: the matte was made from the old shot", () => {
  const p = createProject();
  const a = video("a", 10);
  const c = { ...(clipForAsset(a, 0, p.fps) as VideoClip), cutout: { enabled: true, src: "matte-a.mp4", from: 0, to: 10, model: "m" } };
  p.assets = [a];
  p.tracks[0].clips = [c];
  expect(replaceClip(p, c.id, video("b", 20)).tracks[0].clips[0]).not.toHaveProperty("cutout");
});
