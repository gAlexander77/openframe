// Compound clips (ADR-037): CapCut's "Create compound clip", Premiere's
// Nest. A selection becomes one clip that plays a nested timeline stored in
// project.compounds; Break apart puts the clips back. Opening one for
// editing is a view: the project with the compound's tracks in place of its
// own, written back after each edit. Pure ops, like ops.ts.

import { frameAt, type Rational } from "../time";
import { trackAbove } from "../trackMatte";
import { createCompoundClip, uid } from "./defaults";
import { addClip, clipEnd, deleteClips, findClip, findCompound, isTimed, pruneEmptyTracks, rangeFree, setFps, sourceTimeAt, splitParts, timelineEnd, updateTrack } from "./ops";
import type { Clip, Compound, CompoundClip, Id, Marker, Project, Track } from "./types";

/** The inner timeline frame a compound clip shows at timeline frame `f`.
 * Inner frames are whole frames of the same rate: the nested timeline is
 * a source like a file, sampled at its frames. */
export const innerFrameAt = (c: CompoundClip, f: number, fps: Rational) => frameAt(sourceTimeAt(c, f, fps), fps);

/** Every compound clip on these tracks. */
const compoundClips = (tracks: Track[]) =>
  tracks.flatMap((t) => t.clips.filter((c): c is CompoundClip => c.type === "compound"));

/** Do these tracks play `target`, directly or through other compounds? */
export function reaches(p: Project, tracks: Track[], target: Id, seen = new Set<Id>()): boolean {
  for (const c of compoundClips(tracks)) {
    if (c.compoundId === target) return true;
    if (seen.has(c.compoundId)) continue;
    seen.add(c.compoundId);
    const k = findCompound(p, c.compoundId);
    if (k && reaches(p, k.tracks, target, seen)) return true;
  }
  return false;
}

/** Drop compounds nothing plays any more, from the root timeline down.
 * Only meaningful on the whole document, never on an open compound's view
 * (which cannot see the root timeline's clips). */
export function pruneCompounds(p: Project): Project {
  if (!p.compounds?.length) return p;
  const live = new Set<Id>();
  const walk = (tracks: Track[]) => {
    for (const c of compoundClips(tracks)) {
      if (live.has(c.compoundId)) continue;
      live.add(c.compoundId);
      const k = findCompound(p, c.compoundId);
      if (k) walk(k.tracks);
    }
  };
  walk(p.tracks);
  if (live.size === p.compounds.length) return p;
  return withCompounds(p, p.compounds.filter((k) => live.has(k.id)));
}

function withCompounds(p: Project, list: Compound[]): Project {
  const { compounds: _old, ...rest } = p;
  return list.length ? { ...rest, compounds: list } : rest;
}

// ---- create ---------------------------------------------------------------------

const label = (c: Clip) => c.name ?? (c.type === "text" ? `"${c.text}"` : `a ${c.type} clip`);

const sounds = (c: Clip) => isTimed(c) && !c.muted && !c.disabled && !c.freeze;

/** Is a track heard: not muted, not all the way down, and soloed when any is? */
const heard = (p: Project, t: Track) => !t.muted && t.volume > 0 && (!!t.solo || !p.tracks.some((x) => x.solo));

/** A clip and its track matte (ADR-056) of which only one would go inside,
 * where the other cannot be found. The clips above a clip may become its
 * matte as one: the compound clip then sits where they were. */
function splitMatte(p: Project, sel: Set<Id>, dest: Track): [Clip, Clip] | undefined {
  for (const [ti, t] of p.tracks.entries()) {
    for (const c of t.clips) {
      const m = "trackMatte" in c ? c.trackMatte : undefined;
      if (!m) continue;
      const above = trackAbove(p.tracks, ti);
      const named = m.clipId !== undefined ? findClip(p, m.clipId)?.clip : undefined;
      const mattes = m.clipId !== undefined ? (named ? [named] : []) : (above?.clips.filter((x) => x.start < clipEnd(c) && clipEnd(x) > c.start) ?? []);
      const other = mattes.find((x) => sel.has(x.id) !== sel.has(c.id) && (m.clipId !== undefined || sel.has(c.id) || above !== dest));
      if (other) return [c, other];
    }
  }
  return undefined;
}

