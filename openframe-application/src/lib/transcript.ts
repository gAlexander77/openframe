// Transcript editing (Premiere's Text-Based Editing): a clip's words in
// source seconds; deleting words cuts their time with cut_ranges. Pure.

import type { Range } from "./analysis/silence";
import { monotonicWords, SENTENCE_END, writeOut, type Word } from "./captions";
import { clipEnd, framesForSource, isTimed, sourceOffset, sourceRange, sourceTimeAt, type TimedClip } from "./project/ops";
import { assetsOf, trackRole } from "./audioRoles";
import { secondsToFrames } from "./time";
import { frameOfSource } from "./project/cut";
import type { AudioClip, Id, Project, VideoClip } from "./project/types";
import { framesToSeconds } from "./time";

/** Only hear the played source window, with sentence context at either edge.
 * Timeline ranges are intersected before mapping through the clip's speed. */
export function speechWindow(p: Project, c: AudioClip | VideoClip, start = 0, end = Infinity, margin = 3): [number, number] {
  const first = Math.max(c.start, secondsToFrames(start, p.fps));
  const last = Math.min(c.start + c.duration, Number.isFinite(end) ? secondsToFrames(end, p.fps) : c.start + c.duration);
  const duration = p.assets.find(a => a.id === c.assetId)?.duration ?? Infinity;
  return [Math.max(0, sourceTimeAt(c, first, p.fps) - margin), Math.min(duration, sourceTimeAt(c, last, p.fps) + margin)];
}

/** Source words on a plain-speed clip's cut timeline, clipped to its edges
 * and the requested timeline window. Never carries a word across a cut. */
export function timelineWords(p: Project, c: AudioClip | VideoClip, words: Word[], start = 0, end = Infinity): Word[] {
  const from = Math.max(start, framesToSeconds(c.start, p.fps)), to = Math.min(end, framesToSeconds(c.start + c.duration, p.fps));
  // A word shorter than a frame (Whisper stamps some 20 ms long) keeps one
  // frame: rounded to no length, "year," fell out of its caption.
  const frame = framesToSeconds(1, p.fps);
  return words.map((w) => {
    const at = framesToSeconds(frameOfSource(c, w.start, p.fps), p.fps);
    return { text: w.text.trim(), start: Math.max(from, at), end: Math.min(to, Math.max(at + frame, framesToSeconds(frameOfSource(c, w.end, p.fps), p.fps))) };
  }).filter((w) => w.text && w.end > w.start);
}

/**
 * Words heard on the timeline of `was`, in its seconds, at the seconds they
 * are said on the timeline of `now`: edits made while the recognizer ran
 * moved, trimmed, split or sped up the clips it heard. Each word goes with
 * the clip that said it (a voice before the picture's own sound, either
 * before music), or the piece of that clip which plays its second now; one
 * whose second was cut, muted or deleted is left out.
 * ponytail: a sound added or copied meanwhile was not heard, so it gets no
 * words; hear only the new clips if people meet it.
 */
export function movedWords(was: Project, now: Project, words: Word[]): Word[] {
  if (was === now) return words;
  const sounding = (p: Project) => {
    const of = assetsOf(p);
    return p.tracks.flatMap((t) => {
      const role = trackRole(t, of), rank = role === "dialog" ? 0 : t.main ? 1 : role ? 3 : 2;
      return t.muted ? [] : t.clips.flatMap((c) => (isTimed(c) && !c.muted && !c.disabled && !c.freeze ? [{ c, rank }] : []));
    }).sort((a, b) => a.rank - b.rank).map((x) => x.c);
  };
  const before = sounding(was), after = sounding(now);
  const key = (c: TimedClip) => (c.type === "compound" ? c.compoundId : c.assetId);
  // Another clip that was there already was heard itself: only a piece made
  // since can have taken a word over.
  const there = new Set(was.tracks.flatMap((t) => t.clips.map((c) => c.id)));
  const rate = was.fps.num / was.fps.den;
  return words.flatMap((w) => {
    const c = before.find((x) => x.start <= w.start * rate + 0.5 && w.start * rate + 0.5 < clipEnd(x));
    if (!c) return [];
    const way = c.reverse ? -1 : 1;
    const source = (t: number) => c.in + way * sourceOffset(c, t * rate - c.start, was.fps);
    const at = source(w.start), mid = source((w.start + w.end) / 2);
    const plays = after.filter((x) => {
      const [lo, hi] = sourceRange(x, now.fps);
      return (x.id === c.id || !there.has(x.id)) && key(x) === key(c) && !!x.reverse === !!c.reverse && mid >= lo && mid < hi;
    });
    const n = plays.find((x) => x.id === c.id) ?? plays[0];
    if (!n) return [];
    const second = (s: number) => framesToSeconds(Math.min(clipEnd(n), Math.max(n.start, n.start + framesForSource(n, way * (s - n.in), now.fps))), now.fps);
    return [{ ...w, start: second(at), end: second(source(w.end)) }];
  }).sort((a, b) => a.start - b.start);
}

