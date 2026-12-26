// Editing operations: pure functions Project -> Project. The store applies
// them (with undo), automation and the AI assistant call them by name through
// commands.ts, and the tests pin each one's semantics. Trim modes follow the
// definitions in docs/research/Professional NLE features.md.
//
// Every op leaves the invariants normalizeProject checks: clips sorted, no
// overlaps on a track, durations >= 1, source ranges inside the asset (a
// sound's up to the frame its last sample plays in, ADR-113).

// audioRoles imports ops too; settle calls it only at run time, so the cycle is harmless.
import { assetsOf, trackRole } from "../audioRoles";
import { paramAt, setPath, upsertKey } from "../keyframes";
import { areaTo, frameForArea, meanSpeed, toFrames, type NormPoint } from "../speed";
import { framesToSeconds, type Rational } from "../time";
import { createTrack, uid } from "./defaults";
import type {
  Asset,
  AudioClip,
  Clip,
  CompoundClip,
  Cutout,
  Id,
  Keyframe,
  Marker,
  Project,
  SpeedPoint,
  Track,
  TrackKind,
  Transition,
  VideoClip,
} from "./types";

// ---- lookups ----------------------------------------------------------------

export const clipEnd = (c: Clip) => c.start + c.duration;

export interface ClipLoc {
  track: Track;
  trackIndex: number;
  clip: Clip;
  clipIndex: number;
}

export function findClip(p: Project, clipId: Id): ClipLoc | null {
  for (let ti = 0; ti < p.tracks.length; ti++) {
    const track = p.tracks[ti];
    const ci = track.clips.findIndex((c) => c.id === clipId);
    if (ci >= 0) return { track, trackIndex: ti, clip: track.clips[ci], clipIndex: ci };
  }
  return null;
}

export const getAsset = (p: Project, id: Id): Asset | undefined =>
  p.assets.find((a) => a.id === id);

export const findTrack = (p: Project, id: Id) => p.tracks.find((t) => t.id === id);

export const mainTrack = (p: Project) => p.tracks.find((t) => t.main)!;

/** The first locked track whose clips an edit changed: locked tracks never
 * change (ADR-152). A new frame rate rescales every clip, locked or not. */
export function lockedChange(p: Project, next: Project): Track | undefined {
  if (p.fps.num * next.fps.den !== next.fps.num * p.fps.den) return undefined;
  return p.tracks.find((t) => {
    if (!t.locked || !t.clips.length) return false;
    const now = next.tracks.find((x) => x.id === t.id)?.clips;
    return now !== t.clips && (now?.length !== t.clips.length || now.some((c, i) => c !== t.clips[i] && JSON.stringify(c) !== JSON.stringify(t.clips[i])));
  });
}

export const lockedWords = (t: Track) => `${t.name} is locked. Unlock it to change its clips.`;

/** Last frame any clip on these tracks occupies, exclusive. */
export function timelineEnd(tracks: Track[]): number {
  let end = 0;
  for (const t of tracks) for (const c of t.clips) end = Math.max(end, clipEnd(c));
  return end;
}

export const projectDuration = (p: Project) => timelineEnd(p.tracks);

/** Clips that play a source through a time map (in, speed): media clips,
 * and compound clips, whose source is a nested timeline (ADR-037). */
export const isTimed = (c: Clip): c is TimedClip => c.type === "video" || c.type === "audio" || c.type === "compound";

export type TimedClip = VideoClip | AudioClip | CompoundClip;

export const findCompound = (p: Project, id: Id) => p.compounds?.find((k) => k.id === id);

/** Every timeline's tracks: the project's, then each compound's (ADR-037). */
export const allTracks = (p: Project): Track[] => [...p.tracks, ...(p.compounds ?? []).flatMap((k) => k.tracks)];

/** Seconds of source a timed clip can read: the file's length, or the
 * nested timeline's for a compound. Infinity when unknown. */
export function sourceSeconds(p: Project, c: TimedClip): number {
  if (c.type === "compound") {
    const k = findCompound(p, c.compoundId);
    return k ? framesToSeconds(timelineEnd(k.tracks), p.fps) : 0;
  }
  const a = getAsset(p, c.assetId);
  return a && a.duration > 0 ? a.duration : Infinity;
}

/** Seconds of source a constant-speed clip consumes per timeline frame;
 * for a curve, the mean over the clip. */
export const sourcePerFrame = (c: TimedClip, fps: Rational) =>
  c.speedCurve ? sourceOffset(c, c.duration, fps) / c.duration : (c.speed * fps.den) / fps.num;

/**
 * Seconds of source the clip's first `x` timeline frames consume: the
 * integral of its speed (ADR-027). `x` may be fractional, negative (what
 * extending the start would add) or past the end (extending the end).
 */
export function sourceOffset(c: TimedClip, x: number, fps: Rational): number {
  const area = c.speedCurve ? areaTo(c.speedCurve.points, x) : x * c.speed;
  return (area * fps.den) / fps.num;
}

/** Inverse of sourceOffset: the clip frame (fractional) at which `seconds`
 * of source have been consumed. */
export function framesForSource(c: TimedClip, seconds: number, fps: Rational): number {
  const area = (seconds * fps.num) / fps.den;
  return c.speedCurve ? frameForArea(c.speedCurve.points, area) : area / c.speed;
}

/** +1 when source time grows with timeline time, -1 for a reversed clip. */
const dir = (c: TimedClip) => (c.reverse ? -1 : 1);

/**
 * Source time (seconds) shown at timeline frame `f` inside clip `c`: the
 * start of the stretch of source that frame covers. Reversed clips read
 * downward from `in`, so their frame r covers [in - off(r+1), in - off(r)).
 */
export function sourceTimeAt(c: TimedClip, f: number, fps: Rational): number {
  if (c.freeze) return c.in;
  const r = f - c.start;
  return c.reverse ? c.in - sourceOffset(c, r + 1, fps) : c.in + sourceOffset(c, r, fps);
}

/** Source seconds the clip reads, low to high (freezes read one instant). */
export function sourceRange(c: TimedClip, fps: Rational): [number, number] {
  if (c.freeze) return [c.in, c.in];
  const span = sourceOffset(c, c.duration, fps);
  return c.reverse ? [c.in - span, c.in] : [c.in, c.in + span];
}

/** The longest the clip can be, from its `in` to where its source runs
 * out. Stills, text and freezes are unlimited. A sound reaches the frame
 * its last sample plays in, so its tail is never cut (ADR-113); a picture
 * only the frames it fills (`partial`: the one its last frame starts in
 * too). */
export function sourceFrames(p: Project, c: Clip, partial = c.type === "audio"): number {
  if (!isTimed(c) || c.freeze) return Infinity;
  // Reading forward, the end eats into what is after `in`; reversed, into
  // what is before it.
  const avail = c.reverse ? c.in : sourceSeconds(p, c) - c.in;
  if (avail === Infinity) return Infinity;
  const frames = framesForSource(c, avail, p.fps);
  return partial ? Math.ceil(frames - 1e-6) : Math.floor(frames + 1e-6);
}

/** How many frames the clip's end could still grow before running out of
 * source. */
export const roomRight = (p: Project, c: Clip): number => Math.max(0, sourceFrames(p, c) - c.duration);

/** How many frames the clip's start could move left before the source runs
 * out (source frame 0, or the source's end for a reversed clip). */
export function roomLeft(p: Project, c: Clip): number {
  if (!isTimed(c) || c.freeze) return Infinity;
  const avail = c.reverse ? sourceSeconds(p, c) - c.in : c.in;
  if (avail === Infinity) return Infinity;
  return Math.max(0, Math.floor(-framesForSource(c, -avail, p.fps) + 1e-6));
}

// ---- immutable plumbing -----------------------------------------------------

function withTrack(p: Project, trackId: Id, fn: (t: Track) => Track): Project {
  return { ...p, tracks: p.tracks.map((t) => (t.id === trackId ? fn(t) : t)) };
}

function setClips(t: Track, clips: Clip[]): Track {
  return { ...t, clips: [...clips].sort((a, b) => a.start - b.start) };
}

export function updateClip(p: Project, clipId: Id, fn: (c: Clip) => Clip): Project {
  const loc = findClip(p, clipId);
  if (!loc) return p;
  return withTrack(p, loc.track.id, (t) =>
    setClips(
      t,
      t.clips.map((c) => (c.id === clipId ? fn(c) : c)),
    ),
  );
}

function omit<T extends object>(o: T, keys: string[]): T {
  const out = { ...o } as Record<string, unknown>;
  for (const k of keys) delete out[k];
  return out as T;
}

/** Keyframes moved by `by` frames, for edits that move a clip's head. */
export function shiftKeys(keys: Clip["keyframes"], by: number): Clip["keyframes"] {
  if (!keys) return keys;
  const out: Record<string, Keyframe[]> = {};
  for (const [k, list] of Object.entries(keys)) out[k] = list.map((x) => ({ ...x, f: x.f + by }));
  return out;
}