/** Why these clips cannot become a compound clip, or null when they can. */
export function compoundProblem(p: Project, ids: Id[]): string | null {
  const locs = ids.map((id) => findClip(p, id)).filter((l) => !!l);
  if (!locs.length) return "Select the clips to put in a compound clip.";
  if (locs.some((l) => l.track.locked)) return "A selected clip is on a locked track; unlock it first.";
  const video = locs.filter((l) => l.track.kind === "video");
  if (!video.length) return "A compound clip needs at least one clip from a video track.";
  const dest = video.reduce((a, b) => (b.trackIndex > a.trackIndex ? b : a)).track;
  const start = Math.min(...locs.map((l) => l.clip.start));
  const end = Math.max(...locs.map((l) => clipEnd(l.clip)));
  const sel = new Set(ids);
  const blocker = dest.clips.find((c) => !sel.has(c.id) && c.start < end && clipEnd(c) > start);
  if (blocker) return `${label(blocker)} is in the way on ${dest.name}: a compound clip takes the whole span of the clips in it. Select it too, or move it.`;
  const cut = splitMatte(p, sel, dest);
  if (cut) return `${label(cut[0])} shows through ${label(cut[1])}, its matte: a compound clip needs both or neither.`;
  // The compound clip is heard as its one track is, whatever tracks its
  // sounds came from.
  const lost = !heard(p, { ...dest, solo: true }) && locs.find((l) => sounds(l.clip) && heard(p, l.track));
  if (lost) return `The compound clip goes on ${dest.name}, which is ${dest.muted ? "muted" : "turned all the way down"}: ${label(lost.clip)} on ${lost.track.name} would fall silent. ${dest.muted ? "Unmute" : "Turn up"} ${dest.name} first.`;
  const solo = !dest.solo && locs.find((l) => l.track.solo);
  const other = solo && dest.clips.find((c) => !sel.has(c.id) && sounds(c));
  if (other) return `${solo.track.name} is soloed and ${dest.name}, where the compound clip goes, is not: soloing it would bring back ${label(other)}. Turn off solo first.`;
  return null;
}

/**
 * Turn the selected clips into one compound clip on the lowest selected
 * video track, at the earliest start, spanning to the latest end. The clips
 * keep their ids, tracks (one inner track per track they came from, in the
 * same order), timing relative to each other, effects, keyframes and
 * transitions between them; a transition to a clip left outside is dropped.
 * What is heard stays what was heard: the compound clip's track goes on
 * muting, soloing and leveling it, so the copy of that track inside does not
 * do so again, and it is soloed when a track that went inside was.
 * Returns the project unchanged (and clipId null) when compoundProblem
 * names a reason.
 */
