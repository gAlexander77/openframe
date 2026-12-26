// A finished short in one step (ADR-158). apply_edit_style puts a named
// style (lib/editStyles.ts) on the talking video that is on the timeline:
// punch-ins, cutaways on spoken phrases, captions, grade, sounds, music
// under the voice, levels, then the design check. make_short starts one
// step earlier, from a recording: it frames the speaker for a tall canvas
// and cuts the pauses first. Every part is an ordinary clip or setting
// afterwards, and the whole pass is one undo step.

import { measureMix } from "../engine/mixdown";
import { useSyncExternalStore } from "react";
import { assetsOf, trackRole } from "../lib/audioRoles";
import { normalizeGain } from "../lib/analysis/loudness";
import { titleZone } from "../lib/align";
import type { Rect01 } from "../lib/analysis/subject";
import type { Word } from "../lib/captions";
import { placeClipText } from "../lib/clipTemplate";
import { LockedTrackError, runCommand } from "../lib/commands";
import { checkProject } from "../lib/designCheck";
import { DEFAULT_EDIT_STYLE, EDIT_STYLE_IDS, EDIT_STYLES, type Cue, type EditStyle, joinRanges, type KeyMoment, keyMoments, placeCues, type PlacedCue, planCuts, spacedSounds, wholeWords, WORD_SLACK } from "../lib/editStyles";
import { carryHiding } from "../lib/hideFaces";
import { punchInCuts, punchMoments } from "../lib/punchIn";
import { cutRanges, splitAtSourceTimes } from "../lib/project/cut";
import { clipForAsset, createTrack } from "../lib/project/defaults";
import { addClip, addTrack, clipEnd, deleteClips, findClip, getAsset, mainTrack, projectDuration, pruneEmptyTracks, setLevel, sourceTimeAt, updateClip } from "../lib/project/ops";
import type { Asset, Id, Project, TextClip, VideoClip, VisualClip } from "../lib/project/types";
import { canvasSize } from "../lib/canvas";
import { headFocus, headIn, headsOn, inPixels, type HeadBox } from "../lib/heads";
import type { SubjectNote } from "../lib/reframe";
import { withScripts } from "../lib/scriptWords";
import { SFX } from "../lib/sfx";
import { framesToSeconds, secondsToFrames } from "../lib/time";
import { timelineWords } from "../lib/transcript";
import { boxOf, reshape, type VersionRatio } from "../lib/versions";
import { analyzeScenes, analyzeSilences, duckUnderSpeech, knownCuts } from "./ai";
import { autoCaptions } from "./captions";
import { measureForCheck } from "./check";
import { importEach, prepare } from "./media";
import { generateMusic } from "./music";
import { newProject } from "./project";
import { projectWork } from "./projectWork";
import { addSoundEffects } from "./sfx";
import { store } from "./store";
import { lookAtShots } from "./subjects";
import { clipWords, hearClip, keepHeard, type SpeechClip, voices } from "./transcript";
import { toast } from "./toast";

export interface StyleRequest {
  style?: string;
  /** The opening title, on for the first seconds. */
  hook?: string;
  /** Words or phrases to color in the captions and punch in on. */
  highlight_words?: string[];
  cues?: Cue[];
  /** false: none. An asset or a music style, else the edit style's own bed. */
  music?: false | { asset_id?: string; style?: string };
  captions?: boolean;
  sounds?: boolean;
  punch?: boolean;
  /** The second video of the split stack. */
  second_asset_id?: string;
  loudness?: number;
}
export interface ShortRequest extends StyleRequest {
  asset_id?: string;
  file?: string;
  start?: number;
  end?: number;
  /** Passages in the order they play, instead of start and end. */
  parts?: { start: number; end: number }[];
  max_length?: number;
  ratio?: VersionRatio;
  keep_pauses?: boolean;
  name?: string;
}

const STYLES: Record<string, EditStyle> = EDIT_STYLES;
/** Sounds sit under the voice: a pop marks a word, it does not cover one. */
const SOUND_VOLUME = 0.35;
const HOOK_SECONDS = 3;

const ids = (p: Project) => new Set(p.tracks.flatMap((t) => t.clips.map((c) => c.id)));
export const added = (before: Project, after: Project) => {
  const had = ids(before);
  return after.tracks.flatMap((t) => t.clips.filter((c) => !had.has(c.id)).map((c) => c.id));
};