const shiftPoints = (pts: SpeedPoint[], by: number) => pts.map((x) => ({ ...x, f: x.f + by }));

/** Move a clip's left edge by `d` frames (+ = later), keeping its content
 * anchored to the timeline: source in-point, speed curve and keyframes
 * shift with it. */
function moveLeftEdge(c: Clip, d: number, fps: Rational): Clip {
  let out = { ...c, start: c.start + d, duration: c.duration - d } as Clip;
  if (isTimed(c) && !c.freeze) {
    // Pulled back to the file's first frame, rounding left it a hair before 0.
    out = { ...out, in: Math.max(0, c.in + dir(c) * sourceOffset(c, d, fps)) } as Clip;
    if (c.speedCurve) out = { ...out, speedCurve: { ...c.speedCurve, points: shiftPoints(c.speedCurve.points, -d) } } as Clip;
  }
  if (c.type === "image") out = { ...out, imageIn: (c.imageIn ?? 0) + framesToSeconds(d, fps) } as Clip;
  if (c.keyframes) out = { ...out, keyframes: shiftKeys(c.keyframes, -d) };
  // A pinned clip's glides stay on the timeline too (ADR-120).
  if ("anchor" in c && c.anchor && c.anchor.keys.length > 1) out = { ...out, anchor: { ...c.anchor, keys: c.anchor.keys.map((k) => ({ ...k, f: k.f - d })) } } as Clip;
  if (c.type === "text" && c.wordTimes) out = { ...out, wordTimes: c.wordTimes.map((f) => f - d) } as Clip;
  return out;
}

// ---- split and range clearing ----------------------------------------------

/** Seconds of the timeline past a clip's edges for which it holds what was
 * measured of its source: a transition borrows them, a trim takes them back. */
const MEASURED_PAST = 5;

/** The source seconds of clip `c` that are measured, or kept of it. */
export function measuredRange(c: TimedClip, fps: Rational): [number, number] {
  const [lo, hi] = sourceRange(c, fps), past = MEASURED_PAST * Math.max(1, (hi - lo) / framesToSeconds(c.duration, fps));
  return [lo - past, hi + past];
}

/** A piece of a clip with its own share of what was measured for every source
 * frame: whole in each, an hour cut 300 times saved 224 MB of Deflicker's. */
function withOwnMeasures(c: Clip, fps: Rational): Clip {
  if (c.type !== "video" || !(c.stabilize || c.deflicker)) return c;
  const [lo, hi] = measuredRange(c, fps);
  const share = <T extends { from: number; rate: number; times?: number[] }>(m: T | undefined, n = 0): T | undefined => {
    if (!m || !n) return m;
    const at = (t: number) => (m.times ? m.times.findLastIndex((v) => v <= t) : Math.floor((t - m.from) * m.rate));
    // One frame at the least: Stabilize holds the nearest past its ends.
    const i = Math.min(n - 1, Math.max(0, at(lo))), j = Math.max(i + 1, Math.min(n, at(hi) + 2));
    if (!i && j === n) return m;
    return { ...m, ...Object.fromEntries(Object.entries(m).flatMap(([k, v]) => (Array.isArray(v) ? [[k, v.slice(i, j)]] : []))), from: m.times ? m.times[i] : m.from + i / m.rate };
  };
  const stabilize = share(c.stabilize, c.stabilize?.x.length), deflicker = share(c.deflicker, c.deflicker?.gain.length);
  return { ...c, ...(stabilize && { stabilize }), ...(deflicker && { deflicker }) };
}

/** Two halves of `c` cut at absolute frame `at` (start < at < end). Keys stay
 * on both halves (shifted on the right) so the animation curve is unchanged. */
export function splitParts(c: Clip, at: number, fps: Rational): [Clip, Clip] {
  const r = at - c.start;
  // A tape stop and a crossfade into the next clip belong to the clip's
  // end, so only the right part keeps them.
  const left = omit({ ...c, duration: r } as Clip, ["transitionOut", "animOut", "tapeStop", "crossfade", "crossfadeCurve"]);
  const right = omit(moveLeftEdge({ ...c, id: uid("c") } as Clip, r, fps), ["animIn"]);
  if ("fadeOut" in left) (left as AudioClip).fadeOut = 0;
  if ("fadeIn" in right) (right as AudioClip).fadeIn = 0;
  if ("inserts" in right && right.inserts) right.inserts = right.inserts.map(i => ({ ...structuredClone(i), id: uid("insert") }));
  return [withOwnMeasures(left, fps), withOwnMeasures(right, fps)];
}

/**
 * CapCut's Enter in a caption: split it at a character position into two
 * captions, the words before and after. The time is where the first word
 * after is spoken (its wordTimes), or else as far in as the characters go;
 * each half keeps its own words' times. Returns the project and the
 * second caption's id, or the project unchanged when a half would be empty.
 */
export function splitCaption(p: Project, clipId: Id, caret: number): { project: Project; second?: Id } {
  const loc = findClip(p, clipId);
  const c = loc?.clip;
  if (!c || c.type !== "text") return { project: p };
  const before = c.text.slice(0, caret).trim(), after = c.text.slice(caret).trim();
  if (!before || !after) return { project: p };
  const n = before.split(/\s+/).length;
  const words = c.text.trim().split(/\s+/).length;
  const timed = c.wordTimes && c.wordTimes.length === words && words > n;
  const rel = timed ? c.wordTimes![n] : Math.round((c.duration * caret) / Math.max(1, c.text.length));
  const at = c.start + Math.min(c.duration - 1, Math.max(1, rel));
  const q = splitClip(p, clipId, at);
  const second = findTrack(q, loc!.track.id)!.clips.find((x) => x.start === at && x.type === "text")?.id;
  if (!second) return { project: p };
  const keep = (id: Id, text: string, slice: (t: number[]) => number[]) =>
    (r: Project) => updateClip(r, id, (x) => (x.type === "text" ? ({ ...x, text, ...(x.wordTimes ? { wordTimes: slice(x.wordTimes) } : {}) } as Clip) : x));
  const out = keep(second, after, (t) => t.slice(n))(keep(clipId, before, (t) => t.slice(0, n))(q));
  return { project: out, second };
}

function streamMates(p: Project, id: Id): ClipLoc[] {
  const c = findClip(p, id)?.clip;
  if (!c?.streamLayout || !c.group) return [];
  return p.tracks.flatMap(t => t.clips.filter(x => x.group === c.group && x.start === c.start && x.duration === c.duration).map(x => findClip(p, x.id)!));
}

export function splitClip(p: Project, clipId: Id, at: number): Project {
  const mates = streamMates(p, clipId);
  if (mates.length > 1) {
    if (mates.some(l => l.track.locked) || at <= mates[0].clip.start || at >= clipEnd(mates[0].clip)) return p;
    const rightGroup = uid("g");
    for (const l of mates) {
      const [left, right] = splitParts(l.clip, at, p.fps);
      p = withTrack(p, l.track.id, t => setClips(t, [...t.clips.filter(c => c.id !== l.clip.id), left, { ...right, group: rightGroup }]));
    }
    return p;
  }
  const loc = findClip(p, clipId);
  if (!loc || at <= loc.clip.start || at >= clipEnd(loc.clip)) return p;
  const [l, r] = splitParts(loc.clip, at, p.fps);
  const q = withTrack(p, loc.track.id, (t) =>
    setClips(t, [...t.clips.filter((c) => c.id !== clipId), l, r]),
  );
  // Both halves of an edit style's clip are the style's (ADR-158).
  const made = q.autoEdit, both = (ids: Id[]) => (ids.includes(clipId) ? [...ids, r.id] : ids);
  return made ? { ...q, autoEdit: { ...made, clips: both(made.clips), ...(made.pushed ? { pushed: both(made.pushed) } : {}) } } : q;
}

/** Split every clip under `at` on unlocked tracks, or only `clipIds`. */
export function splitAt(p: Project, at: number, clipIds?: Id[]): Project {
  for (const t of p.tracks) {
    if (t.locked) continue;
    for (const c of t.clips) {
      if (clipIds && !clipIds.includes(c.id)) continue;
      if (c.start < at && at < clipEnd(c)) p = splitClip(p, c.id, at);
    }
  }
  return p;
}

/** Remove [from, to) from a track's clips without moving anything else:
 * overlapping clips are trimmed or split around the hole (overwrite edit). */
function clearRange(clips: Clip[], from: number, to: number, fps: Rational): Clip[] {
  const out: Clip[] = [];
  for (const c of clips) {
    const end = clipEnd(c);
    if (end <= from || c.start >= to) out.push(c);
    else if (c.start >= from && end <= to) continue;
    else if (c.start < from && end > to) {
      const [l, rest] = splitParts(c, from, fps);
      const [, r] = splitParts(rest, to, fps);
      out.push(l, r);
    } else if (c.start < from) {
      // The cut it joined at its end is gone, and the join with it.
      out.push(omit({ ...c, duration: from - c.start } as Clip, ["transitionOut", "crossfade", "crossfadeCurve"]));
    } else out.push(moveLeftEdge(c, to - c.start, fps));
  }
  return out;
}

