import { createJobRegistry, followJob, type JobContext, type JobRegistry } from "./jobs";
import type { CreateClipsRequest, ExportProjectsRequest } from "./clipProjects";
import { STREAM_REGION_SCHEMA } from "./commands";
// The Model Context Protocol, transport-agnostic: JSON-RPC 2.0 messages in,
// responses out. Tools are the command registry (ADR-006) plus app-level
// tools (import, undo, seek, a frame as an image); resources are the
// project. A desktop HTTP server, a stdio bridge or the web build's
// window API all hand messages to handleMcp, so agents see one surface
// however they connect (ADR-008).

import { autoEditTools } from "./autoEditTools";
import { CAPTION_LOOKS } from "./captionLooks";
import { SFX } from "./sfx";
import { AMBIENCE, AMBIENCE_IDS, BED_MAX_SECONDS } from "./ambience";
import { DEFAULT_VOICE, VOICES } from "./tts";
import { CHOSEN_MAX_SPS, PACE_BANDS, READ_AS, readBand } from "./voicePace";
import { STYLE_IDS, STYLES } from "./music/styles";
import { MODE_IDS } from "./music/theory";
import { cueAnswer, MUSIC_MARKER_KINDS, planMusicAnswer } from "./music/cues";
import { coerceNumbers, COMMAND_INDEX, COMMANDS, PLAIN_COMMANDS, PROJECT_FILE_COMMANDS, TEXT_STYLE_SCHEMA, validate, type JsonSchema } from "./commands";
import { annotations, CORE_TOOLS, DESIGN, fullCatalog, helpText, HELP_TOPICS, PLAYBOOKS, OPENINGS, PROMPTS, promptMessages, TOOL_GROUPS, UNLISTED } from "./mcpGuide";
import { appRoutes, inFull, type Route } from "./mergedTools";
import { filterDescription, type DescribeFilter } from "./describeFilter";
import { musicSummary } from "./musicSummary";
import type { MappedMusic } from "./analysis/musicMap";
import { PROGRAM_KINDS, SPEC_IDS } from "./analysis/delivery";
import { LINE_CEILING_LU } from "./analysis/balance";
import { DUCK_MIN_GAP, DUCK_RELEASE } from "./analysis/duck";
import { findClips, type FindClipsOptions } from "./timelineIndex";
import { sentencesOf } from "./transcript";
import type { Project } from "./project/types";
import { didYouMean } from "./didYouMean";
import { backupDiffers, type Backup } from "./backups";
import { FOLDER_ASK } from "./folderImport";
import { expandVersions, VERSION_CAPTIONS, VERSION_FITS, VERSION_PUSHES, VERSION_RATIOS, type VersionCaptions, type VersionFit, type VersionOverride, type VersionPushes, type VersionRatio, type VersionSpec } from "./versions";
import { REFRAMES, type Focus, type Reframe } from "./reframe";
import { appAnswer, groupFindings, markerMoves, oneDuck, quietAnswer, reviewSummary, shareClips, shiftedTogether, wholeClips } from "./answerSize";

const BEFORE_SCHEMA = {
  before: { type: "boolean", description: "Bypass the look for an ungraded comparison, without editing the project (default false)" },
  before_clip_ids: { type: "array", items: { type: "string" }, description: "Clip IDs whose look to bypass when before is true; default all visible clips, including adjustment layers" },
} as const;
const appJson = (value: unknown) => json(appAnswer(value));

/** The middle of every shot on the main track, in seconds: at most `max`,
 * spread evenly over the cut when there are more (preview_frames). */
export function shotTimes(d: { tracks: { main?: boolean; clips: { start: number; end: number }[] }[] }, max = 24): number[] {
  const mids = (d.tracks.find((t) => t.main)?.clips ?? []).map((c) => +((c.start + c.end) / 2).toFixed(3));
  if (mids.length <= max) return mids;
  return Array.from({ length: max }, (_, i) => mids[Math.round((i * (mids.length - 1)) / (max - 1))]);
}

export const MCP_PROTOCOL_VERSION = "2025-06-18";

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id: string | number | null;
  result?: unknown;
  error?: { code: number; message: string; data?: unknown };
}

/** An edit asked for while a style or a short is being made. */
export const stillAtWork = (label: string) => `"${label}" is still at work and nothing was changed: an edit now would end up inside it. Wait for it (job_status with wait) or stop it (job_status with its job_id and cancel true), then call again.`;

/** What the handler needs from the running app. */
export interface McpHost {
  name: string;
  version: string;
  jobs?: JobRegistry;
  jobScope?(): { project: string; signal: AbortSignal };
  runJob?<T>(context: JobContext, work: () => Promise<T>): Promise<T>;
  /** The style or short being made, which owns the timeline until it ends. */
  busy?(): string | undefined;
  shotLog?(name: string, args: Record<string, unknown>): Promise<unknown>;
  createClips?(request: CreateClipsRequest): Promise<unknown>;
  /** make_short, build_video and apply_edit_style (ADR-158). opening: only
   * check the request and open the new project it works in. */
  autoEdit?(tool: "make_short" | "build_video" | "apply_edit_style", args: Record<string, unknown>, opening?: boolean): Promise<unknown>;
  exportProjects?(request: ExportProjectsRequest): Promise<unknown>;
  /** False where export_video and export_versions cannot write files (the
   * browser build), so the instructions say so before a model plans on it. */
  canExport?(): boolean;
  /** Run a registry command as an undoable edit; returns the new summary. */
  exec(name: string, args: unknown): unknown | Promise<unknown>;
  describe(): unknown;
  projectJson(): unknown;
  catalog(): unknown;
  /** One entry per file, in order: the asset, a LUT ({lut_id}), or
   * {src, name, error}; empty when the project closed meanwhile. */
  createProxies?(assetIds: string[], size: "half" | "quarter" | "720p"): Promise<unknown>;
  deleteProxies?(assetIds: string[]): Promise<unknown>;
  importMedia(files: { src: string; name?: string }[]): Promise<unknown>;
  /** Every file in a folder and below it (desktop). large: over FOLDER_ASK
   * files are wanted too. */
  importFolder?(path: string, large: boolean): Promise<unknown>;
  undo(): unknown;
  redo(): unknown;
  seek(seconds: number): unknown;
  /** PNG of the frame at `seconds`, base64 without the data: prefix. */
  frame(seconds: number, maxWidth: number, before?: boolean, beforeClipIds?: string[]): Promise<string>;
  /** One JPEG of several frames in a grid, each stamped with its time
   * (photographs: as PNG a sheet ran to megabytes, ADR-073). */
  sheet(times: number[], tileWidth: number, columns: number, before?: boolean, beforeClipIds?: string[]): Promise<string>;
  /** The same, of an imported video's own frames at source seconds. */
  mediaSheet(assetId: string, times: number[], tileWidth: number, columns: number, grid?: boolean): Promise<string>;
  /** preview_media shots: one tile for each shot of an imported video (its
   * cuts found on this computer), and the shots in source seconds. */
  mediaShots?(assetId: string, options: { from?: number; to?: number; tileWidth: number; columns: number }): Promise<{ image: string; shots: unknown; total: number; more_from?: number; picture?: { x: number; y: number; w: number; h: number }; even_speeds?: number[] }>;
  /** The same, of a file that is not imported (an exported video): its
   * frames at `times`, or `count` spread over it, and what it is. */
  fileSheet?(src: string, times: number[] | undefined, count: number, tileWidth: number, columns: number): Promise<{ image: string; file: unknown }>;
  /** A stretch of the sound rendered as export renders it (preview_audio):
   * an audio file (base64; absent when audio is false) and its measurements. */
  audition(options: { start: number; end?: number; solo?: string; loudness?: number; audio?: boolean; format?: "mp3" | "m4a" | "wav" }): Promise<{ data?: string; mimeType?: string; summary: unknown }>;
  /** The design check (lib/designCheck.ts) of the open project; the app
   * renders the picture behind every title at a few moments and decodes
   * each music clip's last seconds first, so it may take a moment. */
  checkProject(kind: string): unknown | Promise<unknown>;
  /** Export without a dialog (desktop); resolves when the file is done. */
  exportVideo(options: Record<string, unknown>): Promise<unknown>;
  /** The last export_video: running (with progress), done or failed. */
  exportStatus(): unknown;
  /** export_frame: one frame written as a picture file, no dialog (desktop). */
  exportFrame?(options: { at: number; name?: string; format?: "png" | "jpg"; resolution?: string; folder?: string; replace?: boolean }): Promise<unknown>;
  /** export_versions: one file per version, the project left as it is. */
  exportVersions(options: VersionsRequest): Promise<unknown>;
  /** One JPEG (base64) of every version at a few moments, nothing
   * exported, and where each version's framing cuts a shot's subject. */
  versionsSheet(options: VersionsRequest & { at?: number[]; times?: number[]; tileWidth?: number }): Promise<{ image: string; subjects?: unknown; titles?: unknown; overlaps?: unknown; callouts?: unknown; options?: unknown; coverage?: unknown; text_overlaps?: unknown; upscaling?: unknown }>;
  /** Each version saved as a project of its own, nothing exported. */
  saveVersions(options: VersionsRequest): Promise<unknown>;
  /** Speak a script's lines and place them with captions (add_voiceover). */
  voiceover(lines: Record<string, unknown>[], options: Record<string, unknown>): Promise<unknown>;
  /** Run a local AI tool (src/state/ai.ts) by its automation name. */
  ai(tool: AiTool, target: string | string[], options: Record<string, unknown>): Promise<unknown>;
  /** The saved projects, as the home screen lists them; `open` marks the
   * one in the editor. */
  listProjects(): Promise<SavedProject[]>;
  /** Save the open project and open this one; resolves to its description. */
  openProject(id: string): Promise<unknown>;
  /** Save the open project and start an empty one; resolves to its description. */
  newProject(name?: string): Promise<unknown>;
  /** Save the open project as a copy (sharing its media), opening it or not. */
  saveCopy(name: string, open: boolean): Promise<unknown>;
  /** A project as it is now, and its earlier versions, newest first (ADR-172). */
  listBackups(id: string): Promise<{ now: { duration: number; clips?: number }; versions: Backup[] }>;
  /** Put one in place of what the project is now, which is kept first.
   * copy: the project's own file was damaged, so it opened as a copy. */
  restoreBackup(id: string, at: number): Promise<{ copy: boolean }>;
}

export interface SavedProject {
  id: string;
  name: string;
  updatedAt: number;
  /** Seconds. */
  duration: number;
  width: number;
  height: number;
  open?: boolean;
}

/** A project by id, or by name (any case; the most recently edited of
 * several with that name), for open_project. */
export function findProject(all: SavedProject[], key: string): SavedProject {
  const recent = [...all].sort((a, b) => b.updatedAt - a.updatedAt);
  const hit = recent.find((p) => p.id === key) ?? recent.find((p) => p.name.toLowerCase() === key.trim().toLowerCase());
  if (hit) return hit;
  const names = recent.slice(0, 10).map((p) => `"${p.name}"`).join(", ");
  throw new Error(`No project "${key}". ${names ? `Recent: ${names}.` : "There are no saved projects."} open_project with nothing given lists them all with ids.`);
}

/** The project a tool means: the one named, else the open one. */
async function projectOr(h: McpHost, key: unknown): Promise<SavedProject> {
  const all = await h.listProjects();
  if (key !== undefined) return findProject(all, String(key));
  const open = all.find((p) => p.open);
  if (!open) throw new Error("No project is open: give project, an id or a name (open_project with nothing given lists them).");
  return open;
}

export type AiTool ="findHighlights" | "autoCaptions" | "generateMusic" | "removeSilences" | "removeFillers" | "clipTranscript" | "findSpeech" | "splitScenes" | "markBeats" | "normalizeLoudness" | "duckUnderSpeech" | "reduceNoise" | "stabilizeClip" | "deflickerClip" | "hideFaces" | "removeBackground" | "textToSpeech" | "autoAdjustClip" | "matchColor" | "trackMotion" | "syncAudio" | "reframeClip" | "layoutOnSubjects" | "addSoundEffects" | "addAmbience" | "analyzeMusic" | "loudnessReport" | "textBehindSubject" | "retakeVoiceover" | "reviewVoiceover";

/** What export_versions hands the host: the versions spelled out, and the
 * export settings they share. */
export interface VersionsRequest {
  versions: VersionSpec[];
  keepEnd?: number;
  format?: string;
  resolution?: string;
  quality?: string;
  loudness?: number;
  /** Desktop: the absolute folder to write into instead of the Videos folder. */
  folder?: string;
  /** Replace a file of the same name in folder (ADR-125). */
  replace?: boolean;
}

type Desc = Record<string, unknown> & { tracks?: ({ id: string; clips: { id: string }[] } & Record<string, unknown>)[]; assets?: { id: string }[] };
type CompoundDesc = Desc & { id: string; name: string; duration: number; tracks: { clips: unknown[] }[] };

/** A nested timeline in a few words: what an edit answers about a compound
 * it touched, instead of its whole timeline (describe_project has that). */
const compoundSummary = (k: CompoundDesc) => ({ id: k.id, name: k.name, duration: k.duration, clips: k.tracks.reduce((n, t) => n + t.clips.length, 0) });

const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);

/** Markers past this many in one answer are summed up: a song's beats
 * moving with its clip are hundreds (a 3-minute song at 128 BPM, 384). */
const MANY_MARKERS = 24;

/** A long list of markers in a few words: how many, by label, and the
 * first and last; describe_project has every one. */
function markerSummary(items: unknown[]): unknown {
  const list = items as { label?: string; at?: number }[];
  if (list.length <= MANY_MARKERS) return list;
  const by: Record<string, number> = {};
  for (const m of list) by[m.label || "(no label)"] = (by[m.label || "(no label)"] ?? 0) + 1;
  const at = list.map((m) => m.at ?? 0).sort((a, b) => a - b);
  return { count: list.length, by_label: by, from: at[0], to: at.at(-1), note: "describe_project lists every marker" };
}

/** A pinned clip's glides in an edit's answer: how many keys, from when
 * to when. Its regions are the ones the call gave, and a callout's ring
 * and dim each carried them all (about 1.4 KB a callout of four glides,
 * ADR-124); describe_project lists every key. */
function leanAnchor(c: unknown): unknown {
  const a = (c as { anchor?: { keys?: { at: number }[] } }).anchor;
  if (!Array.isArray(a?.keys) || a.keys.length <= 2) return c;
  return { ...(c as object), anchor: { ...a, keys: { count: a.keys.length, from: a.keys[0].at, to: a.keys.at(-1)!.at } } };
}

/**
 * What an edit changed, from describe_project before and after: clips and
 * tracks added, changed (as they are now) and removed, assets added and
 * removed, and any other part that differs. Agents get this after each
 * edit instead of the whole timeline, which cost thousands of tokens a
 * call while building the RacePulse promo; describe_project still has all.
 */
export function describeChanges(before: unknown, after: unknown): unknown {
  const b = before as Desc, a = after as Desc;
  if (!a?.tracks || !b?.tracks) return after;
  const notes = [...((a.notes as string[] | undefined) ?? []), ...closedGapNotes(b, a)];
  const out: Record<string, unknown> = { duration: a.duration, ...(a.cuts ? { cuts: a.cuts } : {}), ...(a.overwritten ? { overwritten: a.overwritten } : {}), ...(notes.length ? { notes } : {}) };
  const diff = <T extends { id: string }>(was: Map<string, T>, now: Map<string, T>, key: string) => {
    const added = [...now.values()].filter((x) => !was.has(x.id));
    let changed = [...now.values()].filter((x) => was.has(x.id) && !same(was.get(x.id), x));
    const removed = [...was.keys()].filter((id) => !now.has(id));
    // Markers that moved together with their clip are counted (ADR-115).
    if (key === "markers" && changed.length) {
      const m = markerMoves(was as Map<string, { id: string }>, changed);
      changed = m.listed as unknown as T[];
      if (m.moved.length) out.moved_markers = m.moved;
    }
    // What a long list of clips shares is given once (ADR-115), by track
    // when that is shorter (ADR-124).
    const many = (x: unknown[], what: string) => {
      if (key === "markers") return markerSummary(x);
      if (key !== "clips") return x;
      const { [`${what}_clips`]: items, ...shared } = shareClips(x.map(leanAnchor), what);
      Object.assign(out, shared);
      return items;
    };
    if (added.length) out[`added_${key}`] = many(added, "added");
    if (changed.length) out[`changed_${key}`] = many(changed, "changed");
    if (removed.length) out[`removed_${key}`] = key === "markers" && removed.length > MANY_MARKERS ? { count: removed.length } : removed;
  };
  const clips = (d: Desc) => new Map(d.tracks!.flatMap((t) => t.clips.map((c) => [c.id, { ...c, track: t.id }] as const)));
  const tracks = (d: Desc) => new Map(d.tracks!.map(({ clips: _, ...t }) => [t.id, t] as const));
  diff(clips(b), clips(a), "clips");
  if (a.added_by_step && Array.isArray(out.added_clips)) {
    const order = Object.values(a.added_by_step as Record<string, string[]>).flat();
    out.added_clips.sort((x, y) => order.indexOf(x.id) - order.indexOf(y.id));
  }
  diff(tracks(b), tracks(a), "tracks");
  const marks = (d: Desc) => new Map(((d.markers ?? []) as { id: string }[]).map((m) => [m.id, m] as const));
  diff(marks(b), marks(a), "markers");
  const order = (d: Desc) => d.tracks!.map((t) => t.id);
  const kept = (x: Desc, y: Desc) => order(x).filter((id) => order(y).includes(id));
  if (!same(kept(b, a), kept(a, b))) out.track_order = order(a);
  const assets = (d: Desc) => new Map((d.assets ?? []).map((x) => [x.id, x] as const));
  const ba = assets(b), aa = assets(a);
  if ([...aa.keys()].some((id) => !ba.has(id))) out.added_assets = [...aa.values()].filter((x) => !ba.has(x.id));
  if ([...ba.keys()].some((id) => !aa.has(id))) out.removed_assets = [...ba.keys()].filter((id) => !aa.has(id));
  // A renamed file, a song given its grid (set_music_grid).
  const changedA = [...aa.values()].filter((x) => ba.has(x.id) && !same(ba.get(x.id), x));
  if (changedA.length) out.changed_assets = changedA;
  // Compounds: only those that changed, summed up, with what changed inside
  // (an edit_compound's clips). Every compound's whole timeline cost ~3 KB
  // an edit on the launch film's six windows.
  const comps = (d: Desc) => new Map(((d.compounds ?? []) as CompoundDesc[]).map((k) => [k.id, k] as const));
  const bk = comps(b), ak = comps(a);
  const addedK = [...ak.values()].filter((k) => !bk.has(k.id));
  const changedK = [...ak.values()].filter((k) => bk.has(k.id) && !same(bk.get(k.id), k));
  const removedK = [...bk.keys()].filter((id) => !ak.has(id));
  if (addedK.length) out.added_compounds = addedK.map(compoundSummary);
  if (changedK.length)
    out.changed_compounds = changedK.map((k) => {
      const { duration: _d, unchanged: _u, ...inside } = describeChanges(bk.get(k.id), k) as Record<string, unknown>;
      return { ...compoundSummary(k), ...inside };
    });
  if (removedK.length) out.removed_compounds = removedK;
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    if (!["duration", "tracks", "assets", "markers", "compounds"].includes(k) && !same(a[k], b[k])) out[k] = a[k] ?? null;
  }
  return Object.keys(out).length === 1 ? { unchanged: true, duration: a.duration } : out;
}

type ClipDesc = { id: string; start: number; end: number; track: string };

/** Every clip by id, with its track, from a describe_project answer. */
const clipsOf = (d: Desc) => new Map(d.tracks!.flatMap((t) => (t.clips as unknown as ClipDesc[]).map((c) => [c.id, { ...c, track: t.id }] as const)));

const s3 = (v: number) => +v.toFixed(3);

/**
 * One plain sentence for each gap on the main track that closed between
 * two describe_project answers: where it was, how much of it closed, and
 * how many clips moved earlier for it. A gap that closes without being
 * asked for moves every cut after it off its beat (ADR-102).
 */
export function closedGapNotes(before: unknown, after: unknown): string[] {
  const main = (d: Desc) => d.tracks?.find((t) => t.main) as ({ clips: ClipDesc[] } | undefined);
  const b = main(before as Desc), a = main(after as Desc);
  if (!b || !a) return [];
  const gaps = (clips: ClipDesc[]) => {
    const out = new Map<string, { from: number; gap: number }>();
    let end = 0;
    for (const c of [...clips].sort((x, y) => x.start - y.start)) {
      out.set(c.id, { from: end, gap: c.start - end });
      end = Math.max(end, c.end);
    }
    return out;
  };
  const was = gaps(b.clips), now = gaps(a.clips);
  const startWas = new Map(b.clips.map((c) => [c.id, c.start]));
  const startNow = new Map(a.clips.map((c) => [c.id, c.start]));
  const notes: string[] = [];
  for (const [id, g] of was) {
    const n = now.get(id);
    // Closed, and by moving the clip after it (not by a clip grown into it).
    if (g.gap < 0.0005 || !n || g.gap - n.gap < 0.0005 || startWas.get(id)! - startNow.get(id)! < 0.0005) continue;
    const closed = s3(g.gap - n.gap);
    const at = startWas.get(id)!;
    const moved = a.clips.filter((c) => startWas.has(c.id) && startWas.get(c.id)! >= at && startWas.get(c.id)! - c.start > 0.0005).length;
    notes.push(`The main track closed ${n.gap < 0.0005 ? "the" : `${closed} s of the`} ${s3(g.gap)} s gap at ${s3(g.from)} s: ${moved === 1 ? "the clip" : `the ${moved} clips`} after it moved ${closed} s earlier.`);
  }
  return notes;
}

/**
 * An app tool's answer with every clip it moved (a start, end or track
 * that changed) in changed_clips, and a sentence for any gap it closed on
 * the main track. Tools such as add_voiceover or duck_under_speech answer
 * in their own words, and their edits used to move main-track shots with
 * no mention (ADR-102). A tool whose answer is not one JSON object gets a
 * second text part.
 */
export function withMoves(r: ToolResult, before: unknown, after: unknown): ToolResult {
  const b = before as Desc, a = after as Desc;
  if (r.isError || !b?.tracks || !a?.tracks) return r;
  const was = clipsOf(b);
  const moved = [...clipsOf(a).values()].filter((c) => {
    const w = was.get(c.id);
    return w && (w.start !== c.start || w.end !== c.end || w.track !== c.track);
  });
  const gapNotes = closedGapNotes(b, a);
  if (!moved.length && !gapNotes.length) return r;
  const i = r.content.findIndex((c) => c.type === "text");
  let body: Record<string, unknown> | undefined;
  try {
    const parsed = i >= 0 ? JSON.parse((r.content[i] as { text: string }).text) : undefined;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) body = parsed;
  } catch {
    // Not JSON: the moves go in a part of their own.
  }
  const listed = new Set(((body?.changed_clips ?? []) as { id: string }[]).map((c) => c.id));
  // Clips a ripple carried by one amount are counted, not listed (ADR-121).
  const { listed: extra, shifted } = shiftedTogether(moved.filter((c) => !listed.has(c.id)), was);
  const notes = gapNotes.filter((n) => !((body?.notes ?? []) as string[]).includes(n));
  if (!extra.length && !shifted.length && !notes.length) return r;
  // The clips the answer lists, whole again, then shared out with the moved ones.
  const all = extra.length ? shareClips([...wholeClips(body, "changed"), ...extra.map(leanAnchor)], "changed") : {};
  const add = { ...all, ...(shifted.length ? { shifted_clips: shifted } : {}), ...(notes.length ? { notes: [...((body?.notes ?? []) as string[]), ...notes] } : {}) };
  if (!body) return { ...r, content: [...r.content, { type: "text", text: JSON.stringify(add) }] };
  // The list is shared out anew, so its old shared parts go.
  const kept = extra.length ? Object.fromEntries(Object.entries(body).filter(([k]) => !k.startsWith("changed_clips_common"))) : body;
  return { ...r, content: r.content.map((c, j) => (j === i ? { type: "text", text: JSON.stringify({ ...kept, ...add }) } : c)) };
}

