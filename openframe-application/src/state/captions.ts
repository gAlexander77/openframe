// Captions in the app: generate (local Whisper), import and export SRT/VTT,
// restyle all at once. Results land through the add_captions command, so a
// person, the auto-captioner and an agent with its own transcript all
// produce the same clips.

import { useSyncExternalStore } from "react";
import { ASR_MODELS, transcribeTimeline, type TranscribeProgress } from "../engine/transcribe";
import { captionReading, currentCaptions, type Caption, DEFAULT_LINES, growToRead, parseSubtitles, toSrt, toVtt, readableCaptions, wordsToCaptions } from "../lib/captions";
import { lookWords } from "../lib/captionLooks";
import { checkProject } from "../lib/designCheck";
import { LockedTrackError, runCommand } from "../lib/commands";
import { trackRole, assetsOf } from "../lib/audioRoles";
import { movedWords, timelineWords } from "../lib/transcript";
import * as ops from "../lib/project/ops";
import { framesToSeconds } from "../lib/time";
import { hearClip, speechClips } from "./transcript";
import { withScripts } from "../lib/scriptWords";
import { CAPTION_LOOKS } from "../lib/captionLooks";
import type { Project, TextStyle } from "../lib/project/types";
import { platform } from "../platform";
import { sayRefused } from "./lockNotice";
import { store } from "./store";
import { dismiss, toast, updateToast } from "./toast";
import { projectWork } from "./projectWork";

export { captionClips, currentCaptions } from "../lib/captions";

let running: AbortController | null = null;

const LOOK_KEY = "ve.captionLook";

/** The look generated captions get: the last one picked in the Captions
 * tab, a per-viewer preference; Classic is how add_captions makes them. */
function captionLook(): string {
  try {
    const id = localStorage.getItem(LOOK_KEY);
    if (id && CAPTION_LOOKS[id]) return id;
  } catch {
    /* storage blocked: the default */
  }
  return "classic";
}

export function setCaptionLook(look: string) {
  setCaptionsUi({ look });
  try {
    localStorage.setItem(LOOK_KEY, look);
  } catch {
    /* storage blocked: the choice lasts until the app closes */
  }
}

/** The Captions tab's choices, and its job while one runs: here rather than
 * in the tab, which is gone while another one shows. */
interface CaptionsUi { language: string; model: string; replace: boolean; oneWord: boolean; look: string; busy: TranscribeProgress | null }
let ui: CaptionsUi = { language: "english", model: ASR_MODELS[1].id, replace: true, oneWord: false, look: captionLook(), busy: null };
const listeners = new Set<() => void>();
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export function setCaptionsUi(patch: Partial<CaptionsUi>) {
  ui = { ...ui, ...patch };
  listeners.forEach((l) => l());
}
export const useCaptionsUi = () => useSyncExternalStore(subscribe, () => ui);

export function cancelCaptions() {
  running?.abort();
}

const STAGE: Record<TranscribeProgress["stage"], string> = {
  mixing: "Preparing audio",
  downloading: "Downloading speech model (first time only)",
  transcribing: "Recognizing speech",
};

/** Add captions and give a look, or any of set_caption_look's settings, to
 * the new ones only: captions already there keep theirs. */
function addStyled(p: Project, captions: Caption[], replace: boolean, args: Record<string, unknown>): Project {
  const old = new Set(p.tracks.flatMap((t) => t.clips.map((c) => c.id)));
  const next = runCommand(p, "add_captions", { captions, replace });
  if (!Object.keys(args).length) return next;
  const styled = runCommand({ ...next, tracks: next.tracks.map((t) => ({ ...t, clips: t.clips.filter((c) => !old.has(c.id)) })) }, "set_caption_look", args);
  const made = new Map(styled.tracks.flatMap((t) => t.clips.map((c) => [c.id, c] as const)));
  return { ...next, tracks: next.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => made.get(c.id) ?? c) })) };
}

/** Captions that new ones cannot replace: said before the listening, not
 * after it. */
const lockedCaptions = (p: Project) => p.tracks.find((t) => t.locked && t.clips.some((c) => c.type === "text" && c.caption));