/** Problems with a request, every one of them, before anything is made. */
export function styleProblems(p: Project | null, a: StyleRequest): string[] {
  const out: string[] = [];
  const style = a.style ?? DEFAULT_EDIT_STYLE;
  if (!STYLES[style]) out.push(`style must be one of ${EDIT_STYLE_IDS.join(", ")}`);
  if (style === "stack" && !a.second_asset_id) out.push("the stack style needs second_asset_id: the video under the speaker");
  const known = (id: string | undefined, what: string) => { if (p && id !== undefined && !getAsset(p, id)) out.push(`${what}: no asset ${id}; describe_project lists them`); };
  known(a.second_asset_id, "second_asset_id");
  if (a.music) known(a.music.asset_id, "music.asset_id");
  (a.cues ?? []).forEach((c, i) => {
    if (c.phrase === undefined && c.at === undefined) out.push(`cues[${i}] needs a phrase someone says, or at (timeline seconds)`);
    if (!c.asset_id && !c.text && !c.sound) out.push(`cues[${i}] needs something to show or play: asset_id, text or sound`);
    if (c.sound !== undefined && c.sound !== "none" && !SFX[c.sound]) out.push(`cues[${i}].sound: no sound effect ${c.sound}; there are ${Object.keys(SFX).join(", ")}`);
    known(c.asset_id, `cues[${i}].asset_id`);
  });
  return out;
}
export const refuse = (problems: string[]) => { if (problems.length) throw new Error(problems.join("; ")); };

/** The timeline as it was before a style was put on it: its clips, slow
 * pushes and punch-ins gone. Captions stay (they are replaced later). */
function withoutStyle(p: Project): Project {
  const was = p.autoEdit;
  if (!was) return p;
  p = pruneEmptyTracks(deleteClips(p, was.clips));
  for (const id of was.pushed ?? []) p = updateClip(p, id, (c) => {
    if (!c.keyframes?.["transform.scale"]) return c;
    const { "transform.scale": _gone, ...keyframes } = c.keyframes;
    return { ...c, keyframes };
  });
  const { autoEdit: _was, ...rest } = punchInCuts(p, { off: true }).project;
  return rest;
}

/** The captions under the head, not over its mouth. On a tall canvas always
 * as low as the tallest of them clears what the phone apps draw over the
 * bottom, which is where the design check draws the line too. */
export function captionsLow(p: Project, head?: Rect01): Project {
  const captions = p.tracks.flatMap((t) => t.clips).filter((c): c is TextClip => c.type === "text" && !!c.caption);
  const tall = p.height > p.width;
  if (!captions.length || (!tall && !head)) return p;
  const reach = Math.max(...captions.map((c) => boxOf(p, c).bottom / p.height - 0.5 - c.transform.y));
  const y = Math.floor(1000 * (tall ? 0.5 - titleZone(p).bottom - reach : Math.min(0.36, head!.bottom - 0.5 + 0.07))) / 1000;
  const now = captions[0].transform.y;
  return now < y && (tall || now > head!.top - 0.5) ? runCommand(p, "set_caption_look", { y }) : p;
}

/** A slow push from the clip's own framing to `k` times it. A clip whose
 * size is already keyed keeps its move. */
export function pushed(p: Project, id: Id, k: number): Project {
  const c = findClip(p, id)?.clip as VisualClip | undefined;
  if (!c || c.keyframes?.["transform.scale"]?.length) return p;
  const at = (f: number) => framesToSeconds(f, p.fps), from = c.transform.scale;
  p = runCommand(p, "add_keyframe", { clip_id: id, path: "transform.scale", at: at(c.start), value: from, ease: "linear" });
  return runCommand(p, "add_keyframe", { clip_id: id, path: "transform.scale", at: at(clipEnd(c) - 1), value: +(from * k).toFixed(4) });
}

/** The second video of a split stack over the lower half of the canvas,
 * from start to end, again from its start when it is shorter. */
function stackUnder(p: Project, asset: Asset): Project {
  const track = createTrack("video", "Second video");
  p = addTrack(p, track, p.tracks.findIndex((t) => t.main));
  const end = projectDuration(p), aspect = (asset.width ?? 16) / (asset.height ?? 9), half = p.width / (p.height / 2);
  // Taller than its half: cut to it, about the middle. Wider: the canvas cuts the sides.
  const cut = aspect < half ? (1 - aspect / half) / 2 : 0;
  const fitted = Math.min(p.width / aspect, p.height);
  const scale = aspect < half ? p.width / (fitted * aspect) : p.height / 2 / fitted;
  for (let at = 0; at < end; ) {
    const clip = clipForAsset(asset, at, p.fps) as VisualClip;
    const duration = Math.min(clip.duration, end - at);
    p = addClip(p, track.id, { ...clip, duration, ...("volume" in clip ? { volume: 0 } : {}), crop: { ...clip.crop, top: cut, bottom: cut }, transform: { ...clip.transform, scale, y: 0.25 } } as VisualClip);
    at += Math.max(1, duration);
  }
  return p;
}

/** The style's cutaways: each fills the frame above the speaker, silent,
 * for its moment; a still picture moves slowly. */