/** A project in a few words, for open_project and new_project: the whole
 * timeline was about 20 KB on the launch film, and describe_project has it. */
export function projectSummary(d: unknown): unknown {
  const x = d as Desc & { compounds?: unknown[]; markers?: unknown[] };
  if (!x?.tracks) return d;
  return {
    name: x.name,
    canvas: x.canvas,
    fps: x.fps,
    duration: x.duration,
    counts: { tracks: x.tracks.length, clips: x.tracks.reduce((n, t) => n + t.clips.length, 0), assets: x.assets?.length ?? 0, markers: x.markers?.length ?? 0, compounds: x.compounds?.length ?? 0 },
    // Each track's id, a few bytes each: the film test added a clip to
    // learn the main track's (ADR-115).
    tracks: x.tracks.map(({ id, kind, name, main, role, clips }) => ({ id, kind, name, ...(main ? { main } : {}), ...(role ? { role } : {}), clips: clips.length })),
    note: "describe_project has the timeline: every track and clip with ids, times and settings.",
  };
}

/** Options with the unset ones dropped, so the tool's defaults apply. */
const given = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

/** export_versions' focus: clips framed by hand, each the point of its
 * picture to keep at the frame's center (lib/reframe.ts). */
const FOCUS_SCHEMA: JsonSchema = {
  type: "array",
  description: "Clips framed by hand: [{clip_id, x, y}], the point of the clip's picture (fractions from its top left, as preview_media shows it) to keep at the center of the frame; an axis left out stays on what the version frames by itself (the callouts over it, else the region the master frames, else the subject). Several for one clip, each with at, make a path: each point centered at its time, held until the next, panning to it over the 0.4 s before (a ring gliding through several parts stays in frame; callouts already lead the crop this way without a focus). A focus that cannot apply (a picture-in-picture, a title, a clip the shape does not crop) is named in the answer's options with why. On the call, for every version that does not say",
  items: {
    type: "object",
    properties: { clip_id: { type: "string", description: "A video or picture clip that fills the master's frame, or spans it edge to edge with bands" }, x: { type: "number", minimum: 0, maximum: 1, description: "Across its picture, 0 left to 1 right" }, y: { type: "number", minimum: 0, maximum: 1, description: "Down its picture, 0 top to 1 bottom" }, at: { type: "number", minimum: 0, description: "Timeline seconds of the master this point is centered at, for a path of several" } },
    required: ["clip_id"],
    additionalProperties: false,
  },
};

/** export_versions' pushes: what a version does with a shot's keyed push
 * (lib/versions.ts easePush, ADR-116). */
const PUSHES_SCHEMA: JsonSchema = {
  type: "string",
  enum: VERSION_PUSHES,
  description:
    "Keyed pushes of full-frame shots and of shots fitted with bands (a zoom keyed by hand or by frame_region): keep (default), relax (half the zoom) or hold (the shot at its widest throughout). A tall master's push-in frames a narrow column; on a wider version the same zoom crops the picture's top and bottom (a rocket's nose), and relax or hold shows them, the frame still around what the master showed; when no shot has a keyed zoom the answer's options says so. On the call, for every version that does not say",
};

/** export_versions' overrides: clips placed by hand in a version, after
 * its automatic adaptation (lib/versions.ts applyOverrides). */
const OVERRIDES_SCHEMA: JsonSchema = {
  type: "array",
  description:
    "Clips placed by hand in this version, after the automatic adaptation (raise a lower third, enlarge a headline, hide a logo): [{clip_id, x, y, scale, hidden}]. Any clip: a title, a picture, a compound clip, or a clip inside a compound by its own id. A clip in a group (an ad element) moves and resizes with its group; hidden is the clip alone. Kept in a saved version project. On the call, for every version that does not say",
  items: {
    type: "object",
    properties: {
      clip_id: { type: "string", description: "The clip, as describe_project names it in the master" },
      x: { type: "number", minimum: -1, maximum: 1, description: "Where it rests across the version's frame: its transform.x, a fraction of the frame from its center (-0.5 left edge .. 0.5 right edge); keyed motion moves with it, and so do the rings and pinned clips pointing into a picture" },
      y: { type: "number", minimum: -1, maximum: 1, description: "Where it rests down the frame: its transform.y (-0.5 top .. 0.5 bottom; on a tall frame a title's box stays above y 0.15, where the apps' captions and buttons begin)" },
      scale: { type: "number", minimum: 0.1, maximum: 10, description: "Times its size as the version adapted it (1.25 a quarter larger: a title's type, any other layer's scale), about its own center" },
      hidden: { type: "boolean", description: "true: off in this version; false: on, though the master hides it" },
    },
    required: ["clip_id"],
    additionalProperties: false,
  },
};

export interface AppTool {
  name: string;
  description: string;
  inputSchema: JsonSchema;
  /** Opens the project the tool works in, before its job is bound to one:
   * opening another project ends every job of the last (make_short). */
  open?(host: McpHost, args: Record<string, unknown>): Promise<void>;
  call(host: McpHost, args: Record<string, unknown>): Promise<ToolResult> | ToolResult;
}

interface ToolResult {
  content: ({ type: "text"; text: string } | { type: "image"; data: string; mimeType: string } | { type: "audio"; data: string; mimeType: string })[];
  isError?: boolean;
}

const json = (v: unknown): ToolResult => ({ content: [{ type: "text", text: JSON.stringify(v) }] });

/** generate_music's parameters (plan_music's are the same less the files). */
function musicSchema(files: boolean): JsonSchema {
  const section = obj(
    {
      name: { type: "string", description: "intro, verse, build, drop (or chorus, climax), breakdown (or bridge), outro, or any name (its energy then decides)" },
      bars: { type: "integer", minimum: 1, maximum: 128, description: "Its length in bars of 4 beats" },
      seconds: { type: "number", minimum: 0.5, description: "Its length in seconds instead, rounded to whole bars" },
      at: { type: "number", minimum: 0, description: "Seconds into the music where it must start (a drop at the edit's climax)" },
      end_at: { type: "number", minimum: 0.5, description: "Seconds into the music where it must end (the outro at the video's end)" },
      energy: { type: "number", minimum: 0, maximum: 1, description: "How full and loud, 0..1 (default by name: drop 1, build 0.65, verse 0.5, breakdown 0.35, intro and outro 0.3)" },
      seed: { type: "integer", minimum: 0, description: "Regenerate only this section's drums, fills and touches with another seed" },
    },
    ["name"],
  );
  const p: Record<string, JsonSchema> = {
    style: { type: "string", enum: STYLE_IDS, description: "launch (product launch: electronic, driving), cinematic (big, swelling), corporate (upbeat corporate), lofi (lo-fi chill), ambient" },
    bpm: { type: "number", minimum: 40, maximum: 220, description: "Tempo; default the style's (launch 120, cinematic 90, corporate 116, lofi 80, ambient 92)" },
    key: { type: "string", description: "The tonic, such as A, F# or Bb; Am or A minor also sets the mode (default the style's)" },
    mode: { type: "string", enum: MODE_IDS, description: "major, minor, dorian, mixolydian, lydian, phrygian or harmonic_minor (default the style's)" },
    length: { type: "number", minimum: 2, maximum: 300, description: "Seconds in all, when no sections are given: the style's form is fitted to it (default 60, at most 300)" },
    sections: { type: "array", items: section, description: "The form, in order; any mix of bars, seconds and fixed times" },
    seed: { type: "integer", minimum: 0, description: "The same seed and arguments give the same music; default a new one, answered" },
    ending: { type: "string", enum: ["ring", "stop"], description: "ring (default): the final chord rings out over the last section; stop: a short final hit, then silence" },
    fx: { type: "boolean", description: "Risers, impacts, reverse cymbals and braams into and on the drops (default true)" },
    max_nudge: { type: "number", minimum: 0, maximum: 0.2, description: "How far the tempo may move to land asked-for times on bar lines, a fraction (default 0.06)" },
    start: { type: "number", minimum: 0, description: "Timeline seconds the music starts at (default 0); the answer's times include it" },
    detail: { type: "string", enum: ["summary", "full"], description: "summary (default): the bars and beats as counts on the even grid (bar n at start + n x bar); full: every bar and beat listed" },
    brightness: { type: "number", minimum: -1, maximum: 1, description: "The master's tilt about 1 kHz: 1 lifts the highs 6 dB from 3 kHz and lowers the lows 3 dB under 300 Hz, -1 the other way (darker, under a busy voice), loudness and true peak held; default the style's (launch 0.4, the rest 0)" },
  };
  if (files) {
    Object.assign(p, {
      loudness: { type: "number", minimum: -30, maximum: -8, description: "Integrated loudness to master to, LUFS (default -14, online video)" },
      stems: { type: "boolean", description: "Also import the drums, bass, harmony and lead stems (default false)" },
      place: { type: "string", enum: ["mix", "stems", "none"], description: "mix (default): the mix on an audio track at start; stems: the four stems on four grouped tracks; none: import only" },
      markers: { type: "array", items: { type: "string", enum: [...MUSIC_MARKER_KINDS] }, description: "Markers to add, as analyze_music names them: beats (Beat), bars (Bar), phrases (Phrase), sections (each by name), drop (Drop)" },
      name: { type: "string", description: "The media's name (default style, tempo, key and seed)" },
    });
  }
  return obj(p, ["style"]);
}

const obj = (properties: Record<string, JsonSchema> = {}, required: string[] = []): JsonSchema => ({ type: "object", properties, ...(required.length ? { required } : {}), additionalProperties: false });

/** Where an agent's export goes instead of the Videos folder (ADR-095). */
const FOLDER: JsonSchema = { type: "string", description: "An absolute folder to write into instead of the Videos folder, created if missing (desktop only; the browser build refuses it rather than ignore it)" };
/** An export that replaces a file of its name in the folder named (ADR-125). */
const REPLACE: JsonSchema = { type: "boolean", description: "true: replace a file of the same name in folder (folder is required) when the export finishes, instead of taking a numbered name; nothing outside folder is touched" };
const REPLACE_NEEDS_FOLDER = "replace needs folder: it replaces a file only in the folder you name (an absolute path).";
const FOLDER_DESKTOP_ONLY = "folder is desktop only: this build (the browser) cannot write into a folder of your choosing. Leave folder out and ask the user to export from the app, or use the desktop app.";

/** A contact sheet's tiles a row: one limit for every preview tool. */
const columns = (dflt: number): JsonSchema => ({ type: "integer", minimum: 1, maximum: 8, description: `Tiles a row, at most 8; default ${dflt}` });

export const CLIP_TEMPLATE_SCHEMA: JsonSchema = { ...obj({
  layout: { type: "string", enum: ["stream", "full", "vertical_fill"], description: "stream (default): facecam over gameplay; full: 16:9; vertical_fill: whole source cropped to 9:16" },
  facecam: STREAM_REGION_SCHEMA,
  gameplay: { ...STREAM_REGION_SCHEMA, description: "Gameplay source region; default full source" },
  split: { type: "number", minimum: 0.1, maximum: 0.9, description: "Facecam share of height; default 0.35" },
  captions: { description: "Default two words at a time in pop look; false disables captions", anyOf: [{ type: "boolean", enum: [false] }, obj({
    words: { type: "integer", minimum: 1, maximum: 3, description: "Words per caption; default 2" },
    look: { type: "string", enum: Object.keys(CAPTION_LOOKS), description: "Caption look; default pop" },
    y: { type: "number", minimum: -0.5, maximum: 0.5, description: "Caption vertical offset from canvas center; default the look's safe position" },
  })] },
  hook: { type: "boolean", description: "Default true: title as a brand headline for the opening 2.5 seconds" },
  credit: { ...obj({ name: { type: "string", description: "Streamer display name" }, handle: { type: "string", description: "Streamer handle" }, platform: { type: "string", enum: ["twitch", "youtube", "kick"], description: "Where to follow the streamer" } }, ["name", "platform"]), description: "When given, a small opening credit for 3 seconds and an appended 2-second Follow end card" },
  loudness: { type: "number", minimum: -40, maximum: -5, description: "Dialog normalization target LUFS; default -14" },
  lead_in: { type: "number", minimum: 0, maximum: 60, description: "Extra source seconds before each moment, clamped to source start; default 0" },
  lead_out: { type: "number", minimum: 0, maximum: 60, description: "Extra source seconds after each moment, clamped to source end; default 0" },
}), description: "Editing template shared by every moment; defaults add framing, captions and a hook. Credit the streamer when publishing." };

/** new_project's canvas, as set_project takes it. */
const canvas = COMMAND_INDEX.get("set_project")!.input.properties!;

