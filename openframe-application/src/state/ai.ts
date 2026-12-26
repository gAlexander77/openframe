import { ByteLru, retainedBytes } from "../lib/memory";
import { memoryOwners, MiB, trackCache } from "../engine/memory";
// The local AI tools as app actions: analyze a clip's source (engine), turn
// the result into edits with registry commands (cut_ranges, split_at_times,
// add_markers), and apply them as ONE undoable edit with a clear label
// (ADR-019). Also the small state the AI tools panel shows: each tool's
// settings, the running job and its progress, and the last result.
//
// Everything runs on the user's machine: decode with WebCodecs, analyze in
// TypeScript. Nothing is uploaded and nothing needs a key.

import { addedMarkerCount } from "../lib/markers";
import { useSyncExternalStore } from "react";
import { decodeMono, decodePcm, frameGrays, frameScores, pcmBlocks } from "../engine/analyze";
import { cameraMoves } from "../engine/camera";
import { deflicker, FLICKER_H, FLICKER_W, lightChange, patchesOf } from "../lib/analysis/flicker";
import { notifyThumbs } from "../engine/thumbs";
import { scanFaces } from "../engine/faces";
import { addLooks, facePaths, LEAST, NEAR, SURE, unseen, type FacePath, type HideStyle } from "../lib/hideFaces";
import { fileOf } from "../lib/mediaKind";
import { clipsOf, coversAt, coversShown, facesOf, isPicture, secondsShown, type CoverShown, type PictureClip } from "../lib/facesShown";
import { stabilization, type StabilizeLevel } from "../lib/analysis/stabilize";
import { denoiseWav, VOICE_MODEL_SIZE, voiceWav } from "../engine/denoise";
import type { Region } from "../lib/align";
import { canvasSize } from "../lib/canvas";
import { withCanvas } from "../lib/versions";
import { applyTrack, trackPath } from "./tracking";
import { lookAtClip } from "./autoFrame";
import { autoFrame, cellFocus, clipShots, framedByHand, type Framable, type Framed, type Shot, type ShotFrames, type Sure } from "../lib/autoFrame";
import { applyLayout, layoutCells, type Layout, type LayoutOptions } from "../lib/layouts";
import { pictureInsideBars } from "../lib/analysis/bars";
import type { Rect01 } from "../lib/analysis/subject";
import { sayBare } from "./exportQueue";
import { contentOf } from "./heardFiles";
import { adoptAndImport } from "./media";
import { checkHidden } from "./missing";
import { cutOutImage, makeMatte } from "../engine/cutout";
import { SFX } from "../lib/sfx";
import { BEATS_PER_BAR, detectBeats, mainTempo, musicStructure, type MusicStructure } from "../lib/analysis/beats";
import { confidenceNote, gridHints, mapMusic, readMusicHints, sourceToTimeline, tempoWords, type MappedMusic } from "../lib/analysis/musicMap";
import type { StructureHints } from "../lib/analysis/beats";
import { HIT_KINDS, markMusicClip, MUSIC_MARKERS, type HitKind, type MusicMarkerKind } from "../lib/epic";
import { beatHits, montage, shotsOf } from "../lib/montage";
import { anglesAt, showAngle } from "../lib/multicam";
import { punchInCuts, underPunch } from "../lib/punchIn";
import { findLag, MIN_CONFIDENCE, SYNC_RATE } from "../lib/analysis/sync";
import { syncProblem } from "../lib/project/sync";
import { normalizationMix } from "../lib/audio";
import { fxTail } from "../lib/soundFx";
import { measureMix } from "../engine/mixdown";
import { activeSpan, aimDepths, lineMarginsMet, unmetNote, BALANCE_WINDOWS, duckDepth, duckTargetsError, isDialog, lineBalances, lineCeiling, loudnessDifference, marginSummary, speechWindows, windowLoudness, type LineBalance } from "../lib/analysis/balance";
import { cueMoments, cuesUnderLines, DUCK_ATTACK, DUCK_MIN_GAP, DUCK_RELEASE, duckMark, duckWrote, mergeKeys, quietVoiceNote, trackDuckKeys, voicesUnder as voicesUnderMusic, writtenKeys, type VoiceUnder } from "../lib/analysis/duck";
import { normalizeGain, type Normalization } from "../lib/analysis/loudness";
import { ceilingFor, LOUDNESS_SPECS, SPEC_IDS, type SpecId } from "../lib/analysis/delivery";
import { impacts } from "../lib/analysis/action";
import type { SourceCut } from "../lib/strayFrames";
import { keepShotList, shotListOf } from "./shotLists";
import { contentScore, rgbaToHsv, sceneCuts } from "../lib/analysis/scenes";
import { findSilences, totalLength, union, type Range } from "../lib/analysis/silence";
import { FILLERS, fillerRanges } from "../lib/fillers";
import { hearClip, type Hearing } from "./transcript";
import { runCommand } from "../lib/commands";
import { clipWindow, covers } from "../lib/matte";
import { behindProblem, putBehindSubject, type SubjectCut, type BehindPlace, type GradeCopied } from "../lib/ads";
import { frameOfSource, framesOfRanges } from "../lib/project/cut";
import * as ops from "../lib/project/ops";
import type { Asset, AudioClip, Clip, Cutout, DuckRecord, FaceHiding, Id, ImageClip, MusicGrid, Project, VideoClip } from "../lib/project/types";
import { fitGrid } from "../lib/beatGrid";
import { uid } from "../lib/project/defaults";
import { followedTo } from "../lib/follow";
import { formatTimecode, framesToSeconds, secondsToFrames } from "../lib/time";
import { platform } from "../platform";
import { edit } from "./actions";
import { store } from "./store";
import { sayRefused } from "./lockNotice";
import { dismiss, toast, updateToast, type Toast } from "./toast";
import { projectWork } from "./projectWork";

export type ToolId = "silences" | "fillers" | "scenes" | "beats" | "loudness" | "ducking" | "denoise" | "stabilize" | "deflicker" | "cutout" | "sync" | "reframe" | "faces";

export interface SilenceSettings {
  /** 0..1; 0.5 is the detector's default threshold. */
  sensitivity: number;
  /** Seconds. */
  minSilence: number;
  /** Seconds. */
  padding: number;
}

export interface SceneSettings {
  sensitivity: number;
  /** Seconds. */
  minScene: number;
  detector: "adaptive" | "content";
  output: "split" | "markers";
}

export interface BeatSettings {
  /** Marker on every Nth beat. */
  every: 1 | 2 | 4;
  /** Cut clips to beat: beats a shot. */
  cut: 1 | 2 | 4;
  /** What lands on them: the cuts, or each video's impact too (ADR-162). */
  land: "cut" | "action";
  /** Add beat hits: which. */
  hit: HitKind;
}

export interface LoudnessSettings {
  /** Integrated loudness to reach, LUFS. */
  target: number;
}

export interface DuckSettings {
  /** How far the music dips under speech, dB. */
  depth: number;
}

export interface DenoiseSettings {
  /** 0..1, how much of the noise goes. */
  strength: number;
  /** What goes: everything but the voice, or the voice (a network,
   * ADR-184), or only hiss and hum, which keeps music and other sounds. */
  remove: "background" | "voice" | "steady";
}

export interface StabilizeSettings {
  level: StabilizeLevel;
}

export interface ReframeSettings {
  /** The canvas shape to reframe into; "keep" reframes in the current one. */
  ratio: "9:16" | "1:1" | "4:5" | "keep";
  /** Times the size that just covers the canvas: 1 keeps the most of the picture. */
  zoom: number;
}

export interface FacesSettings {
  style: HideStyle;
}

export interface SyncSettings {
  /** The camera's own sound once the recorded sound is synced to it. */
  camera: "keep" | "mute";
}

export interface FillerSettings {
  /** A Whisper model id from ASR_MODELS. */
  model: string;
}

export interface AiSettings {
  silences: SilenceSettings;
  scenes: SceneSettings;
  beats: BeatSettings;
  loudness: LoudnessSettings;
  ducking: DuckSettings;
  denoise: DenoiseSettings;
  stabilize: StabilizeSettings;
  fillers: FillerSettings;
  sync: SyncSettings;
  reframe: ReframeSettings;
  faces: FacesSettings;
}

export const DEFAULT_AI_SETTINGS: AiSettings = {
  silences: { sensitivity: 0.5, minSilence: 0.4, padding: 0.1 },
  scenes: { sensitivity: 0.5, minScene: 0.5, detector: "adaptive", output: "split" },
  beats: { every: 1, cut: 2, land: "cut", hit: "zoom" },
  // YouTube, TikTok, Spotify and most social players normalize to about -14.
  loudness: { target: -14 },
  // Ducking guides put music 10-15 dB under dialogue.
  ducking: { depth: 12 },
  denoise: { strength: 0.75, remove: "background" },
  stabilize: { level: "recommended" },
  // Tiny drops every "um"; base keeps them at a third of small's download.
  fillers: { model: "onnx-community/whisper-base.en_timestamped" },
  // Kept: the camera's sound is how to check the sync by ear, and muting
  // it is the menu's second item.
  sync: { camera: "keep" },
  // Shorts, Reels and TikTok: the reason most wide footage gets reframed.
  reframe: { ratio: "9:16", zoom: 1 },
  faces: { style: "blur" },
};

export interface AiJob {
  clipId: Id;
  /** 0..1, within the current stage. */
  progress: number;
  /** What the job is doing now, when it has stages ("Downloading the
   * background model"); the progress restarts with each. */
  stage?: string;
  abort: AbortController;
}

export interface AiState {
  settings: AiSettings;
  jobs: Partial<Record<ToolId, AiJob>>;
  /** What the last run of each tool did, for the card. */
  results: Partial<Record<ToolId, string>>;
}

let state: AiState = { settings: DEFAULT_AI_SETTINGS, jobs: {}, results: {} };
const listeners = new Set<() => void>();
const set = (patch: Partial<AiState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
};

export const aiStore = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },
  setSettings<T extends keyof AiSettings>(tool: T, patch: Partial<AiSettings[T]>) {
    set({ settings: { ...state.settings, [tool]: { ...state.settings[tool], ...patch } } });
  },
  resetSettings(tool: keyof AiSettings) {
    set({ settings: { ...state.settings, [tool]: DEFAULT_AI_SETTINGS[tool] } });
  },
  cancel(tool: ToolId) {
    state.jobs[tool]?.abort.abort();
  },
};

export function useAi<T>(selector: (s: AiState) => T): T {
  return useSyncExternalStore(aiStore.subscribe, () => selector(state));
}

// ---- which clip a tool can work on ---------------------------------------------

type MediaClip = VideoClip | AudioClip;

/** What each tool works on, for hints and errors. */
export const NEEDS: Record<ToolId, string> = {
  silences: "a video or audio clip with sound",
  fillers: "a video or audio clip with speech",
  scenes: "a video clip",
  beats: "a music or video clip with sound",
  loudness: "video or audio clips with sound",
  ducking: "a music clip with speech under it",
  denoise: "a video or audio clip with sound",
  stabilize: "a video clip",
  deflicker: "a video clip",
  cutout: "a video clip with a person or subject",
  sync: "an audio clip and the video it was recorded with",
  reframe: "a video clip",
  faces: "a video or picture clip",
};

/** Whether `tool` can analyze this clip, and why not. */
function fit(tool: ToolId, clip: MediaClip, asset: Asset | undefined): string | null {
  if (!asset) return "Its media is missing";
  if (tool === "faces") return clip.type !== "audio" && asset.hasVideo ? null : `Needs ${NEEDS.faces}`;
  if (clip.freeze) return "A freeze frame has no source to analyze";
  if (tool === "reframe" && (clip.reverse || clip.speedCurve)) return "Its speed is curved or reversed";
  if (tool === "scenes" || tool === "stabilize" || tool === "deflicker" || tool === "cutout" || tool === "reframe") return clip.type === "video" && asset.hasVideo ? null : `Needs ${NEEDS[tool]}`;
  if (tool === "sync") return clip.type === "audio" && asset.hasAudio ? null : `Needs ${NEEDS[tool]}`;
  // A ducked clip's volume keys scale with its level (setLevel, ADR-110).
  // ponytail: the cleaned sound is a new file of the source window; a
  // retimed clip would need the retimer's window instead.
  if (tool === "denoise" && (clip.speedCurve || clip.reverse)) return "Its speed is curved or reversed";
  if (tool === "denoise" && clip.type === "video" && clip.muted) return "Its sound is muted, or extracted: select the audio clip";
  return asset.hasAudio ? null : `Needs ${NEEDS[tool]}`;
}

export interface Target {
  clip: MediaClip;
  asset: Asset;
}

/** The clip a tool should act on: the first selected clip it can use.
 * Returns a reason string when there is none. */
export function targetFor(tool: ToolId, clipId?: Id): Target | string {
  const p = store.get().project;
  const ids = clipId ? [clipId] : store.get().selection;
  if (!ids.length) return `Select ${NEEDS[tool]} on the timeline`;
  let reason = `Select ${NEEDS[tool]} on the timeline`;
  for (const id of ids) {
    const loc = ops.findClip(p, id);
    if (!loc) {
      reason = `No clip with id ${id}`;
      continue;
    }
    const c = loc.clip as MediaClip;
    if (c.type !== "video" && c.type !== "audio" && !(tool === "faces" && isPicture(c))) continue;
    const asset = ops.getAsset(p, c.assetId);
    const why = loc.track.locked ? "Its track is locked" : fit(tool, c, asset);
    if (!why) return { clip: c, asset: asset! };
    reason = why;
  }
  const pair = tool === "sync" && !clipId ? cameraPair() : null;
  return pair ? { clip: pair[0], asset: ops.getAsset(p, pair[0].assetId)! } : reason;
}

/** Two cameras picked on different tracks, with sound to match and no
 * recorder's clip among them: the upper one syncs to the lower. */
function cameraPair(): [VideoClip, VideoClip] | null {
  const p = store.get().project;
  const picked = p.tracks.flatMap((t) => (t.locked ? [] : t.clips.filter((c): c is VideoClip => c.type === "video" && store.get().selection.includes(c.id) && !!ops.getAsset(p, c.assetId)?.hasAudio).slice(0, 1)));
  return picked.length === 2 ? [picked[0], picked[1]] : null;
}

function resolve(tool: ToolId, clipId?: Id): Target {
  const t = targetFor(tool, clipId);
  if (typeof t === "string") throw new Error(t);
  return t;
}

/** The clip's source window [in, out) in seconds. */
function windowOf(clip: MediaClip): [number, number] {
  const fps = store.get().project.fps;
  return [clip.in, ops.sourceTimeAt(clip, clip.start + clip.duration, fps)];
}

// ---- running a job ---------------------------------------------------------------

/** Run `work` as `tool`'s job: one at a time per tool, with a progress
 * toast and the card's progress, cancelable, errors shown as toasts. A
 * stage of the work can retitle the toast. */
