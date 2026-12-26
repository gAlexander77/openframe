import { beforeEach, expect, it, vi } from "vitest";
import { clipForAsset, createProject, createTrack } from "../lib/project/defaults";
import type { Project } from "../lib/project/types";

const state = vi.hoisted(() => ({ project: undefined as unknown as Project, edits: 0 }));
vi.mock("./store", () => ({ store: { edit: (_label: string, fn: (p: Project) => Project) => { state.edits++; state.project = fn(state.project); }, subscribe: () => () => {}, get: () => ({ project: state.project, selected: new Set() }) } }));
vi.mock("./exportQueue", () => ({}));
vi.mock("./actions", () => ({ edit: (_label: string, fn: (p: Project) => Project) => { state.project = fn(state.project); } }));
vi.mock("./toast", () => ({ toast: () => "toast", updateToast: () => {}, dismiss: () => {} }));
vi.mock("../platform", () => ({ platform: {} }));
vi.mock("./media", () => ({ adoptAndImport: vi.fn() }));
const kept = vi.hoisted(() => new Map<string, unknown>());
const nameOf = (a: { src: string }, how: { model: string; language: string | null }) => `${a.src} ${how.model} ${how.language}`;
vi.mock("./heardFiles", () => ({ recallHearing: async (a: { src: string }, how: never) => kept.get(nameOf(a, how)), keepHearing: async (a: { src: string }, how: never, h: unknown) => void kept.set(nameOf(a, how), h) }));
vi.mock("../engine/analyze", () => ({ decodeMono: vi.fn(async () => new Float32Array(16000)), decodePcm: vi.fn(), frameGrays: vi.fn(), frameScores: vi.fn(), measureLoudness: vi.fn() }));
vi.mock("../engine/transcribe", () => ({ ASR_MODELS: [{ id: "tiny" }, { id: "base" }], transcribePcm: vi.fn(async () => [
  { text: " Well,", start: 24.7, end: 25 },
  { text: " um,", start: 25.28, end: 25.5 },
  { text: " we", start: 25.7, end: 26 },
  { text: " go.", start: 26.1, end: 26.4 },
]) }));
import { transcribePcm } from "../engine/transcribe";
import { decodeMono } from "../engine/analyze";
import { analyzeFillers } from "./ai";
import { runCommand } from "../lib/commands";
import { autoCaptions } from "./captions";
import { projectWork } from "./projectWork";
import { clipTranscript, clipWords, findSpeech, hearAsset, hearFiles, heardWords, notHeard, onTranscript, setSpeechLanguage, speechFiles, transcribeTrack } from "./transcript";
import { TRANSCRIPT_MODEL, TRANSLATOR } from "../lib/speechLanguage";

