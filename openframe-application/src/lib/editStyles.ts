// Edit styles (ADR-158): the short-form looks people name when they ask for
// an edit, each as numbers the app's own tools take, and the planning that
// puts them on somebody's words: what to cut, which words to land on, when
// a cutaway arrives. Pure; state/autoEdit.ts runs it.
// Where the numbers come from: docs/research/Short-form edit styles.md.

import type { Range } from "./analysis/silence";
import { fillerRanges } from "./fillers";
import { WEAK, type Word } from "./captions";
import type { StyleId } from "./music/styles";
import type { TextStyle } from "./project/types";

export interface EditStyle {
  label: string;
  /** What it looks like and what it suits, one line. */
  blurb: string;
  /** What it is for, in a few words: the tool list has room for no more. */
  suits: string;
  /** The caption look (lib/captionLooks.ts), which styles key words too, and how many words show at once. */
  captions: { look: string; words: number };
  /** The shortest pause cut out, seconds. */
  pause: number;
  /** How much larger every other piece is at the jump cuts; 1 leaves them. */
  jump: number;
  /** A punch-in on a key word: how large, and the seconds between two. */
  emphasis?: { scale: number; every: number };
  /** A slow push over each shot, to this scale. */
  push?: number;
  grade: { filter: string; intensity: number };
  /** The bed made when the timeline has no music, and how far under the voice (LU). */
  music: { style: StyleId; under: number };
  hook: Partial<TextStyle>;
  /** A progress bar in this color. */
  bar?: string;
  /** The sound under a key word's punch-in, and under an arriving cutaway or title. */
  sounds: { key?: string; cue?: string };
}

const HOOK: Partial<TextStyle> = { font: "Montserrat", weight: 800, size: 38, lineHeight: 1.12, maxWidth: 0.7, align: "center", shadow: { color: "", blur: 0, x: 0, y: 0 } };
const hook = (color: string, box: string, more: Partial<TextStyle> = {}): Partial<TextStyle> => ({ ...HOOK, color, background: { color: box, padding: 14, radius: 10 }, ...more });