/** The ranges to cut for the words `cut` picks (runs merged). Each run's
 * cut reaches from the previous kept word's end to the next kept word's
 * start, at most `reach` seconds past its own stamps, with `guard` left
 * beside each kept word, whose stamped edges are approximate (see
 * docs/research/Filler words.md: cutting right to them nipped "well"
 * into "while"). */
export function wordRanges(words: Word[], cut: (w: Word, i: number) => boolean, reach = 0.35, guard = 0.04): Range[] {
  const out: Range[] = [];
  const gone = words.map(cut);
  words.forEach((w, i) => {
    if (!gone[i]) return;
    let a = i - 1, b = i + 1;
    while (a >= 0 && gone[a]) a--;
    while (b < words.length && gone[b]) b++;
    const start = Math.max(a >= 0 ? words[a].end + guard : -Infinity, w.start - reach, 0);
    const end = Math.min(b < words.length ? words[b].start - guard : Infinity, w.end + reach);
    if (end <= start) return;
    const last = out[out.length - 1];
    if (last && start <= last.end + 1e-6) last.end = Math.max(last.end, +end.toFixed(4));
    else out.push({ start: +start.toFixed(4), end: +end.toFixed(4) });
  });
  return out;
}

/** Words heard for an asset, with the source spans already transcribed, so
 * a clip cut into pieces reuses what its whole was heard as. */
export interface Heard {
  words: Word[];
  spans: Range[];
}

/** What is left of [from, to) from the first second not yet transcribed, or
 * null when all of it is.
 * shortcut: a stretch heard further on is heard again; upgrade to a list of
 * gaps if people meet it. */
export function missing(h: Heard | undefined, from: number, to: number): Range | null {
  const s = h?.spans.find((r) => r.start <= from + 1e-3 && r.end > from);
  return s && s.end >= to - 1e-3 ? null : { start: Math.max(from, s?.end ?? from), end: to };
}

/** Where to go on listening: from the second `at`, and a word heard there next
 * time belongs to the new part if it starts after `since`. */
export interface Join { at: number; since: number }
/** The join at or before `at`: in the longest pause between two words of the last
 * seconds. A word at the edge of what was heard is cut, or stamped on the other
 * side of it the next time, and was lost or said twice. */
export function joinAt(words: Word[], at: number, reach = 4): Join {
  const near = words.filter((w) => w.start > at - reach && w.start < at + 1);
  let best = { at, since: at - 0.1 }, longest = -1;
  near.forEach((w, i) => {
    const from = i ? saidTo(near[i - 1]) : NaN, middle = (from + w.start) / 2;
    if (middle <= at && w.start - from > longest) { longest = w.start - from; best = { at: middle, since: Math.min(from, middle - 0.1) }; }
  });
  return best;
}

/** Whether the words on the two sides of a join are one, heard by both and
 * stamped apart ("global scale, | scale, the"). */
export function echo(before: Word | undefined, after: Word | undefined): boolean {
  const key = (w: Word) => w.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  return !!before && !!after && !!key(before) && key(before) === key(after) && after.start - saidTo(before) < 0.5;
}

/** Add newly heard words for [from, to): the words that start inside the span
 * are replaced, so a re-run never doubles them. */
export function merge(h: Heard | undefined, from: number, to: number, words: Word[]): Heard {
  const kept = (h?.words ?? []).filter((w) => w.start < from || w.start >= to);
  // Spans that touch the new one join it.
  const touching = (h?.spans ?? []).filter((r) => r.end >= from && r.start <= to);
  const joined = { start: Math.min(from, ...touching.map((r) => r.start)), end: Math.max(to, ...touching.map((r) => r.end)) };
  const spans = [...(h?.spans ?? []).filter((r) => !touching.includes(r)), joined].sort((a, b) => a.start - b.start);
  return { words: monotonicWords([...kept, ...words]), spans };
}

/** A word's middle, for deciding which side of a cut says it. Whisper
 * stamps a word's end where the next one starts, so the last word before a
 * pause runs on through the silence: its length is capped at what its
 * letters take to say slowly. "another." before 2 s of quiet had its middle
 * past the cut that ended the clip, and fell out of the transcript. */
const middle = (w: Word) => (w.start + saidTo(w)) / 2;

