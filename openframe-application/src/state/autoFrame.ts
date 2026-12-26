// What auto_reframe looks at to find a clip's subject (ADR-164): small
// pictures of it, four a second, and the exact frames of the hard cuts
// inside it, and the faces in each picture, looked for in a larger one
// (ADR-183). lib/autoFrame.ts turns them into the framing.

import { framesAt, sourceFrames } from "../engine/analyze";
import { leadFaces } from "../engine/faces";
import { LEAD_SIDE, sized, type Face } from "../lib/analysis/faces";
import { cutAmong, cutSuspects, lookFrames, type Framable, type ShotFrames } from "../lib/autoFrame";
import type { Asset, Project } from "../lib/project/types";
import { layerAt } from "../lib/render/plan";

const WIDTH = 128;

export async function lookAtClip(p: Project, c: Framable, asset: Asset, signal?: AbortSignal): Promise<ShotFrames> {
  const closer = sized(asset.width ?? WIDTH, asset.height ?? WIDTH, LEAD_SIDE).w;
  if (c.type === "image") {
    const pixels = async (width: number) => {
      const pic = (await sourceFrames(asset, [0], width, signal))[0] as OffscreenCanvas;
      return pic.getContext("2d")!.getImageData(0, 0, pic.width, pic.height);
    };
    const { width: w, height: h, data } = await pixels(WIDTH), near = await pixels(closer);
    return { w, h, rels: [0], frames: [data], cuts: [], faces: [await leadFaces(near.data, near.width, near.height, signal)] };
  }
  const faces: Face[][] = [];
  const read = (rels: number[], close?: Parameters<typeof framesAt>[4]) =>
    framesAt(asset, rels.map((r) => {
      const source = layerAt(p, c, c.start + r)?.source;
      return source?.kind === "video" ? source.time : c.in;
    }), WIDTH, signal, close);
  const rels = lookFrames(c.duration, p.fps.num / p.fps.den);
  const seen = await read(rels, { width: closer, use: async (rgba, h, i) => (faces[i] = await leadFaces(rgba, closer, h, signal)) });
  // Every frame between the suspects, in one pass of the decoder.
  const gaps = cutSuspects(seen.frames).map((i) => Array.from({ length: rels[i] - rels[i - 1] + 1 }, (_, j) => rels[i - 1] + j));
  const between = gaps.length ? (await read(gaps.flat())).frames : [];
  const cuts = gaps.flatMap((gap) => {
    const k = cutAmong(between.splice(0, gap.length));
    return k > 0 ? [gap[k]] : [];
  });
  return { ...seen, rels, cuts, faces };
}