/** Premiere's Lift (gap stays) and Extract (ripple): take the timeline
 * range [from, to) out of every unlocked track, cutting clips that cross
 * its edges. A clip that ends at `from` loses its transition, whose
 * partner is gone. */
export function liftRange(p: Project, from: number, to: number, ripple: boolean): Project {
  if (to <= from) return p;
  const len = to - from;
  return {
    ...p,
    tracks: p.tracks.map((t) => {
      if (t.locked || !t.clips.some((c) => c.start < to && clipEnd(c) > from)) return ripple && !t.locked ? { ...t, clips: t.clips.map((c) => (c.start >= to ? ({ ...c, start: c.start - len } as Clip) : c)) } : t;
      const kept = clearRange(t.clips, from, to, p.fps).map((c) => (clipEnd(c) === from && "transitionOut" in c && c.transitionOut ? (omit(c, ["transitionOut"]) as Clip) : c));
      return { ...t, clips: ripple ? kept.map((c) => (c.start >= to ? ({ ...c, start: c.start - len } as Clip) : c)) : kept };
    }),
  };
}

// ---- add, delete, move ------------------------------------------------------

export type PlaceMode = "overwrite" | "insert";

const fitsTrack = (c: Clip, kind: TrackKind) => (c.type === "audio") === (kind === "audio");

/** Place a clip on a track. Overwrite clears the range under it; insert
 * ripples everything at or after its start to make room (splitting a clip
 * that straddles the insertion point). */
export function addClip(p: Project, trackId: Id, clip: Clip, mode: PlaceMode = "overwrite"): Project {
  const track = findTrack(p, trackId);
  if (!track || !fitsTrack(clip, track.kind)) return p;
  return withTrack(p, trackId, (t) => {
    if (mode === "overwrite") {
      return setClips(t, [...clearRange(t.clips, clip.start, clipEnd(clip), p.fps), clip]);
    }
    const shifted: Clip[] = [];
    for (const c of t.clips) {
      if (clipEnd(c) <= clip.start) shifted.push(c);
      else if (c.start >= clip.start) shifted.push({ ...c, start: c.start + clip.duration });
      else {
        const [l, r] = splitParts(c, clip.start, p.fps);
        shifted.push(l, { ...r, start: r.start + clip.duration });
      }
    }
    return setClips(t, [...shifted, clip]);
  });
}

/** Delete clips. Ripple closes each hole by pulling later clips on the same
 * track left (Premiere's ripple delete, CapCut's main-track behavior). */
export function deleteClips(p: Project, ids: Id[], ripple = false): Project {
  const gone = new Set(ids);
  // Nothing it may take (all of them on locked tracks): no change, no undo step.
  if (!p.tracks.some((t) => !t.locked && t.clips.some((c) => gone.has(c.id)))) return p;
  return {
    ...p,
    tracks: p.tracks.map((t) => {
      if (t.locked || !t.clips.some((c) => gone.has(c.id))) return t;
      if (!ripple) return { ...t, clips: t.clips.filter((c) => !gone.has(c.id)) };
      let shift = 0;
      const out: Clip[] = [];
      for (const c of t.clips) {
        if (gone.has(c.id)) {
          shift += c.duration;
          continue;
        }
        out.push(shift ? { ...c, start: c.start - shift } : c);
      }
      return setClips(t, out);
    }),
  };
}

/** Pack a track's clips end to end from frame 0: turning the magnet on,
 * close_gaps. An edit's own magnet is closeOpenedGaps. */
export function compactTrack(p: Project, trackId: Id): Project {
  return withTrack(p, trackId, (t) => {
    let at = 0;
    const clips = t.clips.map((c) => {
      const moved = c.start === at ? c : { ...c, start: at };
      at += c.duration;
      return moved;
    });
    return { ...t, clips };
  });
}

/**
 * The magnet after an edit: the track's clips pulled left over the gaps
 * the edit opened (a clip deleted or dragged away, a tail or head
 * trimmed), never over a gap that was there before it. A clip keeps at
 * most the empty time that lay, before the edit, between it and the clip
 * now before it; a new clip after an old one (or the start) keeps the empty
 * time that lay between that clip and where it now starts, so a piece left
 * by a cut (remove_silences taking a shot's head, a drop at a shot's start)
 * keeps the pause before it, and one dropped past the end keeps none. A
 * pause left on the main track on
 * purpose (an agent's breath before a drop) survives every later edit, an
 * AI tool's included, which used to pack the track and move every later
 * shot without a word (ADR-102).
 */
export function closeOpenedGaps(before: Project, after: Project, trackId: Id): Project {
  const t = findTrack(after, trackId);
  if (!t) return after;
  const old = new Map((findTrack(before, trackId)?.clips ?? []).map((c) => [c.id, c] as const));
  // The empty stretches before the edit, from frame 0, and the one right
  // before each clip.
  const holes: [number, number][] = [];
  const gapBefore = new Map<Id, number>();
  let end = 0;
  for (const c of old.values()) {
    if (c.start > end) holes.push([end, c.start]);
    gapBefore.set(c.id, Math.max(0, c.start - end));
    end = Math.max(end, clipEnd(c));
  }
  const emptyIn = (a: number, b: number) => holes.reduce((n, [x, y]) => n + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0);
  let at = 0, prevEnd = 0, moved = false;
  let prev: Clip | undefined;
  const clips = t.clips.map((c) => {
    const was = old.get(c.id), prevWas = prev && old.get(prev.id);
    // After a new clip, the gap it had (none for a new clip); after an old
    // one (or the start), all the empty time that lay between them.
    const from = prevWas ? clipEnd(prevWas) : 0;
    const keep = prev && !prevWas ? (was ? gapBefore.get(c.id)! : 0) : emptyIn(from, was ? was.start : c.start);
    const start = at + Math.max(0, Math.min(c.start - prevEnd, keep));
    prevEnd = Math.max(prevEnd, clipEnd(c));
    at = start + c.duration;
    prev = c;
    if (start === c.start) return c;
    moved = true;
    return { ...c, start } as Clip;
  });
  return moved ? withTrack(after, trackId, (x) => ({ ...x, clips })) : after;
}

/** Is [start, start+duration) free on the track, ignoring `ignore`? */
export function rangeFree(t: Track, start: number, duration: number, ignore?: Id): boolean {
  return t.clips.every((c) => c.id === ignore || clipEnd(c) <= start || c.start >= start + duration);
}

export interface MoveOptions {
  /** The magnetic main track reorders instead of overlapping. */
  magnet?: boolean;
  /** Unclamped timeline position used to choose a magnetic insertion slot. */
  insertionFrame?: number;
  /** What to do when the destination is occupied: overwrite what is there
   * (Premiere) or put the clip on a new track (CapCut). */
  collision?: "overwrite" | "newTrack";
}

export function moveClip(
  p: Project,
  clipId: Id,
  trackId: Id,
  start: number,
  opts: MoveOptions = {},
): Project {
  const loc = findClip(p, clipId);
  const target = findTrack(p, trackId);
  if (!loc || !target || target.locked || loc.track.locked || !fitsTrack(loc.clip, target.kind)) {
    return p;
  }
  const clip = { ...loc.clip, start: Math.max(0, Math.round(start)) } as Clip;
  const q = withTrack(p, loc.track.id, (t) => ({
    ...t,
    clips: t.clips.filter((c) => c.id !== clipId),
  }));
  return placeClip(q, trackId, clip, { ...opts, insertionFrame: opts.insertionFrame ?? start });
}

/** Put a new clip on a track under the move rules: magnetic main track
 * reorders, a free spot takes it, an occupied one either overwrites or
 * spills onto a fresh track (see MoveOptions). */
export function placeClip(p: Project, trackId: Id, clip: Clip, opts: MoveOptions = {}): Project {
  const dest = findTrack(p, trackId);
  if (!dest || dest.locked || !fitsTrack(clip, dest.kind)) return p;
  if (opts.magnet && dest.main) {
    // Compare the requested position before clamping; ties insert before.
    const start = opts.insertionFrame ?? clip.start;
    const position = start <= 0 ? start : start + clip.duration / 2;
    const others = dest.clips;
    let index = others.findIndex((c) => c.start + c.duration / 2 >= position);
    if (index < 0) index = others.length;
    const ordered = [...others.slice(0, index), clip, ...others.slice(index)];
    let at = 0;
    const clips = ordered.map((c) => {
      const placed = { ...c, start: at } as Clip;
      at += c.duration;
      return placed;
    });
    return withTrack(p, trackId, (t) => ({ ...t, clips }));
  }
  if (rangeFree(dest, clip.start, clip.duration) || opts.collision !== "newTrack") {
    return addClip(p, trackId, clip, "overwrite");
  }
  // CapCut: dropping onto an occupied overlay spot makes room on a new track
  // just above it (below it for audio, which stacks downward).
  // A stem's overflow stays that stem (ADR-098): SFX under SFX.
  const fresh = { ...createTrack(dest.kind, dest.kind === "audio" ? (dest.role ? dest.name : "Audio") : "Video"), ...(dest.role ? { role: dest.role } : {}) };
  const at = p.tracks.findIndex((t) => t.id === trackId) + (dest.kind === "audio" ? 1 : 0);
  const q = { ...p, tracks: [...p.tracks.slice(0, at), fresh, ...p.tracks.slice(at)] };
  return addClip(q, fresh.id, clip, "overwrite");
}

