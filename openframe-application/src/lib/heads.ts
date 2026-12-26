// Where the speaker's head is while a talking video plays (ADR-158): the
// punch-ins keep it in place, titles and captions keep off it. Boxes here
// are fractions of the canvas; clipSubjects and placeClipText speak canvas
// pixels, and mixing the two up once centered every punch-in on one corner.

import type { Rect01 } from "./analysis/subject";
import { clipFaces, clipSubjects } from "./clipTemplate";
import type { Project, VideoClip } from "./project/types";
import { type Looks, relOf } from "./reframe";

/** Canvas pixels as fractions of the canvas, and back. */
export const share = (p: Project, b: Rect01): Rect01 => ({ left: b.left / p.width, right: b.right / p.width, top: b.top / p.height, bottom: b.bottom / p.height });
export const inPixels = (p: Project, b: Rect01): Rect01 => ({ left: b.left * p.width, right: b.right * p.width, top: b.top * p.height, bottom: b.bottom * p.height });

/** The speaker's head: the largest face, or a guess where none was found. */
export type HeadBox = Rect01 & {
  /** Every face found on screen then; absent for a guess. */
  faces?: Rect01[];
};

/** The head at a timeline frame. */
export interface Head {
  at: number;
  box: HeadBox;
}

const area = (b: Rect01) => (b.right - b.left) * (b.bottom - b.top);

/** The head in each picture looked at: the largest face found in it
 * (ADR-183), else the upper half of what stands out, which a busy background
 * can pass for. */
export function headsOn(p: Project, shots: VideoClip[], looks: Looks): Head[] {
  return shots.flatMap((c) =>
    (looks[c.id]?.times ?? []).flatMap((t, i): Head[] => {
      const rel = relOf(c, t, p.fps), look = { ...looks[c.id], times: [t], maps: [looks[c.id].maps[i]] };
      if (rel === null) return [];
      const faces = clipFaces(p, c, look).map((f) => share(p, f));
      if (faces.length) return [{ at: c.start + rel, box: { ...faces.reduce((a, f) => (area(f) > area(a) ? f : a)), faces } }];
      const [body] = clipSubjects(p, c, look);
      if (!body) return [];
      const b = share(p, body);
      return [{ at: c.start + rel, box: { ...b, bottom: (b.top + b.bottom) / 2 } }];
    }),
  );
}

/** The head over timeline frames [from, to): the middle of what was seen
 * then, or undefined when nothing was. Where faces were, guesses have no say. */
export function headIn(heads: Head[], from = 0, to = Infinity): HeadBox | undefined {
  const then = heads.filter((h) => h.at >= from && h.at < to).map((h) => h.box), found = then.filter((b) => b.faces), boxes = found.length ? found : then;
  if (!boxes.length) return undefined;
  const mid = (k: keyof Rect01) => boxes.map((b) => b[k]).sort((a, b) => a - b)[Math.floor(boxes.length / 2)];
  return { left: mid("left"), right: mid("right"), top: mid("top"), bottom: mid("bottom"), ...(found.length ? { faces: found.flatMap((b) => b.faces!) } : {}) };
}

/** The point a punch-in on that head keeps in place, never so near an edge
 * that the picture would run out. */
export const headFocus = (h: Rect01) => ({ x: Math.min(0.75, Math.max(0.25, (h.left + h.right) / 2)), y: Math.min(0.7, Math.max(0.12, (h.top + h.bottom) / 2)) });