beforeEach(() => { vi.clearAllMocks(); vi.mocked(transcribePcm).mockReset(); vi.mocked(decodeMono).mockReset(); kept.clear(); state.edits = 0; projectWork.open(); });
it("hears only a requested clip window and reuses that window without treating the rest of a VOD as heard", async () => {
  const p = createProject();
  const a = { id: "bounded-vod", kind: "video" as const, name: "VOD.mp4", src: "vod.mp4", duration: 7200, hasAudio: true, hasVideo: true };
  p.assets = [a];
  await hearAsset(p, a.id, { from: 24, to: 27 });
  await hearAsset(p, a.id, { from: 24, to: 27 });
  expect(decodeMono).toHaveBeenCalledTimes(1);
  expect(decodeMono).toHaveBeenCalledWith(a, 23, 28, 16000, expect.any(Function), expect.any(AbortSignal));
  expect(transcribePcm).toHaveBeenCalledWith(expect.any(Float32Array), 23, expect.anything(), expect.any(Function), expect.any(AbortSignal));
  await hearAsset(p, a.id, { from: 60, to: 80 });
  expect(decodeMono).toHaveBeenCalledTimes(2);
  expect(decodeMono).toHaveBeenLastCalledWith(a, 59, 81, 16000, expect.any(Function), expect.any(AbortSignal));
});
it("searches what was heard in every file, says which were not, and hears the rest when one fails", async () => {
  const p = createProject();
  const file = (id: string, more = {}) => ({ id, kind: "audio" as const, name: `${id}.wav`, src: `${id}.wav`, duration: 30, hasAudio: true, hasVideo: false, ...more });
  p.assets = [file("talk"), file("broken"), file("other"), file("song", { role: "music" }), file("photo", { kind: "image", hasAudio: false })];
  state.project = p;
  expect(speechFiles(p.assets).map((a) => a.id)).toEqual(["talk", "broken", "other"]);
  await hearAsset(p, "talk");
  expect(await findSpeech("", { query: "we go" })).toEqual({
    found: 1,
    matches: [{ asset_id: "talk", name: "talk.wav", start: 24.7, end: 26.4, said: "Well, um, we go.", score: 1 }],
    not_heard: [{ asset_id: "broken", name: "broken.wav", seconds: 30 }, { asset_id: "other", name: "other.wav", seconds: 30 }],
  });
  await expect(findSpeech("", { query: "we", assetId: "song" })).rejects.toThrow("no file with sound");
  vi.mocked(decodeMono).mockRejectedValueOnce(new Error("unreadable"));
  await hearFiles(notHeard(p.assets).map((w) => w.asset));
  expect(notHeard(p.assets).map((w) => w.asset.id)).toEqual(["broken"]);
});
const recording = (more = {}) => ({ id: "a", kind: "audio" as const, name: "a.wav", src: "a.wav", duration: 60, hasAudio: true, hasVideo: false, ...more });
const say = (text: string) => async (_pcm: unknown, at: number) => [{ text: ` ${text}.`, start: at + 5, end: at + 5.5 }];
it("clips heard in another language leave the whole hearing as it was, in this session and the next", async () => {
  const p = createProject();
  p.assets = [recording()];
  state.project = p;
  await hearAsset(p, "a");
  for (const from of [10, 40]) { vi.mocked(transcribePcm).mockImplementationOnce(say("hola")); await hearAsset(p, "a", { from, to: from + 5, language: "es" }); }
  const whole = { found: 1, matches: [{ said: "Well, um, we go." }], not_heard: [] };
  expect(await findSpeech("", { query: "go" })).toMatchObject(whole);
  // The clip itself is read as it was asked for.
  expect((await clipTranscript("", { assetId: "a", from: 10, to: 15 })).words.map((w) => w.text)).toEqual([" hola."]);
  projectWork.open();
  expect(await findSpeech("", { query: "go" })).toMatchObject(whole);
});
it("a file put in place of another is not searched by the old one's words", async () => {
  const p = createProject();
  p.assets = [recording()];
  await hearAsset(p, "a");
  state.project = { ...p, assets: [recording({ src: "other.wav" })] };
  expect(await findSpeech("", { query: "go" })).toMatchObject({ found: 0, not_heard: [{ asset_id: "a", seconds: 60 }] });
  // And back again (Undo).
  state.project = p;
  expect(await findSpeech("", { query: "go" })).toMatchObject({ found: 1, not_heard: [] });
});
it("the language changed while listening is the one it is heard in, and a wrong guess of an agent does not outlive Listen", async () => {
  const p = createProject(), heardAs = () => vi.mocked(transcribePcm).mock.calls.map((c) => c[2].language);
  p.assets = [recording()];
  state.project = p;
  vi.mocked(transcribePcm).mockImplementationOnce(async (_pcm, at) => { setSpeechLanguage("spanish"); return say("ola")(0, at); }).mockImplementationOnce(say("hola"));
  await hearAsset(p, "a");
  expect(heardAs()).toEqual([null, "spanish"]);
  expect(await findSpeech("", { query: "hola" })).toMatchObject({ found: 1, not_heard: [] });
  setSpeechLanguage("english");
  expect(await findSpeech("", { query: "hola" })).toMatchObject({ found: 0, not_heard: [{ seconds: 60 }] });
  vi.mocked(transcribePcm).mockImplementationOnce(say("allo"));
  await hearAsset(p, "a", { to: 10, language: "french" });
  await hearFiles(notHeard(p.assets).map((w) => w.asset));
  expect(await findSpeech("", { query: "go" })).toMatchObject({ found: 1, not_heard: [] });
  expect(heardAs().at(-1)).toBe(null);
});
it("a hearing canceled near its end keeps its minutes and goes on from there", async () => {
  const p = createProject();
  p.assets = [recording({ duration: 180 })];
  state.project = p;
  vi.mocked(transcribePcm).mockImplementationOnce(say("one")).mockImplementationOnce(say("two")).mockRejectedValueOnce(new Error("canceled"));
  await expect(hearAsset(p, "a")).rejects.toThrow("canceled");
  projectWork.open();
  expect(await findSpeech("", { query: "two" })).toMatchObject({ found: 1, not_heard: [{ seconds: 60 }] });
  vi.mocked(decodeMono).mockClear();
  vi.mocked(transcribePcm).mockImplementationOnce(say("three"));
  expect(await hearAsset(p, "a")).toMatchObject({ audio_seconds: 60, cached: false });
  expect(vi.mocked(decodeMono).mock.calls.map((c) => [c[1], c[2]])).toEqual([[117, 180]]);
  for (const word of ["one", "two", "three"]) expect(await findSpeech("", { query: word })).toMatchObject({ found: 1, not_heard: [] });
});
/** A recording that says these words: whatever is asked for is cut from it. */
const speaks = (words: { text: string; start: number; end: number }[]) => {
  vi.mocked(decodeMono).mockImplementation(async (_a, lo, hi) => Object.assign(new Float32Array(16), { lo, hi }));
  vi.mocked(transcribePcm).mockImplementation(async (pcm) => {
    const { lo, hi } = pcm as unknown as { lo: number; hi: number };
    return words.filter((w) => w.end > lo && w.start < hi).map((w) => ({ ...w, start: Math.max(lo, w.start), end: Math.min(hi, w.end) }));
  });
};
it("no word is lost or said twice where listening stopped, wherever that was", async () => {
  const said = Array.from({ length: 300 }, (_, i) => ({ text: ` w${i}${i % 9 === 8 ? "." : ""}`, start: i * 0.4, end: i * 0.4 + 0.4 }));
  const all = said.map((w) => w.text), heardAll = (a: never) => heardWords(a).map((w) => w.text);
  for (const stop of [7, 24.1, 33.33, 59.9, 60, 61.7, 90.25]) {
    vi.clearAllMocks(); kept.clear(); projectWork.open(); speaks(said);
    const p = createProject();
    p.assets = [recording({ duration: 120 })];
    await hearAsset(p, "a", { to: stop });
    await hearAsset(p, "a");
    expect(heardAll(p.assets[0] as never), `stopped at ${stop}`).toEqual(all);
    // And up to a part that was heard before.
    kept.clear(); projectWork.open();
    await hearAsset(p, "a", { from: stop, to: 120 });
    await hearAsset(p, "a", { to: stop + 6 });
    expect(heardAll(p.assets[0] as never), `joined at ${stop}`).toEqual(all);
  }
});
it("an agent's language neither changes what a click deletes unseen nor takes another clip's words", async () => {
  const p = createProject(), a = recording({ duration: 100 });
  p.fps = { num: 30, den: 1 };
  const c1 = { ...clipForAsset(a, 0, p.fps), id: "c1", duration: 300 }, c2 = { ...clipForAsset(a, 300, p.fps), id: "c2", duration: 300, in: 60 };
  p.assets = [a];
  p.tracks = [{ ...createTrack("audio", "V"), role: "dialog", clips: [c1, c2] }];
  state.project = p;
  speaks([{ text: " One", start: 1, end: 2 }, { text: " two", start: 62, end: 63 }]);
  await hearAsset(p, "a", { to: 13 });
  // Whoever draws the words is told whenever they are others.
  let drawn = clipWords(p, c1 as never);
  const off = onTranscript(() => { drawn = clipWords(p, c1 as never); });
  vi.mocked(transcribePcm).mockImplementationOnce(async () => [{ text: " Hola", start: 4, end: 5 }]);
  await clipTranscript("c1", { language: "es" });
  expect(drawn?.map((w) => w.text)).toEqual([" Hola"]);
  expect(clipWords(p, c1 as never)).toEqual(drawn);
  off();
  await transcribeTrack(p.tracks[0].id);
  expect(clipWords(p, c2 as never)?.map((w) => w.text)).toEqual([" two"]);
  expect(clipWords(p, c1 as never)).not.toBeNull();
});
it("Listen says the seconds it will hear, and nothing is past the end", async () => {
  const p = createProject();
  p.assets = [recording({ duration: 600 })];
  state.project = p;
  speaks([]);
  await hearAsset(p, "a", { to: 540, language: "es" });
  expect(notHeard(p.assets)[0].seconds).toBe(600);
  await expect(clipTranscript("", { assetId: "a", from: 700 })).rejects.toThrow("a.wav is 600 s long");
});
it("a file heard once is known in the next session", async () => {
  const p = createProject();
  p.assets = [recording()];
  await hearAsset(p, "a");
  // The next session, and another project: the file has another id there.
  projectWork.open();
  state.project = { ...p, assets: [{ ...p.assets[0], id: "b" }] };
  vi.mocked(transcribePcm).mockClear();
  expect(await findSpeech("", { query: "go" })).toMatchObject({ matches: [{ asset_id: "b", said: "Well, um, we go." }], not_heard: [] });
  expect((await hearAsset(state.project, "b")).cached).toBe(true);
  expect(transcribePcm).not.toHaveBeenCalled();
  // Another language chosen: heard again.
  setSpeechLanguage("spanish");
  expect((await findSpeech("", { query: "go" })).not_heard).toHaveLength(1);
  setSpeechLanguage("english");
});
it("a long file's progress runs once, from its beginning to its end", async () => {
  const p = createProject();
  p.assets = [{ id: "long", kind: "audio", name: "long.wav", src: "long.wav", duration: 180, hasAudio: true, hasVideo: false }];
  for (let minute = 0; minute < 3; minute++) vi.mocked(transcribePcm).mockImplementationOnce(async (_pcm, _at, _hear, onProgress) => { onProgress({ stage: "transcribing", progress: 0.5 }); return []; });
  const seen: number[] = [];
  await hearAsset(p, "long", {}, undefined, (s) => seen.push(+s.progress.toFixed(2)));
  expect(seen).toEqual([0.17, 0.5, 0.83]);
});
it("get_transcript and filler removal share a clip-window hearing, including ' um,'", async () => {
  projectWork.open();
  const p = createProject();
  const asset = { id: "source", kind: "audio" as const, name: "interview.wav", src: "interview.wav", duration: 34, hasAudio: true, hasVideo: false };
  const clip = { ...clipForAsset(asset, 0, p.fps), in: 24, duration: 90 };
  state.project = { ...p, assets: [asset], tracks: [{ ...createTrack("audio", "Interview"), role: "dialog", clips: [clip] }] };
  const transcript = await clipTranscript(clip.id);
  const fillers = await analyzeFillers(clip.id);
  expect(transcript.words.map((w) => w.text)).toContain(" um,");
  expect(fillers.words).toEqual(["um,"]);
  expect(fillers.heard).toBe(transcript.words.length);
  expect(decodeMono).toHaveBeenCalledWith(asset, 20, 31, 16000, expect.any(Function), expect.any(AbortSignal));
  expect(transcribePcm).toHaveBeenCalledTimes(1);
  // A different model still means a deliberate new hearing, as in the UI.
  await analyzeFillers(clip.id, { model: "onnx-community/whisper-small.en_timestamped" });
  expect(transcribePcm).toHaveBeenCalledTimes(2);
});