function cutaways(p: Project, cues: PlacedCue[]): Project {
  const shown = cues.filter((c) => c.asset_id);
  if (!shown.length) return p;
  const track = createTrack("video", "Cutaways");
  p = addTrack(p, track, p.tracks.findIndex((t) => t.main));
  for (const c of shown) {
    const before = p;
    p = runCommand(p, "add_media_clip", { asset_id: c.asset_id, start: c.start, duration: c.end - c.start, fit: "fill", track_id: track.id, volume: 0, ...(c.in !== undefined ? { in: c.in } : {}) });
    const [id] = added(before, p);
    if (id && findClip(p, id)!.clip.type === "image") p = pushed(p, id, 1.06);
  }
  return p;
}

/** One color over the footage and the cutaways, under every title. */
function graded(p: Project, grade: EditStyle["grade"]): Project {
  const track = createTrack("video", "Grade");
  const over = p.tracks.findIndex((t) => t.main || t.name === "Cutaways" || t.name === "Second video");
  p = addTrack(p, track, over);
  const before = p;
  p = runCommand(p, "add_adjustment_clip", { start: 0, duration: framesToSeconds(projectDuration(p), p.fps), track_id: track.id });
  return runCommand(p, "set_filter", { clip_id: added(before, p)[0], type: grade.filter, intensity: grade.intensity });
}

/** A head measured taller than this share of the frame is a close-up. */
const CLOSE_UP = 0.25;

/** A title in the style's own type: in the band over the speaker, else
 * wherever it is clear of the head on screen then (canvas fractions) and of
 * the captions. A close-up fills the frame and leaves only its forehead
 * (`tight`): a head that is guessed is the upper half of the person, which on
 * a close-up ends at the eyes, so "under the head" would be on the nose. With
 * faces found it is under the chin, and the title keeps off every one of them,
 * or off the largest when there is no room for that.
 * No `id` when there is no room at all. */
export function titled(p: Project, text: string, start: number, end: number, style: EditStyle, head?: HeadBox): { project: Project; id?: Id; tight?: boolean } {
  const before = p;
  p = runCommand(p, "add_text", { text, start, duration: end - start, x: p.height > p.width ? -0.04 : 0, y: -0.27, style: style.hook });
  const [id] = added(before, p);
  const face = head ? (head.faces ?? [head]).map((f) => inPixels(p, f)) : [], under = { left: 0, right: p.width, top: p.height * 0.32, bottom: p.height };
  let placed = { project: p, findings: [] as unknown[] }, tight = false;
  const close = !!head && !head.faces && head.bottom - head.top > CLOSE_UP;
  for (const avoid of [[...face, under], ...(close ? [[under], face] : [face, head ? [inPixels(p, head)] : [], [under]])]) {
    placed = placeClipText(p, id, "hook", { layout: "full" }, avoid);
    tight = !!head && avoid.length === 1 && avoid[0] === under;
    if (!placed.findings.length) break;
  }
  if (placed.findings.length) return { project: before };
  return { project: runCommand(placed.project, "set_animation", { clip_id: id, slot: "in", type: "pop", duration: 0.25 }), id, tight };
}

export interface StyleAnswer {
  style: string;
  seconds: number;
  captions: number;
  jump_cuts: number;
  key_moments: { text: string; at: number }[];
  cues: { phrase?: string; at: number; until: number }[];
  hook: boolean;
  /** A thin line along the bottom that fills as the video plays. */
  progress_bar?: boolean;
  music?: { clip_id: string; under_voice_lu: number };
  loudness?: number;
  findings: ReturnType<typeof checkProject>["findings"];
  notes: string[];
}