export function createCompound(p: Project, ids: Id[], name?: string): { project: Project; clipId: Id | null } {
  if (compoundProblem(p, ids)) return { project: p, clipId: null };
  const sel = new Set(ids);
  const picked = p.tracks.flatMap((t, ti) => t.clips.filter((c) => sel.has(c.id)).map((c) => ({ c, t, ti })));
  const start = Math.min(...picked.map((x) => x.c.start));
  const end = Math.max(...picked.map((x) => clipEnd(x.c)));
  const dest = picked.filter((x) => x.t.kind === "video").reduce((a, b) => (b.ti > a.ti ? b : a)).t;
  const split = new Set(p.tracks.flatMap((t) => t.clips.filter((c) => c.group && !sel.has(c.id)).map((c) => c.group!)));
  const tracks: Track[] = p.tracks
    .filter((t) => t.clips.some((c) => sel.has(c.id)))
    .map((t) => {
      const clips = t.clips.flatMap((c, i) => {
        if (!sel.has(c.id)) return [];
        const next = t.clips[i + 1];
        const keepTr = "transitionOut" in c && c.transitionOut && next && sel.has(next.id);
        const { transitionOut: _tr, ...rest } = c as Clip & { transitionOut?: unknown };
        const inner = { ...(keepTr ? c : rest), start: c.start - start } as Clip;
        // A group the selection splits stays outside; a whole one comes in.
        if (inner.group && split.has(inner.group)) delete inner.group;
        return [inner];
      });
      const { main: _m, pan, ...base } = t;
      const level = t === dest ? { volume: 1, muted: false, hidden: false } : { volume: dest.volume > 0 ? t.volume / dest.volume : t.volume, ...(pan ? { pan } : {}) };
      return { ...base, ...level, id: uid("t"), locked: false, clips, ...(t.inserts ? { inserts: t.inserts.map(i => ({ ...structuredClone(i), id: uid("insert") })) } : {}), ...(t.main ? { main: true } : {}) };
    });
  // One main video track, as every timeline has: the one that came from
  // the main track, else the bottom video track (normalizeProject's rule).
  if (!tracks.some((t) => t.main)) {
    const bottom = [...tracks].reverse().find((t) => t.kind === "video")!;
    bottom.main = true;
  }
  const compound: Compound = { id: uid("k"), name: name ?? `Compound clip ${(p.compounds?.length ?? 0) + 1}`, tracks, markers: [] };
  const clip = createCompoundClip(compound.id, start, end - start);
  let q = deleteClips(p, ids);
  q = addClip(q, dest.id, clip, "overwrite");
  if (!dest.solo && picked.some((x) => x.t.solo)) q = updateTrack(q, dest.id, { solo: true });
  q = pruneEmptyTracks({ ...q, compounds: [...(q.compounds ?? []), compound] });
  return { project: q, clipId: clip.id };
}

// ---- copy ------------------------------------------------------------------------

const freshInserts = <T extends { inserts?: Track["inserts"] }>(o: T) => (o.inserts ? { inserts: o.inserts.map((i) => ({ ...structuredClone(i), id: uid("insert") })) } : {});

/** A clip under its new id, its references to other clips (a track matte,
 * what it is pinned to) under theirs, and its inserts its own. */
function renamed(c: Clip, ids: Map<Id, Id>): Clip {
  const to = (id: Id) => ids.get(id) ?? id;
  const out = { ...c, id: to(c.id), ...("inserts" in c ? freshInserts(c) : {}) } as Clip;
  if ("trackMatte" in out && out.trackMatte?.clipId) out.trackMatte = { ...out.trackMatte, clipId: to(out.trackMatte.clipId) };
  if ("anchor" in out && out.anchor) out.anchor = { ...out.anchor, clipId: to(out.anchor.clipId) };
  return out;
}

/**
 * An independent copy of compound `id` (Premiere's Make Subsequence of a
 * copy, Resolve's Decompose-then-recompose done in one step): the same
 * tracks and clips under fresh ids, so a styled precomp (a floating
 * window: footage, mask, border, shadow) is a template, and the copy can
 * take other footage (replace_clip inside edit_compound) without touching
 * the original. Track mattes, pins and groups inside follow the new ids. A
 * compound played inside it is copied too, and so on down, so a window
 * nested in a labeled card is the copy's own as well: a unique copy shares
 * nothing with the original (shared, editing the copy's window changed
 * every card's).
 */