it("auto captions maps cut source words, applies only the new look, and edits once", async () => {
  const p = createProject();
  const asset = { id: "captions-source", kind: "audio" as const, name: "interview.wav", src: "interview.wav", duration: 34, hasAudio: true, hasVideo: false };
  const clip = { ...clipForAsset(asset, 0, p.fps), in: 24, duration: 90 };
  state.project = { ...p, assets: [asset], tracks: [{ ...createTrack("audio", "Interview"), role: "dialog", clips: [clip] }] };
  state.project = runCommand(state.project, "add_captions", { captions: [{ start: 4, end: 5, text: "Existing" }], style: { color: "#ff0000" } });
  state.project = runCommand(state.project, "cut_ranges", { clip_id: clip.id, ranges: [{ start: 25.1, end: 25.6 }], ripple: true });
  const result = await autoCaptions("", { words_per_caption: 2, replace: false, look: "pop", style: { color: "#00ffff" }, y: -0.2, detail: "full" });
  expect(result.words).toBe(3);
  // The default English model (base.en) refuses a language; the desktop run threw on "en".
  expect(vi.mocked(transcribePcm).mock.calls.at(-1)![2]).toMatchObject({ language: null });
  expect(result.captions!.map((c) => c.text)).toEqual(["Well,", "we go."]);
  expect(result.captions![1].start).toBeCloseTo(1.2, 2);
  expect(state.edits).toBe(1);
  const texts = state.project.tracks.flatMap((t) => t.clips).filter((c) => c.type === "text");
  expect(texts.find((c) => c.text === "Existing")!.style.color).toBe("#ff0000");
  const added = texts.find((c) => c.text === "we go.")!;
  expect(added.style.color).toBe("#00ffff");
  expect(added.style.highlight).toBeDefined();
  expect(added.wordTimes).toHaveLength(2);
  expect(added.transform.y).toBe(-0.2);
});

