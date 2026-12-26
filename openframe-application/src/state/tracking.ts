// Motion tracking as an app action (CapCut's Tracking) and the subject
// half of Auto reframe. A box around a subject is followed through a video
// from a frame (trackPath), then either a layer above gets keyframes that
// move it with the subject, and grow and turn it where asked (ADR-186:
// "pin", lib/follow.ts pinKeys)
// or the video itself gets keyframes that keep the subject centered
// ("center", centerKeys), as one undo step. While a box is being placed,
// the viewer draws it (TrackBoxOverlay) instead of the transform handles.
// A mask is its own box ("mask", ADR-167): what it covers is followed, on
// the clip's own video or the one under it, and the mask gets the keys, for
// its size and angle too when the subject's change (ADR-174).

import { useSyncExternalStore } from "react";
import { frameGrays } from "../engine/analyze";
import { contentScore, nextFade, nextShot, rgbaToHsv } from "../lib/analysis/scenes";
import { BoxTracker, LOST, settled, ShapeTracker, type Shaped, type Tracked } from "../lib/analysis/track";
import { frameClips, type Region } from "../lib/align";
import { bridge, centerKeys, followedTo, inSource, maskKeys, maskRegion, pin, pinKeys, type Path, type PinFit, type PinKeys } from "../lib/follow";
import { LockedTrackError } from "../lib/commands";
import { maskPath, masksOf } from "../lib/mask";
import * as ops from "../lib/project/ops";
import type { AdjustmentClip, Asset, Clip, Id, Project, VideoClip, VisualClip } from "../lib/project/types";
import { layerAt, resolveMasks } from "../lib/render/plan";
import { fittedSize, sourceSize } from "../lib/render/size";
import { formatTimecode, framesToSeconds, secondsToFrames } from "../lib/time";
import { run } from "./actions";
import { sayRefused } from "./lockNotice";
import { projectWork } from "./projectWork";
import { store } from "./store";
import { dismiss, toast, updateToast } from "./toast";

/** Analysis frames are this wide; the height follows the picture. */
const AW = 320;

/** Pin a layer to a subject in the video under it, keep a subject of the
 * video itself centered (reframe), or keep a mask on what it covers. */
export type TrackMode = "pin" | "center" | "mask";

/** The box being placed: canvas pixels (center and size) on the frame
 * tracking starts from, and what a pinned layer takes from the subject
 * besides its place. */
export interface TrackBox extends PinFit {
  target: Id;
  video: Id;
  mode: TrackMode;
  frame: number;
  cx: number;
  cy: number;
  w: number;
  h: number;
}

let box: TrackBox | null = null;
/** As last chosen, for the next box. */
let fit: PinFit = {};
let running: { target: Id; progress: number; abort: AbortController } | null = null;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());
const subscribe = (l: () => void) => (listeners.add(l), () => listeners.delete(l));

export const useTrackBox = () => useSyncExternalStore(subscribe, () => box);
export const useTracking = () => useSyncExternalStore(subscribe, () => running);

const pinnable = (c: Clip): c is VisualClip => c.type !== "audio" && c.type !== "adjustment";
const trackable = (p: Project, c: Clip): c is VideoClip => c.type === "video" && !c.reverse && !c.freeze && !!ops.getAsset(p, c.assetId)?.hasVideo;

/** The video a layer can follow at frame f: on another track, playing
 * forward, with a picture. The main track's comes first. */
export function followable(p: Project, target: Clip, f: number): VideoClip | null {
  const found = p.tracks
    .filter((t) => !t.hidden && !t.clips.some((c) => c.id === target.id))
    .sort((a, b) => Number(!!b.main) - Number(!!a.main))
    .flatMap((t) => t.clips)
    .find((c): c is VideoClip => f >= c.start && f < c.start + c.duration && trackable(p, c));
  return found ?? null;
}

/** Why `target` cannot be tracked at frame f in this mode, or null.
 * `nth`: which of its masks, for "mask". */
