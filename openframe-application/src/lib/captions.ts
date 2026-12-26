// Captions as data: grouping recognized words into readable lines, and the
// SRT/VTT formats people bring in and take out. Pure, so line breaking is
// tested rather than eyeballed.

import type { Project, TextClip } from "./project/types";
import { framesToSeconds } from "./time";

export interface Word {
  text: string;
  /** Seconds. */
  start: number;
  end: number;
}

/** Scripts written without spaces between words. */
export const UNSPACED = "\\p{scx=Han}\\p{scx=Hiragana}\\p{scx=Katakana}\\p{scx=Bopomofo}\\p{scx=Thai}\\p{scx=Lao}\\p{scx=Khmer}\\p{scx=Myanmar}\\uff01-\\uff60";
/** Those that part phrases with one, which the recognizer writes. */
const phraseSpaces = /[\p{sc=Thai}\p{sc=Lao}\p{sc=Khmer}\p{sc=Myanmar}]\s*$/u;
const unspaced = new RegExp(`[${UNSPACED}]`, "u"), startsUnspaced = new RegExp(`^\\s*[${UNSPACED}]`, "u"), endsUnspaced = new RegExp(`[${UNSPACED}]\\s*$`, "u");

/** Whether a space goes between two recognized words. Chinese, Japanese and
 * Thai come in pieces that have none ("公", "园"), which were written "公 园". */
export function spaceBetween(a: string, b: string): boolean {
  if (/^\s*[,.!?;:…]/.test(b)) return false;
  const before = endsUnspaced.test(a), after = startsUnspaced.test(b);
  return before && after ? phraseSpaces.test(a) && /^\s/.test(b) : before || after ? /^\s/.test(b) : true;
}

/** Recognized words as they are written, and when each starts: for a
 * highlight, which goes from space to space, so not for text without any. */
export function writeOut(ws: Pick<Word, "text" | "start">[]): { text: string; starts?: number[] } {
  let text = "", glued = false, before = "";
  const starts: number[] = [];
  for (const w of ws) {
    const t = w.text.trim();
    if (!t) continue;
    const space = !!text && spaceBetween(before, w.text);
    text += (space ? " " : "") + t;
    before = t;
    if (/^[,.!?;:…]/.test(t)) continue;
    if (!space && starts.length) glued = true;
    starts.push(w.start);
  }
  return { text, ...(starts.length && !glued ? { starts } : {}) };
}

/** Punctuation that belongs to what was said before it. */
const leading = new RegExp(`^\\s*([,.!?;:…、。，．！？；：」』）]+)(?=[${UNSPACED}])`, "u");
/** Words in the pieces a reader knows. A Latin word among Chinese or Japanese
 * ones is recognized in pieces too, those after the first without a space ("i",
 * "Phone"); and a phrase may bring the comma of the one before it, which would
 * begin a caption with it. */
export function wholeWords(words: Word[]): Word[] {
  if (!words.some((w) => unspaced.test(w.text))) return words;
  const out: Word[] = [];
  for (let w of words) {
    let last = out.at(-1);
    const mark = last && leading.exec(w.text);
    if (last && mark) {
      out[out.length - 1] = last = { ...last, text: last.text + mark[1] };
      w = { ...w, text: w.text.slice(mark[0].length) };
    }
    if (last && w.start - last.end < 0.3 && /^[\p{L}\p{N}]/u.test(w.text) && /[\p{L}\p{N}]$/u.test(last.text) && !startsUnspaced.test(w.text) && !endsUnspaced.test(last.text)) out[out.length - 1] = { ...last, text: last.text + w.text, end: w.end };
    else out.push(w);
  }
  return out;
}

/** A text's length to a reader: a Chinese or Japanese letter is as wide as
 * two Latin ones, and takes as long to read. */
export const readingLength = (text: string) => text.replace(/\s+/g, " ").trim().length + (text.match(/[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}]/gu)?.length ?? 0);

/** What Whisper writes where nobody speaks (music, wind, room tone): the
 * sign-offs and credits of the subtitles it learned from, in each language
 * as measured (ADR-188). */