it("translated captions are not kept as what was said, and any language is heard for itself", async () => {
  const p = createProject();
  const asset = { id: "spanish-source", kind: "audio" as const, name: "charla.wav", src: "charla.wav", duration: 3, hasAudio: true, hasVideo: false };
  const clip = clipForAsset(asset, 0, p.fps), hears = () => vi.mocked(transcribePcm).mock.calls.at(-1)![2];
  state.project = { ...p, assets: [asset], tracks: [{ ...createTrack("audio", "Interview"), role: "dialog", clips: [clip] }] };
  vi.mocked(transcribePcm).mockResolvedValueOnce([{ text: " Good", start: 0.2, end: 0.6 }, { text: " morning.", start: 0.6, end: 1.2 }]);
  const english = await autoCaptions("", { translate: true, detail: "full" });
  expect(english.captions!.map((c) => c.text)).toEqual(["Good morning."]);
  expect(hears()).toMatchObject({ model: TRANSLATOR, language: null, translate: true });
  // What was said is heard for itself: the translation is not taken for it.
  vi.mocked(transcribePcm).mockResolvedValueOnce([{ text: " Buenos", start: 0.2, end: 0.6 }, { text: " días.", start: 0.6, end: 1.2 }]);
  const said = await autoCaptions("", { language: "auto", detail: "full" });
  expect(said.captions!.map((c) => c.text)).toEqual(["Buenos días."]);
  expect(hears()).toMatchObject({ language: null });
  expect(hears().model).not.toContain(".en");
  expect(hears().translate).toBeFalsy();
  // A named language is another hearing than a guessed one.
  vi.mocked(transcribePcm).mockResolvedValueOnce([{ text: " Hola.", start: 0.2, end: 0.6 }]);
  await autoCaptions("", { language: "es", detail: "full" });
  expect(hears()).toMatchObject({ language: "es" });
  await expect(autoCaptions("", { translate: true, language: "auto", model: TRANSCRIPT_MODEL })).rejects.toThrow(/only English/);
});

