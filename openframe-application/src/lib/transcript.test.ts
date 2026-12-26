import { runCommand } from "./commands";
import { checkProject, type Measured } from "./designCheck";
import type { Asset, AudioClip, VideoClip } from "./project/types";
import { createProject, createTrack, clipForAsset } from "./project/defaults";
import { clipEnd, deleteClips, findClip, mainTrack, moveClip, setSpeed, splitClip, trimClip, updateTrack } from "./project/ops";
import { expect, it } from "vitest";
import { echo, joinAt, merge, missing, movedWords, onSound, speechWindow, splitWords, timelineWords, wordRanges, wordsIn } from "./transcript";

const w = (text: string, start: number, end: number) => ({ text, start, end });
const words = [w("So", 0, 0.3), w("this", 0.4, 0.6), w("part", 0.65, 0.9), w("goes", 0.95, 1.2), w("away", 1.25, 1.5), w("now", 2.5, 2.8)];

it("cuts a run of deleted words between its kept neighbors, with a guard", () => {
  // "part goes" deleted: from after "this" to before "away".
  expect(wordRanges(words, (_, i) => i === 2 || i === 3)).toEqual([{ start: 0.64, end: 1.21 }]);
  // The last words deleted: reach past their end, but not to the next word.
  expect(wordRanges(words, (_, i) => i === 4)).toEqual([{ start: 1.24, end: 1.85 }]);
});

it("goes on listening in a pause, not in a word", () => {
  const said = [{ text: " the", start: 56.2, end: 56.6 }, { text: " budget", start: 57.4, end: 57.9 }, { text: " is", start: 58, end: 58.2 }, { text: " late", start: 59.8, end: 60.3 }];
  // From 58.35, as long as "is" can last, to 59.8.
  expect(joinAt(said, 60)).toEqual({ at: expect.closeTo((58.2 + 59.8) / 2, 1), since: expect.closeTo(58.2, 1) });
  expect(joinAt(said, 58)).toEqual({ at: expect.closeTo((56.6 + 57.4) / 2, 1), since: expect.closeTo(56.6, 1) });
  expect(joinAt([], 60).at).toBe(60);
  const scale = { text: " scale,", start: 26.2, end: 26.6 };
  expect(echo(scale, { text: " Scale", start: 26.7, end: 27 })).toBe(true);
  expect(echo(scale, { text: " scale", start: 29, end: 29.4 })).toBe(false);
  expect(echo(scale, { text: " the", start: 26.7, end: 27 })).toBe(false);
  // A word across the seam stays with the side it starts on.
  const h = merge({ words: said, spans: [{ start: 0, end: 61 }] }, 60, 120, [{ text: " again.", start: 60.4, end: 61 }]);
  expect(h.words.map((w) => w.text)).toEqual([" the", " budget", " is", " late", " again."]);
});

it("remembers what was heard, so pieces of a cut clip reuse it", () => {
  let h = merge(undefined, 0, 2, words.slice(0, 5));
  expect(missing(h, 0.5, 1.5)).toBeNull();
  expect(missing(h, 1.5, 3)).toEqual({ start: 2, end: 3 });
  h = merge(h, 1.5, 3, [w("now", 2.5, 2.8)]);
  expect(h.spans).toEqual([{ start: 0, end: 3 }]);
  expect(h.words.map((x) => x.text)).toEqual(["So", "this", "part", "goes", "away", "now"]);
  // A re-run of a span replaces its words instead of doubling them.
  h = merge(h, 0, 2, words.slice(0, 5));
  expect(h.words.length).toBe(6);
  expect(wordsIn(h.words, 0.9, 2).map((x) => x.text)).toEqual(["goes", "away"]);
});


it("maps source words after a middle cut and clips them to timeline bounds", () => {
  const p = createProject();
  const c = { ...(clipForAsset({ id: "a", kind: "audio", name: "speech", src: "speech", duration: 10, hasAudio: true, hasVideo: false }, 60, p.fps) as AudioClip), duration: 90, in: 4 };
  const words = [{ text: " gone", start: 2, end: 3 }, { text: " after", start: 4, end: 4.5 }, { text: " last", start: 6.5, end: 8 }];
  expect(timelineWords(p, c, words, 2.1, 4.8)).toEqual([{ text: "after", start: 2.1, end: 2.5 }, { text: "last", start: 4.5, end: 4.8 }]);
});

