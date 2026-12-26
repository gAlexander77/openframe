// Auto reframe without a box (ADR-164): place a wide shot in a tall or
// square canvas on its subject and follow it, from a few small frames of
// it (state/autoFrame.ts reads them). analysis/subject.ts says where the
// subject is; this turns that into the framing an editor would leave:
//
// - one scale, the least that covers the canvas (times a zoom), with bars
//   burned into the file left outside;
// - a still subject gets a still frame, one that moves gets few keys on a
//   smooth curve, and each shot inside a clip (hard cuts) its own framing,
//   jumping exactly on the cut;
// - how sure it is, and why not, so a caller looks at the doubtful clips
//   instead of all of them.
//
// What it wrote is kept on the clip (`framed`), so framing again for
// another shape replaces it, while a framing made by hand is left alone.

import { framingOf, regionTransform } from "./align";
import { contentScore, rgbaToHsv } from "./analysis/scenes";
import { gaussian } from "./analysis/stabilize";
import { led } from "./analysis/faces";
import { centerPull, faced, followPath, salienceInside, shotMaps, subjectBox, windowScores, CANDIDATES, PAN_COST, type Rect01, type ShotMap } from "./analysis/subject";
import { thin } from "./analysis/track";
import { interpolate } from "./keyframes";
import type { LayoutFocus } from "./layouts";
import type { ImageClip, Keyframe, Project, VideoClip } from "./project/types";
import { sourceSize } from "./render/size";
import { underPunch } from "./punchIn";
import { framesToSeconds } from "./time";

export type Framable = VideoClip | ImageClip;

/** A clip's pictures: small RGBA frames of one size at clip frames `rels`
 * (rising), and the clip frames where a new shot starts inside it. */
export interface ShotFrames {
  w: number;
  h: number;
  rels: number[];
  frames: ArrayLike<number>[];
  cuts: number[];
  /** The faces found in each, which the framing then goes by (ADR-183). */
  faces?: Rect01[][];
}

/** One shot of a clip: its frames [from, to), the looks among them and
 * what stands out in each. */
export interface Shot {
  from: number;
  to: number;
  rels: number[];
  maps: ShotMap[];
}

/** How much of all that stands out has to be in the frame to be sure of it. */
const SURE_SHARE = 0.8;

/** high: a face, a person or something that moves is in the frame, with nearly
 * all that stands out. medium: something outside it competes. low: it went by what stands
 * out alone, or kept to the center, which on scenery, crowds, busy and dark
 * pictures is a guess. */
export type Sure = "high" | "medium" | "low";

export interface Framed {
  clip: Framable;
  sure: Sure;
  /** What to look for, when it is not sure. */
  why?: string;
  /** Clip frame to look at for it. */
  at: number;
  /** Center of the frame in the picture (fractions), at `at`. */
  x: number;
  y: number;
  /** That center over the clip, as keys at its frames. */
  centers: Record<"x" | "y", Keyframe[]>;
}

const PATHS = ["transform.x", "transform.y", "transform.scale", "transform.scaleY"] as const;

/** A clip's place and size as one string, keys by their distance from the
 * first: the same after a split, a trim or a move, another once anything
 * is changed by hand. */
export function framingSignature(c: Framable): string {
  const t = c.transform;
  const keys = PATHS.map((k) => {
    const list = c.keyframes?.[k] ?? [];
    return list.map((x) => `${x.f - list[0].f}:${x.v}:${x.ease ?? ""}`).join(" ");
  });
  return [t.x, t.y, t.scale, t.scaleY ?? "", ...keys].join("|");
}

/** The same framing, give or take what a punch-in taken off again leaves
 * in the last digits. */
function sameFraming(a: string | undefined, b: string): boolean {
  if (!a) return false;
  const x = a.split(/[|:, ]/), y = b.split(/[|:, ]/);
  return x.length === y.length && x.every((v, i) => v === y[i] || Math.abs(+v - +y[i]) < 1e-4);
}

/** Has someone framed this clip: moved, sized, keyed, turned or cropped it
 * otherwise than Fit, Fill or this tool leave it? */
export function framedByHand(p: Project, c: Framable): boolean {
  let hand = false;
  underPunch(c, (base) => {
    const t = base.transform, crop = base.crop;
    const turned = t.rotation || t.rotateX || t.rotateY || t.anchorX || t.anchorY || base.keyframes?.["transform.rotation"]?.length;
    if (turned || crop.left + crop.right + crop.top + crop.bottom > 1e-3) hand = true;
    else if (!sameFraming(base.framed, framingSignature(base))) {
      const now = framingOf(p, base);
      hand = now !== "fit" && now !== "fill";
    }
    return base;
  });
  return hand;
}

