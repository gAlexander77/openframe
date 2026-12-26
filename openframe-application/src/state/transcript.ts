import { memoryOwners } from "../engine/memory";
import { retainedBytes } from "../lib/memory";
// Edit by transcript (Premiere's Text-Based Editing, CapCut's transcript
// editing): what each clip on a track says, heard on this machine by
// Whisper, and deleting words as cuts. Words are kept per file in source
// seconds, so the pieces of a clip cut by an edit read on without hearing
// it again. Never in the project: kept on this computer (heardFiles.ts, ADR-189).

import { useSyncExternalStore } from "react";
import { decodeMono } from "../engine/analyze";
import { transcribePcm, type Hear, type TranscribeProgress } from "../engine/transcribe";
import { dropPhantoms, type Word } from "../lib/captions";
import { runCommand } from "../lib/commands";
import { findSaid } from "../lib/footageSearch";
import { hearingOf, isEnglish, TRANSLATOR } from "../lib/speechLanguage";
import { frameOfSource } from "../lib/project/cut";
import * as ops from "../lib/project/ops";
import type { Asset, Clip, Id, Project, Track } from "../lib/project/types";
import { echo, joinAt, merge, missing, speechWindow, wordRanges, wordsIn, type Heard, type Join } from "../lib/transcript";
import { assetWords } from "../lib/scriptWords";
import { edit } from "./actions";
import { keepHearing, recallHearing } from "./heardFiles";
import { projectWork } from "./projectWork";
import { assetRole, assetsOf, trackRole } from "../lib/audioRoles";
import { store } from "./store";
import { dismiss, toast, updateToast } from "./toast";

const LANGUAGE_KEY = "ve.speechLanguage";
let chosen = "english";
try {
  chosen = localStorage.getItem(LANGUAGE_KEY) ?? chosen;
} catch {
  /* storage blocked: English */
}
/** The language people speak in the footage, as chosen in the Captions tab;
 * "" is told by ear. Everything that listens uses it. */
export const useSpeechLanguage = () => useSyncExternalStore(onTranscript, () => chosen);
export function setSpeechLanguage(language: string) {
  if (language === chosen) return;
  chosen = language;
  try {
    localStorage.setItem(LANGUAGE_KEY, language);
  } catch {
    /* storage blocked: the choice lasts until the app closes */
  }
  // Heard as another language, the words are wrong: they are heard again.
  forget();
}

type How = ReturnType<typeof hearingOf>;
interface Hears extends Heard { how: How; spoken?: string }
/** What was heard, by file and by how: heard in another language or by another
 * model it is another transcript, and neither takes the other's place. A file
 * put in place of another (Relink) is another file. */
const heard = new Map<string, Hears>();
/** The ways a file was heard where somebody said how (an agent that knows its
 * language, the Listen button), the last one first. */
const told = new Map<string, How[]>();
const recalls = new Map<string, Promise<void>>();
const fileKey = (a: Asset) => JSON.stringify([a.src, a.size ?? null]);
const keyOf = (a: Asset, how: How) => fileKey(a) + JSON.stringify([how.model, how.language]);
/** How a file is heard when nobody says: a voice made here is English. */
const usual = (a: Asset): How => hearingOf({ language: a.speech ? "english" : chosen });
const forget = () => { heard.clear(); told.clear(); recalls.clear(); changed(); };
const transcripts = (a: Asset) => [...(told.get(fileKey(a)) ?? []), usual(a)].flatMap((how) => heard.get(keyOf(a, how)) ?? []);
/** Which words a clip shows, and so which a click deletes, goes by this: say so. */
function tell(a: Asset, how: How) {
  const before = told.get(fileKey(a)) ?? [], same = (x: How) => keyOf(a, x) === keyOf(a, how);
  if (before[0] && same(before[0])) return;
  told.set(fileKey(a), [how, ...before.filter((x) => !same(x))]);
  changed();
}
const seconds = (h: Heard) => h.spans.reduce((n, s) => n + s.end - s.start, 0);
/** The transcript that holds [from, to), or the one that holds the most. */
const holding = (a: Asset | undefined, from: number, to: number) => (a && a.hasAudio ? transcripts(a).find((h) => !missing(h, from, to)) : undefined);
const fullest = (a: Asset | undefined) => (a ? transcripts(a).sort((x, y) => seconds(y) - seconds(x))[0] : undefined);