it("a file heard in its own language stays so for captions and fillers, until the choice changes", async () => {
  const p = createProject();
  const asset = { id: "own-language", kind: "audio" as const, name: "charla.wav", src: "charla.wav", duration: 3, hasAudio: true, hasVideo: false };
  const clip = clipForAsset(asset, 0, p.fps), calls = () => vi.mocked(transcribePcm).mock.calls;
  state.project = { ...p, assets: [asset], tracks: [{ ...createTrack("audio", "Interview"), role: "dialog", clips: [clip] }] };
  vi.mocked(transcribePcm).mockImplementationOnce(async (_pcm, _at, hear) => {
    hear.last = "es"; // told by ear, as the engine writes it
    return [{ text: " Buenos", start: 0.2, end: 0.6 }, { text: " días.", start: 0.6, end: 1.2 }];
  });
  expect(await clipTranscript(clip.id, { language: "auto" })).toMatchObject({ language: "es", cached: false });
  const before = calls().length;
  expect((await autoCaptions("", { detail: "full" })).captions!.map((c) => c.text)).toEqual(["Buenos días."]);
  await analyzeFillers(clip.id);
  expect(calls().length).toBe(before);
  setSpeechLanguage("french");
  await clipTranscript(clip.id);
  expect(calls().length).toBe(before + 1);
  expect(calls().at(-1)![2]).toMatchObject({ language: "french", model: expect.not.stringContaining(".en_") });
  setSpeechLanguage("english");
  await clipTranscript(clip.id);
  expect(calls().at(-1)![2]).toMatchObject({ language: null, model: TRANSCRIPT_MODEL });
});