// ---- trims ------------------------------------------------------------------

export type Edge = "start" | "end";

/**
 * Drag one edge of a clip to `frame`.
 * - Normal trim: limited by source handles and by the neighbor (no overlap).
 * - Ripple trim: the clip's later neighbors on the track move with the edge,
 *   so no gap opens and nothing is covered (Premiere's ripple edit tool).
 */
export function trimClip(p: Project, clipId: Id, edge: Edge, frame: number, ripple = false): Project {
  const mates = streamMates(p, clipId);
  if (mates.length > 1) {
    if (mates.some(l => l.track.locked)) return p;
    const bounds = mates.map(l => trimBounds(p, l, edge, ripple));
    const to = Math.max(Math.max(...bounds.map(b => b.lo)), Math.min(Math.round(frame), ...bounds.map(b => b.hi)));
    for (const l of mates) p = trimOneClip(p, l.clip.id, edge, to, ripple);
    return p;
  }
  return trimOneClip(p, clipId, edge, frame, ripple);
}

function trimOneClip(p: Project, clipId: Id, edge: Edge, frame: number, ripple = false): Project {
  const loc = findClip(p, clipId);
  if (!loc || loc.track.locked) return p;
  const { clip: c, track } = loc;
  const { lo, hi } = trimBounds(p, loc, edge, ripple);
  frame = Math.round(frame);
  if (edge === "start") {
    const to = Math.min(Math.max(frame, lo), hi);
    const d = to - c.start;
    if (d === 0) return p;
    if (!ripple) return updateClip(p, clipId, (x) => moveLeftEdge(x, d, p.fps));
    // Ripple at the head keeps the clip's start where it is and shifts the
    // clip plus everything after it by the change in duration.
    const trimmed = moveLeftEdge(c, d, p.fps);
    const shift = -d;
    return withTrack(p, track.id, (t) =>
      setClips(
        t,
        t.clips.map((x) =>
          x.id === clipId
            ? { ...trimmed, start: c.start }
            : x.start >= clipEnd(c)
              ? { ...x, start: x.start + shift }
              : x,
        ),
      ),
    );
  }
  const to = Math.max(Math.min(frame, hi), lo);
  const d = to - clipEnd(c);
  if (d === 0) return p;
  return withTrack(p, track.id, (t) =>
    setClips(
      t,
      t.clips.map((x) =>
        x.id === clipId
          ? ({ ...x, duration: x.duration + d } as Clip)
          : ripple && x.start >= clipEnd(c)
            ? { ...x, start: x.start + d }
            : x,
      ),
    ),
  );
}

/** What stops a trim: the source running out, the neighbor on the track
 * (a trim without ripple stops at it), the timeline's start, or the
 * clip's own last frame. */
export type TrimStop = "source" | "neighbor" | "zero" | "length";

/** The frames an edge can reach in a trim, lo..hi, and what sets each. */
function trimBounds(p: Project, loc: ClipLoc, edge: Edge, ripple: boolean): { lo: number; hi: number; loBy: TrimStop; hiBy: TrimStop } {
  const { clip: c, track, clipIndex } = loc;
  if (edge === "start") {
    const prev = track.clips[clipIndex - 1];
    const bounds: [number, TrimStop][] = [[c.start - roomLeft(p, c), "source"], [0, "zero"]];
    if (!ripple && prev) bounds.push([clipEnd(prev), "neighbor"]);
    const [lo, loBy] = bounds.reduce((a, b) => (b[0] > a[0] ? b : a));
    return { lo, loBy, hi: clipEnd(c) - 1, hiBy: "length" };
  }
  const next = track.clips[clipIndex + 1];
  let hi = clipEnd(c) + roomRight(p, c), hiBy: TrimStop = "source";
  if (!ripple && next && next.start < hi) [hi, hiBy] = [next.start, "neighbor"];
  return { lo: c.start + 1, loBy: "length", hi, hiBy };
}

/**
 * Where a trim of `edge` to `frame` stops short of it, and why; null when
 * it gets there. trim_clip answers with this, so an agent that asked for
 * 8 s and got 7.833 learns the source ran out (ADR-102).
 */
export function trimStop(p: Project, clipId: Id, edge: Edge, frame: number, ripple = false): { at: number; why: TrimStop } | null {
  const loc = findClip(p, clipId);
  if (!loc || loc.track.locked) return null;
  const b = trimBounds(p, loc, edge, ripple);
  const f = Math.round(frame);
  return f < b.lo ? { at: b.lo, why: b.loBy } : f > b.hi ? { at: b.hi, why: b.hiBy } : null;
}

/** Roll edit: move the cut between two adjacent clips; the sequence length
 * does not change. Limited by both clips' source handles. */
export function rollEdit(p: Project, leftId: Id, rightId: Id, frame: number): Project {
  const b = rollBounds(p, leftId, rightId);
  if (!b) return p;
  const cut = Math.min(Math.max(Math.round(frame), b.lo), b.hi);
  const d = cut - b.cut;
  if (d === 0) return p;
  let q = updateClip(p, leftId, (c) => ({ ...c, duration: c.duration + d }) as Clip);
  q = updateClip(q, rightId, (c) => moveLeftEdge(c, d, p.fps));
  return q;
}

/** The frames a roll can move the cut between two touching clips to, and
 * which clip and limit sets each end: the right clip's source (nothing
 * earlier) or the left clip keeping a frame; the left clip's source
 * (nothing later) or the right clip keeping a frame. Null when the clips
 * do not touch on one track. */
export function rollBounds(p: Project, leftId: Id, rightId: Id): { cut: number; lo: number; hi: number; loBy: [Clip, TrimStop]; hiBy: [Clip, TrimStop] } | null {
  const L = findClip(p, leftId);
  const R = findClip(p, rightId);
  if (!L || !R || L.track.id !== R.track.id || clipEnd(L.clip) !== R.clip.start) return null;
  const [lo, loBy]: [number, [Clip, TrimStop]] = L.clip.start + 1 >= R.clip.start - roomLeft(p, R.clip) ? [L.clip.start + 1, [L.clip, "length"]] : [R.clip.start - roomLeft(p, R.clip), [R.clip, "source"]];
  const [hi, hiBy]: [number, [Clip, TrimStop]] = clipEnd(R.clip) - 1 <= clipEnd(L.clip) + roomRight(p, L.clip) ? [clipEnd(R.clip) - 1, [R.clip, "length"]] : [clipEnd(L.clip) + roomRight(p, L.clip), [L.clip, "source"]];
  return { cut: R.clip.start, lo, hi, loBy, hiBy };
}

/** Slip: change which part of the source plays, keeping position and length.
 * A frame of slip moves the source window by the clip's mean rate, so a
 * ramp keeps its shape and only the material under it changes. */
export function slipClip(p: Project, clipId: Id, deltaFrames: number): Project {
  const loc = findClip(p, clipId);
  if (!loc || !isTimed(loc.clip) || loc.clip.freeze) return p;
  const c = loc.clip;
  const per = sourcePerFrame(c, p.fps);
  const [lo, hi] = sourceRange(c, p.fps);
  const earlier = Math.max(0, Math.floor(lo / per + 1e-6));
  const later = Math.max(0, Math.floor((sourceSeconds(p, c) - hi) / per + 1e-6));
  const d = Math.min(Math.max(Math.round(deltaFrames), -earlier), later);
  if (d === 0) return p;
  return updateClip(p, clipId, (x) => ({ ...x, in: (x as VideoClip).in + d * per }) as Clip);
}

/**
 * Slip by seconds of source, as slip_clip's `by` says: the window of
 * source the clip reads moves by exactly that much (less where the file
 * ends), whatever the clip's speed or ramp. slipClip, the timeline drag,
 * moves it by timeline frames at the clip's mean rate, which multiplied an
 * agent's 0.75 s by a ramp's mean 1.48 (ADR-102). Returns the project and
 * the seconds actually moved.
 */
export function slipBySource(p: Project, clipId: Id, seconds: number): { project: Project; moved: number } {
  const loc = findClip(p, clipId);
  if (!loc || !isTimed(loc.clip) || loc.clip.freeze) return { project: p, moved: 0 };
  const c = loc.clip;
  const [lo, hi] = sourceRange(c, p.fps);
  // A sound's clip of a whole file reads up to a frame past its end
  // (ADR-113): no room either way then, not a slip back past source 0.
  const moved = Math.min(Math.max(seconds, -lo), Math.max(0, sourceSeconds(p, c) - hi));
  if (!(Math.abs(moved) > 1e-9)) return { project: p, moved: 0 };
  return { project: updateClip(p, clipId, (x) => ({ ...x, in: (x as TimedClip).in + moved }) as Clip), moved };
}