export async function generateCaptions(opts: { model: string; language: string | null; replace: boolean; oneWord?: boolean; look?: string }) {
  if (running) return;
  const locked = opts.replace && lockedCaptions(store.get().project);
  if (locked) return sayRefused(new LockedTrackError(locked, "add_captions"), "");
  running = new AbortController();
  setCaptionsUi({ busy: { stage: "mixing", progress: 0 } });
  const signal = AbortSignal.any([running.signal, projectWork.capture()]);
  const id = toast("Preparing audio…", "progress", undefined, { label: "Cancel", run: cancelCaptions });
  try {
    const { project, nest } = store.get();
    const heard = await transcribeTimeline(
      project,
      opts,
      (s) => {
        setCaptionsUi({ busy: s });
        updateToast(id, { text: `${STAGE[s.stage]}…`, progress: s.progress });
      },
      signal,
    );
    signal.throwIfAborted();
    // A voice line read from a script (add_voiceover, text to speech) says
    // its script: Whisper only times it (ADR-092).
    const said = withScripts(project, heard);
    const now = store.get();
    if (now.nest.map((e) => e.id).join() !== nest.map((e) => e.id).join())
      return void toast("Captions weren't added: another timeline was opened while they were made. Generate them again on the one you want captioned.", "error", 12000, { label: "Generate here", run: () => void generateCaptions(opts) });
    // Editing goes on while the speech is recognized: each word goes where
    // it is said now.
    const words = movedWords(project, now.project, said);
    // One word at a time (CapCut's short-form style): no line can hold two.
    const caps = opts.oneWord ? wordsToCaptions(words, { ...DEFAULT_LINES, maxChars: 1, minDuration: 0.25 }) : readableCaptions(words, DEFAULT_LINES, framesToSeconds(ops.projectDuration(now.project), now.project.fps));
    if (!caps.length) {
      toast(said.length ? "The speech that was heard is no longer on the timeline" : "No speech found in the timeline's audio", "info");
      return;
    }
    store.edit("Auto captions", (p) => addStyled(p, caps, opts.replace, opts.look && opts.look !== "classic" ? { look: opts.look } : {}));
    toast(`Added ${caps.length} captions`);
  } catch (e) {
    if ((e as Error).name !== "AbortError") sayRefused(e, captionsError(e));
  } finally {
    dismiss(id);
    running = null;
    setCaptionsUi({ busy: null });
  }
}

/** What went wrong, in words a user can act on. The usual failure is the
 * first-run model download (offline, blocked), which the browser reports
 * only as "Failed to fetch" (Chrome), "NetworkError…" (Firefox) or "Load
 * failed" (Safari). */
function captionsError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/failed to fetch|networkerror|load failed/i.test(msg))
    return "Couldn't download the speech model. Check your internet connection and try again; after the first download, captions work offline.";
  return `Captions failed: ${msg}`;
}

export async function importCaptions(file: File) {
  const signal = projectWork.capture();
  const caps = parseSubtitles(await file.text());
  if (signal.aborted) return;
  if (!caps.length) {
    toast(`${file.name} has no captions this app can read (SRT or WebVTT)`, "error");
    return;
  }
  store.edit(`Import ${file.name}`, (p) => runCommand(p, "add_captions", { captions: caps }));
  toast(`Imported ${caps.length} captions`);
}

export async function exportCaptions(format: "srt" | "vtt") {
  const p = store.get().project;
  const caps = currentCaptions(p);
  if (!caps.length) return toast("There are no captions to export yet");
  const target = await platform.createExportTarget(p.name, format);
  if (!target) return;
  const bytes = new TextEncoder().encode(format === "srt" ? toSrt(caps) : toVtt(caps));
  const w = target.writable.getWriter();
  await w.write({ type: "write", data: bytes, position: 0 });
  await w.close();
  await target.reveal();
  toast(`Exported ${target.displayName}`);
}

/** Give every caption the same style (CapCut's "Apply to all"). */
export function styleAllCaptions(style: TextStyle, y: number) {
  store.edit("Style all captions", (p) => ({
    ...p,
    tracks: p.tracks.map((t) => ({
      ...t,
      clips: t.clips.map((c) => (c.type === "text" && c.caption ? { ...c, style: { ...style }, transform: { ...c.transform, y } } : c)),
    })),
  }));
}

/** Agent captions use the same source hearing as transcript editing, then
 * map each piece separately: no caption spans a removed source window. */