/** Whether a file is heard as English, by what it was heard in or the choice. */
export const heardAsEnglish = (a: Asset) => (told.get(fileKey(a))?.[0] ?? usual(a)).model.includes(".en_");

let version = 0;
let busy: AbortController | null = null;
const listeners = new Set<() => void>();
const changed = () => {
  version++;
  listeners.forEach((l) => l());
};
/** Called when words arrive, are forgotten, or a file goes by other ones. */
export const onTranscript = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
/** Re-render when words arrive or a run starts or stops. */
export const useTranscriptVersion = () => useSyncExternalStore(onTranscript, () => version);
export const transcribing = () => !!busy;

export type SpeechClip = Extract<Clip, { type: "video" | "audio" }>;

/** Clips a transcript covers: media with sound, at plain speed, unmuted.
 * ponytail: speed curves and reverse map source to timeline unevenly;
 * those clips are left out rather than shown misaligned. */
export function speechClips(p: Project, track: Track): SpeechClip[] {
  return track.clips
    .filter((c): c is SpeechClip => (c.type === "video" || c.type === "audio") && !c.muted && !c.freeze && !c.speedCurve && !c.reverse && !!ops.getAsset(p, c.assetId)?.hasAudio)
    .sort((a, b) => a.start - b.start);
}

/** The clips that talk: everything with sound that is not music, an effect
 * or a silenced cutaway. */
export function voices(p: Project): SpeechClip[] {
  const role = assetsOf(p);
  return p.tracks.filter((t) => !t.muted && !["music", "effects", "ambience"].includes(trackRole(t, role) ?? "")).flatMap((t) => speechClips(p, t)).filter((c) => !c.disabled && c.volume > 0);
}

/** Clips with sound the transcript leaves out (speed curve or reverse),
 * so the card can say so instead of dropping them silently. */
export function skippedClips(p: Project, track: Track): number {
  return track.clips.filter((c) => (c.type === "video" || c.type === "audio") && !c.muted && !c.freeze && (!!c.speedCurve || !!c.reverse) && !!ops.getAsset(p, c.assetId)?.hasAudio).length;
}

/** A clip's source window [from, to) in seconds. */
function windowOf(c: SpeechClip, p: Project): [number, number] {
  return [c.in, Math.min(ops.getAsset(p, c.assetId)?.duration ?? Infinity, ops.sourceTimeAt(c, c.start + c.duration, p.fps))];
}

/** The words a clip plays, or null when it has not been heard yet. */
export function clipWords(p: Project, c: SpeechClip): Word[] | null {
  const [from, to] = windowOf(c, p), h = holding(ops.getAsset(p, c.assetId), from, to);
  return h ? wordsIn(h.words, from, to) : null;
}

/** The timeline frame a word of `c` starts at. */
export const wordFrame = (p: Project, c: SpeechClip, w: Word) => Math.max(c.start, frameOfSource(c, w.start, p.fps));

let hearing: Promise<void> = Promise.resolve();
memoryOwners.register("transcript_words", () => ({ bytes: retainedBytes([heard]), count: heard.size, estimated: true }), () => {
  forget(); busy?.abort(); hearing = Promise.resolve();
});
/** What these files were heard to say, to give back after the project
 * changes (which forgets it): make_short opens a new project with a
 * recording an agent has just read, and hearing it again takes minutes. */