/** Below this, two frames a moment apart are the same shot moving. */
const CUT_SCORE = 15;

/** Seconds past which a clip is looked at half as often. */
const LONG = 12;
/** ponytail: at most this many pictures of one clip (ten minutes at two a
 * second, 44 MB); an hour-long take is followed more coarsely. */
const MOST = 1200;

/** The clip frames to look at, its first and last among them; four at
 * least, which burned-in bars need to be told from a dark picture. */
export function lookFrames(duration: number, fps: number): number[] {
  const every = Math.round(fps / (duration > LONG * fps ? 2 : 4));
  const step = Math.max(1, Math.min(every, Math.floor((duration - 1) / 3)), Math.ceil(duration / MOST));
  const rels: number[] = [];
  for (let r = 0; r < duration - 1; r += step) rels.push(r);
  return [...rels, duration - 1];
}

/** The pairs of neighboring samples a hard cut may lie between: a change
 * well above the clip's usual one, since each costs reading every frame
 * between them and busy footage changes that much all the time. */
export function cutSuspects(frames: ArrayLike<number>[]): number[] {
  const hsv = frames.map((f) => rgbaToHsv(f));
  const scores = hsv.slice(1).map((x, i) => contentScore(hsv[i], x));
  return scores.flatMap((s, i) => {
    const rest = scores.filter((_, j) => j !== i);
    return s >= CUT_SCORE && (!rest.length || s >= 1.5 * median(rest)) ? [i + 1] : [];
  });
}

/** Which of these consecutive frames starts a new shot, or -1: one change
 * far above the others. Fast motion changes every frame, a flash two. */
export function cutAmong(frames: ArrayLike<number>[]): number {
  const hsv = frames.map((f) => rgbaToHsv(f));
  const scores = hsv.slice(1).map((x, i) => contentScore(hsv[i], x));
  const best = scores.indexOf(Math.max(...scores));
  if (best < 0 || scores[best] < CUT_SCORE) return -1;
  const rest = scores.filter((_, i) => i !== best);
  return !rest.length || scores[best] >= 3 * Math.max(...rest) ? best + 1 : -1;
}

const WHOLE: Rect01 = { left: 0, top: 0, right: 1, bottom: 1 };
const median = (a: number[]) => [...a].sort((x, y) => x - y)[a.length >> 1];

/** Travel within this share of the frame's size is a still subject. */
const STILL = 0.2;
/** Keys stay within this share of the frame's size of the smoothed path. */
const LOOSE = 0.04;
/** Seconds of the camera operator's smoothing. */
const EASY = 0.3;

/** One shot's centers on one axis at its samples, as the fewest keys: one
 * when the subject keeps to its place. */
function keysOf(rels: number[], centers: number[], from: number, to: number, size: number, fps: number): Keyframe[] {
  const lo = Math.min(...centers), hi = Math.max(...centers);
  if (hi - lo <= STILL * size) return [{ f: from, v: median(centers) }];
  const each: number[] = [];
  for (let f = from, k = 0; f < to; f++) {
    while (k < rels.length - 2 && rels[k + 1] <= f) k++;
    const u = Math.max(0, Math.min(1, (f - rels[k]) / Math.max(1, rels[k + 1] - rels[k])));
    each.push(centers[k] + (centers[k + 1] - centers[k]) * u);
  }
  const easy = gaussian(each, Math.max(1, EASY * fps)).map((v) => Math.max(lo, Math.min(hi, v)));
  const keys: Keyframe[] = thin(easy, LOOSE * size).map((i) => ({ f: from + i, v: easy[i] }));
  // A smooth curve through them that never runs past a key (monotone cubic,
  // Fritsch and Carlson), each piece as its bezier ease.
  const slope = keys.slice(1).map((b, i) => (b.v - keys[i].v) / (b.f - keys[i].f));
  const tangent = keys.map((_, i) => {
    const a = slope[i - 1] ?? slope[i], b = slope[i] ?? slope[i - 1];
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b);
  });
  slope.forEach((s, i) => {
    if (s) keys[i].ease = [0.333, +(tangent[i] / (3 * s)).toFixed(3), 0.667, +(1 - tangent[i + 1] / (3 * s)).toFixed(3)];
  });
  return keys;
}

/** How much of the picture shows a cue (past `least`) inside the frame. */
function held(maps: ShotMap[], wins: Rect01[], cue: "skin" | "moves", least: number): number {
  return median(maps.map((m, k) => {
    const r = wins[k], v = m[cue];
    let n = 0;
    for (let i = 0; i < v.length; i++) {
      const x = ((i % m.w) + 0.5) / m.w, y = (Math.floor(i / m.w) + 0.5) / m.h;
      if (v[i] >= least && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom) n++;
    }
    return n / v.length;
  }));
}

