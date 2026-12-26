import { applyStreamLayout, type StreamOptions } from "./streamLayout";
import { moveEdits, type EditLanding, type EditPoint } from "./editPoints";
import { highlightMarkers } from "./highlightMarkers";
import { placeSourceEdit } from "./drop";
import { cleanInsertParams, DYNAMICS_PRESETS, editInsert, editInsertOwner, EQ_TYPES, INSERT_NAMES, INSERT_RANGES, newInsert, presetInserts, type DynamicsPreset } from "./audioInserts";
import type { Insert, InsertType } from "./project/types";
import { FADE_CURVES, type FadeCurve } from "./project/types";
import { cleanMaskPoints } from "./maskPath";
import { proxyState } from "./proxyPolicy";
import { moveMotionPoint } from "./motionPoint";
import { transformGroup } from "./groupTransform";
import { applyLayout, LAYOUTS, type Layout, type LayoutOptions } from "./layouts";
import { shiftRuns, styleRange, wrappedRange } from "./textRuns";
import { cleanBend, MAX_BEND } from "./textShape";
import { textLines } from "./render/size";
// The command registry: every edit an agent can make, by name, with a JSON
// Schema for its arguments (ADR-006). One surface serves the in-app AI
// AI assistant (as LLM tool definitions), the automation API, recipes/pipelines,
// and a future MCP server, which only has to list these and forward calls.
//
// Times in command arguments are SECONDS (what people and LLMs think in);
// they snap to the nearest project frame. The project JSON itself stores
// frames (ADR-004) — describeProject reports both.

import { applyCaptionLook, CAPTION_LOOKS, captionFit, captionSized, captionY, lookOn } from "./captionLooks";
import { FPS_PRESETS, frameAt, framesToSeconds, secondsToFrames } from "./time";
import {
  clipForAsset,
  createAdjustmentClip,
  createColorClip,
  createMarker,
  createTextClip,
  createTrack,
  DEFAULT_TEXT_STYLE,
  uid,
} from "./project/defaults";
import * as ops from "./project/ops";
import { assetRole, assetsOf, roleTrack, trackRole } from "./audioRoles";
import { TRACK_ROLES } from "./project/defaults";
import type { Adjust, Anchor, Clip, ClipLabel, Counter, Crop, Ease, EdgeMode, Effect, Grade, HslBand, Id, Keyframe, Mask, MatteMode, Project, Shape, Sound, SoundGraphic, TextClip, TextRun, TextStyle, Track, TrackMatte, Transform, VideoClip, VisualClip, WheelName, Wiggle, WiggleTarget } from "./project/types";
import { anchorOf, anchorProblem, anchorSummary, followAnchors } from "./anchors";
import { placeSounds } from "./sfx";
import { HIGHLIGHT_STYLES } from "./spoken";
import { addCallout, CALLOUT_SHAPES, CALLOUT_STROKE, CalloutError, type CalloutShape } from "./callouts";
import { textOverCallouts } from "./versionCallouts";
import { ANIMATIONS, BLEND_MODES, CLIP_LABELS, EFFECTS, FILTERS, TRANSITIONS, effectDefaults } from "./catalog";
import { copyEffectStack, editEffects, EFFECT_ACTIONS, pasteEffectStack, type EffectAction } from "./effectStack";
import { paramAt, setPath, upsertKey } from "./keyframes";
import { keyframeProblem, partNeeds } from "./animatable";
import { meantPath, ownerOf, paramProblem } from "./paramRules";
import { CURVE_MAX, CURVE_MIN, PRESETS, cleanPoints, normalizeWindow, speedAt } from "./speed";
import { cleanCurve, cleanHueCurve, CURVE_CHANNELS, HUE_CURVES, hueClash, isHueCurve, isIdentityCurve, isLevelCurve, type CurveChannel, type HueCurve } from "./curves";
import { HSL_BANDS, hueToPuck, puckToBalance, WHEELS } from "./grade";
import { EASE_IDS, easeById, liveRefs, presetOf, removeKeys, retimeKey, setEase, setValues, type KeyRef } from "./keyframeEdit";
import { casedText, replaceText, type Caption } from "./captions";
import { cutRanges, splitAtSourceTimes, type SourceRange } from "./project/cut";
import { breakCompound, breakProblem, compoundProblem, compoundView, copyCompound, createCompound, withCompoundView } from "./project/compound";
import { addStickerClip, findSticker, searchStickers, STICKER_MOTIONS } from "./stickers";
import { addTemplate, findTemplate, TEXT_TEMPLATES, wordArtStyle } from "./templates";
import { deleteMarkers, followClips, updateMarker } from "./markers";
import { relinkAsset } from "./project/relink";
import { closeAllGaps, closeGap, nudgeClips } from "./project/gaps";
import { replaceClip } from "./project/replace";
import { NAME_MAX, renameClips, renameMedia } from "./project/rename";
import { lostSync, syncClip, syncProblem } from "./project/sync";
import { groupClips, regroupCopies, ungroupClips } from "./project/groups";
import { editFolder, organizeMedia, removeMedia, unusedMedia } from "./project/mediaOrganization";
import { applyEffectPreset } from "./effectPresets";
import { ATTRIBUTE_GROUPS, copyAttributes, pasteAttributes, type AttributeGroup } from "./attributes";
import { cleanCompressor, COMPRESSOR_PRESETS, compressorPreset, type CompressorPreset } from "./compressor";
import { applyVoicePreset, VOICE_PRESETS, cleanFx, ECHO_DEFAULT, FILTER_DEFAULTS, REVERB_PRESETS, soundFxSummary, TAPE_STOP_DEFAULT, type FilterKind, FX_RANGES, type FxKey, type ReverbPreset } from "./soundFx";
import { alignClips, ALIGNS, cornerClips, CORNERS, distributeClips, enlargement, frameClips, frameMoves, frameRegion, pictureAspect, type Align, type Axis, type Corner, type Frame, type Region } from "./align";
import { MASK_PARAMS, MASK_SHAPES, maskPath, maskReach, masksOf, newMask, sizeForAspect, withMask, withoutMask, type MaskShape } from "./mask";
import { CHROMA_PARAMS, LUMA_DEFAULT, LUMA_PARAMS } from "./lumaKey";
import { cropClips, cropToRatio, CROP_RATIOS, MIN_CROP, validCrop, type CropRatio } from "./crop";
import { cutMusic, MAX_CROSSFADE, MUSIC_CROSSFADE, MusicCutError, repeatMusic, setCrossfade, type MusicCut } from "./musicCut";
import { addBeatHits, addCinematicBars, cutToBeats, EpicError, fitMusic, HIT_KINDS, isEffectTrack, layerTrack, markMusicClip, MAX_FLASHES_PER_SECOND, MUSIC_MARKERS, SECTION_NAMES, setSpeedRamp, type BeatHits, type CinematicBars, type CutToBeats, type FitMusic, type HitKind, type MusicMarkerKind, type SpeedRamp } from "./epic";
import { gridStructure, readMusicGrid, sourceToTimeline } from "./analysis/musicMap";
import { isDialog } from "./analysis/balance";
import { KINETIC_ORDERS, KINETIC_UNITS } from "./kinetic";
import { brandedStyle, brandOf, COLOR_ROLES, LOGO_VARIANTS, minTextSize, patchBrand, roleStyle, TEXT_ROLES, typeScale, type ColorRole, type LogoVariant, type TextRole } from "./brandKit";
import { AD_ELEMENTS, addAdElement, SPOTS, columnWrap, titleWrap, type AdBackground, type AdElement, type Spot } from "./ads";
import { addBeforeAfter, addChat, addNameCard, addRankedList, addSocialCard, CARD_KINDS, ElementError, LIST_MAX, WIPE_DIRECTIONS, type CardKind, type Made, type Theme, type WipeDirection } from "./elements";
import { isFootage, placeOnTop, placeStack, underAdjustmentNote } from "./overlays";
import { COUNTER_FORMATS, COUNTER_MAX_DECIMALS, COUNTER_TOKEN } from "./counter";
import { creditsRoll, creditsStyle, CREDITS_BLOCK, CREDITS_LINE_SECONDS } from "./credits";
import { cutNeighbors, retimeWithSound, soundMate, splitEdit } from "./project/splitEdit";
import { MOMENT_SCALE, PUNCH_FOCUS, PUNCH_SCALE, punchInCuts, punchMoments } from "./punchIn";
import { AngleError, switchAngles } from "./multicam";
import { FEATHER_MAX, HOLE, LINE_WIDTH, MAX_LEVELS, parseColor, SOUND_LOOKS, type SoundLook } from "./shapes";
import { heardIn, lookBox, LOOKS, ringAround, visualizerClip } from "./soundGraphic";
import { cleanShadow, SHADOW_BLUR_MAX, SHADOW_DEFAULT, SHADOW_OFFSET_MAX, SHADOW_PARAMS } from "./shadow";
import { BORDER_DEFAULT, BORDER_PARAMS, BORDER_WIDTH_MAX, cleanBorder } from "./border";
import { cleanColorize, COLORIZE_DEFAULT } from "./colorize";
import { COLOR_PATHS, colorKey, keyColor } from "./textAnim";
import { TILT_MAX, TILT_PARAMS } from "./tilt";
import { MATTE_MODES, trackAbove } from "./trackMatte";
import { applyDefaultTransitions, type CutsReport, type DefaultTransitionOptions } from "./defaultTransitions";
import { didYouMean, placedBy } from "./didYouMean";
import { mergeCommands } from "./mergedTools";

export type JsonSchema = {
  anyOf?: JsonSchema[];
  type?: "object" | "string" | "number" | "integer" | "boolean" | "array";
  description?: string;
  properties?: Record<string, JsonSchema>;
  required?: string[];
  enum?: (string | number | boolean)[];
  items?: JsonSchema;
  minimum?: number;
  maximum?: number;
  maxItems?: number;
  additionalProperties?: boolean;
};

export interface Command {
  name: string;
  description: string;
  input: JsonSchema;
  run(p: Project, args: Record<string, unknown>, report?: CommandReport): Project;
}

export interface CommandReport {
  edits?: (EditLanding & { seconds: number })[];
  sourceEdit?: { clip_id: Id; speed: number };
  cuts?: CutsReport;
  added_by_step?: Record<string, Id[]>;
  overwritten?: { id: Id; kind: Clip["type"]; what: "removed" | "trimmed" }[];
  notes?: string[];
}

function selectedIds(a: Record<string, unknown>): Id[] {
  const ids = [...new Set(a.clip_ids as Id[] | undefined ?? (a.clip_id ? [String(a.clip_id)] : []))];
  if (!ids.length) throw new CommandError("give clip_id or clip_ids");
  return ids;
}

export class CommandError extends Error {}

/** An edit refused because it would change a locked track (ADR-152). */
export class LockedTrackError extends CommandError {
  constructor(readonly track: Track, command: string) {
    super(`track ${JSON.stringify(track.name)} is locked, so ${command} cannot change its clips: edit_track {action: "update", track_id: "${track.id}", locked: false} unlocks it`);
  }
}

/** Run an op that throws plain errors, reporting them as command errors. */
function commandError(fn: () => Project): Project {
  try {
    return fn();
  } catch (e) {
    throw e instanceof CommandError ? e : new CommandError((e as Error).message);
  }
}

/** Run an epic-edit op, reporting its problems as command errors. */
function epic(fn: () => Project): Project {
  try {
    return fn();
  } catch (e) {
    throw e instanceof EpicError ? new CommandError(e.message) : e;
  }
}

// ---- schema helpers ------------------------------------------------------------

const S = {
  str: (description: string, extra: Partial<JsonSchema> = {}): JsonSchema => ({ type: "string", description, ...extra }),
  num: (description: string, extra: Partial<JsonSchema> = {}): JsonSchema => ({ type: "number", description, ...extra }),
  bool: (description: string): JsonSchema => ({ type: "boolean", description }),
  ids: (description: string): JsonSchema => ({ type: "array", items: { type: "string" }, description }),
  obj: (properties: Record<string, JsonSchema>, required: string[] = [], description?: string): JsonSchema => ({
    type: "object",
    ...(description ? { description } : {}),
    properties,
    ...(required.length ? { required } : {}),
    additionalProperties: false,
  }),
};

const insertBandSchema = S.obj({
  type: S.str("Biquad shape", { enum: EQ_TYPES }), freq: S.num("Center or cutoff, Hz, 20..20000"), gain: S.num("Boost or cut, dB, -24..24 (peaking and shelves)"), q: S.num("Q ratio, 0.1..30 (shelves use slope 1)"), on: S.bool("Enable this band; default true"),
}, [], "One parametric equalizer band");
const insertParamsSchema = S.obj({
  ...Object.fromEntries(Object.values(INSERT_RANGES).flatMap(r => Object.entries(r)).map(([key, [, , , unit]]) => [key, S.num(`${key}, ${unit}; processor-specific range (use its controls or defaults)`)])),
  bands: { type: "array", description: "Parametric EQ bands in order, up to eight", items: insertBandSchema },
}, [], "Processor settings; omitted numbers retain their values, or use defaults on add. attack, hold, release, time and decay are seconds; frequencies Hz; threshold dBFS; range, amount, gain, makeup and ceiling dB; ratio/Q dimensionless; mix/feedback/size 0..1");
const dynamicsSchema = (type: "gate" | "deesser" | "limiter" | "eq") => S.obj({
  ...(type === "eq" ? { bands: insertParamsSchema.properties!.bands } : Object.fromEntries(Object.entries(INSERT_RANGES[type]!).map(([key, [lo, hi, , unit]]) => [key, S.num(`${key}, ${unit}, ${lo}..${hi}`)]))),
  on: S.bool("Enable this processor; false bypasses it"),
}, [], `${INSERT_NAMES[type]} settings; omitted values retain their setting`);

/** Validate arguments against the subset of JSON Schema the registry uses.
 * Returns the problems, empty when valid. This is the trust boundary for
 * anything an agent sends. */
export function validate(value: unknown, schema: JsonSchema, path = "args"): string[] {
  if (schema.anyOf) {
    const choices = schema.anyOf.map(s => validate(value, s, path));
    return choices.some(e => !e.length) ? [] : [`${path} must match one of: ${choices.map(e => e.join("; ")).join(" or ")}`];
  }
  const errs: string[] = [];
  const t = schema.type;
  if (t === "object") {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return [`${path} must be an object${schema.properties ? ` with ${Object.keys(schema.properties).join(", ")}` : ""}`];
    const o = value as Record<string, unknown>;
    for (const r of schema.required ?? []) if (o[r] === undefined) errs.push(`${path}.${r} is required`);
    for (const [k, v] of Object.entries(o)) {
      const sub = schema.properties?.[k];
      if (!sub) {
        if (schema.additionalProperties === false) {
          const known = Object.keys(schema.properties ?? {});
          const meant = didYouMean(k, known.filter((x) => o[x] === undefined));
          const elsewhere = path === "args" && !meant ? placedBy(k, known) : undefined;
          errs.push(`${path}.${k} is not a known argument${meant ? `; did you mean ${meant}?` : elsewhere ? `: ${elsewhere}` : ""} (known: ${known.join(", ")})`);
        }
        continue;
      }
      if (v !== undefined) errs.push(...validate(v, sub, `${path}.${k}`));
    }
    return errs;
  }
  if (t === "array") {
    if (!Array.isArray(value)) return [`${path} must be an array`];
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errs.push(`${path} accepts at most ${schema.maxItems} items`);
    value.forEach((v, i) => schema.items && errs.push(...validate(v, schema.items, `${path}[${i}]`)));
    return errs;
  }
  if (t === "number" || t === "integer") {
    if (typeof value !== "number" || !Number.isFinite(value)) return [`${path} must be a number`];
    if (t === "integer" && !Number.isInteger(value)) errs.push(`${path} must be an integer`);
    if (schema.minimum !== undefined && value < schema.minimum) errs.push(`${path} must be >= ${schema.minimum}`);
    if (schema.maximum !== undefined && value > schema.maximum) errs.push(`${path} must be <= ${schema.maximum}`);
  } else if (t === "string" && typeof value !== "string") errs.push(`${path} must be a string`);
  else if (t === "boolean" && typeof value !== "boolean") errs.push(`${path} must be true or false`);
  if (schema.enum && !schema.enum.includes(value as string | number | boolean)) {
    errs.push(`${path} must be one of ${schema.enum.join(", ")}`);
  }
  return errs;
}

/** A decimal number written out: 1, -2.5, .5, 1e3. Not "", "1.0s", "0x10" or "Infinity". */
const NUMERIC = /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i;

/**
 * `value` with every string the schema wants a number for, and that spells
 * one, read as that number. Some clients send a model's 1.0 as the string
 * "1.0", and set_speed_ramp answered "hold must be a number" (ADR-113).
 * The other way round for a choice of strings that spell numbers: fps 30 is
 * read as "30". Anything else is left as sent, for validate to refuse.
 */
export function coerceNumbers(value: unknown, schema: JsonSchema): unknown {
  if (schema.anyOf) {
    for (const choice of schema.anyOf) {
      const v = coerceNumbers(value, choice);
      if (!validate(v, choice).length) return v;
    }
    return value;
  }
  if ((schema.type === "number" || schema.type === "integer") && typeof value === "string" && NUMERIC.test(value.trim())) return Number(value.trim());
  if (schema.type === "string" && typeof value === "number" && schema.enum?.includes(String(value))) return String(value);
  if (schema.type === "array" && Array.isArray(value) && schema.items) return value.map((v) => coerceNumbers(v, schema.items!));
  if (schema.type === "object" && schema.properties && typeof value === "object" && value !== null && !Array.isArray(value)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, schema.properties![k] ? coerceNumbers(v, schema.properties![k]) : v]));
  }
  return value;
}

// ---- helpers for runners ---------------------------------------------------------

const f = (p: Project, seconds: unknown) => secondsToFrames(Number(seconds), p.fps);
/** Frames from `start` to `start + duration` seconds, both rounded to frames, so
 * clips given back to back in seconds meet exactly. At least one frame. */
const span = (p: Project, start: unknown, duration: unknown) => Math.max(1, f(p, Number(start ?? 0) + Number(duration)) - f(p, start ?? 0));

function clipOrThrow(p: Project, id: unknown) {
  const loc = ops.findClip(p, String(id));
  if (!loc) throw new CommandError(`no clip with id ${id}`);
  return loc;
}

/** Why a trim stopped short, in words (ops.trimStop says which limit). */
function trimStopReason(p: Project, c: Clip, edge: ops.Edge, why: ops.TrimStop): string {
  if (why === "length") return "a clip keeps at least one frame";
  if (why === "zero") return "the timeline starts at 0";
  if (why === "neighbor") return edge === "end" ? "the next clip on its track starts there (ripple: true pushes it later)" : "the clip before it on its track ends there (ripple: true keeps this clip's start and moves the clips after it)";
  if (!ops.isTimed(c)) return "the source ends there";
  const file = c.type === "compound" ? "its compound's timeline" : (ops.getAsset(p, c.assetId)?.name ?? "the file");
  // A reversed clip reads its file backward: its end reaches toward the
  // file's start and its start toward the file's end. Its end edge said
  // "the source ends there" when it had reached the file's first frame
  // (ADR-106).
  const rev = "reverse" in c && c.reverse ? ", played reversed" : "";
  if ((edge === "start") !== !!rev) return `the source starts there (${file} has nothing earlier${rev})`;
  const rate = c.speedCurve ? speedAt(c.speedCurve.points, edge === "end" ? c.duration : 0) : c.speed;
  return `the source ends there (${file} is ${+ops.sourceSeconds(p, c).toFixed(3)} s long${rev}${Math.abs(rate - 1) > 1e-3 ? `, and the clip reads it at ${+rate.toFixed(2)}x at its ${edge}` : ""})`;
}

/** Where a closed mask leaves its picture at clip frame `rel` (and is cut
 * flat there), with the place or size that keeps it whole; nothing when it
 * stays inside, is inverted, or is a line or a band (Claude film test 2: a
 * porthole's circle ran past the picture's bottom edge in silence). */
function maskEdgeNote(p: Project, id: Id, i: number, rel: number, at: number): string | undefined {
  const c = ops.findClip(p, id)?.clip;
  const m = c && masksOf(c)[i];
  if (!c || c.type === "audio" || !m || m.invert || m.mode === "subtract") return undefined;
  const v = (k: string) => paramAt(c, `${maskPath(c, i)}.${k}`, rel);
  const now = { ...m, x: v("x"), y: v("y"), width: v("width"), height: v("height"), rotation: v("rotation") };
  const r = maskReach(now, pictureAspect(p, c, at));
  if (!r) return undefined;
  const past = (["left", "right", "top", "bottom"] as const).filter((e) => (e === "left" || e === "top" ? -r[e] : r[e]) > 0.502);
  if (!past.length) return undefined;
  const n = (x: number) => +x.toFixed(3);
  const hx = (r.right - r.left) / 2, hy = (r.bottom - r.top) / 2;
  const fix: string[] = [];
  if (past.some((e) => e === "left" || e === "right")) fix.push(hx <= 0.5 ? `x ${n(Math.max(hx - 0.5, Math.min(0.5 - hx, now.x)))}` : `width ${n(now.width / (2 * hx))}`);
  if (past.some((e) => e === "top" || e === "bottom")) fix.push(hy <= 0.5 ? `y ${n(Math.max(hy - 0.5, Math.min(0.5 - hy, now.y)))}` : `height ${n(now.height / (2 * hy))}`);
  const edges = past.map((e) => `${e} edge (to ${n(Math.abs(r[e]))} of its ${e === "left" || e === "right" ? "width" : "height"} from the center; the edge is at 0.5)`).join(" and its ");
  return `The ${m.shape} mask on ${id} runs past the picture's ${edges}, so it is cut flat there: ${fix.join(" and ")} keeps it whole.`;
}

/** Say so when a title or graphic placed on a track the caller chose sits
 * under an adjustment layer (ADR-116). */
function noteUnderAdjustment(p: Project, id: Id, what: string, report?: CommandReport) {
  const note = report && underAdjustmentNote(p, id, what);
  if (note) (report!.notes ??= []).push(note);
}

function trackOrThrow(p: Project, id: unknown): Track {
  const t = ops.findTrack(p, String(id));
  if (!t) throw new CommandError(`no track with id ${id}`);
  return t;
}

/** The track a new clip was asked onto. On the wrong kind addClip did
 * nothing, and the command reported success or crashed on the clip that
 * was not there (ADR-152). */
function trackFor(p: Project, clip: Clip, id: unknown): Id {
  const t = trackOrThrow(p, id);
  if ((clip.type === "audio") !== (t.kind === "audio")) throw new CommandError(`${t.name} is ${t.kind === "audio" ? "an audio" : "a video"} track: a ${clip.type} clip goes on ${clip.type === "audio" ? "an audio" : "a video"} track`);
  return t.id;
}

/** The track a new clip should land on: the one asked for, else the first
 * of the right kind with room, else a new track. */
function landingTrack(p: Project, clip: Clip, trackId?: unknown): [Project, Id] {
  if (trackId !== undefined) return [p, trackFor(p, clip, trackId)];
  if (clip.type === "audio") {
    // By what the sound is (ADR-098): an imported song never lands in a
    // gap on the voiceover or the effects track.
    const r = roleTrack(p, assetRole(ops.getAsset(p, clip.assetId)), clip.start, clip.duration);
    return [r.project, r.trackId];
  }
  // Below a layout's cell or a cutaway, a grade missed that picture.
  const over = clip.type === "adjustment" ? layerTrack(p, clip.start, ops.clipEnd(clip)) : null;
  if (over) return over;
  const media = clip.type === "video" || clip.type === "image";
  const main = ops.mainTrack(p);
  if (media && !main.locked && ops.rangeFree(main, clip.start, clip.duration)) return [p, main.id];
  // Tracks of adjustment layers (beat hits, bars, grades) take only more of them.
  const free = p.tracks.find((t) => t.kind === "video" && !t.main && !t.locked && (clip.type === "adjustment" || !isEffectTrack(t)) && ops.rangeFree(t, clip.start, clip.duration));
  if (free) return [p, free.id];
  const fresh = createTrack("video", "Overlay");
  return [ops.addTrack(p, fresh), fresh.id];
}

/** style_text_range's edit: the ranges it styled go to `took` (text offsets). */
function styleTextRange(p: Project, a: Record<string, unknown>, took: (ranges: [number, number][]) => void): Project {
  return commandError(() => ops.updateClip(p, clipOrThrow(p, a.clip_id).clip.id, (c) => {
    if (c.type !== "text") throw new Error("not a text clip");
    if (a.match !== undefined && (a.start !== undefined || a.end !== undefined)) throw new Error("Choose match or start and end");
    let ranges: [number, number][] = [];
    if (a.match !== undefined) {
      const match = String(a.match);
      if (!match) throw new Error("match cannot be empty");
      for (let at = c.text.indexOf(match); at >= 0; at = c.text.indexOf(match, at + match.length)) ranges.push([at, at + match.length]);
      if (!a.all) ranges = ranges.slice(Number(a.occurrence ?? 1) - 1, Number(a.occurrence ?? 1));
      if (!ranges.length) throw new Error("No matching text occurrence");
    } else if (a.clear && a.start === undefined && a.end === undefined) return { ...c, style: { ...c.style, runs: [] } };
    else ranges = [[Number(a.start), Number(a.end)]];
    took(ranges);
    let runs = c.style.runs ?? [];
    // The style flat, or as an object as set_text takes it; flat fields win.
    const look = { ...((a.style ?? {}) as Partial<TextRun>), ...a } as Partial<TextRun>;
    for (const [start, end] of ranges) runs = styleRange(c.text, runs, start, end, look, a.clear === true);
    return { ...c, style: { ...c.style, runs } };
  }));
}

/** What a styled run of a title takes (style_text_range), flat or as its style. */
const RUN_STYLE = {
  color: S.str("CSS fill color; replaces the range gradient"),
  gradient: S.obj({ from: S.str("Start CSS color"), to: S.str("End CSS color"), angle: S.num("Angle in degrees") }, ["from", "to", "angle"], "Linear fill gradient"),
  weight: S.num("Font weight", { minimum: 100, maximum: 900 }),
  italic: S.bool("Italic letters"),
  underline: S.bool("Underline letters"),
  scale: S.num("Size multiplier relative to the base size", { minimum: 0.25, maximum: 4 }),
  font: S.str("Font family, when it differs from the title's (an italic Instrument Serif word in an Inter line); it keeps the line's baseline"),
};

/** A slideshow's moves, in turn: push in, drift right, pull out, drift left
 * (parts of the picture, as frame_region takes them). */
const KEN_BURNS: [Region, Region][] = [
  [{ x: 0, y: 0, w: 1, h: 1 }, { x: 0.07, y: 0.07, w: 0.86, h: 0.86 }],
  [{ x: 0, y: 0.06, w: 0.88, h: 0.88 }, { x: 0.12, y: 0.06, w: 0.88, h: 0.88 }],
  [{ x: 0.07, y: 0.07, w: 0.86, h: 0.86 }, { x: 0, y: 0, w: 1, h: 1 }],
  [{ x: 0.12, y: 0.06, w: 0.88, h: 0.88 }, { x: 0, y: 0.06, w: 0.88, h: 0.88 }],
];

/** highlight_words' color when none is given: the marker sweep's yellow. */
const HIGHLIGHT_COLOR = "#ffd84d";

/** A counting title's numbers (add_counter, set_counter). */
const COUNTER_FIELDS = {
  from: S.num("The number it starts at"),
  to: S.num("The number it ends on"),
  count_seconds: S.num("Seconds the count takes from the clip's start, the last number held for the rest of the clip; default the whole clip for format time, two thirds of it otherwise", { minimum: 0.04 }),
  decimals: S.num(`Decimal places shown, 0..${COUNTER_MAX_DECIMALS}; default 0`, { minimum: 0, maximum: COUNTER_MAX_DECIMALS }),
  format: S.str("number (default): thousands grouped, 12,500; plain: no grouping, for a year; time: the value is seconds, shown as a clock (1:05)", { enum: [...COUNTER_FORMATS] }),
  ease: S.str("The count's curve: easeOut by default (fast, then settling on the number), linear for format time (a clock's pace)", { enum: EASE_IDS }),
};

/** A counter from a command's arguments over what the clip had. */
function counterArg(p: Project, a: Record<string, unknown>, duration: number, had?: Counter): Counter {
  const format = (a.format ?? had?.format) as Counter["format"];
  const e = a.ease !== undefined ? easeById(String(a.ease)) : had?.ease;
  const clip = framesToSeconds(duration, p.fps);
  return {
    from: Number(a.from ?? had?.from),
    to: Number(a.to ?? had?.to),
    seconds: +Number(a.count_seconds ?? had?.seconds ?? (format === "time" ? clip : (clip * 2) / 3)).toFixed(4),
    ...(a.decimals !== undefined || had?.decimals ? { decimals: Math.round(Number(a.decimals ?? had?.decimals)) } : {}),
    ...(format && format !== "number" ? { format } : {}),
    ...(e !== undefined ? { ease: e } : {}),
  };
}

/**
 * A shot added on the main track a frame after the one before it ends
 * starts where that one ends instead, a frame longer so it still ends
 * where asked (when its file has the frame), and the answer says so. A
 * start given to the millisecond rounds to the frame after a clip whose
 * end a speed change rounded down: the fourth film test's batch set one
 * clip to 1.4x (ending at 49.500 s) and gave the next 49.521, which landed
 * at 49.533, a frame of black nobody asked for (ADR-125).
 */
function closeFrameGap(p: Project, trackId: Id, clipId: Id, a: Record<string, unknown>, report?: CommandReport): Project {
  const t = p.tracks.find((x) => x.id === trackId);
  const clip = t?.clips.find((c) => c.id === clipId);
  if (!t?.main || !clip || a.mode === "insert") return p;
  const before = t.clips.filter((c) => c.id !== clipId && ops.clipEnd(c) <= clip.start).reduce((end, c) => Math.max(end, ops.clipEnd(c)), -1);
  if (before < 0 || clip.start - before !== 1) return p;
  const s = (fr: number) => +framesToSeconds(fr, p.fps).toFixed(3);
  // Its head a frame earlier in its file, so it still ends where asked;
  // a file with no frame before the in-point moves the clip instead.
  const grown = ops.roomLeft(p, clip) >= 1;
  const q = grown ? ops.trimClip(p, clipId, "start", before) : ops.updateClip(p, clipId, (c) => ({ ...c, start: before }));
  if (report) (report.notes ??= []).push(`${clipId} starts at ${s(before)} s, where the clip before it ends: start ${a.start} rounded to ${s(clip.start)} s, a frame of black after it${grown ? "; its end is where asked" : "; it ends a frame earlier"}.`);
  return q;
}

export const TEXT_STYLE_SCHEMA = S.obj({
  font: S.str("Font family"),
  size: S.num("Pixels at 1080p canvas height", { minimum: 4 }),
  color: S.str("CSS color"),
  bold: S.bool("Bold (weight 700); setting it clears weight"),
  weight: S.num("Font weight: 100 thin, 300 light, 400 regular, 500 medium, 600 semibold, 700 bold, 800 extra bold, 900 black. Wins over bold; a weight the font lacks draws its nearest face. Pair a heavy display line with a light one", { minimum: 100, maximum: 900 }),
  italic: S.bool("Italic"),
  align: S.str("Alignment", { enum: ["left", "center", "right"] }),
  highlight: S.str("Captions: color of the word being spoken; an empty string turns it off"),
  highlightStyle: S.str("Captions: what the spoken word does besides: color (nothing more, the default), pop (grows and settles as it is said), pill (a rounded box of the highlight color glides from word to word) or dim (words still to come are faint)", { enum: Object.keys(HIGHLIGHT_STYLES) }),
  pill: S.obj({ padding: S.num("Pixels at each side of the word", { minimum: 0 }), radius: S.num("Corner radius, pixels", { minimum: 0 }), color: S.str("CSS color of the word on the pill; an empty string returns to black or white, whichever reads on it") }, [], "The pill's shape and its word's color; left out, they follow the type size and the highlight color"),
  case: S.str("Letter case as shown (the text is kept): none, upper, lower or title", { enum: ["none", "upper", "lower", "title"] }),
  // Readable over busy footage: a box behind, an outline, a drop shadow.
  // Sizes are pixels at 1080p; an empty color removes the part.
  background: S.obj({ color: S.str("CSS color, e.g. rgba(0,0,0,0.6)"), padding: S.num("Pixels", { minimum: 0 }), radius: S.num("Corner radius, pixels", { minimum: 0 }) }, ["color"], "A box behind the text, so it reads over busy footage; an empty color removes it"),
  stroke: S.obj({ color: S.str("CSS color"), width: S.num("Pixels", { minimum: 0 }) }, ["color"], "An outline around the letters (6-10 for titles over footage); width 0 or an empty color removes it"),
  stroke2: S.obj({ color: S.str("CSS color"), width: S.num("Pixels beyond the first outline; default 6", { minimum: 0 }) }, ["color"], "A second outline outside the first, for a sticker-like double edge"),
  shadow: S.obj({ color: S.str("CSS color"), blur: S.num("Pixels", { minimum: 0 }), x: S.num("Pixels"), y: S.num("Pixels") }, ["color"], "A drop shadow; an empty color removes it"),
  // Ad looks: a neon glow, a two-color fill, the kinetic sweeps' color.
  glow: S.obj({ color: S.str("CSS color, e.g. #00e5ff"), blur: S.num("Pixels, default 24", { minimum: 0 }), strength: S.num("1..3, how bright; default 1", { minimum: 1, maximum: 3 }) }, ["color"], "A neon glow around the letters"),
  gradient: S.obj({ from: S.str("CSS color at the start"), to: S.str("CSS color at the end"), angle: S.num("Degrees: 0 left to right (default), 90 top to bottom", { minimum: -360, maximum: 360 }) }, ["from", "to"], "A two-color fill instead of color"),
  accent: S.str("Color the highlightSweep marker and the underlineWipe line draw in; an empty string returns to the default"),
  letterSpacing: S.num("Pixels between letters at 1080p (wide-tracked labels: 6 to 20)", { minimum: -20, maximum: 200 }),
  lineHeight: S.num("Line spacing, a multiple of the size (default 1.2; 0.9-1.0 for tight display headlines)", { minimum: 0.5, maximum: 3 }),
  maxWidth: S.num("Lines wrap past this fraction of the canvas width (a vertical title's columns: of its height); a new title defaults to the safe width where it stands (0.9 centered, 0.62 centered on 9:16, clear of the apps' buttons)", { minimum: 0.1, maximum: 1 }),
  vertical: S.str("Write in columns, top to bottom and right to left, for Japanese, Chinese and Korean titles and tall videos: mixed (Latin words and numbers lie on their side), upright (every letter stands) or none (across, the default). align left starts at the top; on 9:16 y -0.1 leaves the most room. Ends a bend", { enum: ["none", "mixed", "upright"] }),
  bend: S.num("Curve the title along an arc, degrees of a circle: 90 a gentle arch, -90 a smile, 360 a full circle, 0 straight. Ends vertical", { minimum: -MAX_BEND, maximum: MAX_BEND }),
}, [], "The text's look; fields left out keep their value (or the default look for new text)");

/** A gradient's radial fields, shared by add_shape and set_shape. */
const RADIAL_FIELDS: Record<string, JsonSchema> = {
  kind: S.str("linear (default) or radial: from at the center to `to` at the rim, an ellipse fitting the box", { enum: ["linear", "radial"] }),
  x: S.num("Radial: the center's move from the box's middle, a fraction of its width (default 0)", { minimum: -2, maximum: 2 }),
  y: S.num("Radial: the center's move, a fraction of the box's height, down positive (default 0)", { minimum: -2, maximum: 2 }),
  radius: S.num("Radial: where `to` is reached, a fraction of the box's half size (default 1, its sides)", { minimum: 0.001, maximum: 10 }),
};

/** An audio visualizer's own fields (ADR-171), shared by
 * add_audio_visualizer and set_shape. */
const VISUALIZER_FIELDS: Record<string, JsonSchema> = {
  look: S.str("bars: thin bars up and down from a middle line, bass in the middle; line: a smooth curve over a soft fill; ring: bars around a circle, for an album cover or a portrait; dots: columns of cells like a level meter, bass at the left", { enum: [...SOUND_LOOKS] }),
  shows: S.str("spectrum (default): how loud each pitch is, bass to treble. waveform: how loud the sound was over the last moments, now in the middle and flowing outward; best for a voice", { enum: ["spectrum", "waveform"] }),
  sound_from: S.str("What it listens to: a clip's id (every piece of that file, so cutting it up later changes nothing) or a track's id. Default mix: the music and voices of the whole project, without sound effects and ambience"),
  bars: S.num(`Bars across, or around the ring; default by look, ${SOUND_LOOKS.map((l) => `${l} ${LOOKS[l].sound.bars}`).join(", ")}. For a line, how fine its curve is`, { minimum: 8, maximum: MAX_LEVELS }),
  thickness: S.num("A bar's share of its place, 0.05 thin .. 1 touching the next", { minimum: 0.05, maximum: 1 }),
  fall: S.num("Seconds a full bar takes to fall to nothing: 0.2 is nervous, 1 is calm. It always rises at once, on the frame of the sound", { minimum: 0.05, maximum: 2 }),
  hole: S.num("Ring: its empty middle's share of its size", { minimum: 0.2, maximum: 0.95 }),
  around_clip_id: S.str("Ring: fit it around this picture or video clip and pin it there. The clip is cut to a circle (unless it already has a circle mask) and made smaller if the ring would leave the frame"),
};

export const REGION_SCHEMA = S.obj(
  {
    x: S.num("Left edge, a fraction of the picture's width", { minimum: 0, maximum: 1 }),
    y: S.num("Top edge, a fraction of its height", { minimum: 0, maximum: 1 }),
    w: S.num("Width, a fraction of the picture's width", { minimum: 0.01, maximum: 1 }),
    h: S.num("Height, a fraction of its height", { minimum: 0.01, maximum: 1 }),
  },
  ["x", "y", "w", "h"],
);

function regionOf(v: unknown): Region {
  const r = v as Region;
  if (r.x + r.w > 1.0001 || r.y + r.h > 1.0001) throw new CommandError("a region must lie inside the picture: x + w and y + h at most 1");
  return r;
}

/** frame_region's place_at (ADR-123): where on the canvas a region's
 * center goes, a band showing where the picture runs out. */
const PLACE_AT_SCHEMA = S.obj(
  {
    x: S.num("Across the canvas from its center: -0.5 left edge .. 0.5 right edge; default 0", { minimum: -0.5, maximum: 0.5 }),
    y: S.num("Down the canvas from its center: -0.5 top .. 0.5 bottom; default 0", { minimum: -0.5, maximum: 0.5 }),
  },
  [],
  "Put the region's center at this point of the canvas (fractions from its center) at any zoom, instead of sliding the picture back from its edges; a band shows where the picture runs out",
);

const placeAt = (v: unknown): { x: number; y: number } | undefined => {
  if (v === undefined) return undefined;
  const o = v as { x?: number; y?: number };
  return { x: o.x ?? 0, y: o.y ?? 0 };
};

/** Pinning an overlay to footage (ADR-120). */
const ANCHOR_SCHEMA = S.obj(
  {
    clip_id: S.str("The clip whose picture it follows (the screen recording or shot under it), on the same timeline"),
    x: S.num("The point across that clip's source picture: 0 its left edge, 1 its right (frame_region's units)", { minimum: -1, maximum: 2 }),
    y: S.num("The point down it: 0 its top, 1 its bottom", { minimum: -1, maximum: 2 }),
  },
  ["clip_id", "x", "y"],
  "Pin it to a point of a clip's picture instead of giving x and y: its center goes there and follows that clip's position, scale and keys (frame_region zooms and pans included) through later edits",
);

/** A point anchor from an agent's `anchor`, for clip `self`. */
function anchorArg(p: Project, v: unknown, self = ""): Anchor {
  const a = v as { clip_id: string; x: number; y: number };
  const problem = anchorProblem(p, self, String(a.clip_id));
  if (problem) throw new CommandError(problem);
  return { clipId: String(a.clip_id), keys: [{ f: 0, x: Number(a.x), y: Number(a.y) }] };
}

/** A style from an agent: the box parts get defaults, and an empty color
 * removes one, as an empty highlight does. */
function styleFrom(base: Partial<TextStyle>, given: Partial<TextStyle>): Partial<TextStyle> {
  const s: Partial<TextStyle> = { ...base, ...given };
  // An agent may send only a color; the rest keeps its size or a default.
  const g = given as { background?: object; stroke?: object; shadow?: object };
  if (g.background) s.background = { padding: 16, radius: 8, ...base.background, ...g.background } as TextStyle["background"];
  if (g.stroke) s.stroke = { width: 4, ...base.stroke, ...g.stroke } as TextStyle["stroke"];
  if (g.shadow) s.shadow = { blur: 8, x: 0, y: 3, ...base.shadow, ...g.shadow } as TextStyle["shadow"];
  const g2 = given as { stroke2?: object; glow?: object; gradient?: object; pill?: object };
  if (g2.stroke2) s.stroke2 = { width: 6, ...base.stroke2, ...g2.stroke2 } as TextStyle["stroke2"];
  if (g2.glow) s.glow = { blur: 24, ...base.glow, ...g2.glow } as TextStyle["glow"];
  if (g2.gradient) s.gradient = { angle: 0, ...base.gradient, ...g2.gradient } as TextStyle["gradient"];
  for (const k of ["background", "stroke", "stroke2", "shadow", "glow"] as const) if (s[k]?.color === "") delete s[k];
  if (s.gradient && (s.gradient.from === "" || s.gradient.to === "")) delete s.gradient;
  if (g2.pill) s.pill = { ...base.pill, ...g2.pill };
  if (s.pill?.color === "") delete s.pill.color;
  if (s.highlight === "") {
    delete s.highlight;
    // Off is off, unless the call asks for a way that needs no color.
    if (!given.highlightStyle) delete s.highlightStyle;
  }
  if ((given.highlightStyle === "pill" || given.highlightStyle === "color") && !s.highlight) s.highlight = HIGHLIGHT_COLOR;
  if (s.highlightStyle === "color") delete s.highlightStyle;
  if (s.accent === "") delete s.accent;
  if ((s.case as string) === "none") delete s.case;
  // A title runs in columns or along an arc: the one asked for ends the other.
  if ((s.vertical as string) === "none") delete s.vertical;
  if (given.bend && s.vertical && given.vertical) throw new CommandError("give vertical or bend, not both: a vertical title does not bend");
  if (given.bend) delete s.vertical;
  s.bend = s.vertical ? undefined : cleanBend(s.bend);
  if (s.bend === undefined) delete s.bend;
  // Bold is weight 700: setting bold alone clears a weight; a weight sets
  // bold to match, for readers that only know bold.
  if (given.weight !== undefined) {
    s.weight = Math.round(Math.min(900, Math.max(100, Number(given.weight))));
    s.bold = s.weight >= 600;
  } else if (given.bold !== undefined) delete s.weight;
  return s;
}

/** One ease vocabulary for every keyframe tool: the easing menu's presets
 * (keyframeEdit.ts) and a CSS cubic-bezier. */
const EASE_SCHEMA = S.str(`Curve toward the next keyframe: ${EASE_IDS.join(", ")}. fastIn is the modern expo-out (arrives fast, glides to rest); spring, elastic and bounce overshoot and settle`, { enum: EASE_IDS });
const BEZIER_SCHEMA: JsonSchema = { type: "array", items: { type: "number" }, description: "[x1, y1, x2, y2], a CSS cubic-bezier (x1 and x2 in 0..1, y may overshoot); overrides ease" };

/** The ease a command names: a preset, or a bezier, which wins. */
function easeArg(name: unknown, bezier: unknown): Ease | undefined {
  if (bezier !== undefined) {
    const b = bezier as number[];
    if (b.length !== 4 || b[0] < 0 || b[0] > 1 || b[2] < 0 || b[2] > 1) throw new CommandError("bezier must be [x1, y1, x2, y2] with x1 and x2 in 0..1");
    return [b[0], b[1], b[2], b[3]];
  }
  return name === undefined ? undefined : easeById(String(name));
}

// ---- the registry ------------------------------------------------------------------

function editSchema(): JsonSchema {
  return { type: "array", description: "Edit points; select both sides of a touching cut for a roll", items: S.obj({ clip_id: S.str("Clip id"), edge: S.str("Selected edge", { enum: ["start", "end"] }) }, ["clip_id", "edge"]) };
}
function runEdits(p: Project, a: Record<string, unknown>, target: { to: number } | { by: number }, report?: CommandReport): Project {
  const edges = (a.edits as { clip_id: Id; edge: EditPoint["edge"] }[]).map((e) => ({ clipId: e.clip_id, edge: e.edge }));
  if (!edges.length) throw new CommandError("Select at least one edit point");
  for (const e of edges) clipOrThrow(p, e.clipId);
  const r = moveEdits(p, edges, target, a.ripple === true);
  if (report) report.edits = r.edges.map((e) => ({ ...e, seconds: framesToSeconds(e.frame, p.fps) }));
  return r.project;
}

export const STREAM_REGION_SCHEMA: JsonSchema = { type: "object", description: "Source region in fractions; x/y its top-left corner, positive w/h inside the picture", properties: {
  x: { type: "number", minimum: 0, maximum: 1, description: "Left edge as a fraction of source width" },
  y: { type: "number", minimum: 0, maximum: 1, description: "Top edge as a fraction of source height" },
  w: { type: "number", minimum: 0.0001, maximum: 1, description: "Fraction of source width" },
  h: { type: "number", minimum: 0.0001, maximum: 1, description: "Fraction of source height" },
}, required: ["x", "y", "w", "h"], additionalProperties: false };

/** The built-in sounds a command lands with, whose files are made before it
 * runs (automation.exec, the library): a callout's clicks (ADR-120), a
 * chat's messages, a name card's shutter and hit (ADR-154). */
export function commandSounds(name: string, args: unknown): string[] {
  const a = (args ?? {}) as { sound?: unknown; to?: { sound?: unknown }[]; messages?: { from?: unknown }[] };
  if (name === "add_callout") return a.sound === true || (Array.isArray(a.to) && a.to.some((t) => t?.sound === true)) ? ["click"] : [];
  if (a.sound === false) return [];
  if (name === "add_chat") return Array.isArray(a.messages) ? [...new Set(a.messages.map((m) => (m?.from === "me" ? "messageSent" : "messageReceived")))] : [];
  return name === "add_name_card" ? ["shutter", "impact"] : [];
}

/** Run an element's builder (lib/elements.ts), its problems as command
 * errors, and place its sounds when `sound` asks for them. */
function element(p: Project, report: CommandReport | undefined, make: () => Made, sound = false): Project {
  let r: Made;
  try {
    r = make();
  } catch (e) {
    throw e instanceof ElementError ? new CommandError(e.message) : e;
  }
  const notes = [...r.notes];
  let q = r.project;
  if (sound && r.cues.length) {
    const files = new Map(r.cues.flatMap((c) => {
      const a = p.assets.find((x) => x.kind === "audio" && x.sound?.id === c.name);
      return a ? [[c.name, a] as const] : [];
    }));
    if (r.cues.every((c) => files.has(c.name))) q = placeSounds(q, r.cues.map((c) => ({ name: c.name, at: framesToSeconds(c.frame, p.fps), volume: c.volume })), files, 0).project;
    else notes.push(`It is silent: its sounds are made when the command runs on its own, not inside a batch. Add them with add_sound_effect sounds ${JSON.stringify(r.cues.map((c) => ({ name: c.name, at: +framesToSeconds(c.frame, p.fps).toFixed(2), volume: c.volume })))}.`);
  }
  if (report && notes.length) (report.notes ??= []).push(...notes);
  return q;
}

export const COMMANDS: Command[] = [
  {
    name: "paste_attributes",
    description: "Copy selected groups from a source clip to targets. Replaces those settings/keyframes; effects append by default. Keeps timing/source offsets and respects locks.",
    input: S.obj({ source_clip_id: S.str("Source clip"), clip_ids: S.ids("Target clips"), groups: { type: "array", items: S.str("Group", { enum: [...ATTRIBUTE_GROUPS] }), description: `Which attributes to paste: ${ATTRIBUTE_GROUPS.join(", ")}` }, replace_effects: S.bool("Replace target effect stacks") }, ["source_clip_id", "clip_ids", "groups"]),
    run: (p, a) => pasteAttributes(p, a.clip_ids as string[], copyAttributes(p, String(a.source_clip_id)), a.groups as AttributeGroup[], a.replace_effects === true),
  },
  {
    name: "apply_effect_preset",
    description: "Append a serialized effect preset (id, name, stack with effects/keyframes/fps) to visual clips. Validates catalog parameters, remaps effect IDs and converts animation timing.",
    input: S.obj({ clip_ids: S.ids("Target clips"), preset_json: S.str("Effect preset JSON") }, ["clip_ids", "preset_json"]),
    run: (p, a) => applyEffectPreset(p, a.clip_ids as string[], JSON.parse(String(a.preset_json))),
  },
  {
    name: "edit_media_folder",
    description: "Create, rename or delete a virtual media folder. Deleting unfiles its media; source files and clips are preserved.",
    input: S.obj({ action: S.str("Operation", { enum: ["create", "rename", "delete"] }), name: S.str("Folder name"), new_name: S.str("New name for rename") }, ["action", "name"]),
    run: (p, a) => editFolder(p, a.action as "create" | "rename" | "delete", String(a.name), a.new_name as string | undefined),
  },
  {
    name: "organize_media",
    description: "Set virtual folder membership and/or favorite status for imported assets. An empty folder name unfiles media; does not move source files.",
    input: S.obj({ asset_ids: S.ids("Assets"), folder: S.str("Existing folder, or empty to unfile"), favorite: S.bool("Favorite status") }, ["asset_ids"]),
    run: (p, a) => organizeMedia(p, a.asset_ids as string[], { ...(typeof a.folder === "string" ? { folder: a.folder } : {}), ...(typeof a.favorite === "boolean" ? { favorite: a.favorite } : {}) }),
  },
  {
    name: "remove_media",
    description: "Remove imported media from the project; the files on disk stay. Media a clip uses is refused unless remove_clips=true, which deletes those clips too. unused=true removes every file no clip uses.",
    input: S.obj({ asset_ids: S.ids("Assets"), unused: S.bool("Remove all media no clip uses"), remove_clips: S.bool("Also delete the clips that use it") }),
    run: (p, a) => {
      const ids = a.unused === true ? unusedMedia(p) : ((a.asset_ids as string[] | undefined) ?? []);
      if (!ids.length) throw new CommandError(a.unused === true ? "No media is unused." : "Name the media to remove.");
      return removeMedia(p, ids, a.remove_clips === true);
    },
  },
  {
    name: "relink_media",
    description: "Relink every use of an asset to another imported asset's source. Preserves edits and identity; requires compatible streams and duration. Undoable.",
    input: S.obj({ asset_id: S.str("Original asset"), replacement_asset_id: S.str("Imported replacement asset") }, ["asset_id", "replacement_asset_id"]),
    run: (p, a) => {
      const replacement = p.assets.find((asset) => asset.id === a.replacement_asset_id);
      if (!replacement) throw new CommandError("Import the replacement first.");
      return relinkAsset(p, String(a.asset_id), replacement);
    },
  },
  {
    name: "set_project",
    description: "Change project settings: name, canvas size (pixels), frame rate, background color, master volume.",
    input: S.obj({
      name: S.str("Project name"),
      width: { type: "integer", minimum: 16, maximum: 8192, description: "Canvas width in pixels" },
      height: { type: "integer", minimum: 16, maximum: 8192, description: "Canvas height in pixels" },
      background: S.str("CSS hex color behind all layers"),
      master_volume: S.num("Master linear gain; 1 is unity", { minimum: 0, maximum: 4 }),
      fps: S.str("Frame rate; clips keep their times", { enum: FPS_PRESETS.map((f) => f.label) }),
    }),
    run: (p, a) => {
      const rate = a.fps === undefined ? undefined : FPS_PRESETS.find((f) => f.label === String(a.fps));
      if (a.fps !== undefined && !rate) throw new CommandError(`fps must be one of ${FPS_PRESETS.map((f) => f.label).join(", ")}`);
      const q = {
        ...p,
        ...(a.master_volume !== undefined ? { masterVolume: Number(a.master_volume) } : {}),
        ...(a.name !== undefined ? { name: String(a.name) } : {}),
        ...(a.width !== undefined ? { width: Number(a.width), canvasFixed: true } : {}),
        ...(a.height !== undefined ? { height: Number(a.height), canvasFixed: true } : {}),
        ...(a.background !== undefined ? { background: String(a.background) } : {}),
      };
      return rate ? ops.setFps(q, rate.fps) : q;
    },
  },
  {
    name: "add_track",
    description: "Add an empty video (visual) or audio track. Video tracks stack above existing ones, under a row of captions on top (captions stay the top layer; edit_track move above_track_id puts a track over them); audio tracks go at the bottom. role makes an audio track a stem: dialog, music, effects or ambience (measure_loudness, preview_audio and new sounds go by it).",
    input: S.obj({ kind: S.str("Track kind", { enum: ["video", "audio"] }), name: S.str("Track name"), role: S.str("Audio tracks: the stem it is", { enum: TRACK_ROLES }) }, ["kind"]),
    run: (p, a) => {
      if (a.role !== undefined && a.kind !== "audio") throw new CommandError("role is for audio tracks");
      return ops.addTrack(p, { ...createTrack(a.kind === "audio" ? "audio" : "video", String(a.name ?? (a.kind === "audio" ? "Audio" : "Overlay"))), ...(a.role !== undefined ? { role: a.role as Track["role"] } : {}) });
    },
  },
  {
    name: "update_track",
    description: "Mute, solo, hide, lock, rename, resize, color, or set the volume, pan or role of a track. role (audio tracks: dialog, music, effects, ambience) says which stem it is; a track without one is judged by its files (a spoken line is dialog, a sound effect effects, an imported song music), never by its name.",
    input: S.obj(
      {
        track_id: S.str("Track id"),
        name: S.str("New name"),
        muted: S.bool("Mute the track's sound"),
        hidden: S.bool("Hide the track's picture"),
        locked: S.bool("Prevent edits"),
        volume: S.num("Linear gain, 1 = unchanged", { minimum: 0, maximum: 4 }),
        pan: S.num("-1 left .. 1 right, added to each clip's pan", { minimum: -1, maximum: 1 }),
        solo: S.bool("While any track is soloed, only soloed tracks sound"),
        color: S.str("Track tint; a clip label takes precedence; none clears it", { enum: ["none", ...Object.keys(CLIP_LABELS)] }),
        height: S.str("Row height on the timeline", { enum: ["small", "normal", "large"] }),
        role: S.str("Audio tracks: the stem it is (auto clears it: judged by its files)", { enum: [...TRACK_ROLES, "auto"] }),
      },
      ["track_id"],
    ),
    run: (p, a) => {
      const { track_id, height, color, role, ...patch } = a;
      const t = trackOrThrow(p, track_id);
      if (role !== undefined && t.kind !== "audio") throw new CommandError("role is for audio tracks");
      if (role !== undefined) p = ops.updateTrack(p, t.id, { role: role === "auto" ? undefined : (role as Track["role"]) });
      // "normal" clears the field (undefined is dropped when saved).
      return ops.updateTrack(p, String(track_id), { ...patch, ...(color !== undefined ? { color: color === "none" ? undefined : color } : {}), ...(height ? { height: height === "normal" ? undefined : height } : {}) } as Partial<Track>);
    },
  },
  {
    name: "delete_track",
    description: "Remove a track and its clips. The main track stays.",
    input: S.obj({ track_id: S.str("Track id") }, ["track_id"]),
    run: (p, a) => {
      const t = trackOrThrow(p, a.track_id);
      if (t.main) throw new CommandError("the main track cannot be deleted");
      if (t.locked) throw new CommandError("the track is locked");
      return { ...p, tracks: p.tracks.filter((x) => x.id !== t.id) };
    },
  },
  {
    name: "add_media_clip",
    description: "Place an imported asset (video, audio or image) on the timeline. Omit track_id to let the editor choose (main track if free, otherwise an overlay/audio track). Overwrite reports overwritten: [{id, kind, what: removed or trimmed}]. Use another track to preserve existing clips. Default fit shows the whole source with transparent bands; use fit fill for cutaways that cover an interview, or blur for a covering blurred background.",
    input: S.obj(
      {
        asset_id: S.str("Asset id, from import_media or describe_project"),
        start: S.num("Timeline position in seconds", { minimum: 0 }),
        duration: S.num("Length in seconds; defaults to the whole source (one loop for animated images, 5 s for stills)", { minimum: 0.001 }),
        fit: S.str("Picture fitting: fit (default) shows the whole image, fill covers the canvas by cropping edges, blur fits over a covering blurred copy", { enum: ["fit", "fill", "blur"] }),
        in: S.num("Seconds into the source where the clip begins", { minimum: 0 }),
        track_id: S.str("Track id"),
        mode: S.str("overwrite replaces what is under the clip; insert pushes later clips right", { enum: ["overwrite", "insert"] }),
        volume: S.num("Its sound's level: 1 as recorded (default), 0 silent (a cutaway over someone talking)", { minimum: 0 }),
      },
      ["asset_id", "start"],
    ),
    run: (p, a, report) => {
      const asset = ops.getAsset(p, String(a.asset_id));
      if (!asset) throw new CommandError(`no asset with id ${a.asset_id}`);
      if (a.fit !== undefined && asset.kind === "audio") throw new CommandError("fit applies to video and images, not audio");
      let clip = clipForAsset(asset, f(p, a.start), p.fps);
      // A picture has no sound: volume on one is nothing to refuse.
      if (a.volume !== undefined && "volume" in clip) clip = { ...clip, volume: Number(a.volume) } as Clip;
      if (a.in !== undefined && clip.type === "image" && asset.animated) clip = { ...clip, imageIn: Number(a.in) };
      if (a.in !== undefined && "in" in clip) clip = { ...clip, in: Number(a.in) } as Clip;
      const room = ops.sourceFrames(p, clip);
      if (room < 1 && a.in !== undefined) throw new CommandError(`in ${Number(a.in)} s is past the end of ${asset.name} (${+ops.sourceSeconds(p, clip as ops.TimedClip).toFixed(3)} s)`);
      const wanted = a.duration !== undefined ? span(p, a.start, a.duration) : clip.duration;
      clip = { ...clip, duration: Math.max(1, Math.min(wanted, room === Infinity ? wanted : room)) } as Clip;
      if ((clip.type === "video" || clip.type === "image") && asset.width && asset.height) {
        const cover = Math.max(p.width / asset.width, p.height / asset.height) / Math.min(p.width / asset.width, p.height / asset.height);
        if (a.fit === "fill") clip = { ...clip, transform: { ...clip.transform, scale: cover } };
        else if (a.fit === "blur") clip = { ...clip, canvas: { type: "blur", amount: 40 } };
        else if (cover > 1.005 && report) (report.notes ??= []).push("Default fit shows the whole source; its transparent bands can expose lower tracks. Use add_media_clip fit fill for a covering cutaway, fit blur for a covering background, or frame_region mode fill on this clip.");
      }
      const [q, trackId] = landingTrack(p, clip, a.track_id);
      // A cutaway brings its reel's sound with it: a blind test's film played
      // two reels' music under the interview until a loudness check showed it.
      if (report && clip.type === "video" && asset.hasAudio && a.volume === undefined && trackId !== ops.mainTrack(q)?.id)
        (report.notes ??= []).push("This clip's own sound plays too (volume 1). Over someone talking, a cutaway is silent or low: set_param volume 0 on it (0.1 to 0.2 to keep a little), or pass volume with add_media_clip.");
      return closeFrameGap(ops.addClip(q, trackId, clip, a.mode === "insert" ? "insert" : "overwrite"), trackId, clip.id, a, report);
    },
  },
  {
    name: "add_slideshow",
    description: "Lay pictures (or video clips) end to end as a slideshow in one call: each is on for seconds_each (or they share duration equally), filling the frame, with a slow steady Ken Burns move (a push in, a drift, a pull out, a drift back, in turn, so no two neighbors move alike) and a transition at every cut. For photo montages, recaps and runs of b-roll. It goes at start on the main track (default: after what is there), or on track_id, over whatever is there. Each picture is an ordinary clip afterwards: frame_region reframes one on what matters in it, set_transition changes a cut, trim_clip a length. For pictures cut on the music use cut_to_beats instead, then frame_region. Example: {asset_ids: ['a_1', 'a_2', 'a_3'], seconds_each: 3.5}.",
    input: S.obj(
      {
        asset_ids: S.ids("Pictures or videos, in the order shown (an id may repeat)"),
        start: S.num("Timeline seconds; default the end of the track it goes on", { minimum: 0 }),
        seconds_each: S.num("Seconds each one is on; default 3", { minimum: 0.2 }),
        duration: S.num("Instead of seconds_each: seconds for the whole slideshow, shared equally", { minimum: 0.5 }),
        motion: S.str("ken_burns (default): a slow move on each; none: still", { enum: ["ken_burns", "none"] }),
        transition: S.str("The transition at every cut; default dissolve", { enum: [...Object.keys(TRANSITIONS), "none"] }),
        transition_seconds: S.num("Seconds each transition takes; default 0.5, at most a third of the shorter picture", { minimum: 0.05 }),
        fit: S.str("fill (default) covers the frame; fit shows all of each picture, with bands; blur fits it over a blurred copy of itself", { enum: ["fill", "fit", "blur"] }),
        track_id: S.str("Video track id; default the main track"),
      },
      ["asset_ids"],
    ),
    run: (p, a, report) => {
      const ids = a.asset_ids as Id[];
      if (!ids.length) throw new CommandError("asset_ids needs at least one picture");
      if (a.duration !== undefined && a.seconds_each !== undefined) throw new CommandError("give seconds_each (each picture) or duration (the whole slideshow), not both");
      for (const id of ids) {
        const asset = ops.getAsset(p, id);
        if (!asset) throw new CommandError(`no asset with id ${id}`);
        if (asset.kind === "audio") throw new CommandError(`${asset.name} is sound only: a slideshow takes pictures and videos`);
      }
      const track = a.track_id !== undefined ? trackOrThrow(p, a.track_id) : ops.mainTrack(p);
      if (track.kind !== "video") throw new CommandError(`track ${track.id} is an audio track`);
      const each = a.duration !== undefined ? Number(a.duration) / ids.length : Number(a.seconds_each ?? 3);
      const fit = a.fit ?? "fill";
      let q = p, cursor = a.start !== undefined ? f(p, a.start) : ops.timelineEnd([track]);
      const made: Clip[] = [];
      ids.forEach((asset_id, i) => {
        const before = new Set(q.tracks.flatMap((t) => t.clips.map((c) => c.id)));
        // Each starts where the one before really ended: a video shorter than its turn leaves no gap.
        q = COMMAND_INDEX.get("add_media_clip")!.run(q, { asset_id, start: framesToSeconds(cursor, p.fps), duration: each, fit, track_id: track.id });
        const clip = q.tracks.flatMap((t) => t.clips).find((c) => !before.has(c.id))!;
        if (a.motion !== "none") {
          const [from, to] = KEN_BURNS[i % KEN_BURNS.length];
          q = frameMoves(q, clip.id, [{ region: from, f: 0 }, { region: to, f: clip.duration - 1, ease: "linear" }], fit === "fill" ? "fill" : "fit");
        }
        made.push(clip);
        cursor = ops.clipEnd(clip);
      });
      if (a.transition !== "none") {
        made.slice(0, -1).forEach((c, i) => {
          const frames = Math.max(2, Math.min(f(p, a.transition_seconds ?? 0.5), Math.floor(Math.min(c.duration, made[i + 1].duration) / 3)));
          q = ops.setTransition(q, c.id, { type: String(a.transition ?? "dissolve"), duration: frames });
        });
      }
      if (report) (report.notes ??= []).push(`${made.length} picture${made.length === 1 ? "" : "s"} from ${+framesToSeconds(made[0].start, p.fps).toFixed(3)} to ${+framesToSeconds(cursor, p.fps).toFixed(3)} s on ${track.name}.`);
      return q;
    },
  },
  {
    name: "add_text",
    description: "Add a text (title) clip. Position x/y are offsets from the canvas center as fractions of its width/height (y=0.35 is near the bottom). It lands above everything at that time (titles, shapes, a grade or beat hits), sharing a free titles track when one is there; on track_id it goes where asked, and the answer notes an adjustment layer above it (its grade or zoom applies to the title too). Overwrite reports overwritten: [{id, kind, what: removed or trimmed}]. Use another track to preserve existing clips. Lines wrap inside the title-safe area by default (style.maxWidth): a centered title within 90% of the width, on 9:16 within the column the apps' buttons leave, one off center within twice the room on its nearer side; \\n in text breaks a line where you choose.",
    input: S.obj(
      {
        text: S.str("The words to show; \\n for line breaks"),
        start: S.num("Seconds", { minimum: 0 }),
        duration: S.num("Seconds", { minimum: 0.001 }),
        x: S.num("Horizontal offset, -0.5..0.5"),
        y: S.num("Vertical offset, -0.5..0.5"),
        style: TEXT_STYLE_SCHEMA,
        role: S.str("Style it from the brand kit (set_brand) first, then apply style on top: headline (heading font, about 9% of the frame high, with a shadow), subhead, body, label (small capitals in the accent color), cta (a pill button in the primary color) or badge (a box in the accent color)", { enum: TEXT_ROLES }),
        track_id: S.str("Track id; default above everything at that time"),
        anchor: ANCHOR_SCHEMA,
      },
      ["text", "start", "duration"],
    ),
    run: (p, a, report) => {
      if (a.anchor !== undefined && (a.x !== undefined || a.y !== undefined)) throw new CommandError("give x and y, or anchor (which places it), not both");
      const base = a.role ? roleStyle(brandOf(p), a.role as TextRole, typeScale(p.width, p.height), minTextSize(p.width, p.height)) : {};
      const style = styleFrom(base, (a.style ?? {}) as Partial<TextStyle>);
      // A long line wraps inside the safe area where it stands, instead of
      // running off the frame (9:16: off the apps' column).
      style.maxWidth ??= style.vertical ? columnWrap(p, Number(a.y ?? 0)) : titleWrap(p, Number(a.x ?? 0));
      let clip: Clip = createTextClip(String(a.text), f(p, a.start), span(p, a.start, a.duration), style);
      clip = { ...clip, transform: { ...clip.transform, x: Number(a.x ?? 0), y: Number(a.y ?? 0) }, ...(a.anchor !== undefined ? { anchor: anchorArg(p, a.anchor) } : {}) } as Clip;
      // Above everything showing then, as add_shape and stickers land: a
      // text added after its button went under it, on a free track below
      // the grade (Claude film test 2, ADR-116).
      if (a.track_id === undefined) return placeOnTop(p, clip, "Titles");
      const q = ops.addClip(p, trackFor(p, clip, a.track_id), clip);
      noteUnderAdjustment(q, clip.id, "a title", report);
      return q;
    },
  },
  // ---- ads: the brand kit and ad elements (lib/brandKit.ts, lib/ads.ts) ----
  {
    name: "set_brand",
    description:
      "Set the project's brand kit, which add_text's role and add_ad_element draw with, so every part of an ad agrees: colors by role (CSS colors), a heading and a body font (at most two families), logo pictures by variant (asset ids from import_media; a PNG with transparency works best), the brand's name, website and tagline. Only what is given changes; an empty string removes a logo, name, url or tagline; reset clears the kit. describe_project shows it. Example: {primary: '#ff3366', accent: '#ffd23f', background: '#14101f', heading_font: 'Arial Black', body_font: 'Segoe UI', logo: 'a_123', url: 'shop.example.com'}.",
    input: S.obj({
      name: S.str("Brand name (a wordmark when there is no logo)"),
      primary: S.str("Main color: buttons, bars"),
      secondary: S.str("Second color: panels, a lower third's second line"),
      accent: S.str("Highlight color: badges, labels, marker sweeps"),
      background: S.str("Behind end cards and text boxes (usually dark)"),
      text: S.str("Text over footage and the background (usually white)"),
      heading_font: S.str("Font family for headlines, buttons, badges"),
      body_font: S.str("Font family for everything else"),
      logo: S.str("Main logo: an image asset id"),
      logo_light: S.str("Logo for dark backgrounds: an image asset id"),
      logo_dark: S.str("Logo for light backgrounds: an image asset id"),
      logo_icon: S.str("The mark alone: an image asset id"),
      url: S.str("Website shown on end cards, e.g. shop.example.com"),
      tagline: S.str("A short line: end cards and lower thirds use it by default"),
      reset: S.bool("Clear the brand kit (then apply the rest of this call)"),
    }),
    run: (p, a) => {
      const q = a.reset === true ? (({ brand: _, ...rest }) => rest as Project)(p) : p;
      const str = (v: unknown) => (v === undefined ? undefined : String(v));
      try {
        const brand = patchBrand(q, {
          name: str(a.name),
          url: str(a.url),
          tagline: str(a.tagline),
          colors: { primary: str(a.primary), secondary: str(a.secondary), accent: str(a.accent), background: str(a.background), text: str(a.text) },
          fonts: { heading: str(a.heading_font), body: str(a.body_font) },
          logos: { main: str(a.logo), light: str(a.logo_light), dark: str(a.logo_dark), icon: str(a.logo_icon) },
        });
        return { ...q, brand };
      } catch (e) {
        throw new CommandError(e instanceof Error ? e.message : String(e));
      }
    },
  },
  {
    name: "apply_brand",
    description:
      "Restyle clips with the brand kit, keeping their words, timing and place. Titles: with role, that role's whole look and size (headline, subhead, body, label, cta, badge, as add_text's role); without, only fonts and colors change (the heading font for bold display type; a box takes the primary color with a readable label; plain type the brand's text color; glows, gradients, sweeps and spoken-word highlights the accent). Solid color clips: role primary, secondary, accent, background or text sets their color (default primary).",
    input: S.obj({ clip_ids: S.ids("Text or color clips"), role: S.str("A text role, or a color role for solids", { enum: [...TEXT_ROLES, ...COLOR_ROLES] }) }, ["clip_ids"]),
    run: (p, a) => {
      const b = brandOf(p);
      const k = typeScale(p.width, p.height);
      for (const id of a.clip_ids as Id[]) {
        const { clip, track } = clipOrThrow(p, id);
        if (track.locked) throw new CommandError(`track ${track.name} is locked`);
        const role = a.role as string | undefined;
        if (clip.type === "text") {
          if (role && !TEXT_ROLES.includes(role as TextRole)) throw new CommandError(`${role} is a color role; titles take ${TEXT_ROLES.join(", ")}`);
          p = ops.updateClip(p, clip.id, (c) => ({ ...c, style: brandedStyle((c as TextClip).style, b, role as TextRole | undefined, k, minTextSize(p.width, p.height)) }) as Clip);
        } else if (clip.type === "color") {
          if (role && !COLOR_ROLES.includes(role as ColorRole)) throw new CommandError(`${role} is a text role; solids take ${COLOR_ROLES.join(", ")}`);
          p = ops.updateClip(p, clip.id, (c) => ({ ...c, color: b.colors[(role as ColorRole | undefined) ?? "primary"] }) as Clip);
        } else throw new CommandError(`${clip.type} clips have no brand colors; the brand restyles titles and solid colors`);
      }
      return p;
    },
  },
  {
    name: "add_ad_element",
    description:
      "Add a finished title element that fits its words: a speaker's name and role (lower_third), a closing card (end_card), and an ad's badge, button and logo reveal. Built in the brand kit's colors and fonts (set_brand first; neutral defaults otherwise), laid out inside the title-safe area (on 9:16, clear of the apps' buttons and captions) and clear of the captions showing then, animated in, its clips grouped on rows of their own above everything at that time and under the captions (no other clip shares them, so moving another track never reorders its parts). Elements: end_card (a solid card, background brand/primary/scrim/none, with the logo (or the brand name as a wordmark without a logo, unless logo none is asked), headline, subline (a line under it), a call-to-action button and the url; always centered; put it last; cta \"\" leaves the button out, for a film's end card: {element: 'end_card', headline: 'Earth, right now', subline: 'NASA Earth Science', cta: \"\", logo: 'none'}), lower_third (a name in a box over a title or role in the primary color; hold it 3 to 6 s), offer_badge (headline is the offer, e.g. '-30%' or '$49', in an accent box, tilted, pulsing; subline a small tag under it, e.g. 'Today only'), cta_button (a pill button, e.g. 'Shop now', pulsing; subline or url a line under it), logo_reveal (the logo pops in, optional glow flare and white flash, with headline or the brand name as a wordmark and the tagline). Centered elements sit on the frame's center line, a badge stays in its half, an element too big for its space is built smaller as a whole, and no text goes under the readable floor (4.5% of the frame's short side, 5% on a tall frame: size 49 on 16:9, 31 on 9:16). Every part is an ordinary clip to edit afterwards. Example: {element: 'end_card', start: 12, headline: 'Fresh roast, every morning', cta: 'Order now'}.",
    input: S.obj(
      {
        element: S.str("Which element", { enum: AD_ELEMENTS }),
        start: S.num("Timeline seconds", { minimum: 0 }),
        duration: S.num("Seconds; default end_card 3, lower_third 4, offer_badge 3, cta_button 3, logo_reveal 2.5", { minimum: 0.2 }),
        headline: S.str("end_card headline; lower_third name; offer_badge offer; logo_reveal wordmark (default the brand name when there is no logo)"),
        subline: S.str("lower_third title or role; end_card line under the headline; offer_badge tag; cta_button line under it; logo_reveal line under the wordmark (default the tagline)"),
        cta: S.str("Button words for end_card and cta_button; default 'Shop now'; \"\" on an end_card leaves the button out"),
        url: S.str("end_card and cta_button: website line; default the brand's url"),
        logo: S.str("Which logo variant: auto (light on dark, dark on light), main, light, dark, icon, or none. end_card and logo_reveal draw one by default (auto); lower_third only when given, left of the name and title and as tall as both; offer_badge and cta_button draw none and refuse it", { enum: ["auto", ...LOGO_VARIANTS, "none"] }),
        position: S.str("Where in the safe area: lower_third default bottom-left, offer_badge top-right, cta_button bottom, logo_reveal center (end_card is always centered)", { enum: SPOTS }),
        background: S.str("end_card (default brand) and logo_reveal (default none): brand background color, primary color, scrim (60% black over the footage) or none", { enum: ["brand", "primary", "scrim", "none"] }),
        glow: S.bool("logo_reveal: a glow that flares as the logo lands"),
        flash: S.bool("logo_reveal: a white flash as the logo lands"),
      },
      ["element", "start"],
    ),
    run: (p, a, report) => {
      const logo = a.logo as LogoVariant | "auto" | "none" | undefined;
      // A logo the element would not draw is refused, not dropped (ADR-121).
      if (logo && logo !== "none" && (a.element === "offer_badge" || a.element === "cta_button")) throw new CommandError(`${a.element} draws no logo: leave logo out (end_card, lower_third and logo_reveal draw one)`);
      if (logo && logo !== "auto" && logo !== "none" && !brandOf(p).logos?.[logo] && !brandOf(p).logos?.main) throw new CommandError("the brand kit has no logo: import one and set_brand logo first, or pass logo none");
      const r = addAdElement(p, a.element as AdElement, {
        start: f(p, a.start),
        ...(a.duration !== undefined ? { duration: span(p, a.start, a.duration) } : {}),
        headline: a.headline as string | undefined,
        subline: a.subline as string | undefined,
        cta: a.cta as string | undefined,
        url: a.url as string | undefined,
        logo,
        position: a.position as Spot | undefined,
        background: a.background as AdBackground | undefined,
        glow: a.glow === true,
        flash: a.flash === true,
      });
      if (report && r.notes.length) (report.notes ??= []).push(...r.notes);
      return r.project;
    },
  },
  {
    name: "add_social_card",
    description:
      "Add a social-style card over the footage: a comment being answered, a post, a notification, a direct message or a search being typed. One box that fits its words, generic on purpose (no app's logo or colors), readable on 9:16, 1:1 and 16:9, inside the safe area and above the captions showing then; it pops in over 0.2 s and fades out. comment: who and what they said in a bubble with their picture on its corner, the usual opening of a reply video. post: picture, name and handle over the text, with time and likes under it. notification: an icon with a title line and the text. message: a bubble in the accent color. search: a search box the text types itself into. The parts are ordinary clips in one group (transform_group moves it; delete_clips with all their ids removes it); a comment's and a message's box follow the text when it is edited, for the others add the card again. Example: {kind: 'comment', name: 'Maya', text: 'How is it that smooth?', likes: '1.2K', start: 0}.",
    input: S.obj(
      {
        kind: S.str("Which card", { enum: [...CARD_KINDS] }),
        text: S.str("What it says; a post reads best under 25 words"),
        name: S.str("Who wrote it, or the app a notification is from; cut with an ellipsis past one line"),
        handle: S.str("post: a line under the name, as '@maya'; the others use it when there is no name"),
        avatar: S.str("Image asset id for the picture; default the name's first letter on a color"),
        likes: S.str("As it should read: '1.2K' becomes '1.2K likes', other words stay"),
        time: S.str("As it should read: '2h', 'now'"),
        meta: S.str("Anything more on the small line, as '214 replies'"),
        start: S.num("Timeline seconds", { minimum: 0 }),
        duration: S.num("Seconds; default 2.7, longer when the words take longer to read", { minimum: 0.3 }),
        y: S.num("The card's middle, a fraction of the frame's height from the center (-0.5 top .. 0.5 bottom); default -0.2, kept inside the safe area", { minimum: -0.5, maximum: 0.5 }),
        theme: S.str("light (default) or dark", { enum: ["light", "dark"] }),
        accent: S.str("CSS color of a message's bubble, a notification's icon and the likes; default the brand's primary"),
      },
      ["kind", "text", "start"],
    ),
    run: (p, a, report) =>
      element(p, report, () =>
        addSocialCard(p, {
          kind: a.kind as CardKind,
          text: String(a.text),
          name: a.name as string | undefined,
          handle: a.handle as string | undefined,
          avatar: a.avatar as string | undefined,
          likes: a.likes as string | undefined,
          time: a.time as string | undefined,
          meta: a.meta as string | undefined,
          start: f(p, a.start),
          ...(a.duration !== undefined ? { duration: span(p, a.start, a.duration) } : {}),
          y: a.y as number | undefined,
          theme: a.theme as Theme | undefined,
          accent: colorArg(a.accent, "accent"),
        }),
      ),
  },
  {
    name: "add_chat",
    description:
      "Play a text conversation: bubbles come in one after another, theirs on the left and mine on the right, each pushing the ones before it up, with typing dots before theirs and a sound for each. Messages come 0.8 to 1.5 s apart, by how long the one before takes to read; interval sets one pace, and a message's at (timeline seconds) puts it on a word of a voiceover. A longer chat scrolls: bubbles pushed past the top fade out there. Every bubble is a text clip in one group, its box as large as its words; a message edited to more lines grows up over the one before, so for longer words add the chat again. The answer says when each message lands. Keep each message under 12 words. Example: {messages: [{from: 'them', text: 'Did it ship?'}, {from: 'me', text: 'An hour ago'}], name: 'Sam', start: 1}.",
    input: S.obj(
      {
        messages: { type: "array", maxItems: 60, description: "In order", items: S.obj({ from: S.str("me (right, accent color) or them (left)", { enum: ["me", "them"] }), text: S.str("What it says"), at: S.num("Timeline seconds it lands at; default after the one before", { minimum: 0 }) }, ["from", "text"]) },
        name: S.str("Who the chat is with, on a tag above it"),
        start: S.num("Timeline seconds", { minimum: 0 }),
        interval: S.num("Seconds between messages, in place of the reading pace", { minimum: 0.4, maximum: 10 }),
        typing: S.bool("Typing dots for half a second before each of theirs (default true)"),
        sound: S.bool("A sent and a received sound (default true). Made on this computer: inside a batch only when the project has them already"),
        theme: S.str("Their bubbles: light (default) or dark", { enum: ["light", "dark"] }),
        accent: S.str("CSS color of my bubbles; default the brand's primary"),
        y: S.num("The chat's middle, a fraction of the frame's height from the center; default the safe area's middle", { minimum: -0.5, maximum: 0.5 }),
      },
      ["messages", "start"],
    ),
    run: (p, a, report) =>
      element(
        p,
        report,
        () =>
          addChat(p, {
            messages: (a.messages as { from: "me" | "them"; text: string; at?: number }[]).map((m) => ({ from: m.from, text: m.text, ...(m.at !== undefined ? { at: f(p, m.at) } : {}) })),
            name: a.name as string | undefined,
            start: f(p, a.start),
            ...(a.interval !== undefined ? { interval: f(p, a.interval) } : {}),
            typing: a.typing !== false,
            theme: a.theme as Theme | undefined,
            accent: colorArg(a.accent, "accent"),
            y: a.y as number | undefined,
          }),
        a.sound !== false,
      ),
  },
  {
    name: "add_ranked_list",
    description:
      `Add a ranking or a list that fills in: the numbers stand in a column from the start and the items come in one at a time, a bar behind the one being talked about. Up to ${LIST_MAX} items in one type size that fits them all, a title in a box over them, on the left of the safe area so the footage stays in view. order down counts down to number 1 (items are still given 1 first); style ranked colors the first three gold, silver and bronze. Give each item its at (timeline seconds, when its clip or its line starts), else they come evenly over duration. All parts are text and shape clips in one group. Example: {title: 'Best ramen in town', items: [{text: 'Kojima', at: 9}, {text: 'Ten Ten', at: 5}, {text: 'Moto', at: 1}], start: 0, duration: 13, order: 'down', style: 'ranked'}.`,
    input: S.obj(
      {
        title: S.str("What is ranked; up to two lines"),
        items: { type: "array", maxItems: LIST_MAX, description: "Number 1 first; two or three words each read best", items: S.obj({ text: S.str("The item"), at: S.num("Timeline seconds it comes in at", { minimum: 0 }) }, ["text"]) },
        start: S.num("Timeline seconds", { minimum: 0 }),
        duration: S.num("Seconds; default 2 an item and one more", { minimum: 1 }),
        order: S.str("up: 1 comes in first (default); down: a countdown to 1", { enum: ["up", "down"] }),
        style: S.str("numbered (default) or ranked (1. 2. 3. in gold, silver and bronze)", { enum: ["numbered", "ranked"] }),
        y: S.num("The list's middle, a fraction of the frame's height from the center; default the safe area's middle", { minimum: -0.5, maximum: 0.5 }),
      },
      ["items", "start"],
    ),
    run: (p, a, report) =>
      element(p, report, () =>
        addRankedList(p, {
          title: a.title as string | undefined,
          items: (a.items as { text: string; at?: number }[]).map((x) => ({ text: x.text, ...(x.at !== undefined ? { at: f(p, x.at) } : {}) })),
          start: f(p, a.start),
          ...(a.duration !== undefined ? { duration: span(p, a.start, a.duration) } : {}),
          order: a.order as "up" | "down" | undefined,
          style: a.style as "numbered" | "ranked" | undefined,
          y: a.y as number | undefined,
        }),
      ),
  },
  {
    name: "add_name_card",
    description:
      "Introduce a person with a freeze frame: the shot holds at `at`, turns gray, and the name lands in big type with a shutter and a hit. When the clip has a matte (remove_background run on it before), the person stands out in color with a thick white outline; otherwise the whole held frame moves in slightly. The hold is inserted: the rest of the shot plays on after it. Pick a frame with the face clear and the eyes open (preview_media), and leave the lower third free. Example: {clip_id: 'c_1', at: 3.2, name: 'Ana Ruiz', role: 'Head baker'}.",
    input: S.obj(
      {
        clip_id: S.str("The video clip to freeze"),
        at: S.num("Timeline seconds of the frame to hold", { minimum: 0 }),
        name: S.str("The name"),
        role: S.str("A line under it"),
        seconds: S.num("How long it holds; default 2", { minimum: 0.8, maximum: 10 }),
        sound: S.bool("A shutter as it freezes and a hit as the name lands (default true). Made on this computer: inside a batch only when the project has them already"),
      },
      ["clip_id", "at", "name"],
    ),
    run: (p, a, report) => element(p, report, () => addNameCard(p, { clipId: clipOrThrow(p, a.clip_id).clip.id, at: f(p, a.at), name: String(a.name), role: a.role as string | undefined, duration: Math.max(2, f(p, a.seconds ?? 2)) }), a.sound !== false),
  },
  {
    name: "add_before_after",
    description:
      "Compare two pictures with a wipe: a white line crosses the frame, stops halfway with both showing, then goes on, each side named. before and after are asset ids or clip ids; a before clip stays where it is and is wiped over, an after clip is copied with its look (a graded copy of the same shot shows a grade). Both fill the frame, silent, grouped above everything but the captions. Example: {before: 'c_1', after: 'a_9', duration: 4, labels: ['Before', 'After']}.",
    input: S.obj(
      {
        before: S.str("Clip id (in place) or video or image asset id"),
        after: S.str("Clip id (a copy is used) or video or image asset id"),
        start: S.num("Timeline seconds; default where the before clip starts", { minimum: 0 }),
        duration: S.num("Seconds; default 4, at least 2.5 to be read", { minimum: 1 }),
        direction: S.str("The way the line travels; default right", { enum: [...WIPE_DIRECTIONS] }),
        labels: { type: "array", maxItems: 2, items: { type: "string" }, description: "The two names, before first; default Before and After; '' leaves one out" },
      },
      ["before", "after"],
    ),
    run: (p, a, report) => {
      const labels = a.labels as string[] | undefined;
      if (labels && labels.length !== 2) throw new CommandError("labels takes two: the before name, then the after name");
      return element(p, report, () => addBeforeAfter(p, { before: String(a.before), after: String(a.after), ...(a.start !== undefined ? { start: f(p, a.start) } : {}), ...(a.duration !== undefined ? { duration: f(p, a.duration) } : {}), direction: a.direction as WipeDirection | undefined, ...(labels ? { labels: labels as [string, string] } : {}) }));
    },
  },
  {
    name: "add_color_clip",
    description: "Add a solid color layer (backgrounds, flashes, title cards). Overwrite reports overwritten: [{id, kind, what: removed or trimmed}]. Use another track to preserve existing clips.",
    input: S.obj({ color: S.str("CSS color: '#ff3366', '#00000080' (with alpha, see-through), 'rgba(0,0,0,0.5)', 'white'"), start: S.num("Seconds", { minimum: 0 }), duration: S.num("Seconds", { minimum: 0.001 }), track_id: S.str("Track id") }, ["color", "start", "duration"]),
    run: (p, a) => {
      const clip = createColorClip(colorArg(a.color, "color")!, f(p, a.start), span(p, a.start, a.duration));
      const [q, trackId] = landingTrack(p, clip, a.track_id);
      return ops.addClip(q, trackId, clip);
    },
  },
  {
    name: "add_adjustment_clip",
    description: "Add an adjustment layer: its color settings, filter and effects apply to every layer below it for its duration. Without track_id it goes over all the footage of that time and under the titles.",
    input: S.obj({ start: S.num("Seconds", { minimum: 0 }), duration: S.num("Seconds", { minimum: 0.001 }), track_id: S.str("Track id") }, ["start", "duration"]),
    run: (p, a) => {
      const clip = createAdjustmentClip(f(p, a.start), span(p, a.start, a.duration));
      const [q, trackId] = landingTrack(p, clip, a.track_id);
      return ops.addClip(q, trackId, clip);
    },
  },
  {
    name: "split",
    description: "Cut clips at a time. Without clip_ids, cuts every clip under that time on unlocked tracks.",
    input: S.obj({ at: S.num("Seconds", { minimum: 0 }), clip_ids: S.ids("Only these clips") }, ["at"]),
    run: (p, a) => ops.splitAt(p, f(p, a.at), a.clip_ids as Id[] | undefined),
  },
  {
    name: "delete_clips",
    description: "Remove clips. ripple=true closes the gaps they leave on their tracks. A track this empties goes too, except the main one.",
    input: S.obj({ clip_ids: S.ids("Clips to remove"), ripple: S.bool("Close the gaps") }, ["clip_ids"]),
    run: (p, a) => {
      const next = ops.deleteClips(p, a.clip_ids as Id[], a.ripple === true);
      // Only those it emptied: one made empty is waiting for its clips.
      const empty = new Set(p.tracks.filter((t) => !t.clips.length).map((t) => t.id));
      return next === p ? p : { ...next, tracks: next.tracks.filter((t) => t.main || t.clips.length || empty.has(t.id)) };
    },
  },
  {
    name: "move_clip",
    description: "Move a clip to a time and (optionally) another track of the same kind. By default it overwrites whatever is under its new position and leaves a gap where it was. mode insert reorders instead (a ripple move): the gap it leaves closes and it is inserted at start, the clips from there on moving later, so a line or a shot changes place in the cut and nothing is lost. With insert, start is a time on the timeline as it is before the move: the start of the clip it should come before, or the end of the track to go last. What sits on the moved shot (its titles, its captions, its detached sound) goes with it.",
    input: S.obj({ clip_id: S.str("Clip id"), start: S.num("Seconds", { minimum: 0 }), track_id: S.str("Destination track id"), mode: S.str("overwrite (default) covers what is at start and leaves a gap behind; insert closes the gap and pushes the clips from start on later", { enum: ["overwrite", "insert"] }) }, ["clip_id", "start"]),
    run: (p, a, report) => {
      const loc = clipOrThrow(p, a.clip_id);
      if (a.mode === "insert") {
        const c = loc.clip, track = a.track_id !== undefined ? trackOrThrow(p, a.track_id) : loc.track;
        if (loc.track.locked || track.locked) throw new CommandError(`track ${(loc.track.locked ? loc.track : track).id} is locked`);
        if ((track.kind === "audio") !== (c.type === "audio")) throw new CommandError(`${c.id} is ${c.type === "audio" ? "an audio" : "a picture"} clip: it goes on ${c.type === "audio" ? "an audio" : "a video"} track`);
        const at = f(p, a.start);
        // Once it is lifted, everything after it is earlier by its length.
        const dest = track.id !== loc.track.id || at <= c.start ? at : Math.max(c.start, at - c.duration);
        return ops.addClip(ops.deleteClips(p, [c.id], true), track.id, { ...c, start: dest } as Clip, "insert");
      }
      const q = ops.moveClip(p, loc.clip.id, String(a.track_id ?? loc.track.id), f(p, a.start));
      // A title or graphic moved under a grade or a beat hit (ADR-116).
      const c = loc.clip;
      if (a.track_id !== undefined && (c.type === "text" || (c.type === "color" && c.shape) || (c.type === "compound" && !isFootage(q, c)))) noteUnderAdjustment(q, c.id, c.type === "text" ? "a title" : c.type === "compound" ? "a title card" : "a shape", report);
      return q;
    },
  },
  {
    name: "extend_edit",
    description: "Move selected start/end edges to timeline seconds. Both touching sides roll; single sides trim, leaving gaps unless ripple is true. Answers every landed frame and any source, neighbor, length or locked-track limit.",
    input: S.obj({ edits: editSchema(), to: S.num("Timeline seconds to extend to", { minimum: 0 }), ripple: S.bool("Shift later clips for single-edge trims; default false") }, ["edits", "to"]),
    run: (p, a, report) => runEdits(p, a, { to: f(p, a.to) }, report),
  },
  {
    name: "trim_edits",
    description: "Nudge selected edit edges together; touching opposite sides roll. by is integer frames by default; unit seconds converts by to timeline frames. Answers each landed edge and stop reason.",
    input: S.obj({ edits: editSchema(), by: S.num("Signed movement in frames (default) or seconds with unit seconds"), unit: S.str("Unit of by; default frames", { enum: ["frames", "seconds"] }), ripple: S.bool("Shift later clips for single-edge trims; default false") }, ["edits", "by"]),
    run: (p, a, report) => {
      if (a.unit !== "seconds" && !Number.isSafeInteger(a.by)) throw new CommandError("by must be integer frames, or use unit seconds");
      return runEdits(p, a, { by: a.unit === "seconds" ? f(p, a.by) : Number(a.by) }, report);
    },
  },
  {
    name: "edit_from_source",
    description: "Insert or overwrite source media using three/four-point marks (exclusive Outs). Source In/Out plus timeline In places that source range. A timeline range plus source In reads forward, or plus source Out backtimes. Four different-length marks require fit fill (constant speed) or trim (speed 1). Insufficient media rejects the whole edit. Returns sourceEdit with the made clip id and speed.",
    input: S.obj({ asset_id: S.str("Source asset id"), source_in: S.num("Source In seconds", { minimum: 0 }), source_out: S.num("Exclusive source Out seconds", { minimum: 0 }), timeline_in: S.num("Timeline In seconds; defaults to the playhead when neither timeline mark is given", { minimum: 0 }), timeline_out: S.num("Exclusive timeline Out seconds", { minimum: 0 }), mode: S.str("Placement operation", { enum: ["insert", "overwrite"] }), fit: S.str("Resolve four-point duration mismatch", { enum: ["fill", "trim"] }), track_id: S.str("Destination track id; default main video or first unlocked audio track") }, ["asset_id", "mode"]),
    run: (p, a, report) => commandError(() => {
      const asset = p.assets.find((x) => x.id === a.asset_id);
      if (!asset) throw new CommandError(`no asset with id ${a.asset_id}`);
      const r = placeSourceEdit(p, asset, 0, { sourceIn: a.source_in as number | undefined, sourceOut: a.source_out as number | undefined, timelineIn: a.timeline_in as number | undefined, timelineOut: a.timeline_out as number | undefined, fit: a.fit as "fill" | "trim" | undefined }, a.mode as ops.PlaceMode, a.track_id as Id | undefined);
      if (report) report.sourceEdit = { clip_id: r.clipId, speed: r.speed };
      return r.project;
    }),
  },
  {
    name: "trim_clip",
    description: "Move a clip's start or end edge to a time. Limited by the source media and neighbors (the answer says where it stopped and why); ripple=true shifts later clips instead of stopping at them. A picture whose sound is detached (after jl_cut) takes its sound along: the sound's same edge moves by the same amount, a J or L cut keeping its offset; trimming the audio clip itself moves the sound alone.",
    input: S.obj({ clip_id: S.str("Clip id"), edge: S.str("Which edge", { enum: ["start", "end"] }), to: S.num("Seconds", { minimum: 0 }), ripple: S.bool("Shift later clips") }, ["clip_id", "edge", "to"]),
    run: (p, a, report) => {
      const { clip } = clipOrThrow(p, a.clip_id);
      const edge = a.edge === "start" ? "start" : "end", ripple = a.ripple === true;
      const stop = ops.trimStop(p, clip.id, edge, f(p, a.to), ripple);
      if (stop && report) (report.notes ??= []).push(`Stopped at ${+framesToSeconds(stop.at, p.fps).toFixed(3)} s, not ${a.to} s: ${trimStopReason(p, clip, edge, stop.why)}.`);
      const q = ops.trimClip(p, clip.id, edge, f(p, a.to), ripple);
      // A picture's detached sound takes the same trim on the same edge, a
      // J or L cut keeping its offset: trimmed alone, the picture's ripple
      // left the next shot's sound blocked behind this one's, out of sync
      // (ADR-147). The sound's own trim still moves the sound alone.
      const mate = clip.type === "video" && clip.muted ? soundMate(p, clip) : undefined;
      const now = ops.findClip(q, clip.id)?.clip;
      if (!mate || !now || now.duration === clip.duration) return q;
      const by = edge === "end" ? now.duration - clip.duration : clip.duration - now.duration;
      return ops.trimClip(q, mate.id, edge, (edge === "end" ? ops.clipEnd(mate) : mate.start) + by, ripple);
    },
  },
  {
    name: "roll_edit",
    description: "Roll edit (the timeline's Roll tool): move the cut between a clip and the clip touching it to `to` (timeline seconds), the cut at its end by default (with the next clip) or at its start with edge start (with the clip before). One clip grows by what the other loses, so nothing else on the timeline moves: one call puts a cut on a beat, where two trim_clip calls had to come in the right order. Each clip keeps the pictures it shows at every other time; limited by both clips' source and by each keeping a frame (the answer says where it stopped and why). A cut with a gap at it has nothing to roll: trim_clip moves one edge.",
    input: S.obj({ clip_id: S.str("A clip on one side of the cut"), to: S.num("Timeline seconds the cut moves to", { minimum: 0 }), edge: S.str("Which of the clip's cuts: end (default, with the next clip) or start (with the clip before)", { enum: ["start", "end"] }) }, ["clip_id", "to"]),
    run: (p, a, report) => {
      const loc = clipOrThrow(p, a.clip_id);
      if (loc.track.locked) throw new CommandError(`track ${loc.track.id} is locked`);
      const start = a.edge === "start";
      const nb = loc.track.clips[loc.clipIndex + (start ? -1 : 1)];
      const s = (frames: number) => +framesToSeconds(frames, p.fps).toFixed(3);
      const cut = start ? loc.clip.start : ops.clipEnd(loc.clip);
      if (!nb || (start ? ops.clipEnd(nb) : nb.start) !== cut) {
        throw new CommandError(`no clip touches ${loc.clip.id}'s ${start ? "start" : "end"} at ${s(cut)} s (${nb ? `the ${start ? "one before ends" : "next starts"} at ${s(start ? ops.clipEnd(nb) : nb.start)} s` : `nothing is ${start ? "before" : "after"} it on its track`}): a roll moves a cut between two touching clips; trim_clip moves one edge`);
      }
      const [left, right] = start ? [nb, loc.clip] : [loc.clip, nb];
      const b = ops.rollBounds(p, left.id, right.id)!;
      const to = f(p, a.to);
      const [at, [clip, why]] = to < b.lo ? [b.lo, b.loBy] : to > b.hi ? [b.hi, b.hiBy] : [to, [left, "length" as ops.TrimStop]];
      if (at !== to && report) (report.notes ??= []).push(`Stopped at ${s(at)} s, not ${a.to} s: ${clip.id}: ${trimStopReason(p, clip, clip.id === left.id ? "end" : "start", why)}.`);
      return ops.rollEdit(p, left.id, right.id, to);
    },
  },
  {
    name: "jl_cut",
    description: "J cut or L cut (a split edit) at the cut between two video clips that touch: the sound's cut moves off the picture's, the way dialog, interviews and scene changes are cut so they do not feel chopped. by is where the sound's cut goes, in seconds from the picture's cut: positive is an L cut (the outgoing clip's sound runs on under the incoming picture: a speaker finishes the thought over what they describe), negative a J cut (the incoming clip's sound starts under the outgoing picture: the next scene is heard before it is seen); 0 makes the cut straight again. 0.3 to 1 s is usual. Each clip's sound moves to an audio clip of its own (grouped with its picture), the two on one audio track, and the cut between them rolls, so both stay in sync and nothing else moves; calling it again on the same cut moves the same sound cut. The sound that grows needs that much more of its file past the cut, and the answer says where it stopped and why. The join gets a 30 ms crossfade so it does not tick (set_crossfade on the first audio clip changes it). It answers the two audio clips; preview_audio hears the join. Keep the cut clear of words: the sound that shrinks loses that much of its head or tail.",
    input: S.obj(
      {
        clip_id: S.str("A video clip on one side of the cut"),
        by: S.num("Seconds from the picture's cut to the sound's: positive an L cut (outgoing sound runs on), negative a J cut (incoming sound starts early), 0 a straight cut", { minimum: -30, maximum: 30 }),
        edge: S.str("Which of the clip's cuts: end (default, with the next clip) or start (with the clip before)", { enum: ["start", "end"] }),
      },
      ["clip_id", "by"],
    ),
    run: (p, a, report) => {
      const loc = clipOrThrow(p, a.clip_id);
      if (loc.track.locked) throw new CommandError(`track ${loc.track.id} is locked`);
      const pair = cutNeighbors(p, loc.clip.id, a.edge === "start" ? "start" : "end");
      if (typeof pair === "string") throw new CommandError(pair);
      const [left, right] = pair;
      const by = Number(a.by);
      let r!: ReturnType<typeof splitEdit>;
      const q = commandError(() => (r = splitEdit(p, left.id, right.id, Math.sign(by) * f(p, Math.abs(by)))).project);
      if (report) {
        const s = (frames: number) => +framesToSeconds(Math.abs(frames), p.fps).toFixed(3);
        const d = r.at - r.cut;
        const [la, ra] = r.audio;
        (report.notes ??= []).push(
          d > 0 ? `L cut: ${left.id}'s sound (${la}) runs on ${s(d)} s under ${right.id}'s picture, where ${right.id}'s sound (${ra}) starts.`
          : d < 0 ? `J cut: ${right.id}'s sound (${ra}) starts ${s(d)} s before its picture, under ${left.id}, where ${left.id}'s sound (${la}) ends.`
          : `Straight cut: the sounds of ${left.id} and ${right.id} (${la}, ${ra}) meet at the picture's cut.`,
        );
        // Out of file on the side that grows: say which trim leaves it a handle.
        const handle = r.stop?.why !== "source" ? "" : by > 0 ? ` To let it run on, end ${left.id} earlier in its file first (trim_clip edge end, ripple true), then call again.` : ` To let it lead, start ${right.id} later in its file first (trim_clip edge start, ripple true), then call again.`;
        if (r.stop) report.notes.push(`Stopped at ${s(d)} s, not ${Math.abs(by)} s: ${r.stop.clip.id}: ${trimStopReason(q, r.stop.clip, r.stop.edge, r.stop.why)}.${handle}`);
      }
      return q;
    },
  },
  {
    name: "punch_in_cuts",
    description: `Hide the jump cuts in a talking head by punching in: where two pieces of one shot meet with something cut out between them (after remove_silences or cut_ranges), every other piece is drawn a little larger, so each cut reads as a change of shot size instead of a jump. The standard fix for interviews, vlogs and shorts cut from one take. scale is how much larger (default ${PUNCH_SCALE}: 1.1 to 1.25 reads as meant, less reads as a mistake); focus is the point of the frame that stays where it is, fractions from its top left (default {x: ${PUNCH_FOCUS.x}, y: ${PUNCH_FOCUS.y}}, where a framed face sits: put it on the eyes when the speaker is off center, as preview_frames shows). Every video clip on the main track is considered unless clip_ids names them. moments punches in on stretches you name instead (a key phrase, a reaction: the emphasis zoom of short-form edits), splitting the shot there: from the word itself to the end of its phrase, 1 to 3 s, every 4 s or more, at ${MOMENT_SCALE}x unless scale says; do the cuts first, then the moments. Calling again starts from each piece's own framing, so it never compounds, and after more cuts it evens the pattern out; off: true removes the punch-ins. Framing that is keyed (auto_reframe, a frame_region move, tracking) is scaled key by key, so frame the take first and punch in after; a piece reframed since its punch-in keeps the new framing as its own. A cutaway over a cut hides it too: punch in where there is none.`,
    input: S.obj({
      clip_ids: S.ids("Video clips to consider; default every video clip on the main track"),
      scale: S.num(`How much larger the punched-in pieces are; default ${PUNCH_SCALE}`, { minimum: 1.02, maximum: 2 }),
      focus: S.obj({ x: S.num("Across the frame, 0 left to 1 right", { minimum: 0, maximum: 1 }), y: S.num("Down the frame, 0 top to 1 bottom", { minimum: 0, maximum: 1 }) }, ["x", "y"], `The point of the frame that stays where it is; default {x: ${PUNCH_FOCUS.x}, y: ${PUNCH_FOCUS.y}}`),
      moments: { type: "array", description: "Punch in on these stretches of the main track instead of at its jump cuts", items: S.obj({ start: S.num("Timeline seconds it goes in, on the word", { minimum: 0 }), end: S.num("Timeline seconds it goes back out", { minimum: 0 }) }, ["start", "end"]) },
      off: S.bool("Remove the punch-ins instead"),
    }),
    run: (p, a, report) => {
      if (a.moments !== undefined) {
        if (a.off === true || a.clip_ids) throw new CommandError("give moments alone (they are on the main track), or clip_ids or off for the jump cuts");
        const list = a.moments as { start: number; end: number }[];
        const bad = list.findIndex((m) => m.end <= m.start);
        if (bad >= 0) throw new CommandError(`moments[${bad}]: end must be after start`);
        const m = punchMoments(p, list.map((x) => ({ from: f(p, x.start), to: f(p, x.end) })), { ...(a.scale !== undefined ? { scale: Number(a.scale) } : {}), ...(a.focus ? { focus: a.focus as { x: number; y: number } } : {}) });
        if (!m.punched.length) throw new CommandError("no video on the main track plays at those moments");
        if (report) (report.notes ??= []).push(`Punched in on ${m.punched.length} moment${m.punched.length === 1 ? "" : "s"} at ${a.scale ?? MOMENT_SCALE}x: ${m.punched.join(", ")}.`);
        return m.project;
      }
      const ids = a.clip_ids ? (a.clip_ids as Id[]).map((id) => clipOrThrow(p, id).clip.id) : undefined;
      const r = punchInCuts(p, { ...(ids ? { ids } : {}), ...(a.scale !== undefined ? { scale: Number(a.scale) } : {}), ...(a.focus ? { focus: a.focus as { x: number; y: number } } : {}), off: a.off === true });
      if (!r.cuts && a.off !== true) throw new CommandError(`no jump cuts ${ids ? "among those clips" : "on the main track"}: a jump cut is two pieces of one file that meet with something cut out between them (remove_silences and cut_ranges make them)`);
      if (report) (report.notes ??= []).push(a.off === true ? "Punch-ins removed." : `${r.cuts} jump cut${r.cuts === 1 ? "" : "s"}: ${r.punched.length} of ${r.pieces} pieces punched in to ${a.scale ?? PUNCH_SCALE}x.`);
      return r.project;
    },
  },
  {
    name: "switch_angles",
    description: "Multicam: cut between camera angles of one moment (two cameras on an interview, a wide and a close shot of a talk, a screen and a face). The angles are clips of the same event stacked on different video tracks and already in sync: sync_audio lines a second camera up with the first by their sound, or by a known offset. The first of angles shows until the first cut; each cut's angle shows from its at on. Nothing is split: each angle keeps its place, and the switch is an opacity key that holds (describe_project shows them), so sync cannot slip and calling again with other cuts replaces the program (cuts [] shows the first angle throughout). sound_from keeps one clip's sound, an angle's or a separate recording's (an audio clip), and mutes the other angles; without it the sound is left as it is, and the answer says when more than one angle is heard. Switch a few frames before a new speaker starts (get_transcript has the words' times), hold the wide shot while people talk over each other, and keep switches more than 1.5 s apart. Example: {angles: ['c_wide', 'c_close'], cuts: [{at: 4.2, angle: 'c_close'}, {at: 9.6, angle: 'c_wide'}], sound_from: 'c_wide'}.",
    input: S.obj(
      {
        angles: S.ids("The angle clips, two or more, on different video tracks; the first shows until the first cut"),
        cuts: { type: "array", description: "The switches, in any order; [] shows the first angle throughout", items: S.obj({ at: S.num("Timeline seconds the angle takes over", { minimum: 0 }), angle: S.str("The clip id of the angle to show from then") }, ["at", "angle"]) },
        sound_from: S.str("The one clip whose sound is kept: an angle, or an audio clip (a recorder's); the other angles are muted"),
      },
      ["angles", "cuts"],
    ),
    run: (p, a, report) => {
      try {
        const r = switchAngles(p, a.angles as Id[], (a.cuts as { at: number; angle: string }[]).map((c) => ({ at: f(p, c.at), angle: String(c.angle) })), a.sound_from === undefined ? undefined : String(a.sound_from));
        if (report) {
          const s = (frame: number) => +framesToSeconds(frame, p.fps).toFixed(3);
          (report.notes ??= []).push(`Program: ${r.program.slice(0, 24).map((c) => `${c.angle} from ${s(c.at)} s`).join(", ")}${r.program.length > 24 ? `, and ${r.program.length - 24} more switches` : ""}.`);
          if (r.sounding.length > 1) report.notes.push(`${r.sounding.length} angles are heard at once (${r.sounding.join(", ")}): sound_from keeps one.`);
        }
        return r.project;
      } catch (e) {
        throw e instanceof AngleError ? new CommandError(e.message) : e;
      }
    },
  },
  {
    name: "set_speed",
    description: "Constant speed for a video or audio clip (2 = twice as fast, 0.5 = slow motion). The clip's length changes; later clips on its track move with it, and a video's detached sound takes the same speed.",
    input: S.obj({ clip_id: S.str("Clip id"), speed: S.num("Multiplier", { minimum: 0.05, maximum: 100 }) }, ["clip_id", "speed"]),
    run: (p, a) => {
      const { id } = clipOrThrow(p, a.clip_id).clip;
      return retimeWithSound(p, id, (q) => ops.setSpeed(q, id, Number(a.speed)));
    },
  },
  {
    name: "add_audio_insert",
    description: "Add an ordered audio insert to an audio track or a sounding clip. Track clips sum before inserts, then volume and pan; detectors keep state across cuts. Give exactly one track_id or clip_id. type eq is up to eight parametric bands, after the legacy three-band EQ. With preset, adds that complete chain (dialog_cleanup, podcast_voice, music_bed, broadcast_limiter); type is then omitted. Example: {track_id: 't_dialog', preset: 'dialog_cleanup'}. index is zero-based; omitted appends. A limiter holds sample peaks before subsequent inserts/faders, with 5 ms lookahead; the export master limiter is separate.",
    input: S.obj({ track_id: S.str("Audio track id"), clip_id: S.str("Audio, video or compound clip id"), type: S.str("Processor type; required without preset", { enum: Object.keys(INSERT_NAMES) }), params: insertParamsSchema, index: S.num("Zero-based insertion position; omitted appends", { minimum: 0 }), preset: S.str("Add a complete cleanup chain", { enum: Object.keys(DYNAMICS_PRESETS) }) }),
    run: (p, a) => commandError(() => editInsertOwner(p, a, list => {
      if (!a.preset && !a.type) throw new CommandError("Give type or preset");
      if (a.preset && (a.type || a.params)) throw new CommandError("A preset supplies its own types and parameters");
      const added = a.preset ? presetInserts(a.preset as DynamicsPreset) : [newInsert(a.type as InsertType, a.params)];
      if (list.length + added.length > 32) throw new CommandError("At most 32 inserts per track or clip");
      const at = Math.min(list.length, Math.round(a.index as number ?? list.length));
      return [...list.slice(0, at), ...added, ...list.slice(at)];
    })),
  },
  {
    name: "update_audio_insert",
    description: "Change settings or bypass an audio insert by its id from describe_project. Omitted numbers retain their setting; bands replaces the EQ band list. Settings are clamped to each processor's safe ranges.",
    input: S.obj({ insert_id: S.str("Insert id"), params: insertParamsSchema, on: S.bool("Enable the insert; false bypasses it without losing settings") }, ["insert_id"]),
    run: (p, a) => commandError(() => editInsert(p, String(a.insert_id), (list, at) => list.map((i, n) => n === at ? { ...i, on: a.on as boolean ?? i.on, params: cleanInsertParams(i.type, { ...i.params, ...a.params as object }) } as Insert : i))),
  },
  {
    name: "move_audio_insert",
    description: "Move an insert within its track or clip's ordered chain. One move is one undo step; order changes the sound.",
    input: S.obj({ insert_id: S.str("Insert id"), index: S.num("New zero-based position in this chain", { minimum: 0 }) }, ["insert_id", "index"]),
    run: (p, a) => commandError(() => editInsert(p, String(a.insert_id), (list, at) => { const out = list.filter((_, n) => n !== at); out.splice(Math.min(out.length, Math.round(Number(a.index))), 0, list[at]); return out; })),
  },
  {
    name: "remove_audio_insert",
    description: "Remove an audio insert and its settings from its track or clip. Undo restores it.",
    input: S.obj({ insert_id: S.str("Insert id") }, ["insert_id"]),
    run: (p, a) => commandError(() => editInsert(p, String(a.insert_id), (list, at) => list.filter((_, n) => n !== at))),
  },
  {
    name: "set_dynamics",
    description: "Set a clip's gate, split-band de-esser, lookahead limiter and parametric EQ in one undo step. Each object updates the first matching insert or adds one; on false bypasses it. preset replaces the clip's insert chain with editable settings, then supplied objects override it. eq bands replaces up to eight bands. Existing legacy EQ/compressor remain. A track takes one through add_audio_insert, so one cleanup chain runs across every dialog cut.",
    input: S.obj({ clip_id: S.str("Audio, video or compound clip id"), preset: S.str("Starting chain", { enum: Object.keys(DYNAMICS_PRESETS) }), gate: dynamicsSchema("gate"), deesser: dynamicsSchema("deesser"), limiter: dynamicsSchema("limiter"), eq: dynamicsSchema("eq") }, ["clip_id"]),
    run: (p, a) => commandError(() => editInsertOwner(p, { clip_id: a.clip_id }, list => {
      const out = a.preset ? presetInserts(a.preset as DynamicsPreset) : [...list];
      for (const type of ["gate", "deesser", "limiter", "eq"] as const) {
        if (!a[type]) continue;
        const { on, ...params } = a[type] as Record<string, unknown>;
        const at = out.findIndex(i => i.type === type), old = out[at];
        const next = { ...(old ?? newInsert(type)), on: on as boolean ?? old?.on ?? true, params: cleanInsertParams(type, { ...old?.params, ...params }) } as Insert;
        if (at < 0) out.push(next); else out[at] = next;
      }
      if (out.length > 32) throw new CommandError("At most 32 inserts per clip");
      return out;
    })),
  },
  {
    name: "set_compressor",
    description:
      "Even out a clip's sound with a compressor after its EQ (CapCut's Enhance voice, Premiere's Dynamics): preset voice (speech; the usual choice), gentle, strong, or off. threshold (dBFS), ratio, knee (dB), attack and release (seconds) and makeup (dB) adjust it. On a compound clip it acts on the mix of everything inside, as a bus does: one compressor over a voice and its music, after the compound clip's EQ and before its volume and fades. normalize_loudness measures through it, and export loudness reaches its target with far less limiting.",
    input: S.obj(
      {
        clip_ids: S.ids("Video, audio or compound clips"),
        preset: S.str("Starting point", { enum: ["voice", "gentle", "strong", "off"] }),
        threshold: S.num("dBFS where compression starts", { minimum: -60, maximum: 0 }),
        ratio: S.num("dB in over the threshold per dB out", { minimum: 1, maximum: 20 }),
        knee: S.num("Soft knee, dB", { minimum: 0, maximum: 40 }),
        attack: S.num("Seconds", { minimum: 0, maximum: 1 }),
        release: S.num("Seconds", { minimum: 0, maximum: 1 }),
        makeup: S.num("Extra dB after the compressor's own makeup gain (presets: 0)", { minimum: 0, maximum: 24 }),
      },
      ["clip_ids"],
    ),
    run: (p, a) => {
      const ids = a.clip_ids as Id[];
      ids.forEach((id) => clipOrThrow(p, id));
      const given = Object.fromEntries((["threshold", "ratio", "knee", "attack", "release", "makeup"] as const).filter((k) => a[k] !== undefined).map((k) => [k, Number(a[k])]));
      return ids.reduce(
        (q, id) =>
          ops.updateClip(q, id, (c) => {
            if (c.type !== "video" && c.type !== "audio" && c.type !== "compound") throw new CommandError(`${c.type} clips have no sound to compress`);
            if (a.preset === "off") {
              const { compressor: _, ...rest } = c;
              return rest as Clip;
            }
            const base = a.preset ? COMPRESSOR_PRESETS[a.preset as CompressorPreset] : (c.compressor ?? COMPRESSOR_PRESETS.voice);
            return { ...c, compressor: cleanCompressor({ ...base, ...given })! };
          }),
        p,
      );
    },
  },
  // ---- sound design (ADR-060) -----------------------------------------------------
  {
    name: "set_audio_filter",
    description:
      'Filter a video or audio clip\'s sound, 24 dB per octave. type lowpass keeps the lows (muffled, as through a wall or from the next room); highpass keeps the highs (thin, as on a phone or a small radio). cutoff in Hz, 20..20000 (a new filter starts at 500 Hz low-pass, 300 Hz high-pass); without sweep it is fixed (its keyframes go). resonance in dB, 0..24 (default 0, a smooth slope; 6..12 adds the whistling peak of a synth sweep). sweep moves the cutoff from cutoff at sweep.start to sweep.to at sweep.end (timeline seconds), on a log scale, holding before and after; it replaces the cutoff\'s keyframes. The trailer move "muffled build, open on the drop" at 5 s: {type: "lowpass", cutoff: 400, sweep: {to: 20000, start: 4.5, end: 5}}. set_keyframes on lowpass.cutoff or highpass.cutoff adds more points. off: true removes that filter and its keyframes. A filter takes loudness out with what it cuts: a radio band-pass (highpass 380, lowpass 3400) took 3-3.6 LU off a voice. keep_loudness: true measures the clip before and after and makes up the difference after the filter (its makeup, dB), so a filtered voice line stays as loud as the others; it measures on this computer, so it runs on its own, not in a batch. makeup sets that gain by hand. Filtering a voice line without either answers a note.',
    input: S.obj(
      {
        clip_ids: S.ids("Video or audio clips"),
        type: S.str("Which filter", { enum: ["lowpass", "highpass"] }),
        cutoff: S.num("Hz (at sweep.start when sweeping)", { minimum: 20, maximum: 20000 }),
        resonance: S.num("Peak at the cutoff, dB; 0 = smooth", { minimum: 0, maximum: 24 }),
        sweep: S.obj(
          {
            to: S.num("Cutoff at the end of the sweep, Hz", { minimum: 20, maximum: 20000 }),
            start: S.num("Timeline seconds the sweep begins", { minimum: 0 }),
            end: S.num("Timeline seconds it arrives", { minimum: 0 }),
            ease: S.str("Curve of the sweep (default linear: the same octaves each second); the keyframe tools' eases", { enum: EASE_IDS }),
          },
          ["to", "start", "end"],
          "Move the cutoff from cutoff to `to` between two times (a filter sweep): keyframes, so it plays the same in preview and export",
        ),
        off: S.bool("Remove this filter"),
        makeup: S.num("Gain after the filter, dB, to make up what it takes out (absent: 0)", { minimum: -24, maximum: 24 }),
        keep_loudness: S.bool("Measure the clip before and after and set makeup so it stays as loud (a fixed filter only; not in a batch)"),
      },
      ["clip_ids", "type"],
    ),
    run: (p, a, report) => {
      const kind = a.type as FilterKind;
      const path = `${kind}.cutoff`;
      if (a.keep_loudness === true) throw new CommandError("keep_loudness measures the clip's sound on this computer: set the filter on its own, not in a batch, or give makeup in dB");
      // A voice line filtered with nothing made up plays quieter than the rest (film test 2).
      if (a.off !== true && a.makeup === undefined && report) {
        const voices = (a.clip_ids as Id[]).filter((id) => { const l = ops.findClip(p, id); return l && (isDialog(l.track, p) || (l.clip.type === "audio" && !!ops.getAsset(p, l.clip.assetId)?.speech)); });
        const note = `A filter takes loudness out of a voice (a radio band-pass, 380-3400 Hz, took 3-3.6 LU): the filter with keep_loudness: true on ${voices.join(", ")} makes it up, so the line stays as loud as the others.`;
        // Once, though a batch filters it twice (a band-pass is two filters).
        if (voices.length && !report.notes?.includes(note)) (report.notes ??= []).push(note);
      }
      const sweep = a.sweep as { to: number; start: number; end: number; ease?: string } | undefined;
      const sweepEase = sweep?.ease === undefined ? undefined : easeById(sweep.ease);
      return fxEdit(p, a, "filter", (c) => {
        if (a.off === true) return withoutFx(c, kind, [path]);
        const filter = cleanFx(kind, { cutoff: a.cutoff, resonance: a.resonance, makeup: a.makeup }, (c as Partial<Sound>)[kind] ?? FILTER_DEFAULTS[kind])!;
        const out = { ...c, [kind]: filter } as Clip;
        if (!sweep) return a.cutoff === undefined ? out : withoutKeys(out, [path]);
        const k0 = f(p, sweep.start) - c.start;
        const k1 = f(p, sweep.end) - c.start;
        if (k1 <= k0) throw new CommandError("sweep.end must come at least a frame after sweep.start");
        const to = cleanFx(kind, { cutoff: sweep.to }, filter)!.cutoff;
        return { ...out, keyframes: { ...c.keyframes, [path]: [{ f: k0, v: filter.cutoff, ...(sweepEase && sweepEase !== "linear" ? { ease: sweepEase } : {}) }, { f: k1, v: to }] } };
      });
    },
  },
  {
    name: "set_reverb",
    description:
      "Put a video or audio clip's sound in a room (a convolution reverb). preset room (small and close), hall (a concert hall; what a new reverb starts as) or cathedral (huge and long, for trailers and epic edits). size 0..1 (pre-delay 5 to 50 ms, slower build), decay: seconds for the tail to fall 60 dB (0.1..10), mix: wet share 0..1 at equal power, so the clip stays as loud (0.2 subtle, 0.5 drenched). It comes after the clip's volume and its tail rings on past the clip's end, so a voice's last word hangs in the room. Values left out keep theirs, or the preset's. A reverb throw on one word: set_keyframes on reverb.mix. off: true removes it.",
    input: S.obj(
      {
        clip_ids: S.ids("Video or audio clips"),
        preset: S.str("Starting point", { enum: Object.keys(REVERB_PRESETS) }),
        size: S.num("Room size, 0..1", { minimum: 0, maximum: 1 }),
        decay: S.num("Seconds to fall 60 dB (RT60)", { minimum: 0.1, maximum: 10 }),
        mix: S.num("Wet share, 0..1", { minimum: 0, maximum: 1 }),
        off: S.bool("Remove the reverb"),
      },
      ["clip_ids"],
    ),
    run: (p, a) =>
      fxEdit(p, a, "reverb", (c) => {
        if (a.off === true) return withoutFx(c, "reverb", ["reverb.mix"]);
        const base = a.preset ? REVERB_PRESETS[a.preset as ReverbPreset] : ((c as Partial<Sound>).reverb ?? REVERB_PRESETS.hall);
        return { ...c, reverb: cleanFx("reverb", { size: a.size, decay: a.decay, mix: a.mix }, base)! } as Clip;
      }),
  },
  {
    name: "set_echo",
    description:
      "Repeat a video or audio clip's sound (a delay). time: seconds between repeats, 0.01..2 (0.08-0.15 a slapback, 0.3-0.5 an echo; on music 60/BPM lands on the beat). feedback: each repeat's level against the one before, 0..0.9 (0.4 gives a few repeats, 0.8 a long trail). mix: wet share 0..1 at equal power. A new echo is 0.35 s, 0.4, 0.3; values left out keep theirs. It comes after the clip's volume, so the repeats ring on past the clip's end: an echo on a short hit or sound effect trails off after it. Echo one word only: set_keyframes on echo.mix. off: true removes it.",
    input: S.obj(
      {
        clip_ids: S.ids("Video or audio clips"),
        time: S.num("Seconds between repeats", { minimum: 0.01, maximum: 2 }),
        feedback: S.num("Each repeat's level against the one before", { minimum: 0, maximum: 0.9 }),
        mix: S.num("Wet share, 0..1", { minimum: 0, maximum: 1 }),
        off: S.bool("Remove the echo"),
      },
      ["clip_ids"],
    ),
    run: (p, a) =>
      fxEdit(p, a, "echo", (c) => {
        if (a.off === true) return withoutFx(c, "echo", ["echo.mix"]);
        return { ...c, echo: cleanFx("echo", { time: a.time, feedback: a.feedback, mix: a.mix }, (c as Partial<Sound>).echo ?? ECHO_DEFAULT)! } as Clip;
      }),
  },
  {
    name: "set_tape_stop",
    description:
      "Make a video or audio clip's sound slow to a stop over its last `duration` seconds, its pitch diving with it, as a turntable or tape machine losing power: the classic ending, or a cut into silence before a drop. duration 0.05..10 seconds (default 1; 0.5 a quick stop, 2-3 a long wind-down; never more than the clip). Only the sound stops; a video's picture plays on. Splitting the clip keeps it on the part with the end. off: true removes it.",
    input: S.obj({ clip_ids: S.ids("Video or audio clips"), duration: S.num("Seconds the stop takes", { minimum: 0.05, maximum: 10 }), off: S.bool("Remove the tape stop") }, ["clip_ids"]),
    run: (p, a) =>
      fxEdit(p, a, "tape stop", (c) => {
        if (a.off === true) return withoutFx(c, "tapeStop");
        return { ...c, tapeStop: cleanFx("tapeStop", { duration: a.duration }, (c as Partial<Sound>).tapeStop ?? TAPE_STOP_DEFAULT)! } as Clip;
      }),
  },
  {
    name: "set_channel_fill",
    description: "Play one channel of a video's or audio clip's sound on both sides (Premiere's Fill Left / Fill Right), e.g. a lav mic recorded on one channel. both = as recorded.",
    input: S.obj({ clip_ids: S.ids("Video or audio clips"), fill: S.str("Which channel fills both", { enum: ["both", "left", "right"] }) }, ["clip_ids", "fill"]),
    run: (p, a) => {
      const ids = a.clip_ids as Id[];
      ids.forEach((id) => clipOrThrow(p, id));
      return ids.reduce(
        (q, id) =>
          ops.updateClip(q, id, (c) => {
            if (c.type !== "video" && c.type !== "audio") return c;
            if (a.fill === "left" || a.fill === "right") return { ...c, fill: a.fill };
            const { fill: _, ...rest } = c;
            return rest as Clip;
          }),
        p,
      );
    },
  },
  {
    name: "set_frame_blending",
    description: "Fill in slow motion: a slowed video clip, or one whose source rate differs from the project's, shows pictures between its source frames instead of repeating them. method blend (default) mixes the two neighbors, cheap and soft, with a double image on fast motion; flow (optical flow) moves the pixels along the motion between them, which stays sharp, also in footage that holds each picture for a few frames. flow changes nothing on a clip that is not slowed, and holds the frame at a cut inside the clip; on: false repeats frames again.",
    input: S.obj({ clip_ids: S.ids("Video clips"), on: S.bool("Fill in between frames"), method: S.str("How: default blend", { enum: ["blend", "flow"] }) }, ["clip_ids", "on"]),
    run: (p, a) => {
      const ids = a.clip_ids as Id[];
      ids.forEach((id) => clipOrThrow(p, id));
      return ids.reduce(
        (q, id) =>
          ops.updateClip(q, id, (c) => {
            if (c.type !== "video") return c;
            if (a.on) return { ...c, frameBlend: a.method === "flow" ? ("flow" as const) : true };
            const { frameBlend: _, ...rest } = c;
            return rest as Clip;
          }),
        p,
      );
    },
  },
  {
    name: "set_param",
    description: "Set a numeric clip parameter by path, e.g. opacity (0..1), volume (1 = 0 dB), transform.x / transform.y (canvas fractions from center), transform.scale (1 = fit; the horizontal scale when not uniform), transform.scaleY (vertical scale; setting it makes the scale non-uniform), transform.rotation (degrees), adjust.exposure / adjust.contrast / adjust.saturation / adjust.temperature (-100..100), grade values such as adjust.hsl.red.saturation, adjust.wheels.gain.y (-100..100) and adjust.lut.intensity (0..1). If the path has keyframes, sets a keyframe at `at` instead (without at it is refused: set_keyframes clear first to set one value), which ramps from the key before; hold true keeps what plays before `at` as it was (a key on the frame before holds it) and changes the value there, as a step (on a path without keys it makes those two keys). An effect's parameter: effects.<index>.<param> (its place in the stack, from 0), effects.<id>.<param> or effects.<type>.<param>, e.g. effects.0.amount; list_catalog section effects has each one's parameters. Sound fades are frames here; set_fades takes seconds. A clip's place, length, in point and speed are not set here: move_clip, trim_clip (mode slip for the in point), set_speed.",
    input: S.obj({ clip_ids: S.ids("Clips"), path: S.str("Parameter path"), value: S.num("New value"), at: S.num("Timeline seconds, for keyframed paths"), hold: S.bool("With at: hold the value before at until the frame before it, so the change is a step there and not a ramp from the key before") }, ["clip_ids", "path", "value"]),
    run: (p, a) => {
      const ids = a.clip_ids as Id[];
      ids.forEach((id) => clipOrThrow(p, id));
      const loc = ops.findClip(p, ids[0])!;
      const rel = a.at !== undefined ? f(p, a.at) - loc.clip.start : undefined;
      const hold = a.hold === true;
      if (hold && rel === undefined) throw new CommandError("hold needs at: the time the value changes");
      return ids.reduce((q, id) => {
        const { clip } = clipOrThrow(q, id);
        const path = paramPath(clip, String(a.path));
        const owner = ownerOf(path);
        if (owner) throw new CommandError(`set_param does not set ${path}: use ${owner}`);
        if (path === "pitch") {
          if (a.at !== undefined || hold) throw new CommandError("pitch is not keyframeable; omit at and hold");
          if (Number(a.value) < -12 || Number(a.value) > 12) throw new CommandError("pitch is -12..12 semitones");
          return fxEdit(q, { clip_ids: [id] }, "pitch shift", (c) => ({ ...c, pitch: Number(a.value) }) as Clip);
        }
        if (path === "inserts" || path.startsWith("inserts.")) throw new CommandError("Use update_audio_insert to edit insert settings");
        const processor = /^(saturation|ringMod)\.(\w+)$/.exec(path);
        if (processor) {
          const key = processor[1] as "saturation" | "ringMod";
          if (a.at !== undefined || hold) throw new CommandError(`${path} is not keyframeable; omit at and hold`);
          const range = (FX_RANGES[key] as Record<string, [number, number]>)[processor[2]];
          if (!range) throw new CommandError(`Unknown ${key} parameter ${processor[2]}`);
          if (clip.type !== "audio" && clip.type !== "video") throw new CommandError(`${key} needs an audio or video clip`);
          if (!clip[key]) throw new CommandError(`Apply a voice preset with ${key} first`);
          const value = Number(a.value);
          if (value < range[0] || value > range[1]) throw new CommandError(`${path} is ${range[0]}..${range[1]}`);
        }
        // Without at, a keyed value went under its keys, where nothing reads
        // it, and the answer told it as set (ADR-110, as ADR-108's commands).
        keyedNeedsAt(clip, path, a.at);
        // A keyed path takes a key here: refuse one nothing would read (ADR-066).
        const keyed = (!!clip.keyframes?.[path]?.length || hold) && rel !== undefined;
        if (hold && COLOR_PATHS.has(path)) throw new CommandError("hold is for numbers: a color steps with set_keyframes, ease hold on the key before");
        const problem = keyed ? keyframeProblem(clip, path) : null;
        if (problem) throw new CommandError(clip.keyframes?.[path]?.length ? `${problem}; set_keyframes path ${a.path} clear true removes the dead keys` : problem);
        // A color's key holds 0xRRGGBB, but the color itself stays CSS: a
        // number there broke every reader of style.color (ADR-099).
        if (COLOR_PATHS.has(path) && clip.type !== "text") throw new CommandError(`${path} is a title's color; clip ${clip.id} is a ${clip.type} clip`);
        if (COLOR_PATHS.has(path) && !keyed) return ops.updateClip(q, id, (c) => (c.type === "text" ? { ...c, style: { ...c.style, color: keyColor(Number(a.value)) } } : c));
        const now = COLOR_PATHS.has(path) ? undefined : rawValueAt(clip, path);
        if (now !== undefined && typeof now !== "number") throw new CommandError(`${a.path} holds ${typeof now === "string" ? `"${now}"` : `a ${typeof now}`}, not a number: set_param sets numbers (a title's look is set_text, a shape's set_picture shape)`);
        // A part the clip lacks is added by its own command: set_param stored
        // half of one (a colorize with no color crashed every frame, a mask
        // with one number every describe_project and undo; ADR-108).
        const lacking = now === undefined ? missingPart(clip, path) : null;
        const meant = lacking && !partNeeds(clip, path) ? meantPath(clip, path) : undefined;
        if (lacking) throw new CommandError(`${a.path} is not on clip ${clip.id}: ${partNeeds(clip, path) ?? `it has no ${lacking}`}${meant ? `; did you mean ${meant}?` : ""}`);
        const wrong = COLOR_PATHS.has(path) ? null : paramProblem(clip, path, Number(a.value), now, TEXT_STYLE_SCHEMA, new Set(p.luts?.map((l) => l.id)));
        if (wrong) throw new CommandError(wrong);
        return ops.setParam(q, [id], path, Number(a.value), rel, hold);
      }, p);
    },
  },
  {
    name: "set_clip_enabled",
    description: "Turn clips off or on (Premiere's Enable): an off clip stays on the timeline, in place, but preview and export skip it (describe_project marks it disabled). A textless version's titles, or a clip an export_versions override hid, come back on with enabled true.",
    input: S.obj({ clip_ids: S.ids("Clips"), enabled: S.bool("false: off, skipped by preview and export; true: on") }, ["clip_ids", "enabled"]),
    run: (p, a) => {
      const ids = a.clip_ids as Id[];
      ids.forEach((id) => clipOrThrow(p, id));
      return ids.reduce((q, id) => ops.updateClip(q, id, (c) => {
        if (a.enabled === false) return c.disabled ? c : ({ ...c, disabled: true } as Clip);
        if (!c.disabled) return c;
        const { disabled: _, ...rest } = c;
        return rest as Clip;
      }), p);
    },
  },
  {
    name: "set_clip_label",
    description: "Color-label clips (Premiere's Label): the timeline paints them with it. \"none\" removes the label.",
    input: S.obj({ clip_ids: S.ids("Clips to label"), label: S.str("A label color, or none", { enum: [...Object.keys(CLIP_LABELS), "none"] }) }, ["clip_ids", "label"]),
    run: (p, a) => {
      const ids = a.clip_ids as Id[];
      ids.forEach((id) => clipOrThrow(p, id));
      const label = a.label === "none" ? null : (a.label as ClipLabel);
      if (label !== null && !(label in CLIP_LABELS)) throw new CommandError(`unknown label ${String(a.label)}`);
      return ids.reduce((q, id) => ops.updateClip(q, id, (c) => {
        if (label) return { ...c, labelColor: label } as Clip;
        const { labelColor: _, ...rest } = c;
        return rest as Clip;
      }), p);
    },
  },
  {
    name: "rename_clip",
    description: "Name clips (Premiere's Rename): the timeline shows the name instead of the media's file name or a title's words. An empty name gives each clip its default name back. The media file keeps its name.",
    input: S.obj({ clip_ids: S.ids("Clips to name"), name: S.str(`The name, up to ${NAME_MAX} characters; empty clears it`) }, ["clip_ids", "name"]),
    run: (p, a) => commandError(() => renameClips(p, a.clip_ids as Id[], String(a.name))),
  },
  {
    name: "rename_media",
    description: "Rename an imported media file in the project's library; the file on disk keeps its name. Clips without a name of their own show the new name.",
    input: S.obj({ asset_id: S.str("Media id from assets in describe_project"), name: S.str(`The new name, 1 to ${NAME_MAX} characters`) }, ["asset_id", "name"]),
    run: (p, a) => commandError(() => renameMedia(p, String(a.asset_id), String(a.name))),
  },
  {
    name: "apply_stream_layout",
    description: "Frame one VOD as ordinary grouped facecam and gameplay bands, with sound on gameplay alone. Omit facecam for a full-height gameplay crop. Changes a non-tall canvas to 1080x1920 and reports it. Regions are fractions of the source picture. The Stream layout group moves, trims and splits together; ungroup to edit timing separately.",
    input: S.obj({ clip_id: S.str("Video clip of the VOD"),
      facecam: STREAM_REGION_SCHEMA, gameplay: { ...STREAM_REGION_SCHEMA, description: "Gameplay source region; default the full source picture" },
      split: S.num("Facecam share of the height excluding the gap; default 0.35", { minimum: 0.1, maximum: 0.9 }),
      facecam_fit: S.str("Facecam fill (default) crops to its band; fit shows the whole region", { enum: ["fill", "fit"] }),
      gap: S.num("Pixels between the bands; default 0", { minimum: 0, maximum: 1000 }),
      border: { description: "Facecam band border, or none (default)", anyOf: [S.str("No border", { enum: ["none"] }), S.obj({ color: S.str("CSS border color"), width: S.num("Border width in canvas pixels", { minimum: 0, maximum: 100 }) }, ["color", "width"])] },
      order: S.str("Band order; default facecam_top", { enum: ["facecam_top", "gameplay_top"] }),
    }, ["clip_id"]),
    run: (p, a, report) => commandError(() => {
      const q = applyStreamLayout(p, String(a.clip_id), a as StreamOptions);
      if (report && (q.width !== p.width || q.height !== p.height)) (report.notes ??= []).push("Canvas changed to 1080x1920 for the stream layout.");
      return q;
    }),
  },
  {
    name: "apply_layout",
    description: "Arrange 2 to 4 overlapping visual clips in input order. fit cover (default) fills each cell, cropping the picture; contain shows the whole picture centered in its cell (screen recordings, slides), with background filling the cell behind it. Triptych needs 3. PIP keeps the first clip full frame and stacks the remaining cards above it. The clips move to Layout tracks directly above the highest of their tracks, so titles already above them stay on top. Resets transform, crop and mask keys and clip animations to fit the cells. Optional borders and backgrounds are editable shape layers grouped with their pictures. One undo step.",
    input: S.obj({ clip_ids: S.ids("2 to 4 distinct visual clip ids in cell order; PIP main first"), layout: S.str("Cell arrangement", { enum: [...LAYOUTS] }),
      gap: S.num("Gutter as fraction of the shorter canvas side; default 0.02", { minimum: 0, maximum: 0.3 }),
      margin: S.num("Outer margin as fraction of the shorter canvas side; default 0.04", { minimum: 0, maximum: 0.4 }),
      radius: S.num("Rounded mask radius, 0 square to 1 half the shorter cell side; default 0", { minimum: 0, maximum: 1 }),
      border: S.obj({ width: S.num("Stroke width in pixels at 1080p", { minimum: 0, maximum: 100 }), color: S.str("CSS border color") }, ["width", "color"], "Optional editable border shapes"),
      animate: S.str("Entrance over 0.4 seconds, clipped to clip duration; default none", { enum: ["none", "slide", "scale"] }),
      fit: S.str("cover (default): fill each cell, cropping the picture; contain: the whole picture, centered in its cell (the PIP's full-frame picture always covers)", { enum: ["cover", "contain"] }),
      background: S.str("With fit contain: a CSS color filling each cell behind its picture, as an editable shape"),
      focus: { type: "array", description: "What each cell shows instead of its picture's middle: a point of that clip's picture, which the cell centers on as far as the picture reaches. Several for one clip, with at, are followed in straight lines: a player at the edge of a wide shot stays in its panel. With fit cover and animate none", items: S.obj({ clip_id: S.str("One of clip_ids"), x: S.num("Fraction across its picture", { minimum: 0, maximum: 1 }), y: S.num("Fraction down its picture", { minimum: 0, maximum: 1 }), at: S.num("Timeline seconds the point is centered at", { minimum: 0 }), zoom: S.num("Shows less of the picture, larger; the clip's first point's zoom holds for all of it (default 1)", { minimum: 1, maximum: 8 }) }, ["clip_id", "x", "y"]) },
    }, ["clip_ids", "layout"]),
    run: (p, a) => commandError(() => applyLayout(p, a.clip_ids as string[], a.layout as Layout, a as LayoutOptions)),
  },
  {
    name: "move_motion_point",
    description: "Move an existing position-key point in one undo step. Sets x and y keys at its time, preserving ease and other keys. Use add_keyframe to create a new time first.",
    input: S.obj({ clip_id: S.str("Visual clip id"), at: S.num("Timeline seconds of an existing x or y key", { minimum: 0 }), x: S.num("Position as a fraction of canvas width from center"), y: S.num("Position as a fraction of canvas height from center") }, ["clip_id", "at", "x", "y"]),
    run: (p, a) => commandError(() => moveMotionPoint(p, String(a.clip_id), f(p, a.at), Number(a.x), Number(a.y))),
  },
  {
    name: "transform_group",
    description: "Move, scale and rotate visual group members about their combined bounds in canvas pixels, preserving their arrangement. Audio members stay unchanged. Specify group_id or clip_ids. at creates keys for every member transform at timeline seconds; omitted, evaluate at the latest member start and update existing keyed paths there. Times outside a member clamp to its first or last frame. One undo step.",
    input: S.obj({ group_id: S.str("Existing group id; use this or clip_ids"), clip_ids: S.ids("Explicit members; at least two visuals"),
      x: S.num("Horizontal offset as a fraction of canvas width; default 0"), y: S.num("Vertical offset as a fraction of canvas height; default 0"),
      scale: S.num("Uniform multiplier about the group center; default 1", { minimum: 0.01 }), rotation: S.num("Clockwise rotation offset in degrees; default 0"),
      at: S.num("Timeline seconds to key every member; clamped to each member span", { minimum: 0 }),
    }),
    run: (p, a) => commandError(() => {
      if (!!a.group_id === !!a.clip_ids) throw new Error("Choose group_id or clip_ids");
      const ids = a.clip_ids as string[] | undefined ?? p.tracks.flatMap(t => t.clips).filter(c => c.group === a.group_id).map(c => c.id);
      return transformGroup(p, ids, { x: a.x as number | undefined, y: a.y as number | undefined, scale: a.scale as number | undefined, rotation: a.rotation as number | undefined }, a.at === undefined ? undefined : f(p, a.at), a.at !== undefined);
    }),
  },
  {
    name: "group_clips",
    description: "Group two or more clips so they select, move, copy and delete together (Premiere's Group). They keep their tracks and settings.",
    input: S.obj({ clip_ids: S.ids("Clips, two or more") }, ["clip_ids"]),
    run: (p, a) => {
      const ids = a.clip_ids as Id[];
      ids.forEach((id) => clipOrThrow(p, id));
      if (new Set(ids).size < 2) throw new CommandError("a group needs two or more clips");
      return groupClips(p, ids);
    },
  },
  {
    name: "ungroup_clips",
    description: "Break up the groups the given clips belong to.",
    input: S.obj({ clip_ids: S.ids("Clips") }, ["clip_ids"]),
    run: (p, a) => {
      const ids = a.clip_ids as Id[];
      ids.forEach((id) => clipOrThrow(p, id));
      return ungroupClips(p, ids);
    },
  },
  {
    name: "replace_clip",
    description: "Put another media file of the project in a clip's place (CapCut's Replace): the clip keeps its start, length (shorter only if the new source runs out), transform, effects, animations and sound settings, and plays the new source from its start.",
    input: S.obj({ clip_id: S.str("Video, image or audio clip"), asset_id: S.str("Media in the project") }, ["clip_id", "asset_id"]),
    run: (p, a) => {
      const c = clipOrThrow(p, a.clip_id).clip;
      const asset = p.assets.find((x) => x.id === a.asset_id);
      if (!asset) throw new CommandError(`no media with id ${a.asset_id}`);
      try {
        return replaceClip(p, c.id, asset);
      } catch (e) {
        throw new CommandError((e as Error).message);
      }
    },
  },
  {
    name: "nudge_clips",
    description: "Move clips by whole frames on their tracks (negative is earlier). Nothing moves when a clip would pass the start, cover another clip or sits on a locked track.",
    input: S.obj({ clip_ids: S.ids("Clips"), frames: S.num("Frames to move", { minimum: -100000, maximum: 100000 }) }, ["clip_ids", "frames"]),
    run: (p, a) => {
      const ids = a.clip_ids as Id[];
      ids.forEach((id) => clipOrThrow(p, id));
      return nudgeClips(p, ids, Math.round(Number(a.frames)));
    },
  },
  {
    name: "lift_range",
    description: "Take a timeline range out of every unlocked track (Premiere's Lift and Extract): clips crossing its edges are cut; ripple=false leaves a gap, ripple=true closes it.",
    input: S.obj({ start: S.num("Seconds", { minimum: 0 }), end: S.num("Seconds", { minimum: 0 }), ripple: S.bool("Close the gap (Extract)") }, ["start", "end"]),
    run: (p, a) => ops.liftRange(p, f(p, a.start), f(p, a.end), a.ripple === true),
  },
  {
    name: "close_gaps",
    description: "Close empty space on a track by rippling later clips left: the gap at `at` seconds, or every gap (packing the track from 0) when `at` is left out.",
    input: S.obj({ track_id: S.str("Track id"), at: S.num("Timeline seconds inside the gap") }, ["track_id"]),
    run: (p, a) => {
      const t = trackOrThrow(p, a.track_id);
      return a.at === undefined ? closeAllGaps(p, t.id) : closeGap(p, t.id, f(p, a.at));
    },
  },
  {
    name: "set_flip",
    description: "Mirror pictures: horizontal flips left-right, vertical flips upside down. A direction left out keeps its state.",
    input: S.obj({ clip_ids: S.ids("Visual clips"), horizontal: S.bool("Flipped left-right"), vertical: S.bool("Flipped upside down") }, ["clip_ids"]),
    run: (p, a) => {
      const ids = a.clip_ids as Id[];
      ids.forEach((id) => clipOrThrow(p, id));
      return ops.setFlip(p, ids, { horizontal: a.horizontal as boolean | undefined, vertical: a.vertical as boolean | undefined });
    },
  },
  {
    name: "set_blend",
    description: "How a picture mixes with what is under it (the inspector's Blend). screen or add for light leaks, flares and glows shot on black; multiply for textures and paper on white; overlay or softLight for grain and grunge; color tints what is under it and keeps its light and dark, luminosity the reverse, hue and saturation carry only that one. normal undoes it.",
    input: S.obj({ clip_ids: S.ids("Visual clips"), mode: S.str("Blend mode", { enum: BLEND_MODES.map(([m]) => m) }) }, ["clip_ids", "mode"]),
    run: (p, a) =>
      (a.clip_ids as Id[]).reduce((q, id) => {
        const { clip } = clipOrThrow(q, id);
        if (!("blend" in clip)) throw new CommandError(`${clip.type} clips have no blend mode`);
        return ops.updateClip(q, id, (c) => ({ ...c, blend: a.mode }) as Clip);
      }, p),
  },
  {
    name: "set_chroma_key",
    description: "Key out a color (green or blue screen) so what is below shows through, as CapCut's Chroma key. color is the backdrop's color (#00b140 is studio green); similarity 0..1 (default 0.4) is how close a pixel must be to vanish, smoothness 0..1 (default 0.1) softens edges, spill 0..1 (default 0.5) takes the green cast off the subject. enabled=false turns it off and keeps the settings.",
    input: S.obj(
      {
        clip_ids: S.ids("Video or image clips"),
        color: S.str("Key color, CSS hex"),
        similarity: S.num("0..1", { minimum: 0, maximum: 1 }),
        smoothness: S.num("0..1", { minimum: 0, maximum: 1 }),
        spill: S.num("0..1", { minimum: 0, maximum: 1 }),
        enabled: S.bool("Keying on (default true)"),
      },
      ["clip_ids"],
    ),
    run: (p, a) =>
      (a.clip_ids as Id[]).reduce((q, id) => {
        const { clip } = clipOrThrow(q, id);
        if (clip.type !== "video" && clip.type !== "image") throw new CommandError("Only video and image clips can be keyed");
        for (const k of CHROMA_PARAMS) if (a[k] !== undefined) keyedElsewhere(clip, `chromaKey.${k}`);
        const was = clip.chromaKey ?? { enabled: true, color: "#00b140", similarity: 0.4, smoothness: 0.1, spill: 0.5 };
        const num = (k: "similarity" | "smoothness" | "spill") => (a[k] === undefined ? was[k] : Math.max(0, Math.min(1, Number(a[k]))));
        const key = { enabled: a.enabled !== false, color: String(a.color ?? was.color), similarity: num("similarity"), smoothness: num("smoothness"), spill: num("spill") };
        return ops.updateClip(q, id, (c) => ({ ...c, chromaKey: key }) as Clip);
      }, p),
  },
  {
    name: "set_luma_key",
    description: "Make the dark part of a picture see-through, or with invert the bright part, so what is below shows: smoke, sparks, ink and light leaks filmed on black, a drawing on white paper. threshold 0..1 (default 0.05) is how far from black (or white) still vanishes whole; softness 0..1 (default 1) is how gradually the rest comes in: keep 1 for smoke, glows and light leaks, whose dim parts turn gray below it, and take about 0.2 for something solid, which 1 leaves partly see-through. Works with a chroma key on the same clip. enabled=false turns it off and keeps the settings. lumaKey.threshold and lumaKey.softness keyframe.",
    input: S.obj(
      {
        clip_ids: S.ids("Video or image clips"),
        threshold: S.num("How far from black (invert: white) vanishes whole", { minimum: 0, maximum: 1 }),
        softness: S.num("How gradually the rest comes in: 1 smoke and glows, 0.2 something solid", { minimum: 0, maximum: 1 }),
        invert: S.bool("Remove the bright part instead of the dark (default false)"),
        enabled: S.bool("Keying on (default true)"),
      },
      ["clip_ids"],
    ),
    run: (p, a) =>
      (a.clip_ids as Id[]).reduce((q, id) => {
        const { clip } = clipOrThrow(q, id);
        if (clip.type !== "video" && clip.type !== "image") throw new CommandError("Only video and image clips can be keyed");
        for (const k of LUMA_PARAMS) if (a[k] !== undefined) keyedElsewhere(clip, `lumaKey.${k}`);
        const { invert: was, ...now } = clip.lumaKey ?? LUMA_DEFAULT;
        const invert = a.invert ?? was;
        const lumaKey = { ...now, enabled: a.enabled !== false, ...(a.threshold !== undefined ? { threshold: Number(a.threshold) } : {}), ...(a.softness !== undefined ? { softness: Number(a.softness) } : {}), ...(invert ? { invert: true } : {}) };
        return ops.updateClip(q, id, (c) => ({ ...c, lumaKey }) as Clip);
      }, p),
  },
  {
    name: "set_canvas_fill",
    description: "What fills the canvas around a picture that does not cover it (CapCut's Canvas): blur (the clip itself, scaled to cover and blurred; amount 0..100, default 50), color (a solid color), or none. The usual fix for horizontal footage on a vertical canvas without cropping it.",
    input: S.obj(
      {
        clip_ids: S.ids("Video or image clips"),
        fill: S.str("Kind of fill", { enum: ["blur", "color", "none"] }),
        amount: S.num("Blur strength 0..100", { minimum: 0, maximum: 100 }),
        color: S.str("Fill color, CSS hex"),
      },
      ["clip_ids", "fill"],
    ),
    run: (p, a) =>
      (a.clip_ids as Id[]).reduce((q, id) => {
        const { clip } = clipOrThrow(q, id);
        if (clip.type !== "video" && clip.type !== "image") throw new CommandError("Only video and image clips have a canvas fill");
        return ops.updateClip(q, id, (c) => {
          const { canvas: _, ...rest } = c as Clip & { canvas?: unknown };
          if (a.fill === "none") return rest as Clip;
          const canvas = a.fill === "color" ? { type: "color", color: String(a.color ?? "#000000") } : { type: "blur", amount: Math.max(0, Math.min(100, Number(a.amount ?? 50))) };
          return { ...rest, canvas } as Clip;
        });
      }, p),
  },
  {
    name: "set_pitch",
    description: "Shift sound by -12..12 semitones without changing speed, duration or timing. Works with reverse and speed curves. 0 resets it. Pitch is not keyframeable; use set_pitch or set_param pitch without at.",
    input: S.obj({ clip_ids: S.ids("Audio or video clips"), semitones: S.num("Semitones relative to the original pitch; 12 is an octave up", { minimum: -12, maximum: 12 }) }, ["clip_ids", "semitones"]),
    run: (p, a) => fxEdit(p, a, "pitch shift", (c) => ({ ...c, pitch: Number(a.semitones) }) as Clip),
  },
  {
    name: "apply_voice_preset",
    description: "Apply a voice changer as ordinary editable settings (pitch, EQ, compressor, filters, saturation, ring modulation, mono, echo and reverb). Replaces those settings and their keyframes; none clears them to defaults. Keeps volume, fades, timing and tape stop. The voice label is descriptive only. Fine-tune pitch with set_pitch and processor numbers with set_param (not keyframeable).",
    input: S.obj({ clip_ids: S.ids("Audio or video clips"), preset: S.str("Voice character, or none to restore the preset's settings to defaults", { enum: ["none", ...Object.keys(VOICE_PRESETS)] }) }, ["clip_ids", "preset"]),
    run: (p, a) => fxEdit(p, a, "voice changer", (c) => applyVoicePreset(c, String(a.preset))),
  },
  {
    name: "set_fades",
    description: "Fade a clip's sound in and out, in SECONDS (a music bed: fade_in 1, fade_out 2). Works on audio clips and on video clips' own sound; a value left out keeps its fade, 0 removes it. curve sets both shapes, curve_in and curve_out override each side. Each fade is at most half the clip. Pictures fade with set_animation (slot in or out, type fade).",
    input: S.obj({ clip_ids: S.ids("Audio or video clips"), fade_in: S.num("Seconds", { minimum: 0 }), fade_out: S.num("Seconds", { minimum: 0 }), curve: fadeCurveSchema(), curve_in: fadeCurveSchema(), curve_out: fadeCurveSchema() }, ["clip_ids"]),
    run: (p, a) => {
      if ([a.fade_in, a.fade_out, a.curve, a.curve_in, a.curve_out].every((x) => x === undefined)) throw new CommandError("give fade_in, fade_out (seconds), or a curve");
      return (a.clip_ids as Id[]).reduce((q, id) => {
        const { clip, track } = clipOrThrow(q, id);
        if (!("fadeIn" in clip)) throw new CommandError(`${clip.type} clips have no sound to fade; use set_animation with type fade for pictures`);
        if (track.locked) throw new CommandError(`track ${track.name} is locked`);
        const cap = (v: unknown) => Math.min(Math.floor(clip.duration / 2), Math.max(0, f(q, Number(v))));
        return ops.updateClip(q, id, (c) => ({ ...c, ...(a.fade_in !== undefined ? { fadeIn: cap(a.fade_in) } : {}), ...(a.fade_out !== undefined ? { fadeOut: cap(a.fade_out) } : {}), ...((a.curve_in ?? a.curve) !== undefined ? { fadeInCurve: a.curve_in ?? a.curve } : {}), ...((a.curve_out ?? a.curve) !== undefined ? { fadeOutCurve: a.curve_out ?? a.curve } : {}) }) as Clip);
      }, p);
    },
  },
  {
    name: "move_track",
    description: "Move a track up or down the stack, next to another track of its kind: above_track_id or below_track_id. tracks[0] in describe_project is the top. Higher pictures cover lower ones, and an adjustment clip grades every track below it, so a grade's track goes under the titles' and captions'. The main track stays the bottom video track.",
    input: S.obj({ track_id: S.str("The track to move"), above_track_id: S.str("Put it just above this track"), below_track_id: S.str("Put it just below this track") }, ["track_id"]),
    run: (p, a) => {
      const track = p.tracks.find((t) => t.id === a.track_id);
      if (!track) throw new CommandError(`no track with id ${a.track_id}`);
      if ((a.above_track_id === undefined) === (a.below_track_id === undefined)) throw new CommandError("give above_track_id or below_track_id");
      const below = a.below_track_id !== undefined;
      const target = p.tracks.find((t) => t.id === (below ? a.below_track_id : a.above_track_id));
      if (!target || target === track) throw new CommandError(`no other track with id ${below ? a.below_track_id : a.above_track_id}`);
      if (target.kind !== track.kind) throw new CommandError(`${track.name} holds ${track.kind} and ${target.name} ${target.kind}: tracks move among their own kind`);
      if (track.main || (below && target.main)) throw new CommandError("the main track stays the bottom video track");
      const rest = p.tracks.filter((t) => t !== track);
      const at = rest.indexOf(target) + (below ? 1 : 0);
      return { ...p, tracks: [...rest.slice(0, at), track, ...rest.slice(at)] };
    },
  },
  {
    name: "slip_clip",
    description: "Slip a video or audio clip: play a later (by > 0) or earlier (by < 0) part of its source, keeping its place and length on the timeline, as when a shot's cut lands right but its moment is wrong. by is seconds of the source file, like in and cut_ranges, at any speed or ramp: in moves by exactly that much. Stops at the ends of the source, and says so.",
    input: S.obj({ clip_id: S.str("Video or audio clip"), by: S.num("Seconds of source to move by (the in-point moves this much, whatever the clip's speed): positive shows later material") }, ["clip_id", "by"]),
    run: (p, a, report) => {
      const { clip } = clipOrThrow(p, a.clip_id);
      if (!("in" in clip)) throw new CommandError(`${clip.type} clips have no source to slip`);
      // It answered "the source ends there" for a freeze (ADR-106).
      if ("freeze" in clip && clip.freeze) throw new CommandError("a freeze frame holds one frame of its source, so there is nothing to slip: freeze the shot again (set_speed freeze) at the moment wanted");
      const by = Number(a.by);
      const { project, moved } = ops.slipBySource(p, clip.id, by);
      if (report && Math.abs(moved - by) > 5e-4) (report.notes ??= []).push(`Slipped ${+moved.toFixed(3)} s, not ${by} s: the source ${by > 0 ? "ends" : "starts"} there.`);
      return project;
    },
  },
  {
    name: "duplicate_clips",
    description: "Copy clips with everything on them (effects, keyframes, animations, style), the earliest copy starting at `at` seconds (default: right after the last of them ends), each on its own clip's track or a new track above where that is taken. Answers with the copies. The way to repeat a styled title or a lower third. A compound clip's copy plays the same nested timeline (an edit inside shows in both) unless unique is true: then it gets its own copy of the timeline, and of every compound nested in it (answered under added_compounds), a template to change with edit_compound, e.g. command replace_clip to put other footage in a styled window.",
    input: S.obj({ clip_ids: S.ids("Clips to copy"), at: S.num("Seconds where the earliest copy starts", { minimum: 0 }), unique: S.bool("Compound clips: copy their nested timelines too (and the compounds nested in them), so each copy can change on its own (default false: shared)") }, ["clip_ids"]),
    run: (p, a) => {
      const found = (a.clip_ids as Id[]).map((id) => clipOrThrow(p, id));
      const origin = Math.min(...found.map((x) => x.clip.start));
      const at = a.at === undefined ? Math.max(...found.map((x) => x.clip.start + x.clip.duration)) : f(p, a.at);
      const copies = regroupCopies(found.map((x) => x.clip));
      return copies.reduce((q, c, i) => {
        let clip = { ...c, id: uid("c"), start: at + c.start - origin } as Clip;
        if (a.unique === true && clip.type === "compound") {
          const made = copyCompound(q, clip.compoundId);
          q = made.project;
          clip = { ...clip, compoundId: made.compoundId };
        }
        return ops.placeClip(q, found[i].track.id, clip, { collision: "newTrack" });
      }, p);
    },
  },
  {
    name: "set_crop",
    description: `Crop pictures, as CapCut's Crop does. left, top, right and bottom are fractions of the source trimmed from each edge (0 keeps the edge; each pair must leave at least ${MIN_CROP * 100}% of the picture); edges left out keep their value. Or give ratio instead for the largest centered crop of that shape on each clip's source (original: uncropped). feather softens inward in pixels at a 1080-tall render (0 is hard). The crop is cut from the source before flips, scale and rotation, and the part kept stays where it was.`,
    input: S.obj(
      {
        clip_ids: S.ids("Visual clips"),
        left: S.num("Fraction trimmed from the source's left", { minimum: 0, maximum: 1 - MIN_CROP }),
        top: S.num("Fraction trimmed from the top", { minimum: 0, maximum: 1 - MIN_CROP }),
        right: S.num("Fraction trimmed from the right", { minimum: 0, maximum: 1 - MIN_CROP }),
        bottom: S.num("Fraction trimmed from the bottom", { minimum: 0, maximum: 1 - MIN_CROP }),
        feather: S.num("Inward edge softness, pixels at a 1080-tall render", { minimum: 0, maximum: 1080 }),
        ratio: S.str("Crop to this shape, centered", { enum: CROP_RATIOS.filter((r) => r !== "free") }),
      },
      ["clip_ids"],
    ),
    run: (p, a) => {
      const ids = a.clip_ids as Id[];
      const edges = Object.fromEntries((["left", "top", "right", "bottom", "feather"] as const).filter((k) => a[k] !== undefined).map((k) => [k, Number(a[k])])) as Partial<Crop>;
      for (const id of ids) {
        const { clip } = clipOrThrow(p, id);
        if (!("crop" in clip)) throw new CommandError(`${clip.type} clips have no picture to crop`);
        if (a.ratio === undefined && !validCrop({ ...clip.crop, ...edges })) throw new CommandError(`the crop on ${id} must leave at least ${MIN_CROP * 100}% of the picture each way`);
      }
      if (a.ratio !== undefined) {
        if (Object.keys(edges).some((k) => k !== "feather")) throw new CommandError("give either edges or a ratio, not both");
        return cropClips(cropToRatio(p, ids, a.ratio as CropRatio), ids, a.feather !== undefined ? { feather: Number(a.feather) } : {});
      }
      return cropClips(p, ids, edges);
    },
  },
  {
    name: "set_mask",
    description: "Masks on pictures and adjustment layers (canvas fractions on an adjustment): shape linear (keeps above a line), mirror (a band), circle, rectangle, heart, star or path; none removes it. x and y move its center from the picture's center, width and height size it, all as fractions of the visible picture's width and height (so on a 16:9 picture width 0.44 with height 0.44 is an oval: aspect 1 makes a round circle or a square, its height following its width, or its width a height given alone); rotation in degrees turns it; feather 0..1 softens the edge; radius 0..1 rounds a rectangle's corners; invert keeps the outside. A new mask starts centered at 0.6 of the picture (hearts and stars square); a path starts at unit width and height. A circle, rectangle, heart or star reaching past the picture's edge is cut flat there: the answer's notes name the edge and the x, y or size that keeps it whole. Values left out keep theirs. With at (timeline seconds), the values given are keyed there: one with no keys yet first gets a key at the clip's start holding what it was, so two calls (the same values at the moment it leaves, the new ones where it lands) move the mask; on a mask this call makes, at is not used (the answer says so). For path, points are anchors in the mask's own frame as layer fractions; width/height multiply them before rotation and position. in/out are two-number bezier handle offsets; closed defaults true (false leaves an unfilled draft). Points do not animate; at keys only the mask transform. A clip can hold several masks: mask 2 adds a second one (its shape is needed), 3 a third, and the same number changes or, with shape none, removes it; mode is how one joins those before it (add, subtract, intersect) and opacity how much of it counts. Without mask, the call is about the first, and none removes them all. A spotlight that follows a screen recording's zooms is add_callout.",
    input: S.obj(
      {
        clip_ids: S.ids("Visual or adjustment clips"),
        mask: { type: "integer", description: "Which of the clip's masks, from 1 (default); one more than it has adds one", minimum: 1 },
        shape: S.str("Mask shape", { enum: ["none", ...MASK_SHAPES] }),
        mode: S.str("How it joins the masks before it: add shows it too, subtract cuts it out, intersect keeps only the overlap. The first mask's subtract cuts it out of the whole picture", { enum: ["add", "subtract", "intersect"] }),
        opacity: S.num("How much of it counts, 1 all", { minimum: 0, maximum: 1 }),
        x: S.num("Center offset, fraction of the picture's width", { minimum: -1, maximum: 1 }),
        y: S.num("Center offset, fraction of the picture's height", { minimum: -1, maximum: 1 }),
        width: S.num("Fraction of the picture's width", { minimum: 0.01, maximum: 2 }),
        height: S.num("Fraction of the picture's height", { minimum: 0.01, maximum: 2 }),
        rotation: S.num("Degrees, clockwise", { minimum: -360, maximum: 360 }),
        feather: S.num("Edge softness", { minimum: 0, maximum: 1 }),
        radius: S.num("Rectangle corner roundness", { minimum: 0, maximum: 1 }),
        points: { type: "array", description: "Path anchors (maximum 256), local layer fractions; absent handles are straight corners", items: S.obj({
          x: S.num("Anchor X, fraction of the layer width", { minimum: -4, maximum: 4 }),
          y: S.num("Anchor Y, fraction of the layer height", { minimum: -4, maximum: 4 }),
          in: { type: "array", description: "Incoming bezier handle offset [x,y]", items: S.num("Handle offset in layer fractions", { minimum: -4, maximum: 4 }) },
          out: { type: "array", description: "Outgoing bezier handle offset [x,y]", items: S.num("Handle offset in layer fractions", { minimum: -4, maximum: 4 }) },
        }, ["x", "y"]) },
        closed: S.bool("Close the path (default true); false keeps an unfilled draft"),
        invert: S.bool("Keep the outside instead"),
        aspect: S.num("The mask's width over its height in pixels (1: a round circle, a square); its height follows from width, or its width from a height given alone", { minimum: 0.05, maximum: 20 }),
        at: S.num("Timeline seconds, for animated values"),
      },
      ["clip_ids"],
    ),
    run: (p, a, report) => {
      if (a.aspect !== undefined && a.width !== undefined && a.height !== undefined) throw new CommandError("give width or height with aspect, not both: aspect sets the other");
      for (const id of a.clip_ids as Id[]) {
        const { clip } = clipOrThrow(p, id);
        if (clip.type === "audio") throw new CommandError(`${clip.type} clips have no picture to mask`);
        const had = masksOf(clip), i = Number(a.mask ?? 1) - 1;
        const now = had[i];
        // The mask and its keys: kept, they animated the next mask (ADR-108).
        if (a.shape === "none") {
          if (a.mask !== undefined && !now) throw new CommandError(`clip ${id} has no mask ${i + 1}: it has ${had.length}`);
          p = ops.updateClip(p, clip.id, (c) => (a.mask !== undefined ? withoutMask(c, i) : had.reduce((x) => withoutMask(x, 0), c)));
          continue;
        }
        if (i > had.length) throw new CommandError(`clip ${id} has ${had.length || "no"} mask${had.length === 1 ? "" : "s"}: the next one to add is mask ${had.length + 1}`);
        if (!now && a.shape === undefined) throw new CommandError(`clip ${id} has no mask${i ? ` ${i + 1}` : ""} yet: give a shape`);
        const path = now ? maskPath(clip, i) : "";
        if (now) for (const k of MASK_PARAMS) if (a[k] !== undefined) keyedNeedsAt(clip, `${path}.${k}`, a.at);
        const shape = (a.shape as MaskShape | undefined) ?? now!.shape;
        let mask: Mask = now ? { ...now, shape } : newMask(shape, pictureAspect(p, clip, clip.start));
        if (a.points !== undefined) {
          const points = cleanMaskPoints(a.points);
          if (!points) throw new CommandError("path points need finite anchors and two-number handles, at most 256 points");
          if (shape !== "path") throw new CommandError("points require a path mask");
          // ponytail: individual anchors are static; animate the mask transform
          // with at today, add topology-aware point keys for morphing later.
          mask = { ...mask, points, closed: a.closed !== false };
        }
        if (a.closed !== undefined) mask = { ...mask, closed: a.closed === true };
        if (a.invert !== undefined) mask = { ...mask, invert: a.invert === true };
        if (a.mode !== undefined) mask = { ...mask, mode: a.mode === "add" ? undefined : (a.mode as Mask["mode"]) };
        // Absent is 1, and a key's path needs the number it starts from.
        if (a.opacity !== undefined) mask = { opacity: 1, ...mask };
        p = ops.updateClip(p, clip.id, (c) => withMask(c, i, mask, uid("mk")));
        const base = maskPath(ops.findClip(p, clip.id)!.clip, i);
        const rel = a.at !== undefined ? f(p, a.at) - clip.start : undefined;
        const at = clip.start + (rel ?? 0);
        // aspect: the size the caller left out, so the mask is that many
        // pixels wide for each tall on this picture (ADR-116).
        const sizes: Record<string, unknown> = { ...a };
        if (a.aspect !== undefined) {
          const now = ops.findClip(p, clip.id)!.clip as Exclude<Clip, { type: "audio" }>;
          const width = a.width !== undefined ? Number(a.width) : a.height !== undefined ? undefined : paramAt(now, `${base}.width`, rel ?? 0);
          const s = sizeForAspect({ width, height: a.height !== undefined ? Number(a.height) : undefined }, Number(a.aspect), pictureAspect(p, now, at));
          sizes.width = +s.width.toFixed(5);
          sizes.height = +s.height.toFixed(5);
          if (path) for (const k of ["width", "height"] as const) keyedNeedsAt(clip, `${path}.${k}`, a.at);
        }
        // at keys what it is given, from the values the mask had at the
        // clip's start when they were still: it used to set them for the
        // whole clip and say nothing (Claude film test 3, ADR-120).
        for (const k of MASK_PARAMS) {
          if (sizes[k] === undefined) continue;
          p = now && rel !== undefined ? keyFrom(p, clip.id, `${base}.${k}`, Number(sizes[k]), rel) : ops.setParam(p, [clip.id], `${base}.${k}`, Number(sizes[k]), rel);
        }
        if (!now && rel !== undefined && report && MASK_PARAMS.some((k) => sizes[k] !== undefined)) (report.notes ??= []).push(`The mask on ${clip.id} is new, so its values hold from the clip's start; set_mask again with at keys a move from them.`);
        const note = maskEdgeNote(p, clip.id, i, rel ?? 0, at);
        if (note && report) (report.notes ??= []).push(note);
      }
      return p;
    },
  },
  // ---- graphics and compositing (ADR-056 to ADR-059, ADR-062) ----
  {
    name: "set_track_matte",
    description:
      "Cut a clip with a track matte (After Effects'): it shows only where another clip's picture is, the basis of video inside text, logo reveals and wipe reveals. mode alpha (default) keeps where the matte is opaque, alphaInverted where it is transparent, luma where it is bright, lumaInverted where it is dark. matte_clip_id: a visual clip of the same timeline (text, shape, picture, video), 'above' for whatever is on the video track directly above at each frame (keeps working after cuts), or 'none' to remove the matte; left out, the current matte stays (a new one uses 'above'). The matte clip is not drawn itself but keeps its transform, animations and keyframes, so animating the matte animates the reveal. Example, video inside big text: add_text {text: 'SUMMER', style: {size: 420}} then set_mask {clip_ids: [<video>], matte: {matte_clip_id: <text>}}.",
    input: S.obj(
      {
        clip_id: S.str("The clip to cut (it is what shows)"),
        matte_clip_id: S.str("The matte clip's id, 'above' (the video track directly above) or 'none'"),
        mode: S.str("alpha: show where the matte is opaque (default); alphaInverted: where it is not; luma: where it is bright; lumaInverted: where it is dark", { enum: MATTE_MODES }),
      },
      ["clip_id"],
    ),
    run: (p, a) => {
      const { clip, trackIndex } = clipOrThrow(p, a.clip_id);
      if (!("transform" in clip)) throw new CommandError(`${clip.type} clips have no picture to cut with a matte`);
      if (a.matte_clip_id === "none") {
        return ops.updateClip(p, clip.id, (c) => {
          const { trackMatte: _, ...rest } = c as Clip & { trackMatte?: unknown };
          return rest as Clip;
        });
      }
      const mode = (a.mode as MatteMode | undefined) ?? clip.trackMatte?.mode ?? "alpha";
      const which = a.matte_clip_id === undefined ? (clip.trackMatte ? (clip.trackMatte.clipId ?? "above") : "above") : String(a.matte_clip_id);
      let matte: TrackMatte = { mode };
      if (which === "above") {
        if (!trackAbove(p.tracks, trackIndex)) throw new CommandError("there is no video track directly above this clip's track: name the matte with matte_clip_id instead");
      } else {
        const m = clipOrThrow(p, which).clip;
        if (m.id === clip.id) throw new CommandError("a clip cannot be its own matte");
        if (!("transform" in m)) throw new CommandError(`${m.type} clips have no picture to be a matte`);
        matte = { clipId: m.id, mode };
      }
      return ops.updateClip(p, clip.id, (c) => ({ ...c, trackMatte: matte }) as Clip);
    },
  },
  {
    name: "add_shape",
    description:
      "Add a shape layer: a rectangle, rounded_rectangle, ellipse or line, with a solid or two-color gradient fill, an outline and a draw-on amount. The pieces of lower thirds, callouts, CTA buttons (a rounded_rectangle with radius 1 is a pill), progress bars and end cards. It lands above everything at that time (or on track_id), so add a box before the text that sits on it. Sizes are fractions of the canvas; x and y move its center from the canvas center. Every number animates: set_param or set_keyframes on shape.width, shape.height, shape.radius, shape.stroke.width, shape.draw, shape.feather, shape.gradient.angle, shape.gradient.x, shape.gradient.y, shape.gradient.radius, plus the usual transform.*, opacity. Draw a line or outline on by keying shape.draw from 0 to 1. Soft light without image files: an ellipse with feather (a soft edge, pixels) or a radial gradient to transparent is a glow; add a blur effect (amount up to 500) for more. Example lower-third bar: {kind: 'rectangle', start: 1, duration: 4, x: -0.25, y: 0.33, width: 0.4, height: 0.09, color: '#101418'}; a background glow: {kind: 'ellipse', start: 0, duration: 8, width: 0.6, height: 0.8, gradient: {kind: 'radial', from: '#6a5cffcc', to: 'transparent'}, feather: 120}. Overwrite reports overwritten: [{id, kind, what: removed or trimmed}]. Use another track to preserve existing clips.",
    input: S.obj(
      {
        kind: S.str("Shape", { enum: ["rectangle", "rounded_rectangle", "ellipse", "line"] }),
        start: S.num("Seconds", { minimum: 0 }),
        duration: S.num("Seconds", { minimum: 0.001 }),
        x: S.num("Center's horizontal offset from the canvas center, fraction of its width (-0.5 left edge .. 0.5 right edge; default 0)"),
        y: S.num("Center's vertical offset, fraction of the canvas height (-0.5 top .. 0.5 bottom; 0.35 is lower-third height; default 0)"),
        width: S.num("Width, fraction of the canvas width (a line's length); default 0.3, an ellipse 0.2", { minimum: 0.001, maximum: 4 }),
        height: S.num("Height, fraction of the canvas height (unused by lines); default 0.1, an ellipse a circle as wide as width", { minimum: 0.001, maximum: 4 }),
        color: S.str("Fill color, CSS: '#ff3366', '#00000099' (with alpha), 'rgba(0,0,0,0.6)', 'white'; a line's color. Default #ffffff"),
        gradient: S.obj(
          {
            from: S.str("Color at the start (radial: the center)"),
            to: S.str("Color at the end (radial: the rim); 'transparent' fades out"),
            angle: S.num("Linear: degrees, 0 runs left to right (default), 90 top to bottom, 45 diagonal"),
            ...RADIAL_FIELDS,
          },
          ["from", "to"],
          "A two-color fill instead of color: linear (default) or radial",
        ),
        fill: S.bool("false draws only the outline (give stroke_width); default true"),
        stroke_color: S.str("Outline color, CSS; default white, or color when fill is false"),
        stroke_width: S.num("Outline width in pixels at a 1080-pixel-tall canvas, centered on the edge; a line's thickness (default 8). Default no outline", { minimum: 0, maximum: 400 }),
        radius: S.num("Rectangle corner roundness: 0 square, 1 a pill (radius half the shorter side); rounded_rectangle defaults to 0.35", { minimum: 0, maximum: 1 }),
        draw: S.num("Share of the outline or line drawn, 0..1, from the top center clockwise (a line: from its left end), as After Effects' Trim Paths End; fills are not trimmed. Default 1", { minimum: 0, maximum: 1 }),
        feather: S.num(`Soft edge: the shape blurred, its edge fading over this many pixels at 1080p, centered on it, with a Gaussian falloff (0 crisp, default); a feather wider than the shape also dims its middle, as a blur would. An ellipse feathered by half its size or more is a soft glow`, { minimum: 0, maximum: FEATHER_MAX }),
        rotation: S.num("Degrees, clockwise (turn a line to any angle)"),
        opacity: S.num("0..1, default 1", { minimum: 0, maximum: 1 }),
        track_id: S.str("Track id; default above everything at that time"),
        anchor: ANCHOR_SCHEMA,
      },
      ["kind", "start", "duration"],
    ),
    run: (p, a, report) => {
      if (a.anchor !== undefined && (a.x !== undefined || a.y !== undefined)) throw new CommandError("give x and y, or anchor (which places it), not both");
      const anchor = a.anchor !== undefined ? anchorArg(p, a.anchor) : undefined;
      const kind = a.kind === "rounded_rectangle" ? "rectangle" : (a.kind as Shape["kind"]);
      const color = colorArg(a.color, "color") ?? "#ffffff";
      const width = a.width !== undefined ? Number(a.width) : kind === "ellipse" ? 0.2 : 0.3;
      const height = a.height !== undefined ? Number(a.height) : kind === "ellipse" ? (width * p.width) / p.height : 0.1;
      const strokeColor = colorArg(a.stroke_color, "stroke_color");
      const strokeWidth = a.stroke_width !== undefined ? Number(a.stroke_width) : kind === "line" ? LINE_WIDTH : strokeColor ? 4 : 0;
      const shape: Shape = {
        kind,
        width,
        height,
        ...(kind === "rectangle" && (a.radius !== undefined || a.kind === "rounded_rectangle") ? { radius: Number(a.radius ?? 0.35) } : {}),
        ...(a.fill === false && kind !== "line" ? { fill: false } : {}),
        ...(a.gradient ? { gradient: gradientArg(a.gradient as Record<string, unknown>) } : {}),
        // A line's color, or an outline-only shape's, is its outline's
        // (ADR-110: fill false with a color drew a white outline).
        ...(strokeWidth > 0 ? { stroke: { color: strokeColor ?? (kind === "line" || (a.fill === false && a.color !== undefined) ? color : "#ffffff"), width: strokeWidth } } : {}),
        ...(a.draw !== undefined && Number(a.draw) < 1 ? { draw: Number(a.draw) } : {}),
        ...(Number(a.feather ?? 0) > 0 ? { feather: Number(a.feather) } : {}),
      };
      if (shape.fill === false && !shape.stroke) throw new CommandError("an outline-only shape needs stroke_width");
      const base = createColorClip(color, f(p, a.start), span(p, a.start, a.duration));
      const clip = {
        ...base,
        name: shapeLabel(shape),
        shape,
        opacity: Number(a.opacity ?? 1),
        transform: { ...base.transform, x: Number(a.x ?? 0), y: Number(a.y ?? 0), rotation: Number(a.rotation ?? 0) },
        ...(anchor ? { anchor } : {}),
      } as Clip;
      if (a.track_id === undefined) return placeOnTop(p, clip, "Graphics");
      const q = ops.addClip(p, trackFor(p, clip, a.track_id), clip);
      noteUnderAdjustment(q, clip.id, "a shape", report);
      return q;
    },
  },
  {
    name: "add_progress_bar",
    description: "Add a progress bar: a thin line along the bottom (or top) edge that fills from left to right as the video plays, so a viewer sees how far along it is (tutorials, list videos, shorts). It runs from start to end (default the whole project as it is now, so add it last), above everything. It is a line shape with shape.draw keyed 0 to 1: set_picture, set_param and delete_clips work on it; after the video's length changes, delete it and add it again.",
    input: S.obj({
      start: S.num("Seconds it starts filling; default 0", { minimum: 0 }),
      end: S.num("Seconds it is full; default the project's end", { minimum: 0 }),
      edge: S.str("Which edge it runs along; default bottom", { enum: ["bottom", "top"] }),
      thickness: S.num("Pixels at a 1080-pixel-tall canvas; default 10", { minimum: 1, maximum: 200 }),
      color: S.str("CSS color; default the brand kit's accent"),
      opacity: S.num("0..1, default 1", { minimum: 0, maximum: 1 }),
    }),
    run: (p, a) => {
      const start = f(p, a.start ?? 0);
      const end = a.end !== undefined ? f(p, a.end) : ops.projectDuration(p);
      if (end - start < 2) throw new CommandError(a.end === undefined && !ops.projectDuration(p) ? "the timeline is empty: add the video first, the bar last" : "end must be after start");
      const thickness = Number(a.thickness ?? 10);
      const shape: Shape = { kind: "line", width: 1, height: 0.1, stroke: { color: colorArg(a.color, "color") ?? brandOf(p).colors.accent, width: thickness } };
      const base = createColorClip(shape.stroke!.color, start, end - start);
      const y = (0.5 - thickness / 2 / 1080) * (a.edge === "top" ? -1 : 1);
      return placeOnTop(p, { ...base, name: "Progress bar", shape, opacity: Number(a.opacity ?? 1), transform: { ...base.transform, y }, keyframes: { "shape.draw": [{ f: 0, v: 0 }, { f: end - start - 1, v: 1 }] } } as Clip, "Graphics");
    },
  },
  {
    name: "add_audio_visualizer",
    description:
      "Add an audio visualizer: a graphic that moves with the sound under it, for music, lyric videos and podcast clips. Four looks: bars, line, ring (around an album cover or a portrait) and dots. It draws the same picture at a frame every time, in the preview and in the export, and follows later changes of the sound (trims, volume, speed, mute). It runs over the whole project unless start and duration say otherwise, above everything, low in the frame (a ring in the middle). Sizes are fractions of the canvas. It is a shape layer: set_picture changes it (shape, with shape.visualizer for what is below), its position, scale, rotation, opacity, blend, glow and shadow, and set_keyframes animates it, shape.width and shape.height too. Example, a ring around a cover: {look: 'ring', around_clip_id: 'c_cover', gradient: {from: '#ff5f8f', to: '#ffb35c'}}.",
    input: S.obj(
      {
        ...VISUALIZER_FIELDS,
        start: S.num("Seconds; default 0, or where around_clip_id starts", { minimum: 0 }),
        duration: S.num("Seconds; default to the end of the project, or of around_clip_id", { minimum: 0.001 }),
        x: S.num("Center's horizontal offset from the canvas center, fraction of its width; default 0"),
        y: S.num("Center's vertical offset, fraction of the canvas height, down positive"),
        width: S.num("Fraction of the canvas width", { minimum: 0.001, maximum: 4 }),
        height: S.num("Fraction of the canvas height: a full bar's length", { minimum: 0.001, maximum: 4 }),
        color: S.str("One color for all of it, CSS"),
        gradient: S.obj({ from: S.str("Color at the start (radial: the center)"), to: S.str("Color at the end"), angle: S.num("Degrees: 0 left to right (default), 90 top to bottom"), ...RADIAL_FIELDS }, ["from", "to"], "Two colors across it instead of color"),
        radius: S.num("Corners of its bars or cells: 0 square .. 1 round (default)", { minimum: 0, maximum: 1 }),
      },
      ["look"],
    ),
    run: (p, a, report) => {
      const look = a.look as SoundLook;
      const picture = a.around_clip_id !== undefined ? clipOrThrow(p, a.around_clip_id).clip : undefined;
      if (picture && (a.x !== undefined || a.y !== undefined || a.width !== undefined || a.height !== undefined)) throw new CommandError("give x, y, width and height, or around_clip_id (which places it), not both");
      const start = a.start !== undefined ? f(p, a.start) : (picture?.start ?? 0);
      const end = a.duration !== undefined ? start + span(p, a.start ?? framesToSeconds(start, p.fps), a.duration) : picture ? picture.start + picture.duration : ops.projectDuration(p);
      if (end <= start) throw new CommandError(ops.projectDuration(p) ? "start is past the end of the project: give duration" : "the timeline is empty: add the music or the video first, or give duration");
      const clip = visualizerClip(look, p, start, end - start), color = colorArg(a.color, "color");
      if (color) { clip.color = color; delete clip.shape.gradient; }
      if (a.gradient) clip.shape.gradient = gradientArg(a.gradient as Record<string, unknown>);
      for (const k of ["width", "height", "radius"] as const) if (a[k] !== undefined) clip.shape[k] = Number(a[k]);
      if (a.x !== undefined) clip.transform.x = Number(a.x);
      if (a.y !== undefined) clip.transform.y = Number(a.y);
      p = setVisualizer(placeOnTop(p, clip, "Graphics"), clip.id, a);
      const made = ops.findClip(p, clip.id)!.clip as typeof clip;
      if (report && !heardIn(p, made.shape.sound!.source, start, end)) (report.notes ??= []).push("Nothing it listens to plays there yet, so it stands at rest.");
      return p;
    },
  },
  {
    name: "add_callout",
    description:
      "Point at a part of a screen recording or shot, as explainers do: a ring, box or rounded box that draws on around region, with the rest of the frame dimmed through a hole the same shape, both pinned to clip_id's picture, so they stay on the part through that clip's zooms and pans (frame_region, keys) and any later edit of them; to glides them on to other parts. region is in fractions of that clip's source picture, as frame_region takes it (x, y its top-left corner): give the part itself, the ring is drawn a few pixels clear of it. Two shape layers, the dim under the ring, grouped (they move, copy and delete together; each edits like any shape), above everything at that time. Example, the Split button of a 2560x1440 recording, then the clip's edge: {clip_id: 'c_1', region: {x: 0.102, y: 0.542, w: 0.018, h: 0.03}, at: 14.2, duration: 4.3, to: [{region: {x: 0.515, y: 0.825, w: 0.06, h: 0.095}, at: 15.83}], sound: true}.",
    input: S.obj(
      {
        clip_id: S.str("The footage it points at (a video or picture clip on the same timeline)"),
        region: { ...REGION_SCHEMA, description: "The part to point at, in fractions of that clip's source picture: x, y its top-left corner" },
        shape: S.str("ring (an ellipse around it), box, or rounded (a box with round corners; default)", { enum: [...CALLOUT_SHAPES] }),
        dim: S.num("How dark the rest of the frame goes, 0 (no dim, only the ring) .. 1; default 0.5", { minimum: 0, maximum: 1 }),
        draw_on: S.num("Seconds the ring takes to draw on around it; 0 shows it whole at once. Default 0.35", { minimum: 0, maximum: 5 }),
        at: S.num("Timeline seconds it starts", { minimum: 0 }),
        duration: S.num("Seconds it stays; default 2", { minimum: 0.1 }),
        to: {
          type: "array",
          description: "Glides, in order: each reaches its region at its at (timeline seconds), moving there from where it was over glide seconds",
          items: S.obj({ region: { ...REGION_SCHEMA, description: "The next part, in the same clip's source fractions" }, at: S.num("Timeline seconds it arrives there", { minimum: 0 }), glide: S.num("Seconds the move takes, ending at at; default 0.4", { minimum: 0.03, maximum: 10 }), sound: S.bool("A soft click as it arrives there; default the callout's sound") }, ["region", "at"]),
        },
        color: S.str("The ring's color, CSS; default the brand kit's accent"),
        stroke_width: S.num(`The ring's outline, pixels at 1080p; default ${CALLOUT_STROKE}`, { minimum: 1, maximum: 40 }),
        sound: S.bool("A soft click as the ring draws on and as it arrives at each to (a to's own sound: false leaves that one silent, true clicks it alone), on the effects track (default false). Made on this computer: not inside a batch unless the project has a click already"),
      },
      ["clip_id", "region", "at"],
    ),
    run: (p, a, report) => {
      const { clip } = clipOrThrow(p, a.clip_id);
      if (!("transform" in clip)) throw new CommandError(`${clip.type} clips have no picture to point at`);
      const start = f(p, a.at), duration = span(p, a.at, a.duration ?? 2);
      const sec = (fr: number) => +framesToSeconds(fr, p.fps).toFixed(2);
      if (start >= clip.start + clip.duration || start + duration <= clip.start) throw new CommandError(`the callout (${sec(start)}-${sec(start + duration)} s) does not overlap ${clip.id} (${sec(clip.start)}-${sec(clip.start + clip.duration)} s): point at the clip playing then`);
      try {
        const made = addCallout(p, {
          clipId: clip.id,
          region: regionOf(a.region),
          shape: (a.shape as CalloutShape | undefined) ?? "rounded",
          dim: Number(a.dim ?? 0.5),
          start,
          duration,
          drawOn: f(p, a.draw_on ?? 0.35),
          to: ((a.to ?? []) as { region: unknown; at: number; glide?: number }[]).map((t) => ({ region: regionOf(t.region), f: f(p, t.at), glide: f(p, t.glide ?? 0.4) })),
          color: colorArg(a.color, "color"),
          ...(a.stroke_width !== undefined ? { strokeWidth: Number(a.stroke_width) } : {}),
        });
        // A click where it draws on and where it lands on each next part:
        // the fourth film test placed twelve arrival clicks by hand
        // (ADR-125). A to's own sound wins over the callout's.
        // A caption or title already over the part it points at is said at once (ADR-150).
        if (report) for (const k of textOverCallouts(made.project, new Set([made.ring, ...(made.dim ? [made.dim] : [])]))) (report.notes ??= []).push(`${k.message}: ${k.fix}.`);
        const clicks = [...(a.sound === true ? [start] : []), ...((a.to ?? []) as { at: number; sound?: boolean }[]).filter((t) => t.sound ?? a.sound === true).map((t) => f(p, t.at))];
        if (!clicks.length) return made.project;
        // The click's file is made outside the registry (automation.exec),
        // as add_sound_effect's are; here it is placed.
        const click = p.assets.find((x) => x.kind === "audio" && x.sound?.id === "click");
        if (!click) throw new CommandError("sound needs the click's file, which add_callout makes when it runs on its own (MCP or window.videoEditor.exec): inside a batch, add the callout without sound and add_sound_effect click at its start (and each to's at) after");
        return placeSounds(made.project, clicks.map((fr) => ({ name: "click", at: framesToSeconds(fr, p.fps), volume: 0.35 })), new Map([["click", click]]), start).project;
      } catch (e) {
        throw e instanceof CalloutError ? new CommandError(e.message) : e;
      }
    },
  },
  {
    name: "set_anchor",
    description:
      "Pin titles, shapes or stickers to a point of a clip's picture (anchor {clip_id, x, y}, source fractions as frame_region takes them), so they follow its zooms and pans; or none true to unpin them where they are. A pinned clip moved by hand (a drag, set_param on its position) is pinned again where it lands. describe_project shows each clip's anchor.",
    input: S.obj({ clip_ids: S.ids("The clips to pin or unpin (a callout's two parts: give both)"), anchor: ANCHOR_SCHEMA, none: S.bool("true: unpin them; they stay where they are now") }, ["clip_ids"]),
    run: (p, a) => {
      if ((a.anchor === undefined) === (a.none !== true)) throw new CommandError("give anchor (to pin) or none true (to unpin)");
      for (const id of a.clip_ids as Id[]) {
        const { clip } = clipOrThrow(p, id);
        if (!("transform" in clip)) throw new CommandError(`${clip.type} clips have no picture to pin`);
        if (a.none === true) {
          p = ops.updateClip(p, clip.id, (c) => omit(c as Clip & { anchor?: unknown }, "anchor") as Clip);
          continue;
        }
        const pin = anchorArg(p, a.anchor, clip.id);
        // A callout's ring or dim keeps its region's size, its glides go.
        const was = anchorOf(clip)?.keys[0];
        const keys = [{ ...pin.keys[0], ...(was?.w !== undefined ? { w: was.w, h: was.h } : {}) }];
        p = ops.updateClip(p, clip.id, (c) => ({ ...c, anchor: { ...anchorOf(c), ...pin, keys } }) as Clip);
      }
      return p;
    },
  },
  {
    name: "set_shape",
    description:
      "Change shape layers made with add_shape or add_audio_visualizer (same meanings and units). Values left out keep theirs. Numbers that are animated (have keyframes) get a keyframe at `at` instead; to start animating one, use set_keyframes on its path (shape.width, shape.height, shape.radius, shape.stroke.width, shape.draw, shape.feather, shape.gradient.angle, shape.gradient.x, shape.gradient.y, shape.gradient.radius). gradient with an empty from removes it; stroke_width 0 removes the outline; feather 0 makes the edge crisp.",
    input: S.obj(
      {
        clip_ids: S.ids("Shape clips"),
        kind: S.str("Shape", { enum: ["rectangle", "rounded_rectangle", "ellipse", "line"] }),
        width: S.num("Fraction of the canvas width", { minimum: 0.001, maximum: 4 }),
        height: S.num("Fraction of the canvas height", { minimum: 0.001, maximum: 4 }),
        color: S.str("Fill color, CSS"),
        gradient: S.obj({ from: S.str("Start color (radial: the center); empty removes the gradient"), to: S.str("End color (radial: the rim)"), angle: S.num("Linear: degrees, 0 left to right"), ...RADIAL_FIELDS }, ["from"], "A two-color fill instead of color: linear or radial"),
        fill: S.bool("false: outline only"),
        stroke_color: S.str("Outline color, CSS"),
        stroke_width: S.num("Pixels at 1080p; 0 removes the outline", { minimum: 0, maximum: 400 }),
        radius: S.num("Rectangle corners 0..1", { minimum: 0, maximum: 1 }),
        draw: S.num("Share drawn 0..1", { minimum: 0, maximum: 1 }),
        feather: S.num("Soft edge, pixels at 1080p; 0 crisp", { minimum: 0, maximum: FEATHER_MAX }),
        visualizer: S.obj(VISUALIZER_FIELDS, [], "An audio visualizer's own settings (add_audio_visualizer's); another look also takes that look's size and numbers, except those given here"),
        at: S.num("Timeline seconds, for animated values"),
      },
      ["clip_ids"],
    ),
    run: (p, a) => {
      for (const id of a.clip_ids as Id[]) {
        const { clip } = clipOrThrow(p, id);
        if (clip.type !== "color" || !clip.shape) throw new CommandError(`clip ${id} is not a shape (add one with add_shape)`);
        for (const k of ["width", "height", "radius", "draw", "feather"]) if (a[k] !== undefined) keyedNeedsAt(clip, `shape.${k}`, a.at);
        if (a.stroke_width !== undefined && Number(a.stroke_width) > 0) keyedNeedsAt(clip, "shape.stroke.width", a.at);
        const color = colorArg(a.color, "color");
        const strokeColor = colorArg(a.stroke_color, "stroke_color");
        const visualizer = a.visualizer as Record<string, unknown> | undefined;
        if (visualizer && !clip.shape.sound) throw new CommandError(`clip ${id} is not an audio visualizer (add one with add_audio_visualizer)`);
        const unused = clip.shape.sound && ["kind", "fill", "stroke_color", "stroke_width", "draw", "feather"].find((k) => a[k] !== undefined);
        if (unused) throw new CommandError(`${unused} does not change an audio visualizer: its look is visualizer.look, its colors color and gradient, its corners radius`);
        let s: Shape = { ...clip.shape };
        if (a.kind !== undefined) {
          s.kind = a.kind === "rounded_rectangle" ? "rectangle" : (a.kind as Shape["kind"]);
          if (a.kind === "rounded_rectangle" && !s.radius && a.radius === undefined) s.radius = 0.35;
        }
        if (a.fill !== undefined) s = a.fill === false ? { ...s, fill: false } : omit(s, "fill");
        const g = a.gradient as Record<string, unknown> | undefined;
        if (g) s = g.from === "" ? omit(s, "gradient") : { ...s, gradient: gradientArg({ ...s.gradient, ...g }) };
        // An outline-only shape's color is its outline's, as add_shape's (ADR-110).
        const outline = strokeColor ?? (s.fill === false && s.kind !== "line" ? color : undefined);
        if (outline || a.stroke_width !== undefined) {
          const w = a.stroke_width !== undefined ? Number(a.stroke_width) : (s.stroke?.width ?? (s.kind === "line" ? LINE_WIDTH : 4));
          s = w > 0 ? { ...s, stroke: { color: outline ?? s.stroke?.color ?? "#ffffff", width: s.stroke?.width ?? w } } : omit(s, "stroke");
        }
        if (s.fill === false && !s.stroke && s.kind !== "line") throw new CommandError("an outline-only shape needs stroke_width");
        // A feather is set as given (0 makes the edge crisp), or keyed when animated.
        if (a.feather !== undefined && !clip.keyframes?.["shape.feather"]?.length) s = Number(a.feather) > 0 ? { ...s, feather: Number(a.feather) } : omit(s, "feather");
        // A name that is still the shape's own label follows the shape.
        const name = clip.name === undefined || clip.name === shapeLabel(clip.shape) ? shapeLabel(s) : clip.name;
        p = ops.updateClip(p, clip.id, (c) => ({ ...c, shape: s, name, ...(color ? { color } : {}) }) as Clip);
        const rel = a.at !== undefined ? f(p, a.at) - clip.start : undefined;
        const nums: [string, unknown][] = [["width", a.width], ["height", a.height], ["radius", a.radius], ["draw", a.draw], ...(s.stroke && a.stroke_width !== undefined ? [["stroke.width", a.stroke_width] as [string, unknown]] : []), ...(clip.keyframes?.["shape.feather"]?.length ? [["feather", a.feather] as [string, unknown]] : [])];
        if (visualizer) p = setVisualizer(p, clip.id, visualizer);
        for (const [k, v] of nums) if (v !== undefined) p = ops.setParam(p, [clip.id], `shape.${k}`, Number(v), rel);
      }
      return p;
    },
  },
  {
    name: "set_motion_blur",
    description:
      "Motion blur from movement (After Effects'): while a clip moves (position, scale or rotation keyframes, wiggle, in/out animations, and moving transitions such as slides, pushes, zooms and spins), its picture is averaged over the camera's shutter, so fast moves streak instead of strobing. shutter_angle in degrees: 180 (default; film's and After Effects') blurs over half a frame centered on it, 360 a whole frame (heavier), 90 crisper. Still frames cost nothing; export and the paused viewer use up to 32 samples, playback fewer.",
    input: S.obj(
      {
        clip_ids: S.ids("Visual clips"),
        on: S.bool("Motion blur on or off"),
        shutter_angle: S.num("Degrees, 1..720; default 180", { minimum: 1, maximum: 720 }),
      },
      ["clip_ids", "on"],
    ),
    run: (p, a) =>
      (a.clip_ids as Id[]).reduce((q, id) => {
        const { clip } = clipOrThrow(q, id);
        if (!("transform" in clip)) throw new CommandError(`${clip.type} clips have no picture to blur`);
        return ops.updateClip(q, clip.id, (c) => {
          const { motionBlur: _, ...rest } = c as Clip & { motionBlur?: unknown };
          return (a.on ? { ...rest, motionBlur: { shutter: Number(a.shutter_angle ?? clip.motionBlur?.shutter ?? 180) } } : rest) as Clip;
        });
      }, p),
  },
  {
    name: "set_edge_mode",
    description:
      "What fills the canvas around a picture that is moved, shrunk, spun or shaken off it (After Effects' Motion Tile with Mirror Edges): mirror reflects the picture at its edges, seamless, the usual choice under camera shake, zoom-out and spin moves; repeat tiles it; none (default) leaves the canvas empty there. Pairs with set_wiggle and with scale below 1.",
    input: S.obj({ clip_ids: S.ids("Visual clips"), edge: S.str("What fills the frame where the picture ends: mirror its edge, repeat its last pixels, or none (the canvas shows)", { enum: ["none", "mirror", "repeat"] }) }, ["clip_ids", "edge"]),
    run: (p, a) =>
      (a.clip_ids as Id[]).reduce((q, id) => {
        const { clip } = clipOrThrow(q, id);
        if (!("transform" in clip)) throw new CommandError(`${clip.type} clips have no picture`);
        return ops.updateClip(q, clip.id, (c) => {
          const { edge: _, ...rest } = c as Clip & { edge?: unknown };
          return (a.edge === "none" ? rest : { ...rest, edge: a.edge as EdgeMode }) as Clip;
        });
      }, p),
  },
  // ---- picture repair (ADR-185) ----
  {
    name: "set_noise_reduction",
    description:
      "Take grain and high-ISO noise out of a video clip's picture. Each frame is averaged with the two before and the two after it, moved along the motion between them, so what moves stays sharp; where the picture has changed it falls back on the frame's own neighborhood. amount 0..100, default 50: 35 for light grain, 50 for a phone at night, 70 to 100 for heavy noise (fine texture as faint as the noise goes with it). Slower to play and export than an untouched clip, so leave it off clean footage. Animate with set_keyframes on denoise.amount. off: true removes it and its keyframes. The effect named Reduce image noise works inside one frame, on pictures and titles too; sound noise is clean_up_clip fix noise.",
    input: S.obj({ clip_ids: S.ids("Video clips"), amount: S.num("0..100, default 50", { minimum: 0, maximum: 100 }), off: S.bool("Remove it and its keyframes") }, ["clip_ids"]),
    run: (p, a) => setRepair(p, a, "denoise", (now) => ({ amount: Number(a.amount ?? now?.amount ?? 50) })),
  },
  {
    name: "set_lens",
    description:
      "Straighten the bend a wide lens gives lines near the edges of a video clip (action cameras, wide phones, drones). amount -100..100, default 50: about 75 for an action camera's widest setting, 45 for its medium one, 10 to 20 for a phone's wide camera; below 0 bends the other way, for a picture that pinches in. Judge it on a line that should be straight (preview_frames at). fill (default true) zooms until no empty edge shows; false keeps the whole picture, with curved empty edges. It works inside the clip's frame, under its crop and masks, and tracked or pinned layers follow it. Animate with set_keyframes on lens.amount. off: true removes it and its keyframes.",
    input: S.obj({ clip_ids: S.ids("Video clips"), amount: S.num("-100..100, default 50", { minimum: -100, maximum: 100 }), fill: S.bool("Zoom until no empty edge shows; default true"), off: S.bool("Remove it and its keyframes") }, ["clip_ids"]),
    run: (p, a) => setRepair(p, a, "lens", (now) => ({ amount: Number(a.amount ?? now?.amount ?? 50), fill: (a.fill as boolean | undefined) ?? now?.fill ?? true })),
  },
  // ---- soft light, shadows and animated type (ADR-069 to ADR-071) ----
  {
    name: "set_shadow",
    description:
      "A drop shadow under a picture: a video, image, title, shape or compound clip. It is cast by the finished picture, after its mask, crop, effects and track matte, so a rounded mask casts a rounded shadow and a compound clip (a floating UI window built from footage, a border and a bar) casts one shadow for the whole window. color (CSS, default black), blur: softness in pixels at 1080p, 0..600 (twice the Gaussian's sigma, as CSS box-shadow; default 60), x and y: how far it falls, pixels at 1080p, y down (default 0, 24), opacity 0..1 (default 0.5). A floating window: {blur: 80, y: 30, opacity: 0.55}; a contact shadow: {blur: 12, y: 4, opacity: 0.6}. Values left out keep theirs (or the defaults for a new shadow). Animate with set_keyframes on shadow.blur, shadow.x, shadow.y, shadow.opacity; values that are keyframed get a key at `at` instead. off: true removes it and its keyframes. Titles also have style.shadow, drawn with the letters; this one is cast by the whole title, box included.",
    input: S.obj(
      {
        clip_ids: S.ids("Visual clips"),
        color: S.str("CSS color; its alpha multiplies opacity"),
        blur: S.num("Softness, pixels at 1080p (0 hard-edged)", { minimum: 0, maximum: SHADOW_BLUR_MAX }),
        x: S.num("Horizontal fall, pixels at 1080p, right positive", { minimum: -SHADOW_OFFSET_MAX, maximum: SHADOW_OFFSET_MAX }),
        y: S.num("Vertical fall, pixels at 1080p, down positive", { minimum: -SHADOW_OFFSET_MAX, maximum: SHADOW_OFFSET_MAX }),
        opacity: S.num("0..1", { minimum: 0, maximum: 1 }),
        off: S.bool("Remove the shadow and its keyframes"),
        at: S.num("Timeline seconds, for keyframed values"),
      },
      ["clip_ids"],
    ),
    run: (p, a) => {
      const color = colorArg(a.color, "color");
      for (const id of a.clip_ids as Id[]) {
        const { clip } = clipOrThrow(p, id);
        if (!("transform" in clip)) throw new CommandError(`${clip.type} clips have no picture to cast a shadow`);
        if (a.off !== true) for (const k of SHADOW_PARAMS) if (a[k] !== undefined) keyedNeedsAt(clip, `shadow.${k}`, a.at);
        if (a.off === true) {
          p = ops.updateClip(p, clip.id, (c) => withoutKeys(omit(c as Clip & { shadow?: unknown }, "shadow") as Clip, SHADOW_PARAMS.map((k) => `shadow.${k}`)));
          continue;
        }
        const keyed = (k: string) => !!clip.keyframes?.[`shadow.${k}`]?.length;
        const now = clip.shadow ?? SHADOW_DEFAULT;
        const next = cleanShadow({
          ...now,
          ...(color ? { color } : {}),
          ...Object.fromEntries(SHADOW_PARAMS.filter((k) => a[k] !== undefined && !keyed(k)).map((k) => [k, Number(a[k])])),
        })!;
        p = ops.updateClip(p, clip.id, (c) => ({ ...c, shadow: next }) as Clip);
        const rel = a.at !== undefined ? f(p, a.at) - clip.start : undefined;
        for (const k of SHADOW_PARAMS) if (a[k] !== undefined && keyed(k)) p = ops.setParam(p, [clip.id], `shadow.${k}`, Number(a[k]), rel);
      }
      return p;
    },
  },
  {
    name: "set_border",
    description:
      "A border (stroke) around a picture: a video, image, title, shape or compound clip, as picture-in-picture shots and social layouts frame theirs. It follows the finished picture's edge, after its mask, crop, effects and track matte, outside it: a rounded mask gets a rounded border, a circle mask a ring, a compound clip one border around the whole window; set_shadow's shadow is cast by the picture and its border together. color (CSS, default white), width: pixels at 1080p outside the edge, 0..200 (default 8; it stays that wide however the clip is scaled), opacity 0..1 (default 1; the clip's opacity fades it too). A framed inset: {width: 10, color: '#ffffff'}; a thin dark keyline: {width: 2, color: '#000000', opacity: 0.6}. Values left out keep theirs (or the defaults for a new border). Animate with set_keyframes on border.width, border.opacity; values that are keyframed get a key at `at` instead. off: true removes it and its keyframes. Titles and shapes also have their own outline (style.stroke, stroke_width), drawn with the letters or the shape; this one goes around the whole finished picture, a title's box included.",
    input: S.obj(
      {
        clip_ids: S.ids("Visual clips"),
        color: S.str("CSS color; its alpha multiplies opacity"),
        width: S.num("Pixels at 1080p outside the picture's edge (0 shows none)", { minimum: 0, maximum: BORDER_WIDTH_MAX }),
        opacity: S.num("0..1", { minimum: 0, maximum: 1 }),
        off: S.bool("Remove the border and its keyframes"),
        at: S.num("Timeline seconds, for keyframed values"),
      },
      ["clip_ids"],
    ),
    run: (p, a) => {
      const color = colorArg(a.color, "color");
      for (const id of a.clip_ids as Id[]) {
        const { clip } = clipOrThrow(p, id);
        if (!("transform" in clip)) throw new CommandError(`${clip.type} clips have no picture to border`);
        if (a.off !== true) for (const k of BORDER_PARAMS) if (a[k] !== undefined) keyedNeedsAt(clip, `border.${k}`, a.at);
        if (a.off === true) {
          p = ops.updateClip(p, clip.id, (c) => withoutKeys(omit(c as Clip & { border?: unknown }, "border") as Clip, BORDER_PARAMS.map((k) => `border.${k}`)));
          continue;
        }
        const keyed = (k: string) => !!clip.keyframes?.[`border.${k}`]?.length;
        const next = cleanBorder({
          ...(clip.border ?? BORDER_DEFAULT),
          ...(color ? { color } : {}),
          ...Object.fromEntries(BORDER_PARAMS.filter((k) => a[k] !== undefined && !keyed(k)).map((k) => [k, Number(a[k])])),
        })!;
        p = ops.updateClip(p, clip.id, (c) => ({ ...c, border: next }) as Clip);
        const rel = a.at !== undefined ? f(p, a.at) - clip.start : undefined;
        for (const k of BORDER_PARAMS) if (a[k] !== undefined && keyed(k)) p = ops.setParam(p, [clip.id], `border.${k}`, Number(a[k]), rel);
      }
      return p;
    },
  },
  {
    name: "set_tilt",
    description:
      "Tilt a picture in perspective, as product films turn floating UI windows in depth (CSS rotateX and rotateY): x tips the top away (negative: the bottom), y turns the right side away (negative: the left), in degrees, seen from perspective pixels at 1080p in front of the canvas center (default 2000; 800 is dramatic, 4000 gentle). A window at rest, three-quarter view: {y: -18, x: 6}. Values left out keep theirs; x and y 0 lay it flat. Animate with set_keyframes on transform.rotateX, transform.rotateY, transform.perspective (a window swinging into place: y from -35 to 0); keyframed values get a key at `at`. A compound clip tilts as one picture, its shadow (set_shadow) cast by the tilted window.",
    input: S.obj(
      {
        clip_ids: S.ids("Visual clips"),
        x: S.num("Degrees about the horizontal axis: positive tips the top away", { minimum: -TILT_MAX, maximum: TILT_MAX }),
        y: S.num("Degrees about the vertical axis: positive turns the right side away", { minimum: -TILT_MAX, maximum: TILT_MAX }),
        perspective: S.num("The camera's distance, pixels at 1080p (default 2000): nearer is stronger", { minimum: 100, maximum: 100000 }),
        at: S.num("Timeline seconds, for keyframed values"),
      },
      ["clip_ids"],
    ),
    run: (p, a) => {
      const given: Record<string, unknown> = { rotateX: a.x, rotateY: a.y, perspective: a.perspective };
      for (const id of a.clip_ids as Id[]) {
        const { clip } = clipOrThrow(p, id);
        if (!("transform" in clip)) throw new CommandError(`${clip.type} clips have no picture to tilt`);
        const rel = a.at !== undefined ? f(p, a.at) - clip.start : undefined;
        for (const k of TILT_PARAMS) if (given[k] !== undefined) keyedNeedsAt(clip, `transform.${k}`, a.at);
        for (const k of TILT_PARAMS) {
          if (given[k] === undefined) continue;
          if (clip.keyframes?.[`transform.${k}`]?.length) p = ops.setParam(p, [clip.id], `transform.${k}`, Number(given[k]), rel);
          else p = ops.updateClip(p, clip.id, (c) => ({ ...c, transform: { ...(c as typeof clip).transform, [k]: Number(given[k]) } }) as Clip);
        }
        // Laid flat, with nothing keyed: the fields go, so the file stays as before.
        p = ops.updateClip(p, clip.id, (c) => {
          const t = { ...(c as typeof clip).transform };
          if (t.rotateX || t.rotateY || TILT_PARAMS.some((k) => c.keyframes?.[`transform.${k}`]?.length)) return c;
          if (t.rotateX === undefined && t.rotateY === undefined && t.perspective === undefined) return c;
          delete t.rotateX;
          delete t.rotateY;
          delete t.perspective;
          return { ...c, transform: t } as Clip;
        });
      }
      return p;
    },
  },
  {
    name: "animate_text_style",
    description:
      "Animate a title's size, letter spacing and color with keyframes: each key sets any of them at a timeline time, and the title moves between keys in the key's ease (the curve toward the next one). A tracking expand: [{at: 1, letter_spacing: 0, ease: 'easeOut'}, {at: 2.5, letter_spacing: 24}]; a title that grows and turns accent-colored: [{at: 0, size: 90, color: '#ffffff'}, {at: 0.6, size: 120, color: '#ffd23f'}]. Keys at a time that already has one replace it. size: pixels at 1080p; letter_spacing: pixels at 1080p; color: CSS (keyed colors are opaque: fade the title with opacity). add_keyframe also keys style.size and style.letterSpacing; style.color keys hold 0xRRGGBB numbers. remove_keyframes on style.size, style.letterSpacing or style.color stops one animating.",
    input: S.obj(
      {
        clip_id: S.str("Text clip id"),
        keys: {
          type: "array",
          description: "Keys, each at a timeline time",
          items: S.obj(
            {
              at: S.num("Timeline seconds"),
              size: S.num("Font size, pixels at 1080p", { minimum: 4 }),
              letter_spacing: S.num("Pixels between letters at 1080p", { minimum: -20, maximum: 400 }),
              color: S.str("CSS color"),
              ease: EASE_SCHEMA,
            },
            ["at"],
          ),
        },
      },
      ["clip_id", "keys"],
    ),
    run: (p, a) => {
      const { clip } = clipOrThrow(p, a.clip_id);
      if (clip.type !== "text") throw new CommandError(`clip ${clip.id} is a ${clip.type} clip: animate_text_style animates titles`);
      const keys = a.keys as { at: number; size?: number; letter_spacing?: number; color?: string; ease?: string }[];
      if (!keys.length) throw new CommandError("give at least one key");
      let c: Clip = clip;
      for (const k of keys) {
        if (k.size === undefined && k.letter_spacing === undefined && k.color === undefined) throw new CommandError(`the key at ${k.at} s sets nothing: give size, letter_spacing or color`);
        const fr = f(p, k.at) - clip.start;
        const color = k.color === undefined ? undefined : colorKey(colorArg(k.color, "color")!);
        for (const [path, v] of [["style.size", k.size], ["style.letterSpacing", k.letter_spacing], ["style.color", color]] as [string, number | undefined][]) {
          if (v === undefined) continue;
          const e = easeArg(k.ease, undefined);
          const key = { f: fr, v: Number(v), ...(e && e !== "linear" ? { ease: e } : {}) };
          c = { ...c, keyframes: { ...c.keyframes, [path]: upsertKey(c.keyframes?.[path], key) } };
        }
      }
      return ops.updateClip(p, clip.id, () => c);
    },
  },
  {
    name: "set_wiggle",
    description:
      "Organic shake or drift (After Effects' wiggle): seeded smooth noise added to a clip's position, x, y, rotation or scale, for handheld camera shake, a nervous title or a floating logo. frequency is wiggles per second (camera shake 2..6, a slow drift 0.3..1); amplitude is the largest offset: pixels for position/x/y, degrees for rotation, percent for scale (a light shake: position 12 px and rotation 0.6 degrees at 4 Hz; an impact: position 40 px). amplitude 0 removes it. strength 0..1 (default 1) scales it: with at, it is keyed there, so two calls ramp a shake in or out (or set_keyframes on wiggle.x.strength, wiggle.y.strength, wiggle.rotation.strength, wiggle.scale.strength). The same seed repeats the same path. A shaken picture uncovers the canvas edge: set_edge_mode mirror, or scale it up slightly.",
    input: S.obj(
      {
        clip_ids: S.ids("Visual clips"),
        target: S.str("What shakes: position is x and y together", { enum: ["position", "x", "y", "rotation", "scale"] }),
        frequency: S.num("Wiggles per second (Hz); default 3, or the current one", { minimum: 0.05, maximum: 30 }),
        amplitude: S.num("Largest offset: pixels (position, x, y), degrees (rotation) or percent (scale); 0 removes the wiggle", { minimum: 0 }),
        strength: S.num("0..1, multiplies the amplitude; keyed at `at` when given", { minimum: 0, maximum: 1 }),
        seed: { type: "integer", description: "Noise seed; default one per clip" },
        at: S.num("Timeline seconds: key strength there"),
      },
      ["clip_ids", "target"],
    ),
    run: (p, a) => {
      const targets: WiggleTarget[] = a.target === "position" ? ["x", "y"] : [a.target as WiggleTarget];
      for (const id of a.clip_ids as Id[]) {
        const { clip } = clipOrThrow(p, id);
        if (!("transform" in clip)) throw new CommandError(`${clip.type} clips have no picture to wiggle`);
        for (const t of targets) {
          const now = clip.wiggle?.[t];
          if (!now && a.amplitude === undefined) throw new CommandError(`clip ${id} has no ${t} wiggle yet: give an amplitude`);
          if (a.amplitude !== undefined && Number(a.amplitude) === 0) {
            p = ops.updateClip(p, clip.id, (c) => {
              const w: Record<string, unknown> = { ...("wiggle" in c ? c.wiggle : undefined) };
              delete w[t];
              const { wiggle: _w, keyframes: _k, ...rest } = c as Clip & { wiggle?: unknown };
              // Its strength and amplitude keys go with it.
              const keys = Object.fromEntries(Object.entries(c.keyframes ?? {}).filter(([k]) => !k.startsWith(`wiggle.${t}.`)));
              return { ...rest, ...(Object.keys(w).length ? { wiggle: w } : {}), ...(Object.keys(keys).length ? { keyframes: keys } : {}) } as Clip;
            });
            continue;
          }
          const unit = t === "x" ? p.width : t === "y" ? p.height : t === "scale" ? 100 : 1;
          const amp = a.amplitude !== undefined ? Number(a.amplitude) / unit : now!.amplitude;
          const seed = a.seed !== undefined ? Math.round(Number(a.seed)) : (now?.seed ?? seedOf(clip.id));
          const keyed = a.at !== undefined && a.strength !== undefined;
          const w: Wiggle = {
            frequency: Number(a.frequency ?? now?.frequency ?? 3),
            amplitude: amp,
            seed,
            ...(!keyed && a.strength !== undefined && Number(a.strength) !== 1 ? { strength: Number(a.strength) } : !keyed && now?.strength !== undefined && a.strength === undefined ? { strength: now.strength } : {}),
          };
          p = ops.updateClip(p, clip.id, (c) => ({ ...c, wiggle: { ...(c as { wiggle?: object }).wiggle, [t]: w } }) as Clip);
          if (keyed) {
            const key = { f: f(p, a.at) - clip.start, v: Number(a.strength) };
            const path = `wiggle.${t}.strength`;
            p = ops.updateClip(p, clip.id, (c) => ({ ...c, keyframes: { ...c.keyframes, [path]: upsertKey(c.keyframes?.[path], key) } }));
          }
        }
      }
      return p;
    },
  },
  {
    name: "set_uniform_scale",
    description: "CapCut's Uniform scale switch. false: the vertical scale (transform.scaleY) separates from transform.scale, starting equal; true: it goes and the picture takes transform.scale.",
    input: S.obj({ clip_ids: S.ids("Visual clips"), uniform: S.bool("Scale both directions together") }, ["clip_ids", "uniform"]),
    run: (p, a) => {
      const ids = a.clip_ids as Id[];
      ids.forEach((id) => clipOrThrow(p, id));
      return ops.setUniformScale(p, ids, a.uniform === true);
    },
  },
  {
    name: "align_clips",
    description: "Align pictures on the canvas, as CapCut's Transform align row does: one clip against the canvas edge or center, several against their combined bounds. left, center and right move horizontally; top, middle and bottom vertically. A corner (top-left ...) makes a small picture over a large one: a picture larger than half the canvas shrinks to a third (40% on an upright canvas), a smaller one keeps its size, and its shape, mask and animations stay. Animated positions get a keyframe at `at` (default: each clip's first frame).",
    input: S.obj(
      {
        clip_ids: S.ids("Visual clips"),
        align: S.str("Where to align", { enum: [...ALIGNS, ...CORNERS] }),
        at: S.num("Timeline seconds, for animated positions"),
        margin: S.num("One clip: stop this far inside the canvas edge, a fraction of its size (0.05 is the title-safe inset), so titles of any width share one left edge. In a corner: a fraction of the shorter side (default 0.04)", { minimum: 0, maximum: 0.4 }),
      },
      ["clip_ids", "align"],
    ),
    run: (p, a) => {
      const ids = a.clip_ids as Id[];
      ids.forEach((id) => clipOrThrow(p, id));
      const frame = a.at === undefined ? -Infinity : f(p, a.at), margin = a.margin as number | undefined;
      if (CORNERS.includes(a.align as Corner)) return cornerClips(p, ids, a.align as Corner, frame, margin);
      return alignClips(p, ids, a.align as Align, frame, margin);
    },
  },
  {
    name: "frame_clips",
    description: "Frame pictures on the canvas, centered: fit shows the whole picture, fill covers the canvas and crops the overflow, stretch covers it exactly, ignoring proportions.",
    input: S.obj({ clip_ids: S.ids("Visual clips"), mode: S.str("How to frame", { enum: ["fit", "fill", "stretch"] }), at: S.num("Timeline seconds, for animated scale") }, ["clip_ids", "mode"]),
    run: (p, a) => {
      const ids = a.clip_ids as Id[];
      ids.forEach((id) => clipOrThrow(p, id));
      return frameClips(p, ids, a.mode as Frame, a.at === undefined ? -Infinity : f(p, a.at));
    },
  },
  {
    name: "distribute_clips",
    description: "Space three or more pictures evenly on the canvas: the outermost two stay, the rest move so the gaps between neighbors are equal.",
    input: S.obj({ clip_ids: S.ids("Visual clips, three or more"), axis: S.str("Direction", { enum: ["horizontal", "vertical"] }), at: S.num("Timeline seconds, for animated positions") }, ["clip_ids", "axis"]),
    run: (p, a) => {
      const ids = a.clip_ids as Id[];
      ids.forEach((id) => clipOrThrow(p, id));
      if (ids.length < 3) throw new CommandError("distribute needs three or more clips");
      return distributeClips(p, ids, a.axis as Axis, a.at === undefined ? -Infinity : f(p, a.at));
    },
  },
  {
    name: "add_keyframe",
    description: "Animate a parameter: add a keyframe at a timeline time. Two or more keyframes on a path interpolate between them, each shaped toward the next by its ease. Only paths that animate on the clip are accepted (help topic params lists them); any other is refused with the list.",
    input: S.obj(
      {
        clip_id: S.str("Clip id"),
        path: S.str("Parameter path that animates on this clip, e.g. transform.x, opacity, effects.0.amount (help topic params)"),
        at: S.num("Timeline seconds"),
        value: S.num("Value at that time"),
        color: S.str("For a color path (style.color): the CSS color at that time, instead of value"),
        ease: EASE_SCHEMA,
        bezier: BEZIER_SCHEMA,
      },
      ["clip_id", "path", "at"],
    ),
    run: (p, a) => {
      const { clip } = clipOrThrow(p, a.clip_id);
      const path = paramPath(clip, String(a.path));
      const problem = keyframeProblem(clip, path);
      if (problem) throw new CommandError(problem);
      const e = easeArg(a.ease, a.bezier);
      // A color on a number's path would key its 0xRRGGBB as the number (a
      // 16-million-pixel title, ADR-099): refuse it.
      if (a.color !== undefined && !COLOR_PATHS.has(path)) throw new CommandError(`color is for a color path (style.color); ${path} takes value`);
      // Colors key as 0xRRGGBB numbers (lib/textAnim.ts); a model gives CSS.
      const v = a.color !== undefined ? colorKey(String(a.color)) : a.value !== undefined ? Number(a.value) : undefined;
      if (v === undefined) throw new CommandError(COLOR_PATHS.has(path) ? `give color (a CSS color) for ${path}` : a.color !== undefined ? `${a.color} is not a color` : "give value");
      const key = { f: f(p, a.at) - clip.start, v, ...(e && e !== "linear" ? { ease: e } : {}) };
      return ops.updateClip(p, clip.id, (c) => ({ ...c, keyframes: { ...c.keyframes, [path]: upsertKey(c.keyframes?.[path], key) } }));
    },
  },
  {
    name: "apply_default_transitions",
    description: "Apply default transitions to touching cuts after clip_ids (omit for every cut on main). Video defaults to the preferred type and duration (initially dissolve, 0.5 s); audio to the preferred crossfade length (initially 0.5 s). kind both handles each clip by its kind. Existing transitions stay unless replace is true; locked tracks and gaps are skipped. Durations shorten to each join's limits. One edit, with applied and skipped cuts and reasons.",
    input: S.obj({
      clip_ids: S.ids("Clips before the cuts; omitted means every cut on the main track"),
      kind: S.str("Which cuts (default video)", { enum: ["video", "audio", "both"] }),
      type: S.str("Override the preferred video transition", { enum: Object.keys(TRANSITIONS) }),
      duration: S.num("Override the video/audio length in seconds; shortened to fit each join", { minimum: 0.05 }),
      replace: S.bool("Replace existing transitions or crossfades (default false)"),
    }),
    run: (p, a, report) => {
      const result = applyDefaultTransitions(p, a as DefaultTransitionOptions);
      if (report) {
        report.cuts ??= { applied: [], skipped: [] };
        report.cuts.applied.push(...result.cuts.applied);
        report.cuts.skipped.push(...result.cuts.skipped);
      }
      return result.project;
    },
  },
  {
    name: "set_transition",
    description: "Put a transition on the cut after a clip (the next clip must touch it). type 'none' removes it.",
    input: S.obj({ clip_id: S.str("The clip before the cut"), type: S.str("Transition", { enum: [...Object.keys(TRANSITIONS), "none"] }), duration: S.num("Seconds; default 0.5, flashCut 0.15", { minimum: 0.05 }) }, ["clip_id", "type"]),
    run: (p, a) => {
      const { clip } = clipOrThrow(p, a.clip_id);
      if (a.type === "none") return ops.setTransition(p, clip.id, null);
      const next = ops.findClip(p, clip.id)!.track.clips.find((c) => c.start === ops.clipEnd(clip));
      if (clip.type === "adjustment" || next?.type === "adjustment") throw new CommandError("an adjustment layer has no picture to mix: fade it with opacity keyframes instead");
      return ops.setTransition(p, clip.id, { type: String(a.type), duration: f(p, a.duration ?? TRANSITIONS[String(a.type)]?.seconds ?? 0.5) });
    },
  },
  {
    name: "add_effect",
    description: "Add a video effect to a visual or adjustment clip. params override the effect's defaults. Keep the strobe flash (flash) at 3 flashes a second or slower: faster flashing can trigger seizures (WCAG 2.3.1). stepTime (rate 8 to 12) plays the clip as if shot at that many frames a second, the stop-motion look; on an adjustment clip it steps everything under it, cuts staying on time.",
    input: S.obj({ clip_id: S.str("Clip id"), type: S.str("Effect", { enum: Object.keys(EFFECTS) }), params: { type: "object", description: "Effect parameters" } }, ["clip_id", "type"]),
    run: (p, a) => {
      const { clip, track } = clipOrThrow(p, a.clip_id);
      if (!("effects" in clip)) throw new CommandError(`${clip.type} clips take no video effects`);
      if (track.locked) throw new CommandError("Unlock the track before editing effects");
      const fx: Effect = { id: uid("fx"), type: String(a.type), enabled: true, params: { ...effectDefaults(String(a.type)), ...(a.params ?? {}) as Record<string, number> } };
      return ops.updateClip(p, clip.id, (c) => ({ ...c, effects: [...(c as { effects: Effect[] }).effects, fx] }) as Clip);
    },
  },
  {
    name: "edit_effects",
    description: "Manage a clip's effect stack. Move/reset/remove need effect_id; enable/disable without it affects all effects. Clear removes the entire stack. Reset/remove/clear also remove the affected effect keyframes; other settings stay unchanged.",
    input: S.obj({ clip_id: S.str("Clip id"), action: S.str("Stack action", { enum: [...EFFECT_ACTIONS] }), effect_id: S.str("Effect id from effectStack in describeProject") }, ["clip_id", "action"]),
    run: (p, a) => editEffects(p, String(a.clip_id), a.action as EffectAction, a.effect_id as string | undefined),
  },
  {
    name: "copy_effects",
    description: "Append a source clip's effect stack and effect keyframes to target clips. Each copy gets fresh effect IDs; existing effects, grading, transforms and clip timing stay intact. Animation keeps clip-relative timing, including keys beyond a shorter target's end. Locked or nonvisual targets are rejected.",
    input: S.obj({ source_clip_id: S.str("Clip whose effects to reuse"), clip_ids: S.ids("Target visual or adjustment clip IDs") }, ["source_clip_id", "clip_ids"]),
    run: (p, a) => pasteEffectStack(p, a.clip_ids as string[], copyEffectStack(p, String(a.source_clip_id))),
  },
  {
    name: "set_filter",
    description: "Apply a color look (filter) to a visual or adjustment clip at an intensity 0..1. type 'none' removes it.",
    input: S.obj({ clip_id: S.str("Clip id"), type: S.str("Filter (look)", { enum: [...Object.keys(FILTERS), "none"] }), intensity: S.num("0..1", { minimum: 0, maximum: 1 }) }, ["clip_id", "type"]),
    run: (p, a) =>
      ops.updateClip(p, clipOrThrow(p, a.clip_id).clip.id, (c) => {
        if (!("adjust" in c)) throw new CommandError(`${c.type} clips take no filter`);
        if (a.type === "none") {
          const { filter: _drop, ...rest } = c as Clip & { filter?: unknown };
          return rest as Clip;
        }
        return { ...c, filter: { type: String(a.type), intensity: Number(a.intensity ?? 1) } } as Clip;
      }),
  },
  {
    name: "style_text_range",
    description: "Style characters within a title. UTF-16 offsets are end-exclusive. Alternatively match a literal word or phrase (case-sensitive), choosing a 1-based occurrence or all matches. The style is color, gradient, weight, italic, underline and scale, given flat ({match: 'SALE', color: '#ff0'}) or as a style object as set_text takes one ({match: 'SALE', style: {color: '#ff0'}}). Later styles merge fields; a color replaces a gradient; a scaled run wraps at its own size. clear removes styling in the range, or all runs if no range is supplied. describe_project reports runs.",
    input: S.obj({
      clip_id: S.str("Text clip id"), match: S.str("Literal word or phrase to find"),
      occurrence: S.num("1-based match occurrence; default 1", { minimum: 1 }), all: S.bool("Style every match"),
      start: S.num("Start UTF-16 character offset, inclusive", { minimum: 0 }), end: S.num("End UTF-16 character offset, exclusive", { minimum: 1 }),
      ...RUN_STYLE,
      style: S.obj(RUN_STYLE, [], "The same fields as one object, as set_text takes its style; the flat ones win"),
      clear: S.bool("Remove styles from the range, or the entire title without a range"),
    }, ["clip_id"]),
    run: (p, a, report) => {
      let ranges: [number, number][] = [];
      const q = styleTextRange(p, a, (r) => (ranges = r));
      // A styled stretch the wrap parts: said, with the lines it is drawn on (ADR-124).
      const c = clipOrThrow(q, a.clip_id).clip as TextClip;
      const lines = report && !a.clear ? textLines(q, c) : undefined;
      for (const [start, end] of lines ? ranges : []) {
        const shown = (x: number) => casedText(c.text.slice(0, x), c.style.case).length;
        const split = wrappedRange(casedText(c.text, c.style.case), lines!, shown(start), shown(end));
        if (split) (report!.notes ??= []).push(`"${c.text.slice(start, end)}" is drawn on ${split.length} lines (${split.map((l) => `"${l}"`).join(" / ")}): at its size it is wider than the title wraps at (style.maxWidth ${+c.style.maxWidth.toFixed(3)} of the canvas width); a wider maxWidth, a smaller scale or size, or fewer words keeps it on one.`);
      }
      return q;
    },
  },
  {
    name: "set_text",
    description: "Change text clips' style with clip_ids (or clip_id). New text requires exactly one clip. Styled runs keep their positions for same-length changes; otherwise surviving characters carry their style.",
    input: S.obj({ clip_id: S.str("Text clip id; alternatively use clip_ids"), clip_ids: S.ids("Text clips receiving the same style; text requires one clip"), text: S.str("New words; one clip only"), style: TEXT_STYLE_SCHEMA }),
    run: (p, a) => {
      const ids = selectedIds(a);
      if (a.text !== undefined && ids.length !== 1) throw new CommandError("text requires exactly one clip");
      return ids.reduce((q, id) => ops.updateClip(q, clipOrThrow(q, id).clip.id, (c) => {
        if (c.type !== "text") throw new CommandError("not a text clip");
        const style = styleFrom(c.style, (a.style ?? {}) as Partial<TextStyle>) as TextStyle;
        if (a.text !== undefined && style.runs) style.runs = shiftRuns(style.runs, c.text, String(a.text));
        return { ...c, ...(a.text !== undefined ? { text: String(a.text) } : {}), style };
      }), p);
    },
  },
  {
    name: "set_animation",
    description:
      "Set a clip's intro (in), outro (out) or looping (loop) animation; type 'none' clears the slot. Whole clip, in/out: fade, zoomIn, zoomOut, slideLeft, slideRight, slideUp, slideDown, rise, drop, pop, spin, tilt, blurIn; loop: pulse, sway, float, shake, flicker, heartbeat. Titles only (kinetic typography), in/out: typewriter (letters appear one by one behind a caret; as out it deletes from the end), letterRise, letterFade, wordPop, wordRise, wordSlide, lineRise (each letter, word or line moves on its own), highlightSweep (a marker box sweeps behind the words) and underlineWipe (an underline draws across them), both in the title's style.accent color. On a title, unit plays any in, out or loop animation per letter, word or line instead (rise by word; a float loop by letter is a wave); stagger spreads the units over the duration and order picks which goes first. duration is the whole animation in seconds, every unit included (a typewriter over 1.5 s suits a 25-letter line); for a loop, one cycle. Example: {clip_id, slot: 'in', type: 'rise', unit: 'word', stagger: 0.6, duration: 0.8}.",
    input: S.obj(
      {
        clip_id: S.str("Clip id"),
        slot: S.str("Which animation", { enum: ["in", "out", "loop"] }),
        type: S.str("Animation", { enum: [...Object.keys(ANIMATIONS), "none"] }),
        duration: S.num("Seconds for the whole animation (loops: one cycle); default 0.5", { minimum: 0.05 }),
        unit: S.str("Titles only: play it by each letter, word or line instead of the whole title (the kinetic presets have their own; this overrides it)", { enum: KINETIC_UNITS }),
        stagger: S.num("Titles, per unit: 0 moves every unit together, 1 one after another; default the preset's, else 0.5", { minimum: 0, maximum: 1 }),
        order: S.str("Titles, per unit: which unit moves first; default forward (a typewriter's out: backward)", { enum: KINETIC_ORDERS }),
      },
      ["clip_id", "slot", "type"],
    ),
    run: (p, a) => {
      const key = a.slot === "in" ? "animIn" : a.slot === "out" ? "animOut" : "animLoop";
      const type = String(a.type);
      const perUnit = a.unit !== undefined || a.stagger !== undefined || a.order !== undefined;
      return ops.updateClip(p, clipOrThrow(p, a.clip_id).clip.id, (c) => {
        if (!("transform" in c)) throw new CommandError(`${c.type} clips do not animate`);
        const next = { ...c } as Record<string, unknown>;
        if (type === "none") {
          delete next[key];
          return next as unknown as Clip;
        }
        const def = ANIMATIONS[type];
        if (a.slot === "loop" ? !def.loop : !def.from && !def.text) throw new CommandError(`${type} is ${def.loop ? "a loop animation: use slot loop" : "an in or out animation: use slot in or out"}`);
        if (def.text && c.type !== "text") throw new CommandError(`${type} animates a title's letters or words: it works on text clips only`);
        if (perUnit && c.type !== "text") throw new CommandError("unit, stagger and order move a title's letters, words or lines: text clips only");
        if (perUnit && def.text?.sweep) throw new CommandError(`${type} draws across the words as a whole; it takes no unit, stagger or order`);
        next[key] = {
          type,
          duration: Math.max(1, f(p, a.duration ?? 0.5)),
          ...(a.unit !== undefined ? { unit: a.unit } : {}),
          ...(a.stagger !== undefined ? { stagger: Number(a.stagger) } : {}),
          ...(a.order !== undefined ? { order: a.order } : {}),
        };
        return next as unknown as Clip;
      });
    },
  },
  {
    name: "detach_audio",
    description: "Move a video clip's sound to its own audio clip (for J/L cuts or separate audio edits).",
    input: S.obj({ clip_id: S.str("Video clip id") }, ["clip_id"]),
    run: (p, a) => ops.detachAudio(p, clipOrThrow(p, a.clip_id).clip.id),
  },
  {
    name: "sync_to_clip",
    description:
      "Move a clip (a separately recorded sound) into sync with another (the camera clip of the same take), given where their sources line up: source second t of to_clip_id plays with source second t + offset of clip_id. Exact to the sample: the in-point takes up what a whole frame cannot; sound that would fall before 0 is trimmed off its head; a taken spot puts it on a new track. mute_reference sets to_clip_id's volume to 0. sync_audio finds the offset by waveform.",
    input: S.obj(
      {
        clip_id: S.str("The clip to move: usually an audio clip"),
        to_clip_id: S.str("The clip it syncs to: usually the camera's video"),
        offset: S.num("Seconds: clip_id's source time minus to_clip_id's for the same moment"),
        mute_reference: S.bool("Silence to_clip_id's own sound (default false)"),
      },
      ["clip_id", "to_clip_id", "offset"],
    ),
    run: (p, a) => {
      const problem = syncProblem(p, String(a.clip_id), String(a.to_clip_id));
      if (problem) throw new CommandError(problem);
      return syncClip(p, String(a.clip_id), String(a.to_clip_id), Number(a.offset), a.mute_reference === true);
    },
  },
  {
    name: "freeze_frame",
    description: "Hold the frame at a time inside a video clip as a still for `duration` seconds (default 3). mode insert (the default, CapCut's Freeze) splits the clip there and pushes the rest of its track right by the hold, the clips sitting on those shots (titles, captions, voice lines, effects) with them; at the clip's last frame the still takes that frame's place, so no one-frame piece is left after it. mode overwrite lays the still over what is there instead (the rest of the shot, a gap left on the main track for it, the next shot's head) and moves nothing: the freeze for a pause already cut to the music.",
    input: S.obj({ clip_id: S.str("Video clip id"), at: S.num("Timeline seconds"), duration: S.num("Seconds to hold", { minimum: 0.04 }), mode: S.str("insert pushes the rest of the track right; overwrite covers what is there and moves nothing", { enum: ["insert", "overwrite"] }) }, ["clip_id", "at"]),
    run: (p, a) => ops.freezeFrame(p, clipOrThrow(p, a.clip_id).clip.id, f(p, a.at), Math.max(1, f(p, a.duration ?? 3)), a.mode === "overwrite" ? "overwrite" : "insert"),
  },
  {
    name: "add_marker",
    description: "Drop a marker at a time (chapters, beats, notes).",
    input: S.obj({ at: S.num("Seconds", { minimum: 0 }), label: S.str("Text"), color: S.str("CSS color"), duration: S.num("Range duration in seconds; zero is a point", { minimum: 0 }), chapter: S.bool("Include this marker in chapter-enabled MP4 exports") }, ["at"]),
    run: (p, a) => ops.addMarker(p, { ...createMarker(f(p, a.at), String(a.label ?? ""), a.color ? String(a.color) : undefined), ...(a.duration !== undefined ? { duration: f(p, a.duration) } : {}), ...(a.chapter !== undefined ? { chapter: a.chapter === true } : {}) }),
  },
  {
    name: "update_marker",
    description: "Edit a timeline marker's position, label or color without moving clips. Times are seconds. A marker that follows a clip (describe_project names its clip) stops following it when moved; detach: true stops it where it stands.",
    input: S.obj({ marker_id: S.str("Marker id"), at: S.num("Timeline seconds", { minimum: 0 }), label: S.str("Text"), color: S.str("CSS color"), duration: S.num("Range duration in seconds; zero restores a point", { minimum: 0 }), chapter: S.bool("Include this marker in chapter-enabled MP4 exports"), detach: S.bool("Stop following its clip, staying where it is") }, ["marker_id"]),
    run: (p, a) => updateMarker(p, String(a.marker_id), {
      ...(a.at !== undefined ? { frame: f(p, a.at) } : {}),
      ...(a.label !== undefined ? { label: String(a.label) } : {}),
      ...(a.color !== undefined ? { color: String(a.color) } : {}),
      ...(a.duration !== undefined ? { duration: f(p, a.duration) } : {}),
      ...(a.chapter !== undefined ? { chapter: a.chapter === true } : {}),
      ...(a.detach === true ? { detach: true } : {}),
    }),
  },
  {
    name: "delete_markers",
    description: "Delete timeline markers together: the ones named (unknown ids reject the whole edit), every marker with a label (label 'Scene' clears what split_scenes left, 'Beat' a song's beats; any case), or all of them (all: true).",
    input: S.obj({ marker_ids: S.ids("Marker ids"), label: S.str("Every marker with this label, any case"), all: S.bool("Every marker on the timeline") }),
    run: (p, a) => {
      const given = [a.marker_ids !== undefined, a.label !== undefined, a.all === true].filter(Boolean).length;
      if (given !== 1) throw new CommandError("give one of marker_ids, label or all: true");
      if (a.marker_ids !== undefined) return deleteMarkers(p, a.marker_ids as Id[]);
      const label = String(a.label ?? "").trim().toLowerCase();
      const ids = p.markers.filter((m) => a.all === true || m.label.trim().toLowerCase() === label).map((m) => m.id);
      if (!ids.length) throw new CommandError(a.all === true ? "there are no markers" : `no marker is labeled ${JSON.stringify(a.label)}: the labels here are ${[...new Set(p.markers.map((m) => JSON.stringify(m.label)))].slice(0, 12).join(", ") || "none"}`);
      return deleteMarkers(p, ids);
    },
  },
  {
    name: "replace_caption_text",
    description: "Find and replace in every caption's text (CapCut's caption Find and replace), e.g. to fix a name speech recognition misspelled. Any case unless match_case; whole_word skips matches inside longer words.",
    input: S.obj({ find: S.str("Text to find"), replace: S.str("Replacement (may be empty)"), match_case: S.bool("Match case"), whole_word: S.bool("Whole words only") }, ["find", "replace"]),
    run: (p, a) => {
      const o = { matchCase: a.match_case === true, wholeWord: a.whole_word === true };
      return {
        ...p,
        tracks: p.tracks.map((t) => ({
          ...t,
          clips: t.clips.map((c) => {
            if (c.type !== "text" || !c.caption) return c;
            const [text, n] = replaceText(c.text, String(a.find), String(a.replace), o);
            return n ? { ...c, text, ...(c.style.runs ? { style: { ...c.style, runs: shiftRuns(c.style.runs, c.text, text) } } : {}) } : c;
          }),
        })),
      };
    },
  },
  {
    name: "highlight_words",
    description: `Make chosen words stand out in every caption at once (CapCut's keyword highlight): each whole-word match of words, in any case, takes the style given, as style_text_range styles a stretch of one title (color, font, weight, scale, italic, underline or gradient; fields left out come from the caption look, whose keywords may have a style of their own, as serifAccent's larger italic serif; else the color ${HIGHLIGHT_COLOR}). Pick the few words that carry the point (the number, the product, the verb), one or two a sentence. clip_ids styles titles instead of the captions; clear removes the styling from those words. The answer counts the matches of each word and names any word nothing says. A caption look's spoken-word highlight (style.highlight) still lights the word being said. Example: {words: ['free', 'today'], color: '#ffd84d', scale: 1.15}.`,
    input: S.obj({
      words: { type: "array", items: { type: "string" }, description: "Words or short phrases to style wherever they are said, whole words only" },
      clip_ids: S.ids("Text clips to style instead of every caption"),
      match_case: S.bool("Match the case as written (default: any case)"),
      ...RUN_STYLE,
      clear: S.bool("Remove the styling from these words instead"),
    }, ["words"]),
    run: (p, a, report) => {
      const words = [...new Set((a.words as unknown[]).map((w) => String(w).trim()).filter(Boolean))];
      if (!words.length) throw new CommandError("give at least one word");
      const ids = a.clip_ids ? new Set((a.clip_ids as Id[]).map((id) => {
        const c = clipOrThrow(p, id).clip;
        if (c.type !== "text") throw new CommandError(`${c.id} is not a text clip`);
        return c.id;
      })) : null;
      const given = Object.fromEntries(Object.keys(RUN_STYLE).filter((k) => a[k] !== undefined).map((k) => [k, a[k]])) as Partial<TextRun>;
      const styled = a.clear || Object.keys(given).length > 0;
      const found = new Map(words.map((w) => [w, 0]));
      let targets = 0;
      const q = {
        ...p,
        tracks: p.tracks.map((t) => ({
          ...t,
          clips: t.clips.map((c) => {
            if (c.type !== "text" || (ids ? !ids.has(c.id) : !c.caption)) return c;
            targets++;
            let runs = c.style.runs ?? [], hit = false;
            const look = c.style.keyword ? { ...c.style.keyword, ...given } : styled ? given : { color: HIGHLIGHT_COLOR };
            for (const w of words) {
              // Whole words: no letter or digit on either side.
              const re = new RegExp(`(?<![\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, a.match_case === true ? "gu" : "giu");
              for (const m of c.text.matchAll(re)) {
                runs = styleRange(c.text, runs, m.index, m.index + m[0].length, look, a.clear === true);
                found.set(w, found.get(w)! + 1);
                hit = true;
              }
            }
            return hit ? { ...c, style: { ...c.style, runs } } : c;
          }),
        })),
      };
      if (!targets) throw new CommandError("there are no captions on the timeline: auto_captions first, or give clip_ids to style titles");
      const missing = words.filter((w) => !found.get(w));
      if (missing.length === words.length) throw new CommandError(`no ${ids ? "given title" : "caption"} says ${words.map((w) => `"${w}"`).join(", ")}: describe_project with fields ["text"] has the captions' words`);
      if (report) (report.notes ??= []).push(`${a.clear ? "Cleared" : "Styled"} ${words.filter((w) => found.get(w)).map((w) => `"${w}" ${found.get(w)} time${found.get(w) === 1 ? "" : "s"}`).join(", ")}.${missing.length ? ` Nothing says ${missing.map((w) => `"${w}"`).join(", ")}.` : ""}`);
      return q;
    },
  },
  {
    name: "add_counter",
    description: `Add a title that counts: a number running from one value to another, for a statistic that counts up ("0 to 12,500 creators"), a price, a score, a countdown or a stopwatch (Final Cut's Counting generator, After Effects' Numbers). text says where the number goes with ${COUNTER_TOKEN} (default the number alone): "${COUNTER_TOKEN}+ creators", "$${COUNTER_TOKEN}", "T-${COUNTER_TOKEN}". It counts over count_seconds from its start, then holds the last number for the rest of the clip, so give the clip time to be read after the count. format number groups thousands (12,500), plain does not (a year), time shows seconds as a clock (a 10 s countdown: from 10, to 0, format time, duration 10). A rising count never shows a number it has not reached, and a falling one never one it has passed. Everything else is add_text's: position, style, role, track_id; set_animation, set_text and keyframes work on it as on any title, and set_counter changes the numbers. Example: {text: '${COUNTER_TOKEN}+ creators', from: 0, to: 12500, start: 3, duration: 3, count_seconds: 1.5, style: {size: 150}}.`,
    input: S.obj(
      {
        text: S.str(`The words, with ${COUNTER_TOKEN} where the number goes; default "${COUNTER_TOKEN}"`),
        ...COUNTER_FIELDS,
        start: S.num("Seconds", { minimum: 0 }),
        duration: S.num("Seconds the title is on screen", { minimum: 0.001 }),
        x: S.num("Horizontal offset, -0.5..0.5"),
        y: S.num("Vertical offset, -0.5..0.5"),
        style: TEXT_STYLE_SCHEMA,
        role: S.str("Style it from the brand kit first, as add_text does", { enum: TEXT_ROLES }),
        track_id: S.str("Track id; default above everything at that time"),
      },
      ["from", "to", "start", "duration"],
    ),
    run: (p, a, report) => {
      const { text: given, from: _f, to: _t, count_seconds: _s, decimals: _d, format: _m, ease: _e, ...title } = a;
      const text = String(given ?? COUNTER_TOKEN);
      if (!text.includes(COUNTER_TOKEN)) throw new CommandError(`text needs ${COUNTER_TOKEN} where the number goes, e.g. "${COUNTER_TOKEN}+ creators"`);
      const before = new Set(p.tracks.flatMap((t) => t.clips.map((c) => c.id)));
      const q = COMMAND_INDEX.get("add_text")!.run(p, { ...title, text }, report);
      const made = q.tracks.flatMap((t) => t.clips).find((c) => c.type === "text" && !before.has(c.id))!;
      return ops.updateClip(q, made.id, (c) => ({ ...c, counter: counterArg(q, a, c.duration) }) as Clip);
    },
  },
  {
    name: "set_counter",
    description: `Change a counting title's numbers (add_counter), or make any title count: its text must hold ${COUNTER_TOKEN} where the number goes (set_text). Only what is given changes; off: true stops it counting, leaving the text as written.`,
    input: S.obj({ clip_id: S.str("Text clip id"), ...COUNTER_FIELDS, off: S.bool("Stop counting") }, ["clip_id"]),
    run: (p, a) =>
      ops.updateClip(p, clipOrThrow(p, a.clip_id).clip.id, (c) => {
        if (c.type !== "text") throw new CommandError("not a text clip");
        if (a.off === true) return (({ counter: _, ...rest }) => rest as Clip)(c);
        if (!c.text.includes(COUNTER_TOKEN)) throw new CommandError(`its text has no ${COUNTER_TOKEN}: set_text its text to say where the number goes, e.g. "${COUNTER_TOKEN}+ creators"`);
        if (!c.counter && (a.from === undefined || a.to === undefined)) throw new CommandError("give from and to: the title does not count yet");
        return { ...c, counter: counterArg(p, a, c.duration, c.counter) };
      }),
  },
  {
    name: "add_credits",
    description: `Roll credits: lines of text travel up the frame at one steady speed, from below it to above it (Premiere's roll, Resolve's scroll, Final Cut's scrolling credits), for end credits, thanks and long lists. text is the lines, \\n between them; an empty line leaves a gap one line high. Without duration every line crosses the frame in line_seconds (default ${CREDITS_LINE_SECONDS}: comfortable online, cinema runs 8 to 10, under 3 is hard to read) and the roll lasts as long as its lines need (the answer says how long, so the music and the end can be fitted to it); with duration the whole roll takes that long, and the answer says how long each line is on screen. It is made of grouped titles of up to ${CREDITS_BLOCK} lines, each on screen only while it crosses, above everything at that time: they move and delete together, and set_text with their clip_ids restyles them. Put it over black (add_color_clip) or over the last shot dimmed (set_param adjust.exposure about -40 on that shot), one with no title or logo of its own where the roll crosses. check_project does not judge a roll by how long it is up or where it enters and leaves. Example: {text: 'Directed by\\nJordan Lee\\n\\nEdited by\\nSam Rivera', start: 62}.`,
    input: S.obj(
      {
        text: S.str("The lines, \\n between them; an empty line is a gap"),
        start: S.num("Seconds the first line enters at the bottom", { minimum: 0 }),
        duration: S.num("Seconds the whole roll takes, first line in to last line out; default as long as line_seconds needs", { minimum: 0.5 }),
        line_seconds: S.num(`Seconds a line takes to cross the frame when duration is not given; default ${CREDITS_LINE_SECONDS}`, { minimum: 1, maximum: 60 }),
        x: S.num("Horizontal offset from the center, -0.5..0.5; default 0"),
        style: TEXT_STYLE_SCHEMA,
      },
      ["text", "start"],
    ),
    run: (p, a, report) => {
      if (a.duration !== undefined && a.line_seconds !== undefined) throw new CommandError("give duration (the whole roll) or line_seconds (each line), not both");
      const x = Number(a.x ?? 0);
      const style = styleFrom(creditsStyle(p), (a.style ?? {}) as Partial<TextStyle>);
      style.maxWidth ??= titleWrap(p, x);
      const roll = creditsRoll(p, String(a.text), f(p, a.start), style, { x, ...(a.duration !== undefined ? { frames: span(p, a.start, a.duration) } : {}), ...(a.line_seconds !== undefined ? { lineSeconds: Number(a.line_seconds) } : {}) });
      if (!roll.clips.length) throw new CommandError("text has no lines");
      if (report) (report.notes ??= []).push(`${roll.lines} lines roll for ${+framesToSeconds(roll.frames, p.fps).toFixed(2)} s, each on screen ${roll.lineSeconds} s${roll.lineSeconds < 3 ? ": too fast to read comfortably, give it a longer duration" : ""}.`);
      return placeStack(p, roll.clips, "Credits");
    },
  },
  {
    name: "set_caption_look",
    description:
      "Restyle every caption at once (CapCut's caption templates, and its caption panel's position and size). look gives them one of the built-in looks, which sets the whole caption style and its height: boldPunch (heavy condensed capitals, the spoken word pops yellow), pill (a blue pill glides from word to word), serifAccent (words light up as they are said; highlight_words sets a large italic serif), quiet (small, made for one word at a time), stack (heavy capitals about a word a line, yellow pop, made for three words), clean (black on a white box), marker (handwriting on paper), classic, yellow (bold yellow capitals), boxed, pop (capitals, the spoken word in color), neon or minimal. y and x move every caption, size and maxWidth size and narrow them, and style sets any other field of their style (add_text's: color, highlight, font, stroke...), over the look when both are given. Words and timings stay. Example: {y: -0.2, size: 52, maxWidth: 0.6} puts a tall video's captions in its upper band, smaller and narrower.",
    input: S.obj({
      look: S.str("Look", { enum: Object.keys(CAPTION_LOOKS) }),
      y: S.num("Every caption's vertical offset from the center, a canvas fraction (y down; 0.05 on a tall canvas sits above the apps' own captions and buttons)", { minimum: -0.5, maximum: 0.5 }),
      x: S.num("Every caption's horizontal offset from the center, a canvas fraction (-0.04 centers them between a tall canvas's app rails)", { minimum: -0.5, maximum: 0.5 }),
      size: S.num("Every caption's type size, pixels at 1080p", { minimum: 1 }),
      maxWidth: S.num("The width every caption wraps within, a fraction of the canvas width", { minimum: 0.05, maximum: 1 }),
      style: TEXT_STYLE_SCHEMA,
    }),
    run: (p, a) => {
      if (!p.tracks.some((t) => t.clips.some((c) => c.type === "text" && c.caption))) throw new CommandError("There are no captions yet: auto_captions first (or the Captions tab)");
      if (![a.look, a.y, a.x, a.size, a.maxWidth, a.style].some((v) => v !== undefined)) throw new CommandError("Give a look, or what to change on every caption: y, x, size, maxWidth or style");
      const q = a.look === undefined ? p : applyCaptionLook(p, String(a.look));
      const given = { ...((a.style ?? {}) as Partial<TextStyle>), ...(a.size !== undefined ? { size: Number(a.size) } : {}), ...(a.maxWidth !== undefined ? { maxWidth: Number(a.maxWidth) } : {}) };
      const restyle = Object.keys(given).length > 0;
      return {
        ...q,
        tracks: q.tracks.map((t) => ({
          ...t,
          clips: t.clips.map((c): Clip => {
            if (c.type !== "text" || !c.caption) return c;
            const style = restyle ? (styleFrom(c.style, given) as TextStyle) : c.style;
            return { ...c, style, transform: { ...c.transform, ...(a.x !== undefined ? { x: Number(a.x) } : {}), ...(a.y !== undefined ? { y: Number(a.y) } : {}) } };
          }),
        })),
      };
    },
  },
  {
    name: "add_captions",
    description: "Add captions (subtitles) as caption text clips on a Captions track. Times are timeline seconds. replace=true removes existing captions first. Captions export as SRT/VTT and restyle together.",
    input: S.obj(
      {
        captions: {
          type: "array",
          description: "The captions, in order",
          items: S.obj({ start: S.num("Seconds", { minimum: 0 }), end: S.num("Seconds", { minimum: 0 }), text: S.str("Words shown"), words: { type: "array", items: { type: "number" }, description: "Seconds each word of text starts, for the spoken-word highlight" } }, ["start", "end", "text"]),
        },
        look: S.str("Caption look, as set_caption_look takes it; style and y override it", { enum: Object.keys(CAPTION_LOOKS) }),
        style: TEXT_STYLE_SCHEMA,
        y: S.num("Vertical offset from center as a canvas fraction; default the look's, else 0.36 near the bottom, or 0.05 on a tall canvas, above the apps' captions and buttons"),
        replace: S.bool("Remove existing captions first"),
      },
      ["captions"],
    ),
    run: (p, a) => {
      const look = a.look === undefined ? undefined : lookOn(p, String(a.look));
      // A look with no outline has none, not the default style's.
      return addCaptions(p, a.captions as Caption[], styleFrom(look ? { stroke: undefined, ...look.style } : {}, (a.style ?? {}) as Partial<TextStyle>), a.y === undefined ? look?.y : Number(a.y), a.replace === true);
    },
  },
  {
    name: "cut_ranges",
    description:
      "Remove parts of a video or audio clip. Ranges are SOURCE seconds (seconds into the clip's media file, the way silence detection and transcripts report them; describeProject lists each media clip's in/out), so one list stays valid however the clip is cut. ripple (default true) closes the gaps; a detached audio clip lined up with it is cut too. The clip keeps its id on the first piece left, its head cut or not; the other pieces get new ids. The primitive behind silence and filler removal.",
    input: S.obj(
      {
        clip_id: S.str("Video or audio clip id"),
        ranges: {
          type: "array",
          description: "Source ranges to remove; overlaps merge, parts outside the clip are ignored",
          items: S.obj({ start: S.num("Source seconds", { minimum: 0 }), end: S.num("Source seconds", { minimum: 0 }) }, ["start", "end"]),
        },
        ripple: S.bool("Close the gaps (default true)"),
      },
      ["clip_id", "ranges"],
    ),
    run: (p, a) => {
      const { clip, track } = clipOrThrow(p, a.clip_id);
      if (!ops.isTimed(clip) || clip.freeze) throw new CommandError(`${clip.type} clips have no source to cut`);
      if (track.locked) throw new CommandError(`track ${track.name} is locked`);
      return cutRanges(p, clip.id, a.ranges as SourceRange[], a.ripple !== false).project;
    },
  },
  {
    name: "split_at_times",
    description:
      "Split a video or audio clip at several SOURCE times (seconds into its media file, the way scene detection reports them). Times on or outside the clip's edges are ignored; a detached audio clip lined up with it splits too. For a cut at a timeline time use split.",
    input: S.obj({ clip_id: S.str("Video or audio clip id"), times: { type: "array", items: { type: "number", minimum: 0 }, description: "Source seconds" } }, ["clip_id", "times"]),
    run: (p, a) => {
      const { clip, track } = clipOrThrow(p, a.clip_id);
      if (!ops.isTimed(clip) || clip.freeze) throw new CommandError(`${clip.type} clips have no source to split by`);
      if (track.locked) throw new CommandError(`track ${track.name} is locked`);
      return splitAtSourceTimes(p, clip.id, a.times as number[]);
    },
  },
  {
    name: "add_highlight_markers",
    description: "Add reviewed highlight ranges in SOURCE seconds as Highlight N range markers following a timeline clip. Replaces that clip's previous Highlight N markers, in one undo step. Ranges must be entirely inside the clip.",
    input: S.obj({ clip_id: S.str("Source video or audio clip on the timeline"), ranges: { type: "array", description: "Ranked highlight windows in source seconds", items: S.obj({ start: S.num("Source start in seconds", { minimum: 0 }), end: S.num("Source end in seconds", { minimum: 0 }) }, ["start", "end"]) } }, ["clip_id", "ranges"]),
    run: (p, a) => highlightMarkers(p, String(a.clip_id), a.ranges as { start: number; end: number }[]),
  },
  {
    name: "add_markers",
    description: "Drop several markers at once at TIMELINE seconds (beats, scene cuts, chapters). A time that already has a marker with the same label is skipped, so running a detector twice does not double its markers.",
    input: S.obj(
      {
        times: { type: "array", items: { type: "number", minimum: 0 }, description: "Timeline seconds" },
        label: S.str("Text for every marker"),
        color: S.str("CSS color"),
      },
      ["times"],
    ),
    run: (p, a) => {
      const label = String(a.label ?? "");
      const taken = new Set(p.markers.filter((m) => m.label === label).map((m) => m.frame));
      const fresh = [...new Set((a.times as number[]).map((t) => f(p, t)))].filter((fr) => !taken.has(fr));
      if (!fresh.length) return p;
      const added = fresh.map((fr) => createMarker(fr, label, a.color ? String(a.color) : undefined));
      return { ...p, markers: [...p.markers, ...added].sort((x, y) => x.frame - y.frame) };
    },
  },
  // ---- epic edits (lib/epic.ts): music-synced montages in a few calls ----
  {
    name: "cut_to_beats",
    description:
      "Cut a montage to the music in one call: lay shots end to end on the main track so every cut lands on the beat grid. The grid is the Beat markers (from analyze_music with markers [\"beats\"]), Bar or Phrase markers (grid bars or phrases, from analyze_music with markers [\"bars\"] or [\"phrases\"]), or beats: your own timeline seconds. Each shot lasts `every` grid steps (default 2 beats, or 1 bar or phrase), or the steps in `pattern` in turn ([4, 4, 2, 2, 1, 1] speeds up), or its own `beats`. The first shot starts at `start`; when no grid point is there, the first one after it counts as beat one, so an intro stays inside the first shot. A shot reads its media from `in` (default: where the last shot of the same file ended, so one long clip gives many different shots), slid back inside the file if it would run past the end; media too short for its slot ends on an earlier grid point. Stops when the shots or the grid run out, or at `end` (an explicit end is also the final boundary, so the last shot can cover the score's ring-out); clips already there are overwritten. Video shots are muted (mute false keeps their sound). An action edit puts the moment of contact on the beat rather than the cut: give hit instead of in, the source second a ball is struck or a foot lands (preview_media with shots lists each shot's impacts), and the shot starts as much earlier as it needs. Example: {\"media\": [{\"asset_id\": \"a_1\"}, {\"asset_id\": \"a_2\", \"in\": 3}, {\"asset_id\": \"a_1\", \"hit\": 21.4, \"beats\": 4}], \"pattern\": [2, 2, 1, 1]}.",
    input: S.obj(
      {
        media: {
          type: "array",
          description: "The shots in order; the same asset may appear many times",
          items: S.obj(
            {
              asset_id: S.str("Video or picture asset id (import_media)"),
              in: S.num("Source seconds the shot starts at (default: where this media's previous shot ended, else 0)", { minimum: 0 }),
              beats: { type: "integer", minimum: 1, description: "Grid steps this shot lasts, overriding pattern and every" },
              hit: S.num("Instead of in: the source second that lands on a grid point inside the shot", { minimum: 0 }),
              hit_beat: { type: "integer", minimum: 0, description: "The grid point hit lands on, counted from the shot's cut, which is 0 (default the middle one: 1 of 2 or 3 steps, 2 of 4)" },
              speed: S.num("Playing speed of this shot (default 1)", { minimum: 0.1, maximum: 10 }),
            },
            ["asset_id"],
          ),
        },
        grid: S.str("Which markers make the grid: beats (Beat, default), bars or downbeats (Bar: each bar's first beat), phrases (Phrase: every 4 bars)", { enum: ["beats", "bars", "downbeats", "phrases"] }),
        beats: { type: "array", items: { type: "number", minimum: 0 }, description: "The grid as timeline seconds instead of markers, e.g. analyze_music's downbeats" },
        marker_label: S.str("Use the markers with this label as the grid instead"),
        every: { type: "integer", minimum: 1, maximum: 64, description: "Grid steps per shot (default 2 for beats, 1 for bars or phrases)" },
        pattern: { type: "array", items: { type: "integer", minimum: 1, maximum: 64 }, description: "Grid steps per shot, cycling: [4, 4, 2, 2, 1, 1]" },
        start: S.num("Timeline seconds the first shot starts (default 0)", { minimum: 0 }),
        end: S.num("Timeline seconds to stop by; also the final boundary when the beat grid ends before the score's ring-out", { minimum: 0 }),
        track_id: S.str("A video track instead of the main track"),
        mute: S.bool("Mute the shots' own sound (default true: the music carries a montage)"),
      },
      ["media"],
    ),
    run: (p, a) => epic(() => cutToBeats(p, a as unknown as CutToBeats)),
  },
  {
    name: "add_beat_hits",
    description: `Punch up beats with short hits: flash (blown out to white), zoom (a zoom punch), shake (camera shake), rgbSplit, glow or zoomBlur, several at once as one layer (["flash", "zoom"]). Each hit is an adjustment layer on a Hits track above the footage (below bars and titles), at its peak on the beat and easing out over \`duration\` (default ${HIT_KINDS.flash.seconds} to ${HIT_KINDS.shake.seconds} s by effect), keyframed, so preview and export match. Times: \`times\` (timeline seconds), the main track's cuts (at_cuts true), or the Beat markers (or marker_label's, e.g. Bar or Drop), between from and to, thinned to every Nth. intensity 0..1 (default 1, strong). Photosensitivity: flashes keep to at most ${MAX_FLASHES_PER_SECOND} in any second (WCAG 2.3.1); a beat that would break that gets its other effects without the flash, or nothing. Example: {"effects": ["zoom", "rgb_split"], "marker_label": "Bar"}.`,
    input: S.obj({
      effect: S.str("One hit", { enum: Object.keys(HIT_KINDS) }),
      effects: { type: "array", items: S.str("Hit", { enum: Object.keys(HIT_KINDS) }), description: "Several hits on each beat, as one layer" },
      times: { type: "array", items: { type: "number", minimum: 0 }, description: "Timeline seconds of the hits" },
      at_cuts: S.bool("Hit every cut of the main track instead"),
      marker_label: S.str("Hit the markers with this label (default Beat)"),
      every: { type: "integer", minimum: 1, maximum: 64, description: "Only every Nth time, from the first (default 1)" },
      from: S.num("Timeline seconds: no hit before", { minimum: 0 }),
      to: S.num("Timeline seconds: no hit at or after", { minimum: 0 }),
      duration: S.num("Seconds each hit lasts", { minimum: 0.04, maximum: 2 }),
      intensity: S.num("0..1, default 1", { minimum: 0, maximum: 1 }),
    }),
    run: (p, a) => {
      const kinds = [...(a.effect !== undefined ? [a.effect] : []), ...((a.effects as string[] | undefined) ?? [])] as HitKind[];
      return epic(() => addBeatHits(p, { ...(a as object), effects: kinds } as BeatHits));
    },
  },
  {
    name: "add_cinematic_bars",
    description:
      "Cinematic bars: letterbox the picture to a wide ratio, 2.39 (scope, default), 2.35, 2 or 1.85 (pillarboxed when the canvas is already wider), on any canvas shape. An adjustment layer with the letterbox effect on a Bars track above the footage and hits, below titles, from start (default 0) to end (default the picture's end); animate_in and animate_out slide the bars in and out over that many seconds. Calling it again over the same time replaces the bars. Example: {\"ratio\": 2.39, \"start\": 4.0, \"animate_in\": 0.4}.",
    input: S.obj({
      ratio: S.num("Width over height of the picture left between the bars (default 2.39)", { minimum: 1, maximum: 4 }),
      start: S.num("Timeline seconds (default 0)", { minimum: 0 }),
      end: S.num("Timeline seconds (default the end of the picture)", { minimum: 0 }),
      animate_in: S.num("Seconds the bars take to slide in (default 0: there at once)", { minimum: 0, maximum: 10 }),
      animate_out: S.num("Seconds they take to slide out at the end (default 0)", { minimum: 0, maximum: 10 }),
    }),
    run: (p, a) => epic(() => addCinematicBars(p, a as CinematicBars)),
  },
  {
    name: "set_speed_ramp",
    description: `Velocity edit: ramp a video clip's speed so its slow-motion moment (moment slow, default) or its fast moment (fast) lands exactly on a beat at \`at\` (timeline seconds; default the Beat marker nearest the clip's middle). The clip keeps its start and length, so cuts made on the beat stay there; the ramp reads more or less of the media instead (the in-point moves earlier when the file would run out). Without a preset: speed ${CURVE_MIN}..${CURVE_MAX} at the moment (default 0.3 slow, 3 fast), base elsewhere (default 2 slow, 1 fast), easing over \`ease\` seconds (default 0.12) into the beat and holding \`hold\` seconds (default 0.25). Or preset (montage, hero, bullet, jumpCut, flashIn, flashOut): its slowest (or fastest) point is moved onto the beat. set_speed_curve ramps a whole clip without aligning it. Example: {"clip_id": "c_5", "at": 3.75}.`,
    input: S.obj(
      {
        clip_id: S.str("Video or audio clip id"),
        at: S.num("Timeline seconds of the beat, inside the clip", { minimum: 0 }),
        moment: S.str("Which moment lands on the beat", { enum: ["slow", "fast"] }),
        speed: S.num("Speed at the moment", { minimum: CURVE_MIN, maximum: CURVE_MAX }),
        base: S.num("Speed before and after it", { minimum: CURVE_MIN, maximum: CURVE_MAX }),
        hold: S.num("Seconds the moment holds after the beat", { minimum: 0, maximum: 10 }),
        ease: S.num("Seconds the speed takes to change into and out of the moment", { minimum: 0.02, maximum: 5 }),
        preset: S.str("A ready-made ramp to align instead", { enum: Object.keys(PRESETS).filter((k) => k !== "custom") }),
      },
      ["clip_id"],
    ),
    run: (p, a) => epic(() => retimeWithSound(p, String(a.clip_id), (q) => setSpeedRamp(q, a as unknown as SpeedRamp))),
  },
  {
    name: "fit_music",
    description:
      "Fit a music clip to the cut. With drop_at, first slide the music so its drop plays at drop_at (timeline seconds): drop is where the drop plays now (analyze_music's drop; default the Drop marker on the clip), anything that would fall before 0 is cut off, and its Beat, Bar, Phrase and section markers move with it. Then end it with the picture (end video, default), on the last Beat or Bar marker before the picture ends (end beat or bar), or at end_at, fading out over fade_out seconds (default 1). trim_picture cuts the picture there too, so both stop together. Align the drop before cut_to_beats: the cuts follow the markers. Example: {\"clip_id\": \"c_2\", \"drop_at\": 4.0, \"end\": \"bar\", \"fade_out\": 1.5}.",
    input: S.obj(
      {
        clip_id: S.str("The music clip (audio, or a video's sound)"),
        drop_at: S.num("Timeline seconds the drop should land on", { minimum: 0 }),
        drop: S.num("Timeline seconds where the drop plays now (default the Drop marker on the clip)", { minimum: 0 }),
        end: S.str("Where the music ends: video (the picture's end, default), beat or bar (the last Beat or Bar marker before it)", { enum: ["video", "beat", "bar"] }),
        end_at: S.num("Timeline seconds to end at instead", { minimum: 0 }),
        fade_out: S.num("Seconds of fade-out (default 1)", { minimum: 0, maximum: 30 }),
        fade_in: S.num("Seconds of fade-in (default unchanged)", { minimum: 0, maximum: 30 }),
        trim_picture: S.bool("Also cut the picture (every video track) at the music's end"),
      },
      ["clip_id"],
    ),
    run: (p, a) => epic(() => fitMusic(p, a as unknown as FitMusic)),
  },
  {
    name: "cut_music",
    description:
      "Cut bars out of a song and join it without a click: from and to are the music file's seconds (as cut_ranges takes them), each moved to the song's nearest bar line (snap beat: beat; none: as given) from its grid (analyze_music reads it, or keeps the one you give with correct), the stretch removed and the gap closed. The piece after plays on exactly whole bars later in the file, so the beat runs on, and the two pieces meet with a short equal-power crossfade that ends on the downbeat (crossfade, default 0.03 s; 0 for a butt cut, which plays a few milliseconds of near-silence at the join). The answer's note says the file seconds cut and where the pieces meet; preview_audio's edges then measure the join. repeat n plays the bars from-to n more times right after they play instead of cutting them (a loop: the song grows by whole bars, its later part and every clip after it on its track playing that much later, each jump back joined as a cut's is): to land a final hit later, or to fill a longer cut. Example: {\"clip_id\": \"c_3\", \"from\": 14, \"to\": 30}; four bars at 120 BPM played twice: {\"clip_id\": \"c_3\", \"from\": 8, \"to\": 16, \"repeat\": 1}.",
    input: S.obj(
      {
        clip_id: S.str("The song's audio clip"),
        from: S.num("File seconds to cut from (moved to the nearest bar line)", { minimum: 0 }),
        to: S.num("File seconds to cut to (moved to the nearest bar line)", { minimum: 0 }),
        snap: S.str("Where from and to land: bar (default), beat, or none (as given)", { enum: ["bar", "beat", "none"] }),
        crossfade: S.num(`Seconds the pieces crossfade over, ending at the cut (default ${MUSIC_CROSSFADE}; 0 a butt cut)`, { minimum: 0, maximum: MAX_CROSSFADE }),
        repeat: S.num("Play from-to this many more times right after it instead of cutting it (1 plays those bars twice), 1 to 16", { minimum: 1, maximum: 16 }),
      },
      ["clip_id", "from", "to"],
    ),
    run: (p, a, report) => {
      try {
        const barsOf = (from: number, to: number) => {
          const g = p.assets.find((x) => x.id === (ops.findClip(p, String(a.clip_id))?.clip as { assetId?: string } | undefined)?.assetId)?.musicGrid;
          if (!g) return "";
          const n = +((to - from) / (240 / g.bpm)).toFixed(2);
          return `, ${n} ${n === 1 ? "bar" : "bars"} at ${g.bpm} BPM`;
        };
        if (a.repeat !== undefined) {
          const r = repeatMusic(p, { ...(a as unknown as MusicCut), times: Number(a.repeat) });
          const n = Number(a.repeat), s = (x: number) => +x.toFixed(3);
          const meet = r.joins.map((j) => `${s(j.at)} s`).join(", ");
          if (report) (report.notes ??= []).push(`Repeated ${s(r.from)}-${s(r.to)} s of the song's file ${n === 1 ? "once" : `${n} times`}${barsOf(r.from, r.to)}: the song plays ${s(r.moved)} s longer, and clips after it on its track moved as much; the pieces meet at ${meet} on the timeline${r.joins[0]?.crossfade ? ` with a ${r.joins[0].crossfade} s crossfade` : ", butt cuts"}. preview_audio's edges measure the joins.`);
          return r.project;
        }
        const r = cutMusic(p, a as unknown as MusicCut);
        const bars = barsOf(r.from, r.to);
        if (report) (report.notes ??= []).push(`Cut ${+r.from.toFixed(3)}-${+r.to.toFixed(3)} s of the song's file${bars}${r.join ? `; the pieces meet at ${+r.join.at.toFixed(3)} s on the timeline${r.join.crossfade ? ` with a ${r.join.crossfade} s crossfade` : ", a butt cut"}` : ""}.`);
        return r.project;
      } catch (e) {
        throw e instanceof MusicCutError ? new CommandError(e.message) : e;
      }
    },
  },
  {
    name: "set_crossfade",
    description:
      "Crossfade an audio clip into the next clip on its track, which starts where it ends (two pieces of a song, two songs, two takes of a bed): with the chosen curve (default equalPower) over seconds, ending at the cut, the next clip's sound rising over the seconds before its start from its file before its in-point (it needs that much), this one falling over its last. 0 makes it a butt cut again. A butt cut ramps each side over 4 ms to stop a click, which leaves a few milliseconds of near-silence at the join; preview_audio's edges measure it. Both clips play at their own speed. Example: {\"clip_id\": \"c_3\", \"seconds\": 0.03}.",
    input: S.obj({ clip_id: S.str("The audio clip before the join"), seconds: S.num(`Seconds of crossfade (0 removes it; at most ${MAX_CROSSFADE})`, { minimum: 0, maximum: MAX_CROSSFADE }), curve: fadeCurveSchema() }, ["clip_id", "seconds"]),
    run: (p, a) => {
      try {
        const q = setCrossfade(p, String(a.clip_id), Number(a.seconds));
        return a.curve !== undefined && Number(a.seconds) > 0 ? ops.updateClip(q, String(a.clip_id), (c) => ({ ...c, crossfadeCurve: a.curve as FadeCurve }) as Clip) : q;
      } catch (e) {
        throw e instanceof MusicCutError ? new CommandError(e.message) : e;
      }
    },
  },
  {
    name: "set_music_grid",
    description:
      "Give a song's grid yourself, when analyze_music reads it wrong (its confidence is low, the bars fall between the kicks, the drop is missed or early) or when it is known (a cue sheet, the composer's notes): the tempo, a bar's first beat and, if known, its parts (a drop after another part is a drop), all in the music file's own seconds, four beats a bar. The grid is kept with the file: analyze_music, mark_beats and check_project read the song through it instead of guessing, on every clip of it, through trims, moves and speed changes. markers places the grid's markers on this clip now (Beat, Bar, Phrase, each part by name, Drop), following the clip as analyze_music's do and replacing the clip's own earlier ones of those kinds; by default the kinds it is marked with already (parts and the drop only when sections are given). The answer's note says where the grid plays on the timeline. clear: true forgets the grid. Example: {clip_id: 'c_3', bpm: 128, first_downbeat: 0, sections: [{at: 0, label: 'intro'}, {at: 7.5, label: 'build'}, {at: 15, label: 'drop'}, {at: 33.75, label: 'outro'}], markers: ['beats', 'bars', 'drop']}.",
    input: S.obj(
      {
        clip_id: S.str("The music clip (audio, or a video with sound); the grid is kept with its file"),
        bpm: S.num("Beats a minute, in the file's own time (a clip sped up plays it faster)", { minimum: 40, maximum: 240 }),
        first_downbeat: S.num("A bar's first beat, in the music file's own seconds (0 for a song that starts on a bar)", { minimum: 0 }),
        sections: {
          type: "array",
          description: "The parts, if known, in the music file's own seconds: each starts at its at and runs to the next",
          items: S.obj({ at: S.num("File seconds the part starts", { minimum: 0 }), label: S.str("What the part is", { enum: ["intro", "verse", "build", "drop", "breakdown", "outro"] }) }, ["at", "label"]),
        },
        markers: { type: "array", items: S.str("Kind", { enum: Object.keys(MUSIC_MARKERS) }), description: "Markers to place on this clip from the grid: beats, bars, phrases, sections, drop (default: the kinds the clip is marked with already; [] none)" },
        clear: S.bool("Forget the grid: analysis guesses again"),
      },
      ["clip_id"],
    ),
    run: (p, a, report) => {
      const { clip } = clipOrThrow(p, a.clip_id);
      if (clip.type !== "audio" && clip.type !== "video") throw new CommandError(`${clip.type} clips have no song; give the music clip`);
      const asset = ops.getAsset(p, clip.assetId);
      if (!asset?.hasAudio) throw new CommandError(`clip ${clip.id} has no sound`);
      const withGrid = (g: typeof asset.musicGrid) => ({ ...p, assets: p.assets.map((x) => (x.id !== asset.id ? x : g ? { ...x, musicGrid: g } : omit(x, "musicGrid"))) });
      if (a.clear === true) {
        if (a.bpm !== undefined || a.first_downbeat !== undefined || a.sections !== undefined || a.markers !== undefined) throw new CommandError("clear forgets the grid: give it alone");
        return asset.musicGrid ? withGrid(undefined) : p;
      }
      let grid;
      try {
        grid = readMusicGrid(a);
      } catch (e) {
        throw new CommandError((e as Error).message);
      }
      // By default, the kinds this clip is marked with already, read again.
      const kindOf = (label: string): MusicMarkerKind | undefined =>
        label === MUSIC_MARKERS.drop.label ? "drop" : (Object.entries(MUSIC_MARKERS).find(([, m]) => m.label === label)?.[0] as MusicMarkerKind | undefined) ?? (Object.values(SECTION_NAMES).includes(label) ? "sections" : undefined);
      const parts = !!grid.sections?.length;
      const asked = a.markers as MusicMarkerKind[] | undefined;
      if (asked && !parts && asked.some((k) => k === "sections" || k === "drop")) throw new CommandError("markers sections and drop need the grid's sections (or analyze_music with markers drop, which reads the parts through this grid)");
      const had = [...new Set(p.markers.filter((m) => m.follows?.clip === clip.id).map((m) => kindOf(m.label)))].filter((k): k is MusicMarkerKind => !!k);
      const kinds = asked ?? had.filter((k) => parts || (k !== "sections" && k !== "drop"));
      const q = markMusicClip(withGrid(grid), clip.id, gridStructure(grid, asset.duration), kinds);
      if (report) {
        // Where it plays: the tempo heard, the first bar and the drop, timeline seconds.
        const s = gridStructure(grid, asset.duration);
        const map = sourceToTimeline(clip, p.fps);
        const bar = s.downbeats.map((t) => map.at(t)).find((t) => t !== null);
        const drops = s.drops.map((t) => map.at(t)).filter((t) => t !== null);
        const speed = clip.speedCurve ? 1 : clip.speed;
        (report.notes ??= []).push(`The grid on ${clip.id}: ${+(grid.bpm * speed).toFixed(2)} BPM as it plays${speed !== 1 ? ` (${grid.bpm} in the file)` : ""}${bar != null ? `, a bar every ${+((240 / grid.bpm) / speed).toFixed(3)} s from ${bar} s` : ""}${drops.length ? `, drop at ${drops.join(", ")} s` : ""}${kinds.length ? `; markers placed: ${kinds.join(", ")}` : "; no markers placed (markers: ['beats', 'bars'] places them)"}.`);
      }
      return q;
    },
  },
  {
    name: "move_keyframe",
    description: "Retime a keyframe and/or change its value. at is the keyframe's current timeline time, to the new one (seconds). It stays inside the clip and replaces a keyframe already at its new time on that path.",
    input: S.obj(
      {
        clip_id: S.str("Clip id"),
        path: S.str("Parameter path (see set_param)"),
        at: S.num("Timeline seconds of the keyframe now"),
        to: S.num("Timeline seconds to move it to"),
        value: S.num("New value"),
      },
      ["clip_id", "path", "at"],
    ),
    run: (p, a) => {
      const { clip } = clipOrThrow(p, a.clip_id);
      if (a.to === undefined && a.value === undefined) throw new CommandError("give to, value or both");
      const path = paramPath(clip, String(a.path));
      const ref = { path, f: f(p, a.at) - clip.start };
      if (!liveRefs(clip.keyframes, [ref]).length) throw new CommandError(`no ${path} keyframe at ${a.at}s on clip ${clip.id}`);
      let keys = clip.keyframes!;
      let at = ref;
      if (a.to !== undefined) ({ keys, refs: [at] } = retimeKey(keys, ref, f(p, a.to) - clip.start, clip.duration));
      if (a.value !== undefined) keys = setValues(keys, [at], () => Number(a.value));
      return ops.updateClip(p, clip.id, (c) => ({ ...c, keyframes: keys }));
    },
  },
  {
    name: "set_keyframe_ease",
    description: `Shape the curve leaving keyframes toward the next one. ease is a preset (${EASE_IDS.join(", ")}); bezier [x1, y1, x2, y2] is a CSS cubic-bezier (x in 0..1, y may overshoot) and overrides it. Without path, applies to every parameter keyed at that time; without at, to every keyframe on the path(s).`,
    input: S.obj(
      {
        clip_id: S.str("Clip id"),
        path: S.str("Parameter path; omit for all keyed parameters"),
        at: S.num("Timeline seconds of the keyframe; omit for all keyframes"),
        ease: EASE_SCHEMA,
        bezier: BEZIER_SCHEMA,
      },
      ["clip_id"],
    ),
    run: (p, a) => {
      const { clip } = clipOrThrow(p, a.clip_id);
      const e = easeArg(a.ease, a.bezier);
      if (!e) throw new CommandError("give ease or bezier");
      const refs = keyRefs(p, clip, a.path, a.at === undefined ? undefined : [Number(a.at)]);
      return ops.updateClip(p, clip.id, (c) => ({ ...c, keyframes: setEase(c.keyframes!, refs, e) }));
    },
  },
  {
    name: "remove_keyframes",
    description: "Remove keyframes from clip_ids (or clip_id). at lists timeline seconds (omit for every time); path limits it to one parameter (omit for all). A parameter left with no keys returns to its static value. No matching keys is a reported no-op, including in a batch.",
    input: S.obj({ clip_id: S.str("Clip id; alternatively use clip_ids"), clip_ids: S.ids("Clips whose matching keys are removed"), path: S.str("Parameter path; omit for all keyed parameters"), at: { type: "array", items: { type: "number" }, description: "Timeline seconds of the keyframes to remove" } }),
    run: (p, a, report) => selectedIds(a).reduce((q, id) => {
      const { clip } = clipOrThrow(q, id);
      const refs = keyRefs(q, clip, a.path, a.at as number[] | undefined, true);
      if (!refs.length) {
        if (report) (report.notes ??= []).push(`No matching keyframes on clip ${id}; no changes.`);
        return q;
      }
      return ops.updateClip(q, id, (c) => ({ ...c, keyframes: removeKeys(c.keyframes, refs) }));
    }, p),
  },
  // ---- color grade (ADR-020): static values; animate with set_keyframes on the paths named ----
  {
    name: "set_hsl",
    description: "Adjust one of CapCut's eight HSL color ranges on a visual or adjustment clip; only pixels of that color change. hue turns the range up to 30° toward its neighbors, saturation -100 makes it gray, lightness darkens or lightens it; each -100..100, omitted values stay. band 'all' sets every range. reset=true zeroes the band(s) first. Animate with set_keyframes on adjust.hsl.<band>.hue|saturation|lightness. Hue -100..100 is a turn of -30..30 degrees, so -30 is only 9 degrees: use 60 to 100 for a shift that shows.",
    input: S.obj(
      {
        clip_id: S.str("Visual or adjustment clip id"),
        band: S.str("Color range", { enum: [...HSL_BANDS, "all"] }),
        hue: S.num("-100..100", { minimum: -100, maximum: 100 }),
        saturation: S.num("-100..100", { minimum: -100, maximum: 100 }),
        lightness: S.num("-100..100", { minimum: -100, maximum: 100 }),
        reset: S.bool("Zero the band(s) before applying the values given"),
      },
      ["clip_id", "band"],
    ),
    run: (p, a) =>
      editGrade(p, a.clip_id, (adj) => {
        const hsl = { ...adj.hsl };
        for (const band of a.band === "all" ? HSL_BANDS : [a.band as HslBand]) {
          const cur = a.reset ? { hue: 0, saturation: 0, lightness: 0 } : { hue: 0, saturation: 0, lightness: 0, ...hsl[band] };
          const next = { hue: Number(a.hue ?? cur.hue), saturation: Number(a.saturation ?? cur.saturation), lightness: Number(a.lightness ?? cur.lightness) };
          if (next.hue || next.saturation || next.lightness) hsl[band] = next;
          else delete hsl[band];
        }
        return withPart(adj, "hsl", Object.keys(hsl).length ? hsl : undefined);
      }),
  },
  {
    name: "set_curve",
    description: "Set a tone curve on a visual or adjustment clip. channel luma maps R, G and B alike (Lumetri's white curve); r, g, b are per channel. points are [input, output] pairs in 0..1, joined by a monotone cubic that never overshoots; include [0,0] and [1,1] to pin the ends. Omit points or pass [] to reset the channel. Gentle S-curve: [[0,0],[0.25,0.2],[0.75,0.8],[1,1]]. hueSat, hueHue and hueLuma are curves over the hue instead, to change one color and leave the others: input is the hue around the wheel (0 red, 0.167 yellow, 0.333 green, 0.5 cyan, 0.667 blue, 0.833 magenta, 1 red again), output 0.5 leaves it, 0 and 1 are the most either way: gray to twice the saturation, 60 degrees toward the hue before or after, darker or lighter. Pin the hues that stay with points at 0.5. Greens to half: {channel: \"hueSat\", points: [[0,0.5],[0.167,0.5],[0.333,0.25],[0.5,0.5],[0.667,0.5],[0.833,0.5]]}.",
    input: S.obj(
      {
        clip_id: S.str("Visual or adjustment clip id"),
        channel: S.str("Which curve", { enum: [...CURVE_CHANNELS, ...HUE_CURVES] }),
        points: { type: "array", description: "[input, output] pairs, each 0..1", items: { type: "array", items: { type: "number", minimum: 0, maximum: 1 } } },
      },
      ["clip_id", "channel"],
    ),
    run: (p, a) => {
      const raw = (a.points ?? []) as number[][];
      if (raw.some((pt) => pt.length !== 2)) throw new CommandError("each point is [input, output]");
      const ch = a.channel as CurveChannel | HueCurve, hue = isHueCurve(ch);
      const clash = hue && hueClash(raw);
      if (clash) throw new CommandError(`hue ${clash[0][0]} and hue ${clash[1][0]} are the same color, so they take one change: ${clash[0][1]} or ${clash[1][1]}`);
      const pts = hue ? cleanHueCurve(raw) : cleanCurve(raw);
      if (raw.length && !pts) throw new CommandError("a curve needs at least two points with different inputs");
      return editGrade(p, a.clip_id, (adj) => {
        const curves = { ...adj.curves };
        if (!pts || (hue ? isLevelCurve(pts) : isIdentityCurve(pts))) delete curves[ch];
        else curves[ch] = pts;
        return withPart(adj, "curves", Object.keys(curves).length ? curves : undefined);
      });
    },
  },
  {
    name: "set_color_wheel",
    description: "Resolve-style color wheels on a visual or adjustment clip: lift (shadows; white stays put), gamma (midtones), gain (highlights; black stays put), offset (everything). y is the wheel's luminance ring; r/g/b its color balance; each -100..100. Or give hue (degrees: 0 red, 60 yellow, 120 green, 180 cyan, 240 blue, 300 magenta) and amount (0..100) to push the balance toward a color, e.g. lift hue 200 amount 12 for teal shadows. reset=true returns the wheel to neutral first. Animate with set_keyframes on adjust.wheels.<wheel>.r|g|b|y.",
    input: S.obj(
      {
        clip_id: S.str("Visual or adjustment clip id"),
        wheel: S.str("Which wheel", { enum: [...WHEELS] }),
        r: S.num("Red balance, -100..100", { minimum: -100, maximum: 100 }),
        g: S.num("Green balance, -100..100", { minimum: -100, maximum: 100 }),
        b: S.num("Blue balance, -100..100", { minimum: -100, maximum: 100 }),
        y: S.num("Luminance, -100..100", { minimum: -100, maximum: 100 }),
        hue: S.num("Push the balance toward this hue, degrees", { minimum: 0, maximum: 360 }),
        amount: S.num("How far toward hue, 0..100 (default 20)", { minimum: 0, maximum: 100 }),
        reset: S.bool("Neutral before applying the values given"),
      },
      ["clip_id", "wheel"],
    ),
    run: (p, a) =>
      editGrade(p, a.clip_id, (adj) => {
        const name = a.wheel as WheelName;
        const w = a.reset ? { r: 0, g: 0, b: 0, y: 0 } : { r: 0, g: 0, b: 0, y: 0, ...adj.wheels?.[name] };
        if (a.hue !== undefined || a.amount !== undefined) {
          const bal = puckToBalance(...hueToPuck(Number(a.hue ?? 0), Number(a.amount ?? 20)));
          Object.assign(w, { r: +bal.r.toFixed(2), g: +bal.g.toFixed(2), b: +bal.b.toFixed(2) });
        }
        for (const k of ["r", "g", "b", "y"] as const) if (a[k] !== undefined) w[k] = Number(a[k]);
        const wheels = { ...adj.wheels };
        if (w.r || w.g || w.b || w.y) wheels[name] = w;
        else delete wheels[name];
        return withPart(adj, "wheels", Object.keys(wheels).length ? wheels : undefined);
      }),
  },
  {
    name: "set_background_removal",
    description:
      "Turn Remove background on or off for video clips that already have a background matte (the person stays, everything behind them becomes see-through, so lower tracks show). The remove_background tool (window.videoEditor.ai.removeBackground) makes the matte on this machine; turning it off keeps the matte, so turning it back on is instant.",
    input: S.obj({ clip_ids: S.ids("Video clips"), enabled: S.bool("On or off") }, ["clip_ids", "enabled"]),
    run: (p, a) =>
      (a.clip_ids as Id[]).reduce((q, id) => {
        const c = clipOrThrow(q, id).clip;
        if (c.type !== "video") throw new CommandError(`clip ${id} is a ${c.type} clip; Remove background works on video clips`);
        if (!c.cutout) throw new CommandError(`clip ${id} has no background matte yet; make one with the remove_background tool (window.videoEditor.ai.removeBackground)`);
        return ops.setCutout(q, id, { ...c.cutout, enabled: a.enabled === true });
      }, p),
  },
  {
    name: "apply_lut",
    description: "Apply a .cube LUT to a visual or adjustment clip, mixed in at intensity 0..1 (default 1). lut_id is from the project's luts (describeProject lists them; import_media brings a .cube in). lut_id 'none' removes it. Animate with set_keyframes on adjust.lut.intensity.",
    input: S.obj({ clip_id: S.str("Visual or adjustment clip id"), lut_id: S.str("LUT id, or 'none'"), intensity: S.num("0..1", { minimum: 0, maximum: 1 }) }, ["clip_id", "lut_id"]),
    run: (p, a) => {
      if (a.lut_id !== "none" && !p.luts?.some((l) => l.id === a.lut_id)) throw new CommandError(`no LUT with id ${a.lut_id}; import the .cube first`);
      return editGrade(p, a.clip_id, (adj) =>
        withPart(adj, "lut", a.lut_id === "none" ? undefined : { id: String(a.lut_id), intensity: Number(a.intensity ?? (adj.lut?.id === a.lut_id ? adj.lut!.intensity : 1)) }),
      );
    },
  },
  {
    name: "set_colorize",
    description:
      "Colorize a picture (Premiere's Tint): its brightness drawn in one color, so white becomes the color, black stays black and grays become darker shades of it, mixed over the picture by amount 0..1. This is how a white sprite, glow, light leak or logo becomes amber or a brand color: temperature cannot warm pure white, which is already at the top of every channel. On video, image, title, shape and compound clips, and on an adjustment clip (everything under it). color: CSS (default '#ffb347', amber); amount default 1 (0.3-0.5 tints footage and keeps some of its own color). It runs first in the clip's color, so its exposure, temperature, filter and LUT act on the colorized picture. Values left out keep theirs. Animate with set_keyframes on adjust.colorize.amount (a white flash warming to amber); a keyframed amount gets a key at `at` instead. off: true removes it and its keyframes. Example: {\"clip_ids\": [\"c_7\"], \"color\": \"#ffb347\"}.",
    input: S.obj(
      {
        clip_ids: S.ids("Visual or adjustment clips"),
        color: S.str("CSS color white becomes, e.g. #ffb347 amber; its alpha multiplies amount"),
        amount: S.num("0..1, how much of the colorized picture shows over the original (default 1)", { minimum: 0, maximum: 1 }),
        off: S.bool("Remove the colorize and its keyframes"),
        at: S.num("Timeline seconds, for a keyframed amount"),
      },
      ["clip_ids"],
    ),
    run: (p, a) => {
      const color = colorArg(a.color, "color");
      for (const id of a.clip_ids as Id[]) {
        const { clip } = clipOrThrow(p, id);
        if (!("adjust" in clip)) throw new CommandError(`${clip.type} clips have no picture to colorize`);
        if (a.off !== true && a.amount !== undefined) keyedNeedsAt(clip, "adjust.colorize.amount", a.at);
        if (a.off === true) {
          p = ops.updateClip(p, clip.id, (c) => withoutKeys(c, ["adjust.colorize.amount"]));
          p = editGrade(p, clip.id, (adj) => withPart(adj, "colorize", undefined));
          continue;
        }
        const keyed = !!clip.keyframes?.["adjust.colorize.amount"]?.length;
        const now = clip.adjust.colorize ?? COLORIZE_DEFAULT;
        p = editGrade(p, clip.id, (adj) => withPart(adj, "colorize", cleanColorize({ ...now, ...(color ? { color } : {}), ...(a.amount !== undefined && !keyed ? { amount: Number(a.amount) } : {}) })));
        if (a.amount !== undefined && keyed) p = ops.setParam(p, [clip.id], "adjust.colorize.amount", Number(a.amount), a.at !== undefined ? f(p, a.at) - clip.start : undefined);
      }
      return p;
    },
  },
  {
    name: "add_sticker",
    description:
      "Add a sticker from the built-in library (emoji, or drawn arrows, circles, underlines, bubbles, badges) as an image overlay above everything at that time. name is a sticker id, label or the emoji itself: 'fire', 'thumbs-up', 'curved-arrow-red', 'circle-yellow', 'subscribe', '🎉'. window.videoEditor.stickers() lists them; window.videoEditor.exec draws the sticker's image before placing it. Overwrite reports overwritten: [{id, kind, what: removed or trimmed}]. Use another track to preserve existing clips.",
    input: S.obj(
      {
        name: S.str("Sticker id, label or emoji"),
        start: S.num("Seconds", { minimum: 0 }),
        duration: S.num("Seconds; default 3", { minimum: 0.04 }),
        x: S.num("Horizontal offset from center, -0.5..0.5"),
        y: S.num("Vertical offset from center, -0.5..0.5"),
        scale: S.num("1 = fit the canvas; default 0.3", { minimum: 0.01 }),
        motion: S.str("Entrance and loop animation", { enum: Object.keys(STICKER_MOTIONS) }),
      },
      ["name", "start"],
    ),
    run: (p, a) => {
      const s = findSticker(String(a.name));
      if (!s) {
        const near = searchStickers(String(a.name)).slice(0, 8).map((x) => x.id);
        throw new CommandError(`no sticker named ${a.name}${near.length ? `; close: ${near.join(", ")}` : ""}`);
      }
      // The picture is media the engine draws (ADR-006: that lives one layer
      // up); automation adds the asset in the same undo step, then runs this.
      const asset = p.assets.find((x) => x.sticker === s.id);
      if (!asset) throw new CommandError(`sticker ${s.id} has no image in this project yet: run add_sticker through window.videoEditor.exec, which draws it first`);
      const num = (v: unknown) => (v === undefined ? undefined : Number(v));
      return addStickerClip(p, asset, {
        start: f(p, a.start),
        duration: a.duration === undefined ? undefined : span(p, a.start, a.duration),
        motion: a.motion === undefined ? undefined : String(a.motion),
        x: num(a.x),
        y: num(a.y),
        scale: num(a.scale),
      }).project;
    },
  },
  {
    name: "add_text_template",
    description: `Add a ready-made title design (a chapter card, a quote, an opener, a subscribe button): text and box layers with in/out/loop animations, stacked above everything at that time. Its layout is tuned for words about as long as its own: for a speaker's name and role or a closing card use add_ad_element (lower_third, end_card), which fits its words and stays readable. Templates: ${Object.entries(TEXT_TEMPLATES)
      .filter(([, t]) => t.category === "Templates")
      .map(([k]) => k)
      .join(", ")}. Word art (one styled text): ${Object.entries(TEXT_TEMPLATES)
      .filter(([, t]) => t.category === "Word art")
      .map(([k]) => k)
      .join(", ")}. texts replaces the template's words, text layers in order (bottom first).`,
    input: S.obj({ name: S.str("Template key or label"), start: S.num("Seconds", { minimum: 0 }), texts: { type: "array", items: { type: "string" }, description: "Words for the text layers, in order" } }, ["name", "start"]),
    run: (p, a) => {
      const hit = findTemplate(String(a.name));
      if (!hit) throw new CommandError(`no text template named ${a.name}`);
      const texts = (a.texts ?? []) as string[];
      let i = 0;
      const t = { ...hit[1], layers: hit[1].layers.map((l) => (l.text !== undefined && i < texts.length ? { ...l, text: texts[i++] } : l)) };
      return addTemplate(p, t, f(p, a.start)).project;
    },
  },
  {
    name: "apply_word_art",
    description: "Restyle text clips with a word-art look (fill, stroke, shadow, box), keeping their words, size and position. name is a Word art key from add_text_template.",
    input: S.obj({ clip_ids: S.ids("Text clips"), name: S.str("Word art key or label") }, ["clip_ids", "name"]),
    run: (p, a) => {
      const hit = findTemplate(String(a.name));
      if (!hit || hit[1].category !== "Word art") throw new CommandError(`no word art named ${a.name}`);
      for (const id of a.clip_ids as Id[]) {
        p = ops.updateClip(p, clipOrThrow(p, id).clip.id, (c) => {
          if (c.type !== "text") throw new CommandError(`${id} is not a text clip`);
          return { ...c, style: wordArtStyle(c.style, hit[1]) };
        });
      }
      return p;
    },
  },
  {
    name: "set_speed_curve",
    description:
      "Ramp a video or audio clip's speed (CapCut's Curve speed): a preset, or points over the clip with t from 0 (its start) to 1 (its end) and speed 0.1..10. The rate changes smoothly (exponentially) between points. The clip keeps its source range, so its length becomes source length / mean speed and later clips on its track move. preset 'none' returns to the constant speed.",
    input: S.obj(
      {
        clip_id: S.str("Video or audio clip id"),
        preset: S.str("A ready-made ramp", { enum: ["none", ...Object.keys(PRESETS)] }),
        points: {
          type: "array",
          description: "Speed points across the clip; used when no preset is given",
          items: S.obj({ t: S.num("0 = clip start, 1 = clip end", { minimum: 0, maximum: 1 }), speed: S.num("Rate there", { minimum: CURVE_MIN, maximum: CURVE_MAX }) }, ["t", "speed"]),
        },
      },
      ["clip_id"],
    ),
    run: (p, a) => {
      const { clip } = clipOrThrow(p, a.clip_id);
      if (!ops.isTimed(clip)) throw new CommandError(`${clip.type} clips have no speed`);
      if (clip.type === "compound" && a.preset !== "none") throw new CommandError("compound clips take a constant speed only; ramp the clips inside with edit_compound");
      const curve = (points: Parameters<typeof ops.setSpeedCurve>[2], preset?: string) => retimeWithSound(p, clip.id, (q) => ops.setSpeedCurve(q, clip.id, points, preset));
      if (a.preset === "none") return curve(null);
      if (a.preset !== undefined) return curve(PRESETS[String(a.preset)].points, String(a.preset));
      const pts = cleanPoints((a.points ?? []) as { t: number; speed: number }[], (x) => x.t);
      if (!pts) throw new CommandError("give a preset or at least one point");
      // Pin the ends so the curve covers the whole clip, holding the end speeds.
      const norm = [...(pts[0].t > 0 ? [{ t: 0, speed: pts[0].speed }] : []), ...pts, ...(pts[pts.length - 1].t < 1 ? [{ t: 1, speed: pts[pts.length - 1].speed }] : [])];
      return curve(norm, "custom");
    },
  },
  {
    name: "set_reverse",
    description: "Play a video or audio clip backward (reverse=true) or forward again. The clip keeps its length and source range; its sound reverses too.",
    input: S.obj({ clip_id: S.str("Video or audio clip id"), reverse: S.bool("Backward") }, ["clip_id", "reverse"]),
    run: (p, a) => {
      const { clip } = clipOrThrow(p, a.clip_id);
      const problem = ops.reverseProblem(clip);
      if (problem) throw new CommandError(problem);
      return retimeWithSound(p, clip.id, (q) => ops.setReverse(q, clip.id, a.reverse === true));
    },
  },
  {
    name: "set_preserve_pitch",
    description: "Keep a sped-up or slowed-down clip's pitch natural (preserve=true, the default) or let it rise and fall with the speed like tape (preserve=false, CapCut's Change pitch).",
    input: S.obj({ clip_id: S.str("Video or audio clip id"), preserve: S.bool("Keep the original pitch") }, ["clip_id", "preserve"]),
    run: (p, a) => {
      const { clip } = clipOrThrow(p, a.clip_id);
      if (!ops.isTimed(clip)) throw new CommandError(`${clip.type} clips have no sound`);
      return ops.setChangePitch(p, [clip.id], a.preserve !== true);
    },
  },
  {
    name: "create_compound_clip",
    description:
      "Put clips into one compound clip (CapCut's Create compound clip, Premiere's Nest), on the lowest of their video tracks, spanning them all. The clips move into a nested timeline (describeProject lists it under compounds) at the same times relative to each other; the compound clip then plays it like a video clip plays a file, and its own transform, opacity, blend, color, effects, speed and volume act on the whole. Needs a clip on a video track, and nothing else on that track inside the span.",
    input: S.obj({ clip_ids: S.ids("Clips to put inside, on any tracks"), name: S.str("Name shown on the clip (default Compound clip N)") }, ["clip_ids"]),
    run: (p, a) => {
      const ids = a.clip_ids as Id[];
      ids.forEach((id) => clipOrThrow(p, id));
      const problem = compoundProblem(p, ids);
      if (problem) throw new CommandError(problem);
      return createCompound(p, ids, a.name === undefined ? undefined : String(a.name)).project;
    },
  },
  {
    name: "break_compound_clip",
    description:
      "Break a compound clip apart (Resolve's Decompose in place, CapCut's Undo compound clip): the clips inside go back on this timeline at the frames the compound clip showed them, trimmed to what it showed, on its track and the tracks above. The compound clip's own settings go with it. Needs speed 1.",
    input: S.obj({ clip_id: S.str("Compound clip id") }, ["clip_id"]),
    run: (p, a) => {
      const { clip } = clipOrThrow(p, a.clip_id);
      const problem = breakProblem(p, clip.id);
      if (problem) throw new CommandError(problem);
      return breakCompound(p, clip.id);
    },
  },
  {
    name: "edit_compound",
    description:
      "Run another command inside a compound's nested timeline (compound_id from compounds in describeProject, not the compound clip's id). Clip and track ids, and times, are the nested timeline's own. Every compound clip that plays it shows the change.",
    input: S.obj(
      {
        compound_id: S.str("Compound id"),
        command: S.str("Command to run inside, e.g. move_clip or set_param"),
        args: { type: "object", description: "That command's arguments" },
      },
      ["compound_id", "command"],
    ),
    run: (p, a, report) => {
      const id = String(a.compound_id);
      if (!ops.findCompound(p, id)) throw new CommandError(`no compound with id ${id}`);
      const view = compoundView(p, id);
      const inside = runNested(view, String(a.command), a.args ?? {}, report);
      if (inside === view) return p;
      const out = withCompoundView(p, id, inside);
      if (out === p) throw new CommandError("a compound clip cannot contain itself");
      return out;
    },
  },
  {
    name: "rename_compound",
    description: "Rename a compound; every compound clip that plays it shows the new name.",
    input: S.obj({ compound_id: S.str("Compound id"), name: S.str("New name") }, ["compound_id", "name"]),
    run: (p, a) => {
      const id = String(a.compound_id);
      if (!ops.findCompound(p, id)) throw new CommandError(`no compound with id ${id}`);
      return { ...p, compounds: p.compounds!.map((k) => (k.id === id ? { ...k, name: String(a.name) } : k)) };
    },
  },
  {
    name: "frame_region",
    description:
      "Show one part of a video or picture full screen, as a zoom on a screen recording does: region is a rectangle in fractions of the source picture (x, y its top-left corner; {x:0.5,y:0,w:0.5,h:1} is the right half). fill (default) covers the canvas, fit shows all of the region. The picture slides back where it would leave an empty band, which keeps a part at the picture's edge at the canvas's edge; place_at {x, y} instead puts the region's center at that point of the canvas (fractions from its center, as positions are: {x: 0, y: 0} centers it at any zoom, {x: 0, y: -0.15} above the middle, clear of a tall frame's buttons), leaving a band where the picture runs out. With to_region, it moves from the one to the other between from and to (default the whole clip), easing in and out. moves, instead of region, is any number of moves in one call: each region is shown at its at (timeline seconds), the picture moving there from the move before (ease, default easeInOut); before the first it holds the first, and a hold is the same region again, so a push-in and a later pan is [{region: whole, at: 12.9}, {region: A, at: 13.7}, {region: A, at: 15.4}, {region: B, at: 15.8}]. Replaces the clip's scale and position keyframes; titles, shapes and callouts pinned to the clip (anchor, add_callout) follow.",
    input: S.obj(
      {
        clip_id: S.str("Video or image clip id"),
        region: { ...REGION_SCHEMA, description: "The part to show or start from, in source fractions with x and y at its top left. A note flags enlargement over 2x on the canvas" },
        to_region: { ...REGION_SCHEMA, description: "Where the move ends: the part of the picture shown at `to`" },
        mode: S.str("How the region meets the canvas", { enum: ["fill", "fit"] }),
        from: S.num("Timeline seconds the move starts; default the clip's start"),
        to: S.num("Timeline seconds the move ends; default the clip's end"),
        moves: {
          type: "array",
          description: "Instead of region, to_region, from and to: the regions in order, each shown at its at, moving there from the one before",
          items: S.obj({ region: { ...REGION_SCHEMA, description: "The part shown at at" }, at: S.num("Timeline seconds the region fills the frame", { minimum: 0 }), ease: { ...EASE_SCHEMA, description: `How the move into this region goes: ${EASE_IDS.join(", ")}; default easeInOut` }, place_at: { ...PLACE_AT_SCHEMA, description: "This move's place_at, instead of the call's" } }, ["region", "at"]),
        },
        place_at: PLACE_AT_SCHEMA,
      },
      ["clip_id"],
    ),
    run: (p, a, report) => {
      const { clip, track } = clipOrThrow(p, a.clip_id);
      if (clip.type !== "video" && clip.type !== "image") throw new CommandError(`${clip.type} clips have no picture to frame`);
      const framed = (q: Project) => {
        const hint = report && enlargement(q, clipOrThrow(q, clip.id).clip);
        if (hint) (report.notes ??= []).push(`${clip.id}: ${hint.message} Try a wider region with add_callout or a higher-resolution recording.`);
        return q;
      };
      if (track.locked) throw new CommandError(`track ${track.name} is locked`);
      const mode = a.mode === "fit" ? "fit" : "fill";
      const at = placeAt(a.place_at);
      if (a.moves !== undefined) {
        if (a.region !== undefined || a.to_region !== undefined || a.from !== undefined || a.to !== undefined) throw new CommandError("moves replaces region, to_region, from and to: give one or the other");
        const list = a.moves as { region: unknown; at: number; ease?: string; place_at?: unknown }[];
        if (!list.length) throw new CommandError("moves needs at least one move");
        const sec = (fr: number) => +framesToSeconds(fr, p.fps).toFixed(2);
        const moves = list.map((m, i) => {
          const rel = f(p, m.at) - clip.start;
          if (rel < 0 || rel > clip.duration) throw new CommandError(`move ${i + 1} at ${m.at} s is outside ${clip.id} (${sec(clip.start)}-${sec(clip.start + clip.duration)} s)`);
          const there = placeAt(m.place_at) ?? at;
          return { region: regionOf(m.region), f: Math.min(rel, clip.duration - 1), ...(m.ease !== undefined ? { ease: easeById(m.ease) } : {}), ...(there ? { at: there } : {}) };
        });
        moves.forEach((m, i) => {
          if (i && m.f <= moves[i - 1].f) throw new CommandError(`move ${i + 1} at ${list[i].at} s is not after move ${i} at ${list[i - 1].at} s: give the moves in order, a frame or more apart`);
        });
        return framed(frameMoves(p, clip.id, moves, mode));
      }
      if (a.region === undefined) throw new CommandError("give region (with to_region for one move), or moves");
      const rel = (s: unknown, fallback: number) => (s === undefined ? fallback : Math.max(0, Math.min(clip.duration - 1, f(p, s) - clip.start)));
      const from = rel(a.from, 0), to = rel(a.to, clip.duration - 1);
      if (a.to_region && to <= from) throw new CommandError("to must come after from, inside the clip");
      return framed(frameRegion(p, clip.id, regionOf(a.region), a.to_region ? { region: regionOf(a.to_region), from, to } : undefined, mode, at));
    },
  },
  {
    name: "batch",
    description:
      "Run several editing commands in order as one edit (one undo step), all or nothing: set_animation on many clips, a whole title sequence. Not the tools that listen, render, look or take a while (duck_under_speech, generate_music, auto_captions, add_voiceover, add_sound_effect, import_media, previews, checks, export): call those on their own. Each step sees what the steps before it did; a failing step names its number and nothing changes. A step can name what an earlier step added: \"$2\" is the first clip step 2 added, \"$2.2\" its second, \"$2.track\" the track it added (steps count from 1), wherever args take an id, e.g. [{command: 'add_text', args: {text: 'SALE', start: 1, duration: 2}}, {command: 'set_animation', args: {clip_id: '$1', slot: 'in', type: 'pop'}}].",
    input: S.obj(
      {
        commands: {
          type: "array",
          description: "The steps, in order",
          items: S.obj({ command: S.str("Command name, e.g. set_animation"), args: { type: "object", description: "That command's arguments" } }, ["command"]),
        },
        quiet: S.bool("Answer only the ids of the clips added, changed and removed, with any notes; additions follow step order and added_by_step maps adding step numbers to their ids (every command a batch takes accepts it on its own too)"),
      },
      ["commands"],
    ),
    run: (p, a, report) => {
      const added: Id[][] = [], addedTracks: Id[][] = [];
      const ids = (q: Project) => q.tracks.flatMap((t) => t.clips.map((c) => c.id));
      // "$2" / "$2.2" / "$2.track": the first / second clip, or the track,
      // step 2 added. In an id argument only: a title's "$49" is a price.
      const ref = (v: unknown, key = ""): unknown => {
        if (Array.isArray(v)) return v.map((x) => ref(x, key));
        if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ref(x, k)]));
        const m = typeof v === "string" && ID_ARGUMENT.test(key) ? /^\$(\d+)(?:\.(\d+|track))?$/.exec(v) : null;
        if (!m) return v;
        const step = Number(m[1]) - 1;
        const id = m[2] === "track" ? addedTracks[step]?.[0] : added[step]?.[Number(m[2] ?? 1) - 1];
        if (!id) throw new CommandError(`${v}: step ${m[1]} ${step >= added.length ? "has not run yet" : m[2] === "track" ? "added no track" : `added no clip number ${m[2] ?? 1}`}`);
        return id;
      };
      return (a.commands as { command: string; args?: unknown }[]).reduce((q, step, i) => {
        // add_sticker draws its picture outside the registry first.
        if (step.command === "batch" || step.command === "add_sticker") throw new CommandError(`step ${i + 1}: ${step.command} cannot run inside a batch`);
        if (!COMMANDS.some((c) => c.name === step.command)) throw new CommandError(`step ${i + 1}: ${step.command} is not an editing command; tools that run on this computer or look (add_sound_effect, add_voiceover, the AI tools, previews, export) are called on their own`);
        try {
          const before = new Set(ids(q)), tracksBefore = new Set(q.tracks.map((t) => t.id));
          let next = runNested(q, step.command, ref(step.args ?? {}), report);
          // An emptied track a later step fills stays (delete, then put another there).
          if (step.command === "delete_clips") {
            const left = new Map(next.tracks.map((t) => [t.id, t])), later = JSON.stringify((a.commands as unknown[]).slice(i + 1));
            next = { ...next, tracks: q.tracks.flatMap((t) => left.get(t.id) ?? (later.includes(JSON.stringify(t.id)) ? [{ ...t, clips: [] }] : [])) };
          }
          added.push(ids(next).filter((id) => !before.has(id)));
          if (report && added[i].length) (report.added_by_step ??= {})[String(i + 1)] = added[i];
          addedTracks.push(next.tracks.map((t) => t.id).filter((id) => !tracksBefore.has(id)));
          return next;
        } catch (e) {
          throw new CommandError(`step ${i + 1} (${step.command}): ${e instanceof Error ? e.message : e}`);
        }
      }, p);
    },
  },
];

/** What a clip holds at a parameter path, whatever its kind (an effect's
 * parameter by the effect's id); undefined where nothing is. */
function rawValueAt(clip: Clip, path: string): unknown {
  let cur: unknown = clip;
  for (const seg of path.split(".")) {
    if (Array.isArray(cur)) {
      const el = cur.find((e) => (e as { id?: string }).id === seg) as { params?: unknown } | undefined;
      cur = el && "params" in el ? el.params : el;
    } else if (cur && typeof cur === "object") cur = (cur as Record<string, unknown>)[seg];
    else return undefined;
  }
  return cur;
}

/** The part of `path` a clip lacks ("border", "adjust.colorize"), or null
 * when everything above the value is there. A grade's HSL bands and wheels
 * start from nothing (the grade reads what is missing as 0), so set_param
 * may make them; so may a sound's EQ, whose bands are each flat when
 * missing and which no other command sets (ADR-110: refused, an agent
 * could not set an EQ at all). */
function missingPart(clip: Clip, path: string): string | null {
  if (/^adjust\.(hsl|wheels)\./.test(path) || (/^eq\.(low|mid|high)$/.test(path) && "volume" in clip)) return null;
  const segs = path.split(".");
  let cur: unknown = clip;
  for (let i = 0; i < segs.length - 1; i++) {
    if (Array.isArray(cur)) {
      const el = cur.find((e) => (e as { id?: string }).id === segs[i]) as { params?: unknown } | undefined;
      cur = el && "params" in el ? el.params : el;
    } else cur = cur && typeof cur === "object" ? (cur as Record<string, unknown>)[segs[i]] : undefined;
    if (cur === undefined || cur === null) return segs.slice(0, i + 1).join(".");
  }
  return null;
}

/** A key at clip frame `rel`; a path with no keys first gets one at the
 * clip's start holding the value it had, so the value moves from there
 * (at the start itself the value is simply set). */
function keyFrom(p: Project, id: Id, path: string, value: number, rel: number): Project {
  return ops.updateClip(p, id, (c) => {
    const keys = c.keyframes?.[path] ?? [];
    if (!keys.length && rel <= 0) return setPath(c, path, value);
    const start = keys.length ? keys : [{ f: 0, v: paramAt(c, path, 0) }];
    return { ...c, keyframes: { ...c.keyframes, [path]: upsertKey(start, { ...keys.find((k) => k.f === rel), f: rel, v: value }) } };
  });
}

/** A keyed value given without `at` would go under its keys, where nothing
 * shows it, and the answer would tell it as set (ADR-108). */
function keyedNeedsAt(clip: Clip, path: string, at: unknown) {
  const name = maskNumbered(clip, path);
  if (at === undefined && clip.keyframes?.[path]?.length) throw new CommandError(`${name} is keyframed on clip ${clip.id}: give at (timeline seconds) to key it there, or set_keyframes path ${name} clear true first`);
}

/** The same for a command that takes no `at`: its keys are set_keyframes'. */
function keyedElsewhere(clip: Clip, path: string) {
  if (clip.keyframes?.[path]?.length) throw new CommandError(`${path} is keyframed on clip ${clip.id}: change its keys with set_keyframes, or clear them with its clear true first`);
}

/**
 * A parameter path as stored. An effect's parameter can be named by the
 * effect's place in the stack (effects.0.amount), its id (as stored), or its
 * type (effects.glow.amount, the first glow); an effect path naming no
 * effect or no parameter of it is an error, never a silent no-op. A mask's
 * is mask.x, or by its number mask.2.x (ADR-167).
 */
function paramPath(clip: Clip, path: string): string {
  const nth = /^mask\.(\d+)\.(.+)$/.exec(path);
  if (nth) {
    const had = masksOf(clip).length, i = Number(nth[1]) - 1;
    if (i < 0 || i >= had) throw new CommandError(`clip ${clip.id} has no mask ${nth[1]}: it has ${had || "none"} (set_mask adds one)`);
    return `${maskPath(clip, i)}.${nth[2]}`;
  }
  const m = /^effects\.([^.]+)\.(.+)$/.exec(path);
  if (!m) return path;
  const stack = "effects" in clip ? clip.effects : [];
  const fx = /^\d+$/.test(m[1]) ? stack[Number(m[1])] : (stack.find((e) => e.id === m[1]) ?? stack.find((e) => e.type === m[1]));
  if (!fx) throw new CommandError(`clip ${clip.id} has no effect ${m[1]}; its stack: ${stack.map((e, i) => `${i} ${e.type} (${e.id})`).join(", ") || "empty (add_effect first)"}`);
  const known = Object.keys(EFFECTS[fx.type]?.params ?? {});
  if (!known.includes(m[2])) throw new CommandError(`${fx.type} has no parameter ${m[2]}; it has ${known.join(", ") || "none"}`);
  return `effects.${fx.id}.${m[2]}`;
}

/** The keyframes a command names: on `path` (or every path) at the given
 * timeline seconds (or every time). Throws when that is none at all. */
function keyRefs(p: Project, clip: Clip, path: unknown, at: number[] | undefined, allowEmpty = false): KeyRef[] {
  const map = clip.keyframes ?? {};
  const paths = path === undefined ? Object.keys(map) : [paramPath(clip, String(path))];
  const frames = at && new Set(at.map((s) => f(p, s) - clip.start));
  const refs = paths.flatMap((pt) => (map[pt] ?? []).filter((k) => !frames || frames.has(k.f)).map((k) => ({ path: pt, f: k.f })));
  if (!refs.length && !allowEmpty) throw new CommandError(`no matching keyframes on clip ${clip.id}`);
  return refs;
}

type Graded = Adjust & Grade;

/** Edit a clip's adjust (its grade) or refuse clips that have none. */
function editGrade(p: Project, clipId: unknown, fn: (a: Graded) => Graded): Project {
  return ops.updateClip(p, clipOrThrow(p, clipId).clip.id, (c) => {
    if (!("adjust" in c)) throw new CommandError(`${c.type} clips take no color grade`);
    return { ...c, adjust: fn(c.adjust) } as Clip;
  });
}

/** Set or remove one optional part of a grade. */
function withPart<K extends keyof Grade>(a: Graded, key: K, value: Grade[K] | undefined): Graded {
  const next = { ...a, [key]: value };
  if (value === undefined) delete next[key];
  return next;
}

// ---- helpers for the graphics commands (ADR-056 to ADR-059, ADR-062) ----

/** A color argument checked the way the compositor reads it. */
function colorArg(v: unknown, name: string): string | undefined {
  if (v === undefined) return undefined;
  if (!parseColor(String(v))) throw new CommandError(`${name} ${JSON.stringify(v)} is not a color: use #rrggbb, #rrggbbaa, rgb(), rgba() or a common name`);
  return String(v);
}

function gradientArg(g: Record<string, unknown>): NonNullable<Shape["gradient"]> {
  const from = colorArg(g.from, "gradient.from")!, to = colorArg(g.to ?? g.from, "gradient.to")!;
  const out: NonNullable<Shape["gradient"]> = { from, to, angle: Number(g.angle ?? 0) };
  if (g.kind !== "radial") return out;
  // Radial (ADR-069): center and radius only where they differ from the
  // box's middle and its sides.
  return { ...out, kind: "radial", ...(Number(g.x ?? 0) ? { x: Number(g.x) } : {}), ...(Number(g.y ?? 0) ? { y: Number(g.y) } : {}), ...(g.radius !== undefined && Number(g.radius) !== 1 ? { radius: Number(g.radius) } : {}) };
}

/** An audio visualizer's fields (VISUALIZER_FIELDS) set on its clip. */
function setVisualizer(p: Project, id: Id, a: Record<string, unknown>): Project {
  const clip = clipOrThrow(p, id).clip as Extract<Clip, { type: "color" }>;
  let shape = clip.shape!, sound = shape.sound!, anchor = clip.anchor;
  if (a.look !== undefined && a.look !== sound.look) {
    const look = a.look as SoundLook;
    sound = { ...LOOKS[look].sound, ...(sound.shows ? { shows: sound.shows } : {}), ...(sound.source ? { source: sound.source } : {}) };
    shape = { ...shape, ...lookBox(look, p) };
  }
  if (a.shows !== undefined) sound = a.shows === "waveform" ? { ...sound, shows: "waveform" } : omit(sound, "shows");
  for (const k of ["bars", "thickness", "fall", "hole"] as const) if (a[k] !== undefined) sound = { ...sound, [k]: k === "bars" ? Math.round(Number(a[k])) : Number(a[k]) };
  if (a.sound_from === "mix") sound = omit(sound, "source");
  else if (a.sound_from !== undefined) sound = { ...sound, source: soundSource(p, String(a.sound_from)) };
  if (a.around_clip_id !== undefined) {
    if (sound.look !== "ring") throw new CommandError("around_clip_id is for the ring look");
    const problem = anchorProblem(p, id, String(a.around_clip_id));
    if (problem) throw new CommandError(problem);
    const r = ringAround(p, clipOrThrow(p, a.around_clip_id).clip as VisualClip, sound.hole ?? HOLE);
    p = r.project;
    anchor = r.anchor;
    shape = { ...shape, width: r.width, height: r.height };
  }
  const name = clip.name === `${LOOKS[clip.shape!.sound!.look].label} visualizer` ? `${LOOKS[sound.look].label} visualizer` : clip.name;
  return ops.updateClip(p, id, (c) => ({ ...c, name, shape: { ...shape, sound }, ...(anchor ? { anchor } : {}) }) as Clip);
}

/** What a visualizer's sound_from names: a track, or a clip's file. */
function soundSource(p: Project, id: string): NonNullable<SoundGraphic["source"]> {
  if (p.tracks.some((t) => t.id === id)) return { trackId: id };
  const clip = ops.findClip(p, id)?.clip;
  const asset = ops.getAsset(p, clip ? ("assetId" in clip ? clip.assetId : "") : id);
  if (asset?.hasAudio) return { assetId: asset.id };
  throw new CommandError(clip || asset ? `${id} has no sound of its own to listen to${clip?.type === "compound" ? ": give its track" : ""}` : `sound_from ${id} is not a clip, a track, or mix`);
}

/** A copy of `o` without the optional field `key`. */
function omit<T extends object>(o: T, key: keyof T): T {
  const out = { ...o };
  delete out[key];
  return out;
}

/** What the timeline calls a shape clip until it is renamed. */
const shapeLabel = (s: Shape) => ({ rectangle: s.radius ? "Rounded rectangle" : "Rectangle", ellipse: "Ellipse", line: "Line" })[s.kind];

/** A clip's own wiggle seed, so two clips shake differently by default. */
function seedOf(id: string): number {
  let h = 7;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return h + 1;
}

/** The merged commands join the registry here (ADR-157); the commands they
 * widened are kept as they were for a model that needs short schemas. */
export const PLAIN_COMMANDS = mergeCommands(COMMANDS, { run: (p, name, args, report) => runNested(p, name, args, report), validate, fail: (m) => new CommandError(m) });

export const COMMAND_INDEX = new Map(COMMANDS.map((c) => [c.name, c]));

/** Arguments that name a clip, track, marker or file by its id. */
export const ID_ARGUMENT = /(^|_)ids?$|^angles?$|^sound_from$|^before$|^after$/;

/** Refuse an edit that changed what is on a locked track: "locked tracks
 * never change" was each command's own to remember, and some twenty did not
 * (ADR-152). */
function keepsLocks(p: Project, next: Project, name: string) {
  // A batch's steps were each checked; update_track is what unlocks.
  if (name === "update_track" || name === "batch") return;
  const t = ops.lockedChange(p, next);
  if (t) throw new LockedTrackError(t, name);
}

/** Run one command with validation. Throws CommandError with every problem. */
export function runCommand(p: Project, name: string, args: unknown = {}, report?: CommandReport): Project {
  const cmd = COMMAND_INDEX.get(name);
  if (!cmd) {
    const meant = didYouMean(name, COMMANDS.map((c) => c.name));
    throw new CommandError(`unknown command ${name}${meant ? `; did you mean ${meant}?` : ""}`);
  }
  args = coerceNumbers(args, cmd.input);
  const errs = validate(args, cmd.input);
  if (errs.length) throw new CommandError(errs.join("; "));
  const next = cmd.run(p, args as Record<string, unknown>, report);
  keepsLocks(p, next, name);
  if (report && ["add_text", "add_shape", "add_color_clip", "add_media_clip", "add_sticker"].includes(name) && (args as Record<string, unknown>).mode !== "insert") {
    for (const track of p.tracks) for (const clip of track.clips) {
      const kept = ops.findClip(next, clip.id)?.clip;
      // A merged command's first step has said it already.
      if ((!kept || kept.start !== clip.start || kept.duration !== clip.duration) && !report.overwritten?.some((o) => o.id === clip.id)) {
        (report.overwritten ??= []).push({ id: clip.id, kind: clip.type, what: kept ? "trimmed" : "removed" });
      }
    }
  }
  // A song's markers follow its clip, so the next step (a batch's, a
  // cut_to_beats after a move) sees them where the beats now play; what is
  // pinned to a clip's picture follows it the same way (ADR-120).
  const notes: string[] = [];
  const out = followAnchors(p, followClips(next), notes);
  if (notes.length && report) (report.notes ??= []).push(...notes);
  return out;
}

/**
 * A command as an agent runs it (MCP, window.videoEditor.exec): then the
 * timeline's linkage, as the user's own edits get it, so a clip sitting on
 * a main-track shot (a title, a picture-in-picture, a sound effect) moves
 * with that shot through a ripple trim, an insert, a ripple delete, a
 * closed gap, a speed change or a move (ADR-035). Commands used to ripple
 * the main track alone, while an AI tool's edit carried the clips on it:
 * the same shot moved its PiP one call and left it the next. Never the
 * magnet: a gap on the main track closes only when the call asks (ripple,
 * close_gaps, lift_range), so a pause left on purpose stays (ADR-102).
 */
export function runAgentCommand(p: Project, name: string, args: unknown = {}, report?: CommandReport, linkage = true): Project {
  const outer = agentLinkage;
  agentLinkage = linkage;
  try {
    const next = runCommand(p, name, args, report);
    if (next === p) return p;
    const out = ops.settle(p, next, { magnet: false, linkage });
    // A detached sound an edit left behind its picture is said, with the
    // call that lines it up again: it used to go without a word (ADR-147).
    for (const l of report ? lostSync(p, out) : []) {
      const note = l.retimed ? `${l.audio}, the sound of ${l.video}, no longer plays at its picture's speed: only one of the two was retimed. Give ${l.audio} the same set_speed, then sync_audio with offset 0 lines it up again.` : `${l.audio}, the sound of ${l.video}, is now ${+Math.abs(l.seconds).toFixed(3)} s out of sync with its picture (its place on its track was taken, or one of the two moved alone): sync_audio {clip_id: "${l.audio}", video_clip_id: "${l.video}", offset: 0} lines it up again.`;
      if (!report!.notes?.includes(note)) (report!.notes ??= []).push(note);
    }
    return out;
  } finally {
    agentLinkage = outer;
  }
}

/** The linkage an agent's command runs with, while one runs (null for the
 * app's own calls of runCommand). */
let agentLinkage: boolean | null = null;

/** A command inside another (edit_compound's, a batch's step): as an agent
 * runs it when an agent's command called it. edit_compound's ripple left
 * the titles inside the compound behind, as a person's edit with the
 * compound open never does, and a batch's step saw the captions where the
 * insert before it had left them, writing over them (ADR-106). */
const runNested = (p: Project, name: string, args: unknown, report?: CommandReport) =>
  agentLinkage === null ? runCommand(p, name, args, report) : runAgentCommand(p, name, args, report, agentLinkage);

/** A compact, LLM-readable view of the timeline: seconds, ids, what is where. */
export function describeProject(p: Project) {
  const s = (frames: number) => +framesToSeconds(frames, p.fps).toFixed(3);
  const assetOf = assetsOf(p);
  return {
    name: p.name,
    canvas: { width: p.width, height: p.height },
    fps: +(p.fps.num / p.fps.den).toFixed(3),
    duration: s(ops.projectDuration(p)),
    ...(p.masterVolume !== undefined ? { master_volume: p.masterVolume } : {}),
    assets: p.assets.map((a) => ({ ...(a.playbackProxy ? { proxy: proxyState(a), proxy_size: a.playbackProxy.size } : {}), id: a.id, kind: a.kind, name: a.name, duration: a.duration, width: a.width, height: a.height, hasAudio: a.hasAudio, ...(a.animated ? { animated: true, looping: true } : {}), ...(a.musicGrid ? { music_grid: { bpm: a.musicGrid.bpm, first_downbeat: a.musicGrid.firstDownbeat, ...(a.musicGrid.sections ? { sections: a.musicGrid.sections } : {}) } } : {}) })),
    tracks: p.tracks.map(track),
    // A marker that follows a clip (a song's beat) names it.
    markers: p.markers.map((m) => ({ id: m.id, frame: m.frame, at: s(m.frame), label: m.label, color: m.color, ...(m.duration !== undefined ? { duration: s(m.duration), duration_frames: m.duration } : {}), ...(m.chapter !== undefined ? { chapter: m.chapter } : {}), ...(m.follows ? { clip: m.follows.clip } : {}) })),
    ...(p.luts?.length ? { luts: p.luts.map((l) => ({ id: l.id, name: l.name, kind: l.kind, size: l.size })) } : {}),
    ...(p.brand ? { brand: p.brand } : {}),
    // Nested timelines, described like the project's (times their own).
    ...(p.compounds?.length
      ? { compounds: p.compounds.map((k) => ({ id: k.id, name: k.name, duration: s(ops.timelineEnd(k.tracks)), tracks: k.tracks.map(track), ...(k.markers.length ? { markers: k.markers.map((m) => ({ id: m.id, at: s(m.frame), label: m.label })) } : {}) })) }
      : {}),
  };
  function track(t: Track) {
    const role = trackRole(t, assetOf);
    return {
      id: t.id,
      kind: t.kind,
      name: t.name,
      ...(role ? { role } : {}),
      ...(t.main ? { main: true } : {}),
      ...(t.muted ? { muted: true } : {}),
      ...(t.hidden ? { hidden: true } : {}),
      ...(t.locked ? { locked: true } : {}),
      ...(t.solo ? { solo: true } : {}),
      ...(t.volume !== 1 ? { volume: +t.volume.toFixed(4) } : {}),
      ...(t.pan ? { pan: t.pan } : {}),
      ...(t.inserts?.length ? { inserts: t.inserts } : {}),
      ...(t.color ? { color: t.color } : {}),
      ...(t.height ? { height: t.height } : {}),
      clips: t.clips.map((c) => ({
        id: c.id,
        type: c.type,
        start: s(c.start),
        end: s(c.start + c.duration),
        ...("assetId" in c ? { asset: c.assetId } : {}),
        ...("in" in c ? { in: +c.in.toFixed(3), out: +ops.sourceRange(c, p.fps)[c.reverse ? 0 : 1].toFixed(3), speed: c.speedCurve ? undefined : c.speed, ...speedCurveSummary(c) } : {}),
        ...("reverse" in c && c.reverse ? { reverse: true } : {}),
        ...("changePitch" in c && c.changePitch ? { change_pitch: true } : {}),
        ...(c.type === "image" && c.imageIn ? { in: c.imageIn } : {}),
        ...(c.type === "text" ? { text: c.text, runs: c.style.runs ?? [] } : {}),
        ...(c.type === "text" && c.counter ? { counter: { from: c.counter.from, to: c.counter.to, count_seconds: c.counter.seconds, ...(c.counter.decimals ? { decimals: c.counter.decimals } : {}), ...(c.counter.format ? { format: c.counter.format } : {}), ...(c.counter.ease ? { ease: presetOf(c.counter.ease)?.id ?? "custom" } : {}) } } : {}),
        ...(c.type === "compound" ? { compound: c.compoundId } : {}),
        ...("volume" in c && c.volume !== 1 ? { volume: +c.volume.toFixed(4) } : {}),
        ...("fadeIn" in c && c.fadeIn ? { fade_in: s(c.fadeIn) } : {}),
        ...("fadeOut" in c && c.fadeOut ? { fade_out: s(c.fadeOut) } : {}),
        ...("transitionOut" in c && c.transitionOut ? { transition: c.transitionOut.type } : {}),
        ...("effects" in c && c.effects.length ? { effects: c.effects.map((e) => e.type), effectStack: c.effects.map(({ id, type, enabled, params }) => ({ id, type, enabled, params })) } : {}),
        ...("adjust" in c ? gradeSummary(c.adjust) : {}),
        ...(c.type === "video" && c.cutout ? { removeBackground: c.cutout.enabled } : {}),
        // What else departs from the defaults, so an agent can check its work.
        ...(c.disabled ? { disabled: true } : {}),
        ...(c.name ? { name: c.name } : {}),
        ...(c.group ? { group: c.group, ...(c.streamLayout ? { group_name: "Stream layout", stream_layout: c.streamLayout } : {}) } : {}),
        ...(c.labelColor ? { label: c.labelColor } : {}),
        ...("pan" in c && c.pan ? { pan: c.pan } : {}),
        ...("fill" in c && c.fill ? { fill: c.fill } : {}),
        ...("eq" in c && c.eq ? { eq: c.eq } : {}),
        ...("inserts" in c && c.inserts?.length ? { inserts: c.inserts, dynamics: c.inserts.filter(i => ["gate", "deesser", "limiter", "eq"].includes(i.type)) } : {}),
        ...("compressor" in c && c.compressor ? { compressor: compressorPreset(c.compressor) } : {}),
        // How duck_under_speech dipped it: a voice line that changes dips it again so.
        ...("duck" in c && c.duck ? { ducked: { ...(c.duck.voiceAboveMusicLu !== undefined ? { voice_above_music_lu: c.duck.voiceAboveMusicLu } : {}), ...(c.duck.minLineLu !== undefined ? { min_line_lu: c.duck.minLineLu } : {}), ...(c.duck.maxLineLu !== undefined ? { max_line_lu: c.duck.maxLineLu } : {}), ...(c.duck.depth !== undefined ? { depth: c.duck.depth } : {}), ...(c.duck.openAt?.length ? { open_at: c.duck.openAt } : {}), ...(c.duck.minGap !== undefined ? { min_gap: c.duck.minGap } : {}), ...(c.duck.release !== undefined ? { release: c.duck.release } : {}), ...(c.duck.track ? { track: true } : {}) } } : {}),
        ...(c.type === "audio" && c.crossfade ? { crossfade: c.crossfade } : {}),
        ...soundFxSummary(c),
        ...("pitch" in c && c.pitch ? { pitch: c.pitch } : {}),
        ...("voice" in c && c.voice ? { voice: c.voice } : {}),
        ...("mono" in c && c.mono ? { mono: true } : {}),
        ...("fadeInCurve" in c && c.fadeInCurve ? { fade_in_curve: c.fadeInCurve } : {}),
        ...("fadeOutCurve" in c && c.fadeOutCurve ? { fade_out_curve: c.fadeOutCurve } : {}),
        ...("crossfadeCurve" in c && c.crossfadeCurve ? { crossfade_curve: c.crossfadeCurve } : {}),
        ...(c.type === "video" && c.frameBlend ? { frame_blend: c.frameBlend } : {}),
        ...(c.type === "video" && c.punch ? { punch_in: c.punch.scale } : {}),
        ...(c.type === "video" && c.lens ? { lens: c.lens } : {}),
        ...(c.type === "video" && c.denoise ? { noise_reduction: c.denoise.amount } : {}),
        ...(c.type === "video" && c.deflicker ? { deflicker: true } : {}),
        ...("blend" in c && c.blend !== "normal" ? { blend: c.blend } : {}),
        ...((c.type === "video" || c.type === "image") && c.chromaKey?.enabled ? { chroma_key: c.chromaKey.color } : {}),
        ...((c.type === "video" || c.type === "image") && c.lumaKey?.enabled ? { luma_key: { threshold: c.lumaKey.threshold, softness: c.lumaKey.softness, ...(c.lumaKey.invert ? { invert: true } : {}) } } : {}),
        ...((c.type === "video" || c.type === "image") && c.canvas ? { canvas_fill: c.canvas.type } : {}),
        ...graphicsSummary(c),
        ...anchorSummary(p, c),
        ...(c.type === "text" && c.style.case ? { case: c.style.case } : {}),
        ...(c.type === "text" && (c.style.weight !== undefined || !c.style.bold) ? { weight: c.style.weight ?? 400 } : {}),
        ...(c.type === "text" ? { size: c.style.size, color: c.style.color, ...(c.style.background ? { box: c.style.background.color } : {}), ...(c.style.stroke?.width ? { outline: c.style.stroke.width } : {}), ...(c.style.shadow ? { shadow: c.style.shadow.blur } : {}), ...typeSummary(c.style) } : {}),
        ...("transform" in c ? placement(c.transform) : {}),
        ...("opacity" in c && c.opacity !== 1 ? { opacity: +c.opacity.toFixed(3) } : {}),
        ...("filter" in c && c.filter ? { filter: c.filter.type, ...(c.filter.intensity !== 1 ? { filter_intensity: c.filter.intensity } : {}) } : {}),
        ...animSummary(c),
        ...keySummary(c, s),
      })),
    };
  }
}

/** A speed curve for describeProject: its preset's name (or custom) and its
 * points as [t, speed], t from 0 (the clip's start) to 1 (its end) as
 * set_speed_curve takes them, so a custom ramp can be checked (ADR-095).
 * The curve as it plays over the clip: a trimmed clip keeps its points
 * where they were (ADR-027), so after a trim they could end at 0.983 or
 * run past 1; the window pins t 0 and 1 at the speeds playing there
 * (ADR-102). */
function speedCurveSummary(c: Clip): { speed_curve?: string; speed_points?: number[][] } {
  if (!("speedCurve" in c) || !c.speedCurve) return {};
  const r = (v: number) => +v.toFixed(3);
  return { speed_curve: c.speedCurve.preset ?? "custom", speed_points: normalizeWindow(c.speedCurve.points, c.duration).map((pt) => [r(pt.t), r(pt.speed)]) };
}

/** A title's type where it departs from the default look, named as
 * add_text's style takes it (size, color, weight, case, box, outline and
 * shadow are told apart already): what the Codex film test could not check
 * (ADR-095). */
function typeSummary(st: TextStyle): { style?: Record<string, unknown> } {
  const d = DEFAULT_TEXT_STYLE;
  const out = {
    ...(st.font !== d.font ? { font: st.font } : {}),
    ...(st.italic ? { italic: true } : {}),
    ...(st.underline ? { underline: true } : {}),
    ...(st.align !== d.align ? { align: st.align } : {}),
    ...(st.maxWidth !== d.maxWidth ? { maxWidth: +st.maxWidth.toFixed(4) } : {}),
    ...(st.letterSpacing ? { letterSpacing: st.letterSpacing } : {}),
    ...(st.lineHeight !== d.lineHeight ? { lineHeight: st.lineHeight } : {}),
    ...(st.stroke2 ? { stroke2: st.stroke2 } : {}),
    ...(st.gradient ? { gradient: st.gradient } : {}),
    ...(st.glow ? { glow: st.glow } : {}),
    ...(st.accent ? { accent: st.accent } : {}),
    ...(st.highlight ? { highlight: st.highlight } : {}),
    ...(st.highlightStyle ? { highlightStyle: st.highlightStyle } : {}),
    ...(st.pill ? { pill: st.pill } : {}),
    ...(st.vertical ? { vertical: st.vertical } : {}),
    ...(st.bend ? { bend: st.bend } : {}),
  };
  return Object.keys(out).length ? { style: out } : {};
}

/** Keys baked a frame or two apart, four or more in a row: a glide or a
 * pan followed key by key (a callout pinned to a pushed-in shot, ADR-120),
 * which nobody reads or edits one at a time. */
export function bakedKeys(ks: Keyframe[]): boolean {
  for (let i = 1, run = 1; i < ks.length; i++) if ((run = ks[i].f - ks[i - 1].f <= 2 ? run + 1 : 1) >= 4) return true;
  return false;
}

/** A clip's keyframes for describeProject, each path's keys as [at, value]
 * or [at, value, ease] in timeline seconds (ease a preset's name or a
 * bezier), so an edit to a key shows in the change answer. A dense path
 * (tracking, ducking) or a baked one (bakedKeys: a callout's glides were
 * 30 keys each, about 6 KB an add_callout, ADR-124) is summed up instead. */
function keySummary(c: Clip, s: (frames: number) => number) {
  const paths = Object.entries(c.keyframes ?? {}).filter(([, k]) => k.length);
  if (!paths.length) return {};
  const r = (v: number) => +v.toFixed(4);
  const key = (k: Keyframe) => {
    const e = k.ease && k.ease !== "linear" ? (presetOf(k.ease)?.id ?? k.ease) : undefined;
    return e === undefined ? [s(c.start + k.f), r(k.v)] : [s(c.start + k.f), r(k.v), e];
  };
  const MAX = 24;
  return {
    keyframes: Object.fromEntries(
      paths.map(([path, ks]) => [maskNumbered(c, path), ks.length <= MAX && !bakedKeys(ks) ? ks.map(key) : { count: ks.length, first: key(ks[0]), last: key(ks.at(-1)!), range: [r(Math.min(...ks.map((k) => k.v))), r(Math.max(...ks.map((k) => k.v)))] }]),
    ),
  };
}

/** A later mask's path by its number, as the commands take it (mask.2.x). */
const maskNumbered = (c: Clip, path: string) => (path.startsWith("moreMasks.") ? `mask.${masksOf(c).findIndex((_, i) => path.startsWith(`${maskPath(c, i)}.`)) + 1}.${path.split(".")[2]}` : path);

/** A clip's animations by slot, for describeProject: pictures carry no
 * animIn key until one is set, so this reads all three slots on any clip. */
function animSummary(c: Clip) {
  const { animIn, animOut, animLoop } = c as { animIn?: { type: string }; animOut?: { type: string }; animLoop?: { type: string } };
  return animIn || animOut || animLoop ? { animation: { ...(animIn ? { in: animIn.type } : {}), ...(animOut ? { out: animOut.type } : {}), ...(animLoop ? { loop: animLoop.type } : {}) } } : {};
}

/** Where a picture sits, when not centered at its fitted size, for
 * describeProject: the values at rest (keyframed paths say so apart). */
function placement(t: Transform) {
  const r = (v: number) => +v.toFixed(4);
  const out = {
    ...(t.x ? { x: r(t.x) } : {}),
    ...(t.y ? { y: r(t.y) } : {}),
    ...(t.scale !== 1 ? { scale: r(t.scale) } : {}),
    ...(t.scaleY !== undefined ? { scale_y: r(t.scaleY) } : {}),
    ...(t.rotation ? { rotation: r(t.rotation) } : {}),
    ...(t.rotateX ? { rotate_x: r(t.rotateX) } : {}),
    ...(t.rotateY ? { rotate_y: r(t.rotateY) } : {}),
    ...(t.perspective ? { perspective: r(t.perspective) } : {}),
  };
  return Object.keys(out).length ? { transform: out } : {};
}

/** Masks on pictures and adjustments share the command's inspectable shape. */
function maskSummary(c: Clip) {
  const r = (v: number) => +v.toFixed(4);
  const one = (m: Mask) => ({ shape: m.shape, x: r(m.x), y: r(m.y), width: r(m.width), height: r(m.height),
    ...(m.rotation ? { rotation: r(m.rotation) } : {}), ...(m.feather ? { feather: r(m.feather) } : {}),
    ...(m.radius ? { radius: r(m.radius) } : {}), ...(m.invert ? { invert: true } : {}),
    ...(m.opacity !== undefined && m.opacity !== 1 ? { opacity: r(m.opacity) } : {}), ...(m.mode ? { mode: m.mode } : {}),
    ...(m.shape === "path" ? { points: m.points ?? [], closed: m.closed !== false } : {}),
  });
  const [first, ...more] = masksOf(c);
  return { ...(first ? { mask: one(first) } : {}), ...(more.length ? { more_masks: more.map((m, i) => ({ mask: i + 2, ...one(m) })) } : {}) };
}

/** An audio visualizer in the words its command takes. */
function visualizerSummary({ source: s, shows, ...rest }: SoundGraphic) {
  return { ...rest, shows: shows ?? "spectrum", sound_from: !s ? "mix" : "trackId" in s ? s.trackId : s.assetId };
}

/** Shapes, mattes, motion blur, edges and wiggles, for describeProject
 * (ADR-056 to ADR-059, ADR-062): what an agent needs to check its graphics. */
function graphicsSummary(c: Clip) {
  if (c.type === "audio") return {};
  if (c.type === "adjustment") return maskSummary(c);
  const r = (v: number) => +v.toFixed(4);
  const s = c.type === "color" ? c.shape : undefined;
  return {
    ...(c.type === "color" ? { color: c.color } : {}),
    ...(s
      ? {
          shape: {
            kind: s.kind === "rectangle" && s.radius ? "rounded_rectangle" : s.kind,
            width: r(s.width),
            ...(s.kind !== "line" ? { height: r(s.height) } : {}),
            ...(s.radius ? { radius: s.radius } : {}),
            ...(s.fill === false ? { fill: false } : {}),
            ...(s.gradient ? { gradient: s.gradient } : {}),
            ...(s.stroke ? { stroke: s.stroke } : {}),
            ...(s.draw !== undefined ? { draw: s.draw } : {}),
            ...(s.feather ? { feather: s.feather } : {}),
            ...(s.sound ? { visualizer: visualizerSummary(s.sound) } : {}),
          },
        }
      : {}),
    // The same fields set_mask/set_crop accept, so agents can inspect them.
    ...maskSummary(c),
    ...("crop" in c && c.crop && c.crop.left + c.crop.right + c.crop.top + c.crop.bottom + (c.crop.feather ?? 0) > 0 ? { crop: { left: r(c.crop.left), top: r(c.crop.top), right: r(c.crop.right), bottom: r(c.crop.bottom), ...(c.crop.feather ? { feather: r(c.crop.feather) } : {}) } } : {}),
    ...(c.trackMatte ? { track_matte: { mode: c.trackMatte.mode, matte: c.trackMatte.clipId ?? "above" } } : {}),
    ...(c.motionBlur ? { motion_blur: { shutter_angle: c.motionBlur.shutter } } : {}),
    ...(c.edge ? { edge: c.edge } : {}),
    ...(c.shadow ? { shadow: c.shadow } : {}),
    ...(c.border ? { border: c.border } : {}),
    ...(c.wiggle ? { wiggle: Object.fromEntries(Object.entries(c.wiggle).map(([k, w]) => [k, { frequency: w.frequency, amplitude: r(w.amplitude), ...(w.strength !== undefined ? { strength: w.strength } : {}), seed: w.seed }])) } : {}),
  };
}

/** Which grade parts a clip uses, for describeProject. */
function gradeSummary(a: Graded) {
  const parts = (["hsl", "curves", "wheels"] as const).filter((k) => a[k]);
  // The Basic sliders that are not at zero (exposure, temperature...).
  const basic = Object.fromEntries(Object.entries(a).filter(([, v]) => typeof v === "number" && v !== 0));
  return {
    ...(Object.keys(basic).length ? { adjust: basic } : {}),
    ...(parts.length ? { grade: parts } : {}),
    ...(a.lut ? { lut: { id: a.lut.id, intensity: a.lut.intensity } } : {}),
    ...(a.colorize ? { colorize: a.colorize } : {}),
  };
}

/** Frame <-> second helpers re-exported for automation callers. */
export const toFrame = (p: Project, seconds: number) => frameAt(seconds, p.fps);

/** The look CapCut's auto captions start with: bold white, black outline,
 * low on the frame, narrower than titles so lines wrap early. */
export const CAPTION_STYLE: Partial<TextStyle> = { size: 64, bold: true, color: "#ffffff", stroke: { color: "#000000", width: 6 }, maxWidth: 0.84, lineHeight: 1.15 };

/** Place captions on one Captions track (created on top if needed). */
export function addCaptions(p: Project, caps: Caption[], style: Partial<TextStyle> = {}, given?: number, replace = false): Project {
  const y = given ?? captionY(p, 0.36);
  if (replace) {
    p = { ...p, tracks: p.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => !(c.type === "text" && c.caption)) })) };
    p = ops.pruneEmptyTracks(p);
  }
  let track = p.tracks.find((t) => t.kind === "video" && t.clips.length > 0 && t.clips.every((c) => c.type === "text" && c.caption));
  if (!track) {
    track = createTrack("video", "Captions");
    p = ops.addTrack(p, track, 0);
  }
  let lastEnd = 0;
  for (const cap of [...caps].sort((a, b) => a.start - b.start)) {
    const start = Math.max(secondsToFrames(cap.start, p.fps), lastEnd);
    const end = Math.max(start + 1, secondsToFrames(cap.end, p.fps));
    lastEnd = end;
    // In a branded project captions are set in the brand's body font, so an
    // ad with a display face and a text face stays at two families (ADR-150).
    const fit = captionFit(p, { ...captionSized(p, CAPTION_STYLE), ...(p.brand ? { font: p.brand.fonts.body } : {}), ...style } as TextStyle, 0);
    const text = createTextClip(cap.text, start, end - start, fit.style);
    const clip: Clip = {
      ...text,
      caption: true,
      transform: { ...text.transform, x: fit.x, y },
      ...(cap.words?.length ? { wordTimes: cap.words.map((s) => Math.max(0, secondsToFrames(s, p.fps) - start)) } : {}),
    };
    p = ops.addClip(p, track.id, clip);
  }
  return p;
}

// ---- sound design helpers (ADR-060) --------------------------------------------------

/** Apply `fn` to each of a sound-design command's clips, refusing clips
 * without sound of their own (compound clips mix many; edit inside). */
function fxEdit(p: Project, a: Record<string, unknown>, what: string, fn: (c: Clip) => Clip): Project {
  const ids = a.clip_ids as Id[];
  ids.forEach((id) => {
    const { track } = clipOrThrow(p, id);
    if (track.locked) throw new CommandError(`track ${track.name} is locked`);
  });
  return ids.reduce(
    (q, id) =>
      ops.updateClip(q, id, (c) => {
        if (c.type === "compound") throw new CommandError(`compound clips take no ${what} yet: put it on the clips inside (edit_compound)`);
        if (c.type !== "video" && c.type !== "audio") throw new CommandError(`a ${what} needs a video or audio clip; ${id} is a ${c.type} clip`);
        return fn(c);
      }),
    p,
  );
}

/** A clip without the keyframes of `paths`. */
function withoutKeys(c: Clip, paths: string[]): Clip {
  if (!c.keyframes || !paths.some((k) => k in c.keyframes!)) return c;
  const keys = { ...c.keyframes };
  for (const k of paths) delete keys[k];
  const out = { ...c, keyframes: keys };
  if (!Object.keys(keys).length) delete (out as Partial<Clip>).keyframes;
  return out;
}

/** Lens correction or noise reduction set on video clips, or taken off. */
function setRepair<K extends "lens" | "denoise">(p: Project, a: Record<string, unknown>, part: K, make: (now: VideoClip[K]) => NonNullable<VideoClip[K]>): Project {
  const path = `${part}.amount`;
  return (a.clip_ids as Id[]).reduce((q, id) => {
    const { clip } = clipOrThrow(q, id);
    if (clip.type !== "video") throw new CommandError(`${clip.type} clips have no camera's picture to repair: this is for video clips`);
    if (a.off === true) return ops.updateClip(q, clip.id, (c) => { const { [part]: _, ...rest } = withoutKeys(c, [path]) as VideoClip; return rest as VideoClip; });
    if (a.amount !== undefined) keyedElsewhere(clip, path);
    return ops.updateClip(q, clip.id, (c) => ({ ...c, [part]: make((c as VideoClip)[part]) }) as VideoClip);
  }, p);
}

/** A clip without one sound-design effect and its keyframes. */
function withoutFx(c: Clip, key: FxKey, paths: string[] = []): Clip {
  const out = withoutKeys({ ...c }, paths) as Clip & Record<string, unknown>;
  delete out[key];
  return out;
}

/** Lifecycle operations use the app host; their schemas live beside edits. */
export const PROJECT_FILE_COMMANDS = [
  { name: "import_timeline", description: "Import an OpenTimelineIO (.otio) or FCPXML (.fcpxml/.xml) timeline as a new project, preserving the open project. Desktop resolves media paths beside the timeline; missing media stays as relinkable placeholders. Answers what was imported and warnings for unsupported items. The web picker accepts a file and resolves HTTP(S) media URLs only.", input: S.obj({ file: S.str("Absolute desktop path to the timeline file; omit to choose a file in the desktop or web picker") }) },
  { name: "export_timeline", description: "Save the timeline as OpenTimelineIO, FCPXML 1.10 or CMX 3600 EDL through the platform save path. Desktop writes into folder (or its usual exports folder), with numbered names when taken. Web uses a save dialog or download. EDL writes the main video track plus one file per audio track. Answers file paths and format limitations; does not copy media, so faces hidden with hide_faces are bare in what it points at.", input: S.obj({ format: S.str("Timeline interchange format", { enum: ["otio", "fcpxml", "edl"] }), folder: S.str("Absolute destination folder, created if missing (desktop only); omit for the usual exports folder") }, ["format"]) },
  { name: "export_lut", description: "Save one clip's color as a 33 point .cube LUT file, for other clips, other projects or another editor. It holds the look, the sliders, the clip's own LUT, curves, wheels, HSL and colorize of a visual or adjustment clip. A LUT knows only a pixel's color, so vignette, grain, sharpen, masks and effects are left out; the answer names those this clip has (left_out). An animated color is taken at one moment. Desktop writes into folder (or its usual exports folder), with a numbered name when taken. import_media brings the file into a project; set_color lut applies it.", input: S.obj({ clip_id: S.str("Visual or adjustment clip id"), at: S.num("Timeline seconds inside the clip, for an animated color; default the playhead, or the clip's start when it is elsewhere", { minimum: 0 }), name: S.str("File name without .cube; default from the media's name"), folder: S.str("Absolute destination folder, created if missing (desktop only)") }, ["clip_id"]) },
  { name: "collect_project", description: "Copy the project JSON and its local media (proxies, LUTs, cutouts and imported fonts too) into a new folder named after the project (numbered when the name is taken), so it opens on another computer; nothing existing is overwritten. folder (an absolute path, created if missing) is where that new folder goes; without it the native dialog asks. Desktop only (the web downloads the JSON from File > Collect files). Videos and pictures are copied as they are, bare of what hide_faces covers. Answers the collected project.json's path.", input: S.obj({ folder: S.str("Absolute folder the collected project's new folder goes in, created if missing (desktop only); default: ask in the native dialog") }) },
  { name: "open_project_file", description: "Open a project JSON as a new project identity. Desktop resolves relative media beside the file; missing media can be relinked. Omit path to use the picker. Answers a summary (name, canvas, fps, duration, counts); describe_project has the timeline.", input: S.obj({ path: S.str("Absolute desktop path to a project JSON file; omit for the native or browser picker") }) },
];

function fadeCurveSchema() {
  return S.str("Fade shape: linear (steady amplitude), equalPower (sine, steady combined power), logarithmic (fast rise), exponential (slow rise), sCurve (smooth at both ends). Omitted keeps today's shape: linear fades, equalPower crossfades.", { enum: Object.keys(FADE_CURVES) });
}