async function job<T>(tool: ToolId, clip: { id: Id }, label: string, work: (progress: (x: number, label?: string) => void, signal: AbortSignal) => Promise<T>): Promise<T> {
  if (state.jobs[tool]) throw new Error("Already running");
  const abort = new AbortController();
  const signal = AbortSignal.any([abort.signal, projectWork.capture()]);
  const tid = toast(label, "progress", undefined, { label: "Cancel", run: () => abort.abort() });
  updateToast(tid, { progress: 0 });
  const progress = (x: number, text?: string) => {
    updateToast(tid, { progress: x, ...(text ? { text } : {}) });
    const j = state.jobs[tool];
    if (j) set({ jobs: { ...state.jobs, [tool]: { ...j, progress: x, ...(text ? { stage: text } : {}) } } });
  };
  set({ jobs: { ...state.jobs, [tool]: { clipId: clip.id, progress: 0, stage: label, abort } } });
  try {
    const result = await work(progress, signal);
    signal.throwIfAborted();
    return result;
  } catch (e) {
    if (signal.aborted) toast("Canceled");
    else toast(e instanceof Error ? e.message : String(e), "error");
    throw e;
  } finally {
    dismiss(tid);
    const { [tool]: _done, ...rest } = state.jobs;
    set({ jobs: rest });
  }
}

/** Say what a tool did, on its card and in a toast; `next` offers the
 * step that usually follows, and keeps the toast up long enough to take. */
const finish = (tool: ToolId, text: string, next?: Toast["action"]) => {
  set({ results: { ...state.results, [tool]: text } });
  toast(text, "info", next ? 8000 : undefined, next);
};

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Analysis rates: 16 kHz is plenty for levels; beats want up to 11 kHz. */
const SILENCE_RATE = 16000;
const BEAT_RATE = 22050;

// ---- analysis without editing (automation and previews) ------------------------

export interface SilenceAnalysis {
  /** Source seconds. */
  ranges: Range[];
  thresholdDb: number;
  floorDb: number;
}

/** Silent ranges of a clip's source window, in source seconds. */
export async function analyzeSilences(clipId?: Id, opts: Partial<SilenceSettings> = {}): Promise<SilenceAnalysis> {
  const { clip, asset } = resolve("silences", clipId);
  const o = { ...DEFAULT_AI_SETTINGS.silences, ...opts };
  return job("silences", clip, `Finding silences in ${asset.name}`, async (progress, signal) => {
    const [from, to] = windowOf(clip);
    const pcm = await decodeMono(asset, from, to, SILENCE_RATE, progress, signal);
    const res = findSilences(pcm, SILENCE_RATE, { minSilence: o.minSilence, padding: o.padding, biasDb: (o.sensitivity - 0.5) * 16 });
    return { ...res, ranges: res.ranges.map((r) => ({ start: +(r.start + from).toFixed(4), end: +(r.end + from).toFixed(4) })) };
  });
}

export interface SceneAnalysis {
  /** Source seconds where each new scene starts. */
  cuts: number[];
  frames: number;
}

/** Scene cuts inside a clip's source window, in source seconds. */
export async function analyzeScenes(clipId?: Id, opts: Partial<SceneSettings> = {}): Promise<SceneAnalysis> {
  const { clip, asset } = resolve("scenes", clipId);
  const o = { ...DEFAULT_AI_SETTINGS.scenes, ...opts };
  return job("scenes", clip, `Finding scenes in ${asset.name}`, async (progress, signal) => {
    const [from, to] = windowOf(clip);
    const { times, scores } = await frameScores(asset, from, to, {}, progress, signal);
    // Sensitivity halves or doubles PySceneDetect's thresholds around the
    // defaults (docs/AI tools.md).
    const k = 2 ** (0.5 - o.sensitivity);
    const cuts = sceneCuts(times, scores, {
      detector: o.detector,
      adaptiveThreshold: 3 * k * k,
      threshold: 27 * k,
      minContentVal: 15 * k,
      minScene: o.minScene,
    });
    return { cuts: cuts.filter((t) => t > from && t < to).map((t) => +t.toFixed(4)), frames: times.length };
  });
}

/** A video file's shot: source seconds, the moments something hits in it,
 * and the quick cuts inside it (closer together than a shot may be short). */
export interface FileShot {
  start: number;
  end: number;
  impacts?: number[];
  cuts?: number[];
}

/**
 * A video file's shots, by its own cuts: source seconds, the whole file
 * (preview_media shots, ADR-148). The same detector as Split scenes, run on
 * the file rather than on a clip, so a reel can be read before any of it
 * is on the timeline. Each shot names its impacts, from the same scores
 * (ADR-162). Kept by file (state/shotLists.ts).
 */
export async function assetShots(assetId: Id): Promise<FileShot[]> {
  const asset = ops.getAsset(store.get().project, assetId);
  if (!asset) throw new Error(`No asset ${assetId}; describe_project lists them`);
  if (asset.kind !== "video") throw new Error(`${asset.name} is not a video: shots are found in videos`);
  const o = state.settings.scenes, how = cutSettings(), known = shotListOf(asset, how);
  if (known) return known.shots;
  const signal = projectWork.capture();
  const id = toast(`Finding the shots in ${asset.name}`, "progress");
  try {
    const { times, scores } = await frameScores(asset, 0, asset.duration, {}, (x) => updateToast(id, { progress: x }), signal);
    signal.throwIfAborted();
    const k = 2 ** (0.5 - o.sensitivity);
    const cutsOf = (minScene: number) => sceneCuts(times, scores, { detector: o.detector, adaptiveThreshold: 3 * k * k, threshold: 27 * k, minContentVal: 15 * k, minScene }).filter((t) => t > 0 && t < asset.duration);
    const cuts = cutsOf(o.minScene);
    const every = cutsOf(0);
    const edges = [0, ...cuts, asset.duration];
    const shots = edges.slice(0, -1).map((s, i) => {
      const hits = impacts(times, scores, s, edges[i + 1]);
      const quick = every.filter((t) => t > s && t < edges[i + 1]).map((t) => +t.toFixed(3));
      return { start: +s.toFixed(3), end: +edges[i + 1].toFixed(3), ...(hits.length ? { impacts: hits } : {}), ...(quick.length ? { cuts: quick } : {}) };
    });
    keepShotList(asset, how, { shots, every: every.map((t) => +t.toFixed(6)) });
    return shots;
  } finally {
    dismiss(id);
  }
}

/** What decides where a file's cuts are: not what Split scenes does at them. */
const cutSettings = () => {
  const { detector, sensitivity, minScene } = state.settings.scenes;
  return { detector, sensitivity, minScene };
};

/** Where a file's shots change, if its shots have been listed (assetShots). */
export const knownCuts = (asset: Asset): number[] | undefined => shotListOf(asset, cutSettings())?.shots.slice(1).map((s) => s.start);

/** The cuts of every listed file a project uses, by media id. */
export const sourceCuts = (p: Project): Record<Id, SourceCut[]> =>
  Object.fromEntries(p.assets.flatMap((a) => {
    const every = shotListOf(a, cutSettings())?.every, sure = new Set(knownCuts(a));
    return every ? [[a.id, every.map((at) => (sure.has(+at.toFixed(3)) ? { at } : { at, quick: true }))]] : [];
  }));

export interface BeatAnalysis {
  /** Source seconds. */
  beats: number[];
  bpm: number;
}

/** Beats inside a clip's source window, in source seconds. */
export async function analyzeBeats(clipId?: Id, _opts: Partial<BeatSettings> = {}): Promise<BeatAnalysis> {
  const { clip, asset } = resolve("beats", clipId);
  return job("beats", clip, `Finding beats in ${asset.name}`, async (progress, signal) => {
    const [from, to] = windowOf(clip);
    const pcm = await decodeMono(asset, from, to, BEAT_RATE, progress, signal);
    const res = detectBeats(pcm, BEAT_RATE);
    return { bpm: res.bpm, beats: res.beats.map((t) => +(t + from).toFixed(4)) };
  });
}

// ---- analysis, then one edit ------------------------------------------------------------

/** The clip again after analysis: the user may have edited meanwhile. */
function stillThere(clipId: Id): MediaClip {
  const c = ops.findClip(store.get().project, clipId)?.clip;
  if (!c || (c.type !== "video" && c.type !== "audio")) {
    const msg = "The clip was removed while it was being analyzed";
    toast(msg, "error");
    throw new Error(msg);
  }
  return c;
}

export interface SilenceEdit extends SilenceAnalysis {
  removed: number;
  /** Seconds the timeline got shorter (or the clip, without ripple). */
  seconds: number;
  /** The filler words cut with the pauses, as transcribed. */
  fillers?: string[];
}

/** Remove a clip's silences, and its filler words when asked, as one
 * undoable edit: both are found in the clip as it is, then cut together. */
export async function removeSilences(clipId?: Id, { fillers = false, ...opts }: Partial<SilenceSettings> & { fillers?: boolean } = {}): Promise<SilenceEdit> {
  const signal = projectWork.capture();
  const id = resolve("silences", clipId).clip.id;
  const quiet = await analyzeSilences(id, opts);
  signal.throwIfAborted();
  const heard = fillers ? await analyzeFillers(id) : null;
  signal.throwIfAborted();
  const res: SilenceAnalysis & { fillers?: string[] } = heard ? { ...quiet, ranges: union([...quiet.ranges, ...heard.ranges]), fillers: heard.words } : quiet;
  const clip = stillThere(id);
  const [from, to] = windowOf(clip);
  if (!res.ranges.length) {
    finish("silences", fillers ? "No silences or filler words found" : "No silences found");
    return { ...res, removed: 0, seconds: 0 };
  }
  if (totalLength(res.ranges) >= to - from - 1e-3) {
    finish("silences", "The whole clip is silent, so nothing was cut");
    return { ...res, removed: 0, seconds: 0 };
  }
  // What the cut will take out, in timeline frames of this clip.
  const fps = store.get().project.fps;
  const spans = framesOfRanges(clip, res.ranges, fps);
  const seconds = +framesToSeconds(spans.reduce((n, [a, b]) => n + b - a, 0), fps).toFixed(2);
  const label = `Remove ${plural(spans.length, fillers ? "pause and filler" : "silence", fillers ? "pauses and fillers" : undefined)}`;
  const before = store.get().project;
  edit(label, (p) => runCommand(p, "cut_ranges", { clip_id: id, ranges: res.ranges, ripple: true }));
  // The pieces stay selected, so the next tool or a preset takes them all.
  const pieces = piecesOf(before, id);
  store.select(pieces);
  finish("silences", `${label.replace("Remove", "Removed")}, ${seconds.toFixed(1)} s shorter`,
    clip.type === "video" && punchInCuts(store.get().project, { ids: pieces }).cuts ? { label: "Punch in on the cuts", run: () => punchIn(pieces) } : undefined);
  return { ...res, removed: spans.length, seconds };
}

/** What a clip became in an edit that cut it up: what is new on its
 * track since `before`, and itself. */
function piecesOf(before: Project, id: Id): Id[] {
  const had = new Set(before.tracks.flatMap((t) => t.clips.map((c) => c.id)));
  const track = ops.findClip(before, id)?.track.id;
  return store.get().project.tracks.filter((t) => t.id === track).flatMap((t) => t.clips.map((c) => c.id)).filter((x) => x === id || !had.has(x));
}

/** Run an edit from a card: a refusal is a toast, in words for a person. */
function attempt(label: string, fn: (p: Project) => Project, sorry: string): boolean {
  try {
    edit(label, fn);
    return true;
  } catch (e) {
    sayRefused(e, sorry);
    return false;
  }
}

/** The pieces the Punch-in cuts card works on: the selected videos when
 * there are several, else the whole main track. */
export function punchScope(): Id[] | undefined {
  const s = store.get();
  const picked = s.project.tracks.flatMap((t) => t.clips).filter((c) => c.type === "video" && s.selection.includes(c.id)).map((c) => c.id);
  return picked.length > 1 ? picked : undefined;
}

/** Every other piece at the jump cuts drawn a little larger
 * (punch_in_cuts), or that taken back. */
export function punchIn(ids = punchScope(), off = false) {
  const { cuts } = punchInCuts(store.get().project, { ids });
  if (attempt(off ? "Remove punch-ins" : "Punch in on the cuts", (p) => runCommand(p, "punch_in_cuts", { ...(ids ? { clip_ids: ids } : {}), ...(off ? { off } : {}) }), "There are no jump cuts to punch in on")) toast(off ? "Punch-ins removed" : `Punched in on ${plural(cuts, "cut")}`);
}

/** What "Cut clips to beat" would cut: the selected clips, else the videos
 * and pictures ticked in Media. */
export function montageSources(): { clips?: Id[]; assets?: Id[] } {
  const s = store.get();
  const clips = shotsOf(s.project, s.selection).map((c) => c.id);
  return clips.length ? { clips } : { assets: s.mediaBrowser.selected.filter((id) => (ops.getAsset(s.project, id)?.kind ?? "audio") !== "audio") };
}

/** Reading the videos' shots takes seconds: a second press meanwhile would
 * lay the montage twice. */
let landing = false;

/** Cut the selection to the marked beats, one clip a shot: every cut on a
 * beat and, set to land the action, each video's impact on one too. */
export async function cutToBeat(from = montageSources()) {
  if (landing) return;
  const { every, cut, land } = state.settings.beats;
  let left = 0, ids: Id[] = [];
  let impacts: Map<Id, number[]> | undefined;
  if (land === "action") {
    const p = store.get().project;
    const media = new Set(from.clips ? shotsOf(p, from.clips).map((c) => c.assetId) : from.assets);
    impacts = new Map();
    landing = true;
    try {
      for (const id of media) if (ops.getAsset(p, id)?.kind === "video") impacts.set(id, (await assetShots(id)).flatMap((s) => s.impacts ?? []));
    } catch (e) {
      return e instanceof DOMException && e.name === "AbortError" ? undefined : void toast(e instanceof Error ? e.message : String(e), "error");
    } finally {
      landing = false;
    }
  }
  if (!attempt("Cut clips to beat", (p) => {
    const m = montage(p, from, Math.max(1, Math.round(cut / every)), impacts);
    [left, ids] = [m.left, m.ids];
    return m.project;
  }, "There are no beats after that point to cut to")) return;
  store.select(ids);
  finish("beats", `Cut ${plural(ids.length, "clip")} to the beat${left ? `; the beats ended before ${left} more${from.clips ? ", kept uncut" : ""}` : ""}`);
}

/** An effect hit on every marked beat under the picture. */
export function hitTheBeats() {
  const { hit } = state.settings.beats;
  if (attempt("Add beat hits", (p) => beatHits(p, hit), "There is no picture under the marked beats yet")) finish("beats", `Added ${HIT_KINDS[hit].label.toLowerCase()} hits on the beat`);
}

/** The angles stacked at the playhead (or picked), top first. */
export const anglesNow = () => anglesAt(store.get().project, store.get().selection, store.get().playhead);

/** Show one angle from the playhead on. */
export function switchAngle(id: Id) {
  const angles = anglesNow(), at = store.get().playhead;
  const name = ops.getAsset(store.get().project, angles.find((c) => c.id === id)?.assetId ?? "")?.name ?? "angle";
  attempt(`Switch to ${name}`, (p) => showAngle(p, angles, id, at), "The other angles do not cover this stretch");
}

export interface FillerAnalysis extends Hearing {
  /** All words heard in this clip, including kept speech. */
  heard: number;
  /** Source seconds. */
  ranges: Range[];
  /** The filler words heard, as transcribed. */
  words: string[];
}

/** The filler words in a clip's speech (Whisper on this machine), as source
 * ranges to cut. */