export function cannotTrack(p: Project, targetId: Id, f: number, mode: TrackMode = "pin", nth = 0): string | null {
  const loc = ops.findClip(p, targetId);
  if (!loc || (mode === "mask" ? !masksOf(loc.clip)[nth] : !pinnable(loc.clip))) return mode === "mask" ? `This clip has no mask ${nth + 1}` : "Select a title, sticker, picture or video to pin";
  const c = loc.clip;
  if (f < c.start || f >= c.start + c.duration) return "Move the playhead over this clip";
  if (mode === "mask" && nth === 0 && "anchor" in c && c.anchor?.mask) return "This mask already follows its footage";
  if (mode === "mask" && c.type === "video") return trackable(p, c) ? null : "A mask can only follow a video that plays forward";
  if (mode === "center") return trackable(p, c) ? null : "Only a video playing forward can be reframed";
  if (!followable(p, c, f)) return "Move the playhead over a video under this layer";
  return null;
}

/** The video a target's tracking reads, by mode. */
const videoFor = (p: Project, target: Clip, f: number, mode: TrackMode) => (mode === "center" || (mode === "mask" && trackable(p, target)) ? (target as VideoClip) : followable(p, target, f));

/** Start placing the box: around the layer's own center, a square a
 * sixth of the canvas high. Playback stops. */
export function beginTrackBox(targetId: Id, mode: TrackMode = "pin") {
  const s = store.get();
  const why = cannotTrack(s.project, targetId, s.playhead, mode);
  if (why) return void toast(why, "error");
  if (s.playing) run("shuttleStop");
  const target = ops.findClip(s.project, targetId)!.clip as VisualClip;
  const video = videoFor(s.project, target, s.playhead, mode)!;
  const l = layerAt(s.project, target, s.playhead);
  const side = s.project.height / 6;
  box = { target: targetId, video: video.id, mode, frame: s.playhead, cx: s.project.width * (0.5 + (l?.x ?? 0)), cy: s.project.height * (0.5 + (l?.y ?? 0)), w: side, h: side, ...fit };
  changed();
}

export function setTrackBox(b: Pick<TrackBox, "cx" | "cy" | "w" | "h"> | PinFit) {
  if (box) {
    box = { ...box, ...b };
    fit = { size: box.size, turn: box.turn };
  }
  changed();
}

export function cancelTrackBox() {
  box = null;
  changed();
}

export function cancelTracking() {
  running?.abort.abort();
}

// A box left over from another selection, playhead or project is dropped.
store.subscribe(() => {
  if (!box) return;
  const s = store.get();
  if (s.selection.length !== 1 || s.selection[0] !== box.target || s.playhead !== box.frame || s.playing) cancelTrackBox();
});

/** The subject region (source fractions) under a canvas box at frame f. */
function regionOf(p: Project, video: VideoClip, f: number, b: { cx: number; cy: number; w: number; h: number }): Region {
  const layer = layerAt(p, video, f)!;
  const a = inSource(p, video, layer, b.cx - b.w / 2, b.cy - b.h / 2), z = inSource(p, video, layer, b.cx + b.w / 2, b.cy + b.h / 2);
  return { x: Math.min(a.u, z.u), y: Math.min(a.v, z.v), w: Math.abs(z.u - a.u), h: Math.abs(z.v - a.v) };
}

/**
 * Follow `region` (source fractions) through `video` from timeline frame
 * `from` to `end`: the subject's center per decoded frame, with `shape` its
 * size and angle too, and how many frames it was not seen on (bridged to
 * where it is found again). It ends where the shot does, at a cut (ADR-179) or
 * halfway through a dissolve (ADR-186): past that the tracker takes whatever is
 * most alike for the subject.
 * ponytail: the rest of the clip is read all the same; stopping the decoder a
 * few frames after a cut is the upgrade for long ones.
 */