/** A clip's shots. A look takes some 20 ms and a long clip has hundreds, so
 * `pause` is awaited after each, for the app to draw or to stop. */
export async function clipShots(duration: number, seen: ShotFrames, pause: () => Promise<void> = async () => {}): Promise<Shot[]> {
  const starts = [0, ...seen.cuts.filter((f) => f > 0 && f < duration)], shots: Shot[] = [];
  for (const [n, from] of starts.entries()) {
    const to = starts[n + 1] ?? duration;
    const own = seen.rels.flatMap((r, i) => (r >= from && r < to ? [i] : []));
    // A shot shorter than the samples' step has none of its own: the nearest.
    if (!own.length) own.push(seen.rels.reduce((b, r, i) => (Math.abs(r - from) < Math.abs(seen.rels[b] - from) ? i : b), 0));
    const maps: ShotMap[] = [];
    for (const m of shotMaps(own.map((i) => seen.frames[i]), seen.w, seen.h)) {
      maps.push(led(m, seen.faces?.[own[maps.length]]));
      await pause();
    }
    shots.push({ from, to, rels: own.map((i) => seen.rels[i]), maps });
  }
  return shots;
}

/**
 * Frame a clip on its subject for the canvas of `p`. `inside` is the part
 * of the picture inside burned-in bars (all of it by default).
 */
