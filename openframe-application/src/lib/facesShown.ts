// What a project shows of the faces hidden in its files (lib/hideFaces.ts): for
// the check, the exports' answers, and whoever takes a cover off.

import { onCanvas } from "./follow";
import { facesAt, lookedAt, shareHiding, unseen } from "./hideFaces";
import { fileOf } from "./mediaKind";
import { compoundView, innerFrameAt } from "./project/compound";
import { allTracks, getAsset, sourceRange, sourceTimeAt } from "./project/ops";
import type { Asset, Clip, FaceHiding, Id, ImageClip, Project, VideoClip } from "./project/types";
import { layerAt } from "./render/plan";
import { framesToSeconds } from "./time";

/** A clip whose file may hold faces. */
export type PictureClip = VideoClip | ImageClip;
export const isPicture = (c: Clip): c is PictureClip => c.type === "video" || c.type === "image";
const seconds = (p: Project, f: number) => +framesToSeconds(f, p.fps).toFixed(2);

/** The clips of a file, on the timeline and inside every compound clip. */
export const clipsOf = (p: Project, file: Asset): PictureClip[] => {
  const own = new Set(p.assets.filter((a) => fileOf(a) === fileOf(file)).map((a) => a.id));
  return allTracks(p).flatMap((t) => t.clips.filter(isPicture)).filter((c) => own.has(c.assetId));
};

/** Whether `then`, a project as it was, shows a file bare whose faces `now` hides. */
export const bareSince = (then: Project, now: Project): boolean => now.assets.some((a) => a.hideFaces && clipsOf(then, a).some((c) => !getAsset(then, c.assetId)?.hideFaces));

/** The source seconds a clip shows, with what a transition borrows past its ends:
 * of a picture all, and a still has no more than its first moment. */
export function secondsShown(p: Project, c: PictureClip): [number, number] {
  if (c.type === "image") return [0, getAsset(p, c.assetId)?.duration || 0.02];
  const [a, b] = sourceRange(c, p.fps);
  const before = allTracks(p).find((t) => t.clips.includes(c))?.clips.find((x) => x.start + x.duration === c.start);
  const lent = Math.max(c.transitionOut?.duration ?? 0, (before && "transitionOut" in before && before.transitionOut?.duration) || 0);
  const more = framesToSeconds(lent, p.fps) * (c.speed || 1);
  // A held frame has no length: it shows one.
  return [Math.max(0, a - more), Math.max(b, a + 0.02) + more];
}

/** The source second frame `f` of a clip shows, as the plan looks it up; an
 * animated picture starts over at its end. */
const timeAt = (p: Project, c: PictureClip, a: Asset, f: number) =>
  c.type === "video" ? sourceTimeAt(c, f, p.fps) + 0.25 / (a.fps || 30) : a.duration ? ((c.imageIn ?? 0) + framesToSeconds(f - c.start, p.fps)) % a.duration : 0;

/** The covers on frame `f` of a clip, and where they are on the canvas (fractions). */
export function coversAt(p: Project, c: PictureClip, a: Asset, h: FaceHiding, f: number): Pick<CoverShown, "face" | "x" | "y" | "off">[] {
  const here = facesAt(h, timeAt(p, c, a, f)), layer = here.length ? layerAt(p, c, f) : null;
  return here.flatMap(({ face, oval }) => {
    if (!layer) return [];
    const q = onCanvas(p, c, layer, oval.x, oval.y);
    return [{ face: face.id, x: +(q.x / p.width).toFixed(2), y: +(q.y / p.height).toFixed(2), ...(face.off ? { off: true as const } : {}) }];
  });
}

/** How many faces of a record these clips of its file show: hidden, and with
 * their covers taken off. Each counts once a path (lib/hideFaces.ts). */
export function facesOf(p: Project, clips: PictureClip[], h: FaceHiding): { hidden: Id[]; off: Id[] } {
  const shown = clips.map((c) => secondsShown(p, c)), seen = h.faces.filter((f) => shown.some(([from, to]) => f.path[0] < to && f.path[f.path.length - 5] > from));
  return { hidden: seen.filter((f) => !f.off).map((f) => f.id), off: seen.filter((f) => f.off).map((f) => f.id) };
}

