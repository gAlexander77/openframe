// Audio visualizers (ADR-171): a shape layer whose `sound` draws what plays
// at each frame as bars, a line, a ring or dots. This module holds what the
// document side needs: the looks, what a visualizer listens to, the stretch
// of the timeline to measure for it, and where each level is drawn. The
// sound is measured by engine/soundLevels.ts (lib/analysis/spectrum.ts) and
// drawn by the layer shader's SOUND build (engine/shaders.ts).

import { levelsAt, type SoundAnalysis } from "./analysis/spectrum";
import { soundingClips } from "./audio";
import { assetRole, assetsOf, trackRole } from "./audioRoles";
import { HOLE, MAX_LEVELS, type SoundLook } from "./shapes";
import { newMask, withMask } from "./mask";
import { createColorClip } from "./project/defaults";
import { findCompound, getAsset, setParam, updateClip } from "./project/ops";
import type { Anchor, Clip, ColorClip, Id, Mask, Project, Shape, SoundGraphic, Track, VisualClip } from "./project/types";
import { boxOf } from "./versions";

interface Look {
  label: string;
  sound: SoundGraphic;
  gradient?: NonNullable<Shape["gradient"]>;
  /** Its box: width and height in the frame's short sides, the width at
   * most 0.84 of the frame's; and how far down its center is. */
  box: [number, number];
  y: number;
}

/** Each look as the library adds it. */
export const LOOKS: Record<SoundLook, Look> = {
  bars: { label: "Bars", sound: { look: "bars", bars: 56, thickness: 0.5, fall: 0.45 }, box: [1.15, 0.24], y: 0.28 },
  line: { label: "Line", sound: { look: "line", bars: 40, thickness: 0.45, fall: 0.6 }, gradient: { from: "#5ef2c4", to: "#4f7dff", angle: 0 }, box: [1.15, 0.2], y: 0.28 },
  ring: { label: "Ring", sound: { look: "ring", bars: 96, thickness: 0.5, fall: 0.45, hole: HOLE }, gradient: { from: "#ff5f8f", to: "#ffb35c", angle: 45 }, box: [0.72, 0.72], y: 0 },
  dots: { label: "Dots", sound: { look: "dots", bars: 28, thickness: 0.72, fall: 0.5 }, gradient: { from: "#ff5c39", to: "#ffd84d", angle: 90 }, box: [1.15, 0.3], y: 0.26 },
};

/** A look's box on this frame, as a shape's fractions of it. */
export function lookBox(look: SoundLook, frame: { width: number; height: number }) {
  const short = Math.min(frame.width, frame.height), [w, h] = LOOKS[look].box;
  return { width: Math.min(0.84, (w * short) / frame.width), height: (h * short) / frame.height };
}

/** A new visualizer of one look, not yet on a track. */
export function visualizerClip(look: SoundLook, frame: { width: number; height: number }, start: number, duration: number): ColorClip & { shape: Shape } {
  const { label, sound, gradient, y } = LOOKS[look];
  const base = createColorClip("#ffffff", start, duration);
  return {
    ...base,
    name: `${label} visualizer`,
    transform: { ...base.transform, y },
    shape: { kind: "rectangle", ...lookBox(look, frame), radius: 1, ...(gradient ? { gradient } : {}), sound },
  };
}

/** The clear band between a picture's edge and the ring's bars at rest, a
 * share of the picture's radius. */
const RING_GAP = 0.07;

/**
 * A ring sized to a picture: around the circle it is already masked to, or
 * else the picture is cut to a circle, and made smaller when the ring
 * around it would leave the frame. The ring is pinned to the picture's
 * middle, so it follows it (ADR-120).
 */