/** Tools that touch the outside world or the session, not just the document. */
export const APP_TOOLS: AppTool[] = [
  ...["analyze_footage", "get_shot_log", "find_shots", "suggest_edit_points", "describe_moment"].map((name): AppTool => {
    const target = {
      asset_id: { type: "string", description: "Imported video asset ID; give exactly one asset_id or clip_id" },
      clip_id: { type: "string", description: "Video clip ID; get_shot_log defaults to its source window. Times are source seconds" },
    } satisfies Record<string, JsonSchema>;
    const wait = { type: "number", minimum: 0, maximum: 45, description: "Seconds to wait for a long job (default 45); 0 returns immediately. Follow it with job_status" } satisfies JsonSchema;
    const schemas: Record<string, JsonSchema> = {
      analyze_footage: obj({ ...target, speech: { type: "boolean", description: "Also hear the full video into its per-asset speech transcript (default false), in bounded windows; get_shot_log interleaves the words" }, interval: { type: "number", minimum: 4, maximum: 30, description: "Maximum moment length in source seconds (default 8); refresh to change an existing log's spacing" }, describe: { type: "boolean", description: "Describe frames with the local model (default true); false skips vision inference" }, refresh: { type: "boolean", description: "Discard the saved reading and measure again (default false); otherwise resume undescribed moments" }, wait }),
      get_shot_log: obj({ ...target, from: { type: "number", minimum: 0, description: "Source start seconds; default clip's In or 0" }, to: { type: "number", minimum: 0, description: "Exclusive source end seconds; default clip's Out or duration; past the end reads to the end" }, detail: { type: "string", enum: ["full", "brief"], description: "full: every field of each moment; brief: one line per moment, alike moments in a shot folded (default for windows over 10 minutes)" }, format: { type: "string", enum: ["text", "json"], description: "Screenplay text (default) or structured log JSON" }, speech: { type: "boolean", description: "Include already-heard speech (default true); never starts transcription" } }),
      find_shots: obj({ query: { type: "string", description: "Words in action, description or on-screen text; editing synonyms count half as much; quoted phrases must match" }, asset_id: { type: "string", description: "Search this video asset only; omit for every analyzed video in the project" }, limit: { type: "integer", minimum: 1, maximum: 100, description: "Maximum matches, ranked by weighted word overlap (default 10)" } }, ["query"]),
      suggest_edit_points: obj({ ...target, ranges: { type: "array", maxItems: 100, description: "Chosen ranges in source seconds, in planned edit order; clamped to the source duration; an empty range is refused by number", items: obj({ start: { type: "number", description: "Source In seconds; clamped to 0-duration" }, end: { type: "number", description: "Exclusive source Out seconds; clamped to 0-duration" } }, ["start", "end"]) }, window: { type: "number", minimum: 0, maximum: 30, description: "Search this many seconds around each boundary (default 2)" } }, ["ranges"]),
      describe_moment: obj({ ...target, time: { type: "number", minimum: 0, description: "Source second at the center of the moment" }, span: { type: "number", minimum: 0, maximum: 30, description: "Seconds before and after time for three frames (default 1)" }, question: { type: "string", description: "Optional question for a plain answer; omitted returns the structured moment description" }, wait }, ["time"]),
    };
    const descriptions: Record<string, string> = {
      analyze_footage: "Measure shots, motion, brightness, color and silence, then write a time-coded visual shot log with a local vision model. Everything runs on this computer; the first description downloads about 2.9 GB once. Returns counts, completeness, model, elapsed_seconds and first_use_download_bytes. A retained session job supports progress, cancellation and resume. One analysis per asset; describe false skips vision inference. speech true also hears speech into the per-asset transcript; default false. Two descriptions run concurrently.",
      get_shot_log: "Read the second transcript: time-coded picture action, on-screen text, cuts, sound and already-heard speech, or JSON measures and descriptions. Partial logs state their coverage. Long answers come in pages of about 10,000 tokens (150 moments as JSON) and say the from to continue with; skim a long VOD brief, then read a chosen window in full. Run analyze_footage first; no model inference or hearing is started by reading.",
      find_shots: "Search analyzed footage by what happens or what text appears on screen. Returns asset_id, source start/end, weighted score and matched words. On-screen text and action count most; editing synonyms score half a direct match, matched_words reports matched stems, and quoted phrases must match. Reads local logs without starting analysis.",
      suggest_edit_points: "Suggest the best In and Out plus up to two alternatives near each chosen source range, with measured reasons: shot cuts, silence, completed action and already-heard word/sentence boundaries. Between consecutive ranges, warns of jump cuts, brightness, motion and sound changes, with existing OpenFrame tool calls for joins. Arguments with angle brackets need the placed clip IDs and timeline seconds; verify source handles and preview_frames before cutting.",
      describe_moment: "Inspect three source frames around a time with the local vision model on this computer: ask a question for plain text or omit it for a structured description. Returns asset_id, source time, sampled frames and answer. Returns a retained job only when the describer needs preparation.",
    };
    return { name, description: `${descriptions[name]} Everything runs on this computer. Shot logs need the desktop app; this browser build has no local describer.`, inputSchema: schemas[name], call: async (h, a) => {
      if (!h.shotLog) throw new Error("Shot logs need the desktop app: it runs a local vision model this browser build cannot.");
      const answer = await h.shotLog(name, a);
      return typeof answer === "string" ? { content: [{ type: "text", text: answer }] } : appJson(answer);
    } };
  }),
  {
    name: "find_highlights",
    description: "Rank exciting moments in a long VOD using local audio excitement and speech, picture evidence from an existing shot log, optional chat replay, scene activity and given viewer-clip times. Results are SOURCE seconds, with score 0-1, numeric reasons, signals used and elapsed_seconds. Read-only unless markers is true (one undoable edit). Only candidate windows are transcribed when requested; keywords then refine ranking and quotes. Defaults: count 10, length 15-60 s, lead-in 4 s, lead-out 3 s, minimum peak gap 20 s. Audio uses a surrounding 3-minute median, 3 s short-term and 400 ms momentary BS.1770 loudness; vocal excitement is heuristic, not laughter recognition. Audio is streamed at 16 kHz and compact features cached per asset. Preview candidates with preview_media before making clips.",
    inputSchema: obj({
      asset_id: { type: "string", description: "Imported source asset id; give exactly one asset_id or clip_id" },
      clip_id: { type: "string", description: "Timeline video or audio clip; rank inside its source range. Asset requests can infer a covering timeline clip for markers" },
      count: { type: "integer", minimum: 1, maximum: 100, description: "Maximum candidates to return (default 10); weak moments are omitted" },
      min_length: { type: "number", minimum: 1, maximum: 300, description: "Minimum window seconds (default 15); must not exceed max_length" },
      max_length: { type: "number", minimum: 1, maximum: 300, description: "Maximum window seconds (default 60)" },
      lead_in: { type: "number", minimum: 0, maximum: 60, description: "Seconds before the build-up (default 4), adjusted toward speech pauses" },
      lead_out: { type: "number", minimum: 0, maximum: 60, description: "Seconds after the payoff (default 3), adjusted toward speech pauses" },
      min_gap: { type: "number", minimum: 1, maximum: 600, description: "Minimum seconds between highlight peaks (default max of 20 and min_length)" },
      chat_file: { type: "string", description: "Chat replay absolute path on desktop; URL on web. Twitch/TwitchDownloader JSON, chat-downloader JSON/JSONL or timestamped text; at most 32 MiB" },
      times: { type: "array", items: { type: "number", minimum: 0 }, description: "Viewer clips or streamer markers in source seconds; strong moment hints" },
      keywords: { type: "array", items: { type: "string" }, description: "Phrases such as no way or clip that; scored in candidate transcripts when transcribe is true" },
      transcribe: { type: "boolean", description: "Hear candidate windows plus 5 s margin with local Whisper, snap sentences, add snippet/title and keyword scores (default false)" },
      scenes: { enum: [true, false, "auto"], description: "Sample 96 px frames every 1 s, or every 4 s past 20 minutes, coarse to fine over the whole file; at most 75 s spent sampling. scene_sampling reports interval, samples, covered_seconds (seconds' worth at the interval), even_interval_seconds (the spacing reached across the whole file) and elapsed time. auto enables video up to 2 hours" },
      weights: { ...obj({
        audio: { type: "number", minimum: 0, maximum: 10, description: "Audio excitement weight (default 0.5)" },
        picture: { type: "number", minimum: 0, maximum: 10, description: "Existing shot-log picture signal weight (default 0.25); no vision inference is started" },
        speech: { type: "number", minimum: 0, maximum: 10, description: "Voice activity preference (default 0.1)" },
        chat: { type: "number", minimum: 0, maximum: 10, description: "Chat rate spikes and emotes/clip mentions (default 0.25)" },
        scenes: { type: "number", minimum: 0, maximum: 10, description: "Scene changes per minute (default 0.05)" },
        times: { type: "number", minimum: 0, maximum: 10, description: "Given viewer-clip hints (default 0.8)" },
        keywords: { type: "number", minimum: 0, maximum: 1, description: "Candidate transcript keyword bonus (default 0.3)" },
      }), description: "Relative signal weights; only present signals contribute, score clamped to 0-1" },
      markers: { type: "boolean", description: "Add Highlight N range markers following clip_id (or a covering clip of asset_id), replacing its earlier highlight markers as one undo step (default false)" },
    }),
    call: async (h, a) => appJson(await h.ai("findHighlights", "", a)),
  },
  {
    name: "create_clips",
    description: "Make and save one edited project per source moment, sharing the VOD and its playback proxy. Defaults: vertical stream framing, two-word pop captions, title hook for 2.5 seconds and -14 LUFS dialog. Give credit for an opening credit and appended 2-second Follow card. No facecam fills the canvas with gameplay. Source start/end are seconds; ranked find_highlights moments can be passed directly, including peak. The original stays open and unchanged. Hooks clear the facecam or detected subject; text stays inside the apps' safe column with opaque boxes. Captions default to two words, merging when reading time needs it. Runs the measured social_short check before saving and answers IDs, names, total lengths (end card included), caption counts, notes and remaining findings. End cards extend when their words need more reading time. Up to 100 moments; long batches return a job to poll.",
    inputSchema: obj({ asset_id: { type: "string", description: "Imported video VOD asset ID" }, clips: { type: "array", description: "Moments in source seconds, in desired project order", items: obj({ start: { type: "number", minimum: 0, description: "Source start seconds" }, end: { type: "number", minimum: 0, description: "Source end seconds, after start" }, title: { type: "string", description: "Hook words and default project name" }, name: { type: "string", description: "Project name override" }, peak: { type: "number", minimum: 0, description: "Optional find_highlights peak; accepted unchanged" } }, ["start", "end"]) }, template: CLIP_TEMPLATE_SCHEMA }, ["asset_id", "clips"]),
    call: async (h, a) => { if (!h.createClips) throw new Error("Clip creation is unavailable in this host"); return appJson(await h.createClips(a as unknown as CreateClipsRequest)); },
  },
  {
    name: "export_projects",
    description: "Export saved projects one after another, plus optional other shapes through the versions path; one that fails is listed under failed and the rest go on. Default IDs are the projects create_clips made in this session. Default loudness -14 LUFS. Reports each file's path, seconds, measured loudness, the faces it hides and quick social_short check findings (including errors). The open project and undo stay unchanged. Long batches answer a job: follow it with job_status. Desktop writes into folder or Videos; the web uses one save dialog per file.",
    inputSchema: obj({ project_ids: { type: "array", items: { type: "string" }, description: "Saved project IDs in order; default all projects create_clips made in this session" }, folder: FOLDER, loudness: { type: "number", minimum: -40, maximum: -5, description: "Integrated LUFS target; default -14" }, resolution: { type: "string", enum: ["480p", "720p", "1080p", "2k", "4k"], description: "Output short side; default project resolution" }, ratios: { type: "array", items: { type: "string", enum: [...VERSION_RATIOS] }, description: "Additional shapes; the original is always exported" }, replace: REPLACE }),
    call: async (h, a) => {
      if (!h.exportProjects) throw new Error("Project batch export is unavailable in this host");
      if (a.replace === true && a.folder === undefined) throw new Error(REPLACE_NEEDS_FOLDER);
      if (a.folder !== undefined && h.canExport?.() === false) throw new Error(FOLDER_DESKTOP_ONLY);
      return appJson(await h.exportProjects(a as ExportProjectsRequest));
    },
  },
  {
    name: "help",
    description: "The guide to these tools. topic: overview (the tools by step; start here), ad, epic_edit, documentary, voiceover, social_short, stream_clips or shot_log (step-by-step playbooks), design (the rules of thumb every playbook follows, given once here), catalog, params (set_param paths), or any tool's name for its parameters and an example call.",
    inputSchema: obj({ topic: { type: "string", description: `overview (default), ${HELP_TOPICS.slice(1).join(", ")}, or a tool's name` } }),
    call: (h, a) => ({ content: [{ type: "text", text: helpText(a.topic === undefined ? undefined : String(a.topic), listTools(), guideFor(h)) }] }),
  },
  {
    name: "describe_project",
    description:
      "Read the timeline: canvas, fps, duration, assets, tracks and clips with ids and times in seconds (a media clip's in/out and speed, keyframes, effects and look), markers and compound clips' nested timelines. Call this first and after edits. A long project's timeline runs to thousands of tokens, so ask for less: clip_ids (one clip's in-point and keyframes), track_ids or a stretch (start, end) narrow the clips (a stretch lists every track, those with nothing in it empty), and the media and markers listed follow them; clips false answers the tracks alone (ids, names, kinds, which is main, how many clips each holds) for a few hundred bytes; fields keeps only the clip fields named (fields [\"text\"]: captions as words and times); shown says how much of each list is in the answer. Example: {\"clip_ids\": [\"c_12\"]}.",
    inputSchema: obj({
      clip_ids: { type: "array", items: { type: "string" }, description: "Only these clips, each under its track (or its compound)" },
      track_ids: { type: "array", items: { type: "string" }, description: "Only these tracks, each listed empty or not" },
      start: { type: "number", minimum: 0, description: "Only clips still playing after this timeline second" },
      end: { type: "number", minimum: 0, description: "Only clips starting before this timeline second; the same as start: what plays at that moment" },
      assets: { type: "boolean", description: "false: no media list; true: all of it (default: all, or the clips' own when narrowed)" },
      markers: { type: "boolean", description: "false: no markers; true: all (default: all, or those in the stretch or on the clips shown)" },
      compounds: { type: "boolean", description: "false: no nested timelines (default: all, or those the clips shown play)" },
      clips: { type: "boolean", description: "false: the tracks alone, each with its clip count instead of its clips (the cheap way to learn track ids); media, markers and nested timelines then only when asked true" },
      brand: { type: "boolean", description: "The brand kit (set_brand): given with the whole timeline, left out of a narrowed answer unless true; false leaves it out of the whole one" },
      fields: { type: "array", items: { type: "string" }, description: "Each clip's id, type, start and end, and only these of its fields, e.g. [\"text\"] for captions as words and times, [\"transform\", \"keyframes\"] for where things sit" },
    }),
    call: (h, a) => json(filterDescription(h.describe(), a as DescribeFilter)),
  },
  {
    name: "find_clips",
    description: "Find clips by name, media name, text or kind, including inside compound clips. Answers compact rows sorted by start, total and shown. Nested times and stretch filters are local to that compound timeline; compound_clip_id names the containing clip instance. A point (start equals end) finds clips playing then; a stretch is end-exclusive.",
    inputSchema: obj({
      query: { type: "string", description: "Case-insensitive text in the clip name, media name, title/caption text or kind" },
      kind: { type: "string", enum: ["video", "audio", "text", "caption", "image", "color", "adjustment", "compound"], description: "Only this kind; text means titles, caption means captions" },
      track_id: { type: "string", description: "Only clips on this track" },
      start: { type: "number", minimum: 0, description: "Clips still playing after this second (local time inside compounds)" },
      end: { type: "number", minimum: 0, description: "Clips starting before this second (same as start finds a point)" },
      limit: { type: "integer", minimum: 1, maximum: 1000, description: "Maximum rows returned (default 50)" },
    }),
    call: (h, a) => json(findClips(h.projectJson() as Project, a as FindClipsOptions)),
  },
  {
    name: "list_catalog",
    description:
      "Every name the edit tools accept. With no section: an index of all sections (effects, transitions, animations, filters, text_templates, caption_looks, highlight_styles, speed_presets, sound_effects, voice_presets, ambience, voices, blend_modes, mask_shapes, fonts, canvas_ratios, export_presets, sticker_motions, stickers, param_paths). With a section: its details, such as each effect's parameters with ranges and defaults, or each voice's accent, gender, grade, character and what to cast it for. section stickers with a query searches the sticker library.",
    inputSchema: obj({ section: { type: "string", description: "A section name from the index" }, query: { type: "string", description: "Search words, for section stickers" } }),
    call: (_h, a) => json(fullCatalog(a.section === undefined ? undefined : String(a.section), a.query === undefined ? undefined : String(a.query))),
  },
  {
    name: "import_media",
    description:
      "Import media files into the project by absolute path (desktop) or URL. What a file is comes from the file (its path's or address's extension, else its contents), never from name, which is only the label the library shows. Answers one entry per file, in the order given: the new asset (id, name, kind, duration, width, height) for add_media_clip; audio also answers role (dialog, music, or null) and audio_role, what was heard in its first minute and why, leaving uncertain audio unset, a .cube LUT as {lut_id, name, kind: lut} for set_color lut, a font file (TTF, OTF, WOFF, WOFF2) as {font, kind: font}: the family to write in style.font and set_brand, which is the name given (default the file's name), kept on this computer for every project, or {src, name, error} saying why that file failed; when every file fails, the call is an error naming each reason. folder (desktop) instead of files imports everything in a folder and the folders inside it as one undo step, each of those folders a media folder: it answers the new assets by media folder, how many files the project had already (they are not imported twice), those that failed, and those skipped as nothing the app opens.",
    inputSchema: obj(
      {
        files: { type: "array", description: "Files to import", items: obj({ src: { type: "string", description: "Absolute path or URL" }, name: { type: "string", description: "The name the library shows (default the file's name); any text, it does not decide the format" } }, ["src"]) },
        folder: { type: "string", description: "Desktop, instead of files: absolute path of a folder to import whole, up to 2,000 files" },
        large: { type: "boolean", description: `With folder: true imports a folder of more than ${FOLDER_ASK} files, which is refused with its count otherwise` },
      },
    ),
    call: async (h, a) => {
      if ((a.files === undefined) === (a.folder === undefined)) throw new Error("give files, a list of {src}, or folder, one path");
      if (a.folder !== undefined) {
        if (!h.importFolder) throw new Error("This app cannot import folders.");
        return appJson(await h.importFolder(String(a.folder), a.large === true));
      }
      const files = a.files as { src: string; name?: string }[];
      if (!files.length) throw new Error("files needs at least one file");
      const got = (await h.importMedia(files)) as { src?: string; error?: string }[];
      // Every file failed: an error that says why, never an empty answer.
      if (!got.length) throw new Error("Nothing was imported: the project closed during the import.");
      if (got.every((x) => x.error)) throw new Error(`Nothing was imported. ${got.map((x) => `${x.src}: ${x.error}`).join("; ")}`);
      return appJson(got);
    },
  },
  {
    name: "create_proxies",
    description: "Desktop only: make smaller playback copies, one asset at a time, as one undoable metadata edit. Agents rarely need proxies: exports, review stills and analysis always use the originals or full-resolution decode fallback. Answers each asset's proxy state, size and seconds taken. Unavailable in the browser build.",
    inputSchema: obj({ asset_ids: { type: "array", items: { type: "string" }, description: "Video asset IDs to make playback proxies for" }, size: { type: "string", enum: ["half", "quarter", "720p"], description: "Half or quarter of each dimension, or 720 pixels on the short side; default half" } }, ["asset_ids"]),
    call: async (h, a) => {
      if (!(a.asset_ids as string[]).length) throw new Error("Choose at least one media asset.");
      if (!h.createProxies) throw new Error("Playback proxies are not available in the browser build. Use the desktop app.");
      return json(await h.createProxies(a.asset_ids as string[], (a.size ?? "half") as "half" | "quarter" | "720p"));
    },
  },
  {
    name: "delete_proxies",
    description: "Desktop only: remove playback proxy references and their cached files. Agents rarely need this; export never uses playback proxies. Undo restores references, which become missing until recreated. Answers each asset's state, size and seconds taken. Unavailable in the browser build.",
    inputSchema: obj({ asset_ids: { type: "array", items: { type: "string" }, description: "Video asset IDs whose playback proxies to delete" } }, ["asset_ids"]),
    call: async (h, a) => {
      if (!(a.asset_ids as string[]).length) throw new Error("Choose at least one media asset.");
      if (!h.deleteProxies) throw new Error("Playback proxies are not available in the browser build. Use the desktop app.");
      return json(await h.deleteProxies(a.asset_ids as string[]));
    },
  },
  {
    name: "undo",
    description: "Undo the last edits, or redo them. Answers what that changed back.",
    inputSchema: obj({ steps: { type: "integer", minimum: 1, maximum: 100, description: "How many edits; default 1" }, redo: { type: "boolean", description: "true: redo undone edits instead" } }),
    call: (h, a) => {
      const before = h.describe();
      let after: unknown;
      for (let i = 0; i < Number(a.steps ?? 1); i++) after = a.redo === true ? h.redo() : h.undo();
      return json(describeChanges(before, after));
    },
  },
  { name: "redo", description: "Redo the last undone edit; returns what changed.", inputSchema: obj(), call: (h) => json(describeChanges(h.describe(), h.redo())) },
  {
    name: "seek",
    description: "Move the playhead to a time in seconds: what the viewer shows and where tools that act at the playhead (the Tracking box) start.",
    inputSchema: obj({ at: { type: "number", minimum: 0, description: "Seconds" } }, ["at"]),
    call: (h, a) => appJson(h.seek(Number(a.at))),
  },
  {
    name: "list_projects",
    description: "The saved projects, most recently edited first, with ids for open_project. The one open in the editor is marked open: true; none is when the app shows its home screen.",
    inputSchema: obj(),
    call: async (h) =>
      json(
        [...(await h.listProjects())]
          .sort((a, b) => b.updatedAt - a.updatedAt)
          .map((p) => ({ id: p.id, name: p.name, updated: new Date(p.updatedAt).toISOString(), duration: +p.duration.toFixed(2), canvas: `${p.width}x${p.height}`, ...(p.open ? { open: true } : {}) })),
      ),
  },
  ...PROJECT_FILE_COMMANDS.map((c) => ({
    name: c.name,
    description: c.description,
    inputSchema: c.input,
    call: async (h: McpHost, a: Record<string, unknown>) => {
      const r = (await h.exec(c.name, a)) as { project?: unknown } | null;
      // open_project_file answers a summary, as open_project does, not the timeline.
      return json(r && typeof r === "object" && r.project ? { ...r, project: projectSummary(r.project) } : r);
    },
  })),
  {
    name: "open_project",
    description: "Save the project in the editor and open another, by id or by name (any case; the most recently edited wins a tie). Answers a summary (name, canvas, fps, duration, counts, and each track's id, name, kind and clip count); describe_project has the timeline.",
    inputSchema: obj({ project: { type: "string", description: "Project id or name" } }, ["project"]),
    call: async (h, a) => json(projectSummary(await h.openProject(findProject(await h.listProjects(), String(a.project)).id))),
  },
  {
    name: "new_project",
    description: "Start a new, empty project and open it; the open one is saved first. Work in one to leave the user's projects untouched. width and height give the shape: 1920x1080 (default) for YouTube and TV, 1080x1920 for shorts, 1080x1080 or 1080x1350 for feeds. Answers its tracks' ids, the main track's among them.",
    inputSchema: obj({ name: { type: "string", description: "Project name; default: the date and time" }, width: canvas.width, height: canvas.height, fps: canvas.fps, background: canvas.background }),
    call: async (h, a) => {
      const { name, ...set } = a;
      const made = await h.newProject(name === undefined ? undefined : String(name));
      return json(projectSummary(Object.keys(set).length ? await h.exec("set_project", set) : made));
    },
  },
  {
    name: "save_project_copy",
    description: "Save the open project as a copy under a new name, sharing its media, and open the copy (default) or stay. For a variant worked by hand, or a try that may be thrown away; the original stays as it was. For another shape of the same film, export_versions with save_projects saves it already laid out in that shape, to fine-tune.",
    inputSchema: obj({ name: { type: "string", description: "The copy's name, e.g. 'Ember Roast 16x9'" }, open: { type: "boolean", description: "Open the copy to edit it (default true)" } }, ["name"]),
    call: async (h, a) => json(await h.saveCopy(String(a.name), a.open !== false)),
  },
  {
    name: "list_backups",
    description: "List the earlier versions the app kept of a project, newest first, for restore_backup. Each has its time (backup), length in seconds, clip count and how it differs from the project now. One is kept about every five minutes of editing: all of the last two hours, then one an hour, then one a day. For an edit made a moment ago, undo is the way back.",
    inputSchema: obj({ project: { type: "string", description: "Project id or name (default the open one)" } }),
    call: async (h, a) => {
      const p = await projectOr(h, a.project);
      const { now, versions } = await h.listBackups(p.id);
      const holds = (b: { duration?: number; clips?: number }) => ({ duration: b.duration === undefined ? undefined : +b.duration.toFixed(2), clips: b.clips });
      return json({ project: { id: p.id, name: p.name, ...holds(now) }, backups: versions.map((b) => ({ backup: new Date(b.at).toISOString(), ...holds(b), differs: backupDiffers(b, now) || undefined, ...(b.restore ? { kept_before_a_restore: true } : {}) })) });
    },
  },
  {
    name: "restore_backup",
    description: "Put an earlier version of a project (list_backups) in place of what it is now, opening the project if it is not open. What it is now is kept as a backup first, and undo takes the restore back. The project keeps its name. When the project's own file is damaged the version opens as a copy instead (copy: true). Answers a summary, as open_project does.",
    inputSchema: obj({ backup: { type: "string", description: "The version's time, as list_backups gives it" }, project: { type: "string", description: "Project id or name (default the open one)" } }, ["backup"]),
    call: async (h, a) => {
      const p = await projectOr(h, a.project);
      const { versions } = await h.listBackups(p.id);
      const at = Date.parse(String(a.backup));
      if (!versions.some((b) => b.at === at)) throw new Error(`"${p.name}" has no backup "${a.backup}". ${versions.length ? `The newest is ${new Date(versions[0].at).toISOString()}; list_backups lists them all.` : "None has been kept of it yet."}`);
      const { copy } = await h.restoreBackup(p.id, at);
      return json({ restored: a.backup, ...(copy ? { copy: true } : {}), ...(projectSummary(h.describe()) as object) });
    },
  },
  {
    name: "preview_frame",
    description: "See the composited picture at a time: returns a PNG image of the frame exactly as it would export.",
    inputSchema: obj({ ...BEFORE_SCHEMA, at: { type: "number", minimum: 0, description: "Seconds" }, max_width: { type: "integer", minimum: 64, maximum: 1920, description: "Image width, default 640 (at most the canvas width)" } }, ["at"]),
    call: async (h, a) => ({ content: [{ type: "image", data: await h.frame(Number(a.at), Number(a.max_width ?? 640), a.before === true, a.before_clip_ids as string[] | undefined), mimeType: "image/png" }] }),
  },
  {
    name: "preview_frames",
    description: "See several moments at once: one JPEG contact sheet of the frames at the given times, each stamped with its time. Without times it shows the middle of every shot on the main track (up to 24, spread evenly over the cut when there are more) and answers the times it chose: the whole edit in one look.",
    inputSchema: obj(
      {
        ...BEFORE_SCHEMA,
        times: { type: "array", items: { type: "number", minimum: 0 }, description: "Seconds, up to 24; default the middle of every shot on the main track" },
        columns: columns(4),
        tile_width: { type: "integer", minimum: 120, maximum: 640, description: "Width of each frame, default 320" },
      },
      [],
    ),
    call: async (h, a) => {
      const given = a.times !== undefined;
      const times = given ? (a.times as number[]).slice(0, 24) : shotTimes(h.describe() as { tracks: { main?: boolean; clips: { start: number; end: number }[] }[] });
      if (!times.length) throw new Error(given ? "times needs at least one time" : "The main track is empty: give times");
      const image = { type: "image" as const, data: await h.sheet(times, Number(a.tile_width ?? 320), Number(a.columns ?? 4), a.before === true, a.before_clip_ids as string[] | undefined), mimeType: "image/jpeg" };
      return { content: given ? [image] : [image, { type: "text", text: JSON.stringify({ times }) }] };
    },
  },
  {
    name: "preview_motion",
    description: "See movement and timing: consecutive frames of a stretch of the timeline (default 8 a second, at most 36) as one contact sheet, plus, as text, the cuts on the main track, where pictures above it come and go, and the markers (beats) in that stretch. Use it to check that cuts land on the beat, a move is smooth, or a transition reads; preview_frames is for whole-video overviews.",
    inputSchema: obj(
      {
        start: { type: "number", minimum: 0, description: "Timeline seconds" },
        end: { type: "number", minimum: 0, description: "Timeline seconds; default start + 2" },
        fps: { type: "number", minimum: 1, maximum: 30, description: "Frames a second, default 8" },
        columns: columns(6),
        tile_width: { type: "integer", minimum: 120, maximum: 640, description: "Default 240" },
      },
      ["start"],
    ),
    call: async (h, a) => {
      const start = Number(a.start), end = Number(a.end ?? start + 2), fps = Number(a.fps ?? 8);
      if (!(end > start)) throw new Error("end must be after start");
      const n = Math.min(36, Math.max(2, Math.round((end - start) * fps) + 1));
      const times = Array.from({ length: n }, (_, i) => +(start + ((end - start) * i) / (n - 1)).toFixed(3));
      // The sheet first: with no project open it says so.
      const image = await h.sheet(times, Number(a.tile_width ?? 240), Number(a.columns ?? 6));
      const d = h.describe() as { tracks: { main?: boolean; clips: { type: string; start: number; end: number }[] }[]; markers: { at: number; label: string }[] };
      const inside = (t: number) => t >= start && t <= end;
      const cuts = (d.tracks.find((t) => t.main)?.clips ?? []).map((c) => c.start).filter((t) => t > 0 && inside(t));
      const over = [...new Set(d.tracks.filter((t) => !t.main).flatMap((t) => t.clips).filter((c) => c.type === "video" || c.type === "image" || c.type === "compound").flatMap((c) => [c.start, c.end]))].filter((t) => t > 0 && inside(t)).sort((a, b) => a - b);
      const markers = d.markers.filter((m) => inside(m.at)).map((m) => ({ at: m.at, label: m.label }));
      return {
        content: [
          { type: "image", data: image, mimeType: "image/jpeg" },
          { type: "text", text: JSON.stringify(appAnswer({ frames: times, cuts, ...(over.length ? { cutaways_in_or_out: over } : {}), markers })) },
        ],
      };
    },
  },
  {
    name: "preview_media",
    description: "Look inside imported media before using it: a video's own frames at source seconds (times), or `count` frames spread over the whole file (default 12), as one contact sheet; a still picture whole, labeled with its size. Use it to choose the in-points and moments worth using (a hero shot, a reaction, the action) and to see what a photo shows before framing it. shots: true answers a shot list of a video instead: every shot between its own hard cuts, numbered, with its source seconds, a tile each and several for a shot longer than about 8 s, so a cutaway is taken from inside one shot (a clip that runs across a cut shows two); read a b-roll reel this way before placing any of it, and an interview that is already edited. Each shot names its impacts, the moments something lands or bursts, for cut_to_beats to put on a beat. It also reports black bars burned into the file, with the region inside them for frame_region. A dissolve or a wipe is not a cut it finds, and a title or a logo can come and go inside a shot: look closer at the stretch you will use (times, a second apart). file instead of asset_id looks inside a file without importing it: an exported video (the path export_video or export_versions answered) to see what was delivered, frame by frame as the file has it, not the timeline; the answer adds the file's length, size and chapters (titles and seconds from Nero MP4/MOV chapter tables, as OpenFrame writes; other chapter formats are not inspected).",
    inputSchema: obj(
      {
        asset_id: { type: "string", description: "A video or picture asset id from describe_project or import_media" },
        file: { type: "string", description: "Instead of asset_id: a video or picture file to look inside without importing it, e.g. an exported file's path (desktop: an absolute path; the browser build: a URL)" },
        times: { type: "array", items: { type: "number", minimum: 0 }, description: "Source seconds, up to 24" },
        count: { type: "integer", minimum: 2, maximum: 24, description: "Frames spread over the file when times is not given; default 12" },
        shots: { type: "boolean", description: "true: a shot list instead. A tile for every shot of the video (its own hard cuts, found on this computer; a long shot has a tile every 5 s or so, up to 6), labeled with its number and source seconds, and the shots as text. The first call reads the whole file, in seconds on a desktop with FFmpeg and about as long as the video plays without (other preview_media calls answer meanwhile); later ones are instant" },
        from: { type: "number", minimum: 0, description: "With shots: only the shots after this source second" },
        to: { type: "number", minimum: 0, description: "With shots: only the shots before this source second" },
        columns: columns(4),
        tile_width: { type: "integer", minimum: 120, maximum: 1280, description: "Default 320 (240 with shots); 960 for a single frame or a still. Over 640 is for one or two frames: a screen recording's small type and controls need it" },
        grid: { type: "boolean", description: "true: lines every tenth of the picture, numbered 0.1 to 0.9 along its top and left, to read a part's region off (frame_region, add_callout and set_picture crop take those fractions). For an asset's frames or a still; not with shots or file" },
      },
      [],
    ),
    call: async (h, a) => {
      // A reel's shots (ADR-148): what a cutaway can be cut from, seen before any of it is placed.
      if (a.shots === true) {
        if (a.asset_id === undefined) throw new Error("shots needs asset_id: an imported video");
        if (!h.mediaShots) throw new Error("This app cannot find a file's shots.");
        const r = await h.mediaShots(String(a.asset_id), given({ from: a.from, to: a.to, tileWidth: Number(a.tile_width ?? 240), columns: Number(a.columns ?? 6) }) as { tileWidth: number; columns: number });
        return { content: [{ type: "image", data: r.image, mimeType: "image/jpeg" }, { type: "text", text: JSON.stringify(appAnswer({ shots: r.shots, total: r.total, ...(r.picture ? { picture: r.picture, bars: "Black bars are burned into this file, and its picture is the region in picture (fractions of the frame): give frame_region that region or a part of it, or filling the canvas shows the bars." } : {}), ...(r.even_speeds ? { even_speeds: r.even_speeds, judder: "At normal speed this file's pictures do not divide into the project's frame rate, so some stay on screen longer than others. At a speed in even_speeds each stays equally long: use one where motion should look smooth." } : {}), ...(r.more_from !== undefined ? { more: `shots past ${r.more_from} s: call again with from ${r.more_from}` } : {}), note: "Each shot's start and end are source seconds: a cutaway is add_media_clip with in inside one shot and a duration that ends before the shot does. Shots are split at hard cuts only: a dissolve, a wipe, or a title that comes and goes stays inside a shot, which is why a long one has several tiles (its tiles); look closer with times before using one. A shot's impacts are the source seconds its picture changes most suddenly (an impact, a landing, a flash): cut_to_beats {media: [{asset_id, hit}]} lands one on a beat. They are measured, not understood: look at one before relying on it. A shot's cuts are quick cuts inside it, closer together than the list splits: a clip that runs across one shows two pictures." })) }] };
      }
      // An exported file, or any file not imported (ADR-116).
      if (a.file !== undefined) {
        if (a.asset_id !== undefined) throw new Error("give asset_id or file, not both");
        if (!h.fileSheet) throw new Error("This app cannot read files that are not imported.");
        const r = await h.fileSheet(String(a.file), a.times ? (a.times as number[]).slice(0, 24) : undefined, Number(a.count ?? 12), Number(a.tile_width ?? 320), Number(a.columns ?? 4));
        return { content: [{ type: "image", data: r.image, mimeType: "image/jpeg" }, { type: "text", text: JSON.stringify(appAnswer(r.file)) }] };
      }
      if (a.asset_id === undefined) throw new Error("give asset_id (an imported video or picture) or file (a path or URL)");
      const d = h.describe() as { assets: { id: string; kind: string; duration: number }[] };
      const asset = d.assets.find((x) => x.id === a.asset_id);
      if (!asset) throw new Error(`No asset ${a.asset_id}; describe_project lists them`);
      const n = Number(a.count ?? 12);
      const times = asset.kind === "image" ? [0] : a.times ? (a.times as number[]).slice(0, 24) : Array.from({ length: n }, (_, i) => +((asset.duration * (i + 0.5)) / n).toFixed(2));
      const left = a.times ? (a.times as number[]).slice(24) : [];
      // One frame is looked at for what is in it (a button, a widget, small
      // type): it is shown large. A sheet of many stays small enough to pass
      // a client (ADR-073), and says so when it was asked larger (ADR-150).
      const asked = Number(a.tile_width ?? (times.length === 1 ? 960 : 320));
      const width = times.length > 2 ? Math.min(asked, 640) : asked;
      const image = await h.mediaSheet(String(a.asset_id), times, width, Number(a.columns ?? 4), a.grid === true);
      return { content: [{ type: "image", data: image, mimeType: "image/jpeg" }, ...(width < asked ? [{ type: "text" as const, text: `These ${times.length} frames are 640 wide, not ${asked}: a tile over 640 is for one or two frames (times with one or two entries).` }] : []), ...(left.length ? [{ type: "text" as const, text: `24 frames a call: ${left.length} more are not shown, from ${left[0]} s on. Call again with those times.` }] : [])] };
    },
  },
  {
    name: "preview_audio",
    description:
      "Hear the sound: a stretch of the mix, or one stem, rendered offline through the mixer export uses (every clip's volume, fades, ducking keys, EQ, compressor, filters, reverb and echo tails), returned as a short audio content block (at most 30 s): format mp3 (default, LAME in WebAssembly, 96 kbps stereo), m4a (AAC, audio/mp4), or wav (16-bit, 24 kHz mono). MP3 falls back to M4A, then WAV if encoding is unavailable; M4A falls back to WAV. The answer names the actual format for a model that can listen, and as text the measurements for one that cannot: integrated loudness, the loudest 3 s and 400 ms, every second's loudness, the true peak, silent stretches, where the energy sits (below 250 Hz, to 4 kHz, above, and the octave slope; speech and most mixes slope -3 to -6 dB an octave), the stereo correlation and clipped samples; with solo mix also each stem's loudness (dialog, music, effects, ambience, by each track's role, and picture: what the video tracks play, their footage's own sound and any compound clip's mix), each its own integrated loudness where it sounds, so they do not add up to the mix's. edges measures, sample by sample, every place in the stretch where an audio clip meets the next on its track (a song's splice) and any clip start or end that is not clean: dip_db (a hole of a few milliseconds at the cut, as a butt cut's click guard leaves: -10 or deeper is heard as a tick), click_db (a sample step steeper than any around it and than the incoming file's own attack there, so a kick on the downbeat a cut lands on is no click), step_db (the level after against before; a join stepping 6 dB or more that the music makes there itself, on a new bar or hit, says so in step_note, and one inside a ring-out (the sound falling 6 dB or more over the second before) that neither file makes there is flagged at 6 dB, not 12), tail_cut_db (the clip's own file rings on that much louder than what follows: a tail cut dead) and cut_in_db (a clip coming in mid-sound), each with a verdict (clean, or what is wrong) and the fix (set_crossfade, set_fades); dropouts lists anywhere the sound falls to nothing for 3-100 ms inside sound (a lost packet, a hole). solo: mix (default), voice (the dialog tracks alone), music, effects or ambience; the picture's own sound plays only in mix. loudness hears it as export_video with that loudness delivers it (the whole mix is measured first, so it takes longer). audio false answers the measurements alone. Nothing is changed.",
    inputSchema: obj(
      {
        start: { type: "number", minimum: 0, description: "Timeline seconds" },
        end: { type: "number", minimum: 0, description: "Timeline seconds; default start + 10, at most start + 30" },
        solo: { type: "string", enum: ["mix", "voice", "music", "effects", "ambience"], description: "What to hear: the whole mix (default) or one stem by role" },
        loudness: { type: "number", minimum: -40, maximum: -5, description: "Hear it as export_video with this loudness (LUFS) delivers it; default as mixed" },
        audio: { type: "boolean", description: "false: the measurements only, no audio file (default true)" },
        format: { type: "string", enum: ["mp3", "m4a", "wav"], description: "Audio format; default mp3 with M4A then WAV fallback. M4A falls back to WAV; WAV is 16-bit 24 kHz mono. The answer names the actual format" },
      },
      ["start"],
    ),
    call: async (h, a) => {
      const r = await h.audition(given({ start: Number(a.start), end: a.end === undefined ? undefined : Number(a.end), solo: a.solo, loudness: a.loudness, audio: a.audio, format: a.format }) as { start: number });
      return { content: [...(r.data ? [{ type: "audio" as const, data: r.data, mimeType: r.mimeType ?? "audio/mpeg" }] : []), { type: "text", text: JSON.stringify(appAnswer(r.summary)) }] };
    },
  },
  {
    name: "check_project",
    description: "Check the edit against professional rules before exporting: titles, captions, flashes, gaps and sound, each finding naming the clip, the time and the tool that fixes it. Run it, fix, run it again. The rules: text outside the 90% title-safe area or under the vertical apps' buttons; text too small for a phone (its share of the frame's height named, under 4.5% of the short side, 5% on a tall frame or kind social_short) or too short to read; text in low contrast with the picture behind it: every title is measured on the rendered picture at a few moments of its life with its box, shadow and outline counted, and a low one is named with its WCAG ratio, the time, and a box or outline that measures better there (contrast.lowest lists every title's ratio); a title that fades unevenly (measured at the middle of each fade: part of it gone while the rest is still seen, as a see-through box over a bright subject does), with the box or outline that fades as one there; captions over 20 characters a second, more than two fonts, a title its subject hides (text_behind_subject on a shape the subject now fills; rendered), flashes over 3 a second (seizure risk), black gaps on the main track, black at the end where the music outlasts the picture, a clip that shows a few frames of another shot of its file at either end (stray_frames, in files whose shots preview_media has listed), media files that can no longer be read, music that stops dead at the end (its last second measured, so a track that fades out in its own audio passes), a sound cut off before the end with no fade while it still sounds (a song or a bed trimmed mid-phrase, a line cut mid-word), a click, a hole or a sound cut off where one audio clip meets the next (each join measured on its own track as preview_audio's edges measure it, the first 24; click_at_join, sound_cut_at_join, the fix a crossfade), and by kind: an ad's end card and shots enlarged over 2x (source_upscaled), an epic edit's cuts on the beat (the Beat, Bar, Phrase and Drop markers, or the grid analyze_music correct gave a song, where its clips play it; cuts counted where the viewer sees them, across tracks). ok is true when there are no errors; warnings and tips can remain beside it, and verdict says so in words. not_checked says what was not measured, and why. Every text rule sees the titles inside compound clips too (an end card built as one), where and as large as the compound clip draws them; such a finding names compound_clip_id. Each finding names the clip, the time and the tool that fixes it; the same finding on three clips or more (the same rule and fix) is given once, with count, every clip_id and every time (at), unless detail is full. Captions shown a few words at a time (runs of captions of up to three words, each within 0.3 s of the one before) are read as the line they make: its characters a second over the run, and each chunk up at least 0.25 s.",
    inputSchema: obj({
      kind: { type: "string", enum: ["ad", "epic_edit", "social_short", "documentary", "any"], description: "What is being made. Ad checks the end card and flags foreground shots enlarged over 2x on the canvas. Default any (a documentary is judged as any)" },
      detail: { type: "string", enum: ["summary", "full"], description: "summary (default): alike findings given once with every clip; full: every finding on its own" },
    }),
    call: async (h, a) => {
      // A model following the documentary playbook names its kind: no rule is its own.
      const r = await h.checkProject(a.kind === "documentary" ? "any" : String(a.kind ?? "any"));
      return json(a.detail === "full" ? r : groupFindings(r as { findings?: [] }));
    },
  },
  {
    name: "export_video",
    description:
      "Export the open project to a video file in the user's Videos folder (in a folder named after the app), or in folder, with no dialog; an existing file is never replaced: the new one takes a numbered name (Trip (2).mp4) and the answer's note says so, unless replace is true with folder: then a file of the same name in that folder is replaced (to supersede your own earlier export) and the note says so. Returns the file's path when done. loudness brings the mix to an integrated LUFS with its true peak held under -1 dBTP: -14 for YouTube, TikTok and Spotify, -23 for EBU R128 broadcast, -24 for ATSC A/85 US TV (held under -2 dBTP); the answer's loudness says what the mix reached. In a project that hides faces, faces says how many are covered and what was not looked at. Each exported file answers the loudness its mix reached (loudness, info), as export_video does, and titles: a title behind its subject that the subject hides in that shape. Exports that take over about four minutes answer a job: follow it with job_status. format mp3, m4a or wav exports the sound alone; prores (422 HQ), prores4444 and dnxhr (HQX) are 10-bit masters in a .mov with uncompressed sound, for more editing or a client who asks for one: about 220 to 330 Mbps at 1080p, desktop only, through FFmpeg. transparent true leaves the project's background out, so titles, lower thirds and stickers lie over video in another editor (format prores4444, or webm for browsers and OBS); a clip that fills the frame still covers it. queue true adds the export behind those before it and answers its job_id and path at once: the project is taken as it is then, so go on editing, or queue the next format. preview_media with file: the answer's path shows the exported file's own frames. captions decides what becomes of the captions: burn (default) draws them into the picture, srt writes them as a .srt file beside the video (answered as captions_file) and leaves the picture clean, both does both, none leaves them out.",
    inputSchema: obj({
      name: { type: "string", description: "File name without extension; default the project's name" },
      format: { type: "string", enum: ["mp4", "mov", "webm", "mkv", "gif", "prores", "prores4444", "dnxhr", "mp3", "m4a", "wav"], description: "Default mp4 (H.264 + AAC); mp3, m4a and wav are sound only; prores, prores4444 and dnxhr are masters (.mov, desktop)" },
      transparent: { type: "boolean", description: "Leave the project's background out: what no clip covers is see-through (format prores4444 or webm)" },
      resolution: { type: "string", enum: ["480p", "720p", "1080p", "2k", "4k"], description: "Short side; default from the project" },
      quality: { type: "string", enum: ["lower", "recommended", "higher"], description: "Default recommended" },
      loudness: { type: "number", minimum: -40, maximum: -5, description: "Integrated LUFS for the mix; default as mixed" },
      start: { type: "number", minimum: 0, description: "Export from this second" },
      end: { type: "number", minimum: 0, description: "Export to this second" },
      chapters: { type: "boolean", description: "Include only chapter-marked timeline markers as real MP4 chapters; default false, MP4 only" },
      captions: { type: "string", enum: ["burn", "srt", "both", "none"], description: "The captions: burn into the picture (default), srt file beside it, both, or none" },
      queue: { type: "boolean", description: "Export after those already queued and answer a job_id at once (default false: wait for the file)" },
      folder: FOLDER,
      replace: REPLACE,
    }),
    call: async (h, a) => {
      if (a.replace === true && a.folder === undefined) throw new Error(REPLACE_NEEDS_FOLDER);
      if (a.folder !== undefined && h.canExport?.() === false) throw new Error(FOLDER_DESKTOP_ONLY);
      return appJson(await h.exportVideo(given({ name: a.name, format: a.format, transparent: a.transparent, queue: a.queue, resolution: a.resolution, quality: a.quality, loudness: a.loudness, start: a.start, end: a.end, captions: a.captions, chapters: a.chapters, folder: a.folder, replace: a.replace })));
    },
  },
  {
    name: "export_frame",
    description: "Export one frame of the timeline as a picture file: a video's cover or thumbnail, a still for a post. It is written where export_video writes (the user's Videos folder, in a folder named after the app, or folder), never replacing a file unless replace is true with folder, and answers its path, size in pixels and bytes. Design the frame like any other: put a title, a sticker or a brighter grade on the moment that sells the video, look at it with preview_frames at, then export it (the title can sit on a frame of its own after the end, cut off again afterwards, or stay if it belongs in the video). format jpg for uploads (YouTube takes a 16:9 thumbnail of 1280x720 or more, under 2 MB), png to keep every pixel. preview_media with file: the answer's path shows the saved picture.",
    inputSchema: obj(
      {
        at: { type: "number", minimum: 0, description: "Timeline seconds of the frame" },
        name: { type: "string", description: "File name without extension; default the project's name and 'cover'" },
        format: { type: "string", enum: ["png", "jpg"], description: "png (default, exact) or jpg (smaller, for uploads)" },
        resolution: { type: "string", enum: ["480p", "720p", "1080p", "2k", "4k"], description: "Short side; default the project's own size" },
        folder: FOLDER,
        replace: REPLACE,
      },
      ["at"],
    ),
    call: async (h, a) => {
      if (a.replace === true && a.folder === undefined) throw new Error(REPLACE_NEEDS_FOLDER);
      if (!h.exportFrame || h.canExport?.() === false) throw new Error(a.folder !== undefined ? FOLDER_DESKTOP_ONLY : "Agents can export from the desktop app only; preview_frames with at returns the picture itself.");
      return appJson(await h.exportFrame(given({ at: Number(a.at), name: a.name, format: a.format, resolution: a.resolution, folder: a.folder, replace: a.replace }) as { at: number }));
    },
  },
  {
    name: "export_status",
    description: "The last export_video, export_versions or export_projects: running (fraction done, eta seconds), done (path, bytes, seconds) or failed (message).",
    inputSchema: obj(),
    call: (h) => appJson(h.exportStatus() ?? { state: "none" }),
  },
];