export async function trackPath(p: Project, video: VideoClip, asset: Asset, region: Region, from: number, end: number, onProgress: (x: number) => void, signal: AbortSignal, shape = false): Promise<{ path: Path; lost: number }> {
  const src = sourceSize(p, video);
  const ah = Math.max(16, Math.round((AW * src.h) / src.w / 2) * 2);
  const first = layerAt(p, video, from)!, last = layerAt(p, video, end - 1)!;
  const step = 1 / (asset.fps || 30);
  // The plan's time is inside the frame it draws, and that one is read first:
  // the one before it is another shot's after a cut.
  const t0 = first.source.kind === "video" ? first.source.time : video.in;
  const t1 = (last.source.kind === "video" ? last.source.time : t0) + step;
  const path: Path = { times: [], x: [], y: [] };
  const scale: number[] = [1], turn: number[] = [0];
  const lost: boolean[] = [];
  const scores: number[] = [], looks: Uint8Array[] = [];
  let hsv = new Uint8Array(0), before = new Uint8Array(0);
  const box = { x: region.x * AW, y: region.y * ah, w: region.w * AW, h: region.h * ah };
  let tracker: { next(gray: Uint8Array): Tracked | Shaped } | null = null;
  await frameGrays(asset, Math.max(0, t0), t1, AW, ah, (t, gray, rgba) => {
    path.times.push(t);
    lost.push(false);
    [hsv, before] = [rgbaToHsv(rgba, before) as Uint8Array<ArrayBuffer>, hsv];
    scores.push(before.length ? contentScore(before, hsv) : 0);
    looks.push(Uint8Array.from({ length: (AW >> 4) * (ah >> 4) }, (_, i) => gray[(((i / (AW >> 4)) | 0) * AW + (i % (AW >> 4))) * 16]));
    if (!tracker) {
      tracker = new (shape ? ShapeTracker : BoxTracker)(gray, AW, ah, box);
      path.x.push(region.x + region.w / 2);
      path.y.push(region.y + region.h / 2);
      return;
    }
    const r = tracker.next(gray);
    if (r.score < LOST) lost[lost.length - 1] = true;
    path.x.push(r.x / AW);
    path.y.push(r.y / ah);
    if (!("scale" in r)) return;
    // Turns add up past half a turn.
    const more = r.turn - turn.at(-1)!;
    scale.push(r.scale);
    turn.push(r.turn - 2 * Math.PI * Math.round(more / (2 * Math.PI)));
  }, onProgress, signal);
  signal.throwIfAborted();
  const hard = nextShot(scores, looks, 1 / step), fade = nextFade(hard > 0 ? looks.slice(0, hard) : looks, 1 / step), cut = fade ? fade.mid : hard;
  if (cut > 0) {
    path.cut = path.times[cut];
    if (fade) path.next = fade.end === null ? null : path.times[fade.end];
    for (const v of [path.times, path.x, path.y, scale, turn, lost]) if (v.length > cut) v.length = cut;
  }
  if (path.times.length < 2) throw new Error(cut > 0 ? "The shot ends on this frame. Move the playhead into the shot to follow" : "The video is too short to track there");
  const reach = Math.hypot(box.w, box.h) / 2;
  if (shape) Object.assign(path, { scale: settled(scale, 1, reach), turn: settled(turn, 0, reach) });
  return { path: bridge(path, lost), lost: lost.filter(Boolean).length };
}

/** The edit a finished track makes: pin the target to the tracked path, or
 * (center) fill the canvas with the video if it does not already, then
 * keep the subject centered. */