/** Puts the style on the open timeline. The caller opens the undo run. */
export async function dress(a: StyleRequest, signal: AbortSignal, step: (n: number, text: string) => void): Promise<StyleAnswer> {
  const name = a.style ?? DEFAULT_EDIT_STYLE, style = STYLES[name];
  const notes: string[] = [];
  const mine: Id[] = [];
  const pushes: Id[] = [];
  const stop = () => signal.throwIfAborted();
  /** One edit whose new clips belong to the style. */
  const put = (label: string, fn: (p: Project) => Project) => {
    const before = store.get().project;
    store.edit(label, fn);
    mine.push(...added(before, store.get().project));
  };
  /** A part that can fail on its own (no speech, no music model) is said
   * and left out; canceling still stops everything. */
  const attempt = async <T>(what: string, work: () => Promise<T>): Promise<T | undefined> => {
    try {
      return await work();
    } catch (e) {
      stop();
      notes.push(`${what}: ${e instanceof Error ? e.message : e}`);
      return undefined;
    }
  };
  store.edit("Clear the last style", withoutStyle);
  const doc = () => store.get().project;
  const length = () => framesToSeconds(projectDuration(doc()), doc().fps);

  step(0.05, "Listening");
  const speech = voices(doc());
  await attempt("Listening", async () => { for (const c of speech) await hearClip(doc(), c, {}, signal); });
  stop();
  const words: Word[] = withScripts(doc(), speech.flatMap((c) => timelineWords(doc(), c, clipWords(doc(), c) ?? [])).sort((x, y) => x.start - y.start));
  if (!words.length) notes.push("No speech was found, so there are no captions, key words or cues on phrases.");

  step(0.3, "Framing");
  const second = a.second_asset_id ? getAsset(doc(), a.second_asset_id) : undefined;
  if (name === "stack" && second) put("Second video", (p) => stackUnder(p, second));
  const heads = (await attempt("Finding the speaker", async () => {
    const shots = mainTrack(doc()).clips.filter((c): c is VideoClip => c.type === "video" && !c.disabled);
    return headsOn(doc(), shots, await lookAtShots(doc(), signal, shots));
  })) ?? [];
  stop();
  const head = headIn(heads);
  /** The head on screen over these seconds: another shot has another speaker, or none. */
  const headAt = (from: number, to: number) => headIn(heads, secondsToFrames(from, doc().fps), secondsToFrames(to, doc().fps));
  const focus = (from: number, to: number) => {
    const h = headIn(heads, from, to) ?? head;
    return h && headFocus(h);
  };
  let jumps = 0;
  let moments: KeyMoment[] = [];
  if (a.punch !== false) {
    if (style.jump > 1) store.edit("Punch in at the cuts", (p) => { const r = punchInCuts(p, { scale: style.jump, focus }); jumps = r.cuts; return r.project; });
    if (style.emphasis) {
      moments = keyMoments(words, { every: style.emphasis.every, phrases: a.highlight_words });
      store.edit("Punch in on key words", (p) => punchMoments(p, moments.map((m) => ({ from: secondsToFrames(m.at, p.fps), to: secondsToFrames(m.end, p.fps) })), { scale: style.emphasis!.scale, focus }).project);
    }
    if (style.push) store.edit("Slow push", (p) => mainTrack(p).clips.reduce((q, c) => {
      if ((c.type !== "video" && c.type !== "image") || c.duration < p.fps.num / p.fps.den) return q;
      const next = pushed(q, c.id, style.push!);
      if (next !== q) pushes.push(c.id);
      return next;
    }, p));
  }

  step(0.4, "Cutaways");
  const { placed, missed } = placeCues(words, a.cues ?? [], length());
  for (const m of missed) notes.push(`Nobody says "${m}" in this edit, so its cue was left out: get_transcript has the words, or give at.`);
  if (placed.some((c) => c.asset_id)) put("Cutaways", (p) => cutaways(p, placed));
  put("Grade", (p) => graded(p, style.grade));

  step(0.45, "Captions");
  let captions = 0;
  if (a.captions !== false && words.length) {
    const made = await attempt("Captions", () => autoCaptions("", { replace: true, words_per_caption: style.captions.words, look: style.captions.look }));
    captions = made?.count ?? 0;
    const key = [...new Set([...(a.highlight_words ?? []), ...(a.highlight_words?.length ? [] : moments.map((m) => m.text.replace(/^[^\p{L}\p{N}$€£]+|[^\p{L}\p{N}%]+$/gu, "")))])].filter(Boolean);
    // A phrase split over two captions is in neither: its words then are.
    if (captions && key.length) store.edit("Key words", (p) => key.reduce((q, w) => {
      try { return runCommand(q, "highlight_words", { words: [w] }); } catch { return q; }
    }, p));
    if (name !== "stack") store.edit("Captions clear of the face", (p) => captionsLow(p, head));
  }

  step(0.55, "Titles");
  let hooked = false, tight = false;
  if (a.hook?.trim()) put("Hook", (p) => {
    const end = Math.min(HOOK_SECONDS, length()), r = titled(p, a.hook!.trim(), 0, end, style, headAt(0, end));
    [hooked, tight] = [!!r.id, !!r.tight];
    return r.project;
  });
  if (tight && hooked) notes.push("The speaker fills the opening frame, so the hook sits over the top of the head: look at it, or start on a wider shot.");
  if (a.hook?.trim() && !hooked) notes.push("There was no clear room for the hook title: shorten it, or add_text it yourself.");
  for (const c of placed) if (c.text) put("Title", (p) => {
    const r = titled(p, c.text!, c.start, c.end, style, c.asset_id ? undefined : headAt(c.start, c.end));
    if (!r.id) notes.push(`There was no clear room for the title "${c.text}".`);
    return r.project;
  });
  if (style.bar) put("Progress bar", (p) => runCommand(p, "add_progress_bar", { color: style.bar }));

  step(0.6, "Sounds");
  if (a.sounds !== false) {
    const cues = spacedSounds([
      ...placed.flatMap((c) => (c.sound === "none" ? [] : c.sound ? [{ name: c.sound, at: c.start, asked: true }] : style.sounds.cue && (c.asset_id || c.text) ? [{ name: style.sounds.cue, at: c.start }] : [])),
      ...(style.sounds.key ? moments.map((m) => ({ name: style.sounds.key!, at: m.at })) : []),
    ]);
    if (cues.length) await attempt("Sounds", async () => { mine.push(...(await addSoundEffects(cues.map(({ name, at }) => ({ name, at, volume: SOUND_VOLUME })))).clipIds); });
    stop();
  }

  step(0.65, "Voice level");
  const target = a.loudness ?? -14;
  if (speech.length) await attempt("Voice level", async () => {
    const talking = voices(doc());
    store.edit("Even out the voice", (p) => { const plain = talking.filter((c) => !c.compressor).map((c) => c.id); return plain.length ? runCommand(p, "set_compressor", { clip_ids: plain, preset: "voice" }) : p; });
    const only = new Set(talking.map((c) => c.id));
    const voice = { ...doc(), tracks: doc().tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => only.has(c.id)) })) };
    const m = await measureMix(voice, 0, length(), { signal });
    if (!Number.isFinite(m.integrated)) return;
    const { gain } = normalizeGain(m.integrated, target, m.truePeak);
    store.edit("Voice level", (p) => voices(p).reduce((q, c) => setLevel(q, c.id, +(c.volume * gain).toFixed(4)), p));
  });
  stop();

  let music: StyleAnswer["music"];
  const asked = a.music;
  if (asked !== false) {
    step(0.75, "Music");
    await attempt("Music", async () => {
      const role = assetsOf(doc());
      const there = doc().tracks.filter((t) => trackRole(t, role) === "music" && !t.muted && t.clips.length);
      let clip = there[0]?.clips[0]?.id;
      if (asked?.asset_id || asked?.style || !clip) {
        if (there.length) {
          store.edit("Mute the other music", (p) => ({ ...p, tracks: p.tracks.map((t) => (there.some((x) => x.id === t.id) ? { ...t, muted: true } : t)) }));
          notes.push(`The music that was there (${there.map((t) => t.name).join(", ")}) is muted, not deleted: two songs would play at once.`);
        }
        const song = asked?.asset_id;
        if (song) {
          store.edit("Music", (p) => ({ ...p, assets: p.assets.map((x) => (x.id === song ? { ...x, role: "music" as const } : x)) }));
          const before = doc();
          put("Music", (p) => runCommand(p, "add_media_clip", { asset_id: song, start: 0, duration: length() }));
          const [bed] = added(before, doc());
          store.edit("Music", (p) => runCommand(p, "set_fades", { clip_ids: [bed], fade_out: 1.5 }));
          clip = bed;
        } else {
          // No risers or drops: a bed that asks for attention fights the voice.
          const made = (await generateMusic({ style: asked?.style ?? style.music.style, length: Math.min(300, Math.max(2, length())), ending: "ring", fx: false })).clip_id;
          if (made) { clip = made; mine.push(made); }
          // The final chord may ring past the last frame: the video ends with the picture.
          store.edit("Music", (p) => {
            const end = clipEnd(mainTrack(p).clips.at(-1) ?? { start: 0, duration: 0 } as VideoClip);
            return clip ? updateClip(p, clip, (c) => (clipEnd(c) > end && end > c.start ? { ...c, duration: end - c.start } : c)) : p;
          });
        }
      }
      if (!clip) return;
      step(0.8, "Ducking");
      if (speech.length) await duckUnderSpeech(clip, { voice_above_music_lu: style.music.under });
      music = { clip_id: clip, under_voice_lu: style.music.under };
    });
    stop();
  }

  store.edit("Edit style", (p) => ({ ...p, autoEdit: { style: name, clips: mine.filter((id) => findClip(p, id)), ...(pushes.length ? { pushed: pushes } : {}) } }));
  step(0.9, "Checking");
  const measure = () => attempt("The check's measurements", () => measureForCheck(doc(), { signal }));
  let measured = await measure();
  stop();
  // Plain letters over a bright shot: a thin outline on every caption, which
  // on the dark shots is not seen; a dark box behind a title.
  const faint = doc().tracks.filter((t) => !t.locked).flatMap((t) => t.clips).filter((c) => c.type === "text" && !c.style.stroke?.width && !c.style.background && (measured?.contrast?.[c.id]?.ratio ?? 21) < 3 && (c.caption || mine.includes(c.id)));
  if (faint.length) {
    const titles = faint.filter((c) => c.type === "text" && !c.caption);
    await attempt("Words that read", async () => store.edit("Words that read", (p) => titles.reduce(
      (q, c) => runCommand(q, "set_text", { clip_id: c.id, style: { background: { color: "#000000a6", padding: 14, radius: 10 } } }),
      titles.length < faint.length ? runCommand(p, "set_caption_look", { style: { stroke: { color: "#000000", width: 2 } } }) : p,
    )));
    measured = await measure();
    stop();
  }
  step(0.95, "Loudness");
  const mix = await attempt("Loudness", () => measureMix(doc(), 0, length(), { signal }));
  const { findings: all } = checkProject(doc(), doc().height > doc().width ? "social_short" : "any", measured);
  // The captions are what was said, at the pace it was said: not a thing to fix.
  const findings = all.filter((f) => f.rule !== "caption_too_fast");
  if (findings.length < all.length) notes.push("Some captions pass quickly, at the speaker's own pace.");
  return {
    style: name,
    seconds: +length().toFixed(2),
    captions,
    jump_cuts: jumps,
    key_moments: moments.map((m) => ({ text: m.text, at: +m.at.toFixed(2) })),
    cues: placed.map((c) => ({ ...(c.phrase ? { phrase: c.phrase } : {}), at: +c.start.toFixed(2), until: +c.end.toFixed(2) })),
    hook: hooked,
    ...(style.bar ? { progress_bar: true } : {}),
    ...(music ? { music } : {}),
    ...(mix && Number.isFinite(mix.integrated) ? { loudness: +mix.integrated.toFixed(1) } : {}),
    findings,
    notes,
  };
}