// Speech: the voice, its pace, precision and finish (state/tts.ts).
const VOICE_IDS = VOICES.map((v) => v.id).join(", ");
const VOICE: JsonSchema = { type: "string", description: `Voice id (list_catalog section voices), or a blend ("af_heart:60,af_bella:40"); default ${DEFAULT_VOICE}` };
const SPEED: JsonSchema = { type: "number", minimum: 0.5, maximum: 2, description: "1 is the model's own pace; kept as given. Default: chosen per line to land on its words a second (Heart narrates at 0.6-0.9)" };
const WPS: JsonSchema = { type: "array", items: { type: "number", minimum: 1, maximum: 5 }, description: "[lowest, highest] words a second over each line's speech, first word to last, its pause marks out (narration [2.3, 2.8]); held exactly as given, whatever the pace; the speed is chosen to land on it" };
const READ_AS_SCHEMA: JsonSchema = { type: "string", enum: READ_AS, description: `The kind of read, whose words a second lines land on: ${READ_AS.map((k) => `${k} ${PACE_BANDS[k].join("-")}`).join(", ")} (default narration)` };
const PRONOUNCE: JsonSchema = { type: "object", description: 'Words respelled for the voice only (whole words, case as written), each to the text the voice reads: {"MCP": "M C P", "OpenFrame": "Open Frame"}' };
const QUALITY: JsonSchema = { type: "string", enum: ["best", "draft"], description: "best: full-precision weights (default; on WebGPU, or on the CPU about as fast as draft); draft: 8-bit weights, a quarter of the download" };
const FINISH: JsonSchema = { type: "string", enum: ["natural", "clean", "raw"], description: "natural (default): a recorded read's pauses, EQ, one loudness, room tone, the voice compressor and a touch of room; clean: one loudness and faded edges, nothing added; raw: the model's read, trimmed" };
const PACE: JsonSchema = { type: "string", enum: ["slow", "normal", "fast"], description: "The pace the line is meant to have, kept with it: slow (an end-card tagline, a dramatic beat) or fast moves its kind's words a second half a word down or up, for the read and the review, and a slow line is read no faster than speed 1; a words_per_second given wins over it (default normal)" };