type Span = [number, number];
const joins = (a: Span, b: Span) => a[0] <= b[1] && b[0] <= a[1];
const join = (a: Span, b: Span): Span => [Math.min(a[0], b[0]), Math.max(a[1], b[1])];
/** Spans in order, those that touch joined. */
const joined = (spans: Span[]) => spans.sort((a, b) => a[0] - b[0]).reduce<Span[]>((out, s) => {
  const last = out.at(-1);
  if (last && joins(last, s)) out[out.length - 1] = join(last, s);
  else out.push(s);
  return out;
}, []);

/** A timeline a project plays: its own, or one inside a compound clip there. */
interface Level {
  view: Project;
  /** The compound clip on the project's own timeline it is played by. */
  shell?: Id;
  /** The frames [from, to) of the project's timeline that show frame `f` of
   * this one; undefined when a sped up compound clip skips it. */
  on(f: number): Span | undefined;
  /** Where a point of this canvas is on the project's (fractions), at frame `f`. */
  put(x: number, y: number, f: number): { x: number; y: number };
}
function levels(p: Project, up: Level = { view: p, on: (f) => [f, f + 1], put: (x, y) => ({ x, y }) }): Level[] {
  const shells = up.view.tracks.flatMap((t) => (t.hidden ? [] : t.clips.filter((c) => c.type === "compound")));
  return [up, ...shells.flatMap((c) => {
    const frames = new Map<number, Span>();
    for (let f = c.start; f < c.start + c.duration; f++) {
      const inner = innerFrameAt(c, f, p.fps), had = frames.get(inner);
      frames.set(inner, had ? join(had, [f, f + 1]) : [f, f + 1]);
    }
    return levels(p, {
      view: compoundView(p, c.compoundId), shell: up.shell ?? c.id,
      on: (i) => {
        const at = frames.get(i), a = at && up.on(at[0]), b = at && up.on(at[1] - 1);
        return a && b ? join(a, b) : a ?? b;
      },
      put: (x, y, i) => {
        const f = frames.get(i)?.[0] ?? c.start, layer = layerAt(up.view, c, f), q = layer && onCanvas(up.view, c, layer, x, y);
        return q ? up.put(q.x / p.width, q.y / p.height, f) : { x, y };
      },
    });
  })];
}

/** A cover as the timeline shows it: from when to when, and where it is in the
 * middle of that (canvas fractions). Seconds. */
export interface CoverShown { face: Id; from: number; to: number; at: number; x: number; y: number; off?: true; compound_clip_id?: Id }

/** The covers of a file's clips on the timeline `p` holds and inside its
 * compound clips, each where it is first seen, and the stretches [from, to) of
 * that timeline with no cover on them (frames). */
export function coversShown(p: Project, file: Asset, h: FaceHiding): { covers: CoverShown[]; open: Span[] } {
  const own = new Map(p.assets.filter((a) => fileOf(a) === fileOf(file)).map((a) => [a.id, a]));
  const runs = new Map<Id, { l: Level; c: PictureClip; a: Asset; inner: Span; on: Span }>(), open: Span[] = [];
  for (const l of levels(p)) for (const c of l.view.tracks.flatMap((t) => t.clips.filter(isPicture)).sort((x, y) => x.start - y.start)) {
    const a = own.get(c.assetId);
    for (let f = c.start; a && f < c.start + c.duration; f++) {
      const on = l.on(f);
      if (!on) continue;
      const t = timeAt(l.view, c, a, f);
      let covered = !lookedAt(h, t);
      for (const { face } of facesAt(h, t)) {
        covered ||= !face.off;
        const run = runs.get(face.id);
        if (!run) runs.set(face.id, { l, c, a, inner: [f, f + 1], on });
        else if (run.l === l && joins(run.on, on)) Object.assign(run, { on: join(run.on, on), ...(run.c === c ? { inner: [run.inner[0], f + 1] } : {}) });
      }
      const last = open.at(-1);
      if (covered) continue;
      if (last && joins(last, on)) open[open.length - 1] = join(last, on);
      else open.push(on);
    }
  }
  const covers = [...runs].flatMap(([id, { l, c, a, inner, on }]) => {
    let f = (inner[0] + inner[1]) >> 1;
    while (f > inner[0] && !l.on(f)) f--;
    return coversAt(l.view, c, a, h, f).filter((x) => x.face === id).map((x) => {
      const q = l.put(x.x, x.y, f);
      return { ...x, x: +q.x.toFixed(2), y: +q.y.toFixed(2), from: seconds(p, on[0]), to: seconds(p, on[1]), at: seconds(p, l.on(f)?.[0] ?? on[0]), ...(l.shell ? { compound_clip_id: l.shell } : {}) };
    });
  });
  return { covers, open: joined(open) };
}

