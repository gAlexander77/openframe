// Where the speaker's head is while a talking video plays (ADR-158): the
// punch-ins keep it in place, titles and captions keep off it. Boxes here
// are fractions of the canvas; clipSubjects and placeClipText speak canvas
// pixels, and mixing the two up once centered every punch-in on one corner.

import type { Rect01 } from "./analysis/subject";
import { clipSubjects } from "./clipTemplate";
import type { Project, VideoClip } from "./project/types";
import { type Looks, relOf } from "./reframe";

/** Canvas pixels as fractions of the canvas, and back. */
export const share = (p: Project, b: Rect01): Rect01 => ({ left: b.left / p.width, right: b.right / p.width, top: b.top / p.height, bottom: b.bottom / p.height });
export const inPixels = (p: Project, b: Rect01): Rect01 => ({ left: b.left * p.width, right: b.right * p.width, top: b.top * p.height, bottom: b.bottom * p.height });

/** The head at a timeline frame. */
export interface Head {
  at: number;
  box: Rect01;
}

/** The head in each picture looked at: the upper half of what stands out.
 * ponytail: no face detector, so a busy background can pass for a head;
 * add one when framing on faces matters more than its download. */
export function headsOn(p: Project, shots: VideoClip[], looks: Looks): Head[] {
  return shots.flatMap((c) =>
    (looks[c.id]?.times ?? []).flatMap((t, i): Head[] => {
      const rel = relOf(c, t, p.fps), [body] = clipSubjects(p, c, { ...looks[c.id], times: [t], maps: [looks[c.id].maps[i]] });
      if (rel === null || !body) return [];
      const b = share(p, body);
      return [{ at: c.start + rel, box: { ...b, bottom: (b.top + b.bottom) / 2 } }];
    }),
  );
}

/** The head over timeline frames [from, to): the middle of what was seen
 * then, or undefined when nothing was. */
export function headIn(heads: Head[], from = 0, to = Infinity): Rect01 | undefined {
  const boxes = heads.filter((h) => h.at >= from && h.at < to).map((h) => h.box);
  if (!boxes.length) return undefined;
  const mid = (k: keyof Rect01) => boxes.map((b) => b[k]).sort((a, b) => a - b)[Math.floor(boxes.length / 2)];
  return { left: mid("left"), right: mid("right"), top: mid("top"), bottom: mid("bottom") };
}

/** The point a punch-in on that head keeps in place, never so near an edge
 * that the picture would run out. */
export const headFocus = (h: Rect01) => ({ x: Math.min(0.75, Math.max(0.25, (h.left + h.right) / 2)), y: Math.min(0.7, Math.max(0.12, (h.top + h.bottom) / 2)) });