export function copyCompound(p: Project, id: Id): { project: Project; compoundId: Id } {
  const k = findCompound(p, id);
  if (!k) return { project: p, compoundId: id };
  // The compounds inside first, each once however often it is played here.
  const nested = new Map<Id, Id>();
  for (const c of compoundClips(k.tracks)) {
    if (nested.has(c.compoundId)) continue;
    const made = copyCompound(p, c.compoundId);
    p = made.project;
    nested.set(c.compoundId, made.compoundId);
  }
  const ids = new Map(k.tracks.flatMap((t) => t.clips.map((c) => [c.id, uid("c")] as const)));
  const groups = new Map<Id, Id>();
  const tracks = k.tracks.map((t) => ({
    ...t,
    id: uid("t"),
    ...freshInserts(t),
    clips: t.clips.map((c) => {
      const out = renamed(c, ids);
      if (c.group) {
        if (!groups.has(c.group)) groups.set(c.group, uid("g"));
        out.group = groups.get(c.group);
      }
      if (out.type === "compound") out.compoundId = nested.get(out.compoundId) ?? out.compoundId;
      return out;
    }),
  }));
  const names = new Set((p.compounds ?? []).map((x) => x.name));
  let name = `${k.name} copy`;
  for (let n = 2; names.has(name); n++) name = `${k.name} copy ${n}`;
  // A marker following a clip inside (a song's beats) follows its copy:
  // naming the original's clip, the copy's markers all went (ADR-106).
  const markers = k.markers.map((m) => ({ ...m, id: uid("m"), ...(m.follows ? { follows: { ...m.follows, clip: ids.get(m.follows.clip) ?? m.follows.clip } } : {}) }));
  const copy: Compound = { id: uid("k"), name, tracks, markers };
  return { project: { ...p, compounds: [...(p.compounds ?? []), copy] }, compoundId: copy.id };
}

// ---- break apart ----------------------------------------------------------------

/** Why a compound clip cannot be broken apart, or null. */
export function breakProblem(p: Project, clipId: Id): string | null {
  const loc = findClip(p, clipId);
  if (!loc || loc.clip.type !== "compound") return "Select a compound clip.";
  if (loc.track.locked) return "The compound clip is on a locked track; unlock it first.";
  if (!findCompound(p, loc.clip.compoundId)) return "This compound clip's timeline is missing.";
  if (loc.clip.speed !== 1 || loc.clip.speedCurve) return "Set the compound clip's speed back to 1x before breaking it apart.";
  return null;
}

/** Clips put back on the magnetic main track must run gapless from the
 * window's start, and fill it unless nothing follows on the track: the
 * magnet would otherwise close the gap and move everything after it. */
const fitsMain = (t: Track, clips: Clip[], from: number, to: number) => {
  if (!clips.length || clips[0].start !== from || !clips.every((c, i) => i === 0 || c.start === clipEnd(clips[i - 1]))) return false;
  return clipEnd(clips[clips.length - 1]) === to || !t.clips.some((c) => c.start >= to);
};

/**
 * Put a compound clip's contents back on the timeline where it showed them
 * (Resolve's Decompose in Place, CapCut's Undo compound clip): what was
 * visible stays at the same frames, parts hidden by the compound clip's
 * trims are trimmed off, the bottom inner track lands on the compound
 * clip's track and the others above it (audio on audio tracks), each on a
 * new track where the old one has no room or is heard another way (its
 * mute, solo, volume, pan or inserts). The compound clip's own effects,
 * transform and volume go with it, as in Resolve. The compound itself stays
 * in the project while anything still plays it (pruneCompounds, which the
 * store runs on the whole document).
 * ponytail: when the bottom track inside does not fit the main track, it
 * lands above, and the magnet closes the main track's gap.
 */