export const EDIT_STYLES = {
  boldPunch: {
    label: "Bold punch",
    blurb: "Big capitals one to three words at a time, punch-ins on the key words, no pauses. Business, motivation, podcast clips.",
    suits: "business, motivation",
    captions: { look: "boldPunch", words: 3 },
    pause: 0.25,
    jump: 1.15,
    emphasis: { scale: 1.3, every: 4.5 },
    grade: { filter: "vivid", intensity: 0.5 },
    music: { style: "lofi", under: 16 },
    hook: hook("#111111", "#ffffff"),
    bar: "#ffd400",
    sounds: { key: "pop", cue: "swish" },
  },
  pill: {
    label: "Moving pill",
    blurb: "Sentence-case captions with a colored pill moving to the word being said, cutaways and cards. Tutorials, tech, explainers.",
    suits: "tutorials, tech",
    captions: { look: "pill", words: 4 },
    pause: 0.4,
    jump: 1.15,
    emphasis: { scale: 1.25, every: 7 },
    grade: { filter: "bright", intensity: 0.35 },
    music: { style: "corporate", under: 18 },
    hook: hook("#ffffff", "#2563eb"),
    sounds: { cue: "swish" },
  },
  serifAccent: {
    label: "Serif accent",
    blurb: "Quiet captions with the key word in an italic serif, a slow push on every shot, film grade. Stories, essays, interviews.",
    suits: "stories, essays",
    captions: { look: "serifAccent", words: 5 },
    pause: 0.6,
    jump: 1.12,
    push: 1.06,
    grade: { filter: "film", intensity: 0.5 },
    music: { style: "ambient", under: 16 },
    hook: { ...HOOK, font: "Instrument Serif", weight: 400, size: 52, color: "#ffffff", shadow: { color: "#000000cc", blur: 18, x: 0, y: 3 } },
    sounds: {},
  },
  quiet: {
    label: "Quiet word",
    blurb: "One small word at a time, no zooms, soft matte picture. Calm, reflective, premium brands.",
    suits: "calm, premium",
    captions: { look: "quiet", words: 1 },
    pause: 0.6,
    jump: 1,
    grade: { filter: "matte", intensity: 0.45 },
    music: { style: "ambient", under: 18 },
    hook: { ...HOOK, font: "Inter", weight: 500, size: 38, color: "#ffffff", shadow: { color: "#00000099", blur: 16, x: 0, y: 2 } },
    sounds: {},
  },
  stack: {
    label: "Split stack",
    blurb: "The speaker over a second video (gameplay, a process, a demo), huge captions on the seam, fast cuts. Needs second_asset_id.",
    suits: "over a second video",
    captions: { look: "stack", words: 2 },
    pause: 0.2,
    jump: 1.12,
    emphasis: { scale: 1.25, every: 4 },
    grade: { filter: "vivid", intensity: 0.5 },
    music: { style: "lofi", under: 16 },
    hook: hook("#111111", "#ffffff"),
    sounds: { key: "pop", cue: "swish" },
  },
  marker: {
    label: "Paper and marker",
    blurb: "Handwritten captions on paper strips, vintage color, shutter clicks on cutaways. History, true stories, commentary.",
    suits: "history",
    captions: { look: "marker", words: 4 },
    pause: 0.4,
    jump: 1.15,
    emphasis: { scale: 1.2, every: 8 },
    grade: { filter: "vintage", intensity: 0.4 },
    music: { style: "lofi", under: 17 },
    hook: { ...HOOK, font: "Permanent Marker", weight: 400, size: 42, color: "#111111", background: { color: "#f4efe4", padding: 14, radius: 2 } },
    sounds: { cue: "shutter" },
  },
  clean: {
    label: "Clean",
    blurb: "Readable captions, tight pauses, gentle punch-ins at the cuts, no effects. A safe default for any speaker.",
    suits: "any speaker",
    captions: { look: "clean", words: 5 },
    pause: 0.4,
    jump: 1.12,
    grade: { filter: "bright", intensity: 0.2 },
    music: { style: "corporate", under: 20 },
    hook: hook("#ffffff", "#111111"),
    sounds: {},
  },
} satisfies Record<string, EditStyle>;

export type EditStyleId = keyof typeof EDIT_STYLES;
export const EDIT_STYLE_IDS = Object.keys(EDIT_STYLES) as EditStyleId[];
export const DEFAULT_EDIT_STYLE: EditStyleId = "boldPunch";

/** Seconds between two sound effects at least: closer reads as noise. */
export const SOUND_GAP = 3;

const bare = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}%$€£']+/gu, "");
/** Where a word was really said: a recognizer runs a word on through the pause after it. */
const saidUntil = (w: Word) => w.start + Math.min(w.end - w.start, 0.3 + 0.07 * w.text.trim().length);

/** Every place `phrase` is said: whole words in a row, in any case and
 * punctuation, as indexes of its first and last word. */
export function phraseAt(words: Word[], phrase: string): [number, number][] {
  const want = phrase.split(/\s+/).map(bare).filter(Boolean);
  const heard = words.flatMap((w, i) => (bare(w.text) ? [{ t: bare(w.text), i }] : []));
  if (!want.length) return [];
  const out: [number, number][] = [];
  for (let k = 0; k + want.length <= heard.length; k++) {
    if (want.every((t, j) => heard[k + j].t === t)) out.push([heard[k].i, heard[k + want.length - 1].i]);
  }
  return out;
}

/** The last word of the phrase that word `i` belongs to: a sentence's end,
 * a breath, or `longest` seconds on. */