/** Slide: move a clip between its neighbors; the previous clip's end and the
 * next clip's start absorb the move, so the sequence length is unchanged. */
export function slideClip(p: Project, clipId: Id, deltaFrames: number): Project {
  const loc = findClip(p, clipId);
  if (!loc || loc.track.locked) return p;
  const { clip: c, track, clipIndex } = loc;
  const prev = track.clips[clipIndex - 1];
  const next = track.clips[clipIndex + 1];
  if (!prev || !next || clipEnd(prev) !== c.start || clipEnd(c) !== next.start) return p;
  const lo = Math.max(-(prev.duration - 1), -roomLeft(p, next));
  const hi = Math.min(next.duration - 1, roomRight(p, prev));
  const d = Math.min(Math.max(Math.round(deltaFrames), lo), hi);
  if (d === 0) return p;
  let q = updateClip(p, prev.id, (x) => ({ ...x, duration: x.duration + d }) as Clip);
  q = updateClip(q, clipId, (x) => ({ ...x, start: x.start + d }) as Clip);
  q = updateClip(q, next.id, (x) => moveLeftEdge(x, d, p.fps));
  return q;
}

// ---- speed, freeze, detach -------------------------------------------------

/** Give a clip a new length (and the fields that go with it), rippling the
 * later clips on its track by the difference. Every frame of it starts
 * inside the file: a clip slowed back down grew by what its shortest
 * length, one frame, had rounded up (ADR-152). */
function retime(p: Project, clipId: Id, fn: (c: TimedClip) => TimedClip): Project {
  const loc = findClip(p, clipId);
  if (!loc || !isTimed(loc.clip)) return p;
  const c = loc.clip;
  const to = fn(c);
  if (to === c) return p;
  const next = { ...to, duration: Math.min(to.duration, Math.max(1, sourceFrames(p, to, true))) };
  const d = next.duration - c.duration;
  return withTrack(p, loc.track.id, (t) =>
    setClips(
      t,
      t.clips.map((x) => (x.id === clipId ? next : d && x.start >= clipEnd(c) ? { ...x, start: x.start + d } : x)),
    ),
  );
}

/** Frames' worth of source (at the project rate) a clip reads. */
const spanFrames = (c: TimedClip, fps: Rational) => (sourceOffset(c, c.duration, fps) * fps.num) / fps.den;

/** Constant speed change (CapCut's Standard tab). The clip keeps its source
 * range, so its timeline length scales; later clips on the track ripple by
 * the difference. A speed curve gives way to the constant speed. */
export function setSpeed(p: Project, clipId: Id, speed: number): Project {
  if (!(speed > 0)) return p;
  return retime(p, clipId, (c) => {
    const duration = Math.max(1, Math.round(spanFrames(c, p.fps) / speed));
    return { ...omit(c, ["speedCurve"]), speed, duration };
  });
}

/**
 * Apply a speed curve given over the clip normalized (t 0..1), or remove it
 * with null (back to the constant speed). The source range stays; the length
 * becomes span / mean speed, as in CapCut, and later clips ripple.
 */
export function setSpeedCurve(p: Project, clipId: Id, norm: NormPoint[] | null, preset?: string): Project {
  if (norm && !norm.length) return p;
  // ponytail: a compound's sound is mixed through linear time maps
  // (lib/audio.ts); a curve on one needs a composed map there first.
  if (norm && findClip(p, clipId)?.clip.type === "compound") return p;
  return retime(p, clipId, (c) => {
    if (!norm) {
      if (!c.speedCurve) return c;
      return { ...omit(c, ["speedCurve"]), duration: Math.max(1, Math.round(spanFrames(c, p.fps) / c.speed)) };
    }
    const duration = Math.max(1, Math.round(spanFrames(c, p.fps) / meanSpeed(norm)));
    return { ...c, duration, speedCurve: { ...(preset ? { preset } : {}), points: toFrames(norm, duration) } };
  });
}

/** Why a clip cannot play backward, or null when it can: the one rule
 * set_reverse and the clip menu's Reverse share. */
export function reverseProblem(c: Clip): string | null {
  if (!isTimed(c)) return `${c.type} clips cannot play backward`;
  if (c.freeze) return "a freeze frame has no direction";
  if (c.type === "compound") return "compound clips cannot play backward yet; reverse the clips inside with edit_compound";
  return null;
}

/** Play a clip backward (or forward again) over the same source range.
 * `in` moves to the other end, since it is where playback begins. */
export function setReverse(p: Project, clipId: Id, reverse: boolean): Project {
  const loc = findClip(p, clipId);
  if (!loc || !isTimed(loc.clip) || loc.clip.type === "compound" || loc.clip.freeze || !!loc.clip.reverse === reverse) return p;
  const c = loc.clip;
  const [lo, hi] = sourceRange(c, p.fps);
  return updateClip(p, clipId, () => (reverse ? { ...c, reverse: true, in: hi } : { ...omit(c, ["reverse"]), in: Math.max(0, lo) }));
}

/** CapCut's "Change pitch" toggle: off keeps the pitch at any speed. */
export function setChangePitch(p: Project, clipIds: Id[], on: boolean): Project {
  for (const id of clipIds) {
    p = updateClip(p, id, (c) => (!isTimed(c) ? c : on ? { ...c, changePitch: true } : omit(c, ["changePitch"])));
  }
  return p;
}

/** A held frame at `at` (CapCut's Freeze). Insert splits the clip there
 * and ripples the rest of the track; at the clip's last frame the still
 * takes that frame's place, since the one frame left after it showed the
 * same picture (ADR-113). Overwrite lays the still over what is there (the
 * rest of the shot, a gap left for it) and moves nothing. Returns the
 * project unchanged when `at` is outside a video clip. */
export function freezeFrame(p: Project, clipId: Id, at: number, frames: number, mode: PlaceMode = "insert"): Project {
  const loc = findClip(p, clipId);
  if (!loc || loc.clip.type !== "video" || at < loc.clip.start || at >= clipEnd(loc.clip)) {
    return p;
  }
  const c = loc.clip;
  // Held as it is keyed there: a push-in frozen midway stays pushed in.
  const held = Object.keys(c.keyframes ?? {}).reduce((x, path) => setPath(x, path, paramAt(c, path, at - c.start)), c);
  const freeze: VideoClip = {
    // Muted, so its inserts would do nothing but share their ids.
    ...omit(held, ["transitionOut", "animIn", "animOut", "keyframes", "speedCurve", "reverse", "inserts"]),
    id: uid("c"),
    start: at,
    duration: frames,
    in: Math.max(0, sourceTimeAt(c, at, p.fps)),
    freeze: true,
    muted: true,
  };
  if (mode === "overwrite") return addClip(p, loc.track.id, freeze, "overwrite");
  const last = at > c.start && at === clipEnd(c) - 1;
  // The last frame's own transition and out animation end the still now.
  const still = last ? ({ ...freeze, ...(c.transitionOut ? { transitionOut: c.transitionOut } : {}), ...(c.animOut ? { animOut: c.animOut } : {}) } as VideoClip) : freeze;
  let q = at > c.start ? splitClip(p, clipId, at) : p;
  q = addClip(q, loc.track.id, still, "insert");
  const tail = last ? findTrack(q, loc.track.id)!.clips.find((x) => x.start === at + frames) : undefined;
  return tail ? deleteClips(q, [tail.id], true) : q;
}

/** Keyframe paths that shape a clip's sound. */
const SOUND_KEYS = /^(volume|pan|eq|lowpass|highpass|echo|reverb)(\.|$)/;

/** Move a video clip's sound onto an audio track (CapCut's Extract audio),
 * so J/L cuts and separate audio edits become possible. The picture and
 * its sound are linked as a group (Premiere's linked clips): they select,
 * move and delete together, Alt takes one side alone, and each edge trims
 * on its own; Ungroup unlinks them. */
