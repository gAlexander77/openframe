// "Cut clips to beat" (ADR-156): cut_to_beats from a selection. The command
// makes fresh clips from media; clips already on the timeline keep their
// ids and looks here, and only their time changes.

import { runCommand } from "./commands";
import { pictureEnd, type HitKind } from "./epic";
import { getAsset, mainTrack, sourceRange, timelineEnd } from "./project/ops";
import type { Clip, Id, ImageClip, Project, VideoClip } from "./project/types";
import { framesToSeconds } from "./time";

type Shot = VideoClip | ImageClip;

/** The clips a montage can take: videos and pictures (stickers stay). */
export const shotsOf = (p: Project, ids: Id[]): Shot[] =>
  p.tracks
    .filter((t) => !t.locked)
    .flatMap((t) => t.clips)
    .filter((c): c is Shot => ids.includes(c.id) && (c.type === "video" || (c.type === "image" && !p.assets.find((a) => a.id === c.assetId)?.sticker)))
    .sort((a, b) => a.start - b.start);

export interface Montage {
  project: Project;
  /** The montage's clips, in order. */
  ids: Id[];
  /** Shots the beats ran out before. */
  left: number;
}

/**
 * One shot each, `every` Beat markers long, end to end on the main track.
 * Clips on the timeline (`from.clips`) start where the first of them does;
 * media from the library (`from.assets`) goes after the main track's end.
 * With `impacts` (by media id, source seconds) a shot starts where its first
 * impact lands on the beat in its middle, if one is in what it plays and the
 * file reaches far enough around it.
 */
export function montage(p: Project, from: { clips?: Id[]; assets?: Id[] }, every: number, impacts?: Map<Id, number[]>): Montage {
  const picked = shotsOf(p, from.clips ?? []);
  const start = picked[0]?.start ?? timelineEnd([mainTrack(p)]);
  const beats = p.markers.filter((m) => m.label === "Beat" && m.frame >= start).map((m) => m.frame).sort((a, b) => a - b);
  const beat = framesToSeconds(Math.max(0, ...beats.slice(1).map((f, i) => f - beats[i])), p.fps);
  // The first shot also plays what comes before the first beat.
  const lead = framesToSeconds(Math.max(0, (beats[0] ?? start) - start), p.fps);
  const land = (id: Id, i: number, [lo, hi] = [0, Infinity]) => {
    const extra = i ? 0 : lead, end = getAsset(p, id)?.duration ?? 0;
    const hit = impacts?.get(id)?.find((t) => t >= lo && t <= hi && t - beat * (every >> 1) - extra >= 0 && t + beat * every <= end);
    return hit === undefined ? {} : { hit, hit_beat: every >> 1 };
  };
  const media = picked.length
    ? picked.map((c, i) => {
        const hit = c.type === "video" ? land(c.assetId, i, sourceRange(c, p.fps)) : {};
        return { asset_id: c.assetId, ...("hit" in hit ? hit : c.type === "video" ? { in: c.in } : {}) };
      })
    : (from.assets ?? []).map((asset_id, i) => ({ asset_id, ...land(asset_id, i) }));
  const gone = new Set(picked.map((c) => c.id));
  const without = { ...p, tracks: p.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => !gone.has(c.id)) })) };
  const had = new Set(p.tracks.flatMap((t) => t.clips.map((c) => c.id)));
  const project = runCommand(without, "cut_to_beats", { media, every, start: framesToSeconds(start, p.fps) });
  const made = mainTrack(project).clips.filter((c): c is Shot => !had.has(c.id) && c.start >= start);
  // Each made clip is the picked one at its new time, look and all.
  const same = new Map<Id, Clip>();
  made.forEach((m, i) => {
    const was = picked[i];
    if (!was) return;
    const { transitionOut: _t, ...look } = was;
    const next = { ...look, start: m.start, duration: m.duration } as Shot;
    if (next.type === "video" && m.type === "video") {
      Object.assign(next, { in: m.in, speed: m.speed, muted: m.muted });
      delete next.speedCurve;
      delete next.reverse;
    }
    same.set(m.id, next);
  });
  // Shots the beats ran out before stay in the film: one from another track
  // where it was, one of the main track's after the last, uncut.
  const rest = new Set(picked.slice(made.length).map((c) => c.id)), mine = mainTrack(p);
  let end = timelineEnd([mainTrack(project)]);
  const after = mine.clips.filter((c) => rest.has(c.id)).map((c) => ({ ...c, start: (end += c.duration) - c.duration }) as Clip);
  return {
    project: { ...project, tracks: project.tracks.map((t) => (t.main ? { ...t, clips: [...t.clips.map((c) => same.get(c.id) ?? c), ...after] } : { ...t, clips: [...t.clips, ...(p.tracks.find((x) => x.id === t.id)?.clips ?? []).filter((c) => rest.has(c.id))].sort((x, y) => x.start - y.start) })) },
    ids: made.map((m) => same.get(m.id)?.id ?? m.id),
    left: media.length - made.length,
  };
}

/** Hits of one kind on the Beat markers over the picture. Hits already
 * there on a beat are replaced: a second press changes the effect. */
export function beatHits(p: Project, effect: HitKind): Project {
  const beats = new Set(p.markers.filter((m) => m.label === "Beat").map((m) => m.frame));
  const clear = { ...p, tracks: p.tracks.map((t) => (t.name.startsWith("Hits") && !t.locked ? { ...t, clips: t.clips.filter((c) => c.type !== "adjustment" || !beats.has(c.start)) } : t)) };
  return runCommand(clear, "add_beat_hits", { effects: [effect], to: framesToSeconds(pictureEnd(p), p.fps) });
}

/** Whether the music's beats are marked, for a montage or hits to use. */
export const hasBeats = (p: Project) => p.markers.some((m) => m.label === "Beat");
