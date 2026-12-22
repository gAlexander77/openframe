// J and L cuts (Premiere's split edit, ADR-147): the sound's cut moved off
// the picture's. Each shot's sound becomes an audio clip of its own, as
// Detach audio makes it, both on one audio track, and the cut between them
// rolls: one sound grows by what the other loses, so nothing goes out of
// sync and nothing else moves.

import { createTrack } from "./defaults";
import { samePlay } from "./cut";
import { clipEnd, detachAudio, findClip, getAsset, moveClip, rollBounds, rollEdit, shiftKeys, sourceFrames, sourceTimeAt, type TrimStop } from "./ops";
import { MUSIC_CROSSFADE, MusicCutError, setCrossfade } from "../musicCut";
import { framesToSeconds } from "../time";
import type { AudioClip, Clip, Id, Project, VideoClip } from "./types";

export interface SplitEdit {
  project: Project;
  /** The two sounds, outgoing then incoming, and the track they share. */
  audio: [Id, Id];
  trackId: Id;
  /** The picture's cut and where the sound's cut landed, timeline frames. */
  cut: number;
  at: number;
  /** Set when the sound's cut stopped short of what was asked. */
  stop?: { clip: Clip; edge: "start" | "end"; why: TrimStop };
}

/** The audio clip an earlier detach made of a video clip's sound: same
 * file, same group, still in sync; of several, the one most under it. */
export function soundMate(p: Project, v: VideoClip): AudioClip | undefined {
  const inSync = (a: AudioClip) => Math.abs(sourceTimeAt(a, v.start, p.fps) - sourceTimeAt(v, v.start, p.fps)) < (0.5 * p.fps.den) / p.fps.num;
  const overlap = (a: Clip) => Math.min(clipEnd(a), clipEnd(v)) - Math.max(a.start, v.start);
  const mates = p.tracks.flatMap((t) => t.clips).filter((c): c is AudioClip => c.type === "audio" && !!v.group && c.group === v.group && c.assetId === v.assetId && inSync(c));
  return mates.sort((a, b) => overlap(b) - overlap(a))[0];
}

/**
 * Change a clip's speed, curve or direction (`retime`, an op on one clip),
 * and a picture's detached sound with it: alone, the picture ran away from
 * its own sound (ADR-152). A sound cut where the picture is takes the same
 * change; at a constant speed a J or L cut's keeps its lead and its tail.
 * Later sounds on its track move as the later pictures do (`ripple` false:
 * they do not, as when a rate stretch drags one edge). A sound on a locked
 * track stays, and lostSync tells of it.
 * shortcut: a J or L cut under a speed curve or a reverse is left as it is
 * (lostSync tells); it needs the curve carried past the picture's edges.
 */
export function retimeWithSound(p: Project, clipId: Id, retime: (q: Project) => Project, ripple = true): Project {
  const v = findClip(p, clipId)?.clip;
  const q = retime(p);
  if (q === p || v?.type !== "video" || !v.muted) return q;
  const mate = soundMate(p, v);
  const now = findClip(q, clipId)?.clip;
  if (!mate || now?.type !== "video") return q;
  const { track, clipIndex: i } = findClip(p, mate.id)!;
  if (track.locked) return q;
  const by = ripple ? now.duration - v.duration : 0;
  const prev = i ? clipEnd(track.clips[i - 1]) : 0, next: Clip | undefined = track.clips[i + 1];
  const room = next ? next.start + by : Infinity;
  const { speedCurve: _curve, reverse: _reverse, ...plain } = mate;
  let moved: AudioClip;
  if (samePlay(v, mate)) {
    moved = { ...plain, start: now.start, duration: Math.min(now.duration, room - now.start), in: now.in, speed: now.speed, ...(now.speedCurve ? { speedCurve: now.speedCurve } : {}), ...(now.reverse ? { reverse: true } : {}) };
  } else {
    if ([v, mate, now].some((c) => c.speedCurve || c.reverse || c.freeze)) return q;
    // Where the sound meets its neighbors it goes on meeting them;
    // elsewhere its lead and its length scale with the speed.
    const scaled = (frames: number) => Math.round((frames * v.speed) / now.speed);
    const reads = (start: number) => now.in + framesToSeconds(start - now.start, p.fps) * now.speed;
    const lead = now.start + scaled(mate.start - v.start);
    let start = i && mate.start === prev ? prev : Math.max(prev, lead);
    while (reads(start) < -1e-9) start++;
    const end = next && next.start === clipEnd(mate) ? room : Math.min(room, lead + scaled(mate.duration));
    moved = { ...plain, start, in: Math.max(0, reads(start)), speed: now.speed, ...(mate.keyframes ? { keyframes: shiftKeys(mate.keyframes, lead - start) } : {}) };
    moved.duration = Math.min(end - start, sourceFrames(p, moved));
  }
  // No room left for it (a long J cut under a much shorter picture).
  if (moved.start < prev || moved.duration < 1) return q;
  const clips = track.clips.map((c, n) => (n === i ? moved : n > i && by ? { ...c, start: c.start + by } : c));
  return { ...q, tracks: q.tracks.map((t) => (t.id === track.id ? { ...t, clips } : t)) };
}