export function ringAround(p: Project, picture: VisualClip, hole: number): { project: Project; width: number; height: number; anchor: Anchor } {
  const b = boxOf(p, { ...picture, transform: { ...picture.transform, rotation: 0 } } as VisualClip);
  const w = b.right - b.left, h = b.bottom - b.top;
  const has = picture.mask?.shape === "circle" ? picture.mask : undefined;
  let size = has ? Math.max(has.width * w, has.height * h) : Math.min(w, h);
  const across = (s: number) => (s * (1 + RING_GAP)) / hole;
  if (!has) {
    const k = Math.min(1, (0.92 * Math.min(p.width, p.height)) / across(size));
    const mask: Mask = { ...newMask("circle", w / h), width: size / w, height: size / h, feather: 0 };
    p = updateClip(p, picture.id, (c) => withMask(c, 0, mask));
    // A picture that zooms keeps its own size: its keys decide it.
    if (k < 1 && !picture.keyframes?.["transform.scale"]?.length) {
      for (const path of ["transform.scale", ...(picture.transform.scaleY !== undefined ? ["transform.scaleY"] : [])]) p = setParam(p, [picture.id], path, (path === "transform.scale" ? picture.transform.scale : picture.transform.scaleY!) * k);
      size *= k;
    }
  }
  const c = picture.crop;
  return {
    project: p,
    width: across(size) / p.width,
    height: across(size) / p.height,
    anchor: { clipId: picture.id, keys: [{ f: 0, x: c.left + (1 - c.left - c.right) * (0.5 + (has?.x ?? 0)), y: c.top + (1 - c.top - c.bottom) * (0.5 + (has?.y ?? 0)) }] },
  };
}

type Source = SoundGraphic["source"];

/** Keep only the clips `keep` says, in compound clips too. */
const onlyClips = (p: Project, keep: (c: Clip, t: Track) => boolean): Project => {
  const tracks = (list: Track[]) => list.map((t) => ({ ...t, clips: t.clips.filter((c) => c.type === "compound" || keep(c, t)) }));
  return { ...p, tracks: tracks(p.tracks), ...(p.compounds ? { compounds: p.compounds.map((k) => ({ ...k, tracks: tracks(k.tracks) })) } : {}) };
};

const plays = (p: Project) => soundingClips(p, (id) => getAsset(p, id)?.hasAudio ?? false);

/** Is what a visualizer was told to listen to still on the timeline? */
const present = (p: Project, s: NonNullable<Source>) =>
  "trackId" in s ? p.tracks.some((t) => t.id === s.trackId) : [...p.tracks, ...(p.compounds ?? []).flatMap((k) => k.tracks)].some((t) => t.clips.some((c) => "assetId" in c && c.assetId === s.assetId));

/**
 * The project with only the sound a visualizer listens to, at the master's
 * unit gain. Without a source, the music and voices: a whoosh or a room's
 * hiss under a song is not what people watch it for. A project of nothing
 * but effects is listened to whole.
 */
export function heardProject(p: Project, source: Source): Project {
  const q = { ...p, masterVolume: 1 };
  if (source && present(p, source)) {
    // A solo still decides what is heard at all, so a silenced track is flat.
    if ("trackId" in source) return { ...q, tracks: q.tracks.map((t) => (t.id === source.trackId ? t : { ...t, clips: [] })) };
    return onlyClips(q, (c) => "assetId" in c && c.assetId === source.assetId);
  }
  const of = assetsOf(p);
  const side = (r: string | undefined) => r === "effects" || r === "ambience";
  const main = onlyClips(q, (c, t) => !side(trackRole(t, of)) && !("assetId" in c && side(assetRole(of(c.assetId)))));
  return plays(main).length ? main : q;
}

/** Does anything a visualizer listens to play in frames [from, to)? */
export const heardIn = (p: Project, source: Source, from: number, to: number) => plays(heardProject(p, source)).some(({ clip }) => clip.start < to && clip.start + clip.duration > from);

export const sourceKey = (s: Source) => (!s ? "" : "trackId" in s ? `t:${s.trackId}` : `a:${s.assetId}`);

/** Does this clip draw, itself or inside a compound clip, a visualizer that
 * listens to `key`? */
function draws(p: Project, c: Clip, key: string, depth = 0): boolean {
  if (c.type === "color") return !!c.shape?.sound && sourceKey(c.shape.sound.source) === key;
  if (c.type !== "compound" || depth > 16) return false;
  return !!findCompound(p, c.compoundId)?.tracks.some((t) => t.clips.some((x) => draws(p, x, key, depth + 1)));
}

/** What every visualizer of the project listens to, each once. */
export function soundSources(p: Project): Source[] {
  const all = [...p.tracks, ...(p.compounds ?? []).flatMap((k) => k.tracks)].flatMap((t) => t.clips.flatMap((c) => (c.type === "color" && c.shape?.sound ? [c.shape.sound.source] : [])));
  return [...new Map(all.map((s) => [sourceKey(s), s])).values()];
}

/** Seconds measured before the first frame drawn (what falls, and a
 * waveform's past) and after the last (a transition runs past a clip). */
const BEFORE = 4, AFTER = 3;

