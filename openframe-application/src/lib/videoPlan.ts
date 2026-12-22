// A whole video as one plan (build_video, ADR-158): shots in order, each
// with what it shows, what is said over it and how long it lasts. Pure:
// what is wrong with a plan, and when each shot plays once the voice has
// been read. state/buildVideo.ts lays it out.

import type { Asset, Project } from "./project/types";
import { getAsset } from "./project/ops";
import { TRANSITIONS } from "./catalog";
import { SFX } from "./sfx";

export interface Region { x: number; y: number; w: number; h: number }

export interface PlanShot {
  asset_id?: string;
  file?: string;
  color?: string;
  /** Source seconds the shot starts at. */
  in?: number;
  /** Seconds; a line longer than this makes the shot longer. */
  duration?: number;
  /** Beats of the plan's music instead of seconds. */
  beats?: number;
  /** What the voice says over it. */
  line?: string;
  /** What this line's voice is, when not the plan's. */
  voice?: string;
  region?: Region;
  to_region?: Region;
  fit?: "fill" | "fit" | "blur";
  title?: string;
  callout?: Region;
  /** How the picture gets into this shot from the one before. */
  transition?: string;
  sound?: string;
  /** Its own sound's level. */
  volume?: number;
}

export interface VideoPlan {
  name?: string;
  ratio?: string;
  fps?: number;
  style?: string;
  voice?: string;
  shots: PlanShot[];
  /** false: none. */
  music?: false | { asset_id?: string; style?: string; bpm?: number; drop_at_shot?: number };
  captions?: boolean;
  sounds?: boolean;
  hook?: string;
  highlight_words?: string[];
  end_card?: { headline?: string; subline?: string; cta?: string; url?: string; duration?: number };
  loudness?: number;
}

/** Everything wrong with a plan, each naming its shot, before anything is
 * made: a plan with a bad ninth shot used to be found out eight shots in. */
export function planProblems(plan: VideoPlan, p: Project | null): string[] {
  const out: string[] = [];
  if (!plan.shots?.length) return ["shots needs at least one shot"];
  const asset = (id: string, at: string): Asset | undefined => {
    const a = p ? getAsset(p, id) : undefined;
    if (!a) out.push(`${at}: no asset ${id}; describe_project lists them (import_media adds one, or give file)`);
    return a;
  };
  plan.shots.forEach((s, i) => {
    const at = `shots[${i}]`;
    const shows = [s.asset_id, s.file, s.color].filter((x) => x !== undefined).length;
    if (shows !== 1) out.push(`${at} needs one of asset_id, file or color`);
    if (s.asset_id !== undefined) {
      const a = asset(s.asset_id, at);
      if (a?.kind === "audio") out.push(`${at}: ${a.name} is sound only`);
      if (a?.kind === "video" && s.in !== undefined && s.in >= a.duration) out.push(`${at}: in ${s.in} is past the end of ${a.name} (${a.duration.toFixed(1)} s)`);
    }
    if (s.color !== undefined && (s.region || s.to_region || s.callout)) out.push(`${at}: a color has no picture for region or callout`);
    if (s.to_region && !s.region) out.push(`${at}: to_region needs region, where the move starts`);
    if (s.beats !== undefined && s.duration !== undefined) out.push(`${at}: give beats or duration, not both`);
    if (s.transition !== undefined && s.transition !== "none" && !TRANSITIONS[s.transition]) out.push(`${at}: no transition ${s.transition}; there are ${Object.keys(TRANSITIONS).join(", ")}`);
    if (s.transition !== undefined && s.transition !== "none" && i === 0) out.push(`${at}: the first shot has nothing to come from, so it takes no transition`);
    if (s.sound !== undefined && !SFX[s.sound]) out.push(`${at}: no sound effect ${s.sound}; there are ${Object.keys(SFX).join(", ")}`);
    if (s.line !== undefined && !s.line.trim()) out.push(`${at}: line has no words`);
  });
  if (plan.music) {
    if (plan.music.asset_id) asset(plan.music.asset_id, "music");
    const k = plan.music.drop_at_shot;
    if (k !== undefined && (k < 1 || k >= plan.shots.length)) out.push(`music.drop_at_shot must be a shot after the first (1 to ${plan.shots.length - 1})`);
    if (k !== undefined && plan.music.asset_id) out.push("music.drop_at_shot is for a score made here: fit_music lines up a song of your own");
    if (plan.shots.some((s) => s.beats !== undefined) && plan.music.asset_id && !plan.music.bpm) out.push("shots timed in beats need music.bpm with a song of your own (analyze_music reads it)");
  } else if (plan.shots.some((s) => s.beats !== undefined)) out.push("shots timed in beats need music");
  return out;
}

/** Seconds of quiet a line gets before it and after it, inside its shot. */
export const LINE_LEAD = 0.15;
export const LINE_TAIL = 0.3;
/** What a shot lasts when nothing says. */
const SHOT_SECONDS = 3;

export interface ShotTime {
  start: number;
  end: number;
  /** Where its line starts. */
  line?: number;
}

/**
 * When each shot plays: its duration or beats, longer when its line needs
 * it (`said` are the lines' read lengths by shot), and by default a line's
 * length, or 3 s. Nothing overlaps and nothing is left empty.
 */
export function shotTimes(shots: PlanShot[], said: (number | undefined)[], beat = 0.5): ShotTime[] {
  let at = 0;
  return shots.map((s, i) => {
    const need = said[i] === undefined ? 0 : LINE_LEAD + said[i]! + LINE_TAIL;
    const asked = s.beats !== undefined ? s.beats * beat : s.duration;
    let long = Math.max(asked ?? (need || SHOT_SECONDS), need);
    // A shot on the beat stays on it: a longer line takes the beats it needs.
    if (s.beats !== undefined && long > asked! + 1e-6) long = Math.ceil(long / beat - 1e-6) * beat;
    const start = at;
    at += long;
    return { start: +start.toFixed(4), end: +at.toFixed(4), ...(need ? { line: +(start + LINE_LEAD).toFixed(4) } : {}) };
  });
}

/** Where in its file a shot is read, and how fast, so it lasts `seconds`:
 * from `in`, earlier when the file would run out, then slowed (to 0.6 at
 * most). `short` is what is still missing, seconds. */
export function shotSource(asset: Pick<Asset, "duration">, start: number, seconds: number): { in: number; speed: number; short: number } {
  const from = Math.max(0, Math.min(start, asset.duration - seconds));
  const speed = Math.max(0.6, Math.min(1, (asset.duration - from) / seconds));
  return { in: +from.toFixed(4), speed: +speed.toFixed(4), short: +Math.max(0, seconds - (asset.duration - from) / speed).toFixed(3) };
}