export function keepHeard(files: Asset[]): () => void {
  const keys = files.map(fileKey), of = <T>(m: Map<string, T>) => [...m].filter(([key]) => keys.some((k) => key.startsWith(k)));
  const words = of(heard), how = of(told);
  return () => {
    words.forEach(([k, v]) => heard.set(k, v));
    how.forEach(([k, v]) => told.set(k, v));
    changed();
  };
}

/** What was heard in these files in another session or project, looked up once. */
export async function recallHeard(files: Asset[], how?: How): Promise<void> {
  await Promise.all(files.map((a) => {
    const as = how ?? usual(a), key = keyOf(a, as);
    if (heard.has(key)) return;
    const before = recalls.get(key);
    if (before) return before;
    const looking: Promise<void> = recallHearing(a, as).then((kept) => {
      // The project was closed or the language changed meanwhile, or it was heard.
      if (!kept || recalls.get(key) !== looking || heard.has(key)) return;
      heard.set(key, { ...kept, how: as }); changed();
    });
    recalls.set(key, looking);
    return looking;
  }));
}

export interface Hearing { audio_seconds: number; elapsed_seconds: number; model: string; language?: string; cached: boolean }

/** Highlight refinement and clip tools share the same window cache and ASR
 * queue. Words always remain in source seconds. */
export async function hearWindow(p: Project, assetId: Id, from: number, to: number, signal: AbortSignal, onProgress: (s: TranscribeProgress) => void): Promise<Word[]> {
  return wordsIn((await hear(p, assetId, { from, to }, signal, onProgress)).words, from, to);
}
type HearOpts = { model?: string; language?: string | null; from?: number; to?: number };
export async function hearAsset(p: Project, assetId: Id, opts: HearOpts = {}, signal = projectWork.capture(), onProgress: (s: TranscribeProgress) => void = () => {}): Promise<Hearing> {
  return (await hear(p, assetId, opts, signal, onProgress)).hearing;
}
/** `words`: all that is known of the file heard this way, in source seconds. */
async function hear(p: Project, assetId: Id, opts: HearOpts, signal: AbortSignal, onProgress: (s: TranscribeProgress) => void): Promise<{ hearing: Hearing; words: Word[] }> {
  const started = performance.now();
  const asset = ops.getAsset(p, assetId);
  if (!asset?.hasAudio) throw new Error("The media has no speech audio");
  const from = Math.max(0, opts.from ?? 0), to = Math.min(asset.duration, opts.to ?? asset.duration);
  if (!(to > from)) throw new Error(`Nothing to hear from ${from} s to ${to} s: ${asset.name} is ${+asset.duration.toFixed(1)} s long`);
  const named = opts.model !== undefined || opts.language !== undefined ? hearingOf(opts) : undefined;
  const answer = (h: Hears, audio_seconds: number) => {
    if (named) tell(asset, named);
    return { words: h.words, hearing: { audio_seconds, elapsed_seconds: (performance.now() - started) / 1000, ...h.how, language: h.spoken, cached: !audio_seconds } };
  };
  const run = async (): Promise<{ hearing: Hearing; words: Word[] }> => {
    signal.throwIfAborted();
    // As it was heard before, unless the caller says how.
    const how = named ?? told.get(fileKey(asset))?.[0] ?? usual(asset), key = keyOf(asset, how), set = chosen;
    await recallHeard([asset], how);
    signal.throwIfAborted();
    const known = heard.get(key), have = named ? known : holding(asset, from, to), gap = missing(have ?? known, from, to);
    if (!gap) return answer((have ?? known)!, 0);
    const ears: Hear = { ...how }, words: Word[] = [];
    // Joined to what is known before and after it in a pause, not in a word.
    const join = gap.start > from ? joinAt(known!.words, gap.start) : { at: from, since: from }, begin = join.at;
    const after = known?.spans.some((s) => s.start < to - 4 && s.end > to) ? joinAt(known.words, to).at : to, end = after > begin ? after : to;
    let now = known, unsaved = 0;
    try {
      for await (const part of listen(asset, join, end, ears, signal, onProgress)) {
        // Another language chosen meanwhile: what nobody named is heard in that one.
        if (!named && set !== chosen) { unsaved = 0; return await run(); }
        const before = words.at(-1) ?? (begin === from ? undefined : known?.words.findLast((w) => w.start < begin));
        words.push(...(echo(before, part.words[0]) ? part.words.slice(1) : part.words));
        if (part.to === end && end !== to && echo(words.at(-1), known?.words.find((w) => w.start >= end))) words.pop();
        // Footage is heard without what the recognizer writes over its music: it
        // tells by what is said around it, so the last half minute is read again.
        // A voiced line with a script is speech by construction ("Thanks for
        // watching!" is a line someone may have written).
        const again = asset.speech ? begin : Math.max(begin, part.from - 30);
        const said = asset.speech ? assetWords(p, assetId, begin, part.to, words) : dropPhantoms(words.filter((w) => w.start >= again - 30)).filter((w) => again === begin || w.start >= again);
        now = { ...merge(now, again, part.to, said), how, spoken: how.language ?? ears.last ?? (how.model.includes(".en_") ? "en" : undefined) };
        heard.set(key, now); changed();
        // All of it is written each time, so for hours of speech not each minute.
        if (++unsaved === 5) { unsaved = 0; void keepHearing(asset, how, now); }
      }
    } finally {
      // Canceled near the end of an hour, the hour stays.
      if (unsaved && now) void keepHearing(asset, how, now);
    }
    return answer(now!, end - begin);
  };
  const task = hearing.catch(() => {}).then(run);
  hearing = task.then(() => {}, () => {});
  // Cancel promptly while queued; the queued task checks again before ASR.
  return new Promise((resolve, reject) => {
    const abort = () => reject(signal.reason);
    if (signal.aborted) abort(); else signal.addEventListener("abort", abort, { once: true });
    task.then(resolve, reject).finally(() => signal.removeEventListener("abort", abort));
  });
}