/** The frames to measure for every visualizer that listens to `source`,
 * [from, to): from the first to the last of them, together, so cutting one
 * in two leaves both halves at the scale they had. */
export function heardSpan(p: Project, source: Source): [number, number] | null {
  const key = sourceKey(source);
  let from = Infinity, to = -Infinity;
  for (const t of p.tracks) for (const c of t.clips) {
    if (t.kind !== "video" || !draws(p, c, key)) continue;
    from = Math.min(from, c.start);
    to = Math.max(to, c.start + c.duration);
  }
  if (from > to) return null;
  const fps = p.fps.num / p.fps.den;
  return [Math.max(0, from - Math.ceil(BEFORE * fps)), to + Math.ceil(AFTER * fps)];
}

/** Clip fields that change the picture and never the sound. Anything not
 * named here counts as sound: a field missed costs a measurement made
 * again, not a visualizer that shows what no longer plays. */
const PICTURE = new Set(["transform", "framed", "opacity", "blend", "crop", "adjust", "filter", "effects", "mask", "moreMasks", "chromaKey", "lumaKey", "animIn", "animOut", "animLoop", "canvas", "trackMatte", "motionBlur", "edge", "wiggle", "shadow", "border", "anchor", "stabilize", "lens", "denoise", "deflicker", "cutout", "frameBlend", "punch", "name", "labelColor", "group", "streamLayout", "duck", "voice"]);

const soundOf = (c: Clip) => ({
  ...Object.fromEntries(Object.entries(c).filter(([k]) => !PICTURE.has(k))),
  keyframes: Object.entries(c.keyframes ?? {}).filter(([path]) => !PICTURE.has(path.split(".")[0])),
});
const mixOf = (t: Track) => [t.volume, t.pan, t.inserts];

/** What the measurement of `source` depends on, as text: every clip heard,
 * how it plays, its file, and the stretch measured. */
export function heardSignature(p: Project, heard: Project, span: [number, number]): string {
  const files = new Map<Id, unknown>();
  const clips = plays(heard).map((s) => {
    const a = getAsset(p, s.clip.assetId)!;
    files.set(a.id, [a.src, a.proxy, a.gapless]);
    return [soundOf(s.clip), mixOf(s.track), s.overlap, s.via?.map((v) => [soundOf(v.clip), mixOf(v.track)])];
  });
  return JSON.stringify([p.fps, span, clips, [...files]]);
}

/** Points the line look's curve is drawn through. */
const LINE_POINTS = MAX_LEVELS;

/**
 * The heights a visualizer draws at frame `f`, in the order the shader draws
 * them: bars and the line from left to right with the lows in the middle, a
 * ring clockwise from the top with the lows at the bottom, dots from left to
 * right with the lows at the left. A waveform starts from the same places.
 */
export function drawnLevels(s: SoundGraphic, a: SoundAnalysis | null, f: number): Float32Array {
  const o = { fall: s.fall, waveform: s.shows === "waveform" };
  if (s.look === "dots" && !o.waveform) return levelsAt(a, f, s.bars, o);
  const half = Math.ceil(s.bars / 2);
  const l = levelsAt(a, f, half, o);
  if (s.look === "line") {
    // A uniform cubic B-spline over the levels either side of the middle:
    // no corner anywhere, and flat where the two halves meet.
    const at = (i: number) => l[Math.min(half - 1, Math.abs(i))];
    return Float32Array.from({ length: LINE_POINTS }, (_, i) => {
      const u = Math.abs((2 * i) / (LINE_POINTS - 1) - 1);
      const x = u * (half - 1), k = Math.floor(x), t = x - k;
      const v = ((1 - t) ** 3 * at(k - 1) + (3 * t ** 3 - 6 * t * t + 4) * at(k) + (-3 * t ** 3 + 3 * t * t + 3 * t + 1) * at(k + 1) + t ** 3 * at(k + 2)) / 6;
      // Down to the ground at both ends.
      const e = Math.min(1, (1 - u) / 0.2);
      return v * e * e * (3 - 2 * e);
    });
  }
  // Which level bar i of n shows: how far it is from where the lows are.
  return Float32Array.from({ length: s.bars }, (_, i) => {
    const d = s.look === "ring" ? Math.min(i, s.bars - 1 - i) : Math.abs(i - (s.bars - 1) / 2);
    return l[s.look === "ring" ? half - 1 - d : Math.min(half - 1, Math.floor(d))];
  });
}
