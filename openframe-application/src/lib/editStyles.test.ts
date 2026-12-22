// The planning behind make_short and apply_edit_style (ADR-158).
import { describe, expect, it } from "vitest";
import { CAPTION_LOOKS } from "./captionLooks";
import { FILTERS } from "./catalog";
import type { Word } from "./captions";
import { EDIT_STYLES, joinRanges, keyMoments, phraseAt, placeCues, planCuts, spacedSounds, wholeWords } from "./editStyles";
import { SFX } from "./sfx";

/** Words said one after another: 0.3 s each, a "/" is a 1 s pause. */
function say(text: string, from = 0): Word[] {
  let t = from;
  return text.split(" ").flatMap((w) => {
    if (w === "/") return void (t += 1), [];
    const word = { text: w, start: +t.toFixed(3), end: +(t + 0.3).toFixed(3) };
    t += 0.3;
    return [word];
  });
}

describe("edit styles", () => {
  it("name only looks, filters and sounds the app has", () => {
    for (const s of Object.values(EDIT_STYLES)) {
      expect(Object.keys(CAPTION_LOOKS)).toContain(s.captions.look);
      expect(Object.keys(FILTERS)).toContain(s.grade.filter);
      for (const sound of Object.values(s.sounds)) expect(Object.keys(SFX)).toContain(sound);
    }
  });
});

describe("phraseAt", () => {
  it("finds a phrase in any case and punctuation, and only whole words", () => {
    const words = say("It costs $20, a month. A month!");
    expect(phraseAt(words, "a MONTH")).toEqual([[3, 4], [5, 6]]);
    expect(phraseAt(words, "$20")).toEqual([[2, 2]]);
    expect(phraseAt(words, "mont")).toEqual([]);
    expect(phraseAt(words, " ")).toEqual([]);
  });
});

describe("keyMoments", () => {
  it("lands on the numbers and strong words, spaced, held to the phrase's end", () => {
    const words = say("we grew by 40% last year. / and it is never the same again after that. / so there");
    const got = keyMoments(words, { every: 2 });
    expect(got.map((m) => m.text)).toEqual(["40%", "never"]);
    expect(got[0].at).toBeCloseTo(0.9);
    // Held to "year.", not into the pause.
    expect(got[0].end).toBeCloseTo(1.8);
  });
  it("takes the phrases given instead, wherever they are said", () => {
    expect(keyMoments(say("the ocean is warm and the ocean rises now 100"), { every: 1, phrases: ["the ocean"] }).map((m) => m.text)).toEqual(["the ocean", "the ocean"]);
  });
  it("never runs one into the next, and finds nothing in nothing", () => {
    const got = keyMoments(say("10 20 30 40 50 60 70 80 90"), { every: 1 });
    got.slice(1).forEach((m, i) => expect(got[i].end).toBeLessThanOrEqual(m.at));
    expect(keyMoments([], { every: 3 })).toEqual([]);
  });
});

describe("placeCues", () => {
  const words = say("first the ice melts. / then the sea rises and the coast floods.");
  it("arrives just before its phrase and stays two to four seconds, never over the next picture", () => {
    const { placed, missed } = placeCues(words, [{ phrase: "the coast", asset_id: "b" }, { phrase: "the ice", asset_id: "a" }, { phrase: "volcano", asset_id: "c" }], 20);
    expect(missed).toEqual(["volcano"]);
    expect(placed.map((c) => c.asset_id)).toEqual(["a", "b"]);
    expect(placed[0].start).toBeCloseTo(0.2);
    expect(placed[0].end).toBeCloseTo(2.2);
    expect(placeCues(words, [{ at: 1, asset_id: "a" }, { at: 2, asset_id: "b" }], 20).placed[0].end).toBe(2);
  });
  it("keeps inside the video, and lets a title sit over a picture", () => {
    expect(placeCues(words, [{ at: 9, asset_id: "a" }, { at: 30, text: "late" }], 10).placed).toEqual([{ at: 9, asset_id: "a", start: 9, end: 10 }]);
    expect(placeCues(words, [{ at: 1, asset_id: "a", duration: 3 }, { at: 2, text: "b" }], 20).placed[0].end).toBe(4);
  });
});

describe("spacedSounds", () => {
  it("keeps three seconds between sounds, and every one asked for", () => {
    expect(spacedSounds([{ at: 0 }, { at: 1 }, { at: 3.2 }, { at: 4, asked: true }]).map((s) => s.at)).toEqual([0, 4]);
  });
});

describe("planCuts", () => {
  const words = [...say("um this is one. / this is two. / this is three.", 2)];
  it("cuts pauses, fillers and the dead air at both ends", () => {
    const cut = planCuts(words, [{ start: 3.4, end: 4 }], { from: 0, to: 12, max: 60 });
    // Up to the first kept word, the pause, and from just after the last word.
    expect(cut.ranges[0].start).toBe(0);
    expect(cut.ranges[0].end).toBeGreaterThan(2.2);
    expect(cut.ranges.some((r) => r.start <= 3.4 && r.end >= 4)).toBe(true);
    expect(cut.ranges.at(-1)!.end).toBe(12);
    expect(cut.stoppedAt).toBeUndefined();
  });
  it("keeps the pauses when asked, but not the dead air", () => {
    const cut = planCuts(words, [{ start: 3.4, end: 4 }], { from: 0, to: 12, max: 60, keepPauses: true });
    expect(cut.ranges).toHaveLength(2);
  });
  it("stops at the last sentence that fits, or on the second when none does", () => {
    const cut = planCuts(words, [], { from: 2, to: 8, max: 3.5 });
    expect(cut.seconds).toBeLessThanOrEqual(3.5);
    // After "two.", whose word ends at 5.
    expect(cut.stoppedAt).toBeGreaterThan(5);
    expect(cut.stoppedAt).toBeLessThan(5.5);
    const hard = planCuts([], [], { from: 0, to: 100, max: 30 });
    expect(hard.seconds).toBeGreaterThan(29.8);
    expect(hard.seconds).toBeLessThanOrEqual(30.05);
  });
});

describe("joinRanges", () => {
  it("merges overlaps and drops what is outside", () => {
    expect(joinRanges([{ start: 3, end: 5 }, { start: -1, end: 1 }, { start: 4, end: 6 }, { start: 11, end: 12 }], 0, 10)).toEqual([{ start: 0, end: 1 }, { start: 3, end: 6 }]);
  });
});

describe("wholeWords", () => {
  const words = say("one two three four", 1); // 1.0, 1.3, 1.6, 1.9 .. 2.2
  it("reaches out to the whole of a word it would cut", () => {
    expect(wholeWords(words, 1.45, 1.95)[0]).toBeCloseTo(1.2, 5);
    expect(wholeWords(words, 1.45, 1.95)[1]).toBeGreaterThan(2.2);
  });
  it("leaves times between words, and stretches without any, as they are", () => {
    expect(wholeWords(words, 1.3, 2.6)).toEqual([1.3, 2.6]);
    expect(wholeWords([], 3, 9)).toEqual([3, 9]);
    expect(wholeWords(words, 0.5, 1.6)[0]).toBe(0.5);
  });
});