/** Recognize the seconds from `join` to `to` of a file, a minute at a time; words
 * in source seconds. */
async function* listen(asset: Asset, join: Join, to: number, opts: Hear, signal: AbortSignal, onProgress: (s: TranscribeProgress) => void): AsyncGenerator<{ from: number; to: number; words: Word[] }> {
  // Keep at most 64 s of PCM, even for get_transcript on a multi-hour VOD.
  // More at both ends, so that no word is cut or heard without what led to it.
  const begin = join.at;
  for (let { at, since } = join; at < to; ) {
    signal.throwIfAborted();
    const lo = Math.max(0, at - (since < at ? 3 : 1)), hi = Math.min(asset.duration, to + 1, at + 61);
    // Of the whole window asked for: by the minute, an hour's bar filled 60 times.
    const so = (part: number) => Math.min(1, (at - begin + part * 60) / (to - begin));
    const pcm = await decodeMono(asset, lo, hi, 16000, () => onProgress({ stage: "mixing", progress: so(0) }), signal);
    const result = await transcribePcm(pcm, lo, opts, (s) => onProgress(s.stage === "downloading" ? s : { ...s, progress: so(s.progress) }), signal);
    signal.throwIfAborted();
    const next = at + 60 < to ? joinAt(result, at + 60) : { at: to, since: to };
    yield { from: at, to: next.at, words: result.filter((w) => w.start >= since && w.start < next.at) };
    ({ at, since } = next);
  }
}

/** A clip's speech in English, whatever is spoken. It is not what was said, so
 * it is not kept with it: cuts by the words go on using the words. */
export async function translateClip(p: Project, c: SpeechClip, opts: { model?: string; language?: string | null; start?: number; end?: number }, signal = projectWork.capture(), onProgress: (s: TranscribeProgress) => void = () => {}) {
  const started = performance.now(), [from, to] = speechWindow(p, c, opts.start, opts.end), asset = ops.getAsset(p, c.assetId)!;
  const ears: Hear = { ...hearingOf({ model: opts.model ?? TRANSLATOR, language: opts.language ?? (isEnglish(chosen) ? null : chosen) }), translate: true };
  const words: Word[] = [];
  for await (const part of listen(asset, { at: from, since: from }, to, ears, signal, onProgress)) words.push(...part.words);
  return { audio_seconds: to - from, elapsed_seconds: (performance.now() - started) / 1000, model: ears.model, language: ears.language ?? ears.last, words: wordsIn(dropPhantoms(words), c.in, ops.sourceTimeAt(c, c.start + c.duration, p.fps)) };
}

