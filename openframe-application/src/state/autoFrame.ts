// What auto_reframe looks at to find a clip's subject (ADR-164): small
// pictures of it, four a second, and the exact frames of the hard cuts
// inside it. lib/autoFrame.ts turns them into the framing.

import { framesAt, sourceFrames } from "../engine/analyze";
import { cutAmong, cutSuspects, lookFrames, type Framable, type ShotFrames } from "../lib/autoFrame";
import type { Asset, Project } from "../lib/project/types";
import { layerAt } from "../lib/render/plan";

const WIDTH = 128;

export async function lookAtClip(p: Project, c: Framable, asset: Asset, signal?: AbortSignal): Promise<ShotFrames> {
  if (c.type === "image") {
    const pic = (await sourceFrames(asset, [0], WIDTH, signal))[0] as OffscreenCanvas;
    const { width: w, height: h } = pic;
    return { w, h, rels: [0], frames: [pic.getContext("2d")!.getImageData(0, 0, w, h).data], cuts: [] };
  }
  const read = (rels: number[]) =>
    framesAt(asset, rels.map((r) => {
      const source = layerAt(p, c, c.start + r)?.source;
      return source?.kind === "video" ? source.time : c.in;
    }), WIDTH, signal);
  const rels = lookFrames(c.duration, p.fps.num / p.fps.den);
  const seen = await read(rels);
  // Every frame between the suspects, in one pass of the decoder.
  const gaps = cutSuspects(seen.frames).map((i) => Array.from({ length: rels[i] - rels[i - 1] + 1 }, (_, j) => rels[i - 1] + j));
  const between = gaps.length ? (await read(gaps.flat())).frames : [];
  const cuts = gaps.flatMap((gap) => {
    const k = cutAmong(between.splice(0, gap.length));
    return k > 0 ? [gap[k]] : [];
  });
  return { ...seen, rels, cuts };
}