export function detachAudio(p: Project, clipId: Id): Project {
  const loc = findClip(p, clipId);
  if (!loc || loc.clip.type !== "video" || loc.clip.muted) return p;
  const v = loc.clip;
  const keys = Object.entries(v.keyframes ?? {}).filter(([path]) => SOUND_KEYS.test(path));
  const audio: AudioClip = {
    id: uid("c"),
    type: "audio",
    assetId: v.assetId,
    start: v.start,
    duration: v.duration,
    in: v.in,
    speed: v.speed,
    ...(v.speedCurve ? { speedCurve: v.speedCurve } : {}),
    ...(v.reverse ? { reverse: true } : {}),
    ...(v.changePitch ? { changePitch: true } : {}),
    ...(v.freeze ? { freeze: true } : {}),
    volume: v.volume,
    pan: v.pan,
    fadeIn: v.fadeIn,
    fadeOut: v.fadeOut,
    ...Object.fromEntries((["pitch", "fadeInCurve", "fadeOutCurve", "voice", "saturation", "ringMod", "mono", "eq", "compressor", "fill", "highpass", "lowpass", "echo", "reverb", "tapeStop"] as const).filter((key) => v[key] !== undefined).map((key) => [key, structuredClone(v[key])])),
    muted: false,
    ...(v.inserts ? { inserts: v.inserts.map(i => ({ ...structuredClone(i), id: uid("insert") })) } : {}),
    ...(keys.length ? { keyframes: structuredClone(Object.fromEntries(keys)) } : {}),
    group: v.group ?? uid("g"),
  };
  let q = updateClip(p, clipId, (c) => ({ ...c, muted: true, group: audio.group }) as Clip);
  let track = q.tracks.find((t) => t.kind === "audio" && !t.locked && rangeFree(t, audio.start, audio.duration));
  if (!track) {
    track = createTrack("audio", "Audio");
    q = { ...q, tracks: [...q.tracks, track] };
  }
  return addClip(q, track.id, audio);
}

// ---- parameters and keyframes ----------------------------------------------

/** Set a parameter. If the path is keyframed, the value becomes a keyframe at
 * clip-relative frame `f` instead (pro editors' "auto-key" behavior).
 * `hold`: what plays before `f` stays as it was, a key on the frame before
 * keeping it, so the value changes over that one frame instead of ramping
 * from the key before (a 4 s swell under a voice, ADR-113); a path with
 * no keys gets those two keys. */
export function setParam(p: Project, clipIds: Id[], path: string, value: number, f?: number, hold = false): Project {
  for (const id of clipIds) {
    p = updateClip(p, id, (c) => {
      const keys = c.keyframes?.[path] ?? [];
      if ((keys.length || hold) && f !== undefined) {
        const before = hold && f > 0 && !keys.some((k) => k.f === f - 1) ? upsertKey(keys, { f: f - 1, v: paramAt(c, path, f - 1) }) : keys;
        if (!before.length) return setPath(c, path, value);
        return { ...c, keyframes: { ...c.keyframes, [path]: upsertKey(before, { ...keys.find((k) => k.f === f), f, v: value }) } };
      }
      return setPath(c, path, value);
    });
  }
  return p;
}

/** A sound clip's level set to `gain`: its volume, and its volume keys (a
 * duck, a swell) scaled so the loudest is `gain`, their shape kept.
 * normalize_loudness sets a ducked song this way: the volume under its keys
 * is never heard, and set_param refuses it without at (ADR-110). */
export function setLevel(p: Project, clipId: Id, gain: number): Project {
  return updateClip(p, clipId, (c) => {
    if (!("volume" in c)) return c;
    const keys = c.keyframes?.volume;
    const top = keys?.length ? Math.max(...keys.map((k) => k.v)) : 0;
    const scaled = keys?.length && top > 0 ? { keyframes: { ...c.keyframes, volume: keys.map((k) => ({ ...k, v: +((k.v * gain) / top).toFixed(5) })) } } : {};
    return { ...c, volume: gain, ...scaled } as Clip;
  });
}

/** Mirror pictures: each given direction is set as asked, the other kept. */
export function setFlip(p: Project, clipIds: Id[], flip: { horizontal?: boolean; vertical?: boolean }): Project {
  for (const id of clipIds) {
    p = updateClip(p, id, (c) => {
      if (!("transform" in c)) return c;
      const t = { ...c.transform, flipX: flip.horizontal ?? c.transform.flipX, flipY: flip.vertical ?? c.transform.flipY };
      return t.flipX === c.transform.flipX && t.flipY === c.transform.flipY ? c : ({ ...c, transform: t } as Clip);
    });
  }
  return p;
}

/** CapCut's Uniform scale switch. Off: the vertical scale starts as a copy
 * of the scale, keys included, so nothing moves. On: the vertical scale
 * and its keys go, and the picture takes the horizontal scale. */
export function setUniformScale(p: Project, clipIds: Id[], uniform: boolean): Project {
  for (const id of clipIds) {
    p = updateClip(p, id, (c) => {
      if (!("transform" in c) || (c.transform.scaleY === undefined) === uniform) return c;
      const keys = { ...c.keyframes };
      const transform = { ...c.transform };
      if (uniform) {
        delete transform.scaleY;
        delete keys["transform.scaleY"];
      } else {
        transform.scaleY = transform.scale;
        if (keys["transform.scale"]) keys["transform.scaleY"] = keys["transform.scale"].map((k) => ({ ...k }));
      }
      return { ...c, transform, keyframes: Object.keys(keys).length ? keys : undefined } as Clip;
    });
  }
  return p;
}

/** Add a keyframe at `f` holding the current value, or remove the one there. */
export function toggleKeyframe(p: Project, clipId: Id, path: string, f: number, current: number): Project {
  return updateClip(p, clipId, (c) => {
    const keys = c.keyframes?.[path] ?? [];
    const has = keys.some((k) => k.f === f);
    const next = has ? keys.filter((k) => k.f !== f) : upsertKey(keys, { f, v: current });
    const all = { ...c.keyframes, [path]: next };
    if (!next.length) delete all[path];
    return { ...c, keyframes: Object.keys(all).length ? all : undefined } as Clip;
  });
}

/** Attach a transition to the cut after `clipId`. Only adjacent clips can
 * share one, and only pictures: an adjustment layer has none to mix. Its
 * length is capped by the shorter clip. */
export function setTransition(p: Project, clipId: Id, tr: Transition | null): Project {
  const loc = findClip(p, clipId);
  if (!loc) return p;
  const next = loc.track.clips[loc.clipIndex + 1];
  if (tr && (!next || next.start !== clipEnd(loc.clip) || loc.clip.type === "adjustment" || next.type === "adjustment")) return p;
  return updateClip(p, clipId, (c) => {
    if (!tr) return omit(c, ["transitionOut"]);
    const max = Math.min(c.duration, next!.duration);
    return { ...c, transitionOut: { ...tr, duration: Math.max(2, Math.min(tr.duration, max)) } } as Clip;
  });
}

/** Attach, change or remove a video clip's background removal (the
 * matte reference; the matte file itself stays where it is). */
export function setCutout(p: Project, clipId: Id, cutout: Cutout | undefined): Project {
  return updateClip(p, clipId, (c) => {
    if (c.type !== "video") return c;
    return cutout ? { ...c, cutout } : omit(c, ["cutout"]);
  });
}

// ---- tracks and markers -----------------------------------------------------

/** A track of captions only (add_captions, a voiceover's captions). */
export const isCaptionTrack = (t: Track) => t.kind === "video" && t.clips.length > 0 && t.clips.every((c) => c.type === "text" && !!c.caption);

/** Where a new top video track goes: under the rows of captions at the
 * top of the stack, so the captions stay the top layer (ADR-121): the
 * third film test's spotlights, added on new tracks, dimmed its captions.
 * A captions row moved down by hand keeps where it was put. */
export function topIndex(p: Project): number {
  let i = Math.max(0, p.tracks.findIndex((t) => t.kind === "video"));
  while (i < p.tracks.length && isCaptionTrack(p.tracks[i])) i++;
  return i;
}

/** Add a track at `index`; by default an audio track at the bottom and a
 * video track on top, under the captions (topIndex). */
export function addTrack(p: Project, track: Track, index?: number): Project {
  const i = index ?? (track.kind === "audio" ? p.tracks.length : topIndex(p));
  const at = Math.max(0, Math.min(i, p.tracks.length));
  return { ...p, tracks: [...p.tracks.slice(0, at), track, ...p.tracks.slice(at)] };
}

export function updateTrack(p: Project, trackId: Id, patch: Partial<Track>): Project {
  return withTrack(p, trackId, (t) => ({ ...t, ...patch }));
}

/** Remove tracks that hold nothing, except the main track and the last
 * track of each kind (CapCut tidies empty tracks away the same way). */
export function pruneEmptyTracks(p: Project): Project {
  const tracks = p.tracks.filter((t) => t.main || t.clips.length > 0);
  return tracks.length === p.tracks.length ? p : { ...p, tracks };
}

export function addMarker(p: Project, m: Marker): Project {
  return { ...p, markers: [...p.markers, m].sort((a, b) => a.frame - b.frame) };
}

export function removeMarker(p: Project, id: Id): Project {
  return { ...p, markers: p.markers.filter((m) => m.id !== id) };
}

/** Every clip edge and marker on unlocked, visible tracks — snapping targets. */
export function editPoints(p: Project, exclude: Set<Id> = new Set()): number[] {
  const pts = new Set<number>([0]);
  for (const t of p.tracks) {
    for (const c of t.clips) {
      if (exclude.has(c.id)) continue;
      pts.add(c.start);
      pts.add(clipEnd(c));
    }
  }
  for (const m of p.markers) pts.add(m.frame);
  return [...pts].sort((a, b) => a - b);
}

