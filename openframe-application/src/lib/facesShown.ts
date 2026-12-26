// What a project shows of the faces hidden in its files (lib/hideFaces.ts): for
// the check, the exports' answers, and whoever takes a cover off.

import { onCanvas } from "./follow";
import { hidingOf, lookedAt, ovalAt, unseen } from "./hideFaces";
import { allTracks, sourceRange, sourceTimeAt } from "./project/ops";
import type { Asset, Clip, FaceHiding, Id, Project, VideoClip } from "./project/types";
import { layerAt } from "./render/plan";
import { framesToSeconds } from "./time";

const isVideo = (c: Clip): c is VideoClip => c.type === "video";
const seconds = (p: Project, f: number) => +framesToSeconds(f, p.fps).toFixed(2);

/** The clips of a file, on the timeline and inside every compound clip. */
export const clipsOf = (p: Project, src: string): VideoClip[] =>
  allTracks(p).flatMap((t) => t.clips.filter(isVideo)).filter((c) => p.assets.find((a) => a.id === c.assetId)?.src === src);

/** The source seconds a clip shows, with what a transition borrows past its ends. */
export function secondsShown(p: Project, c: VideoClip): [number, number] {
  const [a, b] = sourceRange(c, p.fps);
  const before = allTracks(p).find((t) => t.clips.includes(c))?.clips.find((x) => x.start + x.duration === c.start);
  const lent = Math.max(c.transitionOut?.duration ?? 0, (before && "transitionOut" in before && before.transitionOut?.duration) || 0);
  const more = framesToSeconds(lent, p.fps) * (c.speed || 1);
  // A held frame has no length: it shows one.
  return [Math.max(0, a - more), Math.max(b, a + 0.02) + more];
}

/** The source second frame `f` of a clip shows, as the plan looks it up. */
const timeAt = (p: Project, c: VideoClip, a: Asset, f: number) => sourceTimeAt(c, f, p.fps) + 0.25 / (a.fps || 30);

/** The covers on frame `f` of a clip, and where they are on the canvas (fractions). */
export function coversAt(p: Project, c: VideoClip, a: Asset, h: FaceHiding, f: number): Pick<CoverShown, "face" | "x" | "y" | "off">[] {
  const t = timeAt(p, c, a, f), layer = layerAt(p, c, f);
  return h.faces.flatMap((face) => {
    const o = layer && ovalAt(face, t);
    if (!o) return [];
    const q = onCanvas(p, c, layer, o.x, o.y);
    return [{ face: face.id, x: +(q.x / p.width).toFixed(2), y: +(q.y / p.height).toFixed(2), ...(face.off ? { off: true as const } : {}) }];
  });
}

/** A cover as the timeline shows it: from when to when, and where it is in the
 * middle of that (canvas fractions). Seconds. */
export interface CoverShown { face: Id; from: number; to: number; at: number; x: number; y: number; off?: true }

/** The covers of a file's clips on the timeline `p` holds, each where it is
 * first seen, and the stretches [from, to) with no cover on them (frames). */
export function coversShown(p: Project, asset: Asset, h: FaceHiding): { covers: CoverShown[]; open: [number, number][] } {
  const runs = new Map<Id, { c: VideoClip; from: number; to: number }>(), open: [number, number][] = [];
  for (const c of p.tracks.flatMap((t) => t.clips.filter(isVideo)).filter((x) => x.assetId === asset.id).sort((a, b) => a.start - b.start))
    for (let f = c.start; f < c.start + c.duration; f++) {
      const t = timeAt(p, c, asset, f);
      let covered = !lookedAt(h, t);
      for (const face of h.faces) {
        if (t < face.path[0] || !ovalAt(face, t)) continue;
        covered ||= !face.off;
        const run = runs.get(face.id);
        if (!run) runs.set(face.id, { c, from: f, to: f + 1 });
        else if (run.to === f) run.to++;
      }
      if (covered) continue;
      const last = open.at(-1);
      if (last && last[1] === f) last[1]++;
      else open.push([f, f + 1]);
    }
  const covers = [...runs].flatMap(([id, { c, from, to }]) => {
    const f = (from + to) >> 1;
    return coversAt(p, c, asset, h, f).filter((x) => x.face === id).map((x) => ({ ...x, from: seconds(p, from), to: seconds(p, to), at: seconds(p, f) }));
  });
  return { covers, open };
}