export async function hearClip(p: Project, c: SpeechClip, opts: { model?: string; language?: string | null; start?: number; end?: number } = {}, signal = projectWork.capture(), onProgress: (s: TranscribeProgress) => void = () => {}) {
  const [from, to] = speechWindow(p, c, opts.start, opts.end);
  const { hearing, words } = await hear(p, c.assetId, { model: opts.model, language: opts.language, from, to }, signal, onProgress);
  return { ...hearing, words: wordsIn(words, c.in, ops.sourceTimeAt(c, c.start + c.duration, p.fps)) };
}

/** Hear every clip of `track` not heard yet. */
export function transcribeTrack(trackId: Id) {
  const p = store.get().project, track = ops.findTrack(p, trackId);
  return hearAll((track ? speechClips(p, track) : []).filter((c) => !clipWords(p, c)).map((c) => {
    const a = ops.getAsset(p, c.assetId)!;
    return { name: a.name, listen: (signal, onProgress) => hearClip(p, c, usual(a), signal, onProgress) };
  }));
}

/** Hear these files whole, so what is said in them can be searched: in the
 * language chosen, whatever an agent heard a part of them in. */
export const hearFiles = (files: Asset[]) => hearAll(files.map((a) => ({ name: a.name, listen: (signal, onProgress) => hearAsset(store.get().project, a.id, usual(a), signal, onProgress) })));

/** One after the other; a file that cannot be heard does not keep the rest from it. */
async function hearAll(todo: { name: string; listen: (signal: AbortSignal, onProgress: (s: TranscribeProgress) => void) => Promise<unknown> }[]) {
  if (busy) return;
  busy = new AbortController();
  const signal = AbortSignal.any([busy.signal, projectWork.capture()]);
  changed();
  const id = toast("Listening…", "progress", undefined, { label: "Cancel", run: cancelTranscript });
  const failed: string[] = [];
  try {
    for (const [k, { name, listen }] of todo.entries()) {
      try {
        await listen(signal, (s) => {
          updateToast(id, { text: s.stage === "downloading" ? "Downloading the speech model\u2026" : `Listening to ${name}\u2026`, progress: (k + s.progress) / todo.length });
        });
      } catch (e) {
        if (signal.aborted) return;
        failed.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
      }
    }
    if (failed.length) toast(failed.length > 1 ? `${failed[0]} (and ${failed.length - 1} more not heard)` : failed[0], "error");
  } finally {
    dismiss(id);
    busy = null;
    changed();
  }
}

export const cancelTranscript = () => busy?.abort();

/** For agents: hear the clip's track if needed and return the clip's words
 * in source seconds, ready for cut_ranges. */
export async function clipTranscript(clipId: Id, opts: { model?: string; language?: string; assetId?: Id; from?: number; to?: number } = {}) {
  const signal = projectWork.capture();
  const notice = toast("Listening to clip\u2026", "progress");
  try {
    // A file read before any of it is on the timeline (make_short).
    if (opts.assetId) {
      const { assetId, from = 0, to = Infinity, ...rest } = opts;
      const { hearing, words } = await hear(store.get().project, assetId, { ...rest, from, to }, signal, s => updateToast(notice, { progress: s.progress, text: `${s.stage} speech\u2026` }));
      return { assetId, ...hearing, words: wordsIn(words, from, to) };
    }
    const loc = ops.findClip(store.get().project, clipId);
    if (!loc || (loc.clip.type !== "video" && loc.clip.type !== "audio")) throw new Error("Select a video or audio clip with speech");
    const hearing = await hearClip(store.get().project, loc.clip, opts, signal, s => updateToast(notice, { progress: s.progress, text: `${s.stage} speech\u2026` }));
    signal.throwIfAborted();
    const p = store.get().project;
    const c = ops.findClip(p, clipId)?.clip as SpeechClip | undefined;
    return { clipId, ...hearing, words: (c && clipWords(p, c)) ?? [] };
  } finally { dismiss(notice); }
}