// ---- magnet and linkage -------------------------------------------------------

export interface SettleOptions {
  /** Close the gaps the edit opened on the main track (CapCut's main
   * track magnet); gaps that were already there stay (closeOpenedGaps). */
  magnet: boolean;
  /** Clips that sit on a main-track clip move with it when it moves
   * (CapCut's linkage), so titles stay on their shots through ripples. */
  linkage: boolean;
}

/** Frames of [a, a+da) that overlap [b, b+db). */
const overlap = (a: number, da: number, b: number, db: number) => Math.max(0, Math.min(a + da, b + db) - Math.max(a, b));

/** What a clip reads at a constant rate: its file (or compound), the
 * second its first frame reads, seconds per frame and direction; null for
 * a freeze, a speed curve or a clip with no source time. */
function readsOf(c: Clip, fps: Rational): { key: string; at: number; rate: number; dir: number } | null {
  if (c.type === "image") return { key: `i:${c.assetId}`, at: c.imageIn ?? 0, rate: fps.den / fps.num, dir: 1 };
  if (!isTimed(c) || c.freeze || c.speedCurve) return null;
  return { key: c.type === "compound" ? `k:${c.compoundId}` : `a:${c.assetId}`, at: c.in, rate: (c.speed * fps.den) / fps.num, dir: c.reverse ? -1 : 1 };
}

/** Frames an edit took off a shot's head, by what its first frame reads now
 * (negative: given back). Null when that cannot be told.
 * ponytail: a shot with a speed curve or a freeze answers null, so a trim
 * of its head carries nothing; compare the curve's points when it matters. */
function headCut(o: Clip, n: Clip, fps: Rational): number | null {
  const a = readsOf(o, fps), b = readsOf(n, fps);
  if (!a || !b || a.key !== b.key || a.rate !== b.rate || a.dir !== b.dir) return null;
  return Math.round((a.dir * (b.at - a.at)) / a.rate);
}

/** The pieces cut off old main-track shots that are still there, shorter
 * (a split's second half, moved by a freeze frame or an insert after it):
 * where each played before the edit and how far it moved. A new clip two
 * old shots could have given, or pieces that claim more of a shot than it
 * lost (a replay of its own frames inserted into it), move nothing. */
function pieceMoves(oldMain: Track, newMain: Track, fps: Rational): { start: number; duration: number; delta: number }[] {
  const span = (c: Clip, x: { at: number; rate: number; dir: number }): [number, number] => {
    const end = x.at + x.dir * c.duration * x.rate;
    return [Math.min(x.at, end), Math.max(x.at, end)];
  };
  const claims = new Map<Id, { n: Clip; start: number; lo: number; hi: number }[]>();
  const old = new Set(oldMain.clips.map((c) => c.id));
  const nowById = new Map(newMain.clips.map((c) => [c.id, c]));
  // Only shots that got shorter can have given a piece.
  const cut = oldMain.clips.filter((o) => (nowById.get(o.id)?.duration ?? Infinity) < o.duration);
  for (const n of newMain.clips) {
    const r = cut.length ? readsOf(n, fps) : null;
    if (!r || old.has(n.id)) continue;
    const eps = r.rate / 2;
    const [lo, hi] = span(n, r);
    const found: { o: Clip; start: number }[] = [];
    for (const o of cut) {
      const ro = readsOf(o, fps);
      const now = nowById.get(o.id)!;
      const rn = readsOf(now, fps);
      if (!ro || !rn || ro.key !== r.key || ro.rate !== r.rate || ro.dir !== r.dir) continue;
      const [olo, ohi] = span(o, ro), [klo, khi] = span(now, rn);
      if (lo < olo - eps || hi > ohi + eps || Math.min(hi, khi) - Math.max(lo, klo) > eps) continue;
      found.push({ o, start: o.start + Math.round((r.dir * (r.at - ro.at)) / r.rate) });
    }
    if (found.length !== 1) continue;
    const { o, start } = found[0];
    claims.set(o.id, [...(claims.get(o.id) ?? []), { n, start, lo, hi }]);
  }
  const moves: { start: number; duration: number; delta: number }[] = [];
  for (const [id, list] of claims) {
    const o = cut.find((c) => c.id === id)!;
    const lost = o.duration - nowById.get(id)!.duration;
    const sorted = [...list].sort((x, y) => x.lo - y.lo);
    const apart = sorted.every((x, i) => i === 0 || x.lo >= sorted[i - 1].hi - (readsOf(o, fps)!.rate / 2));
    if (!apart || list.reduce((n, x) => n + x.n.duration, 0) > lost) continue;
    for (const x of list) if (x.start !== x.n.start) moves.push({ start: x.start, duration: x.n.duration, delta: x.n.start - x.start });
  }
  return moves;
}

/**
 * Apply the magnet and linkage after an edit turned `before` into `after`.
 * Linkage looks at where each main-track clip was and where it is now, and
 * shifts the clips that sat on it by the same amount, unless the edit moved
 * that clip itself or the new spot is occupied. A clip sits on the main
 * clip under more than half of it: a title or a sound effect on one shot
 * follows that shot, a music bed or a logo spanning several shots belongs
 * to none of them and stays put (ADR-035). What counts is how far its
 * pictures moved: a head trimmed where it stands (no magnet) moves nothing
 * (ADR-102), and one the magnet or a ripple closed brings the rest of the
 * shot earlier by the frames trimmed, and what sits on the rest with it.
 * Over the part that went, the shot's own words and sound (its captions, its
 * extracted sound) lose the same frames, and anything else keeps its length
 * and its place from the shot's start (ADR-155). A piece cut off a shot counts as a
 * shot of its own there: the second half of a shot split by a freeze
 * frame carries its title past the freeze (ADR-110). A clip over several
 * shots follows them when everything under it (the shots, and the gaps between shots
 * that moved together) moved by one amount, as an editor's sync lock
 * carries a track through an insert: a voice line across three shots
 * stayed behind a freeze and kept every line before it from moving
 * (ADR-113). A music track's clips never do: the song is the grid the
 * picture is cut to.
 */