// The local AI tools: analysis on this machine, then one undoable edit each
// ([[AI tools]], ADR-019). They take a while on long clips.
const clipId = { type: "string", description: "Video or audio clip id" } as const;
const spokenLanguage = { type: "string", description: "Language spoken, such as es or spanish; auto hears which it is. Default: as the file was last heard, else the app's choice (English until someone changes it)" } as const;
const sensitivity = { type: "number", minimum: 0, maximum: 1, description: "0..1, default 0.5" } as const;
APP_TOOLS.push(
  {
    name: "remove_silences",
    description: "Cut the silent pauses from a talking clip, closing the gaps; fillers true cuts its um, hmm and ah too. One undo step. Answers the source ranges cut and the seconds saved. Whisper does not write down \"uh\", so those stay. Then punch_in_cuts hides the jump cuts left behind.",
    inputSchema: obj({ clip_id: clipId, fillers: { type: "boolean", description: "Also hear the clip and cut its filler words, in the same edit (default false)" }, sensitivity, min_silence: { type: "number", minimum: 0, description: "Shortest pause to cut, seconds (default 0.4)" }, padding: { type: "number", minimum: 0, description: "Kept around speech, seconds (default 0.1)" } }, ["clip_id"]),
    call: async (h, a) => {
      const before = h.describe();
      const r = (await h.ai("removeSilences", String(a.clip_id), given({ sensitivity: a.sensitivity, minSilence: a.min_silence, padding: a.padding, fillers: a.fillers }))) as object;
      // The pieces it left are new clips, with ids the next call needs.
      return json({ ...(appAnswer(r) as object), ...(describeChanges(before, h.describe()) as object) });
    },
  },
  {
    name: "auto_captions",
    description: "Caption what the people on the timeline say, using local Whisper and the shared source transcript. Cut clips map their words onto the cut timeline. Spoken voiceovers keep their script spelling. One undo step; refuses when no project or no speech is present. Hears only played source windows plus 3 s context per edge. Answers count, track_id, first and last captions, seconds covered, words heard, audio_seconds actually heard, hearing elapsed_seconds, language and model (default base.en, English); detail full includes every caption. Reversed and speed-curved speech is currently excluded; flatten it first.",
    inputSchema: obj({
      replace: { type: "boolean", description: "Remove existing captions first (default true)" },
      words_per_caption: { type: "integer", minimum: 1, maximum: 3, description: "Words per caption, with spoken-word times for highlight; omitted makes whole readable lines (or what the look is made for: quiet one word, stack three)" },
      start: { type: "number", minimum: 0, description: "Start of the timeline stretch in seconds (default 0)" },
      end: { type: "number", minimum: 0, description: "End of the timeline stretch in seconds (default timeline end)" },
      style: TEXT_STYLE_SCHEMA,
      y: { type: "number", description: "Vertical offset from canvas center, a fraction of its height" },
      look: { type: "string", enum: Object.keys(CAPTION_LOOKS), description: "Caption look, as set_caption_look takes it; style and y override it" },
      language: spokenLanguage,
      translate: { type: "boolean", description: "Write the captions in English whatever is spoken (default false). Machine translation: read it before it is published" },
      model: { type: "string", enum: ["onnx-community/whisper-tiny.en_timestamped", "onnx-community/whisper-base.en_timestamped", "onnx-community/whisper-small.en_timestamped", "onnx-community/whisper-base_timestamped", "onnx-community/whisper-small_timestamped"], description: "Whisper model offered by the Captions panel; default balanced English (base.en). Accurate English (small.en) is available for consequential word errors; review names and technical vocabulary" },
      track_ids: { type: "array", items: { type: "string" }, description: "Only speech on these tracks; default audible tracks except music and effects roles" },
      detail: { type: "string", enum: ["summary", "full"], description: "full answers every caption's text, start and end; default summary" },
    }),
    call: async (h, a) => appJson(await h.ai("autoCaptions", "", a)),
  },
  {
    name: "get_transcript",
    description: "Hear a video or audio clip's speech on this machine (Whisper) and return what is said with source-second times: sentences (each with its text, where it starts and ends in the file, and pause_after, the breath before the next one: the place to cut), and every word. Choose the lines to keep by sentence, then cut with cut_ranges from one sentence's end to the next kept one's start (Premiere's text-based editing); words false answers the sentences alone, a few hundred bytes a minute instead of several thousand. Hears only the clip's source window plus 3 s context per edge, merging cached windows. Reports audio_seconds actually heard (0 when cached), hearing elapsed_seconds, language and model (default base.en, English). Times are pulled onto the sound, so they are good to about 0.1 s in clean speech, less under music; check_project names a cut that goes through a word. With query it searches instead: the sentences that say it, in every file heard so far (in this project or another), best first, each with its file and source seconds (add_media_clip's in, and end minus start its duration); found counts them all; not_heard lists the files it could not look in, to hear first with asset_id.",
    inputSchema: obj({ query: { type: "string", description: "Search what is said instead of reading it: words in any order (a word is also found by its beginning); \"quoted\" words must stand together. Never starts hearing, and searches the language chosen in Captions or the one a file was last heard in" }, limit: { type: "integer", minimum: 1, maximum: 100, description: "With query: most sentences (default 30)" }, clip_id: clipId, asset_id: { type: "string", description: "Instead of a clip: a file in the project, read before any of it is placed (to choose make_short's start and end)" }, start: { type: "number", minimum: 0, description: "With asset_id: source seconds to read from; default 0" }, end: { type: "number", minimum: 0, description: "With asset_id: source seconds to read to; default the file's end" }, language: spokenLanguage, words: { type: "boolean", description: "false: the sentences alone (default true: every word too)" } }),
    call: async (h, a) => {
      if (a.query !== undefined) {
        if (a.clip_id) throw new Error("query searches files: give asset_id for one, or neither for all of them");
        return appJson(await h.ai("findSpeech", "", given({ query: a.query, assetId: a.asset_id, limit: a.limit })));
      }
      if (!a.clip_id === !a.asset_id) throw new Error("give clip_id (a clip on the timeline) or asset_id (a file), one of them");
      const r = (await h.ai("clipTranscript", String(a.clip_id ?? ""), given({ assetId: a.asset_id, from: a.start, to: a.end, language: a.language }))) as { words?: { text: string; start: number; end: number }[] };
      const { words = [], ...rest } = r;
      return appJson({ ...rest, sentences: sentencesOf(words), ...(a.words === false ? {} : { words }) });
    },
  },
  {
    name: "remove_filler_words",
    description: "Transcribe a clip's speech on this machine (Whisper) and cut its filler words (um, hmm, ah) with the hesitation around each, closing the gaps (one undo step). Whisper does not transcribe \"uh\", so those stay. Returns the source ranges cut, filler words, and heard (all words heard in the clip); it shares get_transcript's clip-window hearing and cached words. Reports audio_seconds, elapsed_seconds and model.",
    inputSchema: obj({ clip_id: clipId, model: { type: "string", description: "Whisper model id (default onnx-community/whisper-base.en_timestamped)" } }, ["clip_id"]),
    call: async (h, a) => appJson(await h.ai("removeFillers", String(a.clip_id), given({ model: a.model }))),
  },
  {
    name: "split_scenes",
    description: "Find every shot change in a video clip and split there (or drop markers). Returns the cut times in source seconds.",
    inputSchema: obj({ clip_id: clipId, sensitivity, output: { type: "string", enum: ["split", "markers"], description: "Default split" } }, ["clip_id"]),
    call: async (h, a) => appJson(await h.ai("splitScenes", String(a.clip_id), given({ sensitivity: a.sensitivity, output: a.output }))),
  },
  {
    name: "mark_beats",
    description: "Mark a music clip's beats (every Nth) with Beat markers, from the whole song's reading (analyze_music's beats, read through the grid set_music_grid gave the file), placed where the clip plays them: trimmed, moved or sped up, the markers stand on the song's beats, and they follow the clip through later edits, replacing its earlier Beat markers. Answers bpm as the clip plays it (file_bpm, the file's own, when it is sped up or slowed), the beats marked in timeline seconds and how many markers it added (0 when they were there already: a second call replaces them, never doubles them).",
    inputSchema: obj({ clip_id: clipId, every: { type: "integer", enum: [1, 2, 4], description: "Marker on every Nth beat (default 1)" } }, ["clip_id"]),
    call: async (h, a) => appJson(await h.ai("markBeats", String(a.clip_id), given({ every: a.every }))),
  },
  {
    name: "normalize_loudness",
    description:
      "Measure clips' loudness (EBU R128) and set their volume to reach a target without their true peak passing the ceiling (-1 dBTP; -2 for ATSC). Each clip answers lufs (what it measured before), gain_db (what was applied) and now_lufs (where that leaves it); limited_by says when the peak ceiling held it short of the target. -14 LUFS suits social video, -16 podcasts, -23 European broadcast, -24 US TV. spec names a delivery spec instead (its target and ceiling). A ducked clip keeps its duck: its volume keys scale so the loudest is the new level. Each clip is measured alone through its pitch, filters, saturation, ring modulation, compressor, fades and effect tails, using the export mixer at unit clip gain (track/master faders excluded). measure_loudness checks the mix.",
    inputSchema: obj(
      {
        clip_ids: { type: "array", items: { type: "string" }, description: "Video or audio clip ids" },
        target: { type: "number", minimum: -40, maximum: -5, description: "LUFS, default -14" },
        spec: { type: "string", enum: SPEC_IDS, description: "online (-14 LUFS, -1 dBTP), ebu_r128 (-23 LUFS, -1 dBTP) or atsc_a85 (-24 LKFS, -2 dBTP); overrides target" },
      },
      ["clip_ids"],
    ),
    call: async (h, a) => {
      const r = await h.ai("normalizeLoudness", (a.clip_ids as unknown[]).map(String), given({ target: a.target, spec: a.spec }));
      // lufs is what the clip measured before the gain: read alone it looked
      // like a missed target. now_lufs is where the gain leaves it.
      return appJson(Array.isArray(r) ? r.map((x: { lufs?: number; gain?: number }) => (typeof x.lufs === "number" && typeof x.gain === "number" && x.gain > 0 ? { ...x, now_lufs: +(x.lufs + 20 * Math.log10(x.gain)).toFixed(2) } : x)) : r);
    },
  },
  // ---- delivery (ADR-061) --------------------------------------------------------
  {
    name: "measure_loudness",
    description:
      "Measure the mix the way export renders it (48 kHz stereo, every clip's effects, tails and fades) and check it against a delivery spec before exporting. Answers integrated_lufs (BS.1770), loudness_range_lu (EBU Tech 3342 LRA) with range (the LRA against what kind usually spans: film 5-15 LU, ad 3-8, social 3-10, podcast 3-8; a very flat or wide mix gets a note), short_term_max_lufs (loudest 3 s), momentary_max_lufs (loudest 400 ms), true_peak_dbtp (4x oversampled) and sample_peak_dbfs, then pass and the problems against spec: online (-14 LUFS ±1, at most -1 dBTP: YouTube, Spotify, TikTok), ebu_r128 (-23 LUFS ±0.5, at most -1 dBTP: European broadcast) or atsc_a85 (-24 LKFS ±2, at most -2 dBTP: US TV); all three when spec is left out. loudness measures what export_video with that loudness delivers (the mix raised or lowered, its true peak held by the limiter), so a failing mix can be checked as exported: {spec: \"ebu_r128\", loudness: -23}. by_track measures each audio track alone as mixed (integrated, loudest three seconds, LRA) and, with a Voiceover track and music, the voice over the music in three named windows that differ by design: program (the whole stretch, music between lines included), speech (while the voice speaks, its lines together) and per_line (each line alone: lowest, median, highest, and where the lowest is). start and end (timeline seconds) measure part of it. It takes about a quarter of the mix's length to run (a 60 s mix, some 15 s), twice that with loudness.",
    inputSchema: obj({
      by_track: { type: "boolean", description: "Each audio track measured alone as mixed (before master normalization), with its role (describe_project names each track's; edit_track update sets one), and the voice's margin over the music (the dialog and music tracks, by role) by window: program, speech and per_line" },
      per_second: { type: "boolean", description: "With by_track, each track's three-second loudness every second too (long; default false: summaries only)" },
      kind: { type: "string", enum: PROGRAM_KINDS, description: "What the mix is for, to judge its loudness range: film (documentary, brand film), ad, social, podcast, explainer (one voice leading over a ducked bed: a tutorial, a narrated demo or product explainer) or any (default)" },
      spec: { type: "string", enum: SPEC_IDS, description: "Delivery spec to check; default all three" },
      loudness: { type: "number", minimum: -40, maximum: -5, description: "Measure as export_video with this loudness (LUFS) delivers it; default as mixed" },
      start: { type: "number", minimum: 0, description: "Timeline seconds, default 0" },
      end: { type: "number", minimum: 0, description: "Timeline seconds, default the end" },
    }),
    call: async (h, a) => appJson(await h.ai("loudnessReport", a.spec === undefined ? "" : String(a.spec), given({ loudness: a.loudness, start: a.start, end: a.end, by_track: a.by_track, per_second: a.per_second, kind: a.kind }))),
  },
  {
    name: "duck_under_speech",
    description:
      `Lower music wherever the other clips with sound under it (inside compound clips too) have speech, as editable volume keyframes: one clip (clip_id), or every clip of a music track as one bed (track_id: a song cut into pieces is ducked in one call, a line across a cut dipping on both sides). A voice's balance over music depends on the window it is measured in, and the answer names it: speech (while the voice speaks, every line from its first word to its last, together) and line (each line alone); measure_loudness by_track also gives program (the whole stretch, music between lines included, which reads lower). voice_above_music_lu aims the voice that many LU over the music in the speech window; min_line_lu holds every line to at least that many LU over the music, each line's dip as deep as it needs (with voice_above_music_lu, or depth, as the usual dip); max_line_lu holds every line to at most that many, a line over a quiet passage dipping less (never raised over its volume), so a quiet intro or a last hit is not emptied: by default ${LINE_CEILING_LU} LU (or 3 over voice_above_music_lu or min_line_lu, when higher) whenever any of the three is given, and never under voice_above_music_lu (lines each under it cannot sit over it together); a line held under the ceiling moves the others so the lines together stay on voice_above_music_lu. All are measured again on the rendered stems; met is false for any measured line outside the requested bounds, including an infeasible ceiling when the bed is already too quiet at zero dip; balance answers the speech window's numbers, target and met, and per_line the lines' lowest, median and highest margins, the minimum and ceiling held to, and each line with its own dip. When the speech-window voice is under -23 LUFS or the dip exceeds 20 dB, a note names the quiet dialog clips and suggests normalize_loudness target -16 before ducking. Plain depth lowers by that many dB without measuring. Between lines: a pause shorter than min_gap (default ${DUCK_MIN_GAP} s) stays down so the music does not pump, and so does the music before a first line or after a last one that close to its start or end (no blip); a longer pause comes back up over release (default ${DUCK_RELEASE} s) and dips again 0.1 s before the next line. open_at brings the music up on chosen moments whatever their pause: timeline seconds, or marker labels ("Drop": every marker so labeled, as analyze_music marks a song's drops), so a drop between lines plays at the music's level; a moment inside a line stays down under the voice. The answer lists the pauses held down (held, seconds), each open_at moment with where the music is up around it (up) or the line it falls in (inside_line), and notes a drop marker the music stays down through. Volume keys made by hand (added or changed since the last duck: a lift on a drop, a hold before a hit) are kept wherever no line speaks, in place of the duck's own in that pause, the duck's level held at the lines either side; one under a line is replaced, and hand_keys lists both. The music keeps how it was ducked: a voice line that changes later (retake_voiceover) dips it again the same way, and an edit that moves a line under it, or moves the music and its dips (cut_music, move_clip), says so.`,
    inputSchema: obj({
      clip_id: { type: "string", description: "The music clip (or give track_id)" },
      track_id: { type: "string", description: "A music track: every clip with sound on it ducked as one bed, instead of clip_id" },
      voice_above_music_lu: { type: "number", minimum: 0, maximum: 30, description: "LU the voice sits over the music while it speaks (all lines together; 10-15 for a promo); measured and met, overrides depth" },
      min_line_lu: { type: "number", minimum: 0, maximum: 30, description: "LU every line sits over the music at least (each line alone, its first word to its last); a line short of it dips deeper, measured and met" },
      max_line_lu: { type: "number", minimum: 0, maximum: 30, description: `LU every line sits over the music at most; a line past it dips less, measured and met (default ${LINE_CEILING_LU}, or 3 over voice_above_music_lu or min_line_lu when higher)` },
      depth: { type: "number", minimum: 1, maximum: 40, description: "dB to lower, default 12; with min_line_lu alone, the least dip under every line (default none)" },
      open_at: { type: "array", items: { description: "Timeline seconds (a number) or a marker label (a string)" }, description: 'Moments the music comes up at between lines: timeline seconds, or marker labels ("Drop": every marker so labeled); default none' },
      min_gap: { type: "number", minimum: 0.2, maximum: 10, description: `Seconds a pause between lines must last for the music to come up (default ${DUCK_MIN_GAP}: shorter pauses stay down, so the music does not pump)` },
      release: { type: "number", minimum: 0.05, maximum: 3, description: `Seconds the music takes to come back up after a line (default ${DUCK_RELEASE})` },
    }),
    call: async (h, a) => {
      if ((a.clip_id === undefined) === (a.track_id === undefined)) throw new Error("Give clip_id (one music clip) or track_id (every clip on a music track).");
      return appJson(await h.ai("duckUnderSpeech", a.clip_id === undefined ? "" : String(a.clip_id), given({ depth: a.depth, voice_above_music_lu: a.voice_above_music_lu, min_line_lu: a.min_line_lu, max_line_lu: a.max_line_lu, track_id: a.track_id, open_at: a.open_at, min_gap: a.min_gap, release: a.release })));
    },
  },
  {
    name: "reduce_noise",
    description: "Take the noise behind a voice (traffic, crowds, wind, music, room tone, hiss) out of a clip's sound on this computer; the clip then plays a cleaned copy (a video's sound is extracted to an audio clip first). remove voice does the opposite: the background stays, the voice goes. For sound that is not speech, remove steady takes out only hiss and hum and keeps the rest. The first use downloads a 9 MB model; remove steady needs none.",
    inputSchema: obj({ clip_id: clipId, strength: { type: "number", minimum: 0, maximum: 1, description: "0.5 gentle, 0.75 default, 1 strong" }, remove: { type: "string", enum: ["background", "voice", "steady"], description: "background (default): everything but the voice; voice: the voice, keeping the background; steady: only hiss and hum, for music and other sounds" } }, ["clip_id"]),
    call: async (h, a) => appJson(await h.ai("reduceNoise", String(a.clip_id), given({ strength: a.strength, remove: a.remove }))),
  },
  {
    name: "sync_audio",
    description:
      "Line up a separately recorded sound (a lav, a recorder) with the camera clip of the same take by matching their waveforms on this computer (CapCut's Sync video and audio, Resolve's Auto Sync Audio), then move the audio clip into sync, exact to the sample (one undo step; sound before 0 is trimmed off its head). Answers the offset (audio source seconds minus video source seconds) and a confidence; refuses when the sounds do not clearly match. A second camera syncs the same way, for switch_angles: clip_id its video clip (on a track above the main one, never on the main track) and video_clip_id the camera it lines up with.",
    inputSchema: obj(
      {
        clip_id: { type: "string", description: "The audio clip to move; or a second camera's video clip, with video_clip_id" },
        video_clip_id: { type: "string", description: "The camera clip; default the video with sound that plays with it longest (required when clip_id is a video)" },
        mute_camera: { type: "boolean", description: "Set the video's volume to 0 (default false)" },
      },
      ["clip_id"],
    ),
    call: async (h, a) => appJson(await h.ai("syncAudio", String(a.clip_id), given({ videoId: a.video_clip_id, muteCamera: a.mute_camera }))),
  },
  {
    name: "stabilize_clip",
    description: "Smooth a shaky video clip on this computer (CapCut's Stabilize): measures how the camera shifted, rolled and zoomed and puts each frame on a smooth path, zoomed just enough to hide the edges (the answer's zoom: 1.08 is 8%). A meant pan, tilt or push-in stays. level: least-crop, recommended (default), most-stable, or off to remove it.",
    inputSchema: obj({ clip_id: clipId, level: { type: "string", enum: ["least-crop", "recommended", "most-stable", "off"], description: "How strongly to smooth" } }, ["clip_id"]),
    call: async (h, a) => appJson(await h.ai("stabilizeClip", String(a.clip_id), given({ level: a.level }))),
  },
  {
    name: "deflicker_clip",
    description: "Even out a video clip's brightness that pumps from frame to frame, from mains light or a time lapse's changing exposure, on this computer: measures the light most of the picture shares, frame by frame, and puts it on a smooth path. Fades, a lamp switched on, cuts and single flashes stay; flashes that come more than three times in two seconds are flicker. Answers flicker_percent, how far the light strayed, left_percent, how far it still does, flashes, how many were left as filmed, and changed: false when nothing was evened out. It corrects the picture as a whole: the dark bands a rolling shutter draws under mains light stay. off: true removes the correction.",
    inputSchema: obj({ clip_id: clipId, off: { type: "boolean", description: "Remove the correction" } }, ["clip_id"]),
    call: async (h, a) => appJson(await h.ai("deflickerClip", String(a.clip_id), given({ off: a.off }))),
  },
  {
    name: "hide_faces",
    description: "Hide every face it finds in a video or picture file (a photo, or all of a GIF) under a strong blur or blocks, on this computer. The covers belong to the file: every clip of it, cut, copied, sped up, in a compound clip, another version or a project made from it, shows and exports them, and no setting makes them weaker. It looks through all the footage the project's clips of that file show, and a second past their ends; footage nobody looked at is covered whole, and check_project says so: call again after letting a clip out further, which looks only at what is new, or after the file was replaced by another. It can miss a face (turned away, small, dark, covered), so look before you call it done: preview_frames over none_found, the seconds with no cover, and over maybe, what looked a little like a face and was left. faces counts one person again in every shot; covers lists them with where each is at its second `at`: uncover takes those over no face off by name. Where two people pass each other or one moves too fast to follow, one person has several covers in a shot. bare_exports counts exports still in the queue from before, which show these faces: export those again. For a face it missed: an adjustment clip with a blur and a round mask (set_mask), then call_tool track_motion with mask. The file on disk is not altered: other editors, and a timeline or a folder handed over (call_tool export_timeline, call_tool collect_project), get it with its faces bare.",
    inputSchema: obj({ clip_id: clipId, style: { type: "string", enum: ["blur", "pixelate"], description: "What covers a face, both as strong (default the one the file has, else blur)" }, uncover: { type: "array", items: { type: "string" }, description: "The covers to take off, by their face in covers; the rest go back on, so [] puts all back. Looks at nothing new" }, off: { type: "boolean", description: "Show every face of the file again" } }, ["clip_id"]),
    call: async (h, a) => appJson(await h.ai("hideFaces", String(a.clip_id), given({ style: a.style, uncover: a.uncover, off: a.off }))),
  },
  {
    name: "track_motion",
    description:
      "Pin a title, sticker or picture to a moving subject in the video under it (CapCut's Tracking): follows the subject from `at` to the end of the shorter clip on this computer and writes the layer's position keyframes, keeping the layer's offset from the subject. With size it grows and shrinks with the subject as well (a label on something that comes closer), with turn it turns with it. box is the subject in fractions of the video's picture (x, y its top-left corner); without it, a box around the layer's own center. mask keeps one of the clip's masks on what it covers instead, growing, shrinking and turning with it, so a blur or a grade stays on a face or a sign; the clip may then be an adjustment layer. With mask, size or turn the answer's keyed names the numbers that got keyframes: x and y alone when the subject kept its size and angle. It stops where the shot does: cut_at in the answer is the timeline second of that cut, or the middle of a dissolve or fade, and nothing is written from there on, so call again for the next shot with at there, or at next_at where the answer has it (the end of the dissolve; null when the clip ends before another whole shot). One undoable edit.",
    inputSchema: obj(
      {
        clip_id: { type: "string", description: "The layer to pin (title, sticker, picture or video), or the clip with the mask" },
        at: { type: "number", minimum: 0, description: "Timeline seconds to start from; default the playhead" },
        box: { ...obj({ x: { type: "number", description: "Left edge, a fraction of the picture's width" }, y: { type: "number", description: "Top edge, a fraction of its height" }, w: { type: "number", description: "Width, a fraction of the picture's width" }, h: { type: "number", description: "Height, a fraction of its height" } }, ["x", "y", "w", "h"]), description: "The subject, as a rectangle of the video's picture" },
        video_clip_id: { type: "string", description: "The video to follow; default the one under the layer (main track first)" },
        mask: { type: "integer", minimum: 1, description: "Move, size and turn this mask of the clip, not the clip: 1 the first. The subject is what the mask covers unless box says; a video's own mask follows its own picture" },
        size: { type: "boolean", description: "The layer grows and shrinks with the subject too (default false; a mask always does)" },
        turn: { type: "boolean", description: "The layer turns with the subject too (default false; a mask always does)" },
      },
      ["clip_id"],
    ),
    call: async (h, a) => appJson(await h.ai("trackMotion", String(a.clip_id), given({ at: a.at, box: a.box, videoId: a.video_clip_id, mask: a.mask, size: a.size, turn: a.turn }))),
  },
  {
    name: "add_sound_effect",
    description: `Add built-in sound effects, made on this computer, at a second or ending on one. They are ${Object.entries(SFX).map(([k, x]) => `${k} (${x.label}, ${x.seconds} s)`).join(", ")}. One lands at \`start\` (default the playhead), or so that it ENDS at \`end_at\`: a riser or reverse cymbal then peaks exactly there (put end_at on the drop or a cut); a hit, boom or sub drop goes at the beat with start. They land on the effects stem: an SFX track (made the first time, reused after; overlapping sounds get a second SFX track), never a gap on the voiceover or the music; track_id puts them on a track of your own. \`sounds\` places many at once, as one undo step: a whoosh on every cut of a montage in one call (it cannot go in batch). Each file is made once per project and reused. add_ambience lays continuous natural sound (wind, water, rain, city, a rocket's rumble, room tone). Answers the new clip ids.`,
    inputSchema: obj({
      name: { type: "string", enum: Object.keys(SFX), description: "Which effect (list_catalog section sound_effects has their lengths)" },
      start: { type: "number", minimum: 0, description: "Timeline seconds the sound starts" },
      end_at: { type: "number", minimum: 0, description: "Timeline seconds the sound ends instead (start = end_at - its length)" },
      volume: { type: "number", minimum: 0, maximum: 4, description: "Gain, 1 as made (0.5 is about -6 dB, 0.25 -12 dB); default 1" },
      track_id: { type: "string", description: "An audio track to put them on (default the SFX track); where a sound would overlap one there, a new track of its role just below" },
      sounds: {
        type: "array",
        description: "Many sounds in one call instead of name: each with its own name, start or end_at, volume and track_id",
        items: obj(
          {
            name: { type: "string", enum: Object.keys(SFX), description: "Which effect" },
            start: { type: "number", minimum: 0, description: "Timeline seconds it starts (default the playhead)" },
            end_at: { type: "number", minimum: 0, description: "Timeline seconds it ends instead" },
            volume: { type: "number", minimum: 0, maximum: 4, description: "Gain, default 1" },
            track_id: { type: "string", description: "Its audio track; default the call's track_id, else the SFX track" },
          },
          ["name"],
        ),
      },
    }),
    call: async (h, a) => {
      if ((a.name === undefined) === (a.sounds === undefined)) throw new Error("give name (one sound) or sounds (a list), not both");
      const list = (a.sounds ?? [a]) as { name: string; start?: number; end_at?: number; volume?: number; track_id?: string }[];
      if (!list.length) throw new Error("sounds needs at least one sound");
      const before = h.describe();
      const cues = list.map((x) => given({ name: x.name, at: x.start, endAt: x.end_at, volume: x.volume, trackId: x.track_id ?? a.track_id }));
      const r = (await h.ai("addSoundEffects", "", { sounds: cues })) as { clipIds: string[] };
      const ids = a.sounds === undefined ? { clip_id: r.clipIds[0] } : { clip_ids: r.clipIds };
      return json({ ...ids, ...(describeChanges(before, h.describe()) as object) });
    },
  },
  {
    name: "add_ambience",
    description: `Lay continuous natural sound under the pictures, made on this computer (no recordings, nothing downloaded): ${AMBIENCE_IDS.map((k) => `${k} (${AMBIENCE[k].blurb})`).join("; ")}. It runs from start (default the playhead) to end, or for length seconds (default to the end of the timeline), faded in and out (fade_in 1 s and fade_out 1.5 s by default), on the Ambience track (made the first time, reused after; never the voiceover, the music or the effects). Each bed moves slowly and at random as a recording does (gusts, waves arriving every 7 to 13 s, cars passing near and far) and its file loops without a seam; a bed past ${BED_MAX_SECONDS} s repeats it. Made at a level that sits under a voice with volume 1 (about -27 LUFS; the rocket -21, room tone -46): volume 0.5 is 6 dB quieter. The same name and seed reuse the file; another seed is another take. preview_audio with solo ambience hears it. Answers the clip ids, the file's asset id and the track. It cannot go in batch.`,
    inputSchema: obj(
      {
        name: { type: "string", enum: AMBIENCE_IDS, description: "Which bed (list_catalog section ambience describes each)" },
        start: { type: "number", minimum: 0, description: "Timeline seconds it starts; default the playhead" },
        end: { type: "number", minimum: 0, description: "Timeline seconds it ends; default the end of the timeline" },
        length: { type: "number", minimum: 0.5, description: "Seconds it lasts, instead of end" },
        fade_in: { type: "number", minimum: 0, description: "Seconds it fades in over; default 1" },
        fade_out: { type: "number", minimum: 0, description: "Seconds it fades out over; default 1.5" },
        volume: { type: "number", minimum: 0, maximum: 4, description: "Gain, 1 as made (0.5 is about -6 dB); default 1" },
        seed: { type: "integer", minimum: 1, description: "Another take of the same bed (default 1)" },
        track_id: { type: "string", description: "An audio track to put it on; default the Ambience track" },
      },
      ["name"],
    ),
    call: async (h, a) => {
      if (a.end !== undefined && a.length !== undefined) throw new Error("give end or length, not both");
      const before = h.describe();
      const r = (await h.ai("addAmbience", "", given({ name: a.name, start: a.start, end: a.end, length: a.length, fadeIn: a.fade_in, fadeOut: a.fade_out, volume: a.volume, seed: a.seed, trackId: a.track_id }))) as object;
      return json({ ...(appAnswer(r) as object), ...(describeChanges(before, h.describe()) as object) });
    },
  },
  {
    name: "auto_reframe",
    description:
      "Frame every wide shot of a timeline on its subject in a tall or square canvas and follow it, in one call: the canvas takes the ratio (its short side kept) and each clip fills it. Finds the subject by itself on this computer, faces first, no box needed: give clip_id for one clip, clip_ids for several, or neither for the whole main track. A subject that stays put gets a still frame, one that moves gets a few smooth position keyframes, each shot inside a clip its own framing on its hard cuts, and black bars burned into a file are left out. Answers how sure it is of each clip and look_at, the few to check: look with preview_frames at those times, and correct a wrong one with box, or set_param transform.x. Clips framed by hand are left alone and listed in skipped, unless replace. One undoable edit.",
    inputSchema: obj(
      {
        clip_id: { type: "string", description: "One video or picture clip" },
        clip_ids: { type: "array", items: { type: "string" }, description: "Several clips; without these or clip_id, every video and picture on the main track" },
        ratio: { type: "string", enum: ["9:16", "1:1", "4:5", "keep"], description: "Canvas shape; keep reframes in the current one" },
        zoom: { type: "number", minimum: 1, maximum: 4, description: "Closer than just covering the canvas, times that size (default 1)" },
        replace: { type: "boolean", description: "Also reframe clips someone framed by hand (default false)" },
        box: { ...obj({ x: { type: "number", description: "Left edge, a fraction of the picture's width" }, y: { type: "number", description: "Top edge, a fraction of its height" }, w: { type: "number", description: "Width, a fraction of the picture's width" }, h: { type: "number", description: "Height, a fraction of its height" } }, ["x", "y", "w", "h"]), description: "With clip_id: follow what is in this rectangle of the picture on the clip's first frame, instead of finding the subject" },
      },
      [],
    ),
    call: async (h, a) => {
      if (a.clip_id !== undefined && a.clip_ids !== undefined) throw new Error("give clip_id or clip_ids, not both");
      if (a.box !== undefined && a.zoom !== undefined) throw new Error("box follows at the size that covers the canvas; zoom is for the subject found without one");
      return appJson(await h.ai("reframeClip", String(a.clip_id ?? ""), given({ clipIds: a.clip_ids, ratio: a.ratio, zoom: a.zoom, replace: a.replace, box: a.box })));
    },
  },  // ---- music: an original score (lib/music) ----
  {
    name: "generate_music",
    description: `Compose and render an original, royalty-free score on this computer (no samples, nothing downloaded; about 10-15 s for a minute of music), imported as a WAV and placed on an audio track. The same arguments and seed give the same music. Styles: ${STYLE_IDS.map((id) => `${id} (${STYLES[id].label}: ${STYLES[id].blurb}; ${STYLES[id].bpm} BPM)`).join("; ")}. Give a length, or sections to fit the edit: [{name: "intro", bars: 4}, {name: "build", bars: 4}, {name: "drop", at: 8}, {name: "breakdown", bars: 4}, {name: "drop"}, {name: "outro", end_at: 56}]; names set what plays (intro, verse, build, drop/chorus/climax, breakdown/bridge, outro); times (at, end_at, seconds, length) land on bar lines by nudging the tempo (at most max_nudge), and fit says how close each came. Mastered to loudness (-14 LUFS) with the true peak under -1 dBTP. ending ring lets the final chord ring out over the last section (an outro: the final hit lands on its first beat, the end card's moment); stop ends on a short hit. stems also imports drums, bass, harmony and lead (they add up to the mix); place stems puts those on four grouped tracks instead of the mix. Answers the cue sheet in timeline seconds: bpm, key, chords, the beat and bar lengths with counts of each (detail full lists every bar and beat), the sections, the drops, final_hit, breaths (silences before drops), cut_points (drop, section, phrase, bar), fit, measured loudness and spectrum, the new asset and clip ids. markers adds analyze_music's markers. plan_only answers the same cue sheet without rendering: plan first, then generate with the seed it names. Placing and marking is one undo step (the files stay in the media); it cannot go in batch.`,
    inputSchema: musicSchema(true),
    call: async (h, a) => {
      const { detail, ...rest } = a;
      return appJson(cueAnswer((await h.ai("generateMusic", "", rest)) as Parameters<typeof cueAnswer>[0], detail));
    },
  },
  {
    name: "plan_music",
    description: "The cue sheet generate_music would answer for these arguments, at once and without rendering or changing anything: the tempo after fitting, every section's start and end, the bar and beat grid (detail full lists every bar and beat), drops, final_hit, cut_points and how each asked-for time fit, plus the chord of every bar. Use it to try section lengths and times against the edit, then call generate_music with the same arguments and the seed it answers.",
    inputSchema: musicSchema(false),
    call: (_h, a) => {
      const { detail, ...rest } = a;
      return appJson(cueAnswer(planMusicAnswer(rest), detail));
    },
  },
  // ---- epic edits: the music's structure (lib/analysis/beats.ts musicStructure) ----
  {
    name: "analyze_music",
    description:
      "Read a music clip's structure on this computer, as Final Cut's beat grid shows it (song parts, bars, beats), to cut to. It answers bpm; grid, the beats as an even grid (first_beat, beat_seconds, bar_seconds, and off_grid: the beats more than 25 ms off it); downbeats (each bar's first beat, 4 beats a bar, from the whole song's kick, backbeat, chords and parts); phrases (every 4 bars); sections, each {start, end, label, energy} with label intro, verse, build, drop, breakdown or outro and energy 0..1 (1 the loudest part); drops (every qualifying rise after a dip) and drop (the biggest the clip plays, or null); counts of beats, bars, phrases and hits. detail full also lists every beat (beats), each beat's energy 0..1 (beat_energy) and hits (strong onsets on or off the beat: drum hits, stabs), about 2-3 KB a minute of music. Sections may be as short as two bars and their bounds follow bars or phrases. The whole music file is read (once; the reading is kept for every clip of it) and placed through the clip's in-point, speed and position, so a trimmed clip keeps the file's bar phase and drops; source says what was read. All times are TIMELINE seconds, inside the clip. confidence (0..1) says how sure the tempo, the bar lines and the sections are, with a note naming the hint to give when one is low. When one tempo does not hold (a tempo change, a climb, a live player), tempo_changes lists each tempo and where it starts, bpm is the longest one's, and the grid fits only that stretch: cut on Beat markers or detail full's beats, which follow every tempo. When the music's structure is known (a cue sheet, the composer's notes), give it in the file's own seconds: bpm, first_downbeat (a bar's first beat) and cues (each part's start and label) replace what would be detected. markers also drops markers: beats (label Beat), bars (Bar), phrases (Phrase), sections (each by name), drop (a Drop marker for every drop), one undo step; they follow the clip through moves, trims, splits and speed changes (a second the clip no longer plays loses its marker), and a second reading replaces the clip's own markers of those kinds instead of adding to them; cut_to_beats then cuts on them (grid bars or phrases), add_beat_hits hits them (marker_label Bar or Drop) and fit_music moves the drop. bpm is the tempo as the clip plays it (file_bpm, the file's own, when it is sped up). When the reading is wrong for good (bars between the kicks, a drop missed), correct keeps the right grid with the file, and every later reading uses it. Example: {\"clip_id\": \"c_3\", \"markers\": [\"bars\", \"drop\"]}.",
    inputSchema: obj(
      {
        clip_id: { type: "string", description: "The music clip (audio, or a video with sound)" },
        markers: { type: "array", items: { type: "string", enum: ["beats", "bars", "phrases", "sections", "drop"] }, description: "Kinds of markers to add (default none)" },
        bpm: { type: "number", minimum: 40, maximum: 240, description: "The tempo, when known: beats are tracked at it" },
        first_downbeat: { type: "number", minimum: 0, description: "A bar's first beat, in the music file's own seconds (0 for a score that starts on a bar): sets where bars start; with bpm, the whole grid" },
        cues: {
          type: "array",
          description: "The parts, when known, in the music file's own seconds: each starts at its at and runs to the next; a drop cue after another part is a drop. [{at: 0, label: 'intro'}, {at: 4, label: 'build'}, {at: 8, label: 'drop'}, {at: 32, label: 'breakdown'}, {at: 36, label: 'drop'}, {at: 48, label: 'outro'}]",
          items: obj({ at: { type: "number", minimum: 0, description: "Source seconds the part starts" }, label: { type: "string", enum: ["intro", "verse", "build", "drop", "breakdown", "outro"], description: "What the part is" } }, ["at", "label"]),
        },
        detail: { type: "string", enum: ["summary", "full"], description: "summary (default): the grid, bars, phrases, parts and drops with counts; full: also every beat, hit and beat's energy" },
      },
      ["clip_id"],
    ),
    call: async (h, a) => {
      const full = (await h.ai("analyzeMusic", String(a.clip_id), given({ markers: a.markers, bpm: a.bpm, first_downbeat: a.first_downbeat, cues: a.cues }))) as MappedMusic;
      return appJson(a.detail === "full" || !Array.isArray(full?.beats) ? full : musicSummary(full));
    },
  },
  {
    name: "remove_background",
    description:
      "Remove the background of a video clip of a person or object (CapCut's Remove BG): a segmentation model on this machine makes a matte for every frame (seconds to minutes; the first run downloads the model), then the subject plays over whatever is on the tracks below. One undoable edit; enabled turns it off and on again instantly.",
    inputSchema: obj({ clip_id: { type: "string", description: "Video clip id" } }, ["clip_id"]),
    call: async (h, a) => appJson(await h.ai("removeBackground", String(a.clip_id), {})),
  },
  {
    name: "text_to_speech",
    description: `Read a title aloud in a voice made on this computer (Kokoro), placing the voice on an audio track at the title's start, as one undo step with its speech file. With no speed given it lands on a narrator's words a second (2.3-2.8; pace slow or fast moves it half a word), its speed chosen by reading and measuring. Voices (list_catalog section voices describes each): ${VOICE_IDS}. The first use downloads the speech model.`,
    inputSchema: obj({ clip_id: { type: "string", description: "The title (text clip)" }, voice: VOICE, pace: PACE, speed: SPEED, pronounce: PRONOUNCE, quality: QUALITY, finish: FINISH }, ["clip_id"]),
    call: async (h, a) => appJson(await h.ai("textToSpeech", String(a.clip_id), given({ voice: a.voice, pace: a.pace, speed: a.speed, pronounce: a.pronounce, quality: a.quality, finish: a.finish }))),
  },
  {
    name: "add_voiceover",
    description: `Narrate a script, directed: every line is read on this computer (Kokoro), whole, and placed after the one before at its real length on a new Voiceover track, with a caption for each timed to its voice (or, with caption_words 1-3, captions a few words at a time, each word timed to the voice for the spoken-word highlight: caption_clips per line), as one undo step with its speech files. Pace: each line lands on its words a second over its speech (first word to last; the reader's pauses at commas and sentence ends in, its pause marks out, so a beat written into a line never makes its words faster): read_as narration (2.3-2.8, the default), ad (2.6-3.1) or social (2.8-3.4), moved half a word down by pace slow (and then never read faster than speed 1) or up by fast, or words_per_second [lowest, highest], per call or per line, held as given whatever the pace, except that a band never rushes long words: one whose top would say the line faster than ${CHOSEN_MAX_SPS} syllables a second moves down until it does not (seven syllables in three words read 1.64-2.14, not 2.3-2.8), and pace_note says so; with no speed given, each line is read, measured and read again at the speed that lands it (up to three reads; the audio is never stretched). A speed given is kept as given. Direct each line: a voice of its own (several speakers in one call), at (a timeline time, such as a beat or a cut; later lines follow it), pause_after (seconds before the next line; by default the line's ending sets it: 0.4 after a sentence, 0.1 after a comma, 0.6 after an ellipsis, 0.8 after a paragraph), pace slow or fast. Pauses inside a line are written in it: [pause] (0.5 s), [pause 0.4], [pause 300ms], [beat] (1 s) or <break time="0.4s"/>; the voice's own pause there is lengthened, so the sentence keeps its intonation, and the caption never shows the mark. A word cannot be marked for emphasis (the voice model has no such control; *word* stars are dropped, with a note): write it last in its phrase, where English puts the main stress, or [pause 0.2] before it. pronounce respells words for the voice only ({"MCP": "M C P", "OpenFrame": "Open Frame"}); captions keep the words as written. The natural finish (default) makes it sit like a recorded read: pauses at commas and sentence ends a reader's length, a low cut and a little presence, every line at one loudness, room tone under the pauses, faded edges, the voice compressor and a touch of room. Answers each line's start and end (placed frame bounds), seconds (the speech file's length), voice, speed, words_per_second (over its speech) and target_words_per_second, and clip ids: cut the footage to them, then review_voiceover to hear it back. Voices: ${VOICE_IDS}. The first use downloads the speech model (about 325 MB at quality best); a read takes about a second with WebGPU, several on a CPU.`,
    inputSchema: obj(
      {
        lines: {
          type: "array",
          description: "The script, one sentence or two per line (a breath each)",
          items: obj(
            {
              text: { type: "string", description: 'Words to say and show, with pause marks: [pause], [pause 0.4], [pause 300ms], [beat], <break time="0.4s"/>' },
              caption: { type: "string", description: "What the caption shows instead, when it should differ from the words spoken (20% off for 'twenty percent off', a URL)" },
              at: { type: "number", minimum: 0, description: "Timeline seconds this line starts (a beat, a cut); later lines follow it; default after the line before. A line the one before runs past starts where that one ends, and a note says so" },
              voice: { ...VOICE, description: "This line's voice (another speaker); default the call's" },
              speed: { ...SPEED, description: "This line's speed, kept as given; default the call's, or chosen to land on its words a second" },
              words_per_second: { ...WPS, description: "This line's [lowest, highest] words a second; default the call's" },
              read_as: { ...READ_AS_SCHEMA, description: "This line's kind of read (narration, ad or social), whose band it lands on: another speaker's brisk radio call among narration; default the call's" },
              pause_after: { type: "number", minimum: 0, maximum: 10, description: "Seconds of silence before the next line (overrides gap and the line's ending)" },
              paragraph: { type: "boolean", description: "This line ends a paragraph: 0.8 s before the next" },
              pace: PACE,
            },
            ["text"],
          ),
        },
        voice: { ...VOICE, description: `Voice id, or a blend of voices' styles ("af_heart:60,af_bella:40"); default ${DEFAULT_VOICE}, the most natural` },
        read_as: READ_AS_SCHEMA,
        words_per_second: WPS,
        speed: { ...SPEED, description: "Every line's speed, kept as given (1 is the model's own pace, about 4.6 syllables a second); default: chosen per line to land on its words a second" },
        pronounce: PRONOUNCE,
        start: { type: "number", minimum: 0, description: "Seconds the first line starts, default 0" },
        gap: { type: "number", minimum: 0, description: "Seconds between every pair of lines, instead of each line's ending choosing" },
        quality: QUALITY,
        finish: FINISH,
        captions: { type: "boolean", description: "A caption per line (default true)" },
        caption_words: { type: "integer", minimum: 1, maximum: 3, description: "Caption each line this many words at a time (1-3; 2 or 3 for a short's pop captions) instead of one caption a line: each word timed to the voice (heard by Whisper, its start fitted to the voice's own start and pauses), its times kept for the spoken-word highlight (caption_style.highlight); a retake captions its line the same way" },
        enhance: { type: "boolean", description: "Even out each voice with the Enhance voice compressor (default true; finish raw has none)" },
        caption_look: { type: "string", enum: Object.keys(CAPTION_LOOKS), description: "The captions' look, as set_caption_look takes it; caption_style and caption_y go over it" },
        caption_style: { ...TEXT_STYLE_SCHEMA, description: "The captions' style, as a title's style takes it" },
        caption_y: { type: "number", description: "Captions' vertical offset from center, canvas fraction (default 0.36, or 0.05 on a tall canvas, above the apps' captions and buttons)" },
      },
      ["lines"],
    ),
    call: async (h, a) => {
      const lines = (a.lines as Record<string, unknown>[]).map((l, i) => {
        try {
          return given({ text: l.text, caption: l.caption, at: l.at, voice: l.voice, speed: l.speed, wps: readBand(l.words_per_second), readAs: l.read_as, pauseAfter: l.pause_after, paragraph: l.paragraph, pace: l.pace });
        } catch (e) {
          throw new Error(`lines[${i}]: ${(e as Error).message}`);
        }
      });
      return appJson(await h.voiceover(lines, given({ voice: a.voice, readAs: a.read_as, wps: readBand(a.words_per_second), speed: a.speed, pronounce: a.pronounce, start: a.start, gap: a.gap, quality: a.quality, finish: a.finish, captions: a.captions, captionWords: a.caption_words, captionLook: a.caption_look, captionStyle: a.caption_style, captionY: a.caption_y, enhance: a.enhance })));
    },
  },
  {
    name: "review_voiceover",
    description:
      `Listen back to voiceover lines on this computer: Whisper hears each voice clip and compares it with its script word by word (a misread name or a skipped word shows, with where), and each line is measured: its pace (sign-offs of up to three words are not paced; otherwise words and syllables a second over its speech, first word to last with its pause marks out, as it was read: pause_marks_out says how many seconds; and over its clip) against the words a second it was read to (narration 2.3-2.8 unless add_voiceover was given read_as or words_per_second; pace slow or fast moves a kind's band, never a words_per_second given; any band moves down for long words, as the speed was chosen, so its top says at most ${CHOSEN_MAX_SPS} syllables a second), the silence before and after it and its longest pause, its loudness and true peak as mixed, its pitch (median and range in semitones; under 3 sounds flat) and how far it sits over the music under it in the line window (this line alone, its first word to its last; at least 8, 10-15 for a promo). Each line ends with a verdict: ok when nothing fails, otherwise what to fix, with fixes: the tool and arguments for each problem (retake_voiceover with a pronunciation or words_per_second, set_param volume, duck_under_speech min_line_lu, trim_clip). advice holds notes that do not fail the line: a pace within a tenth of its band, a speed already chosen that the voice could not bring nearer, short words drawn out. A line that differs from its script is heard again by a larger Whisper (small, downloaded once, about 250 MB) before the voice is blamed, a word heard that is not in the script too (Whisper hears \"you\" in a breath): each difference says likely recognizer (heard right the second time: no retake, a note says so) or voice, and heard_again has what it heard; minor marks a short word a letter off, which passes. match is the share of words heard as written, a word heard that is not in the script counting against it, so it is under 1 whenever a difference is listed. A misread word gets a respelling as it sounds (does as duz, home as hohm, MCP as M C P); one already respelled, or with nothing that reads differently, gets a slower read and the advice to reword. The summary counts lines ok, to fix and with advice; gives the lines' words a second (lowest, median, highest), the script's words a second with the gaps between lines in (lower than the lines'), the lines' margins over the music and the loudness spread across lines. Lines short of their margin over a music track get one fix in summary.fixes: duck_under_speech on that track (track_id, every piece of the song as one bed), each line pointing at it. detail summary (the default) gives each line its verdict (ok, or to fix: the problems are in its fixes), fixes, advice, words a second against its band, loudness and margin over the music, and what was heard only where it differs from the script; detail full adds every measure (syllables, the clip window, silences, true peak, pitch). Nothing is edited. The first use downloads Whisper (about 80 MB); each line takes a second or two.`,
    inputSchema: obj({
      clip_ids: { type: "array", items: { type: "string" }, description: "Voice clips to hear (add_voiceover's voice_clip ids); default every voiceover line" },
      music: { type: "boolean", description: "Measure each line's margin over the music tracks under it (default true)" },
      recheck: { type: "boolean", description: "Hear a line with a difference again with a larger Whisper model (small, 249 MB downloaded once), to say whether the recognizer or the voice is wrong (default true)" },
      detail: { type: "string", enum: ["summary", "full"], description: "summary (default): each line's verdict and what decides it; full: every measure of every line" },
    }),
    call: async (h, a) => {
      const r = (await h.ai("reviewVoiceover", ((a.clip_ids as unknown[] | undefined) ?? []).map(String), given({ music: a.music, recheck: a.recheck }))) as Parameters<typeof oneDuck>[0];
      if (!Array.isArray(r?.lines)) return appJson(r);
      // A music clip's track, from the timeline: one duck for the whole song.
      const d = h.describe() as Desc;
      const tracks = new Map(d.tracks?.flatMap((t) => t.clips.map((c) => [c.id, t.id] as const)) ?? []);
      const ducked = oneDuck(r, (id) => tracks.get(id));
      return appJson(a.detail === "full" ? ducked : reviewSummary(ducked));
    },
  },
  {
    name: "retake_voiceover",
    description:
      `Read one voiceover line again and put it in the line's place, as one undo step: new text (with pause marks), a voice, words_per_second (held as given over any pace the line keeps, moved down only so long words are not said faster than ${CHOSEN_MAX_SPS} syllables a second: pace_note says so) or read_as (the speed is then chosen by reading and measuring, as add_voiceover does, pause marks out of the pace), a speed (kept as given) or pronunciations (the pronounce fix review_voiceover suggests). With none of these, a line whose speed was chosen is landed on its words a second again, and a line read at a speed given keeps it. The voice model reads the same input the same way every time, so change something. The clip keeps its id, start and settings; its caption takes the new words and length (a line captioned a few words at a time, caption_words, is captioned so again, timed to the new take: caption_clips); the old take leaves the media library. A longer take must fit before the next line unless ripple is true, which moves the lines and captions after it by the difference (the picture stays). Answers the line's new start, end, seconds, voice, speed, words_per_second (over its speech) and target_words_per_second; when the speed was chosen, speed_chosen is true and a note says how many reads it took. Music that duck_under_speech dipped under the line (or under the lines a ripple moved) is dipped again under the new take as it was asked, in the same undo step: ducking lists each, with the voice's margin over it now; music whose volume keys were edited by hand since is left alone and a note says so.`,
    inputSchema: obj(
      {
        clip_id: { type: "string", description: "The voice clip (add_voiceover's voice_clip)" },
        text: { type: "string", description: "New words, with pause marks; default the line's own" },
        caption: { type: "string", description: "What the caption shows, when it should differ from the words; default the new text as written" },
        voice: VOICE,
        read_as: READ_AS_SCHEMA,
        words_per_second: { ...WPS, description: "[lowest, highest] words a second over the line's speech; default the line's own" },
        speed: { ...SPEED, description: "Kept as given; default the line's own speed, or chosen again when it was chosen" },
        pronounce: { ...PRONOUNCE, description: "Words respelled for the voice, replacing the line's own map ({} clears it)" },
        quality: QUALITY,
        finish: FINISH,
        pace: { ...PACE, description: "The pace the line is meant to have; default the line's own" },
        ripple: { type: "boolean", description: "Move the lines and captions after it by the change in length (default false)" },
        caption_words: { type: "integer", minimum: 0, maximum: 3, description: "Caption the line this many words at a time (1-3), each word timed to the new take, or 0 for one caption for the line; default as the line was captioned" },
      },
      ["clip_id"],
    ),
    call: async (h, a) => appJson(await h.ai("retakeVoiceover", String(a.clip_id), given({ text: a.text, caption: a.caption, voice: a.voice, readAs: a.read_as, wps: readBand(a.words_per_second), speed: a.speed, pronounce: a.pronounce, quality: a.quality, finish: a.finish, pace: a.pace, ripple: a.ripple, captionWords: a.caption_words }))),
  },
  {
    name: "auto_adjust",
    description: "Correct a video or picture clip's exposure, white balance and levels from its frame at the playhead (CapCut's Auto adjust), setting its Basic adjustment sliders.",
    inputSchema: obj({ clip_id: { type: "string", description: "Video or image clip" } }, ["clip_id"]),
    call: async (h, a) => appJson(await h.ai("autoAdjustClip", String(a.clip_id), {})),
  },
  {
    name: "match_color",
    description: "Match video or picture clips to a reference shot's rendered look. Samples five frames per clip, replaces the targets' look with editable RGB curves and saturation, preserves the master curve, and applies all targets in one undo step. Reports mean channel differences in levels before and after. Re-running samples targets without their look, so the match does not compound.",
    inputSchema: obj({
      reference_clip_id: { type: "string", description: "Video or picture clip whose rendered look to match" },
      clip_ids: { type: "array", items: { type: "string" }, description: "One or more target video or picture clip IDs, excluding the reference" },
      strength: { type: "number", minimum: 0, maximum: 1, description: "Mix the correction toward identity, 0..1 (default 1); zero leaves the project unchanged" },
      match_saturation: { type: "boolean", description: "Also match mean chroma using Basic saturation (default true)" },
    }, ["reference_clip_id", "clip_ids"]),
    call: async (h, a) => appJson(await h.ai("matchColor", a.clip_ids as string[], { referenceClipId: a.reference_clip_id, strength: a.strength ?? 1, matchSaturation: a.match_saturation !== false })),
  },
  // ---- ads: text behind the subject, deliverables ----
  {
    name: "layout_on_subjects",
    description: "Arrange 2 to 4 overlapping clips as apply_layout does, each cell on the subject of its picture (found on this computer as auto_reframe finds it) and following it. Text, shapes and stickers keep their middle. Check the result with preview_frames. One undo step.",
    inputSchema: ((all) => obj(Object.fromEntries(["clip_ids", "layout", "gap", "margin", "radius", "border"].map((k) => [k, all[k]])), ["clip_ids", "layout"]))(COMMAND_INDEX.get("apply_layout")!.input.properties!),
    call: async (h, a) => {
      const before = h.describe();
      const r = (await h.ai("layoutOnSubjects", a.clip_ids as string[], given({ layout: a.layout, gap: a.gap, margin: a.margin, radius: a.radius, border: a.border }))) as object;
      return json({ ...(appAnswer(r) as object), ...(describeChanges(before, h.describe()) as object) });
    },
  },
  {
    name: "text_behind_subject",
    description:
      "Put titles (or stickers) behind the person or product in a video or picture clip, the 'text behind the subject' look: the clip's background is removed on this computer (a video's matte as Remove background makes it; a picture is cut out once into a new picture; the first run downloads the model), and a copy showing only the subject goes on a new track right above the titles' track, silent and grouped with the original so they move together; an adjustment layer between the copy and the clip (a grade kept under the titles) would not reach the copy, so the copy takes its grade (look, sliders, LUT, effects) as its own. The answer says where the copy went (placed) and what grade it took (graded, note). Titles below the clip are lifted above it first. Works best when a large title overlaps the subject. One undoable edit; answers the copy's id (subject_clip_id).",
    inputSchema: obj(
      {
        clip_id: { type: "string", description: "The video or picture clip with the person or product" },
        text_clip_ids: { type: "array", items: { type: "string" }, description: "The titles (or stickers) to put behind the subject; they must play while the video does" },
      },
      ["clip_id", "text_clip_ids"],
    ),
    call: async (h, a) => appJson(await h.ai("textBehindSubject", String(a.clip_id), { textIds: (a.text_clip_ids as unknown[]).map(String) })),
  },
  {
    name: "export_versions",
    description:
      "Export the deliverables of an ad in one call, each a separate file in the user's Videos folder (in a folder named after the app), or in folder (on the web, a save dialog per file), never replacing a file (a numbered name instead, with a note) unless replace is true with folder, the project left exactly as it is. A version is a ratio (16:9, 9:16, 1:1, 4:5, or original), optionally a duration in seconds (a cut-down: the opening and the end card are kept, the middle cut out, the music fading at the new end) and textless (titles and captions off: the master that other languages are cut from). Footage that fills the frame keeps filling it (fit fill), or fits over a blurred copy of itself (blur) or over the background (fit), and so does a shot fitted with bands (one spanning the frame edge to edge one way and covering its middle: a widescreen recording in a 9:16 master, pushed in with frame_region fit), which keeps its pixels against the short side and grows where that would not cover the new frame; where fill crops it (a 16:9 shot on 9:16 keeps a third of its width), the crop keeps what the editor chose: what the callouts over the shot point at (rings, a spotlight's hole, add_callout or anything pinned with an anchor), else the region the master frames (frame_region, a zoom past 1.1x: centered on it), else the shot's subject (what stands out in its pictures, looked at every half second), following it as it moves, inside what the master showed (a version wider than the master, 16:9 from 9:16, holds all of it, centered on it), keyed pushes and pans kept (pushes relax or hold eases them; reframe center keeps the old centered crop; focus [{clip_id, x, y}] puts a point of a clip's picture at the frame's center instead, and several with at make a path: each point centered at its time, held, panned to the next over 0.4 s); rings and spotlights over footage (and anything pinned with an anchor) stay on what they point at, moved and sized with the picture under them, a spotlight's hole with them, and a ring around a title stays around it; titles, logos and badges keep their size against the frame's short side and are moved inside its title-safe area (on 9:16 clear of the apps' buttons and captions); a long title wraps to the new frame's safe width, or shrinks to it; nearby titles stacked under it retain their order and gap, moving apart when it wraps, and text_overlaps reports crossed words and text covering a callout target. Try a suggested override in that version alone, then recheck. The upscaling list flags foreground footage enlarged over 2x at the requested output size. Both lists give at in version seconds and master_at for check_times; an effect's pixel sizes (a blur's radius, a pixelate's blocks) and a position wiggle keep their size against the picture they are on. A compound clip that draws only part of the frame (a title card built as a compound: a box, a headline, a subhead) refits as one picture, its parts keeping their layout; when its smallest type would fall under the readable size the whole card grows to meet it, and a card that then does not fit is restacked, its rows in order with their spacing, type held at the readable size, a panel behind them keeping its margins, nothing overlapping. A shape that spans the frame (a gradient scrim, a band) keeps its share of the new frame, as footage does. On a tall version (9:16, 4:5) of a wide film, what stood side by side is stacked in the safe column: a picture (a floating window, a split screen's half, cut again wider) above the title or picture beside it, each as wide as the column, what sat on one (a label, a glow) moving with it; a split screen whose halves filled the frame edge to edge fills the new frame instead (stacked full width on a tall version, side by side full height on a square), its labels inside the safe area. Text never ends under the frame's readable size, and on 4:5 overlays keep clear of the apps' buttons as on 9:16; every title is kept inside the area check_project judges it by, measured as it measures it, with room for the outline it may suggest. overrides [{clip_id, x, y, scale, hidden}] place a clip by hand in a version after all that (a lower third raised, a headline larger, a logo hidden), kept in a saved version project; keyed motion moves with it, and the rings, spotlights and pinned clips pointing into a picture moved so move with it. Every answer's options says what became of focus, pushes and overrides where that was not plainly what was asked (a focus on a clip the version does not crop, and why; a point held back by the picture's edge; pushes that found no keyed zoom; what moved with an override), and coverage names footage covering much less of a version's frame than of the master's (a picture floating in black), with what enlarges it. captions: burn (the default on tall versions, even from a hidden caption track: they sit in the column above the apps' captions, sized by the short side), none, or as_project (the default on the rest). A tall short's captions on a 16:9 or 1:1 version move to that frame's caption place (centered near the bottom, all at one height), and on 16:9 come down to a landscape caption's size (the typical caption at most size 72, 6.7% of the height; one made larger, a countdown, stays as much larger), never under the readable size; overlays keep above them, and a picture-in-picture that would cross them where the master kept it clear is moved above them (caption_overlaps says so in done), unless overrides place it. Ask with versions, or with ratios and durations (every ratio at every duration) plus textless for one textless master. check: true answers one contact sheet of every version (three moments each) and exports nothing: look at it first; an orange outline marks a subject a version's framing still cuts, and subjects lists each (with the focus that keeps it), and one the master's own push-in crops in a wider version (with pushes relax or hold, which show it); explicit focus owns the subject choice, so subjects omits saliency candidates excluded by that focus; a title behind its subject (text_behind_subject) that the subject hides in a shape is outlined too and listed in titles, with the master's share to compare; a picture or graphic drawn across the burned captions in a shape (a picture-in-picture under them, measured by its mask) is outlined and listed in caption_overlaps, with the override that puts it above them; a ring, spotlight or pinned clip that runs off the frame or sits over other content than in the master is outlined and listed in callouts, with what keeps it (each exported version and saved project lists them too). save_projects: true saves each version as a project of its own instead (named as its file, sharing the media): open_project one to fine-tune it, then export_video. Exports that take over about four minutes answer a job: follow it with job_status. Example: {ratios: ['16:9', '9:16', '1:1'], durations: [15, 6], textless: true, loudness: -14}.",
    inputSchema: obj({
      ratios: { type: "array", items: { type: "string", enum: VERSION_RATIOS }, description: "Every one of these shapes..." },
      durations: { type: "array", items: { type: "number", minimum: 1 }, description: "...at every one of these lengths in seconds (one as long as the project is the full version); e.g. [30, 15, 6]" },
      textless: { type: "boolean", description: "Also a textless version, in the first ratio" },
      fit: { type: "string", enum: VERSION_FITS, description: "For every version that does not say: fill (default), blur or fit" },
      captions: { type: "string", enum: VERSION_CAPTIONS, description: "For every version that does not say: burn, none or as_project; default burn on tall versions, as_project on the rest" },
      reframe: { type: "string", enum: REFRAMES, description: "For every version that does not say: subject (default) or center" },
      focus: FOCUS_SCHEMA,
      pushes: PUSHES_SCHEMA,
      overrides: OVERRIDES_SCHEMA,
      versions: {
        type: "array",
        description: "Versions spelled out, e.g. [{ratio: '9:16', duration: 6}]",
        items: obj(
          {
            ratio: { type: "string", enum: VERSION_RATIOS, description: "Frame shape; original keeps the project's" },
            duration: { type: "number", minimum: 1, description: "Seconds; shorter than the project makes a cut-down" },
            textless: { type: "boolean", description: "Titles and captions off" },
            fit: { type: "string", enum: VERSION_FITS, description: "How full-frame footage meets a new shape: fill (default), blur, fit" },
            captions: { type: "string", enum: VERSION_CAPTIONS, description: "burn the captions in (default on 9:16 and 4:5), none, or as_project (default on the rest)" },
            name: { type: "string", description: "File name without extension; default the project's name and the version, e.g. 'Roast 9x16 6s'" },
            reframe: { type: "string", enum: REFRAMES, description: "Footage the new shape crops: framed on its subject, following it (default), or center" },
            focus: { ...FOCUS_SCHEMA, description: "This version's own focus" },
            pushes: { type: "string", enum: VERSION_PUSHES, description: "This version's own pushes" },
            overrides: { ...OVERRIDES_SCHEMA, description: "This version's own overrides" },
          },
          ["ratio"],
        ),
      },
      save_projects: { type: "boolean", description: "true: save each version as a project of its own to fine-tune (open_project it, edit, export_video), and export nothing" },
      keep_end: { type: "number", minimum: 0, description: "Seconds of the end every cut-down keeps; default the end card's length (add_ad_element end_card), else 0" },
      check: { type: "boolean", description: "true: preview each version without writing files. For text_overlaps and upscaling, inspect master_at with check_times and recheck any override in that version alone" },
      check_times: { type: "array", maxItems: 8, items: { type: "number", minimum: 0 }, description: "Moments in seconds of the master, up to 8, mutually exclusive with check_at. Removed moments in a cut-down are omitted; its retained end-card moments move with the card" },
      check_at: { type: "array", maxItems: 8, items: { type: "number", minimum: 0, maximum: 1 }, description: "The moments the check sheet shows, as fractions of each version's length (0 to 1), mutually exclusive with check_times, up to 8; default [0.15, 0.5, 0.92]. A version's moments wrap into rows at 1600 px" },
      tile_width: { type: "integer", minimum: 120, maximum: 800, description: "Width of each frame on the check sheet, its height following the version's shape; default frames 220 px tall (a 16:9 frame 391 px wide)" },
      format: { type: "string", enum: ["mp4", "mov", "webm", "mkv"], description: "Default mp4 (H.264 + AAC)" },
      resolution: { type: "string", enum: ["480p", "720p", "1080p", "2k", "4k"], description: "Short side; default from the project" },
      quality: { type: "string", enum: ["lower", "recommended", "higher"], description: "Default recommended" },
      loudness: { type: "number", minimum: -40, maximum: -5, description: "Integrated LUFS for every version's mix, e.g. -14; default as mixed" },
      folder: FOLDER,
      replace: REPLACE,
    }),
    call: async (h, a) => {
      const master = Number((h.describe() as { duration?: number }).duration ?? 0);
      if (a.check_times !== undefined && a.check_at !== undefined) throw new Error("check_times (master seconds) and check_at (fractions) are mutually exclusive");
      for (const name of ["check_times", "check_at"]) if ((a[name] as unknown[] | undefined)?.length && (a[name] as unknown[]).length > 8) throw new Error(`${name} accepts at most 8 moments; split the check into separate calls.`);
      const times = a.check_times as number[] | undefined;
      if (times?.some((t) => t > master)) throw new Error(`check_times must be within the master's duration (${master} s)`);
      const versions = expandVersions({ versions: a.versions as VersionSpec[] | undefined, ratios: a.ratios as VersionRatio[] | undefined, durations: a.durations as number[] | undefined, textless: a.textless === true, fit: a.fit as VersionFit | undefined, captions: a.captions as VersionCaptions | undefined, reframe: a.reframe as Reframe | undefined, focus: a.focus as Focus[] | undefined, overrides: a.overrides as VersionOverride[] | undefined, pushes: a.pushes as VersionPushes | undefined }, master);
      const req = { versions, ...given({ keepEnd: a.keep_end, format: a.format, resolution: a.resolution, quality: a.quality, loudness: a.loudness, folder: a.folder, replace: a.replace }) } as VersionsRequest;
      if (a.save_projects === true) return json({ projects: await h.saveVersions(req), note: "Nothing exported. Each version is a project of its own: open_project one to fine-tune it (frame_region, set_param, set_text), then export_video; the master is open and unchanged." });
      if (a.check === true) {
        const at = a.check_at as number[] | undefined;
        const shares = at?.length ? at : [0.15, 0.5, 0.92];
        const sheet = await h.versionsSheet({ ...req, ...(times?.length ? { times } : at?.length ? { at } : {}), ...(a.tile_width !== undefined ? { tileWidth: Number(a.tile_width) } : {}) });
        const subjects = Array.isArray(sheet.subjects) && sheet.subjects.length ? { subjects: sheet.subjects } : {};
        const titles = Array.isArray(sheet.titles) && sheet.titles.length ? { titles: sheet.titles } : {};
        const overlaps = Array.isArray(sheet.overlaps) && sheet.overlaps.length ? { caption_overlaps: sheet.overlaps } : {};
        const callouts = Array.isArray(sheet.callouts) && sheet.callouts.length ? { callouts: sheet.callouts } : {};
        const options = Array.isArray(sheet.options) && sheet.options.length ? { options: sheet.options } : {};
        const upscaling = Array.isArray(sheet.upscaling) && sheet.upscaling.length ? { upscaling: sheet.upscaling } : {};
        const textOverlaps = Array.isArray(sheet.text_overlaps) && sheet.text_overlaps.length ? { text_overlaps: sheet.text_overlaps } : {};
        const coverage = Array.isArray(sheet.coverage) && sheet.coverage.length ? { coverage: sheet.coverage } : {};
        return { content: [{ type: "image", data: sheet.image, mimeType: "image/jpeg" }, { type: "text", text: JSON.stringify({ versions: versions.length, note: `Nothing exported. Each version is a block under its name, its frames left to right (wrapping into rows) at ${times?.length ? `${times.join(", ")} s of the master (moments removed in a cut-down are omitted; if none remain, its opening is shown)` : `${shares.map((x) => `${+(x * 100).toFixed(1)}%`).join(", ")} of its length`}; footage a version crops is framed on what its callouts point at, else the region the master frames, else its subject, and an orange outline marks a subject a framing still cuts (listed in subjects), a title behind its subject that the subject hides (listed in titles), a picture or graphic drawn across the burned captions (listed in caption_overlaps, with the override that clears it, or done: moved clear by the version), a callout off the frame or off what it points at (listed in callouts), or footage covering much less of the frame than in the master (listed in coverage); options says what became of focus, pushes and overrides where that was not plainly what was asked.${textOverlaps.text_overlaps || upscaling.upscaling ? " Inspect text_overlaps (crossed words or a covered callout target) and upscaling (over 2x at output size) with check_times at master_at. Times labeled at are local to the version." : ""}`, ...subjects, ...titles, ...overlaps, ...callouts, ...coverage, ...options, ...textOverlaps, ...upscaling }) }] };
      }
      if (a.replace === true && a.folder === undefined) throw new Error(REPLACE_NEEDS_FOLDER);
      if (a.folder !== undefined && h.canExport?.() === false) throw new Error(FOLDER_DESKTOP_ONLY);
      return appJson(await h.exportVersions(req));
    },
  },
);