it("auto captions keeps the script spelling and clips to a requested stretch", async () => {
  const p = createProject();
  const asset = { id: "script-source", kind: "audio" as const, name: "voice.wav", src: "voice.wav", duration: 3, hasAudio: true, hasVideo: false, speech: { text: "Save 20% off today.", voice: "af_heart", speed: 1 } };
  vi.mocked(transcribePcm).mockResolvedValueOnce([
    { text: " save", start: 0.2, end: 0.5 }, { text: " twenty", start: 0.6, end: 0.9 }, { text: " percent", start: 0.9, end: 1.2 }, { text: " off", start: 1.3, end: 1.5 }, { text: " today.", start: 1.6, end: 2 },
  ]);
  state.project = { ...p, assets: [asset], tracks: [{ ...createTrack("audio", "Voiceover"), role: "dialog", clips: [clipForAsset(asset, 0, p.fps)] }] };
  const full = await autoCaptions("", { words_per_caption: 2, detail: "full" });
  expect(full.captions!.map((c) => c.text).join(" ")).toBe("Save 20% off today.");
  const partial = await autoCaptions("", { start: 1.3, end: 1.9, detail: "full" });
  expect(partial.captions!.every((c) => c.start >= 1.3 && c.end <= 1.9)).toBe(true);
  expect(partial.words).toBe(2);
  expect(state.project.tracks.flatMap((t) => t.clips).filter((c) => c.type === "text")).toHaveLength(partial.count);
  expect(transcribePcm).toHaveBeenCalledTimes(1);
});

it("refuses an empty or music-only timeline without editing", async () => {
  state.project = createProject();
  await expect(autoCaptions("")).rejects.toThrow(/Nothing.*speech/);
  const p = state.project;
  const asset = { id: "music-source", kind: "audio" as const, name: "song.wav", src: "song.wav", duration: 3, hasAudio: true, hasVideo: false };
  state.project = { ...p, assets: [asset], tracks: [{ ...createTrack("audio", "Music"), role: "music", clips: [clipForAsset(asset, 0, p.fps)] }] };
  await expect(autoCaptions("")).rejects.toThrow(/Nothing.*speech/);
  expect(state.edits).toBe(0);
  expect(transcribePcm).not.toHaveBeenCalled();
});


it("shares simultaneous transcript and filler requests for one asset", async () => {
  const p = createProject();
  const asset = { id: "simultaneous-source", kind: "audio" as const, name: "interview.wav", src: "interview.wav", duration: 34, hasAudio: true, hasVideo: false };
  const clip = { ...clipForAsset(asset, 0, p.fps), in: 24, duration: 90 };
  state.project = { ...p, assets: [asset], tracks: [{ ...createTrack("audio", "Interview"), role: "dialog", clips: [clip] }] };
  const [transcript, fillers] = await Promise.all([clipTranscript(clip.id), analyzeFillers(clip.id)]);
  expect(fillers.heard).toBe(transcript.words.length);
  expect(fillers.words).toEqual(["um,"]);
  expect(transcribePcm).toHaveBeenCalledTimes(1);
});