export async function analyzeFillers(clipId?: Id, opts: Partial<FillerSettings> = {}): Promise<FillerAnalysis> {
  const { clip, asset } = resolve("fillers", clipId);
  return job("fillers", clip, `Listening to ${asset.name}`, async (progress, signal) => {
    const [from, to] = windowOf(clip);
    const hearing = await hearClip(store.get().project, clip, { model: opts.model }, signal,
      (s) => progress(s.progress, s.stage === "downloading" ? "Downloading the speech model" : "Finding filler words"));
    const { words, ...metrics } = hearing;
    const ranges = fillerRanges(words)
      .map((r) => ({ start: Math.max(r.start, from), end: Math.min(r.end, to) }))
      .filter((r) => r.end > r.start);
    return { ...metrics, ranges, heard: words.length, words: words.filter((w) => FILLERS.has(w.text.toLowerCase().replace(/[^a-z]/g, ""))).map((w) => w.text.trim()) };
  });
}

export interface FillerEdit extends FillerAnalysis {
  removed: number;
  /** Seconds the timeline got shorter. */
  seconds: number;
}

/** Cut a clip's filler words, with the hesitation around each, as one
 * undoable edit. */
export async function removeFillers(clipId?: Id, opts: Partial<FillerSettings> = {}): Promise<FillerEdit> {
  const signal = projectWork.capture();
  const id = resolve("fillers", clipId).clip.id;
  const res = await analyzeFillers(id, opts);
  signal.throwIfAborted();
  const clip = stillThere(id);
  if (!res.ranges.length) {
    finish("fillers", "No filler words found");
    return { ...res, removed: 0, seconds: 0 };
  }
  const fps = store.get().project.fps;
  const spans = framesOfRanges(clip, res.ranges, fps);
  const seconds = +framesToSeconds(spans.reduce((n, [a, b]) => n + b - a, 0), fps).toFixed(2);
  const n = res.words.length;
  edit(`Remove ${plural(n, "filler word")}`, (p) => runCommand(p, "cut_ranges", { clip_id: id, ranges: res.ranges, ripple: true }));
  finish("fillers", `Removed ${plural(n, "filler word")}, ${seconds.toFixed(1)} s shorter`);
  return { ...res, removed: n, seconds };
}

export interface SceneEdit extends SceneAnalysis {
  output: "split" | "markers";
}

/** Split a clip at its scene cuts (or mark them) as one undoable edit. */
export async function splitScenes(clipId?: Id, opts: Partial<SceneSettings> = {}): Promise<SceneEdit> {
  const signal = projectWork.capture();
  const id = resolve("scenes", clipId).clip.id;
  const o = { ...DEFAULT_AI_SETTINGS.scenes, ...opts };
  const res = await analyzeScenes(id, o);
  signal.throwIfAborted();
  const clip = stillThere(id);
  if (!res.cuts.length) {
    finish("scenes", "No scene cuts found");
    return { ...res, output: o.output };
  }
  if (o.output === "markers") {
    edit(`Mark ${plural(res.cuts.length, "scene cut")}`, (p) =>
      runCommand(p, "add_markers", { times: timelineTimes(clip, res.cuts), label: "Scene", color: "#8d90f0" }),
    );
    finish("scenes", `Marked ${plural(res.cuts.length, "scene cut")}`);
  } else {
    edit(`Split into ${plural(res.cuts.length + 1, "scene")}`, (p) => runCommand(p, "split_at_times", { clip_id: id, times: res.cuts }));
    finish("scenes", `Split into ${plural(res.cuts.length + 1, "scene")}`);
  }
  return { ...res, output: o.output };
}

export interface BeatEdit {
  /** Beats a minute as the clip plays them; file_bpm, the file's own, when it plays at another speed. */
  bpm: number;
  file_bpm?: number;
  /** Timeline seconds of the beats marked. */
  beats: number[];
  /** Markers added: 0 when the clip's beats were marked already (they are replaced, never doubled). */
  markers: number;
  /** The song's grid was given (set_music_grid), not guessed. */
  grid?: "given";
}

/**
 * Drop a marker on every (Nth) beat of a clip as one undoable edit, from
 * the whole song's reading (analyze_music's, through its given grid when
 * it has one), so a trimmed or moved clip keeps the song's beats. The
 * markers follow the clip and replace its earlier Beat markers.
 */
export async function markBeats(clipId?: Id, opts: Partial<BeatSettings> = {}): Promise<BeatEdit> {
  const every = Math.max(1, opts.every ?? DEFAULT_AI_SETTINGS.beats.every);
  const song = await readSong(clipId, {});
  const fps = store.get().project.fps;
  const mapped = mapMusic(song.m, song.clip, fps, song.from);
  const picked = mapped.beats.filter((_, i) => i % every === 0);
  if (!picked.length) {
    finish("beats", "No beat found");
    return { bpm: mapped.bpm, beats: [], markers: 0 };
  }
  const before = store.get().project;
  edit(`Mark ${plural(picked.length, "beat")}`, (p) => markMusicClip(p, song.clip.id, { beats: song.m.beats.map((t) => t + song.from), downbeats: [], phrases: [], sections: [], drops: [] }, ["beats"], every));
  // Added: a second call replaces the clip's Beat markers, never doubles them.
  const markers = addedMarkerCount(before, store.get().project);
  finish("beats", markers > 0 ? `Marked ${plural(markers, "beat")} · ${Math.round(mapped.bpm)} BPM` : `Every beat is already marked · ${Math.round(mapped.bpm)} BPM`);
  return { bpm: mapped.bpm, ...(mapped.file_bpm !== undefined ? { file_bpm: mapped.file_bpm } : {}), beats: picked, markers, ...(song.asset.musicGrid ? { grid: "given" as const } : {}) };
}

export interface MusicAnalysis extends MappedMusic {
  beats_per_bar: number;
  /** What was read: the music file (its asset), the source seconds
   * analyzed, whether the reading came from the cache, and how the clip
   * plays it (in-point and speed) to put it on the timeline. */
  source: { asset_id: Id; analyzed: [number, number]; whole_file: boolean; cached: boolean; clip_in: number; clip_speed: number | "curve"; reversed?: boolean };
  /** How sure the reading is, 0..1 each (beats.ts MusicStructure). */
  confidence: { tempo: number; bars: number; sections: number; note?: string };
  /** The hints given, as used (source seconds); grid: the file's own given grid (set_music_grid) was read through. */
  given?: { bpm?: number; first_downbeat?: number; cues?: number; grid?: true };
  /** Markers added (analyze_music's markers option). */
  markers: number;
}

/** A file this long or shorter is read whole; a longer one, the clip's own
 * stretch with a minute either side (enough for its bars and parts). */
const WHOLE_FILE_MAX = 600;
const WINDOW_PAD = 60;

/** Readings of music files, by asset, its length and the hints: a second
 * clip of the same score, or a second call, reads nothing again. */
const musicReadings = new ByteLru<string, MusicStructure>(8 * MiB);
trackCache("music_features", musicReadings);

/**
 * A music clip's beat grid and parts (Final Cut's beat grid: song parts,
 * bars, beats), in TIMELINE seconds, for agents to cut to (ADR-096). The
 * whole file is read (once; the reading is kept) and placed through the
 * clip's in-point, speed and position, so a trimmed clip keeps the file's
 * bar phase and drops; `hints` (a cue sheet's tempo, downbeat or parts, in
 * the file's own seconds) replace what would be detected. `markers` also
 * drops markers for the kinds named, as one undoable edit: Beat, Bar,
 * Phrase, each section by name, and Drop (lib/epic.ts MUSIC_MARKERS).
 */
/** A song read whole (once; kept), through the grid its file was given
 * (set_music_grid) and the call's own hints, for a clip of it. Times in
 * `m` are seconds from `from` in the file. */
async function readSong(clipId: Id | undefined, given: StructureHints): Promise<{ m: MusicStructure; clip: MediaClip; asset: Asset; from: number; to: number; whole: boolean; cached: boolean; hints: StructureHints }> {
  const signal = projectWork.capture();
  const { clip: c0, asset } = resolve("beats", clipId);
  const hints = gridHints(asset.musicGrid, given);
  const id = c0.id;
  const [lo, hi] = ops.sourceRange(c0, store.get().project.fps);
  const whole = !(asset.duration > WHOLE_FILE_MAX);
  // ponytail: past ten minutes (a long video's sound) only the clip's stretch and a minute either side is read.
  const [from, to] = whole ? [0, asset.duration] : [Math.max(0, lo - WINDOW_PAD), Math.min(asset.duration, hi + WINDOW_PAD)];
  const key = `${asset.id}|${from}|${to}|${JSON.stringify(hints)}`;
  let m = musicReadings.get(key);
  const cached = !!m;
  if (!m) {
    m = await job("beats", c0, `Reading the music in ${asset.name}`, async (progress, sig) => musicStructure(await decodeMono(asset, from, to, BEAT_RATE, progress, sig), BEAT_RATE, hints));
    signal.throwIfAborted();
    musicReadings.set(key, m, retainedBytes(m));
  }
  signal.throwIfAborted();
  return { m, clip: stillThere(id), asset, from, to, whole, cached, hints };
}

/**
 * The grid a song reads as, in its file's own seconds: one tempo and a
 * bar's first beat fitted to the beats it tracks (beatGrid fitGrid), and
 * its parts. The Audio tab's Detect beat grid keeps it as the song's grid
 * (set_music_grid), drawn on the clip for a person to correct (ADR-119).
 * `unsure` says, in a person's words, what the reading is unsure of
 * (confidenceNote's thresholds).
 */
export async function readMusicGrid(clipId: Id): Promise<{ grid: MusicGrid; unsure: string[] }> {
  const { m, from, to } = await readSong(clipId, {});
  const at = (ts: number[]) => ts.map((t) => t + from);
  // One grid holds one tempo: the longest stretch's, where the song has more.
  const main = m.tempo_changes && mainTempo(m.tempo_changes, to - from);
  const within = (ts: number[]) => (main ? ts.filter((t) => t >= main.from && t < main.to) : ts);
  const line = fitGrid(at(within(m.beats)), at(within(m.downbeats)), m.bpm);
  const sections = m.sections.map((s) => ({ at: +(s.start + from).toFixed(4), label: s.label }));
  const c = m.confidence;
  const unsure = [
    ...(main ? [`the tempo changes (${tempoWords(m.tempo_changes!.map((p) => ({ ...p, at: p.at + from })))}) and a grid holds one, so it fits only the ${Math.round(main.bpm)} BPM stretch (mark the beats to follow them all)`] : []),
    ...(c.tempo < 0.5 ? ["the tempo is uncertain (tap along to set it)"] : []),
    ...(c.bars < 0.4 ? ["the bar lines are a guess (set the downbeat on a kick you hear)"] : []),
    ...(c.sections < 0.6 ? ["the parts are faint (add or remove them at the playhead)"] : []),
  ];
  finish("beats", `${line.bpm} BPM${sections.length > 1 ? ` · ${plural(sections.length, "part")}` : ""}`);
  return { grid: { ...line, ...(sections.length > 1 ? { sections } : {}) }, unsure };
}

export async function analyzeMusic(clipId?: Id, opts: { markers?: MusicMarkerKind[]; bpm?: number; first_downbeat?: number; cues?: unknown } = {}): Promise<MusicAnalysis> {
  const { m, clip, asset, from, to, whole, cached, hints } = await readSong(clipId, readMusicHints(opts));
  const fps = store.get().project.fps;
  const mapped = mapMusic(m, clip, fps, from);
  const note = confidenceNote(m.confidence, hints, mapped.tempo_changes);
  const out: MusicAnalysis = {
    ...mapped,
    beats_per_bar: BEATS_PER_BAR,
    source: { asset_id: asset.id, analyzed: [+from.toFixed(3), +to.toFixed(3)], whole_file: whole, cached, clip_in: +clip.in.toFixed(3), clip_speed: clip.speedCurve ? "curve" : clip.speed, ...(clip.reverse ? { reversed: true } : {}) },
    confidence: { ...m.confidence, ...(note ? { note } : {}) },
    ...(Object.keys(hints).length ? { given: { ...(hints.bpm !== undefined ? { bpm: hints.bpm } : {}), ...(hints.firstDownbeat !== undefined ? { first_downbeat: hints.firstDownbeat } : {}), ...(hints.cues ? { cues: hints.cues.length } : {}), ...(asset.musicGrid ? { grid: true as const } : {}) } } : {}),
    markers: 0,
  };
  const kinds = [...new Set(opts.markers ?? [])].filter((k) => k in MUSIC_MARKERS);
  if (kinds.length) {
    // Following the clip, replacing its earlier markers of these kinds (a
    // second reading never doubles the first).
    const at = (ts: number[]) => ts.map((t) => t + from);
    const before = store.get().project;
    edit(`Mark the music`, (p) => markMusicClip(p, clip.id, { beats: at(m.beats), downbeats: at(m.downbeats), phrases: at(m.phrases), sections: m.sections.map((x) => ({ start: x.start + from, label: x.label })), drops: at(m.drops) }, kinds));
    out.markers = addedMarkerCount(before, store.get().project);
  }
  finish("beats", `${Math.round(out.bpm)} BPM · ${plural(out.sections.length, "section")}${out.drop !== null ? ` · drop at ${out.drop.toFixed(2)} s` : ""}`);
  return out;
}

/** Source seconds inside `clip` to timeline seconds, dropping any outside it. */
function timelineTimes(clip: MediaClip, times: number[]): number[] {
  const fps = store.get().project.fps;
  return times
    .map((t) => frameOfSource(clip, t, fps))
    .filter((f) => f >= clip.start && f < clip.start + clip.duration)
    .map((f) => +framesToSeconds(f, fps).toFixed(6));
}

// ---- loudness --------------------------------------------------------------------

export interface LoudnessResult extends Normalization {
  clipId: Id;
  /** Measured integrated loudness of the processed clip at unit gain, LUFS. */
  lufs: number;
}

/**
 * Bring every selected clip with sound (or `clipIds`) to the target
 * loudness by setting its volume, as one undoable edit (CapCut's
 * "Normalize loudness", measured per ITU-R BS.1770).
 */