export function breakCompound(p: Project, clipId: Id): Project {
  if (breakProblem(p, clipId)) return p;
  const loc = findClip(p, clipId)!;
  const K = loc.clip as CompoundClip;
  const inner = findCompound(p, K.compoundId)!;
  const ws = K.start;
  const we = clipEnd(K);
  const offset = ws - innerFrameAt(K, ws, p.fps);
  let q = deleteClips(p, [clipId]);
  // The inner clips moved to the timeline and cut to the clip's window.
  const window = (t: Track) =>
    t.clips.flatMap((c0) => {
      let c = { ...c0, start: c0.start + offset } as Clip;
      if (clipEnd(c) <= ws || c.start >= we) return [];
      if (c.start < ws) c = { ...splitParts(c, ws, p.fps)[1], id: c.id };
      if (clipEnd(c) > we) c = splitParts(c, we, p.fps)[0];
      return [c];
    });
  const room = (t: Track, clips: Clip[]) =>
    !t.locked && clips.every((c) => rangeFree(t, c.start, c.duration)) && (!t.main || fitsMain(t, clips, ws, we));
  /** How an inner track's clips were shown and heard: through its own
   * settings, then the compound clip's track's. */
  const home = loc.track, soloed = inner.tracks.some((t) => t.solo);
  const through = (t: Track) => ({
    hidden: t.hidden || home.hidden,
    muted: t.muted || home.muted || (soloed && !t.solo && !home.solo),
    solo: !!home.solo && (!soloed || !!t.solo),
    volume: +(t.volume * home.volume).toFixed(6),
    pan: Math.max(-1, Math.min(1, (t.pan ?? 0) + (home.pan ?? 0))),
  });
  const fits = (t: Track, clips: Clip[], from: Track) => {
    const as = through(from);
    const alike = !clips.some(isTimed) || (t.muted === as.muted && !!t.solo === as.solo && t.volume === as.volume && (t.pan ?? 0) === as.pan && !t.inserts?.length && !from.inserts?.length);
    return room(t, clips) && t.hidden === as.hidden && alike;
  };
  const freshTrack = (from: Track): Track => {
    const { main: _m, solo: _s, pan: _p, ...base } = from, { solo, pan, ...as } = through(from);
    return { ...base, ...as, ...(solo ? { solo } : {}), ...(pan ? { pan } : {}), ...freshInserts(from), id: uid("t"), locked: false, clips: [] };
  };
  // Groups too: a second copy broken apart gets groups of its own.
  const taken = new Set(q.tracks.flatMap((t) => t.clips.flatMap((c) => (c.group ? [c.group] : []))));
  const regroup = new Map<Id, Id>();
  // Ids stay when they are free (a compound played once), so a
  // create-then-break round trip keeps every reference working. While the
  // compound still plays elsewhere its clips keep them: two clips with one
  // id made every edit of one change the other (ADR-152).
  const elsewhere = [...q.tracks, ...(p.compounds ?? []).flatMap((k) => k.tracks)].some((t) => t.clips.some((c) => c.type === "compound" && c.compoundId === K.compoundId && c.id !== clipId));
  const shown = inner.tracks.flatMap((t) => t.clips);
  const ids = new Map(elsewhere || shown.some((c) => findClip(q, c.id)) ? shown.map((c) => [c.id, uid("c")] as const) : []);
  const place = (trackId: Id, clips: Clip[]) => {
    for (const c of clips) {
      let clip = ids.size ? renamed(c, ids) : c;
      if (clip.group && taken.has(clip.group)) {
        if (!regroup.has(clip.group)) regroup.set(clip.group, uid("g"));
        clip = { ...clip, group: regroup.get(clip.group) };
      }
      q = addClip(q, trackId, clip, "overwrite");
    }
  };
  // Video, bottom up: the compound clip's own track first, then the track
  // above the last one used, or a new track right above it.
  let at = q.tracks.findIndex((t) => t.id === loc.track.id);
  let first = true;
  for (const t of [...inner.tracks].reverse()) {
    if (t.kind !== "video") continue;
    const clips = window(t);
    if (!clips.length) continue;
    const want = first ? at : at - 1;
    // Left empty, the compound clip's own track takes the inner one's settings.
    if (first && !q.tracks[at].clips.length && room(q.tracks[at], clips)) q = updateTrack(q, home.id, through(t));
    const cand = q.tracks[want];
    if (cand && cand.kind === "video" && fits(cand, clips, t)) at = want;
    else q = { ...q, tracks: [...q.tracks.slice(0, at), freshTrack(t), ...q.tracks.slice(at)] };
    place(q.tracks[at].id, clips);
    first = false;
  }
  // Audio: the first audio track with room, else a new one at the bottom.
  for (const t of inner.tracks) {
    if (t.kind !== "audio") continue;
    const clips = window(t);
    if (!clips.length) continue;
    let dest = q.tracks.find((x) => x.kind === "audio" && fits(x, clips, t));
    if (!dest) {
      dest = freshTrack(t);
      q = { ...q, tracks: [...q.tracks, dest] };
    }
    place(dest.id, clips);
  }
  return pruneEmptyTracks(q);
}