interface Working { label: string; text: string; progress: number; cancel: () => void }
let working: Working | null = null;
const watchers = new Set<() => void>();
const setWorking = (now: Working | null) => {
  working = now;
  watchers.forEach((w) => w());
};
/** The pass being made, if one is. It owns the timeline until it ends:
 * WorkingDialog holds the editor, passRunning the agents' edits. */
export const useWorking = () => useSyncExternalStore((w) => { watchers.add(w); return () => void watchers.delete(w); }, () => working);
export const passRunning = () => working?.label;
const alone = () => { if (working) throw new Error(`"${working.label}" is still at work: wait for it, or cancel it`); };

/** One undo step and one cancel for the whole pass. Canceled or failed, the
 * timeline is as it was: nobody asked for half a style. */
export async function pass<T>(label: string, work: (signal: AbortSignal, step: (n: number, text: string) => void) => Promise<T>): Promise<T> {
  alone();
  const cancel = new AbortController(), owner = Symbol(label);
  const signal = AbortSignal.any([cancel.signal, projectWork.capture()]);
  const now = { label, text: "Starting", progress: 0, cancel: () => cancel.abort() };
  setWorking(now);
  store.beginRun(owner);
  try {
    return await projectWork.within(signal, () => work(signal, (progress, text) => setWorking({ ...now, text, progress })));
  } catch (e) {
    store.cancelRun(owner);
    throw e;
  } finally {
    store.endRun(owner);
    setWorking(null);
  }
}