export async function normalizeLoudness(clipIds?: Id[], opts: Partial<LoudnessSettings> & { spec?: string } = {}): Promise<LoudnessResult[]> {
  const scope = projectWork.capture();
  // A delivery spec names the target and the true-peak ceiling (ADR-061).
  const spec = opts.spec === undefined ? undefined : LOUDNESS_SPECS[opts.spec as SpecId];
  if (opts.spec !== undefined && !spec) throw new Error(`Unknown spec ${opts.spec}: use ${SPEC_IDS.join(", ")}`);
  const target = spec?.target ?? opts.target ?? DEFAULT_AI_SETTINGS.loudness.target;
  const ceilingDb = spec?.maxTruePeak ?? ceilingFor(target);
  const ids = clipIds ?? store.get().selection;
  const targets = ids.map((id) => targetFor("loudness", id)).filter((t): t is Target => typeof t !== "string");
  if (!targets.length) throw new Error(ids.length ? String(targetFor("loudness", ids[0])) : `Select ${NEEDS.loudness} on the timeline`);
  const label = targets.length === 1 ? `Measuring the loudness of ${targets[0].asset.name}` : `Measuring the loudness of ${plural(targets.length, "clip")}`;
  const before = store.get().project;
  const measured = await job("loudness", targets[0].clip, label, async (progress, signal) => {
    const out: { clipId: Id; lufs: number; peak: number; truePeak: number }[] = [];
    for (const [i, { clip }] of targets.entries()) {
      const sec = (f: number) => framesToSeconds(f, before.fps);
      const tail = "volume" in clip ? Math.min(12, fxTail(clip)) : 0;
      const r = await measureMix(normalizationMix(before, clip.id), sec(clip.start), sec(clip.start + clip.duration) + tail, { signal, onProgress: (x) => progress((i + x) / targets.length) });
      out.push({ clipId: clip.id, lufs: r.integrated, peak: r.samplePeak, truePeak: r.truePeak });
    }
    return out;
  });
  scope.throwIfAborted();
  if (store.get().project !== before) throw new Error("The project changed while measuring; normalize loudness again.");
  const results = measured.map((m) => ({ clipId: m.clipId, lufs: +m.lufs.toFixed(2), ...normalizeGain(m.lufs, target, m.truePeak, { ceilingDb }) }));
  const live = results.filter((r) => Number.isFinite(r.lufs) && ops.findClip(store.get().project, r.clipId));
  if (!live.length) {
    finish("loudness", "Only silence, so nothing changed");
    return results;
  }
  edit(live.length === 1 ? "Normalize loudness" : `Normalize loudness of ${plural(live.length, "clip")}`, (p) =>
    // A ducked song's keys scale to the level (ADR-110): its volume under them is never heard.
    live.reduce((q, r) => ops.setLevel(q, r.clipId, r.gain), p),
  );
  const held = live.filter((r) => r.limitedBy).length;
  const one = live.length === 1 ? ` from ${live[0].lufs.toFixed(1)}` : "";
  finish("loudness", `${plural(live.length, "clip")} set to ${target} LUFS${one}${held ? ` · ${held} held back to avoid clipping` : ""}`);
  return results;
}

/**
 * set_audio_filter with keep_loudness (ADR-114): the filter as asked, each
 * clip measured alone as it plays (its compressor, volume and room in)
 * before and with the filter, and the difference made up after the filter
 * (its makeup), as one undo step. The second film test's radio band-pass
 * (highpass 380, lowpass 3400) took 3-3.6 LU off three voice lines, which
 * then sat under the rest. Answers a note per clip.
 */
export async function keepFilterLoudness(args: Record<string, unknown>): Promise<string[]> {
  const scope = projectWork.capture();
  const { keep_loudness: _, ...asked } = args;
  if (asked.off === true) throw new Error("keep_loudness keeps a filter's loudness; off removes the filter and its makeup");
  if (asked.sweep !== undefined) throw new Error("keep_loudness holds a fixed filter's loudness, and a sweep changes it as it moves: give makeup in dB instead");
  if (asked.makeup !== undefined) throw new Error("Give keep_loudness (measured) or makeup (dB), not both");
  const before = store.document();
  const ids = (asked.clip_ids as Id[] | undefined) ?? [];
  // The filter as asked with nothing made up: what it takes out.
  const after = runCommand(before, "set_audio_filter", { ...asked, makeup: 0 });
  const path = `${String(asked.type)}.cutoff`;
  const alone = (p: Project, id: Id): Project => ({ ...p, tracks: p.tracks.map((t) => ({ ...t, muted: false, solo: false, clips: t.clips.filter((c) => c.id === id) })) });
  const sec = (f: number) => framesToSeconds(f, before.fps);
  const made: Record<Id, number> = {};
  const notes: string[] = [];
  for (const id of ids) {
    const c = ops.findClip(after, id)?.clip;
    if (!c) continue;
    if (c.keyframes?.[path]?.length) throw new Error(`${id}'s cutoff has keyframes (a sweep), so its loudness changes as it moves: give makeup in dB instead`);
    // Its own span and a little after, for the room's tail.
    const [t0, t1] = [sec(c.start), sec(c.start + c.duration) + 0.5];
    const was = (await measureMix(alone(before, id), t0, t1, { signal: scope })).integrated;
    const now = (await measureMix(alone(after, id), t0, t1, { signal: scope })).integrated;
    if (!Number.isFinite(was) || !Number.isFinite(now)) {
      notes.push(`${id} plays no sound to measure here (silent, muted or inside a compound clip), so nothing was made up.`);
      continue;
    }
    made[id] = +Math.max(-24, Math.min(24, was - now)).toFixed(1) || 0;
    const lost = +(was - now).toFixed(1) || 0;
    notes.push(`${id}: the filter ${lost >= 0 ? `takes ${lost} LU out` : `adds ${-lost} LU`} (${was.toFixed(1)} LUFS before, ${now.toFixed(1)} with it); makeup ${made[id]} dB after the filter keeps it as loud.`);
  }
  scope.throwIfAborted();
  if (store.document() !== before) throw new Error("The project changed while measuring; set the filter again.");
  edit(`${asked.type === "lowpass" ? "Low-pass" : "High-pass"} filter, loudness kept`, (p) => ids.reduce((q, id) => runCommand(q, "set_audio_filter", { ...asked, clip_ids: [id], makeup: made[id] ?? 0 }), p));
  return notes;
}

// ---- ducking ---------------------------------------------------------------------

export interface DuckEdit {
  note?: string;
  /** Clips listened to for speech. */
  voices: number;
  /** Stretches of speech the music dips under. */
  dips: number;
  keys: number;
  /** The dip's depth; with min_line_lu, the least (each line's own is in balance.per_line.each). */
  depth_db?: number;
  /** The music clips dipped, when a whole track was (track_id). */
  clips?: Id[];
  balance?: DuckBalance;
  /** Pauses between lines the music stays down through (shorter than
   * min_gap, holding no open_at moment), timeline seconds. */
  held?: [number, number][];
  /** Each open_at moment: where the music is up around it, or the line it
   * falls inside (the music stays down under a voice). */
  open?: { at: number; label?: string; up?: [number, number]; inside_line?: [number, number]; plays?: false }[];
  /** Volume keys made by hand (not by the duck before): kept outside the
   * lines, replaced under them; timeline seconds. */
  hand_keys?: { kept: number[]; replaced: number[] };
  /** One clip of a track that plays more: track_id ducks them all; a drop
   * the music stays down through. */
  notes?: string[];
}


/** What the music sits under the voice, measured once the dips are set,
 * in the windows lib/analysis/balance.ts names (ADR-096). */
export interface DuckBalance {
  /** Which window the numbers at this level are: speech. */
  window: "speech";
  means: string;
  start: number;
  end: number;
  /** Stretches of speech, and their seconds together. */
  stretches: number;
  seconds: number;
  dialog_lufs: number | null;
  music_lufs: number | null;
  voice_above_music_lu: number | null;
  /** voice_above_music_lu's target, when one was given. */
  target_lu?: number;
  /** Every target given was met (within 0.5 LU over speech; every line between its minimum and its ceiling). */
  met?: boolean;
  per_line: (NonNullable<ReturnType<typeof marginSummary>> | { lines: 0 }) & {
    window: "line";
    means: string;
    min_target_lu?: number;
    /** The most a line sits over the music: max_line_lu, or its default (lineCeiling). */
    max_target_lu?: number;
    met?: boolean;
    /** Each line, its margin and its own dip. */
    each?: (LineBalance & { depth_db: number })[];
  };
}

/** duck_under_speech's arguments. */
export interface DuckRequest extends Partial<DuckSettings> {
  voice_above_music_lu?: number;
  min_line_lu?: number;
  max_line_lu?: number;
  /** Duck every clip with sound on this track, as one music bed. */
  track_id?: Id;
  /** Moments the music comes up at (a drop): timeline seconds, or marker
   * labels ("Drop" is every marker so labeled). */
  open_at?: (number | string)[];
  /** Seconds a pause must last for the music to come up (default 1.1). */
  min_gap?: number;
  /** Seconds the music takes to come back up after a line (default 0.4). */
  release?: number;
  /** The undo step's name (a retake dips the music again under its own). */
  label?: string;
}

/** Clips with sound that play under any of `music` (not one of them,
 * through compound clips too: lib/analysis/duck voicesUnder), the
 * built-in sound effects left out. */
function voicesUnder(music: MediaClip[]): (Target & Omit<VoiceUnder, "clip">)[] {
  const p = store.get().project;
  return voicesUnderMusic(p, music, (id) => ops.getAsset(p, id)?.hasAudio ?? false).flatMap((v) => {
    const asset = ops.getAsset(p, v.clip.assetId);
    return asset?.hasAudio && !SFX_FILES.has(asset.name) ? [{ ...v, asset }] : [];
  });
}

/** The built-in sound effects' file names (state/sfx.ts names them by label). */
const SFX_FILES = new Set(Object.values(SFX).map((s) => `${s.label}.wav`));

/** The music to duck: one clip, or every clip with sound on a track. */
function duckTargets(clipId: Id | undefined, trackId: Id | undefined): Target[] {
  if (!trackId) return [resolve("ducking", clipId)];
  if (clipId) throw new Error("Give clip_id (one music clip) or track_id (every clip on a music track), not both.");
  const t = store.get().project.tracks.find((x) => x.id === trackId);
  if (!t) throw new Error(`No track with id ${trackId}: describe_project lists the tracks`);
  if (t.locked) throw new Error(`Track ${t.name} is locked`);
  const out = t.clips.filter((c) => (c.type === "audio" || c.type === "video") && !c.disabled && !c.muted).map((c) => targetFor("ducking", c.id)).filter((x): x is Target => typeof x !== "string");
  if (!out.length) throw new Error(`Track ${t.name} has no clip with sound to duck`);
  return out;
}

/**
 * Dip music under the speech of every other clip with sound that plays
 * with it, as volume keyframes the user can adjust (one undo step;
 * existing volume keyframes are replaced): one clip, or every clip of a
 * track as one bed (a song cut into pieces), a line across a cut dipping
 * on both sides. Speech is wherever the silence detector finds no
 * silence; a line is one clip's speech, its pauses under a second
 * bridged. voice_above_music_lu aims the voice that far over the music
 * while it speaks (all lines together); min_line_lu holds every line to
 * at least that margin and max_line_lu (default lineCeiling) to at most,
 * each line dipping as deep as it needs and no deeper (ADR-104). All are
 * measured on the rendered stems and met by measuring again (ADR-096).
 * Each clip keeps how it was ducked (`duck`), so a voice line that
 * changes later can dip it again the same way.
 * ponytail: every other audible clip counts as speech, music included; a
 * speech/music classifier is the upgrade if mixed beds duck wrongly.
 */