/** Cut the chosen words (by clip and index into clipWords) and close the
 * gaps, as one undo step. */
export function deleteWords(picks: Map<Id, Set<number>>) {
  const p = store.get().project;
  let n = 0;
  const cuts: { id: Id; ranges: { start: number; end: number }[] }[] = [];
  for (const [id, idx] of picks) {
    const c = ops.findClip(p, id)?.clip as SpeechClip | undefined;
    const words = c && clipWords(p, c);
    if (!c || !words || !idx.size) continue;
    const [from, to] = windowOf(c, p);
    const ranges = wordRanges(words, (_, i) => idx.has(i))
      .map((r) => ({ start: Math.max(r.start, from), end: Math.min(r.end, to) }))
      .filter((r) => r.end > r.start);
    if (ranges.length) cuts.push({ id, ranges });
    n += idx.size;
  }
  if (!cuts.length) return;
  edit(`Delete ${n} ${n === 1 ? "word" : "words"}`, (q) => cuts.reduce((r, x) => runCommand(r, "cut_ranges", { clip_id: x.id, ranges: x.ranges, ripple: true }), q));
}

/** Files someone may be talking in: not music, effects or stickers. */
export const speechFiles = (files: Asset[]) => files.filter((a) => a.hasAudio && a.duration > 0 && a.kind !== "image" && !a.sticker && !["music", "effects", "ambience"].includes(assetRole(a) ?? ""));
/** Those not heard from beginning to end yet, and the seconds left of them in
 * the language chosen, which is what Listen hears. */
export const notHeard = (files: Asset[]) => speechFiles(files).flatMap((asset) => {
  const gap = holding(asset, 0, asset.duration) ? null : missing(heard.get(keyOf(asset, usual(asset))), 0, asset.duration);
  return gap ? [{ asset, seconds: gap.end - gap.start }] : [];
});
/** The sentences heard in these files that say what is asked for. */
export const searchHeard = (files: Asset[], query: string) => findSaid(files.flatMap((a) => { const h = fullest(a); return h ? [{ asset: a.id, words: h.words }] : []; }), query);

/** For agents: the project's footage searched by what is said. It only reads:
 * hearing hours of footage is get_transcript's to do, file by file. */
export async function findSpeech(_clipId: Id, { query, assetId, limit = 30 }: { query: string; assetId?: Id; limit?: number }) {
  const scope = projectWork.capture(), all = store.get().project.assets, files = speechFiles(assetId ? all.filter((a) => a.id === assetId) : all);
  if (assetId && !files.length) throw new Error("asset_id names no file with sound that could be speech");
  await recallHeard(files);
  scope.throwIfAborted();
  const found = searchHeard(files, query);
  return {
    found: found.length,
    matches: found.slice(0, limit).map(({ asset, ...m }) => ({ asset_id: asset, name: files.find((a) => a.id === asset)!.name, ...m })),
    not_heard: notHeard(files).map(({ asset, seconds }) => ({ asset_id: asset.id, name: asset.name, seconds: +seconds.toFixed(1) })),
  };
}

/** Every word heard in a file so far, cut out of the edit or not. */
export const heardWords = (a: Asset | undefined): Word[] => fullest(a)?.words ?? [];

/** Read only the already-heard source window; never queues speech work. */
export function cachedAssetWords(a: Asset, from: number, to: number): Word[] | undefined {
  const h = holding(a, from, to);
  return h && wordsIn(h.words, from, to);
}