/** The audio clip that plays a video clip's sound: one an earlier detach
 * made, else a new one. */
function soundOf(p: Project, videoId: Id): { project: Project; id: Id } {
  const v = findClip(p, videoId)?.clip;
  if (!v) throw new Error(`no clip with id ${videoId}`);
  if (v.type !== "video") throw new Error(`${videoId} is ${v.type === "audio" || v.type === "image" || v.type === "adjustment" ? "an" : "a"} ${v.type} clip: a J or L cut is made at the cut between two video clips`);
  if (getAsset(p, v.assetId)?.hasAudio === false) throw new Error(`${videoId} has no sound (its file is silent)`);
  if (v.muted) {
    const mate = soundMate(p, v);
    if (!mate) throw new Error(`${videoId} is muted and no detached sound of it is in sync with it on the timeline (sync_to_clip lines one up again)`);
    return { project: p, id: mate.id };
  }
  const before = new Set(p.tracks.flatMap((t) => t.clips.map((c) => c.id)));
  const q = detachAudio(p, videoId);
  const made = q.tracks.flatMap((t) => t.clips).find((c) => c.type === "audio" && !before.has(c.id));
  if (!made) throw new Error(`could not detach ${videoId}'s sound`);
  return { project: q, id: made.id };
}

/**
 * Put the sound's cut `by` frames after (L cut: the outgoing sound runs on
 * under the incoming picture) or before (J cut: the incoming sound starts
 * under the outgoing picture) the picture's cut between two touching video
 * clips. `by` is measured from the picture's cut, so calling again with
 * another value moves the same cut, and 0 makes it straight again.
 */
export function splitEdit(p: Project, leftId: Id, rightId: Id, by: number): SplitEdit {
  const L = findClip(p, leftId), R = findClip(p, rightId);
  if (!L || !R || L.track.id !== R.track.id || clipEnd(L.clip) !== R.clip.start) throw new Error(`${leftId} and ${rightId} do not touch on one track`);
  const cut = R.clip.start;
  const a = soundOf(p, leftId);
  const b = soundOf(a.project, rightId);
  let q = b.project;
  // Both sounds on one track, so the cut between them can roll.
  const la = findClip(q, a.id)!, ra = findClip(q, b.id)!;
  const apart = `the sounds of ${leftId} and ${rightId} (${a.id}, ${b.id}) no longer meet: roll_edit or trim_clip them by hand`;
  if (clipEnd(la.clip) !== ra.clip.start) throw new Error(apart);
  if (la.track.id !== ra.track.id) {
    const from = la.clip.start, len = clipEnd(ra.clip) - from;
    let home = q.tracks.find((t) => t.kind === "audio" && !t.locked && t.clips.every((c) => c.id === a.id || c.id === b.id || clipEnd(c) <= from || c.start >= from + len));
    if (!home) {
      home = createTrack("audio", "Audio");
      q = { ...q, tracks: [...q.tracks, home] };
    }
    for (const id of [a.id, b.id]) if (findClip(q, id)!.track.id !== home.id) q = moveClip(q, id, home.id, findClip(q, id)!.clip.start);
  }
  const bounds = rollBounds(q, a.id, b.id);
  if (!bounds) throw new Error(apart);
  const want = cut + Math.round(by);
  const at = Math.min(Math.max(want, bounds.lo), bounds.hi);
  const [clip, why] = want < bounds.lo ? bounds.loBy : bounds.hiBy;
  q = rollEdit(q, a.id, b.id, at);
  // Two different sounds butted together tick: check_project measures the
  // hole at the join. The crossfade a song splice gets, where the clips
  // allow one (their own speed, room for the incoming sound to rise).
  if (!(findClip(q, a.id)!.clip as AudioClip).crossfade) {
    try {
      q = setCrossfade(q, a.id, MUSIC_CROSSFADE);
    } catch (e) {
      // Not a join that can crossfade: a butt cut, as before.
      if (!(e instanceof MusicCutError)) throw e;
    }
  }
  return { project: q, audio: [a.id, b.id], trackId: findClip(q, a.id)!.track.id, cut, at, ...(at !== want ? { stop: { clip, edge: clip.id === a.id ? "end" as const : "start" as const, why } } : {}) };
}

/** The two video clips that meet at a clip's cut, outgoing then incoming,
 * or why there is no such cut. */
export function cutNeighbors(p: Project, clipId: Id, edge: "start" | "end"): [VideoClip, VideoClip] | string {
  const loc = findClip(p, clipId);
  if (!loc) return `no clip with id ${clipId}`;
  const nb = loc.track.clips[loc.clipIndex + (edge === "start" ? -1 : 1)];
  const cut = edge === "start" ? loc.clip.start : clipEnd(loc.clip);
  if (!nb || (edge === "start" ? clipEnd(nb) : nb.start) !== cut) return `no clip touches ${clipId}'s ${edge}: a J or L cut needs two clips that meet at a cut`;
  const [l, r] = edge === "start" ? [nb, loc.clip] : [loc.clip, nb];
  if (l.type !== "video" || r.type !== "video") return `a J or L cut is made between two video clips; ${l.type !== "video" ? l.id : r.id} is ${l.type !== "video" ? l.type : r.type}`;
  return [l, r];
}