export async function duckUnderSpeech(clipId?: Id, opts: DuckRequest = {}): Promise<DuckEdit> {
  const scope = projectWork.capture();
  const targets = duckTargets(clipId || undefined, opts.track_id || undefined);
  let depth = opts.depth ?? DEFAULT_AI_SETTINGS.ducking.depth;
  const target = opts.voice_above_music_lu;
  const minLine = opts.min_line_lu;
  const wrong = duckTargetsError(target, minLine, opts.max_line_lu);
  if (wrong) throw new Error(wrong);
  const measuring = target !== undefined || minLine !== undefined || opts.max_line_lu !== undefined;
  // A line never sits further over the music than this: a quiet passage
  // dips less instead of being emptied (ADR-104).
  const maxLine = measuring ? (opts.max_line_lu ?? lineCeiling(target, minLine)) : undefined;
  const original = store.get().project;
  const fps = store.get().project.fps;
  let voices = voicesUnder(targets.map((t) => t.clip));
  if (measuring) {
    const dialogIds = new Set(original.tracks.filter(t => isDialog(t, original)).flatMap(t => t.clips.map(c => c.id)));
    if (dialogIds.size) voices = voices.filter(v => dialogIds.has(v.clip.id));
  }
  if (!voices.length) {
    const msg = "No other clip with sound plays under it";
    toast(msg, "error");
    throw new Error(msg);
  }
  const named = targets.length > 1 ? `${targets.length} music clips` : targets[0].asset.name;
  // Each voice clip's speech, timeline frames.
  const perClip = await job("ducking", targets[0].clip, `Finding speech under ${named}`, async (progress, signal) => {
    const out: [number, number][][] = [];
    for (const [i, v] of voices.entries()) {
      const [from, to] = windowOf(v.clip);
      const pcm = await decodeMono(v.asset, from, to, SILENCE_RATE, (x) => progress((i + x) / voices.length), signal);
      const speech: Range[] = [];
      let at = 0;
      for (const r of findSilences(pcm, SILENCE_RATE).ranges) {
        if (r.start > at) speech.push({ start: from + at, end: from + r.start });
        at = r.end;
      }
      if (at < to - from) speech.push({ start: from + at, end: to });
      // Inside a compound clip, only where the compound clip plays it.
      out.push(framesOfRanges(v.clip, speech, fps).map(([a, b]): [number, number] => [Math.max(a, v.span[0]), Math.min(b, v.span[1])]).filter(([a, b]) => b > a));
    }
    return out;
  });
  scope.throwIfAborted();
  const cs = targets.map((t) => stillThere(t.clip.id));
  const ids = cs.map((c) => c.id);
  const frames = (s: number) => secondsToFrames(s, fps);
  const lo = Math.min(...cs.map((c) => c.start)), hi = Math.max(...cs.map((c) => c.start + c.duration));
  const under = (s: [number, number]) => cs.some((c) => s[0] < c.start + c.duration && s[1] > c.start);
  const inside = (s: [number, number]) => [Math.max(lo, s[0]), Math.min(hi, s[1])] as [number, number];
  // The lines: each clip's speech under the music, pauses under a second bridged.
  const lines = perClip.flatMap((spans) => speechWindows(spans.filter(under).map(inside).filter(([a, b]) => b > a), frames(1))).sort((x, y) => x[0] - y[0]);
  // The moments the music comes up at: seconds, or every marker so labeled.
  const opens = openMoments(original, opts.open_at);
  const shape = { attack: frames(DUCK_ATTACK), release: Math.max(1, frames(opts.release ?? DUCK_RELEASE)), gap: frames(opts.min_gap ?? DUCK_MIN_GAP), open: opens.map((m) => m.frame) };
  const beds = cs.map((c) => ({ id: c.id, start: c.start, end: c.start + c.duration, base: c.volume }));
  // One plan over the whole bed, a dip a line (each line its own depth).
  const planAt = (db: number, lineDb?: number[]) => trackDuckKeys(lines, beds, { depthDb: db, ...shape }, lineDb);
  const keysAt = (db: number, lineDb?: number[]) => planAt(db, lineDb).keys;
  let keys = keysAt(depth);
  let balance: DuckBalance | undefined;
  // Keys made by hand outside the lines stay (ADR-114): the duck's own
  // from before are replaced, and the level is the duck's under a line.
  const merged = (p: typeof original, ks: typeof keys) =>
    new Map([...ks].flatMap(([id, list]) => {
      const c = ops.findClip(p, id)?.clip as MediaClip | undefined;
      return c ? [[id, { c, ...mergeKeys(c.keyframes?.volume, duckWrote(c, fps), list, lines.map(([a, b]): [number, number] => [a - c.start, b - c.start])) }] as const] : [];
    }));
  const withKeys = (p: typeof original, ks: typeof keys) => {
    for (const [id, m] of merged(p, ks))
      p = ops.updateClip(p, id, (x) => {
        const { volume: _, ...rest } = x.keyframes ?? {};
        return { ...x, keyframes: m.keys.length ? { ...rest, volume: m.keys } : rest } as Clip;
      });
    return p;
  };
  if (measuring && !lines.length) {
    finish("ducking", "No speech found under it");
    return { voices: voices.length, dips: 0, keys: 0 };
  }
  let lineDb: number[] | undefined;
  if (measuring) {
    // One render of each stem over the lines serves every window inside it.
    const sec = (f: number) => framesToSeconds(f, fps);
    const t0 = sec(lines[0][0]), t1 = sec(Math.max(...lines.map((l) => l[1])));
    const win = lines.map(([a, b]) => [sec(a), sec(b)] as [number, number]);
    const stem = (p: typeof original, keep: string[]) => ({ ...p, tracks: p.tracks.map(t => ({ ...t, clips: t.clips.filter(x => keep.includes(x.id)) })) });
    const render = async (p: typeof original) => (await measureMix(p, t0, t1, { signal: scope })).steps;
    const voice = await render(stem(original, voices.map(v => v.top)));
    // Each line from its first word to its last: the voice's own steps say where.
    const said = win.map(([a, b]): [number, number] => activeSpan(voice, t0, a, b) ?? [a, b]);
    // Two voices at once count once.
    const speaking = speechWindows(said, 0.001);
    const speechLufs = (steps: number[]) => windowLoudness(steps, t0, speaking);
    const dialogLufs = speechLufs(voice);
    const flat = await render(stem(withKeys(original, keysAt(0)), ids));
    if (target !== undefined) {
      // Measure only while someone speaks. One window from the first word to
      // the last took in the bed between lines too, where the dip releases,
      // and the target then pushed every line's dip to its 40 dB limit.
      depth = +duckDepth(dialogLufs, speechLufs(flat), target).toFixed(1);
    } else if (opts.depth === undefined && minLine !== undefined) depth = 0;
    // Render the actual keyed bed: fades, gaps and effect tails can keep
    // the achieved attenuation from matching the requested depth.
    let bed = flat;
    keys = keysAt(depth);
    for (let attempt = 0; attempt < 4 && (target !== undefined || depth > 0); attempt++) {
      keys = keysAt(depth);
      bed = await render(stem(withKeys(original, keys), ids));
      if (target === undefined) break;
      const difference = loudnessDifference(dialogLufs, speechLufs(bed));
      if (difference === null) throw new Error("Cannot measure voice balance in this window.");
      if (Math.abs(target - difference) <= 0.5) break;
      const next = +Math.max(0, Math.min(40, depth + target - difference)).toFixed(1);
      if (next === depth || attempt === 3) break;
      depth = next;
    }
    // Every line between its minimum and its ceiling: a line short of the
    // minimum dips deeper, one past the ceiling (a quiet passage) less.
    let each = lineBalances(voice, bed, t0, said);
    // The lines between their minimum and ceiling, and together on the
    // speech target: a line held under the ceiling lifts the rest (ADR-107).
    const fit = (ds: number[]) => aimDepths(ds, each.map((l) => l.voice_above_music_lu), { target, speech: target === undefined ? null : loudnessDifference(dialogLufs, speechLufs(bed)), min: minLine, max: maxLine, floor: depth });
    lineDb = fit(said.map(() => depth));
    for (let attempt = 0; attempt < 4 && lineDb.some((d) => d !== depth); attempt++) {
      keys = keysAt(depth, lineDb);
      bed = await render(stem(withKeys(original, keys), ids));
      each = lineBalances(voice, bed, t0, said);
      const next = fit(lineDb);
      // The keys kept are the ones just measured.
      if (next.every((d, i) => d === lineDb![i]) || attempt === 3) break;
      lineDb = next;
    }
    scope.throwIfAborted();
    if (store.get().project !== original) throw new Error("The project changed while measuring; run duck_under_speech again.");
    const music = speechLufs(bed);
    const difference = loudnessDifference(dialogLufs, music);
    const r1 = (x: number | null) => (x === null || !Number.isFinite(x) ? null : +x.toFixed(1));
    // Feasibility does not change whether the measured ceiling was met.
    const lineMet = lineMarginsMet(each.map(l => l.voice_above_music_lu), minLine, maxLine);
    const speechMet = target === undefined || difference === null ? undefined : Math.abs(target - difference) <= 0.5;
    balance = {
      window: "speech",
      means: BALANCE_WINDOWS.speech,
      start: +t0.toFixed(3),
      end: +t1.toFixed(3),
      stretches: speaking.length,
      seconds: +speaking.reduce((n, [a, b]) => n + b - a, 0).toFixed(1),
      dialog_lufs: r1(dialogLufs),
      music_lufs: r1(music),
      voice_above_music_lu: r1(difference),
      ...(target !== undefined ? { target_lu: target } : {}),
      met: speechMet !== false && lineMet,
      per_line: {
        window: "line",
        means: BALANCE_WINDOWS.line,
        ...(marginSummary(each) ?? { lines: 0 }),
        ...(minLine !== undefined ? { min_target_lu: minLine } : {}),
        ...(maxLine !== undefined ? { max_target_lu: maxLine } : {}),
        met: lineMet,
        each: each.map((l, i) => ({ ...l, depth_db: lineDb?.[i] ?? depth })),
      },
    };
  }
  const plan = planAt(depth, lineDb).plan;
  const dips = plan.dips;
  if (!dips && !measuring) {
    finish("ducking", "No speech found under it");
    return { voices: voices.length, dips: 0, keys: 0 };
  }
  // How it was asked, kept with each clip: a voice line that changes later
  // dips it again the same way (ADR-104).
  const record: Omit<DuckRecord, "keys"> = {
    ...(target !== undefined ? { voiceAboveMusicLu: target } : {}),
    ...(minLine !== undefined ? { minLineLu: minLine } : {}),
    ...(opts.max_line_lu !== undefined ? { maxLineLu: opts.max_line_lu } : {}),
    ...(opts.depth !== undefined ? { depth: opts.depth } : {}),
    ...(opts.open_at?.length ? { openAt: opts.open_at } : {}),
    ...(opts.min_gap !== undefined ? { minGap: opts.min_gap } : {}),
    ...(opts.release !== undefined ? { release: opts.release } : {}),
    ...(opts.track_id ? { track: true } : {}),
  };
  const now = store.get().project;
  const done = merged(now, keys);
  // Each clip keeps the keys it wrote, so the next duck knows the hand's.
  edit(opts.label ?? "Duck under speech", (p) => ids.reduce((q, id) => ops.updateClip(q, id, (x) => ({ ...x, duck: { ...record, held: plan.held.flatMap(([a, b]): [number, number][] => {
      const lo = Math.max(a, x.start), hi = Math.min(b, x.start + x.duration);
      if (hi <= lo) return [];
      return [[ops.sourceTimeAt(x as MediaClip, lo, fps), ops.sourceTimeAt(x as MediaClip, hi, fps)]];
    }), ...duckMark(x), written: writtenKeys(x as MediaClip, done.get(id)?.ours ?? [], fps) } }) as Clip), withKeys(p, keys)));
  const all = [...done.values()];
  const sec = (f: number) => +framesToSeconds(f, fps).toFixed(3);
  const handKept = all.flatMap((m) => m.kept.map((k) => sec(m.c.start + k.f))), handReplaced = all.flatMap((m) => m.replaced.map((k) => sec(m.c.start + k.f)));
  // What the gaps did: the pauses held down, each moment asked to open,
  // and a drop the music stays down through though it falls between lines.
  const held = plan.held.map(([a, b]): [number, number] => [sec(a), sec(b)]);
  const open = plan.open.map((o): NonNullable<DuckEdit["open"]>[number] => {
    const m = opens.find((x) => x.frame === o.at);
    return { at: sec(o.at), ...(m?.label ? { label: m.label } : {}), ...(o.up ? { up: [sec(o.up[0]), sec(o.up[1])] } : o.line ? { inside_line: [sec(o.line[0]), sec(o.line[1])] } : { plays: false }) };
  });
  const notes: string[] = [];
  if (balance?.per_line.met === false && balance.per_line.each?.some(l => l.voice_above_music_lu !== null && maxLine !== undefined && l.voice_above_music_lu > maxLine + 0.05 && l.depth_db === 0)) notes.push("The per-line ceiling is not met: music in at least one line is already too quiet at its base volume, and ducking never raises it above that volume. Adjust the bed's base level or relax max_line_lu, then measure again.");
  const unmet = balance && unmetNote(balance);
  if (unmet) notes.push(unmet);
  const drops = now.markers.filter((m) => /^drop/i.test(m.label) && plan.held.some(([a, b]) => m.frame >= a && m.frame < b) && !opens.some((x) => x.frame === m.frame));
  if (drops.length)
    notes.push(`The music stays down through ${plural(held.length, "pause")} between lines shorter than min_gap (${opts.min_gap ?? DUCK_MIN_GAP} s, so it does not pump; held lists them), and ${drops.map((m) => `the ${m.label} at ${sec(m.frame)} s`).join(" and ")} ${drops.length === 1 ? "falls in one and plays" : "fall in them and play"} ducked: open_at ["${drops[0].label}"] brings the music up there.`);
  for (const o of open) if (o.inside_line) notes.push(`${o.label ? `The ${o.label}` : "The moment"} at ${o.at} s falls inside a line (${o.inside_line[0]}-${o.inside_line[1]} s), so the music stays down under the voice there: move the line off it to let it play.`);
  // A drop or the final hit inside a line plays ducked: said, with the move that frees it (ADR-121).
  const moments = [
    ...cs.flatMap((c, i) => cueMoments(targets[i].asset.musicGrid, (t) => sourceToTimeline(c as MediaClip, fps).frame(t))),
    ...now.markers.filter((m) => /^drop/i.test(m.label)).map((m) => ({ frame: m.frame, label: `the ${m.label}` })),
  ];
  for (const { moment, line } of cuesUnderLines(moments, lines, frames(DUCK_ATTACK), opens.map((x) => x.frame))) {
    const v = voices.find((x) => moment.frame >= x.span[0] - frames(DUCK_ATTACK) && moment.frame < x.span[1]);
    const at = sec(moment.frame);
    notes.push(`${moment.label[0].toUpperCase()}${moment.label.slice(1)} at ${at} s falls inside a line (${sec(lines[line][0])}-${sec(lines[line][1])} s${v ? `, ${v.top}` : ""}) and plays ${lineDb?.[line] ?? depth} dB down under it. To let it be heard, move the music rather than the talk when the talk is cut to picture: fit_music (or generate_music again) so the hit lands after the line ends at ${sec(lines[line][1])} s; or move_clip the line to start at ${+(at + 0.5).toFixed(2)} s or later. Then duck again with open_at [${at}].`);
  }
  for (const o of open) if (o.up && o.up[1] - o.up[0] < 0.2) notes.push(`The music is up for only ${+(o.up[1] - o.up[0]).toFixed(2)} s around ${o.at} s (the lines either side are close): move a line to give it room.`);
  if (handReplaced.length) notes.push(`Volume keys made by hand under a line were replaced (${handReplaced.join(", ")} s): the duck sets the level a voice is heard over.`);
  const deepest = lineDb ? Math.max(depth, ...lineDb) : depth;
  const least = lineDb ? Math.min(depth, ...lineDb) : depth;
  finish("ducking", deepest > least ? `Lowered ${least}-${deepest} dB under ${plural(lines.length, "line")}` : `Lowered ${depth} dB under ${plural(dips, "stretch", "stretches")} of speech`);
  // A song cut into pieces was ducked a piece at a time (film test 3.14).
  const home = opts.track_id ? undefined : ops.findClip(store.get().project, ids[0])?.track;
  const more = home ? home.clips.filter((x) => x.id !== ids[0] && (x.type === "audio" || x.type === "video")).length : 0;
  if (home && more) notes.unshift(`Only ${ids[0]} was ducked; its track ${home.id} plays ${more} more ${more === 1 ? "clip" : "clips"}: duck_under_speech track_id ${home.id} ducks them all as one bed.`);
  const note = quietVoiceNote(balance?.dialog_lufs, deepest, voices.map((v) => v.clip.id));
  return {
    voices: voices.length,
    dips,
    keys: all.reduce((n, m) => n + m.keys.length, 0),
    depth_db: depth,
    ...(note ? { note } : {}),
    ...(opts.track_id ? { clips: ids } : {}),
    ...(held.length ? { held } : {}),
    ...(open.length ? { open } : {}),
    ...(handKept.length || handReplaced.length ? { hand_keys: { kept: handKept, replaced: handReplaced } } : {}),
    ...(balance ? { balance } : {}),
    ...(notes.length ? { notes } : {}),
  };
}

/** open_at's moments as timeline frames: seconds as given, a label as
 * every marker so labeled (case aside). A label no marker has is refused,
 * with the labels there are. */
function openMoments(p: Project, open: (number | string)[] | undefined): { frame: number; label?: string }[] {
  return (open ?? []).flatMap((x) => {
    if (typeof x !== "number" && typeof x !== "string") throw new Error(`open_at takes timeline seconds or marker labels, not ${JSON.stringify(x)}`);
    if (typeof x === "number") {
      if (!(x >= 0)) throw new Error(`open_at ${x}: give timeline seconds (0 or more) or a marker label such as "Drop"`);
      return [{ frame: secondsToFrames(x, p.fps) }];
    }
    const hits = p.markers.filter((m) => m.label.toLowerCase() === String(x).toLowerCase());
    if (!hits.length) {
      const labels = [...new Set(p.markers.map((m) => m.label))];
      throw new Error(`open_at "${x}": no marker is labeled so (${labels.length ? `labels here: ${labels.join(", ")}` : "the project has no markers"}); give timeline seconds, or mark the moment (edit_markers add, or analyze_music markers drop)`);
    }
    return hits.map((m) => ({ frame: m.frame, label: m.label }));
  });
}

export interface DenoiseEdit {
  /** The cleaned sound's new media. */
  assetId: Id;
  /** The clip that now plays it (a video's sound is extracted first). */
  clipId: Id;
  /** What was taken out, and how much of it. */
  removed: DenoiseSettings["remove"];
  strength: number;
  /** Said when hardly any voice was found to keep. */
  note?: string;
}

/** Less of a sound's energy than this in its voice, and nobody speaks: music
 * and ambience measure 0.0005 and less, speech as loud as the noise 0.2. */
const NO_VOICE = 0.003;

/**
 * CapCut's Reduce noise and Isolate voice: clean the clip's sound, down to
 * the voice (src/lib/analysis/voice.ts) or of its steady noise only
 * (denoise.ts there), and play the cleaned copy instead, as one undoable
 * edit. A video's own sound is extracted to an audio clip first, as CapCut
 * does, so the picture keeps its original file. The cleaned copy is a new
 * WAV of exactly the clip's source window, so the clip keeps everything else.
 * What `opts` leaves out is the default, not what the card is set to: an
 * agent cannot see the card.
 */
