import { BlobSource } from "mediabunny";
import { expect, it, vi } from "vitest";
import { stereoFold } from "../lib/audio";
import { encodeWav } from "../lib/wav";
import type { Asset } from "../lib/project/types";

const file = vi.hoisted(() => ({ bytes: new Uint8Array() as Uint8Array<ArrayBuffer> }));
vi.mock("../platform", () => ({ platform: { sourceFor: async () => new BlobSource(new Blob([file.bytes])) } }));
import { decodePcm, pcmBlocks } from "./analyze";

const asset = { id: "a", kind: "audio", name: "film.wav", src: "film.wav", duration: 1, hasAudio: true, hasVideo: false } as Asset;

it("folds a film's six channels as they play: the center and surrounds in both sides or their own, no subwoofer", async () => {
  // Each channel holds its own level: left, right, center, subwoofer, surrounds.
  const levels = [0.1, 0.05, 0.4, 0.9, 0.2, 0.3], h = Math.SQRT1_2;
  file.bytes = encodeWav(levels.map((v) => new Float32Array(48000).fill(v)), 48000);
  const { channels } = await decodePcm(asset, 0, 1);
  expect(channels.map((c) => c.length)).toEqual([48000, 48000]);
  for (const i of [0, 24000, 47999]) {
    expect(channels[0][i]).toBeCloseTo(0.1 + h * 0.4 + h * 0.2, 3);
    expect(channels[1][i]).toBeCloseTo(0.05 + h * 0.4 + h * 0.3, 3);
  }
  let at = 0;
  for await (const b of pcmBlocks(asset, 0, 1, 0.3)) {
    expect(b.channels.map((c, i) => c.every((v, k) => v === channels[i][at + k]))).toEqual([true, true]);
    at += b.channels[0].length;
  }
  expect(at).toBe(48000);
});

it("leaves mono and stereo as they are, and knows each side of the other layouts", () => {
  const h = Math.SQRT1_2;
  expect(stereoFold(1)).toEqual([[1], [1]]);
  expect(stereoFold(2)).toEqual([[1, 0], [0, 1]]);
  expect(stereoFold(3)).toEqual([[1, 0, h], [0, 1, h]]);
  expect(stereoFold(4)).toEqual([[0.5, 0, 0.5, 0], [0, 0.5, 0, 0.5]]);
  expect(stereoFold(5)).toEqual([[1, 0, h, h, 0], [0, 1, h, 0, h]]);
  expect(stereoFold(7)).toEqual([[1, 0, h, 0, h, h, 0], [0, 1, h, 0, h, 0, h]]);
  expect(stereoFold(8)).toEqual([[1, 0, h, 0, h, 0, h, 0], [0, 1, h, 0, 0, h, 0, h]]);
});