/** A word's own sound, without the pause Whisper lets it run into. */
export const saidTo = (w: Word) => w.start + Math.min(w.end - w.start, 0.3 + 0.07 * w.text.trim().length);

/** Sound this soon after a pause and before a word's stamp is that word. */
const EARLY = 0.35;

/**
 * Word stamps pulled onto the sound. Whisper's are off by up to 0.6 s beside
 * a pause: "Not" was stamped in the middle of the quiet before it, so a cut
 * at its start kept half a second of nothing and one at its end cut the word.
 * `quiet` are the pauses in the same seconds. A word that starts in a pause
 * starts where the sound comes back; one that runs into a pause ends there;
 * the first word after a pause starts with the sound that follows it.
 */
export function onSound(words: Word[], quiet: Range[]): Word[] {
  const out = words.map((w) => ({ ...w }));
  for (const q of quiet) {
    for (const w of out) {
      if (w.end <= q.start || w.start >= q.end) continue;
      const before = q.start - w.start, after = w.end - q.end;
      // Said on the side that holds more of it; a sliver is no word, unless
      // the rest is all in the pause.
      if (before > 0 && (after <= 0 || (before >= 0.08 && before >= after))) w.end = q.start;
      else if (after > 0) w.start = q.end;
    }
    const i = out.findIndex((w) => w.start >= q.end), next = out[i];
    if (next && next.start - q.end <= EARLY && next.start > q.end && (i === 0 || out[i - 1].end <= q.end)) next.start = q.end;
  }
  return out;
}

/** A word a cut goes through. */
export interface SplitWord {
  clipId: Id;
  text: string;
  /** Timeline seconds of the cut. */
  at: number;
  /** Seconds of the word left out. */
  lost: number;
  /** The end of the clip it is at. */
  side: "start" | "end";
}

/** Words the edges of these clips go through, by what each file was heard to
 * say: a tenth of a second or more on both sides. A word whose other part
 * another clip of the file plays (a split, a punch-in) is whole. */
export function splitWords(p: Project, clips: (AudioClip | VideoClip)[], wordsOf: (assetId: Id) => Word[]): SplitWord[] {
  const windows = clips.map((c) => ({ c, from: sourceTimeAt(c, c.start, p.fps), to: sourceTimeAt(c, clipEnd(c), p.fps) }));
  return windows.flatMap(({ c, from, to }) => (["start", "end"] as const).flatMap((side): SplitWord[] => {
    const cut = side === "start" ? from : to;
    const w = wordsOf(c.assetId).find((x) => x.start < cut - 0.1 && saidTo(x) > cut + 0.1);
    if (!w || windows.some((o) => o.c !== c && o.c.assetId === c.assetId && o.from <= cut + 0.02 && o.to >= cut - 0.02 && (side === "start" ? o.from < cut : o.to > cut))) return [];
    const lost = side === "start" ? cut - w.start : saidTo(w) - cut;
    return [{ clipId: c.id, text: w.text.trim(), at: framesToSeconds(side === "start" ? c.start : clipEnd(c), p.fps), lost: +lost.toFixed(2), side }];
  }));
}

export interface Sentence {
  text: string;
  /** Source seconds its first word starts and its last word was said. */
  start: number;
  end: number;
  /** Seconds of breath before the next sentence; absent after the last. */
  pause_after?: number;
}

/**
 * Words as sentences, for choosing lines to keep (get_transcript): a
 * sentence ends at its punctuation, or at a pause of 0.7 s where the
 * recognizer wrote none. The end is where the last word was said (its
 * length capped as `middle` caps it), so a cut placed there keeps the word
 * and not the silence after it.
 */
export function sentencesOf(words: Word[]): Sentence[] {
  const out: Sentence[] = [];
  let cur: Word[] = [];
  const said = saidTo;
  const flush = () => {
    if (cur.length) out.push({ text: writeOut(cur).text, start: +cur[0].start.toFixed(2), end: +said(cur[cur.length - 1]).toFixed(2) });
    cur = [];
  };
  words.forEach((w, i) => {
    if (!w.text.trim()) return;
    cur.push(w);
    const next = words[i + 1];
    if (SENTENCE_END.test(w.text.trim()) || (next && next.start - said(w) >= 0.7)) flush();
  });
  flush();
  out.forEach((s, i) => { if (out[i + 1]) s.pause_after = +Math.max(0, out[i + 1].start - s.end).toFixed(2); });
  return out;
}

/** The words a clip window [from, to) plays, by their middle. */
export const wordsIn = (words: Word[], from: number, to: number) => words.filter((w) => middle(w) >= from && middle(w) < to);