function phraseEnd(words: Word[], i: number, longest: number): number {
  let k = i;
  while (k + 1 < words.length && !/[.!?…]["')\]]?$/.test(words[k].text.trim()) && words[k + 1].start - saidUntil(words[k]) < 0.45 && saidUntil(words[k + 1]) - words[i].start <= longest) k++;
  return k;
}

const POWER = new Set("never always nobody everybody everyone nothing everything secret free best worst first last only biggest smallest fastest mistake wrong truth lie money million billion thousand zero stop start now today instantly impossible huge crazy insane shocking dangerous love hate win lose dead die life change future new hidden simple easy hard real why how".split(" "));

/** How much a word carries on its own: numbers most, then the words short
 * videos lean on, then long ones. */
function weight(w: Word): number {
  const t = bare(w.text);
  if (/\d/.test(t)) return 3;
  if (POWER.has(t)) return 2;
  return t.length >= 8 && !WEAK.has(t) ? 1 : 0;
}

export interface KeyMoment {
  /** The words landed on, as heard. */
  text: string;
  /** Timeline seconds: the punch-in is on for [at, end). */
  at: number;
  end: number;
}

/**
 * The words a punch-in lands on: the given `phrases` wherever they are
 * said, else the ones that carry most, `every` seconds apart at least.
 * Each is held to the end of its phrase, 0.9 to 3.2 seconds.
 */
export function keyMoments(words: Word[], o: { every: number; phrases?: string[] }): KeyMoment[] {
  const given = o.phrases?.length ? o.phrases.flatMap((x) => phraseAt(words, x)) : undefined;
  const picks = given ? given.map(([a, b]) => ({ a, b, score: 1 })) : words.map((w, i) => ({ a: i, b: i, score: weight(w) })).filter((x) => x.score > 0);
  const taken: typeof picks = [];
  for (const x of picks.sort((p, q) => q.score - p.score || p.a - q.a)) {
    if (taken.every((t) => Math.abs(words[t.a].start - words[x.a].start) >= o.every)) taken.push(x);
  }
  taken.sort((p, q) => p.a - q.a);
  const last = words.length ? saidUntil(words[words.length - 1]) : 0;
  return taken.map((x, i) => {
    const at = words[x.a].start;
    const until = Math.max(at + 0.9, saidUntil(words[phraseEnd(words, x.b, 3.2)]));
    const next = taken[i + 1] ? words[taken[i + 1].a].start : Infinity;
    return { text: words.slice(x.a, x.b + 1).map((w) => w.text.trim()).join(" "), at, end: Math.min(until, at + 3.2, next, Math.max(last, at + 0.9)) };
  });
}

/** Something that arrives on a spoken phrase (or at a time): a cutaway, a
 * title, a sound, or several of them. */
export interface Cue {
  phrase?: string;
  at?: number;
  asset_id?: string;
  /** Source seconds a cutaway starts at. */
  in?: number;
  text?: string;
  sound?: string;
  /** Seconds it stays; default to the phrase's end, 2 to 4. */
  duration?: number;
}
export interface PlacedCue extends Cue {
  start: number;
  end: number;
}

/** Eyes take a moment: a picture arrives this long before its word, never after it. */
export const CUE_LEAD = 0.1;

/** When each cue shows: from just before its phrase, two to four seconds,
 * never over the next one. `missed` are the phrases nobody says. */
export function placeCues(words: Word[], cues: Cue[], length: number): { placed: PlacedCue[]; missed: string[] } {
  const missed: string[] = [];
  const placed = cues.flatMap((c): PlacedCue[] => {
    let at = c.at, end: number | undefined;
    if (at === undefined) {
      const hit = phraseAt(words, c.phrase ?? "")[0];
      if (!hit) {
        missed.push(c.phrase ?? "");
        return [];
      }
      at = Math.max(0, words[hit[0]].start - CUE_LEAD);
      end = saidUntil(words[phraseEnd(words, hit[1], 4)]);
    }
    const stay = c.duration ?? Math.min(4, Math.max(2, (end ?? at + 2.5) - at));
    return at < length ? [{ ...c, start: at, end: Math.min(length, at + stay) }] : [];
  }).sort((a, b) => a.start - b.start);
  // Two pictures (or two titles) at once would hide one another.
  for (const kind of ["asset_id", "text"] as const) {
    const same = placed.filter((c) => c[kind]);
    same.forEach((c, i) => { if (same[i + 1]) c.end = Math.min(c.end, Math.max(c.start + 0.2, same[i + 1].start)); });
  }
  return { placed, missed };
}

/** Sounds at least `gap` seconds apart, the ones asked for by name kept first. */
export function spacedSounds<T extends { at: number; asked?: boolean }>(sounds: T[], gap = SOUND_GAP): T[] {
  const kept: T[] = [];
  for (const s of [...sounds].sort((a, b) => Number(!!b.asked) - Number(!!a.asked) || a.at - b.at)) {
    if (s.asked || kept.every((k) => Math.abs(k.at - s.at) >= gap)) kept.push(s);
  }
  return kept.sort((a, b) => a.at - b.at);
}

/** Seconds outside [from, to) a word may reach and still be kept whole. */
export const WORD_SLACK = 0.6;

/** [from, to) widened so the words at its edges are whole: a time read off a
 * transcript, or typed, often falls inside one. */
export function wholeWords(words: Word[], from: number, to: number): [number, number] {
  const cut = (t: number) => words.find((w) => w.start < t - 0.02 && saidUntil(w) > t + 0.05);
  const first = cut(from), last = cut(to);
  return [first ? Math.max(0, from - WORD_SLACK, first.start - 0.1) : from, last ? Math.min(to + WORD_SLACK, saidUntil(last) + 0.2) : to];
}

export interface CutPlan {
  /** Source ranges to take out, merged and in order. */
  ranges: Range[];
  /** Seconds left. */
  seconds: number;
  /** Where the source is left for the length asked for, if it was. */
  stoppedAt?: number;
}

/** Overlapping or touching ranges joined, kept inside [from, to). */
export function joinRanges(ranges: Range[], from: number, to: number): Range[] {
  const out: Range[] = [];
  for (const r of ranges.map((x) => ({ start: Math.max(from, x.start), end: Math.min(to, x.end) })).filter((x) => x.end > x.start).sort((a, b) => a.start - b.start)) {
    const last = out.at(-1);
    if (last && r.start <= last.end + 1e-6) last.end = Math.max(last.end, r.end);
    else out.push(r);
  }
  return out;
}

/**
 * What to take out of [from, to) of a recording to make a tight short: the
 * pauses and filler words (unless `keepPauses`), the dead air before the
 * first word and after the last, and, when what is left is longer than
 * `max`, everything after the last sentence that still fits.
 */
export function planCuts(words: Word[], silences: Range[], o: { from: number; to: number; max: number; keepPauses?: boolean }): CutPlan {
  const said = words.filter((w) => w.end > o.from && w.start < o.to && w.text.trim());
  let ranges = o.keepPauses ? [] : [...silences, ...fillerRanges(said)];
  if (said.length) {
    ranges.push({ start: o.from, end: said[0].start - 0.12 }, { start: saidUntil(said[said.length - 1]) + 0.35, end: o.to });
  }
  ranges = joinRanges(ranges, o.from, o.to);
  const kept = (until: number) => until - o.from - ranges.reduce((n, r) => n + Math.max(0, Math.min(r.end, until) - r.start), 0);
  let stoppedAt: number | undefined;
  if (kept(o.to) > o.max + 0.05) {
    const ends = said.filter((w, i) => /[.!?…]["')\]]?$/.test(w.text.trim()) || (said[i + 1] && said[i + 1].start - saidUntil(w) >= 0.6)).map((w) => saidUntil(w) + 0.3);
    // A sentence end that wastes more than half of the room is no better than a hard stop.
    stoppedAt = ends.filter((t) => kept(t) <= o.max && kept(t) >= o.max / 2).at(-1);
    if (stoppedAt === undefined) {
      stoppedAt = o.from;
      while (stoppedAt < o.to && kept(stoppedAt + 0.1) <= o.max) stoppedAt += 0.1;
    }
    ranges = joinRanges([...ranges, { start: stoppedAt, end: o.to }], o.from, o.to);
  }
  return { ranges, seconds: +kept(o.to).toFixed(3), ...(stoppedAt !== undefined ? { stoppedAt: +stoppedAt.toFixed(2) } : {}) };
}