APP_TOOLS.push(...autoEditTools);

const LONG_TOOLS = new Set([
  ...autoEditTools.map((t) => t.name),
  "find_highlights", "get_transcript", "auto_captions", "remove_filler_words", "remove_silences", "split_scenes", "mark_beats", "normalize_loudness", "duck_under_speech", "analyze_music", "review_voiceover", "add_voiceover", "text_to_speech", "retake_voiceover", "generate_music", "match_color", "auto_adjust", "create_clips", "remove_background", "text_behind_subject", "reduce_noise", "hide_faces", "stabilize_clip", "deflicker_clip", "track_motion", "auto_reframe", "layout_on_subjects", "sync_audio", "measure_loudness", "export_projects", "export_video", "export_versions", "add_sound_effect", "add_ambience", "import_media", "create_proxies", "delete_proxies", "preview_audio", "preview_media", "preview_frames", "preview_motion", "preview_frame", "check_project",
]);
/**
 * Where a shot list looks (preview_media shots): the middle of a short
 * shot, and every 5 s or so of a long one, at most 6 times. A dissolve or a
 * wipe is not a cut the detector finds, so a long "shot" may hold several
 * pictures, a title or a logo, which one tile at its middle hid (ADR-148).
 * A sheet holds `max` tiles: the shots past them are the next call's.
 */