export function autoFrame(p: Project, c: Framable, shots: Shot[], o: { zoom?: number; inside?: Rect01 } = {}): Framed {
  const inside = o.inside ?? WHOLE, zoom = Math.max(1, o.zoom ?? 1);
  const src = sourceSize(p, c), room = { w: inside.right - inside.left, h: inside.bottom - inside.top };
  // The largest rectangle of the canvas's shape inside the picture.
  const k = Math.min((room.w * src.w) / p.width, (room.h * src.h) / p.height) / zoom;
  const size = { x: (k * p.width) / src.w, y: (k * p.height) / src.h };
  const fps = p.fps.num / p.fps.den;
  const t = c.transform, flip = { x: t.flipX, y: t.flipY };

  const keys: Record<"x" | "y", Keyframe[]> = { x: [], y: [] };
  const doubts: { sure: Sure; why?: string; at: number; x: number; y: number }[] = [];
  shots.forEach(({ from, to, rels, maps }, n) => {
    const clear = maps.map((m) => !!subjectBox(m, inside));
    // Nothing stands out on most frames (clouds, foam): the few where
    // something does would only pull the frame about.
    const vague = clear.filter(Boolean).length < clear.length / 2;
    const centers = { x: [] as number[], y: [] as number[] };
    let rival: { axis: "x" | "y"; at: number; score: number } | undefined, torn = false;
    for (const axis of ["x", "y"] as const) {
      const [lo, hi] = axis === "x" ? [inside.left, inside.right] : [inside.top, inside.bottom];
      const mid = (lo + hi) / 2;
      if (hi - lo - size[axis] < 0.01 || vague) {
        centers[axis] = maps.map(() => mid);
        continue;
      }
      // A frame where nothing stands out has no say in where the shot looks.
      // PAN_COST is for two looks a second; these are four.
      const pull = axis === "x" ? centerPull(maps.map((map) => ({ map, within: inside }))) : 0;
      const scores = maps.map((m, i) => {
        if (clear[i]) return windowScores(m, axis, size[axis], inside, pull);
        return Float64Array.from({ length: CANDIDATES + 1 }, (_, j) => (j / CANDIDATES >= lo + size[axis] / 2 - 1e-9 && j / CANDIDATES <= hi - size[axis] / 2 + 1e-9 ? 0 : -Infinity));
      });
      centers[axis] = followPath(scores, 2 * PAN_COST);
      // Busy, and the best window holds less than half of what stands out:
      // no telling what the shot is about, and the middle is the better guess.
      if (pull && median(maps.map((m, i) => salienceInside(m, { ...inside, left: centers.x[i] - size.x / 2, right: centers.x[i] + size.x / 2 }, inside))) < 0.5) {
        centers.x = maps.map(() => mid);
        torn = true;
        continue;
      }
      // The best place that shares little with the one chosen.
      const best = maps.flatMap((m, i) => {
        if (!clear[i]) return [];
        const s = windowScores(m, axis, size[axis], inside);
        const here = s[Math.round(centers[axis][i] * CANDIDATES)];
        let at = -1;
        s.forEach((v, j) => {
          if (Number.isFinite(v) && Math.abs(j / CANDIDATES - centers[axis][i]) >= 0.8 * size[axis] && (at < 0 || v > s[at])) at = j;
        });
        return [{ at: at / CANDIDATES, score: at < 0 ? 0 : s[at] / Math.max(1e-6, here) }];
      });
      const score = median(best.map((b) => b.score));
      if (score >= 0.75 && score > (rival?.score ?? 0)) rival = { axis, score, at: median(best.map((b) => b.at)) };
    }
    const wins = rels.map((_, i) => ({ left: centers.x[i] - size.x / 2, right: centers.x[i] + size.x / 2, top: centers.y[i] - size.y / 2, bottom: centers.y[i] + size.y / 2 }));
    const skin = held(maps, wins, "skin", 0.5), moves = held(maps, wins, "moves", 15);
    const look = rels.length >> 1, place = { at: rels[look], x: centers.x[look], y: centers.y[look] };
    if (vague) doubts.push({ ...place, sure: "low", why: "nothing stands out in the picture, so it is framed on its center" });
    else if (torn) doubts.push({ ...place, sure: "low", why: "too much stands out to tell what the shot is about, so it is framed on its center" });
    else if (skin < 0.001 && moves < 0.005 && !faced(maps)) doubts.push({ ...place, sure: "low", why: "no skin tone and nothing that moves is in the frame: it went by what stands out most" });
    else if (rival) doubts.push({ ...place, sure: "medium", why: `there is ${faced(maps) ? "another face" : "a second center of interest"} at ${rival.axis} ${rival.at.toFixed(2)} of the picture, outside this frame` });
    else if (median(maps.map((m, i) => salienceInside(m, wins[i], inside))) < SURE_SHARE) doubts.push({ ...place, sure: "medium", why: `${faced(maps) ? "part of the faces" : "much of what stands out"} in the picture is outside this frame` });
    else doubts.push({ ...place, sure: "high" });
    for (const axis of ["x", "y"] as const) {
      const list = keysOf(rels, centers[axis], from, to, size[axis], fps);
      // The next shot starts on its own key: this one's last is held up to it.
      if (n < shots.length - 1) list[list.length - 1].ease = "hold";
      keys[axis].push(...list);
    }
  });

  // The picture's place on the canvas for each key's center.
  const put = (x: number, y: number) => regionTransform(p, c, { x: (flip.x ? 1 - x : x) - size.x / 2, y: (flip.y ? 1 - y : y) - size.y / 2, w: size.x, h: size.y });
  const keyframes = { ...c.keyframes };
  for (const path of PATHS) delete keyframes[path];
  const transform = { ...t, scale: put(0.5, 0.5).scale };
  delete transform.scaleY;
  for (const axis of ["x", "y"] as const) {
    const list = keys[axis].map((key) => ({ ...key, v: axis === "x" ? put(key.v, 0.5).x : put(0.5, key.v).y }));
    transform[axis] = list[0].v;
    if (list.some((key) => key.v !== list[0].v)) keyframes[`transform.${axis}`] = list;
  }
  const { keyframes: _old, framed: _was, ...rest } = c;
  const clip = { ...rest, transform, ...(Object.keys(keyframes).length ? { keyframes } : {}) } as Framable;
  const rank: Sure[] = ["low", "medium", "high"];
  const worst = doubts.reduce((a, b) => (rank.indexOf(b.sure) < rank.indexOf(a.sure) ? b : a));
  return { clip: { ...clip, framed: framingSignature(clip) }, ...worst, centers: keys };
}

/** The same for a layout's cell of `cell` canvas pixels: the points of the
 * clip's picture it shows, straight lines between them (applyLayout). */
export function cellFocus(p: Project, c: Framable, shots: Shot[], cell: { w: number; h: number }, inside?: Rect01): LayoutFocus[] {
  const { centers: { x, y } } = autoFrame({ ...p, width: cell.w, height: cell.h }, c, shots, { inside });
  // A shot's last frame keeps its place, so the next one's jumps on the cut.
  const at = [...new Set([...x, ...y].map((k) => k.f).concat(shots.slice(1).map((s) => s.from - 1)))].sort((a, b) => a - b);
  // Bars burned into the picture stay outside: closer, by as much as they take.
  const src = sourceSize(p, c), covers = (r: Rect01) => Math.min(((r.right - r.left) * src.w) / cell.w, ((r.bottom - r.top) * src.h) / cell.h);
  const zoom = inside ? covers(WHOLE) / covers(inside) : 1;
  return at.map((f) => ({ clip_id: c.id, x: interpolate(x, f), y: interpolate(y, f), at: framesToSeconds(c.start + f, p.fps), ...(zoom > 1 ? { zoom } : {}) }));
}