// The documentary drive: Whisper stamped "year," 20 ms long and "12,000" as two words.
it("keeps a word shorter than a frame, and reads a number's parts as one word", () => {
  const p = createProject();
  const c = { ...(clipForAsset({ id: "a", kind: "audio", name: "speech", src: "speech", duration: 10, hasAudio: true, hasVideo: false }, 0, p.fps) as AudioClip), duration: 300, in: 0 };
  const on = timelineWords(p, c, [w(" last", 2.4, 2.76), w(" year,", 2.76, 2.78), w(" people", 3.3, 3.56)]);
  expect(on.map((x) => x.text)).toEqual(["last", "year,", "people"]);
  // One frame at 30 a second, starting on the frame it is said.
  expect([Math.round(on[1].start * 30), Math.round(on[1].end * 30)]).toEqual([83, 84]);
  // A word that is not in the clip at all is still left out.
  expect(timelineWords(p, { ...c, in: 4 }, [w(" gone", 3.98, 3.99)])).toEqual([]);
  const h = merge(undefined, 0, 60, [w(" sold", 0.56, 1.14), w(" 12", 1.14, 1.32), w(",000", 1.32, 1.9), w(" bowls", 1.9, 2.4), w(" at", 3, 3.2), w(" 10", 3.2, 3.4), w(":30", 3.4, 3.8), w(" 3", 5, 5.2), w(".", 5.2, 5.25), w(" 5", 6, 6.2)]);
  expect(h.words.map((x) => x.text.trim())).toEqual(["sold", "12,000", "bowls", "at", "10:30", "3", ".", "5"]);
  expect([h.words[1].start, h.words[1].end]).toEqual([1.14, 1.9]);
});

// Film 5: Whisper repeated a word across a 28 s window boundary.
it("merges the reported planet overlap into one monotonic source word", () => {
  const h = merge(undefined, 0, 60, [w("planet.", 27.5, 28), w("planet", 27.77, 28.55), w("Next", 28.4, 29)]);
  expect(h.words.map(x => x.text)).toEqual(["planet.", "Next"]);
  expect(h.words.every((x, i) => x.end > x.start && (!i || x.start >= h.words[i - 1].end))).toBe(true);
});


it("hears a trimmed middle clip plus sentence margins, bounded by the asset", () => {
  const p = createProject({ fps: { num: 30, den: 1 } });
  const asset = { id: "vod", kind: "audio" as const, name: "VOD", src: "vod.wav", duration: 360, hasAudio: true, hasVideo: false };
  p.assets = [asset];
  const clip = { ...clipForAsset(asset, 0, p.fps), in: 180, duration: 900 } as import("./project/types").AudioClip;
  expect(speechWindow(p, clip)).toEqual([177, 213]);
  expect(speechWindow(p, clip, 10, 20)).toEqual([187, 203]);
  expect(speechWindow(p, { ...clip, in: 0 })).toEqual([0, 33]);
  expect(speechWindow(p, { ...clip, in: 340, duration: 600 })).toEqual([337, 360]);
  expect(speechWindow(p, { ...clip, speed: 2 }, 10, 20)).toEqual([197, 223]);
});

// The blind documentary test: Whisper stamped words in ways that lost them (ADR-148).
it("keeps a word before a pause, a word stamped with no length, and a hyphenated word whole", () => {
  // "another." runs on through two seconds of quiet; the clip ends where the word does.
  const tail = [w(" to", 73.41, 73.55), w(" one", 73.55, 73.77), w(" another.", 73.77, 75.13)];
  expect(wordsIn(tail, 70.37, 74.43).map((x) => x.text.trim())).toEqual(["to", "one", "another."]);
  // A word cut in half still goes to the side with more of it.
  expect(wordsIn([w(" garage", 1.78, 2.42)], 0, 2.0).length).toBe(0);
  expect(wordsIn([w(" garage", 1.78, 2.42)], 0, 2.2).length).toBe(1);
  const h = merge(undefined, 0, 60, [w(" refers", 32, 32.4), w(" to", 32.4, 32.6), w(" long", 32.9, 32.9), w("-term", 32.9, 33.3), w(" heat", 40, 40.3), w("-trapping", 40.3, 40.9), w(" that", 41, 41.2), w("'s", 41.2, 41.3), w(" a", 41.4, 41.5), w(" 'quoted", 41.6, 42)]);
  expect(h.words.map((x) => x.text.trim())).toEqual(["refers", "to", "long-term", "heat-trapping", "that's", "a", "'quoted"]);
});