export function shotLooks<S extends { start: number; end: number }>(shots: S[], max = 60): { shot: S; at: number; k: number; of: number }[] {
  const out: { shot: S; at: number; k: number; of: number }[] = [];
  for (const shot of shots) {
    const of = Math.min(6, Math.max(1, Math.round((shot.end - shot.start) / 5)));
    if (out.length && out.length + of > max) break;
    for (let k = 0; k < of; k++) out.push({ shot, at: +(shot.start + ((shot.end - shot.start) * (k + 0.5)) / of).toFixed(3), k, of });
  }
  return out;
}

/** What each job was asked, to tell the same call again from another one. */
const jobArgs = new Map<string, string>();
const fallbackJobs = new WeakMap<McpHost, JobRegistry>();
const jobsFor = (h: McpHost) => {
  if (h.jobs) return h.jobs;
  let jobs = fallbackJobs.get(h);
  if (!jobs) { jobs = createJobRegistry(); fallbackJobs.set(h, jobs); }
  return jobs;
};
const jobAnswer = (status: ReturnType<JobRegistry["status"]>) => {
  const result = status.result as ToolResult | undefined;
  let answer: unknown = result;
  if (result?.content.length === 1 && result.content[0].type === "text") {
    try { answer = JSON.parse(result.content[0].text); } catch { answer = result.content[0].text; }
  }
  return { ...status, ...(result ? { result: answer } : {}), ...(status.state === "running" ? { note: followJob(status.job_id) } : {}) };
};
APP_TOOLS.push(
  { name: "job_status", description: "A long tool's progress, and its whole answer when it is done. wait holds the call until then, up to 45 s: one call instead of polling. cancel true stops the job, keeping any files already finished. Without job_id, lists every running and recent job, with the last export (its path, or why it failed) under last_export. Answers stay for 30 minutes; opening another project cancels running work.", inputSchema: obj({ job_id: { type: "string", description: "Job ID returned by a long tool; omit to list running and recent jobs" }, wait: { type: "number", minimum: 0, maximum: 45, description: "With job_id: seconds to wait for the job to finish before answering (default 0: answer at once)" }, cancel: { type: "boolean", description: "With job_id: stop the job" } }), call: async (h, a) => {
    const jobs = jobsFor(h);
    if (!a.job_id) {
      if (a.cancel === true) throw new Error("cancel needs job_id: the job to stop");
      const last = h.exportStatus?.();
      // What ran, not what each answered: transcripts, and pictures as
      // base64 text, made the list megabytes long.
      const all = jobs.all().map(({ result, ...job }) => ({ ...jobAnswer(job), ...(result ? { note: "job_status with this job_id has its answer" } : {}) }));
      return json([...all, ...(last ? [{ last_export: appAnswer(last) }] : [])]);
    }
    const id = String(a.job_id);
    if (a.cancel === true) return json(jobAnswer(jobs.cancel(id)));
    if (Number(a.wait ?? 0) > 0) await jobs.wait(id, Number(a.wait));
    const status = jobs.status(id), done = status.result as ToolResult | undefined;
    const media = (done?.content ?? []).filter((c) => c.type !== "text");
    // A finished job's picture or sound is a content block, as the tool
    // itself would have answered it: inside the status's JSON it was a
    // megabyte of base64 as text that no client could show (ADR-148).
    const answer = media.length
      ? { content: [...json(jobAnswer({ ...status, result: { content: done!.content.filter((c) => c.type === "text") } })).content, ...media] }
      : json(jobAnswer(status));
    jobs.delivered(id); return answer;
  } },
  { name: "cancel_job", description: "Cancel a running job by ID. Stops its work; completed jobs keep their result. Partial files or completed projects in a batch remain available.", inputSchema: obj({ job_id: { type: "string", description: "Job ID to cancel, from a long tool or job_status" } }, ["job_id"]), call: (h, a) => json(jobAnswer(jobsFor(h).cancel(String(a.job_id)))) },
);
for (const tool of APP_TOOLS) if (LONG_TOOLS.has(tool.name)) {
  tool.inputSchema = { ...tool.inputSchema, properties: { ...tool.inputSchema.properties, wait: { type: "number", minimum: 0, maximum: 45, description: "Seconds to wait for the complete answer (default 45); 0 returns a job immediately. If still running, follow it with job_status" } } };
}