const PHANTOMS = new Set(["you", "thanks", "thank you", "thanks for watching", "thank you for watching", "bye", "music",
  "adiós", "ciao", "swr", "tv", "tv gelderland", "音楽", "ご視聴ありがとうございました", "さようなら、また次の動画でお会いしましょう", "字幕製作人", "字幕製作曲", "구독과 좋아요 부탁드립니다", "субтитры"]);

/** A word or a phrase of up to four said six times and more in a row, or letters
 * eight times and more inside a word: a loop Whisper falls into over music.
 * Three are kept, so nothing that was sung or laughed is lost. */
function withoutLoops<W extends Word>(words: W[]): W[] {
  const out: W[] = [];
  const key = words.map((w) => w.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, ""));
  for (let i = 0; i < words.length; ) {
    let end = 0, size = 0;
    for (let n = 1; n <= 4 && !end; n++) {
      let j = i + n;
      while (j < words.length && key[j] === key[j - n]) j++;
      if (j - i >= n * 6) { end = j; size = n; }
    }
    out.push(...words.slice(i, end ? i + size * 3 : i + 1));
    i = end || i + 1;
  }
  return out.map((w) => { const text = w.text.replace(/(\p{L}{1,4}?)\1{7,}/gu, "$1$1$1"); return text === w.text ? w : { ...w, text }; });
}

/**
 * Words without the phantoms: a lone "you", "Thanks." or "Thank you." with
 * nothing said for `gap` seconds on either side, and any music mark ("♪",
 * "[Music]"). A blind test's b-roll reels, music only, came back as
 * captions reading "you" and "Thanks" over the interview (ADR-149).
 * shortcut: a real sign-off said more than `gap` seconds after the last
 * sentence goes too; upgrade to the recognizer's no-speech score if the
 * worker ever returns one.
 */