export async function reduceNoise(clipId?: Id, opts: Partial<DenoiseSettings> = {}): Promise<DenoiseEdit> {
  const scope = projectWork.capture();
  const { clip, asset } = resolve("denoise", clipId);
  const { strength = DEFAULT_AI_SETTINGS.denoise.strength, remove = DEFAULT_AI_SETTINGS.denoise.remove } = opts;
  let note: string | undefined;
  const label = `${remove === "voice" ? "Removing the voice" : "Reducing noise"} in ${asset.name}`;
  const file = await job("denoise", clip, label, async (progress, signal) => {
    const [from, to] = windowOf(clip);
    let parts: BlobPart[];
    if (remove === "steady") {
      // The gate learns the noise from the whole clip, so it needs it whole.
      const { rate, channels } = await decodePcm(asset, from, to, (x) => progress(x * 0.7), signal);
      if (!channels[0]?.length) throw new Error("The clip has no sound to clean");
      progress(0.75);
      parts = [await denoiseWav(channels, rate, strength, signal)];
    } else {
      const done = await voiceWav((active) => pcmBlocks(asset, from, to, 10, (x) => progress(x * 0.95, label), active), remove, strength, (x) => progress(x, `Downloading the voice model (${VOICE_MODEL_SIZE})`), signal);
      parts = done.parts;
      if (remove === "background" && done.share < NO_VOICE) note = `Hardly any voice was found in ${asset.name}, so little of its sound is left. For music and other sounds, undo and set Take out to Hiss, hum.`;
      if (!parts.length) throw new Error("The clip has no sound to clean");
    }
    progress(0.95);
    const did = ` (${remove === "voice" ? "voice removed" : "noise reduced"})`, name = asset.name.replace(/\.[^.]+$/, "");
    return new File(parts, `${name.endsWith(did) ? name : name + did}.wav`, { type: "audio/wav" });
  });
  scope.throwIfAborted();
  const [cleaned] = await adoptAndImport([file], scope);
  scope.throwIfAborted();
  const c = stillThere(clip.id);
  let target = c.id;
  edit("Reduce noise", (p) => {
    if (c.type === "video") {
      const before = new Set(p.tracks.flatMap((t) => t.clips.map((x) => x.id)));
      p = ops.detachAudio(p, c.id);
      const sound = p.tracks.flatMap((t) => t.clips).find((x) => !before.has(x.id));
      if (!sound) throw new Error("The clip was muted while it was being cleaned");
      target = sound.id;
    }
    return ops.updateClip(p, target, (x) => ({ ...x, assetId: cleaned.id, in: 0 }) as Clip);
  });
  finish("denoise", note ?? `${remove === "voice" ? "Removed the voice" : "Reduced noise"} in ${asset.name}`);
  return { assetId: cleaned.id, clipId: target, removed: remove, strength, ...(note ? { note } : {}) };
}

export interface StabilizeEdit {
  frames: number;
  /** The zoom that hides the uncovered edges. */
  zoom: number;
}

/** Where measured frames lie in the source. Phones vary their frame rate: then
 * each frame's own time is kept, or the corrections would go to the frames
 * beside theirs. */
function spaced(times: number[]): { from: number; rate: number; times?: number[] } {
  const rate = (times.length - 1) / (times[times.length - 1] - times[0]);
  return { from: times[0], rate, ...(times.every((t, i) => Math.abs((t - times[0]) * rate - i) < 0.1) ? {} : { times }) };
}

/**
 * CapCut's Stabilize: measure the camera's shake across the clip's source
 * window, then store per-frame corrections (src/lib/analysis/stabilize.ts)
 * that preview and export apply. Level "off" removes them. One undo step.
 */
export async function stabilizeClip(clipId?: Id, opts: { level?: StabilizeLevel | "off" } = {}): Promise<StabilizeEdit> {
  const scope = projectWork.capture();
  const { clip, asset } = resolve("stabilize", clipId);
  const level = opts.level ?? DEFAULT_AI_SETTINGS.stabilize.level;
  if (level === "off") {
    store.edit("Remove stabilization", (p) => ops.updateClip(p, clip.id, (c) => {
      const { stabilize: _, ...rest } = c as VideoClip;
      return rest as VideoClip;
    }));
    return { frames: 0, zoom: 1 };
  }
  const data = await job("stabilize", clip, `Stabilizing ${asset.name}`, async (progress, signal) => {
    const [a, b] = windowOf(clip);
    const from = Math.min(a, b), to = Math.max(a, b);
    const { w, h, times, moves } = await cameraMoves(asset, from, to, progress, signal);
    if (times.length < 2) throw new Error("The clip is too short to stabilize");
    const at = spaced(times);
    return { level, ...at, ...stabilization(moves, w, h, level, at.rate) };
  });
  scope.throwIfAborted();
  const c = stillThere(clip.id);
  store.edit("Stabilize", (p) => ops.updateClip(p, c.id, (x) => ({ ...x, stabilize: data }) as VideoClip));
  finish("stabilize", `Stabilized ${asset.name}, zoomed ${Math.round((data.zoom - 1) * 100)}%`);
  return { frames: data.x.length, zoom: data.zoom };
}

// ---- deflicker -------------------------------------------------------------------

export interface DeflickerEdit {
  frames: number;
  /** How far the clip's light strayed from its smooth path, in percent, and
   * how far it does once it is evened out. */
  flicker_percent: number;
  left_percent: number;
  /** Flashes, which stay as filmed and are no part of those. */
  flashes: number;
  /** False: there was no flicker (or the correction was taken off). */
  changed: boolean;
}

/** Below this share nobody sees the light move. */
const STEADY = 0.003;

/**
 * Even out light that pumps (ADR-185): measure each frame's light across the
 * clip's source window and what a transition or a trim may take beside it, then
 * store a gain a frame (src/lib/analysis/flicker.ts) that preview and export
 * apply; off removes them. One undo step.
 */
export async function deflickerClip(clipId?: Id, opts: { off?: boolean } = {}): Promise<DeflickerEdit> {
  const scope = projectWork.capture();
  const { clip, asset } = resolve("deflicker", clipId);
  if (opts.off) {
    store.edit("Remove deflicker", (p) => ops.updateClip(p, clip.id, (c) => {
      const { deflicker: _, ...rest } = c as VideoClip;
      return rest as VideoClip;
    }));
    return { frames: 0, flicker_percent: 0, left_percent: 0, flashes: 0, changed: false };
  }
  const { data, strayed, left, flashes } = await job("deflicker", clip, `Measuring the light in ${asset.name}`, async (progress, signal) => {
    const { fps } = store.get().project, [a, b] = ops.sourceRange(clip, fps), [lo, hi] = ops.measuredRange(clip, fps);
    const times: number[] = [], scores: number[] = [], changes: (number | null)[] = [];
    let last: Float32Array | undefined, look: Uint8Array | undefined;
    await frameGrays(asset, Math.max(0, lo), Math.min(asset.duration || Infinity, hi), FLICKER_W, FLICKER_H, (t, gray, rgba) => {
      const now = patchesOf(gray), hsv = rgbaToHsv(rgba), by = last ? lightChange(last, now) : 0;
      if (last) changes.push(by);
      // In the same light, or strong flicker would pass for cuts.
      scores.push(look ? contentScore(look.map((v, i) => (i % 3 === 2 ? Math.min(255, v * Math.exp(by ?? 0)) : v)), hsv) : 0);
      times.push(t);
      last = now;
      look = hsv;
    }, progress, signal);
    if (times.length < 2) throw new Error("The clip is too short to deflicker");
    if (changes.filter((c) => c === null).length > changes.length / 4) throw new Error(`Too much changes from frame to frame in ${asset.name} to measure its light`);
    // Two shots as bright as each other are told apart by their colors.
    for (const cut of sceneCuts(times, scores, { minScene: 0 })) changes[times.indexOf(cut) - 1] = null;
    // Beyond its edges the clip's light is evened out too, but not reported.
    const at = spaced(times), own = [times.findIndex((t) => t > a - 0.5 / at.rate), times.findLastIndex((t) => t < b - 0.5 / at.rate) + 1];
    const { gain, ...found } = deflicker(changes, at.rate, ...own);
    const after = deflicker(changes.map((c, i) => c === null ? null : c + Math.log(gain[i + 1] / gain[i])), at.rate, ...own);
    return { data: { ...at, gain }, ...found, left: after.strayed };
  });
  scope.throwIfAborted();
  const c = stillThere(clip.id), percent = (x: number) => +(x * 100).toFixed(2);
  const out = { frames: data.gain.length, flicker_percent: percent(strayed), left_percent: percent(left), flashes };
  if (strayed < STEADY) {
    finish("deflicker", flashes ? `No flicker in ${asset.name}: ${plural(flashes, "flash", "flashes")} left as filmed` : `The light in ${asset.name} is steady: nothing to even out`);
    return { ...out, left_percent: out.flicker_percent, changed: false };
  }
  // Nothing it could do: say so, and leave the clip alone.
  if (left > strayed / 2) {
    finish("deflicker", `The light in ${asset.name} pumps by ${out.flicker_percent}%, and could not be evened out`);
    return { ...out, changed: false };
  }
  store.edit("Deflicker", (p) => ops.updateClip(p, c.id, (x) => ({ ...x, deflicker: data }) as VideoClip));
  finish("deflicker", `Evened out the light in ${asset.name}: it strayed by ${out.flicker_percent}%, now by ${out.left_percent}%`);
  return { ...out, changed: true };
}

// ---- hide faces ------------------------------------------------------------------

export interface HideFacesEdit {
  /** Faces hidden in what the timeline shows of the file, each counted once a
   * shot: who they are is not looked at, so one person in three shots is three. */
  faces: number;
  /** Their covers: from when to when on the timeline, and where each is at `at`
   * (canvas fractions). `off`: taken off by hand. */
  covers: CoverShown[];
  /** Timeline seconds [from, to] of the file's clips with no cover on them: to
   * be looked at. */
  none_found: [number, number][];
  /** What looked a little like a face and was not hidden. */
  maybe: Pick<CoverShown, "at" | "x" | "y">[];
  /** Exports still in the queue from before, which show these faces bare. */
  bare_exports?: number;
}

/** The shortest stretch without a face that is told of, seconds. */
const OPEN = 0.5;

/** The file whose faces a call is about: its clip can be inside a compound
 * clip, or on a locked track, as no clip is changed. */
function facesAsset(clipId?: Id): { asset: Asset; clip: { id: Id } } {
  const p = store.document(), ids = clipId ? [clipId] : store.get().selection;
  const clip = ops.allTracks(p).flatMap((t) => t.clips).filter(isPicture).find((c) => ids.includes(c.id));
  const asset = clip && p.assets.find((a) => a.id === clip.assetId);
  if (!clip || !asset) throw new Error(clipId ? `${clipId} is not a video or picture clip` : `Select ${NEEDS.faces} on the timeline`);
  return { clip, asset };
}

/** On every import of the file, or the store would give it the other's back. */
function setHiding(label: string, file: Asset, change: (h: FaceHiding | undefined) => FaceHiding | undefined) {
  store.editDocument(label, (p) => {
    const hideFaces = change(p.assets.find((a) => a.id === file.id)?.hideFaces);
    return { ...p, assets: p.assets.map((a) => (fileOf(a) === fileOf(file) ? { ...a, hideFaces } : a)) };
  });
  notifyThumbs();
}

/**
 * Hide every face in a video or picture file (ADR-183) wherever the project shows it: looks
 * through what its clips show, a little past their ends, and keeps the covers on
 * the file (lib/hideFaces.ts). What was looked at before is not looked at again.
 * Says where none was found, since a face it missed is in plain sight.
 * `uncover`: the covers that are over no face, taken off (the others are put
 * back). `off` shows every face of the file again. One undo step.
 */
export async function hideFaces(clipId?: Id, opts: Partial<FacesSettings> & { off?: boolean; uncover?: Id[] } = {}): Promise<HideFacesEdit> {
  const scope = projectWork.capture(), { clip } = facesAsset(clipId);
  // A file overwritten since it was looked at is a new one.
  await checkHidden(store.document());
  scope.throwIfAborted();
  const { asset } = facesAsset(clip.id), style = opts.style ?? asset.hideFaces?.style ?? DEFAULT_AI_SETTINGS.faces.style;
  if (opts.off) {
    setHiding("Show faces", asset, () => undefined);
    return { faces: 0, covers: [], none_found: [], maybe: [] };
  }
  if (opts.uncover) {
    const wrong = opts.uncover.filter((id) => !asset.hideFaces?.faces.some((f) => f.id === id));
    if (wrong.length) throw new Error(`No cover ${wrong.join(", ")} on ${asset.name}: "covers" in this tool's answer names them`);
    setHiding("Take covers off", asset, (h) => h && { ...h, style: opts.style ?? h.style, faces: h.faces.map(({ off: _, ...f }) => (opts.uncover!.includes(f.id) ? { ...f, off: true as const } : f)) });
    return facesShown(asset, []);
  }
  // A little past the clips' ends, for a trim that is let out again.
  const p = store.document(), end = asset.duration || Infinity;
  const wanted = union(clipsOf(p, asset).map((c) => secondsShown(p, c)).map(([a, b]) => ({ start: Math.max(0, a - 1), end: b + 1 >= end ? end + 1 : b + 1 })));
  const todo = wanted.flatMap((r) => unseen(asset.hideFaces, r.start, r.end)), length = todo.reduce((n, [a, b]) => n + b - a, 0);
  // ponytail: a face is not followed across the join to a stretch looked at
  // before; each side holds its covers 0.4 s past the last look instead.
  const found: { from: number; to: number; paths: FacePath[] }[] = [];
  let file = asset.hideFaces?.file;
  if (todo.length) {
    file = await contentOf(asset.src).catch(() => undefined);
    await job("faces", clip, `Looking for faces in ${asset.name}`, async (progress, signal) => {
      let done = 0;
      for (const [from, to] of todo) {
        const { looks, cuts } = await scanFaces(asset, from, to, LEAST, (x) => progress((done + x * (to - from)) / length), signal);
        // The first frame may have begun before the second asked for.
        found.push({ from: Math.min(from, looks[0]?.t ?? from), to, paths: facePaths(looks, cuts) });
        done += to - from;
      }
    });
    scope.throwIfAborted();
  }
  setHiding("Hide faces", asset, (h) => found.reduce((x, f) => addLooks(x, f.from, f.to, f.paths.filter((q) => q.best >= SURE)), { looked: [], faces: [], ...h, style, ...(file ? { file } : {}) } as FaceHiding));
  const out = facesShown(asset, found.flatMap((f) => f.paths.filter((q) => q.best >= NEAR && q.best < SURE)));
  const fps = store.get().project.fps, open = out.none_found, tc = (s: number) => formatTimecode(secondsToFrames(s, fps), fps);
  const look = open.length ? { label: "Go to the first", run: () => store.seek(secondsToFrames(open[0][0], fps)) } : undefined;
  const where = open.slice(0, 2).map(([f, t]) => `${tc(f)} to ${tc(t)}`).join(", ") + (open.length > 2 ? ` and ${plural(open.length - 2, "more stretch", "more stretches")}` : "");
  const waiting = out.faces ? sayBare() : 0, all = asset.duration ? "There was one on every frame, and check the rest" : "Look at the rest of it yourself";
  finish("faces", !out.faces ? `No face was found in ${asset.name}, and nothing is hidden. Look through it yourself` : `Hid ${plural(out.faces, "face")} in ${asset.name}. ${open.length ? `None was found from ${where}: look there, and check the rest` : all}${waiting ? `. ${plural(waiting, "export", "exports")} in the queue from before still ${waiting === 1 ? "shows" : "show"} them: export again` : ""}`, look);
  return { ...out, ...(waiting ? { bare_exports: waiting } : {}) };
}