/** A locked track the pass would change: said before a minute of work. */
function lockedFor(p: Project, a: StyleRequest) {
  const talk = new Set(voices(p).map((c) => c.id)), roles = assetsOf(p);
  return p.tracks.find((t) => t.locked && (t.main || (a.music !== false && trackRole(t, roles) === "music") || t.clips.some((c) => talk.has(c.id) || p.autoEdit?.clips.includes(c.id) || (a.captions !== false && c.type === "text" && c.caption))));
}

/** apply_edit_style: a style on what is on the timeline now, in place of
 * the one put there before. */
export async function applyEditStyle(a: StyleRequest = {}): Promise<StyleAnswer> {
  alone();
  if (store.get().nest.length) store.closeCompound(0);
  const p = store.get().project;
  refuse(styleProblems(p, a));
  const stuck = lockedFor(p, a);
  if (stuck) throw new LockedTrackError(stuck, "apply_edit_style");
  if (!mainTrack(p).clips.length) throw new Error("The main track is empty: place the talking video first (add_media_clip), or make_short starts from a recording");
  const done = await pass("Styling the edit", (signal, step) => dress(a, signal, step));
  toast(`${STYLES[done.style].label} style applied`);
  return done;
}

export interface ShortAnswer extends StyleAnswer {
  project: { id: string; name: string; width: number; height: number };
  source: { asset_id: string; from?: number; to?: number; parts?: { from: number; to: number }[] };
  /** Seconds of pauses, fillers and dead air taken out. */
  cut_seconds: number;
  shots: number;
  framing?: string[];
}

const SHORT_MAX = 60;

/** The new project make_short works in, with the media it uses. Opening a
 * project ends the work of the one before, so a tool call opens it before
 * its job starts (lib/mcp.ts AppTool.open). */
export async function openShort(a: ShortRequest): Promise<void> {
  alone();
  const source = store.document();
  const problems = styleProblems(source, a);
  if (!a.asset_id === !a.file) problems.push("give asset_id (an imported video) or file (a path or URL), one of them");
  const from = a.asset_id ? getAsset(source, a.asset_id) : undefined;
  if (a.asset_id && !from) problems.push(`no asset ${a.asset_id}; describe_project lists them`);
  if (from && from.kind !== "video") problems.push(`${from.name} is not a video`);
  if (a.parts && (a.start !== undefined || a.end !== undefined)) problems.push("give parts, or start and end, not both");
  for (const [i, x] of (a.parts ?? [a]).entries()) if (x.start !== undefined && x.end !== undefined && x.end - x.start < 1) problems.push(`${a.parts ? `parts[${i}]: ` : ""}end must be at least a second after start`);
  refuse(problems);
  const file = from?.name ?? a.file!.split(/[\\/]/).at(-1)!;
  await openWith(a.name ?? a.hook ?? `${file.replace(/\.\w+$/, "")} short`, [a.asset_id, a.second_asset_id, a.music ? a.music.asset_id : undefined, ...(a.cues ?? []).map((c) => c.asset_id)]);
}