export function settle(before: Project, after: Project, o: SettleOptions): Project {
  let p = o.magnet ? closeOpenedGaps(before, after, mainTrack(after).id) : after;
  for (const t of before.tracks) for (const c of t.clips) {
    if (!c.streamLayout || !c.group) continue;
    const now = findClip(p, c.id)?.clip;
    if (!now || now.duration !== c.duration || now.start === c.start) continue;
    const delta = now.start - c.start;
    for (const mate of streamMates(before, c.id)) {
      const live = findClip(p, mate.clip.id);
      if (!live || live.clip.start !== mate.clip.start) continue;
      if (live.track.locked) throw new Error("Unlock every stream layout track before moving its bands");
      const start = live.clip.start + delta;
      if (!rangeFree(live.track, start, live.clip.duration, live.clip.id)) throw new Error("The stream layout's destination is occupied");
      p = updateClip(p, live.clip.id, x => ({ ...x, start }));
    }
  }
  if (!o.linkage) return p;
  const oldMain = mainTrack(before);
  const newMain = mainTrack(p);
  /** `head`: frames trimmed off the shot's head, and where it starts now. */
  const moves: { start: number; duration: number; delta: number; head?: { cut: number; now: number; shot: Clip } }[] = [];
  // Every stretch of the old main track, shots and gaps, with how far it
  // moved: 0 when it stayed, null when it went (trimmed off, deleted, or a
  // gap whose two shots moved apart). After the last shot, nothing.
  const stretches: { start: number; end: number; delta: number | null }[] = [];
  let edge = 0, prevDelta: number | null = 0;
  for (const c of oldMain.clips) {
    const now = newMain.clips.find((x) => x.id === c.id);
    const cut = !now ? null : now.duration === c.duration ? 0 : headCut(c, now, before.fps);
    const delta = now && cut !== null ? now.start - cut - c.start : null;
    // The part of it still there, where it was.
    const from = c.start + Math.max(0, cut ?? 0), to = now && cut !== null ? Math.min(clipEnd(c), c.start + cut + now.duration) : clipEnd(c);
    if (delta) moves.push({ start: c.start, duration: to - c.start, delta, ...(cut! > 0 ? { head: { cut: cut!, now: now!.start, shot: c } } : {}) });
    if (c.start > edge) stretches.push({ start: edge, end: c.start, delta: prevDelta === delta ? delta : null });
    if (from > c.start) stretches.push({ start: c.start, end: from, delta: null });
    stretches.push({ start: from, end: to, delta });
    if (to < clipEnd(c)) stretches.push({ start: to, end: clipEnd(c), delta: null });
    edge = Math.max(edge, clipEnd(c));
    prevDelta = delta;
  }
  // A piece cut off a shot that moved whole carries what sat on that part
  // of the shot: the second half of a shot split by a freeze frame or an
  // insert, which the shot's own id (on its first half) no longer names
  // (ADR-110).
  moves.push(...pieceMoves(oldMain, newMain, before.fps));
  if (!moves.length) return p;
  /** The one amount everything under [start, end) moved by, or null. */
  const movedAs = (start: number, end: number): number | null => {
    if (end > edge) return null;
    const under = stretches.filter((s) => s.start < end && s.end > start);
    const d = under[0]?.delta ?? null;
    return d && under.every((s) => s.delta === d) ? d : null;
  };
  const roleOf = assetsOf(before);
  const old = new Map(before.tracks.flatMap((t) => t.clips.map((c) => [c.id, c] as const)));
  const kept = new Set(p.tracks.flatMap((t) => t.clips.map((c) => c.id)));
  /** Did only its own track's ripple move it: a ripple delete that took a
   * clip before it there too (a shot and its title deleted together)?
   * Then it still sits on its shot and follows that, not the ripple: it
   * landed off its shot by the shot's length less the title's (ADR-106). */
  const rippled = (t: Track, was: Clip, c: Clip) => {
    const shift = (findTrack(before, t.id)?.clips ?? []).filter((x) => !kept.has(x.id) && x.start < was.start).reduce((n, x) => n + x.duration, 0);
    return shift > 0 && c.start === was.start - shift;
  };
  const mostlyOn = (c: Clip, x: { start: number; duration: number }) => 2 * overlap(c.start, c.duration, x.start, x.duration) > c.duration;
  const ownSound = (c: Clip, shot: Clip) => c.type === "audio" && shot.type === "video" && !!c.group && c.group === shot.group && c.assetId === shot.assetId;
  /** The voice line a caption is the words of, when they are not the shot's:
   * a dialog track's, or any unclassified sound over a silent shot. */
  const speaker = (caption: Clip, shot: Clip): { c: Clip; locked: boolean } | undefined => {
    const heard = shot.type === "video" && !shot.muted && !oldMain.muted && !!getAsset(before, shot.assetId)?.hasAudio;
    for (const t of before.tracks) {
      const role = t.kind === "audio" && !t.muted ? trackRole(t, roleOf) : "music";
      const c = role === "dialog" || (!role && !heard) ? t.clips.find((x) => mostlyOn(caption, x) && !ownSound(x, shot)) : undefined;
      if (c) return { c, locked: t.locked };
    }
  };
  // The first clip of each group with nothing on the main track (a ranked
  // list, a chat): the whole group goes where that one does.
  const leads = new Map<Id, Clip>();
  for (const c of old.values()) if (c.group && !oldMain.clips.some((x) => x.group === c.group) && c.start < (leads.get(c.group)?.start ?? Infinity)) leads.set(c.group, c);
  /** Where a clip goes, and the frames that go off its own head. */
  const wanted = (was: Clip, music: boolean): { to: number; cut: number } | null => {
    const lead = was.group ? leads.get(was.group) : undefined;
    if (lead && lead !== was) {
      const goes = wanted(lead, false);
      return goes && { to: was.start + goes.to - lead.start, cut: 0 };
    }
    const m = moves.find((x) => mostlyOn(was, x));
    const words = was.type === "text" && !!was.caption;
    if (m?.head && words) {
      const line = speaker(was, m.head.shot), goes = line && !line.locked && wanted(line.c, false);
      if (line) return goes ? { to: was.start + goes.to - line.c.start, cut: 0 } : null;
    }
    const whole = music ? null : movedAs(was.start, clipEnd(was));
    if (whole !== null) return { to: was.start + whole, cut: 0 };
    // A bed covering a whole cut belongs to the sequence, even when one
    // of its shots supplies a majority of the duration. Short titles
    // that merely straddle a cut still follow their dominant shot.
    if (!m || oldMain.clips.filter(x => was.start <= x.start && was.start + was.duration >= x.start + x.duration).length > 1) return null;
    if (!m.head || was.start >= m.start + m.head.cut) return { to: was.start + m.delta, cut: 0 };
    const { cut, now, shot } = m.head, into = was.start - m.start;
    return words || ownSound(was, shot) ? { to: now + Math.min(0, into), cut: Math.min(cut, cut - into) } : { to: now + into, cut: 0 };
  };
  for (const t of p.tracks) {
    if (t.main || t.locked) continue;
    const music = trackRole(t, roleOf) === "music";
    const wants: { c: Clip; to: number }[] = [];
    const trimmed = new Map<Id, Clip | null>();
    for (let c of t.clips) {
      const was = old.get(c.id);
      if (!was || (was.start !== c.start && !rippled(t, was, c))) continue; // new or moved by the edit itself
      const w = wanted(was, music);
      if (!w) continue;
      if (w.cut) {
        if (c.duration !== was.duration) continue; // trimmed by the edit itself
        if (w.cut >= c.duration) {
          trimmed.set(c.id, null);
          continue;
        }
        trimmed.set(c.id, (c = moveLeftEdge(c, w.cut, before.fps)));
      }
      if (w.to !== c.start) wants.push({ c, to: w.to });
    }
    if (trimmed.size) p = withTrack(p, t.id, (tr) => ({ ...tr, clips: tr.clips.flatMap((x) => trimmed.get(x.id) ?? (trimmed.has(x.id) ? [] : [x])) }));
    // Clips moving left go from the left, clips moving right from the
    // right: a run of captions on one track each moving later would
    // otherwise find the next one's old spot taken, and only the last
    // caption followed an insert (ADR-106).
    const dir = (w: { c: Clip; to: number }) => Math.sign(w.to - w.c.start);
    wants.sort((a, b) => dir(a) - dir(b) || (dir(a) < 0 ? a.c.start - b.c.start : b.c.start - a.c.start));
    for (const { c, to: start } of wants) {
      const track = findTrack(p, t.id)!;
      if (start < 0 || !rangeFree(track, start, c.duration, c.id)) continue;
      p = withTrack(p, t.id, (tr) => setClips(tr, tr.clips.map((x) => (x.id === c.id ? ({ ...x, start } as Clip) : x))));
    }
  }
  return p;
}

// ---- frame rate ------------------------------------------------------------------

/** Change the project frame rate, rescaling every frame-based value once
 * (ADR-004: an explicit, rare operation). Clips keep their time in seconds;
 * edges that no longer land on a frame round to the nearest one, and each
 * track is re-packed so rounding can never create an overlap. Speed curve
 * points scale without rounding, so a ramp keeps its exact shape in time. */
export function setFps(p: Project, fps: Rational): Project {
  const r = (fps.num / fps.den) / (p.fps.num / p.fps.den);
  if (r === 1) return { ...p, fps };
  const f = (n: number) => Math.round(n * r);
  // Two keys a lower rate puts on one frame: the last stands there, and the
  // first keeps the frame before when it is free, so a step stays a step.
  const rescaled = <K extends { f: number }>(list: K[]): K[] => {
    const at = list.map((x) => f(x.f));
    const taken = new Set(at);
    return list.flatMap((x, i) => (at[i] !== at[i + 1] ? [{ ...x, f: at[i] }] : at[i] !== at[i - 1] && !taken.has(at[i] - 1) ? [{ ...x, f: at[i] - 1 }] : []));
  };
  const keys = (k: Clip["keyframes"]) => (k ? Object.fromEntries(Object.entries(k).map(([path, list]) => [path, rescaled(list)])) : k);
  const anim = <T extends { duration: number } | undefined>(a: T): T => (a ? { ...a, duration: Math.max(1, f(a.duration)) } : a);
  const scale = (tracks: Track[]) => tracks.map((t) => {
    let prevEnd = 0;
    const clips = t.clips.map((c) => {
      const start = Math.max(f(c.start), prevEnd);
      const end = Math.max(start + 1, f(c.start + c.duration));
      prevEnd = end;
      const out: Record<string, unknown> = { ...c, start, duration: end - start, keyframes: keys(c.keyframes) };
      if (isTimed(c) && c.speedCurve) out.speedCurve = { ...c.speedCurve, points: c.speedCurve.points.map((x) => ({ ...x, f: x.f * r })) };
      for (const k of ["fadeIn", "fadeOut"]) if (typeof out[k] === "number") out[k] = f(out[k] as number);
      if (Array.isArray(out.wordTimes)) out.wordTimes = (out.wordTimes as number[]).map(f);
      if ("anchor" in c && c.anchor) out.anchor = { ...c.anchor, keys: rescaled(c.anchor.keys) };
      for (const k of ["animIn", "animOut", "animLoop", "transitionOut"]) if (out[k]) out[k] = anim(out[k] as { duration: number });
      return out as unknown as Clip;
    });
    return { ...t, clips };
  });
  const marks = (list: Marker[]) => list.map((m) => ({ ...m, frame: f(m.frame), ...(m.duration ? { duration: Math.max(1, f(m.duration)) } : {}) }));
  // Nested timelines share the project's rate (ADR-037), so they rescale too.
  const compounds = p.compounds?.map((k) => ({ ...k, tracks: scale(k.tracks), markers: marks(k.markers) }));
  return { ...p, fps, tracks: scale(p.tracks), markers: marks(p.markers), ...(compounds ? { compounds } : {}) };
}