it("reports whole-line readability from exact frames before rounding answer timestamps", async () => {
  const p = createProject({ fps: { num: 30, den: 1 } });
  const asset = { id: "short-caption-source", kind: "audio" as const, name: "short.wav", src: "short.wav", duration: 25 / 30, hasAudio: true, hasVideo: false };
  const c = clipForAsset(asset, 0, p.fps);
  vi.mocked(transcribePcm).mockResolvedValueOnce([{ text: "Hello.", start: 0, end: 0.4 }]);
  state.project = { ...p, assets: [asset], tracks: [{ ...createTrack("audio", "Dialog"), role: "dialog", clips: [c] }] };
  const result = await autoCaptions("", { detail: "full" });
  expect(result.last.end).toBe(0.833);
  expect(result.readability?.met).toBe(true);
});

it("captions a 30-second middle clip by hearing 36 seconds, then reuses it for transcript", async () => {
  const p = createProject({ fps: { num: 30, den: 1 } });
  const asset = { id: "six-minute-window", kind: "audio" as const, name: "VOD.wav", src: "six.wav", duration: 360, hasAudio: true, hasVideo: false };
  const clip = { ...clipForAsset(asset, 0, p.fps), in: 180, duration: 900 };
  state.project = { ...p, assets: [asset], tracks: [{ ...createTrack("audio", "Dialog"), role: "dialog", clips: [clip] }] };
  vi.mocked(decodeMono).mockResolvedValueOnce(new Float32Array(36 * 16000));
  vi.mocked(transcribePcm).mockResolvedValueOnce([{ text: " Hello.", start: 181, end: 182 }]);
  const result = await autoCaptions("");
  expect(decodeMono).toHaveBeenCalledWith(asset, 176, 214, 16000, expect.any(Function), expect.any(AbortSignal));
  expect(result).toMatchObject({ audio_seconds: 36, model: "onnx-community/whisper-base.en_timestamped", words: 1 });
  const reused = await clipTranscript(clip.id);
  expect(reused).toMatchObject({ audio_seconds: 0, cached: true });
  expect(transcribePcm).toHaveBeenCalledTimes(1);
});

it("a project switch rejects a queued hearing promptly and discards late words", async () => {
  const p = createProject();
  const asset = { id: "canceled-source", kind: "audio" as const, name: "VOD.wav", src: "canceled.wav", duration: 360, hasAudio: true, hasVideo: false };
  const clip = { ...clipForAsset(asset, 0, p.fps), in: 180, duration: 900 };
  state.project = { ...p, assets: [asset], tracks: [{ ...createTrack("audio", "Dialog"), role: "dialog", clips: [clip] }] };
  let finish!: (words: { text: string; start: number; end: number }[]) => void;
  vi.mocked(transcribePcm).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const hearing = clipTranscript(clip.id);
  const canceled = expect(hearing).rejects.toMatchObject({ name: "AbortError" });
  await vi.waitFor(() => expect(transcribePcm).toHaveBeenCalledTimes(1));
  projectWork.close();
  await canceled;
  finish([{ text: "late", start: 181, end: 182 }]);
  projectWork.open();
  await clipTranscript(clip.id);
  expect(transcribePcm).toHaveBeenCalledTimes(2);
});

it("hears a long source in bounded overlapping windows and drops words on session end", async () => {
  const p = createProject();
  const asset = { id: "long-bounded-source", kind: "audio" as const, name: "long.wav", src: "long.wav", duration: 181, hasAudio: true, hasVideo: false };
  p.assets = [asset];
  vi.mocked(transcribePcm).mockImplementation(async (_pcm, offset) => [{ text: "spoken", start: offset + 2, end: offset + 3 }]);
  const result = await hearAsset(p, asset.id);
  expect(result.cached).toBe(false);
  expect(vi.mocked(decodeMono).mock.calls.map(c => [c[1], c[2]])).toEqual([[0, 61], [57, 121], [117, 181], [177, 181]]);
  expect(vi.mocked(decodeMono).mock.calls.every(c => c[2] - c[1] <= 64)).toBe(true);
  const count = vi.mocked(decodeMono).mock.calls.length;
  expect((await hearAsset(p, asset.id)).cached).toBe(true);
  projectWork.close(); projectWork.open(); kept.clear();
  expect((await hearAsset(p, asset.id)).cached).toBe(false);
  expect(decodeMono).toHaveBeenCalledTimes(count * 2);
});