/** A new project holding these assets of the open one, and its brand kit. */
export async function openWith(name: string, assetIds: (Id | undefined)[]): Promise<void> {
  alone();
  const source = store.document();
  const wanted = new Set([...assetIds, ...Object.values(source.brand?.logos ?? {})]);
  const carried = carryHiding(source, source.assets.filter((x) => wanted.has(x.id)));
  const remember = keepHeard(carried), { leftTab } = store.get();
  if (!(await newProject({ name }))) throw new Error("A new project could not be started; the app shows why.");
  // It brings its media along: whoever pressed the button stays where it is.
  store.set({ leftTab });
  remember();
  if (!carried.length && !source.brand) return;
  store.edit("Media", (p) => ({ ...p, assets: carried, ...(source.brand ? { brand: structuredClone(source.brand) } : {}) }));
  carried.forEach(prepare);
}

/** One file imported into the open project, or why it cannot be. */
export async function importOne(src: string, signal: AbortSignal): Promise<Asset> {
  const [got] = await importEach([{ name: src.split(/[\\/]/).at(-1)!, src, size: 0 }], signal);
  signal.throwIfAborted();
  if (!got || !("asset" in got)) throw new Error(got && "error" in got ? `${src}: ${got.error}` : `${src} is not a video, picture or sound`);
  return got.asset;
}

/** make_short: a recording, or a stretch of one, as a finished vertical
 * video. Works in the empty project openShort opened. */