export async function autoCaptions(_target: string, opts: { replace?: boolean; words_per_caption?: number; start?: number; end?: number; style?: Partial<TextStyle>; y?: number; look?: string; model?: string; language?: string; track_ids?: string[]; detail?: string } = {}) {
  const p = store.get().project, signal = projectWork.capture();
  const locked = opts.replace !== false && lockedCaptions(p);
  if (locked) throw new LockedTrackError(locked, "auto_captions");
  const perCaption = lookWords(opts.look, opts.words_per_caption);
  const notice = toast("Listening for captions\u2026", "progress");
  try {
    const end = opts.end ?? framesToSeconds(ops.projectDuration(p), p.fps), start = opts.start ?? 0;
    if (opts.end !== undefined && end <= start) throw new Error("end must be after start");
    for (const id of opts.track_ids ?? []) if (!ops.findTrack(p, id)) throw new Error(`No track with id ${id}`);
    const tracks = p.tracks.filter((t) => !t.muted && (opts.track_ids ? opts.track_ids.includes(t.id) : !["music", "effects"].includes(trackRole(t, assetsOf(p)) ?? "")));
    const clips = tracks.flatMap((t) => speechClips(p, t)).filter((c) => !c.disabled && c.volume > 0 && framesToSeconds(c.start, p.fps) < end && framesToSeconds(c.start + c.duration, p.fps) > start);
    if (!clips.length) throw new Error("Nothing on the selected timeline tracks has speech (muted, reversed and speed-curved clips are excluded)");
    const language = opts.language === "English" ? "en" : opts.language ?? "en";
    const model = opts.model ?? (language === "en" || language === "english" ? undefined : "onnx-community/whisper-base_timestamped");
    // The default English model (base.en) refuses a language: name one only
    // for a multilingual model.
    const english = model === undefined || /\.en(_|$)/.test(model);
    const caps: Caption[] = [];
    let heard = 0, audio_seconds = 0, elapsed_seconds = 0;
    let heardModel = model ?? "onnx-community/whisper-base.en_timestamped";
    for (const [i, c] of clips.entries()) {
      const hearing = await hearClip(p, c, { model, language: english ? null : language, start, end }, signal, s => updateToast(notice, { progress: (i + s.progress) / clips.length, text: `${s.stage}: captions for clip ${i + 1} of ${clips.length}` }));
      audio_seconds += hearing.audio_seconds; elapsed_seconds += hearing.elapsed_seconds; heardModel = hearing.model;
      const words = timelineWords(p, c, hearing.words, start, end);
      heard += words.length;
      const limit = Math.min(end, framesToSeconds(c.start + c.duration, p.fps));
      caps.push(...(perCaption ? wordsToCaptions(words, { ...DEFAULT_LINES, maxWords: perCaption, minDuration: 0.25 }).map(x => ({ ...x, end: Math.min(x.end, limit) })) : readableCaptions(words, DEFAULT_LINES, limit)));
    }
    signal.throwIfAborted();
    if (store.get().project !== p) throw new Error("The project changed while listening; run auto_captions again");
    if (!caps.length) throw new Error("No speech found on the selected timeline tracks");
    caps.sort((a, b) => a.start - b.start);
    // Whole-line cues take the reading time the next piece's first breath leaves them.
    if (!perCaption) caps.splice(0, caps.length, ...growToRead(caps, end));
    const old =new Set(p.tracks.flatMap((t) => t.clips.map((c) => c.id)));
    store.edit("Auto captions", (q) => addStyled(q, caps, opts.replace !== false, { ...(opts.look ? { look: opts.look } : {}), ...(opts.style ? { style: opts.style } : {}), ...(opts.y !== undefined ? { y: opts.y } : {}) }));
    const made = store.get().project.tracks.flatMap((t) => t.clips.filter((c) => !old.has(c.id) && c.type === "text" && c.caption).map((c) => ({ id: c.id, track_id: t.id, text: c.type === "text" ? c.text : "", start: framesToSeconds(c.start, p.fps), end: framesToSeconds(c.start + c.duration, p.fps) }))).sort((a, b) => a.start - b.start);
    const brief = ({ text, start, end }: typeof made[number]) => ({ text, start: +start.toFixed(3), end: +end.toFixed(3) });
    const unreadable = made.filter(c => !captionReading(c).met).map(c => ({ ...brief(c), characters_per_second: +captionReading(c).cps.toFixed(1) }));
    const readability = perCaption ? undefined : { met: !unreadable.length, ...(unreadable.length ? { findings: unreadable, note: "Some cues still miss the reading-time rule; review these cues and shorten the text or extend the available time." } : {}) };
    // A title already where the captions go (a lower third added before
    // them) is said now, with the move that clears it: the blind
    // documentary test only saw it in a contact sheet (ADR-148).
    let overlaps: { clip_id?: string; at?: number; message: string; fix?: string }[] = [];
    try {
      overlaps = checkProject(store.get().project, "any").findings.filter((f) => f.rule === "text_overlaps_text").map((f) => ({ clip_id: f.clip_id, at: f.at, message: f.message, fix: f.fix }));
    } catch {
      // The captions are made; a check that cannot run (a timeline with no main track) says nothing.
    }
    return { audio_seconds, elapsed_seconds, model: heardModel, readability, count: made.length, track_id: made[0].track_id, first: brief(made[0]), last: brief(made.at(-1)!), seconds: +made.reduce((n, c) => n + c.end - c.start, 0).toFixed(3), words: heard, ...(overlaps.length ? { overlaps } : {}), ...(opts.detail === "full" ? { captions: made.map(brief) } : {}) };
  } finally { dismiss(notice); }
}
