import { beforeEach, expect, it, vi } from "vitest";
import { clipForAsset, createProject, createTrack } from "../lib/project/defaults";
import type { Asset, AudioClip, Project, VideoClip } from "../lib/project/types";

// Reduce noise as an edit: what it is asked for, and what the clip keeps.
// The sound itself is voice.test.ts's and denoise.test.ts's.

const state = vi.hoisted(() => ({ project: undefined as unknown as Project }));
vi.mock("./store", () => ({ store: { subscribe: () => () => {}, get: () => ({ project: state.project, selection: [] }) } }));
vi.mock("./exportQueue", () => ({}));
vi.mock("./actions", () => ({ edit: (_label: string, fn: (p: Project) => Project) => void (state.project = fn(state.project)) }));
vi.mock("./toast", () => ({ toast: () => "toast", updateToast: () => {}, dismiss: () => {} }));
vi.mock("../platform", () => ({ platform: {} }));
vi.mock("../engine/analyze", () => ({
  // Four seconds of a tone with half a second of nothing in the middle.
  decodeMono: vi.fn(async (_a: unknown, _from: number, _to: number, rate: number) => Float32Array.from({ length: rate * 4 }, (_, i) => (i > rate * 1.75 && i < rate * 2.25 ? 0 : 0.3 * Math.sin(i / 3)))),
  pcmBlocks: vi.fn(), decodePcm: vi.fn(async () => ({ rate: 48000, first: 0, total: 1, channels: [new Float32Array(1)] })) }));
vi.mock("../engine/denoise", () => ({ VOICE_MODEL_SIZE: "9 MB", denoiseWav: vi.fn(async () => new Uint8Array(46)), voiceWav: vi.fn(async () => ({ parts: ["x"], share: 0.5 })) }));
vi.mock("./media", () => ({
  adoptAndImport: vi.fn(async ([file]: File[]) => {
    const made: Asset = { id: `made-${state.project.assets.length}`, kind: "audio", name: file.name, src: file.name, duration: 4, hasAudio: true, hasVideo: false };
    state.project = { ...state.project, assets: [...state.project.assets, made] };
    return [made];
  }),
}));

import { denoiseWav, voiceWav } from "../engine/denoise";
import { expandGroups } from "../lib/project/groups";
import { aiStore, analyzeSilences, reduceNoise } from "./ai";
import { projectWork } from "./projectWork";

const clips = () => state.project.tracks.flatMap((t) => t.clips);
const asset = (id: string) => state.project.assets.find((a) => a.id === id)!;
let video: VideoClip;

beforeEach(() => {
  vi.clearAllMocks();
  projectWork.open();
  aiStore.resetSettings("denoise");
  const p = createProject();
  const talk: Asset = { id: "talk", kind: "video", name: "talk.mp4", src: "talk.mp4", duration: 60, width: 1920, height: 1080, fps: 30, hasAudio: true, hasVideo: true };
  video = {
    ...(clipForAsset(talk, 30, p.fps) as VideoClip),
    in: 5, duration: 120, volume: 0.8, fadeIn: 10, fadeInCurve: "sCurve", pitch: 3, eq: { low: 4 },
    highpass: { on: true, freq: 90 } as unknown as VideoClip["highpass"],
    keyframes: { volume: [{ f: 0, v: 0.2 }, { f: 30, v: 1 }] as never },
  };
  state.project = { ...p, assets: [talk], tracks: [{ ...createTrack("video", "Main", true), clips: [video] }] };
});

it("takes the defaults when it is not told, whatever the card is set to, and says what it did", async () => {
  aiStore.setSettings("denoise", { remove: "voice", strength: 0.5 });
  const plain = await reduceNoise(video.id, { strength: 1 });
  expect(vi.mocked(voiceWav).mock.calls[0].slice(1, 3)).toEqual(["background", 1]);
  expect(plain).toMatchObject({ removed: "background", strength: 1 });
  // An argument that is there but undefined is one that was not given.
  expect(await reduceNoise(plain.clipId, { strength: undefined, remove: undefined })).toMatchObject({ removed: "background", strength: 0.75 });
  expect(vi.mocked(voiceWav).mock.calls[1].slice(1, 3)).toEqual(["background", 0.75]);
  expect(await reduceNoise(plain.clipId, { remove: "steady" })).toMatchObject({ removed: "steady", strength: 0.75 });
  expect(denoiseWav).toHaveBeenCalledTimes(1);
});

it("every tool does: a card set to long pauses does not hide a short one from an agent", async () => {
  aiStore.setSettings("silences", { minSilence: 2 });
  expect((await analyzeSilences(video.id)).ranges).toHaveLength(1);
  expect((await analyzeSilences(video.id, aiStore.get().settings.silences)).ranges).toHaveLength(0);
  aiStore.resetSettings("silences");
});

it("changes only where the sound comes from: its look, length and link to the picture stay", async () => {
  const { clipId, assetId } = await reduceNoise(video.id);
  const sound = clips().find((c) => c.id === clipId) as AudioClip;
  const { volume, fadeIn, fadeInCurve, pitch, eq, highpass, keyframes, start, duration } = video;
  expect(sound).toMatchObject({ assetId, in: 0, volume, fadeIn, fadeInCurve, pitch, eq, highpass, keyframes, start, duration });
  const picture = clips().find((c) => c.id === video.id) as VideoClip;
  expect(picture).toMatchObject({ assetId: "talk", in: 5, muted: true });
  // What the timeline drags, copies and deletes together (reduce-noise.js drags it).
  expect(expandGroups(state.project, [video.id]).sort()).toEqual([video.id, clipId].sort());
  // The picture has no sound left to clean.
  await expect(reduceNoise(video.id)).rejects.toThrow("select the audio clip");
});

it("names a second pass once", async () => {
  const { clipId, assetId } = await reduceNoise(video.id);
  expect(asset(assetId).name).toBe("talk (noise reduced).wav");
  expect(asset((await reduceNoise(clipId)).assetId).name).toBe("talk (noise reduced).wav");
});