it("puts words heard before an edit where they are said after it", () => {
  const media = (id: string, kind: "video" | "audio"): Asset => ({ id, kind, name: id, src: id, duration: 20, hasAudio: true, hasVideo: kind === "video" });
  const p0 = createProject();
  const clip = (a: Asset, id: string, start: number, duration: number) => ({ ...clipForAsset(a, start, p0.fps), id, duration });
  const talk = media("talk", "video"), song = media("song", "audio");
  // Two shots of ten and five seconds, a song under both.
  const p = { ...p0, assets: [talk, song], tracks: [{ ...mainTrack(p0), clips: [clip(talk, "a", 0, 300), clip(talk, "b", 300, 150)] }, { ...createTrack("audio", "Music"), role: "music" as const, clips: [clip(song, "song", 0, 450)] }] };
  const heard = [w("one", 1, 1.5), w("four", 4, 4.5), w("nine", 9, 9.5), w("twelve", 12, 12.5)];
  const at = (now: typeof p) => movedWords(p, now, heard).map((x) => [x.text, +x.start.toFixed(2), +x.end.toFixed(2)]);
  expect(movedWords(p, p, heard)).toBe(heard);
  // The first 3 s trimmed off, the rest rippled.
  expect(at(trimClip(p, "a", "start", 90, true) as typeof p)).toEqual([["four", 1, 1.5], ["nine", 6, 6.5], ["twelve", 9, 9.5]]);
  // Split at 5 s, the second half taken to a track above, two seconds later.
  const split = splitClip(p, "a", 150), half = mainTrack(split).clips[1].id;
  const above = { ...split, tracks: [createTrack("video", "Above"), ...split.tracks] };
  expect(at(moveClip(above, half, above.tracks[0].id, 210) as typeof p)).toEqual([["one", 1, 1.5], ["four", 4, 4.5], ["nine", 11, 11.5], ["twelve", 12, 12.5]]);
  // Twice as fast, a shot deleted, a track muted.
  expect(at(setSpeed(p, "a", 2) as typeof p).filter(([t]) => t !== "twelve")).toEqual([["one", 0.5, 0.75], ["four", 2, 2.25], ["nine", 4.5, 4.75]]);
  expect(at(deleteClips(p, ["a"]) as typeof p)).toEqual([["twelve", 12, 12.5]]);
  expect(at(updateTrack(p, mainTrack(p).id, { muted: true }) as typeof p)).toEqual([]);
  expect(findClip(p, "song")).toBeTruthy();
});

// The blind test of 2026-12-22: "Not" stamped in the pause before it, "another." run on through the one after.
it("pulls words out of the pauses beside them", () => {
  const quiet = [{ start: 5, end: 5.67 }, { start: 8, end: 9.4 }];
  expect(onSound([w("quite", 4.5, 5.1), w("Not", 5.12, 5.9), w("another.", 7.5, 9.4), w("So", 9.6, 9.8), w("what", 9.85, 10)], quiet)).toEqual([
    w("quite", 4.5, 5), w("Not", 5.67, 5.9), w("another.", 7.5, 8), w("So", 9.4, 9.8), w("what", 9.85, 10),
  ]);
  // Squeezed into the pause after it ("a century and a half.").
  expect(onSound([w("half.", 4.94, 5.6)], quiet)).toEqual([w("half.", 4.94, 5)]);
  // Quiet speech the detector took for a pause, and sound too far off to be the word, stay as heard.
  expect(onSound([w("hush", 5.1, 5.5), w("later", 6.5, 7)], quiet)).toEqual([w("hush", 5.1, 5.5), w("later", 6.5, 7)]);
});

it("names a word a cut goes through, unless another piece plays the rest", () => {
  const p = createProject();
  const c = { ...(clipForAsset({ id: "a", kind: "audio", name: "speech", src: "speech", duration: 10, hasAudio: true, hasVideo: false }, 60, p.fps) as AudioClip), id: "c1", duration: 90, in: 4 };
  const said = () => [w("before", 3.7, 4.3), w("whole", 5, 5.4), w("fuels", 6.8, 7.2)];
  expect(splitWords(p, [c], said)).toEqual([
    { clipId: "c1", text: "before", at: 2, lost: 0.3, side: "start" },
    { clipId: "c1", text: "fuels", at: 5, lost: 0.2, side: "end" },
  ]);
  const rest = { ...c, id: "c2", start: 150, in: 7, duration: 30 };
  expect(splitWords(p, [c, rest], said).map((x) => x.text)).toEqual(["before"]);
});

it("keeps the whole word when the fix a cut_in_word finding gives is run", () => {
  const p0 = createProject();
  const talk = { id: "talk", kind: "video" as const, name: "talk", src: "talk", duration: 20, hasAudio: true, hasVideo: true };
  const clip = { ...(clipForAsset(talk, 60, p0.fps) as VideoClip), id: "c1", duration: 90, in: 4 };
  let p = { ...p0, assets: [talk], tracks: [{ ...mainTrack(p0), clips: [clip, { ...clip, id: "c2", start: 150, in: 12 }] }] };
  const said = () => [w("before", 3.7, 4.3), w("whole", 5, 5.4), w("fuels", 6.8, 7.2)];
  const split = () => splitWords(p, mainTrack(p).clips as VideoClip[], said);
  const fixes = () => checkProject(p, "any", { splitWords: split() } as Measured).findings.filter((f) => f.rule === "cut_in_word").map((f) => f.fix!);
  expect(fixes()).toHaveLength(2);
  for (let n = 0; split().length && n < 3; n++) {
    const [, id, edge, to] = fixes()[0].match(/clip_id: "(\w+)", edge: "(\w+)", to: ([\d.]+), ripple: true/)!;
    p = runCommand(p, "trim_clip", { clip_id: id, edge, to: +to, ripple: true }) as typeof p;
  }
  expect(split()).toEqual([]);
  expect(clipEnd(mainTrack(p).clips[0])).toBe(mainTrack(p).clips[1].start);
});
