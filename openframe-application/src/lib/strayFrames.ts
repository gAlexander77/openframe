// A clip that runs a few frames past a cut in its own file shows a flash of
// another shot (ADR-162). It is easy to do, since a file's cuts are not on
// the timeline, and easy to miss at normal speed.

import { getAsset, sourceTimeAt } from "./project/ops";
import type { Id, Project } from "./project/types";
import { secondsToFrames } from "./time";

export interface Stray {
  clipId: Id;
  edge: "start" | "end";
  /** Timeline frame the other shot starts showing at, and for how many. */
  at: number;
  frames: number;
  /** The file's own cut, source seconds. */
  cut: number;
  /** How far to slip the clip to be clear of it, source seconds. */
  slip: number;
}

/** A file's cut, source seconds. quick: it is closer to the next one than a
 * shot is long, so it may be a flash or a fast move instead. */
export interface SourceCut {
  at: number;
  quick?: boolean;
}

/** Another shot seen for longer than this was probably meant; for a quick
 * cut, which may not be one, much less. */
const MEANT = 0.3, QUICK = 0.1;

/** Where a clip shows a sliver of another shot of its file at either end,
 * by the cuts known for its media (source seconds). In fast cutting the
 * file's cut may fall on one of the `beats` (frames): then it is one more
 * cut of the edit, unless what it shows is too short to see. */
export function strayFrames(p: Project, cuts: Record<Id, SourceCut[]>, beats: number[] = []): Stray[] {
  const most = secondsToFrames(MEANT, p.fps);
  return p.tracks.flatMap((t) => (t.hidden ? [] : t.clips)).flatMap((c): Stray[] => {
    if (c.type !== "video" || c.disabled || c.freeze || !cuts[c.assetId]?.length) return [];
    const near = Math.min(most, Math.floor(c.duration / 2)), last = c.duration - 1;
    // The picture drawn is looked up a quarter source frame on (render/plan.ts
    // layerAt), so a clip that starts within a hair of a cut shows the new shot.
    const ahead = 0.25 / (getAsset(p, c.assetId)?.fps || 60);
    const at = Array.from({ length: c.duration }, (_, i) => (i <= near || i >= last - near ? sourceTimeAt(c, c.start + i, p.fps) + ahead : NaN));
    const quick = secondsToFrames(QUICK, p.fps);
    const between = (a: number, b: number, seen: number) => cuts[c.assetId].find((cut) => cut.at > Math.min(a, b) && cut.at <= Math.max(a, b) && (!cut.quick || seen <= quick))?.at;
    // To the far side of the cut: on it, or half a picture short of it.
    const slip = (cut: number, i: number) => +(cut - at[i] + (at[i] < cut ? ahead : -Math.abs(at[last] - at[last - 1]) / 2)).toFixed(4);
    const out: Stray[] = [];
    const meant = (i: number, seen: number) => seen > quick && beats.some((b) => Math.abs(b - c.start - i) <= 1);
    for (let i = 1; i <= near; i++) {
      const cut = between(at[i - 1], at[i], i);
      if (cut !== undefined && !meant(i, i)) out.push({ clipId: c.id, edge: "start", at: c.start, frames: i, cut, slip: slip(cut, 0) });
      if (cut !== undefined) break;
    }
    for (let i = last; i > last - near && i > 0; i--) {
      const cut = between(at[i - 1], at[i], c.duration - i);
      if (cut !== undefined && !meant(i, c.duration - i)) out.push({ clipId: c.id, edge: "end", at: c.start + i, frames: c.duration - i, cut, slip: slip(cut, last) });
      if (cut !== undefined) break;
    }
    return out;
  });
}