export function dropPhantoms<W extends Word>(words: W[], gap = 3): W[] {
  const mark = (t: string) => /[♪♫[(*]/.test(t) && /^(music|applause|blank_audio|silence)?$/i.test(t.replace(/[♪♫[\]()*\s.]/g, ""));
  const said = withoutLoops(words).filter((w) => !mark(w.text));
  const out: W[] = [];
  for (let i = 0; i < said.length; ) {
    let j = i + 1;
    while (j < said.length && said[j].start - said[j - 1].end < gap) j++;
    const run = said.slice(i, j);
    const text = writeOut(run).text.toLowerCase().replace(/[^\p{L}\p{N}、 ]+/gu, "");
    // A lone "..." says nothing, and neither does the year of a credit.
    if (/[\p{L}\p{N}]/u.test(text) && !PHANTOMS.has(text.replace(/\b20\d\d\b/g, "").replace(/\s+/g, " ").trim())) out.push(...run);
    i = j;
  }
  return out;
}

/** Normalize ASR output before it reaches transcripts or captions. An overlapping
 * repeat at a window boundary is one word; other overlaps keep word order.
 * Sequential repetitions ("very very") are retained. */
export function monotonicWords(words: Word[]): Word[] {
  const out: Word[] = [];
  const key = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  // A word Whisper stamps with no length is still a word that was said
  // ("long" in "long-term" came so, and fell out of its caption): it keeps
  // a twentieth of a second.
  const timed = words.filter(w => Number.isFinite(w.start) && Number.isFinite(w.end) && w.text.trim()).map(w => (w.end > w.start ? w : { ...w, end: w.start + 0.05 }));
  for (const w of timed.sort((a, b) => a.start - b.start)) {
    const last = out.at(-1);
    // The second half of a hyphenated word is stamped as a word of its own
    // ("-term", "-trapping"), and so is what follows an apostrophe when it
    // carries no space: one word, as it is written.
    const text = w.text.trim();
    if (last && w.start - last.end < 0.3 && /[\p{L}\p{N}]$/u.test(last.text.trim()) && (/^-[\p{L}\p{N}]/u.test(text) || (/^['’]\p{L}/u.test(text) && !/^\s/.test(w.text)))) { last.text = last.text.trimEnd() + text; last.end = Math.max(last.end, w.end); continue; }
    if (last && w.start < last.end && key(w.text) && key(w.text) === key(last.text)) { last.end = Math.max(last.end, w.end); continue; }
    // Whisper stamps a number's parts as words of their own ("12", ",000";
    // "3", ".5"; "10", ":30"): one word, as it is written.
    if (last && /\d$/.test(last.text.trim()) && /^[.,:]\d/.test(w.text.trim()) && w.start - last.end < 0.3) { last.text = last.text.trimEnd() + w.text.trim(); last.end = Math.max(last.end, w.end); continue; }
    const start = Math.max(0, w.start, last?.end ?? 0);
    if (w.end > start) out.push({ ...w, start });
  }
  return out;
}

export interface Caption {
  start: number;
  end: number;
  text: string;
  /** Seconds at which each word of `text` starts, when recognized. */
  words?: number[];
}

/** The word of a caption showing at clip-relative frame `r`: the last one
 * already started, or -1. Undefined when the times no longer fit the text
 * (it was edited) or there are none, and for a caption of one word: the
 * highlight says which word of a caption is being spoken, so a lone word
 * keeps the caption's color (ADR-115; it used to show the highlight color
 * the whole time it was up). `lone` counts it all the same, for a pill. */
export function spokenWord(text: string, times: number[] | undefined, r: number, lone = false): number | undefined {
  if (!times || times.length < (lone ? 1 : 2) || text.trim().split(/\s+/).length !== times.length) return undefined;
  let i = -1;
  while (i + 1 < times.length && times[i + 1] <= r) i++;
  return i;
}

export interface LineOptions {
  /** Short-form captions: at most this many words, keeping word timings. */
  maxWords?: number;
  /** Longest line in characters (Netflix's guideline is 42; short-form
   * video reads better around 32). */
  maxChars: number;
  /** Longest a caption stays up, seconds. */
  maxDuration: number;
  /** A silence this long (seconds) always starts a new caption. */
  pauseBreak: number;
  /** Shortest a caption stays up, extended into following silence. */
  minDuration: number;
}

export const DEFAULT_LINES: LineOptions = { maxChars: 32, maxDuration: 3.5, pauseBreak: 0.6, minDuration: 0.7 };

export const SENTENCE_END = /[.!?…。！？؟।]["')\]」』”]?$/;
const PAUSE_END = /[,;:，、；：،؛]$/;

/** Words a caption line should not end on. */
export const WEAK = new Set(["a", "an", "the", "of", "to", "and", "or", "but", "by", "in", "on", "at", "for", "with", "from", "as", "is", "my", "your", "our", "their", "this", "that", "i", "we", "you", "it", "they", "he", "she"]);

/** Words a phrase begins with: a line or a caption breaks well before one. */
export const STARTERS = new Set(["and", "but", "or", "so", "because", "that", "which", "who", "when", "while", "where", "if", "than", "then", "in", "on", "at", "over", "under", "from", "with", "without", "for", "by", "into", "across", "through", "about", "after", "before", "between", "to", "as"]);

/**
 * Group words into captions: break at sentence ends, at pauses, and before a
 * line would grow past maxChars or stay up past maxDuration. Then stretch
 * captions that flash by too fast into the gap that follows them.
 */
export function wordsToCaptions(words: Word[], o: LineOptions = DEFAULT_LINES): Caption[] {
  const out: Caption[] = [];
  let cur: Word[] = [];
  const flush = () => {
    if (!cur.length) return;
    const { text, starts } = writeOut(cur);
    if (text) out.push({ start: cur[0].start, end: cur[cur.length - 1].end, text, ...(starts ? { words: starts } : {}) });
    cur = [];
  };
  const chars = (ws: Word[]) => readingLength(writeOut(ws).text);
  for (const w of words) {
    const t = w.text.trim();
    if (!t) continue;
    if (cur.length) {
      const prev = cur[cur.length - 1];
      const len = chars([...cur, w]);
      if (cur.length >= (o.maxWords ?? Infinity) || w.start - prev.end >= o.pauseBreak || w.end - cur[0].start > o.maxDuration) flush();
      else if (len > o.maxChars) {
        // Never strand a little word at the end of a line ("spoken by a /
        // computer"): carry it over to start the next one.
        const carry: Word[] = [];
        while (cur.length > 1 && WEAK.has(cur[cur.length - 1].text.trim().toLowerCase().replace(/[^a-z']/g, ""))) carry.unshift(cur.pop()!);
        flush();
        cur = carry;
      }
    }
    cur.push(w);
    // A sentence end always closes the line; a comma does once the line is
    // past 40% of its length, which is where readers expect a break.
    if (SENTENCE_END.test(t) || (/[,，、،]$/.test(t) && chars(cur) + 1 >= o.maxChars * 0.4)) flush();
  }
  flush();
  for (let i = 0; i < out.length; i++) {
    const c = out[i], next = out[i + 1]?.start ?? Infinity;
    if (c.end - c.start < o.minDuration) c.end = Math.min(c.start + o.minDuration, next);
    // One word at a time, a few empty frames between two words are a blink.
    if ((o.maxWords === 1 || o.maxChars === 1) && next - c.end < 0.3) c.end = next;
  }
  return out;
}

/** The reading-time rule shared by auto captions and the project checker. */
export function captionReading(c: Caption): { cps: number; met: boolean } {
  const duration = c.end - c.start;
  const cps = readingLength(c.text) / Math.max(duration, 1e-3);
  // A hair of slack: 60 characters over 12.4333 - 9.4333 s came to
  // 20.000000000000004, a miss auto_captions reported and the check, which
  // measures in frames, did not (ADR-149).
  return { cps, met: duration >= 5 / 6 - 1e-6 && cps <= 20 + 1e-6 };
}

/** Cues too fast to read grow into the quiet before the next cue, never
 * over it and never past `limit`. Each piece of a cut talk is captioned
 * alone, so its last cue was held to its clip's end though the next line
 * began later ("So what's global warming?" at 20 characters a second with
 * 0.17 s free after it). */
export function growToRead<C extends Caption>(caps: C[], limit = Infinity): C[] {
  return caps.map((c, i) => {
    if (captionReading(c).met) return c;
    const need = Math.max(5 / 6, readingLength(c.text) / 19);
    return { ...c, end: Math.max(c.end, Math.min(c.start + need, caps[i + 1]?.start ?? Infinity, limit)) };
  });
}

/** Whole readable cues: choose phrase boundaries together, rather than
 * leaving a final word orphaned by a greedy line break. A cue may use two
 * lines. Reading time grows into silence, never over the next spoken word.
 * Very fast speech or a clipped word can still be infeasible; callers report
 * those cues instead of dropping recognized words. */
export function readableCaptions(input: Word[], o: LineOptions = DEFAULT_LINES, limit = Infinity): Caption[] {
  const ws = monotonicWords(input).filter(w => w.start < limit);
  const n = ws.length, cost = Array(n + 1).fill(Infinity), next = Array(n).fill(0), cues: Caption[] = [];
  cost[n] = 0;
  const bare = (i: number) => ws[i].text.trim().toLowerCase().replace(/[^a-z']/g, "");
  const wrap = (a: number, b: number) => {
    const all = ws.slice(a, b), { text: whole, starts } = writeOut(all);
    if (readingLength(whole) <= o.maxChars) return { text: whole, starts };
    // Two lines of about one length, broken where a phrase begins: never a
    // word left alone on the second line ("in the / surface"), and not a
    // little word left hanging at the end of the first.
    let best = "", cost = Infinity;
    for (let k = 1; k < all.length; k++) {
      const l1 = writeOut(all.slice(0, k)).text, l2 = writeOut(all.slice(k)).text, n1 = readingLength(l1), n2 = readingLength(l2);
      if (n1 > o.maxChars || n2 > o.maxChars) continue;
      const end = all[k - 1].text.trim();
      const c = Math.abs(n1 - n2) + (WEAK.has(bare(a + k - 1)) ? 8 : 0) - (PAUSE_END.test(end) || SENTENCE_END.test(end) ? 6 : STARTERS.has(bare(a + k)) ? 4 : 0);
      if (c < cost) { cost = c; best = `${l1}\n${l2}`; }
    }
    // No two lines hold it: three or more, which the caller rules out.
    if (best) return { text: best, starts };
    const lines: Word[][] = [[]];
    for (const w of all) {
      const line = lines[lines.length - 1];
      if (line.length && readingLength(writeOut([...line, w]).text) > o.maxChars) lines.push([w]);
      else line.push(w);
    }
    return { text: lines.map((l) => writeOut(l).text).join("\n"), starts };
  };
  // Sentence ends inside words i..j-2: a cue that runs on into the next sentence.
  const ends: number[] = [0];
  ws.forEach((w, i) => ends.push(ends[i] + (SENTENCE_END.test(w.text.trim()) ? 1 : 0)));
  const cue = (i: number, j: number): Caption => {
    const { text, starts } = wrap(i, j), start = ws[i].start;
    const need = Math.max(5 / 6, readingLength(text) / 19);
    return { start, end: Math.min(limit, ws[j]?.start ?? Infinity, Math.max(ws[j - 1].end, start + need)), text, ...(starts ? { words: starts } : {}) };
  };
  for (let i = n - 1; i >= 0; i--) {
    for (let j = i + 1; j <= n && j <= i + 40; j++) {
      const c = cue(i, j), lines = c.text.split("\n");
      if (j > i + 1 && (lines.length > 2 || ws[j - 1].end - ws[i].start > Math.max(o.maxDuration, 5))) break;
      const duration = c.end - c.start;
      const cps = readingLength(c.text) / Math.max(0.001, duration);
      // Ends cost least at a sentence end, then at a comma, then where the
      // next word begins a phrase ("... temperature / over the whole
      // globe"); a sentence that ends inside the cue costs more than the
      // cue it would take to end there.
      const penalty = 1 + (SENTENCE_END.test(ws[j - 1].text.trim()) ? 0 : PAUSE_END.test(ws[j - 1].text.trim()) ? 0.3 : j < n && STARTERS.has(bare(j)) ? 0.8 : 1.6)
        + (ends[j - 1] - ends[i]) * 2.5
        + (WEAK.has(ws[j - 1].text.toLowerCase()) ? 3 : 0)
        + (j - i === 1 ? 4 : 0) + Math.max(0, 5 / 6 - duration) * 1000 + Math.max(0, cps - 20) * 100;
      if (penalty + cost[j] < cost[i]) { cost[i] = penalty + cost[j]; next[i] = j; }
      if (j < n && ws[j].start - ws[j - 1].end >= o.pauseBreak) break;
    }
  }
  for (let i = 0; i < n;) { const j = next[i] || i + 1; cues.push(cue(i, j)); i = j; }
  return cues;
}

// ---- the project's captions ------------------------------------------------------

/** The caption clips (add_captions' text clips), in time order. */
export function captionClips(p: Project): TextClip[] {
  return p.tracks.flatMap((t) => t.clips.filter((c): c is TextClip => c.type === "text" && !!c.caption)).sort((a, b) => a.start - b.start);
}

/** The project's captions in seconds, as SRT and VTT take them. */
export function currentCaptions(p: Project): Caption[] {
  return captionClips(p).map((c) => ({ start: framesToSeconds(c.start, p.fps), end: framesToSeconds(c.start + c.duration, p.fps), text: c.text }));
}

/** Captions as an export of [from, to) seconds shows them: timed from its
 * start, cut at its ends, those outside it left out. */
export function captionsInRange(caps: Caption[], from: number, to: number): Caption[] {
  return caps.filter((c) => c.end > from && c.start < to).map((c) => ({ start: Math.max(c.start, from) - from, end: Math.min(c.end, to) - from, text: c.text }));
}

/** The project with its captions switched off (disabled clips draw
 * nothing), for an export that leaves them out of the picture. */
export function withoutCaptions(p: Project): Project {
  return { ...p, tracks: p.tracks.map((t) => (t.clips.some((c) => c.type === "text" && c.caption) ? { ...t, clips: t.clips.map((c) => (c.type === "text" && c.caption ? { ...c, disabled: true } : c)) } : t)) };
}

// ---- SRT / VTT ------------------------------------------------------------------

const pad = (n: number, w = 2) => String(n).padStart(w, "0");

function stamp(seconds: number, sep: "," | "."): string {
  const ms = Math.max(0, Math.round(seconds * 1000));
  const h = Math.floor(ms / 3600000);
  const m = Math.floor(ms / 60000) % 60;
  const s = Math.floor(ms / 1000) % 60;
  return `${pad(h)}:${pad(m)}:${pad(s)}${sep}${pad(ms % 1000, 3)}`;
}

export function toSrt(captions: Caption[]): string {
  return captions.map((c, i) => `${i + 1}\n${stamp(c.start, ",")} --> ${stamp(c.end, ",")}\n${c.text}\n`).join("\n");
}

export function toVtt(captions: Caption[]): string {
  return `WEBVTT\n\n${captions.map((c) => `${stamp(c.start, ".")} --> ${stamp(c.end, ".")}\n${c.text}\n`).join("\n")}`;
}

function parseStamp(s: string): number | null {
  const m = /(?:(\d+):)?(\d{1,2}):(\d{2})[,.](\d{1,3})/.exec(s.trim());
  if (!m) return null;
  return (Number(m[1] ?? 0) * 3600) + Number(m[2]) * 60 + Number(m[3]) + Number(m[4].padEnd(3, "0")) / 1000;
}

/** Read SRT or WebVTT (cue settings and styling are ignored; "a < b" is text). */
export function parseSubtitles(text: string): Caption[] {
  const out: Caption[] = [];
  const blocks = text.replace(/\r/g, "").replace(/^﻿/, "").split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split("\n").filter((l) => l.trim() !== "");
    const i = lines.findIndex((l) => l.includes("-->"));
    if (i < 0) continue;
    const [a, b] = lines[i].split("-->");
    const start = parseStamp(a);
    const end = parseStamp(b.trim().split(/\s+/)[0]);
    const body = lines.slice(i + 1).join("\n").replace(/<\/?[a-z][^<>]*>|<[\d:.]+>/gi, "").trim();
    if (start !== null && end !== null && end > start && body) out.push({ start, end, text: body });
  }
  return out;
}

/**
 * Where to cut long audio into recognition windows: near every `target`
 * seconds, at the quietest 10 ms within `slack` seconds before it, so no
 * word is sliced in half. `rms` holds one energy value per 10 ms.
 */
export function quietCuts(rms: Float32Array, total: number, target = 28, slack = 6): number[] {
  const cuts: number[] = [];
  let from = 0;
  while (total - from > target + 2) {
    const lo = Math.floor((from + target - slack) * 100);
    const hi = Math.floor((from + target) * 100);
    let best = hi;
    for (let i = lo; i <= hi && i < rms.length; i++) if (rms[i] < rms[best] || best >= rms.length) best = i;
    const cut = Math.max(from + 1, best / 100);
    cuts.push(cut);
    from = cut;
  }
  return cuts;
}

/** Energy per 10 ms window of mono PCM at `rate` Hz. */
export function rms10ms(pcm: Float32Array, rate: number): Float32Array {
  const n = Math.round(rate / 100);
  const out = new Float32Array(Math.ceil(pcm.length / n));
  for (let w = 0; w < out.length; w++) {
    let s = 0;
    const end = Math.min(pcm.length, (w + 1) * n);
    for (let i = w * n; i < end; i++) s += pcm[i] * pcm[i];
    out[w] = Math.sqrt(s / Math.max(1, end - w * n));
  }
  return out;
}

// ---- find and replace -------------------------------------------------------------

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** CapCut's caption Find and replace: every match of `find` in `text`
 * (any case unless `matchCase`; whole words only when `wholeWord`), and
 * how many there were. */
export function replaceText(text: string, find: string, replace: string, o: { matchCase?: boolean; wholeWord?: boolean } = {}): [string, number] {
  if (!find) return [text, 0];
  const body = escapeRe(find);
  const re = new RegExp(o.wholeWord ? `(?<![\\p{L}\\p{N}'])${body}(?![\\p{L}\\p{N}'])` : body, o.matchCase ? "gu" : "giu");
  let n = 0;
  const out = text.replace(re, () => (n++, replace));
  return [out, n];
}

/** Text as a style's case shows it (TextStyle.case): the typed text is
 * kept; title raises each word's first letter, as CSS capitalize does. */
export function casedText(text: string, c: "upper" | "lower" | "title" | undefined): string {
  if (c === "upper") return text.toUpperCase();
  if (c === "lower") return text.toLowerCase();
  if (c === "title") return text.replace(/(^|\s)(\p{L})/gu, (_, a: string, b: string) => a + b.toUpperCase());
  return text;
}