export interface FacesIn {
  /** Faces hidden in what the clips show, each counted once a shot. */
  hidden: number;
  /** Covers taken off by hand. */
  taken_off: number;
  /** Clips that show footage nobody looked at, which is covered whole, and when:
   * timeline seconds from, to (inside a compound clip: all of that). */
  not_looked_at: { clip_id: Id; compound_clip_id?: Id; seconds: [number, number][] }[];
  /** Files on the timeline Hide faces has not run on: their faces are bare. */
  not_run_on: string[];
}

/** What is hidden in a project; undefined when no file it shows hides any. */
export function facesIn(p: Project): FacesIn | undefined {
  const hidden = new Set<string>(), off = new Set<string>(), bare = new Set<string>(), open: FacesIn["not_looked_at"] = [];
  let used = false;
  const levels = [{ tracks: p.tracks, shell: undefined as Clip | undefined }, ...(p.compounds ?? []).map((k) => ({ tracks: k.tracks, shell: allTracks(p).flatMap((t) => t.clips).find((c) => c.type === "compound" && c.compoundId === k.id) }))];
  for (const { tracks, shell } of levels) for (const c of tracks.flatMap((t) => (t.hidden ? [] : t.clips.filter(isVideo)))) {
    const asset = p.assets.find((a) => a.id === c.assetId), h = hidingOf(p, asset);
    if (!asset) continue;
    if (!h) {
      bare.add(asset.name);
      continue;
    }
    used = true;
    const [from, to] = secondsShown(p, c), until = asset.duration > 0 ? Math.min(to, asset.duration) : to;
    for (const f of h.faces) if (f.path[0] < until && f.path[f.path.length - 5] > from) (f.off ? off : hidden).add(`${asset.src} ${f.id}`);
    const gaps = unseen(h, from, until);
    if (!gaps.length) continue;
    const runs: [number, number][] = [], end = c.start + c.duration;
    if (shell) runs.push([shell.start, shell.start + shell.duration]);
    else for (let f = c.start; f < end; f++) {
      const t = timeAt(p, c, asset, f);
      if (!gaps.some(([x, y]) => t >= x && t < y)) continue;
      const last = runs.at(-1);
      if (last && last[1] === f) last[1]++;
      else runs.push([f, f + 1]);
    }
    // Only a transition shows it, past the clip's own frames.
    if (!runs.length) runs.push([end - 1, end]);
    open.push({ clip_id: c.id, ...(shell ? { compound_clip_id: shell.id } : {}), seconds: runs.map(([x, y]) => [seconds(p, x), seconds(p, y)]) });
  }
  return used ? { hidden: hidden.size, taken_off: off.size, not_looked_at: open, not_run_on: [...bare] } : undefined;
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** What goes with every file that is made. */
export function facesNote(f: FacesIn): string {
  return [
    `${plural(f.hidden, "face")} hidden, each counted once a shot. Some may have been missed: look through the picture before you share it.`,
    f.not_looked_at.length ? `${plural(f.not_looked_at.length, "clip shows", "clips show")} seconds nobody looked at, covered whole: run Hide faces again.` : "",
    f.not_run_on.length ? `Hide faces has not run on ${f.not_run_on.slice(0, 3).join(", ")}${f.not_run_on.length > 3 ? ` and ${f.not_run_on.length - 3} more` : ""}: faces there are bare.` : "",
    f.taken_off ? `${plural(f.taken_off, "cover")} taken off by hand.` : "",
  ].filter(Boolean).join(" ");
}
export type FacesAnswer = FacesIn & { note: string };
/** The same as an answer's field, or nothing. */
export const facesAnswer = (p: Project): { faces?: FacesAnswer } => {
  const f = facesIn(p);
  return f ? { faces: { ...f, note: facesNote(f) } } : {};
};