/** The faces hidden in all that the project shows of a file, and what the open
 * timeline, with its compound clips, shows of their covers now, and of `near`,
 * finds that were not hidden. */
function facesShown(asset: Asset, near: FacePath[]): HideFacesEdit {
  const p = store.get().project, doc = store.document(), none: FaceHiding = { style: "blur", looked: [], faces: [] }, h = p.assets.find((a) => a.id === asset.id)?.hideFaces ?? none;
  const { covers, open } = coversShown(p, asset, h);
  const seconds = (f: number) => +framesToSeconds(f, p.fps).toFixed(2);
  return {
    faces: facesOf(doc, clipsOf(doc, asset), h).hidden.length,
    covers: covers.sort((a, b) => a.from - b.from),
    none_found: open.filter(([a, b]) => b - a >= secondsToFrames(OPEN, p.fps)).map(([a, b]) => [seconds(a), seconds(b)]),
    maybe: near.length ? coversShown(p, asset, addLooks(none, 0, 1, near)).covers.map(({ at, x, y }) => ({ at, x, y })) : [],
  };
}

/** The covers at the playhead on the selected clips, for the panel, each with
 * its clip and file. */
export function coversHere() {
  const s = store.get(), f = s.playhead;
  const clips = s.project.tracks.flatMap((t) => t.clips).filter((c): c is PictureClip => isPicture(c) && s.selection.includes(c.id) && f >= c.start && f < ops.clipEnd(c));
  return clips.flatMap((clip) => {
    const asset = ops.getAsset(s.project, clip.assetId), h = asset?.hideFaces;
    return asset && h ? coversAt(s.project, clip, asset, h, f).map((c) => ({ ...c, asset, clip: clip.id })) : [];
  });
}
/** Take one cover of a file off, or put it back. */
export function toggleCover(asset: Asset, id: Id) {
  setHiding("Change a cover", asset, (h) => h && { ...h, faces: h.faces.map(({ off, ...f }) => ((f.id === id) !== !!off ? { ...f, off: true as const } : f)) });
}

// ---- sync audio ------------------------------------------------------------------

export interface SyncEdit {
  /** The audio clip, now in sync. */
  clipId: Id;
  /** The video it was synced to. */
  videoId: Id;
  /** Seconds: the audio's source time minus the video's for one moment. */
  offset: number;
  /** 0..1, how clearly the best match stands out (MIN_CONFIDENCE up). */
  confidence: number;
  /** Where the audio clip starts now (timeline seconds) and its in-point
   * (source seconds). */
  start: number;
  in: number;
  /** The video's own sound was set to volume 0. */
  muted: boolean;
}

/** Throw `msg` as a toast and an error, for refusals before a job starts. */
function refuse(msg: string): never {
  toast(msg, "error");
  throw new Error(msg);
}

/** The camera clip to sync `audio` to: `videoId`, else the selected video
 * clip with sound, else the one that plays with it longest. */
function cameraFor(audio: AudioClip, videoId?: Id): VideoClip {
  const p = store.get().project;
  if (videoId) {
    const v = ops.findClip(p, videoId)?.clip;
    if (!v) refuse(`No clip with id ${videoId}`);
    if (v.type !== "video") refuse("Sync the audio to a video clip");
    return v;
  }
  const videos = p.tracks.flatMap((t) => t.clips).filter((c): c is VideoClip => c.type === "video" && !!ops.getAsset(p, c.assetId)?.hasAudio);
  const picked = videos.find((v) => store.get().selection.includes(v.id));
  if (picked) return picked;
  const overlap = (v: VideoClip) => Math.min(v.start + v.duration, audio.start + audio.duration) - Math.max(v.start, audio.start);
  const under = videos.filter((v) => overlap(v) > 0).sort((a, b) => overlap(b) - overlap(a))[0];
  return under ?? refuse("Select the video clip to sync to as well");
}

/**
 * CapCut's Sync video and audio, Resolve's Auto Sync Audio > Based on
 * Waveform: find where a separately recorded sound (a lav, a recorder)
 * lines up with the camera's own sound by matching their waveforms
 * (lib/analysis/sync.ts), then move the audio clip into sync, exact to the
 * sample (sync_to_clip), as one undo step. Refuses when the sounds do not
 * clearly match. muteCamera sets the video's volume to 0.
 */
export async function syncAudio(clipId?: Id, opts: { videoId?: Id; muteCamera?: boolean } = {}): Promise<SyncEdit> {
  const scope = projectWork.capture();
  // The card's own target is a second camera only when two are picked and no recorder's sound.
  const auto = clipId ? "" : targetFor("sync");
  if (typeof auto !== "string" && auto.clip.type === "video") [clipId, opts] = [auto.clip.id, { ...opts, videoId: cameraPair()![1].id }];
  // A second camera (ADR-148): a video clip named outright, with the camera
  // it syncs to, moves into sync like a recorder's sound. The tool's own
  // target stays an audio clip, so a selection of both still picks the audio.
  const named = clipId && opts.videoId ? ops.findClip(store.get().project, clipId)?.clip : undefined;
  const camera2 = named?.type === "video" ? { clip: named, asset: ops.getAsset(store.get().project, named.assetId) } : null;
  if (camera2 && !camera2.asset?.hasAudio) refuse(`${camera2.asset?.name ?? clipId} has no sound of its own to match`);
  const t = camera2 ? (camera2 as Target) : targetFor("sync", clipId);
  if (typeof t === "string") refuse(t);
  const { clip, asset } = t;
  const video = cameraFor(clip as AudioClip, opts.videoId);
  const p = store.get().project;
  const vAsset = ops.getAsset(p, video.assetId);
  if (!vAsset) refuse("The video's media is missing");
  if (!vAsset.hasAudio) refuse(`${vAsset.name} has no sound of its own to sync to`);
  const why = syncProblem(p, clip.id, video.id);
  if (why) refuse(why);
  const muteCamera = opts.muteCamera ?? DEFAULT_AI_SETTINGS.sync.camera === "mute";
  const match = await job("sync", clip, `Syncing ${asset.name} to ${vAsset.name}`, async (progress, signal) => {
    const [vFrom, vTo] = windowOf(video);
    const [aFrom, aTo] = windowOf(clip);
    const ref = await decodeMono(vAsset, vFrom, vTo, SYNC_RATE, (x) => progress(x * 0.4), signal);
    const other = await decodeMono(asset, aFrom, aTo, SYNC_RATE, (x) => progress(0.4 + x * 0.5), signal);
    progress(0.92, "Matching the waveforms");
    // Let the progress paint before the (synchronous) match.
    await new Promise((r) => setTimeout(r, 0));
    const m = findLag(ref, other, SYNC_RATE);
    if (!m.score) throw new Error("One of the clips is silent where it plays, so there is nothing to match");
    if (m.confidence < MIN_CONFIDENCE) throw new Error(`The two sounds don't match clearly enough to sync (confidence ${Math.round(m.confidence * 100)}%). Are they the same take?`);
    return { ...m, offset: aFrom - vFrom + m.lag };
  });
  scope.throwIfAborted();
  const a = stillThere(clip.id), v = stillThere(video.id);
  edit("Sync audio", (q) => runCommand(q, "sync_to_clip", { clip_id: a.id, to_clip_id: v.id, offset: match.offset, mute_reference: muteCamera }));
  const now = ops.findClip(store.get().project, a.id)!.clip as AudioClip | VideoClip;
  const stacked = anglesAt(store.get().project, [], Math.max(now.start, v.start)).length > 1;
  finish("sync", `Synced ${asset.name} to ${vAsset.name}${muteCamera ? ", camera sound muted" : ""}`, stacked ? { label: "Switch angles", run: () => store.set({ leftTab: "ai", ...(anglesNow().length > 1 ? {} : { playhead: Math.max(now.start, v.start) }) }) } : undefined);
  const fps = store.get().project.fps;
  return { clipId: a.id, videoId: v.id, offset: +match.offset.toFixed(4), confidence: +match.confidence.toFixed(3), start: +framesToSeconds(now.start, fps).toFixed(4), in: +now.in.toFixed(4), muted: muteCamera };
}

// ---- auto reframe ----------------------------------------------------------------

export interface ReframeEdit {
  width: number;
  height: number;
  /** Each clip framed: how sure it is of the subject, the frame's center in
   * the picture (fractions) and the position keys it wrote. */
  clips: { clip_id: Id; sure: Sure; x: number; y: number; keys: number; why?: string }[];
  /** The clips to check, at these timeline seconds. */
  look_at: { clip_id: Id; at: number; why: string }[];
  /** Clips left as they were. */
  skipped: { clip_id: Id; why: string }[];
  /** With a box: frames followed, and those the subject was not seen on. */
  frames?: number;
  lost?: number;
}

export interface ReframeRequest extends Partial<ReframeSettings> {
  /** Several clips at once; neither these nor a clip is the whole main track. */
  clipIds?: Id[];
  /** Follow this rectangle of one clip's picture instead of finding the subject. */
  box?: Region;
  /** Also reframe clips framed by hand. */
  replace?: boolean;
}

/** What the Auto reframe card works on: the selected videos and pictures,
 * else those of the whole main track. */
export function reframeScope(): { ids: Id[]; selected: boolean } {
  const s = store.get(), all = s.project.tracks.flatMap((t) => t.clips.filter((c) => framable(c) && !c.disabled).map((c) => ({ id: c.id, main: !!t.main })));
  const picked = all.filter((c) => s.selection.includes(c.id));
  return { ids: (picked.length ? picked : all.filter((c) => c.main)).map((c) => c.id), selected: !!picked.length };
}
const framable = (c: Clip): c is Framable => c.type === "video" || c.type === "image";

/** Look at each clip and hand `use` its shots and the part of its picture
 * inside burned-in bars. One that cannot be read is told to `unread`. */
async function lookAtShots<T>(p: Project, todo: { clip: Framable; asset: Asset }[], unread: (clip: Framable, why: string) => void, progress: (f: number) => void, signal: AbortSignal, use: (clip: Framable, shots: Shot[], inside?: Rect01) => T): Promise<T[]> {
  const seenOf = new Map<Id, ShotFrames>();
  const queue = [...todo];
  // Two at once: a decoder mostly waits, and a third one gained nothing (ADR-164).
  await Promise.all([0, 1].map(async () => {
    for (let next = queue.shift(); next; next = queue.shift()) {
      try {
        seenOf.set(next.clip.id, await lookAtClip(p, next.clip, next.asset, signal));
      } catch (e) {
        signal.throwIfAborted();
        unread(next.clip, `its picture could not be read: ${e instanceof Error ? e.message : String(e)}`);
      }
      progress((1 - queue.length / todo.length) * 0.8);
    }
  }));
  const looks = todo.flatMap((t) => (seenOf.has(t.clip.id) ? [{ ...t, seen: seenOf.get(t.clip.id)! }] : []));
  // Bars are the file's: every clip of it helps to see them.
  const bars = new Map<Id, Rect01 | undefined>();
  for (const { asset, seen } of looks) {
    if (bars.has(asset.id)) continue;
    const all = looks.filter((l) => l.asset.id === asset.id).flatMap((l) => l.seen.frames), step = Math.max(1, Math.floor(all.length / 24));
    const r = pictureInsideBars(all.filter((_, i) => i % step === 0), seen.w, seen.h);
    bars.set(asset.id, r ? { left: r.x, top: r.y, right: r.x + r.w, bottom: r.y + r.h } : undefined);
  }
  const out: T[] = [];
  let drew = performance.now();
  const pause = async () => {
    if (performance.now() - drew < 40) return;
    await new Promise((r) => setTimeout(r, 0)); // let the app draw
    signal.throwIfAborted();
    drew = performance.now();
  };
  for (const { clip, asset, seen } of looks) {
    out.push(use(clip, await clipShots(clip.duration, seen, pause), bars.get(asset.id)));
    progress(0.8 + (0.2 * out.length) / looks.length);
  }
  return out;
}

/** A layout (lib/layouts.ts) whose cells follow the subject of each video
 * or picture in them, found as Auto reframe finds it. One undo step. */
export async function layoutOnSubjects(ids: Id[], { layout, ...options }: { layout: Layout } & Omit<LayoutOptions, "focus" | "fit" | "animate" | "background">): Promise<{ follows: Id[]; unread?: string[] }> {
  const p = store.get().project;
  applyLayout(p, ids, layout, options); // refused before the look, not after it
  const cells = new Map(layoutCells(layout, ids.length, p.width, p.height, options.gap, options.margin).map((cell, i) => [ids[i], cell]));
  const clips = ids.map((id) => ops.findClip(p, id)!.clip);
  const todo = clips.flatMap((clip) => {
    const asset = framable(clip) ? ops.getAsset(p, clip.assetId) : undefined;
    return asset?.width && asset.height ? [{ clip: clip as Framable, asset }] : [];
  });
  if (!todo.length) throw new Error("None of these clips is a video or a picture with a subject to follow");
  const unread: string[] = [];
  const focus = (await job("reframe", todo[0].clip, "Finding the subjects", (progress, signal) =>
    lookAtShots(p, todo, (_, why) => unread.push(why), progress, signal, (clip, shots, inside) => cellFocus(p, clip, shots, cells.get(clip.id)!, inside)))).flat();
  if (!focus.length) refuse(unread[0]);
  const now = store.get().project;
  if (clips.some((c) => ops.findClip(now, c.id)?.clip !== c)) refuse("The clips were changed while they were being looked at: choose the layout again");
  edit("Apply layout", (q) => applyLayout(q, ids, layout, { ...options, focus }));
  const follows = [...new Set(focus.map((f) => f.clip_id))];
  finish("reframe", `Laid out on the subject of ${plural(follows.length, "clip")}${unread.length ? `. In another, ${unread[0]}` : ""}`);
  return { follows, ...(unread.length ? { unread } : {}) };
}

/**
 * CapCut's and Premiere's Auto reframe: the canvas takes the new shape (its
 * short side kept) and each clip fills it, placed on its subject and
 * following it (lib/autoFrame.ts, ADR-164). One undo step. With a box the
 * tracker follows that rectangle instead (state/tracking.ts, ADR-054), as
 * the inspector's Tracking > Keep subject centered does from one placed on
 * the viewer.
 */