const APP_INDEX = new Map(APP_TOOLS.map((t) => [t.name, t]));
/** One call that stands for a call of another tool (ADR-157). */
const ROUTES = new Map<string, Route>(appRoutes((name) => APP_INDEX.get(name)?.inputSchema ?? (PLAIN_COMMANDS.get(name) ?? COMMAND_INDEX.get(name))!.input).map((r) => [r.name, r]));

/** A call as the tool that does it: preview_frames with `at` is
 * preview_frame. Arguments are checked against the tool that was called,
 * so an error speaks of what the model saw. */
function routed(name: string, args: Record<string, unknown>, host: McpHost): { name: string; args: Record<string, unknown> } {
  const r = ROUTES.get(name);
  if (!r) return { name, args };
  const { quiet, ...given } = args;
  const read = coerceNumbers(given, r.inputSchema) as Record<string, unknown>;
  const errs = validate(read, r.inputSchema);
  if (errs.length) throw new Error(errs.join("; "));
  const [to, next, how] = r.to(read, () => host.projectJson() as Project) ?? [name, read, ""];
  const target = APP_INDEX.get(to)?.inputSchema ?? COMMAND_INDEX.get(to)!.input;
  if (!target.properties?.wait) delete next.wait;
  const wrong = how ? validate(next, target) : [];
  if (wrong.length) throw new Error(`${name} ${how}: ${wrong.join("; ")}`);
  return { name: to, args: quiet === undefined ? next : { ...next, quiet } };
}

/** A batch's or a compound's own commands, read the same way, so a tool
 * on the list that ends in an edit (pin_to_footage, sync_audio with
 * offset) runs in a batch too. One that listens or looks is left as named,
 * for the batch to refuse. */
function routedInside(name: string, args: Record<string, unknown>, host: McpHost): Record<string, unknown> {
  const inner = (command: unknown, a: unknown) => {
    const given = (a ?? {}) as Record<string, unknown>;
    if (!ROUTES.has(String(command))) return { command, args: routedInside(String(command), given, host) };
    const to = routed(String(command), given, host);
    return COMMAND_INDEX.has(to.name) ? { command: to.name, args: to.args } : { command, args: given };
  };
  if (name === "batch" && Array.isArray(args.commands)) return { ...args, commands: args.commands.map((s: { command?: unknown; args?: unknown }) => (s && typeof s === "object" ? inner(s.command, s.args) : s)) };
  if (name === "edit_compound" && args.command !== undefined) return { ...args, ...inner(args.command, args.args) };
  return args;
}

/**
 * The server's instructions: what a model reads before any tool. Kept to a
 * few lines on purpose (ADR-095): some clients copy them into every tool's
 * description (Codex's tool discovery did, 156 times: about 135,000 tokens
 * for the old 3.5 KB guide), so the guide itself is the help tool's
 * overview, read once when asked for.
 */
const INSTRUCTIONS = `You are editing a video in the user's editor, OpenFrame; every edit shows live and is undoable. Call help first: the steps that make a video; topic ad, epic_edit, documentary, voiceover or social_short is a playbook, a tool's name its parameters (call_tool runs one that is not in your list). make_short and build_video finish a short in one call. Times are seconds; positions are fractions of the canvas from its center (x right, y down); rectangles (box, region) are a top-left corner and a size, fractions of the picture. Work in a new_project: the user's own projects stay untouched.`;

/** The guide: the moves, in the order a video gets made (help's overview). */
const GUIDE = `You are editing a video in the user's video editor (OpenFrame); every edit shows live and is undoable (undo).
Conventions: times are seconds. Positions are fractions of the canvas from its center (x right, y down; 0.35 is near the bottom), but rectangles (box, region) are a top-left corner and a size, fractions of the picture; scale 1 fits a picture inside the canvas. Ids come from describe_project and stay stable.
Answers: an edit answers only what it changed. Four or more clips give what they share once (added_clips_common, changed_clips_common, or per track in *_clips_common_by_track), and quiet: true on an edit or a batch answers the ids alone. describe_project has the whole timeline, or only the clips, tracks, stretch or fields asked for.
Tracks: the bottom video track is the main one. A gap on it stays until a call closes it (ripple: true, close_gaps); a black pause is safest as a black color clip in it. A title, a picture-in-picture or a sound effect over a main-track shot moves with that shot when an edit moves it (a ripple trim, an insert, a closed gap, a speed change); one across several shots moves when they all move by the same amount; a music track stays, the song being the grid the picture is cut to. Every clip an edit moved is in its answer.
Long tools answer their result, or a job_id after 45 s: job_status {job_id, wait: 45} holds for the answer, cancel true stops the job.
To make a video:
In one call: make_short turns a recording of someone talking into a finished vertical short; build_video makes a video from a plan of shots and lines; apply_edit_style restyles the talk on the timeline. Each answers what it made and what the check found, and everything stays an ordinary clip to fix. Step by step:
1. new_project {name, width, height}, so the user's projects stay untouched. open_project with nothing given lists the saved ones.
2. import_media the footage, music, logo and pictures by absolute path (the browser build: by URL). preview_media shows what is inside each video; shots true lists every shot of a reel.
3. The voice: add_voiceover speaks a script and captions it, timed to the real speech (help topic voiceover); review_voiceover checks it, retake_voiceover fixes a line. Recorded talk: get_transcript, cut_ranges, remove_silences, then auto_captions.
4. Lay a shot under each line with add_media_clip. frame_region zooms onto the part that matters; add_callout rings what the voice names on a screen recording; jl_cut lets one shot's sound run under the next.
5. Titles: add_text with a role (headline, subhead, label, cta) and an outline or a box over footage, then set_animation in and out. add_ad_element lower_third for a speaker's name, end_card for the close. set_brand first when there is a brand.
6. The look: add_adjustment_clip over the whole length with set_color on it; set_transition between shots.
7. Sound: music on an audio track (add_media_clip or generate_music), duck_under_speech under the voice, set_fades at the end; add_sound_effect on reveals, add_ambience for a place's own sound.
8. Check: preview_frames (with no times, the middle of every shot; with start, frames in a row), preview_audio, measure_loudness, and check_project, whose findings name the tool that fixes each. Fix, check again.
9. export_video {loudness: -14} writes the file to the user's Videos folder, or folder, and answers its path; frame_at writes a cover picture. export_versions makes other shapes and lengths.
Many small edits at once: batch, one call and one undo step.
Playbooks, step by step: help with topic ad, epic_edit (cut to music), documentary (an interview with cutaways), social_short, voiceover, stream_clips or shot_log. help with topic design has the design rules; list_catalog every effect, transition, animation, look, sound, voice and font by name.`;

const NO_EXPORT = "In this build (the browser) export_video and export_versions cannot write files: finish with check_project, measure_loudness and preview_frames, then tell the user to export with the app's Export button or from the desktop app.";

/** The instructions and the guide, with a word on export where this build cannot. */
const instructionsFor = (h: McpHost) => (h.canExport?.() === false ? `${INSTRUCTIONS}\n${NO_EXPORT}` : INSTRUCTIONS);
const guideFor = (h: McpHost) => (h.canExport?.() === false ? `${GUIDE}\n${NO_EXPORT}` : GUIDE);

/** Every tool a call may name, listed or not. */
export function listTools() {
  const named = new Map([
    ...APP_TOOLS.map(({ name, description, inputSchema }) => [name, { name, description, inputSchema }] as const),
    ...COMMANDS.map(({ name, description, input }) => [name, { name, description, inputSchema: input }] as const),
    ...[...ROUTES.values()].map(({ name, description, inputSchema }) => [name, { name, description: inFull(description, APP_INDEX.get(name)?.description), inputSchema }] as const),
  ]);
  return [...named.values()].map((t) => {
    const { title, ...hints } = annotations(t.name);
    return { ...t, description: OPENINGS[t.name] ? `${OPENINGS[t.name]}\n\n${t.description}` : t.description, title, annotations: hints };
  });
}

/** Tools as they were before ADR-157 widened them: short schemas for the
 * in-app assistant's small model. A wide tool takes every call they allow. */
export const plainTools = () =>
  listTools().map((t) => {
    const app = ROUTES.has(t.name) ? APP_INDEX.get(t.name) : undefined, command = PLAIN_COMMANDS.get(t.name);
    return app ? { ...t, description: app.description, inputSchema: app.inputSchema } : command ? { ...t, description: command.description, inputSchema: command.input } : t;
  });

/** A description as tools/list offers it: its first paragraph, cut to its
 * opening sentences within `cap` characters (the first one whole, whatever
 * its length), the rest left to help with the tool's name. A tail too short
 * to be worth a call stays. */
export function brief(name: string, whole: string, cap: number): string {
  const [description] = whole.split("\n\n");
  if (description.length <= cap + 150) return description === whole ? whole : `${description} More: help topic ${name}.`;
  // A sentence often opens on a parameter's name, in lower case; "e.g." is
  // the one abbreviation the descriptions use.
  const ends = [...description.matchAll(/(?<!\be\.g)[.!?](?=\s)/g)].map((m) => m.index! + 1);
  const at = ends.filter((e) => e <= cap).pop() ?? ends[0];
  return at ? `${description.slice(0, at)} More: help topic ${name}.` : description;
}

/** A parameter's description as tools/list offers it: what fits in `cap`
 * characters, up to the end of a sentence or a clause. help has the rest. */
function short(description: string | undefined, cap: number): string | undefined {
  if (!description || description.length <= cap + 40) return description;
  const at = [...description.matchAll(/(?<!\be\.g)[.;](?=\s)/g)].map((m) => m.index!).filter((i) => i <= cap).pop();
  return at && at > 40 ? `${description.slice(0, at)} (more in help)` : description;
}

/** A schema as tools/list offers it: a title's style (24 fields, 3.8 KB)
 * is spelled out by add_text alone and named by the tools that take one,
 * fields a tool takes in several places (a region, a version's overrides)
 * are spelled out at the first, and long parameter descriptions are cut.
 * Calls are still checked against each tool's own schema. */
function lean(s: JsonSchema, cap: number, style = false, at = "", seen = new Map<object, string>()): JsonSchema {
  const description = short(s.description, cap), fields = s.properties;
  const said = !style && fields === TEXT_STYLE_SCHEMA.properties ? "add_text's style" : fields && seen.get(fields);
  if (said) return { type: s.type, description: `${description ? `${description} ` : ""}(the fields of ${said})` };
  if (fields && at) seen.set(fields, at);
  return {
    ...s,
    ...(description ? { description } : {}),
    ...(s.properties ? { properties: Object.fromEntries(Object.entries(s.properties).map(([k, p]) => [k, lean(p, cap, style, k, seen)])) } : {}),
    ...(s.items ? { items: lean(s.items, cap, style, at, seen) } : {}),
  };
}

/** The way to every tool a list leaves out (handleMcp turns a
 * call of it into a call of the tool it names). */
const CALL_TOOL = {
  name: "call_tool",
  title: "Call tool",
  description: "Run a tool that is not in your tool list, by name. help lists the specialist ones, and help with a tool's name has its parameters. Old tool names work here too.",
  inputSchema: { type: "object", properties: { name: { type: "string", description: "The tool's name, as help gives it" }, arguments: { type: "object", description: "The tool's own arguments, as help with its name lists them" } }, required: ["name"] } as JsonSchema,
  annotations: {},
};

/**
 * What tools/list offers. By default every tool TOOL_GROUPS files (about
 * 90: the merged ones in place of the 130 they stand for, ADR-157) and
 * call_tool for the rest; "core" is the short list (CORE_TOOLS) for a small
 * model or a client that caps the number of tools; "full" is every name
 * there is. Each description is cut to its opening sentences, since the
 * longest ran to a thousand words nobody read (ADR-149); help has all of it.
 */
export function offeredTools(set: "listed" | "core" | "full" = "listed") {
  const every = listTools(), cap = set === "core" ? 300 : 500;
  const names = set === "core" ? CORE_TOOLS : TOOL_GROUPS.flatMap((g) => g.tools);
  const [help, ...rest] = names.map((n) => every.find((t) => t.name === n)!);
  // call_tool right after help: the two a model must not miss.
  const list = set === "full" ? every : [help, CALL_TOOL, ...rest];
  return list.map((t) => ({ ...t, description: brief(t.name, t.description, cap), inputSchema: lean(t.inputSchema, set === "core" ? 110 : 180, t.name === "add_text") }));
}

/** A call of call_tool as a call of the tool it names. A small model may
 * send the arguments as a JSON string, or beside the name instead of
 * inside arguments: both are read as meant. */
export function direct(req: JsonRpcRequest): JsonRpcRequest {
  if (req.method !== "tools/call" || req.params?.name !== "call_tool") return req;
  const { name, arguments: inner, ...beside } = (req.params.arguments ?? {}) as Record<string, unknown>;
  let args = inner ?? beside;
  if (typeof args === "string") try { args = JSON.parse(args); } catch { /* the tool's own check names what is missing */ }
  return { ...req, params: { ...req.params, name: String(name ?? ""), arguments: args && typeof args === "object" ? args : {} } };
}

/** Guides served as resources, for clients that read them into context. */
const GUIDES: Record<string, { name: string; text: () => string }> = {
  "guide://overview": { name: "How to use these tools", text: () => helpText("overview", listTools(), GUIDE) },
  "guide://design": { name: "Design rules", text: () => DESIGN },
  ...Object.fromEntries(Object.entries(PLAYBOOKS).map(([k, b]) => [`guide://${k}`, { name: `Playbook: ${b.title}`, text: () => b.text }])),
};

/** The server's first words to a model, and help's overview guide, for the
 * generated reference. */
export const instructions = () => INSTRUCTIONS;
export const guide = () => GUIDE;

/** Where every answer names the tool set it came from (_meta), for the
 * stdio bridge (src-tauri/src/mcp.rs) to watch. */
export const TOOLS_META = "openframe/tools";

let toolsMark: string | undefined;
/**
 * A short fingerprint of the tool set (every name and schema): a client
 * lists the tools once, when it connects, so a build that adds tools or
 * parameters is invisible to it. Every answer carries this in its _meta,
 * and the stdio bridge sends notifications/tools/list_changed when it
 * changes (a rebuilt app, a hot update in development), so the client
 * lists them again.
 */
export function toolsFingerprint(): string {
  if (toolsMark) return toolsMark;
  const s = JSON.stringify(listTools());
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return (toolsMark = `${h.toString(16).padStart(8, "0")}-${s.length.toString(16)}`);
}

const ok = (id: JsonRpcRequest["id"], result: unknown): JsonRpcResponse => ({
  jsonrpc: "2.0",
  id: id ?? null,
  result: result && typeof result === "object" && !Array.isArray(result) ? { ...result, _meta: { ...(result as { _meta?: object })._meta, [TOOLS_META]: toolsFingerprint() } } : result,
});
const fail = (id: JsonRpcRequest["id"], code: number, message: string): JsonRpcResponse => ({ jsonrpc: "2.0", id: id ?? null, error: { code, message } });

/**
 * Handle one MCP message. Notifications (no id) return null. Tool failures
 * come back as results with isError, per the spec, so the model can read
 * the problem and retry; only protocol mistakes are JSON-RPC errors.
 */
export async function handleMcp(request: JsonRpcRequest, host: McpHost, tools?: string): Promise<JsonRpcResponse | null> {
  const req = direct(request);
  if (req.id === undefined) return null;
  const p = req.params ?? {};
  switch (req.method) {
    case "initialize":
      return ok(req.id, {
        protocolVersion: MCP_PROTOCOL_VERSION,
        // The stdio bridge says when the tools change; over HTTP a client reconnects.
        capabilities: { tools: { listChanged: true }, resources: {}, prompts: { listChanged: false } },
        serverInfo: { name: host.name, version: host.version },
        instructions: instructionsFor(host),
      });
    case "ping":
      return ok(req.id, {});
    case "tools/list":
      // `tools` is the transport's word: ?tools=core, --core-tools, ?tools=full, --full-tools (ADR-149, ADR-157).
      return ok(req.id, { tools: offeredTools(tools === "core" || tools === "full" ? tools : "listed") });
    case "tools/call": {
      let name = String(p.name ?? "");
      let args = (p.arguments ?? {}) as Record<string, unknown>;
      try {
        ({ name, args } = routed(name, routedInside(name, args, host), host));
        const app = APP_INDEX.get(name);
        if (app) {
          args = coerceNumbers(args, app.inputSchema) as Record<string, unknown>;
          const errs = validate(args, app.inputSchema);
          if (errs.length) throw new Error(errs.join("; "));
          // Whatever a tool that edits moved is in its answer (ADR-102);
          // a host that cannot describe the timeline answers as it would.
          const look = () => {
            try {
              return host.describe();
            } catch {
              return undefined;
            }
          };
          // A retry of a call that opened its own project follows that call's
          // job: opening another would end it.
          const { wait: hold, ...same } = args;
          const retried = app.open && jobsFor(host).all().find((j) => j.tool === name && j.state === "running" && jobArgs.get(j.job_id) === JSON.stringify(same));
          if (retried) return ok(req.id, json(jobAnswer(await jobsFor(host).wait(retried.job_id, Number(hold ?? 45)))));
          // Another call of the same tool waits its turn below; one that opens
          // a project, or edits this one some other way, would spoil the pass.
          const pass = name === "job_status" || name === "cancel_job" || annotations(name).readOnlyHint ? undefined : host.busy?.();
          if (pass && (app.open || !jobsFor(host).all().some((j) => j.tool === name && j.state === "running"))) throw new Error(stillAtWork(pass));
          await app.open?.(host, args);
          const before = name === "job_status" || annotations(name).readOnlyHint ? undefined : look();
          const invoke = async () => {
            const r = await app.call(host, args);
            return before ? withMoves(r, before, look()) : r;
          };
          // A queued export answers at once, with a job of its own.
          if (!LONG_TOOLS.has(name) || args.queue === true) return ok(req.id, await invoke());
          const jobs = jobsFor(host), scope = host.jobScope?.();
          const project = scope?.project ?? String((look() as { id?: string })?.id ?? "");
          const { wait, ...options } = args;
          args = options;
          const key = JSON.stringify(options);
          // The same call again follows its job. Another call of a tool
          // still at work used to be handed the first one's job, silently (a
          // second split_scenes answered the first reel's). Looking inside
          // a file runs side by side, each call a job of its own: a shot
          // list takes minutes, and no other file could be looked at
          // meanwhile. The rest edit the project or own one engine (the
          // recognizer, the mixer), so another call waits its turn, and is
          // told it was not started if the first outlasts the wait (ADR-148).
          const apart = name === "preview_media";
          const running = () => jobs.all().find(j => j.tool === name && j.project_id === project && j.state === "running" && (!apart || jobArgs.get(j.job_id) === key));
          const other = (j: ReturnType<typeof running>) => !!j && (jobArgs.get(j.job_id) ?? key) !== key;
          let existing = running();
          if (other(existing)) { await jobs.wait(existing!.job_id, Number(wait ?? 45)); existing = running(); }
          if (other(existing)) throw new Error(`${name} is still at work on an earlier call (job ${existing!.job_id}${existing!.stage ? `: ${existing!.stage}` : ""}), and this call asks for something else, so it was not started. Wait for that job (job_status with its job_id and wait) or stop it (cancel true), then call again.`);
          if (existing) return ok(req.id, json(jobAnswer(existing)));
          const id = jobs.start(name, project, scope?.signal, context => host.runJob ? host.runJob(context, invoke) : invoke(), apart ? `${name}:${key}` : name);
          jobArgs.set(id, key);
          if (jobArgs.size > 256) for (const old of jobArgs.keys()) { if (jobArgs.size <= 128) break; jobArgs.delete(old); }
          const status = await jobs.wait(id, Number(wait ?? 45));
          if (status.state === "done") {
            if (status.result_released) throw new Error("The answer exceeded the retained-result budget. Request a smaller range or less detail.");
            jobs.delivered(id); return ok(req.id, status.result);
          }
          if (status.state === "failed") throw new Error(status.error);
          return ok(req.id, json(jobAnswer(status)));
        }
        if (!COMMANDS.some((c) => c.name === name)) {
          const names = listTools().map((t) => t.name);
          const meant = didYouMean(name, names.filter((n) => !(n in UNLISTED))) ?? didYouMean(name, names);
          return fail(req.id, -32602, `unknown tool ${name}${meant ? `; did you mean ${meant}?` : ""}`);
        }
        // quiet: true on any edit answers the ids alone (ADR-124).
        const { quiet, ...rest } = args;
        const before = host.describe();
        const changes = describeChanges(before, await host.exec(name, rest));
        // A look goes on every caption: forty copies of it say nothing more.
        return ok(req.id, json((quiet ?? name === "set_caption_look") === true ? quietAnswer(changes) : changes));
      } catch (e) {
        return ok(req.id, { content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true });
      }
    }
    case "resources/list":
      return ok(req.id, {
        resources: [
          { uri: "project://current", name: "Current project", description: "The full project document (JSON)", mimeType: "application/json" },
          { uri: "project://summary", name: "Timeline summary", description: "describe_project output", mimeType: "application/json" },
          { uri: "catalog://all", name: "Catalog", description: "Every effect, transition, animation, template, look, sound effect and font by name (list_catalog)", mimeType: "application/json" },
          ...Object.entries(GUIDES).map(([uri, g]) => ({ uri, name: g.name, mimeType: "text/markdown" })),
        ],
      });
    case "resources/read": {
      const uri = String(p.uri ?? "");
      const guide = GUIDES[uri];
      if (guide) return ok(req.id, { contents: [{ uri, mimeType: "text/markdown", text: guide.text() }] });
      const catalog = () => Object.fromEntries((fullCatalog() as { sections: string[] }).sections.map((s) => [s, fullCatalog(s)]));
      const body = uri === "project://current" ? host.projectJson() : uri === "project://summary" ? host.describe() : uri === "catalog://all" ? catalog() : undefined;
      if (body === undefined) return fail(req.id, -32002, `unknown resource ${uri}`);
      return ok(req.id, { contents: [{ uri, mimeType: "application/json", text: JSON.stringify(body) }] });
    }
    case "prompts/list":
      return ok(req.id, { prompts: PROMPTS });
    case "prompts/get": {
      try {
        return ok(req.id, promptMessages(String(p.name ?? ""), (p.arguments ?? {}) as Record<string, string>));
      } catch (e) {
        return fail(req.id, -32602, e instanceof Error ? e.message : String(e));
      }
    }
    default:
      return fail(req.id, -32601, `method not found: ${req.method}`);
  }
}