export function applyTrack(q: Project, targetId: Id, videoId: Id, path: Path, f: number, mode: Exclude<TrackMode, "mask">, fit?: PinFit): Project {
  const t = ops.findClip(q, targetId)?.clip, v = ops.findClip(q, videoId)?.clip;
  if (!t || !v || v.type !== "video") return q;
  if (!pinnable(t)) return q;
  if (mode === "pin") return pin(q, targetId, pinKeys(q, v, path, t, f, fit));
  const l = layerAt(q, v, f);
  const { w, h } = fittedSize(q, v);
  if (l && (w * l.scale < q.width - 0.5 || h * (l.scaleY ?? l.scale) < q.height - 0.5)) q = frameClips(q, [v.id], "fill", f);
  const filled = ops.findClip(q, videoId)!.clip as VideoClip;
  return pin(q, videoId, centerKeys(q, filled, path, f));
}

export interface TrackResult {
  /** Frames followed. */
  frames: number;
  /** Frames the subject was not found on (held in place). */
  lost: number;
  /** Position keyframes written. */
  keys: number;
  /** For a mask, or a layer that grows or turns with its subject: which of
   * its numbers got keyframes. Only x and y when the subject kept its size and
   * angle. */
  keyed?: string[];
  /** Timeline seconds of the cut the shot ended at, where that was before the
   * clip did: nothing was written from there on. In a dissolve or a fade, its
   * middle. */
  cut_at?: number;
  /** After a dissolve or a fade: where the next shot is seen alone from, or
   * null when the clip ends before that. */
  next_at?: number | null;
}

/**
 * Track the subject in `opts.box` (fractions of the video's uncropped
 * picture) from `opts.at` (timeline seconds; the playhead) and pin
 * `targetId` to it, or with mode "center" keep it centered in `targetId`
 * (a video) itself, or with `mask` (1 the first) keep that mask of it on
 * what it covers, sized and turned with it. `size` and `turn`: a pinned layer
 * grows and turns with the subject too. Without a box, the one being
 * placed in the viewer is used, or else one around the layer's center.
 */