/** Clips on `after`'s timeline that `before`'s did not have: what Break
 * apart put back, for selecting it. */
export function newClipIds(before: Project, after: Project): Id[] {
  const was = new Set(before.tracks.flatMap((t) => t.clips.map((c) => c.id)));
  return after.tracks.flatMap((t) => t.clips.filter((c) => !was.has(c.id)).map((c) => c.id));
}

// ---- open: a compound as the timeline being edited ----------------------------------

/** The project as seen from inside compound `id`: its tracks and markers
 * in place of the root timeline's. Every op works on it unchanged. */
export function compoundView(p: Project, id: Id): Project {
  const k = findCompound(p, id);
  return k ? { ...p, tracks: k.tracks, markers: k.markers } : p;
}

/**
 * Write an edited view of compound `id` back into the timeline it was
 * opened from (`p`: only its tracks, markers and frame rate are read). The
 * compound gets the view's tracks and markers; assets, LUTs, settings and
 * the other compounds come from the view (an import inside lands in the
 * project). A frame-rate change inside (which rescaled the view and every
 * compound) rescales the outer timeline once. An edit that would make the
 * compound play itself is refused: p comes back.
 */
export function withCompoundView(p: Project, id: Id, view: Project): Project {
  if (reaches(view, view.tracks, id)) return p;
  const same = view.fps.num * p.fps.den === p.fps.num * view.fps.den;
  const outer = same ? p : setFps({ ...p, compounds: undefined }, view.fps);
  const compounds = (view.compounds ?? []).map((k) => (k.id === id ? { ...k, tracks: view.tracks, markers: view.markers } : k));
  return { ...view, tracks: outer.tracks, markers: outer.markers, compounds };
}

/** One open level: the compound being edited and the timeline it was
 * opened from, which the document gets back on the way out. */
export interface NestLevel {
  id: Id;
  tracks: Track[];
  markers: Marker[];
  fps: Rational;
}

/** Does this timeline play compound `id` directly? */
const plays = (tracks: Track[], id: Id) => tracks.some((t) => t.clips.some((c) => c.type === "compound" && c.compoundId === id));

/**
 * Open compounds `path` in turn, from the document: the innermost view and
 * the levels it took. Stops at the first compound the timeline above no
 * longer plays (an undo took it away), so the result may be shallower.
 */
export function openPath(doc: Project, path: Id[]): { view: Project; levels: NestLevel[] } {
  let view = doc;
  const levels: NestLevel[] = [];
  for (const id of path) {
    if (!findCompound(view, id) || !plays(view.tracks, id)) break;
    levels.push({ id, tracks: view.tracks, markers: view.markers, fps: view.fps });
    view = compoundView(view, id);
  }
  return { view, levels };
}

/** The whole document from an open view and its levels, innermost last. */
export function closePath(view: Project, levels: NestLevel[]): Project {
  let p = view;
  for (let i = levels.length - 1; i >= 0; i--) {
    const l = levels[i];
    p = withCompoundView({ ...p, tracks: l.tracks, markers: l.markers, fps: l.fps }, l.id, p);
  }
  return p;
}

/** Would this view, open inside `levels`, play one of them (a cycle)? */
export const nestsItself = (view: Project, levels: NestLevel[]) => levels.some((l) => reaches(view, view.tracks, l.id));

/** Frames the compound's timeline lasts. */
export const compoundDuration = (p: Project, id: Id) => timelineEnd(findCompound(p, id)?.tracks ?? []);