export async function makeShort(a: ShortRequest): Promise<ShortAnswer> {
  return pass("Making the short", async (signal, step) => {
    step(0.02, "Opening the recording");
    const asset = a.file ? await importOne(a.file, signal) : getAsset(store.get().project, a.asset_id!);
    if (!asset || asset.kind !== "video") throw new Error("The recording is not a video");
    const max = a.max_length ?? SHORT_MAX;
    const notes: string[] = [];
    const parts = (a.parts?.length ? a.parts : [a]).map((x) => {
      const begin = Math.max(0, x.start ?? 0), until = Math.min(asset.duration, x.end ?? asset.duration);
      if (until - begin < 1) throw new Error(`start and end must leave at least a second of the ${asset.duration.toFixed(1)} s recording`);
      // Listening to an hour to use its first minute wastes the hour: pauses
      // rarely take out more than half.
      const to = Math.min(until, begin + max * 2.5);
      // A little more on both sides, for the words start and end fall inside.
      return { begin, to, lo: Math.max(0, begin - WORD_SLACK), hi: Math.min(asset.duration, to + WORD_SLACK) };
    });
    const { begin } = parts[0];
    if (!a.parts?.length && a.end === undefined && asset.duration - begin > max * 1.5) notes.push(`The recording is ${Math.round(asset.duration)} s long and no end was given, so the short starts at ${begin} s and stops by ${max} s of it. To choose the moment, read get_transcript's sentences and pass start and end.`);
    const w = asset.width ?? 1920, h = asset.height ?? 1080;
    // Full HD whatever the source: the titles are drawn at this size.
    const [width, height] = canvasSize(w, h, 1080);
    const rate = asset.fps && asset.fps > 23 && asset.fps < 61 ? asset.fps : 30;
    // 29.97 is 30000/1001: keep a source's own rate, or every second doubles a frame.
    const fps = Math.abs(rate - Math.round(rate)) > 0.005 ? { num: Math.round(rate) * 1000, den: 1001 } : { num: Math.round(rate), den: 1 };
    const media = asset;
    store.edit("Recording", (p) => {
      p = { ...p, width, height, canvasFixed: true, fps };
      return parts.reduce((q, { lo, hi }) => addClip(q, mainTrack(q).id, { ...(clipForAsset(media, projectDuration(q), fps) as VideoClip), in: lo, duration: Math.max(1, secondsToFrames(hi - lo, fps)) }), p);
    });
    const wholes = [...mainTrack(store.get().project).clips].sort((x, y) => x.start - y.start) as (VideoClip & SpeechClip)[];
    /** One reading of each part, in turn: they share a decoder and a model. */
    const each = async <T>(read: (c: VideoClip & SpeechClip) => Promise<T>) => {
      const out: (T | undefined)[] = [];
      for (const c of wholes) out.push(await read(c).catch(quiet));
      return out;
    };
    step(0.05, "Listening and looking");
    const style = STYLES[a.style ?? DEFAULT_EDIT_STYLE];
    const quiet = (e: unknown) => { signal.throwIfAborted(); notes.push(e instanceof Error ? e.message : String(e)); return undefined; };
    // Three readings of one recording, none of which edits: side by side.
    const [cuts, silences, heard] = await Promise.all([
      knownCuts(media) ?? each((c) => analyzeScenes(c.id)).then((all) => all.flatMap((s) => s?.cuts ?? [])),
      media.hasAudio && !a.keep_pauses ? each((c) => analyzeSilences(c.id, { minSilence: style.pause, padding: 0.1 })) : [],
      media.hasAudio ? each((c) => hearClip(store.get().project, c, {}, signal)) : [],
    ]);
    signal.throwIfAborted();
    let room = max;
    const plans = parts.map(({ begin, to, lo, hi }, i) => {
      const words = heard[i]?.words ?? [], [first, last] = wholeWords(words, begin, to);
      if (i && room < 1) return { first, last, seconds: 0, out: [{ start: lo, end: hi }] };
      const plan = planCuts(words, silences[i]?.ranges ?? [], { from: first, to: last, max: room, keepPauses: a.keep_pauses });
      room -= plan.seconds;
      return { first, last: plan.stoppedAt ?? last, seconds: plan.seconds, out: joinRanges([{ start: lo, end: first }, ...plan.ranges, { start: last, end: hi }], lo, hi) };
    });
    const kept = plans.reduce((n, x) => n + x.seconds, 0), unused = plans.filter((x) => !x.seconds).length;
    if (unused && kept) notes.push(`${max} s is full after ${plans.length - unused} of the ${plans.length} parts: raise max_length, or shorten a part.`);
    if (kept < 0.5) throw new Error("Nothing is left after the pauses are cut: is there speech in this stretch? keep_pauses keeps it whole");

    step(0.4, "Framing the speaker");
    // Framed shot by shot before the pauses go: pieces of one shot then
    // share one framing, and a cut between them does not jump.
    /** Which part each clip came from. */
    const of = new Map(wholes.map((c, i) => [c.id, i]));
    store.edit("Split at the shots", (p) => wholes.reduce((q, c, i) => {
      const inside = cuts.filter((t) => t > parts[i].lo && t < parts[i].hi);
      if (!inside.length) return q;
      const next = splitAtSourceTimes(q, c.id, inside);
      for (const id of added(q, next)) of.set(id, i);
      return next;
    }, p));
    const subjects: SubjectNote[] = [];
    const shots = mainTrack(store.get().project).clips.length;
    const looks = await lookAtShots(store.get().project, signal);
    signal.throwIfAborted();
    const stack = a.style === "stack", ratio = a.ratio ?? "9:16";
    store.edit("Frame for the canvas", (p) => {
      // A stacked speaker is framed for half of the canvas, then sits in its upper half.
      let q = reshape(p, (stack ? "9:8" : ratio) as VersionRatio, "fill", { looks, notes: subjects });
      if (stack) q = { ...q, height: q.height * 2, tracks: q.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.type !== "video" ? c : { ...c, transform: { ...c.transform, y: c.transform.y / 2 - 0.25 }, ...(c.keyframes?.["transform.y"] ? { keyframes: { ...c.keyframes, "transform.y": c.keyframes["transform.y"].map((k) => ({ ...k, v: k.v / 2 - 0.25 })) } } : {}) })) })) };
      return q;
    });
    store.edit("Cut the pauses", (p) => {
      // Each shot is a clip now, and loses the ranges inside its own stretch.
      for (const { id } of [...mainTrack(p).clips]) {
        const c = findClip(p, id)?.clip as VideoClip | undefined;
        if (!c) continue;
        const plan = plans[of.get(id) ?? 0];
        const own = joinRanges(plan.out, c.in, sourceTimeAt(c, clipEnd(c), p.fps));
        if (own.length) p = cutRanges(p, id, own, true).project;
      }
      return p;
    });
    const done = await dress(a, signal, (n, text) => step(0.5 + n / 2, text));
    const p = store.get().project;
    toast(`${p.name}: ${done.seconds.toFixed(0)} s, ready to review`);
    return {
      project: { id: p.id, name: p.name, width: p.width, height: p.height },
      source: { asset_id: media.id, ...(a.parts?.length ? { parts: plans.filter((x) => x.seconds).map((x) => ({ from: +x.first.toFixed(2), to: +x.last.toFixed(2) })) } : { from: +plans[0].first.toFixed(2), to: +plans[0].last.toFixed(2) }) },
      cut_seconds: +plans.reduce((n, x) => n + (x.seconds ? x.last - x.first - x.seconds : 0), 0).toFixed(2),
      shots,
      ...done,
      notes: [...notes, ...done.notes],
      ...(subjects.length ? { framing: subjects.map((s) => `At ${s.at.toFixed(1)} s the frame keeps ${Math.round(s.kept * 100)}% of the subject${s.wide ? " (it is wider than the frame)" : ""}.`) } : {}),
    };
  });
}