export interface FacesIn {
  /** Faces hidden in what the clips show, one person anew in each shot and
   * after passing another. */
  hidden: number;
  /** Covers taken off by hand. */
  taken_off: number;
  /** Clips that show footage nobody looked at, which is covered whole, and when:
   * timeline seconds from, to. */
  not_looked_at: { clip_id: Id; compound_clip_id?: Id; seconds: Span[] }[];
  /** Files on the timeline Hide faces has not run on: their faces are bare. */
  not_run_on: string[];
}

/** What is hidden in a project; undefined when no file it shows hides any. */
export function facesIn(p: Project): FacesIn | undefined {
  const hidden = new Set<string>(), off = new Set<string>(), bare = new Set<string>(), not_looked_at: FacesIn["not_looked_at"] = [];
  // Most projects hide nothing, and this runs with every change in the export window.
  if (!p.assets.some((a) => a.hideFaces)) return undefined;
  // As it stands now: a file may have been overwritten since `p` was taken.
  const assets = new Map(shareHiding(p).assets.map((a) => [a.id, a]));
  let used = false;
  for (const { view, shell, on } of levels(p)) for (const c of view.tracks.flatMap((t) => (t.hidden ? [] : t.clips.filter(isPicture)))) {
    const asset = assets.get(c.assetId), h = asset?.hideFaces;
    if (!asset) continue;
    if (!h) {
      if (!asset.sticker) bare.add(asset.name);
      continue;
    }
    used = true;
    const [from, to] = secondsShown(view, c), until = asset.duration > 0 ? Math.min(to, asset.duration) : to;
    const seen = facesOf(view, [c], h), file = fileOf(asset);
    for (const id of seen.hidden) hidden.add(`${file} ${id}`);
    for (const id of seen.off) off.add(`${file} ${id}`);
    const gaps = unseen(h, from, until);
    if (!gaps.length) continue;
    const runs: Span[] = [], end = c.start + c.duration;
    for (let f = c.start; f < end; f++) {
      const t = timeAt(view, c, asset, f), at = gaps.some(([x, y]) => t >= x && t < y) && on(f);
      if (!at) continue;
      const last = runs.at(-1);
      if (last && joins(last, at)) runs[runs.length - 1] = join(last, at);
      else runs.push(at);
    }
    // Only a transition shows it, past the clip's own frames.
    const last = on(end - 1);
    if (!runs.length && last) runs.push(last);
    if (runs.length) not_looked_at.push({ clip_id: c.id, ...(shell ? { compound_clip_id: shell } : {}), seconds: joined(runs).map(([x, y]) => [seconds(p, x), seconds(p, y)]) });
  }
  return used ? { hidden: hidden.size, taken_off: off.size, not_looked_at, not_run_on: [...bare] } : undefined;
}
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
/** What goes with every file that is made. */
export function facesNote(f: FacesIn): string {
  return [
    `${plural(f.hidden, "face")} hidden, the same one counted again in every shot. Some may have been missed: look through the picture before you share it.`,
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