export async function trackMotion(targetId?: Id, opts: { box?: Region; at?: number; videoId?: Id; mode?: TrackMode; mask?: number } & PinFit = {}): Promise<TrackResult> {
  const scope = projectWork.capture();
  const s = store.get();
  const p = s.project;
  const id = targetId ?? s.selection[0];
  const placed = box?.target === id ? box : null;
  const nth = (opts.mask ?? 1) - 1;
  const mode = opts.mask !== undefined ? "mask" : opts.mode ?? placed?.mode ?? "pin";
  // The switches go with the box they are beside, not with an agent's own.
  const beside = opts.box ? undefined : placed;
  const fit = { size: opts.size ?? beside?.size, turn: opts.turn ?? beside?.turn }, fitted = mode === "pin" && !!(fit.size || fit.turn);
  const f = opts.at !== undefined ? secondsToFrames(opts.at, p.fps) : placed ? placed.frame : s.playhead;
  const why = id ? cannotTrack(p, id, f, mode, nth) : "Select a layer to pin";
  if (why) throw new Error(why);
  if (running) throw new Error("Already tracking");
  const { track, clip } = ops.findClip(p, id)!, target = clip as VisualClip | AdjustmentClip;
  if (track.locked) {
    // Said before the watching, not after it.
    const locked = new LockedTrackError(track, "pin_to_footage");
    sayRefused(locked, "");
    throw locked;
  }
  const v = mode !== "center" && opts.videoId ? ops.findClip(p, opts.videoId)?.clip : videoFor(p, target, f, mode);
  if (!v || v.type !== "video" || f < v.start || f >= v.start + v.duration) throw new Error("No video to follow at that time");
  const video = v;
  const asset = ops.getAsset(p, video.assetId)!;
  const mask = mode === "mask" ? maskPath(target, nth) : undefined;
  const held = mask && resolveMasks(target, f - target.start);
  const covered = held && !opts.box ? maskRegion(p, target, [held.mask!, ...(held.moreMasks ?? [])][nth], video, f) : undefined;
  if (covered === null) throw new Error("The mask is outside the video's picture");
  const tl = target.type === "adjustment" ? null : layerAt(p, target, f);
  const side = p.height / 6;
  const region = opts.box ?? covered ?? regionOf(p, video, f, placed ?? { cx: p.width * (0.5 + (tl?.x ?? 0)), cy: p.height * (0.5 + (tl?.y ?? 0)), w: side, h: side });
  cancelTrackBox();
  const end = mode === "center" ? video.start + video.duration : Math.min(video.start + video.duration, target.start + target.duration);

  const abort = new AbortController();
  const signal = AbortSignal.any([abort.signal, scope]);
  running = { target: id, progress: 0, abort };
  changed();
  const tid = toast(`Tracking in ${asset.name}`, "progress", undefined, { label: "Cancel", run: () => abort.abort() });
  updateToast(tid, { progress: 0 });
  let result: { path: Path; lost: number };
  try {
    result = await trackPath(p, video, asset, region, f, end, (x) => {
      updateToast(tid, { progress: x });
      if (running) running = { ...running, progress: x };
      changed();
    }, signal, mode === "mask" || fitted);
  } catch (e) {
    toast(signal.aborted ? "Canceled" : e instanceof Error ? e.message : String(e), signal.aborted ? "info" : "error");
    throw e;
  } finally {
    dismiss(tid);
    running = null;
    changed();
  }
  let keys = 0;
  let keyed: string[] | undefined;
  store.edit(mode === "center" ? "Reframe" : mask ? "Track mask" : "Track motion", (q) => {
    let next = q;
    if (mode === "mask") {
      // The mask, its clip or the video may be gone by the time the tracking is done.
      const t = ops.findClip(q, id)?.clip, v = ops.findClip(q, video.id)?.clip;
      const i = t ? masksOf(t).findIndex((_, j) => maskPath(t, j) === mask) : -1;
      const own: PinKeys = i >= 0 && v?.type === "video" ? maskKeys(q, v, result.path, t as VisualClip | AdjustmentClip, f, i) : { x: [], y: [] };
      keyed = Object.keys(own).filter((k) => own[k as keyof PinKeys]?.length);
      next = pin(q, id, own, mask);
    } else {
      next = applyTrack(q, id, video.id, result.path, f, mode, fit);
      const had = ops.findClip(q, id)?.clip.keyframes, has = ops.findClip(next, id)?.clip.keyframes;
      if (fitted) keyed = ["x", "y", "scale", "scaleY", "rotation"].filter((k) => has?.[`transform.${k}`] !== had?.[`transform.${k}`]);
    }
    keys = (ops.findClip(next, id)?.clip.keyframes?.[`${mask ?? "transform"}.x`] ?? []).length;
    return next;
  });
  const frames = result.path.times.length, lost = result.lost;
  const until = followedTo(p, video, result.path, f, end), cut = until < end;
  const faded = cut && result.path.next !== undefined;
  const seen = faded && result.path.next !== null ? followedTo(p, video, result.path, until, end, result.path.next) : end;
  const next = seen < end ? seen : null;
  const done = `${mode === "center" ? "Reframed on the" : mask ? "The mask follows its" : "Pinned to the"} subject for ${framesToSeconds(until - f, p.fps).toFixed(1)} s${cut ? faded ? `, up to the middle of the fade at ${formatTimecode(until, p.fps)}${next === null ? "" : `. Track the next shot from ${formatTimecode(next, p.fps)}`}` : `, up to the cut at ${formatTimecode(until, p.fps)}. Track the next shot from there` : ""}`;
  toast(lost > frames / 4 ? `Lost the subject on ${lost} of ${frames} frames; try a bigger box on something with detail` : done, lost > frames / 4 ? "error" : "info");
  return { frames, lost, keys, ...(keyed && { keyed }), ...(cut && { cut_at: +framesToSeconds(until, p.fps).toFixed(3) }), ...(faded && { next_at: next === null ? null : +framesToSeconds(next, p.fps).toFixed(3) }) };
}