export async function reframeClip(clipId?: Id, opts: ReframeRequest = {}): Promise<ReframeEdit> {
  const ratio = opts.ratio ?? DEFAULT_AI_SETTINGS.reframe.ratio;
  const p0 = store.get().project;
  const [rw, rh] = ratio === "keep" ? [p0.width, p0.height] : ratio.split(":").map(Number);
  const [width, height] = ratio === "keep" ? [p0.width, p0.height] : canvasSize(rw, rh, Math.min(p0.width, p0.height));
  const ids = clipId ? [clipId] : opts.clipIds;
  if (opts.box) {
    if (ids?.length !== 1) throw new Error("A box is a rectangle of one clip's picture: give one clip with it");
    return followBox(ids[0], opts.box, width, height);
  }
  const missing = ids?.find((id) => !ops.findClip(p0, id));
  if (missing) throw new Error(`No clip with id ${missing}`);
  const scope = p0.tracks.flatMap((t) => t.clips.filter((c) => (ids ? ids.includes(c.id) : t.main && framable(c) && !c.disabled)).map((clip) => ({ clip, locked: t.locked })));
  if (!scope.length) throw new Error(ids ? "No clips were given to reframe" : "There are no videos or pictures on the main track to reframe");
  const q0 = withCanvas(p0, width, height);
  const skipped: ReframeEdit["skipped"] = [];
  const todo: { clip: Framable; asset: Asset }[] = [];
  for (const { clip, locked } of scope) {
    const asset = framable(clip) ? ops.getAsset(p0, clip.assetId) : undefined;
    const why = !framable(clip) ? "only videos and pictures can be reframed"
      : locked ? "its track is locked"
      : !asset?.width || !asset.height ? "its media is missing"
      : !opts.replace && framedByHand(p0, clip) ? "framed by hand"
      : null;
    if (why) skipped.push({ clip_id: clip.id, why });
    else todo.push({ clip: clip as Framable, asset: asset! });
  }

  const framed = todo.length ? await job("reframe", todo[0].clip, todo.length > 1 ? `Reframing ${todo.length} clips` : `Reframing ${todo[0].asset.name}`, async (progress, signal) => {
    return lookAtShots(p0, todo, (clip, why) => skipped.push({ clip_id: clip.id, why }), progress, signal, (clip, shots, inside) => {
      let found: Framed | undefined;
      const next = underPunch(clip, (base) => (found = autoFrame(q0, base, shots, { zoom: opts.zoom, inside })).clip);
      return { was: clip, clip: next, found: found! };
    });
  }) : [];

  // One edited while it was being looked at keeps what it has now.
  const now = store.get().project;
  const kept = framed.filter(({ was }) => ops.findClip(now, was.id)?.clip === was);
  for (const { was } of framed) if (!kept.some((k) => k.was === was)) skipped.push({ clip_id: was.id, why: "it was changed while it was being looked at" });
  if (kept.length)
    store.edit("Auto reframe", (p) => {
      const by = new Map(kept.map((k) => [k.was.id, k.clip as Clip]));
      const q = withCanvas(p, width, height);
      return { ...q, tracks: q.tracks.map((t) => (t.clips.some((c) => by.has(c.id)) ? { ...t, clips: t.clips.map((c) => by.get(c.id) ?? c) } : t)) };
    });

  const seconds = (f: number) => +framesToSeconds(f, p0.fps).toFixed(2);
  const answer: ReframeEdit = {
    width: kept.length ? width : p0.width,
    height: kept.length ? height : p0.height,
    clips: kept.map(({ clip, found }) => ({ clip_id: clip.id, sure: found.sure, x: +found.x.toFixed(2), y: +found.y.toFixed(2), keys: Math.max(clip.keyframes?.["transform.x"]?.length ?? 0, clip.keyframes?.["transform.y"]?.length ?? 0), ...(found.why ? { why: found.why } : {}) })),
    look_at: kept.filter((k) => k.found.why).map(({ clip, found }) => ({ clip_id: clip.id, at: seconds(clip.start + found.at), why: found.why! })),
    skipped,
  };
  const hand = skipped.filter((s) => s.why === "framed by hand").map((s) => s.clip_id);
  const again = hand.length ? { label: "Reframe those too", run: () => void reframeClip(undefined, { ...opts, ratio, clipIds: hand, replace: true }).catch(() => {}) } : undefined;
  if (!kept.length) {
    finish("reframe", `Nothing was reframed: ${hand.length ? `${plural(hand.length, "clip")} framed by hand` : skipped[0].why}`, again);
    return answer;
  }
  const doubtful = answer.look_at;
  finish("reframe", [
    `Reframed ${plural(kept.length, "clip")} to ${width}×${height}`,
    ...(doubtful.length ? [`${plural(doubtful.length, "clip")} to check`] : []),
    ...(hand.length ? [`${hand.length} framed by hand left alone`] : []),
  ].join(", "), again ?? (doubtful.length ? { label: "Show what to check", run: () => store.set({ selection: doubtful.map((d) => d.clip_id), playhead: secondsToFrames(doubtful[0].at, p0.fps) }) } : undefined));
  return answer;
}

/** Reframe one clip on a box the caller placed. */
async function followBox(clipId: Id, box: Region, width: number, height: number): Promise<ReframeEdit> {
  const scope = projectWork.capture();
  const { clip, asset } = resolve("reframe", clipId);
  const video = clip as VideoClip, p0 = store.get().project;
  const { path, lost } = await job("reframe", clip, `Reframing ${asset.name}`, (progress, signal) =>
    trackPath(p0, video, asset, box, video.start, video.start + video.duration, progress, signal),
  );
  scope.throwIfAborted();
  const c = stillThere(clip.id);
  store.edit("Auto reframe", (p) => applyTrack(withCanvas(p, width, height), c.id, c.id, path, c.start, "center"));
  const frames = path.times.length, keys = ops.findClip(store.get().project, c.id)?.clip.keyframes?.["transform.x"]?.length ?? 0;
  const poor = lost > frames / 4, end = c.start + c.duration, until = followedTo(p0, video, path, c.start, end);
  finish("reframe", poor ? `Reframed ${asset.name}, but lost the subject on ${plural(lost, "frame")}` : `Reframed ${asset.name} to ${width}×${height}${until < end ? `, on the subject up to ${formatTimecode(until, p0.fps)}, where the shot ends` : ""}`);
  return {
    width, height, frames, lost, skipped: [],
    clips: [{ clip_id: c.id, sure: poor ? "low" : "high", x: +path.x[0].toFixed(2), y: +path.y[0].toFixed(2), keys }],
    look_at: [
      ...(poor ? [{ clip_id: c.id, at: +framesToSeconds(c.start, p0.fps).toFixed(2), why: `the box was not seen on ${lost} of ${frames} frames` }] : []),
      ...(until < end ? [{ clip_id: c.id, at: +framesToSeconds(until, p0.fps).toFixed(2), why: "the shot ends: the box was followed up to here and the framing holds after it. Without a box every shot is followed" }] : []),
    ],
  };
}
// ---- remove background -----------------------------------------------------------

/** Mattes made this session, so undoing past one and turning Remove
 * background on again does not process the clip again. */
const madeMattes: (Cutout & { asset: string })[] = [];

/** An existing matte of this asset that covers [from, to]: on any clip of
 * the project, or made earlier this session. */
function findMatte(asset: Asset, from: number, to: number): Cutout | undefined {
  const p = store.get().project;
  const onClips = p.tracks.flatMap((t) => t.clips).flatMap((c) => (c.type === "video" && c.assetId === asset.id && c.cutout ? [c.cutout] : []));
  const key = asset.proxy ?? asset.src;
  const m = [...onClips, ...madeMattes.filter((x) => x.asset === key)].find((x) => covers(x, from, to));
  return m && { enabled: true, src: m.src, from: m.from, to: m.to, model: m.model };
}

export interface CutoutResult {
  clipId: Id;
  /** True when an existing matte was reused (instant). */
  cached: boolean;
  frames?: number;
  /** Frames processed per second. */
  fps?: number;
  /** Wall-clock seconds, the model download included. */
  seconds?: number;
  /** Why the light model made the matte, when the quality one couldn't run. */
  fellBack?: string;
  model: string;
  device?: string;
  matte: string;
}

/** A clip's matte, ready to put on it: its own or another of the asset's
 * that covers it (instant), or one made now as the cutout job. Edits
 * nothing, so a caller can apply it with other changes in one undo step. */
export async function matteFor(clipId?: Id): Promise<{ clipId: Id; cutout: Cutout; result: CutoutResult; note: string }> {
  const { clip, asset } = resolve("cutout", clipId);
  const fps = store.get().project.fps;
  const [from, to] = clipWindow(clip as VideoClip, fps, asset.fps);
  const own = (clip as VideoClip).cutout;
  const ready = own && covers(own, from, to) ? { ...own, enabled: true } : findMatte(asset, from, to);
  if (ready) return { clipId: clip.id, cutout: ready, result: { clipId: clip.id, cached: true, model: ready.model, matte: ready.src }, note: "Background removed" };
  const scope = projectWork.capture();
  const started = performance.now();
  // Starting the model takes a moment even when it is cached.
  const made = await job("cutout", clip, "Starting the background model", async (progress, signal) => {
    const m = await makeMatte(
      asset,
      from,
      to,
      (s) => (s.stage === "downloading" ? progress(s.progress, `Downloading the background model (${s.model.size})`) : progress(s.progress, `Removing the background of ${asset.name}`)),
      signal,
    );
    // Stored like imported media: OPFS on the web, app data on desktop.
    const [file] = await platform.adoptFiles([new File([m.bytes as Uint8Array<ArrayBuffer>], `matte-${asset.name.replace(/\.[^.]+$/, "")}.mp4`, { type: "video/mp4" })]);
    return { ...m, src: file.src };
  });
  scope.throwIfAborted();
  const cutout: Cutout = { enabled: true, src: made.src, from: made.from, to: made.to, model: made.model };
  madeMattes.push({ ...cutout, asset: asset.proxy ?? asset.src });
  const seconds = (performance.now() - started) / 1000;
  // The light model's edge is coarser: say why it was used.
  const light = made.fellBack ? " with the light model (this computer's graphics couldn't run the detailed one)" : "";
  return {
    clipId: clip.id,
    cutout,
    result: { clipId: clip.id, cached: false, frames: made.frames, fps: +made.fps.toFixed(1), seconds: +seconds.toFixed(2), model: made.model, device: made.device, matte: made.src, ...(made.fellBack ? { fellBack: made.fellBack } : {}) },
    note: `Background removed${light} · ${plural(made.frames, "frame")} in ${seconds.toFixed(1)} s`,
  };
}

/**
 * CapCut's Remove background: make the clip's background matte on this
 * machine (once; progress and cancel like the other tools) and turn it
 * on, as one undoable edit. A clip whose matte already exists, or whose
 * asset has one covering it, turns on instantly.
 */
export async function removeBackground(clipId?: Id): Promise<CutoutResult> {
  const m = await matteFor(clipId);
  const c = stillThere(m.clipId);
  // A look change, like the inspector's: store.edit, because edit()'s
  // settle would let the magnet close gaps on the main track.
  store.edit("Remove background", (p) => ops.setCutout(p, c.id, m.cutout));
  finish("cutout", m.note);
  return m.result;
}

/** Pictures cut out this session, by source, so asking again is instant. */
const cutPictures = new Map<string, Asset>();
memoryOwners.register("matte_references", () => ({ bytes: retainedBytes([madeMattes, cutPictures]), count: madeMattes.length + cutPictures.size, estimated: true }), () => { madeMattes.length = 0; cutPictures.clear(); });

/** A picture clip's subject as a new picture with its background
 * transparent (engine/cutout.ts cutOutImage), made once a session. */
async function cutOutPicture(clip: ImageClip): Promise<{ asset: Asset; cached: boolean; model: string; note: string }> {
  const asset = ops.getAsset(store.get().project, clip.assetId);
  if (!asset) throw new Error("Its picture is missing");
  // The same picture in a file of its own: the same faces are hidden in it.
  const hiding = asset.hideFaces ? { hideFaces: { ...asset.hideFaces, file: undefined } } : {}, have = cutPictures.get(asset.src);
  if (have) return { asset: { ...have, ...hiding }, cached: true, model: "", note: "Text placed behind the subject" };
  const made = await job("cutout", clip as unknown as MediaClip, "Starting the background model", async (progress, signal) => {
    const r = await cutOutImage(asset, (s) => (s.stage === "downloading" ? progress(s.progress, `Downloading the background model (${s.model.size})`) : progress(s.progress, `Cutting out ${asset.name}`)), signal);
    const name = `${asset.name.replace(/\.[^.]+$/, "")} (cut out).png`;
    const [file] = await platform.adoptFiles([new File([r.blob], name, { type: "image/png" })]);
    return { ...r, file, name };
  });
  const cut: Asset = { id: uid("a"), kind: "image", name: made.name, src: made.file.src, size: made.file.size, duration: 0, width: made.width, height: made.height, hasVideo: true, hasAudio: false };
  cutPictures.set(asset.src, cut);
  return { asset: { ...cut, ...hiding }, cached: false, model: made.model, note: made.fellBack ? "Text placed behind the subject with the light model" : "Text placed behind the subject" };
}

/**
 * The "text behind the subject" look: the clip's subject alone (a video's
 * matte, made or reused as Remove background does; a picture cut out into
 * a new picture), then, in one undo step, a copy of the clip showing only
 * the subject above the titles (lib/ads.ts putBehindSubject). Titles
 * below the clip are lifted above it first.
 */
export async function textBehindSubject(clipId: Id, opts: { textIds?: Id[] } = {}): Promise<{ subjectClipId: Id; textClipIds: Id[]; cached: boolean; model: string; placed: BehindPlace; graded?: GradeCopied[]; note: string }> {
  const ids = opts.textIds ?? [];
  const problem = behindProblem(store.get().project, clipId, ids);
  if (problem) throw new Error(problem);
  const scope = projectWork.capture();
  const clip = ops.findClip(store.get().project, clipId)!.clip;
  let cut: SubjectCut, cached: boolean, model: string, note: string;
  if (clip.type === "image") {
    const r = await cutOutPicture(clip);
    ({ cached, model, note } = r);
    cut = { asset: r.asset };
  } else {
    const m = await matteFor(clipId);
    stillThere(m.clipId);
    cut = { cutout: m.cutout };
    cached = m.result.cached;
    model = m.cutout.model;
    note = m.note.replace("Background removed", "Text placed behind the subject");
  }
  scope.throwIfAborted();
  const again = behindProblem(store.get().project, clipId, ids);
  if (again) throw new Error(again);
  let made: ReturnType<typeof putBehindSubject> | undefined;
  store.edit("Text behind subject", (p) => {
    made = putBehindSubject(p, clipId, ids, cut);
    return made.project;
  });
  finish("cutout", note);
  const { subjectId, placed, graded } = made!;
  // Where the copy went, and the grade it took (ADR-103): said, so an
  // agent knows the copy is a clip of its own to keep in step.
  const said = [
    `The subject's copy (${subjectId}) is on a new track "${placed.track}", right above "${placed.above}"${ids.length > 1 ? ", the highest of the titles' tracks" : ", the title's track"}.`,
    graded.length
      ? `It sits above ${graded.length === 1 ? "an adjustment layer that grades" : `${graded.length} adjustment layers that grade`} the clip under it (${graded.map((g) => g.adjustment_clip_id).join(", ")}), so it took that grade itself: ${graded.flatMap((g) => g.copied).join(", ")}. A grade changed later goes on the copy too (set_color on ${subjectId}).`
      : "No adjustment layer lies between it and the clip, so it is graded as the clip is.",
  ].join(" ");
  return { subjectClipId: subjectId, textClipIds: ids, cached, model, placed, ...(graded.length ? { graded } : {}), note: said };
}

/** The inspector's switch: on makes or reuses the matte, off keeps it. */
export async function setBackgroundRemoval(clipId: Id, on: boolean): Promise<void> {
  if (on) {
    await removeBackground(clipId);
    return;
  }
  store.edit("Remove background off", (p) => runCommand(p, "set_background_removal", { clip_ids: [clipId], enabled: false }));
}
