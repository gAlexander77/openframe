// Finding footage by what is said in it (ADR-189). Pure.

import { spaceBetween, UNSPACED, type Word } from "./captions";
import { sentencesOf, type Sentence } from "./transcript";

export interface Said {
  asset: string;
  /** Source seconds of the sentence. */
  start: number;
  end: number;
  said: string;
  /** 0..1: how much of the query it says, a rare word counting for more and a
   * word as it was typed for more than one that begins like it. */
  score: number;
}

/** Letters people type another way, which no decomposition gives. */
const TYPED: Record<string, string> = { "ß": "ss", "ı": "i", "ł": "l", "đ": "d", "ø": "o", "æ": "ae", "œ": "oe", "ى": "ي", "’": "'", "‐": "-", "‑": "-" };
/** "dias" finds "días", "strasse" "Straße", and 5000 "$5,000" and "5 000". */
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f\u0640\u064b-\u065f\u0670]/g, "").normalize("NFC")
  .replace(/[ßıłđøæœى’‐‑]/g, (c) => TYPED[c])
  .replace(/(?<!\d)\d{1,3}(?:[,.' \u00a0\u202f]\d{3})+(?!\d)/g, (n) => n.replace(/\D/g, ""));
const LETTER = `(?![${UNSPACED}])[\\p{L}\\p{M}\\p{N}]`;
/** "don't" and "e-mail" are one word, and a run without spaces is one to begin with. */
const WORD = new RegExp(`(?:${LETTER})+(?:['-](?:${LETTER})+)*|(?:(?=[${UNSPACED}])[\\p{L}\\p{M}\\p{N}])+`, "gu");
const unspaced = new RegExp(`[${UNSPACED}]`, "u"), arabic = /^\p{sc=Arabic}/u;
const wordsOf = (s: string) => plain(s).match(WORD) ?? [];
const pieces = (all: string[]) => all.flatMap((w) => w.split("-"));
/** "l'eau" is searched by "eau"; what is left of "we're" is no word. */
const inside = (w: string) => (w.includes("'") ? w.split("'").filter((x) => x.length > 2) : []);

/** "editing", "edited" and "edits" are one word; "thing" and "the" are not. */
function stem(w: string) {
  if (arabic.test(w)) return w.replace(/^(?:[وفبك]?ال|لل)(?=..)/u, "");
  w = w.replace("'", "");
  for (const [end, least] of [["ing", 4], ["ed", 4], ["es", 4], ["s", 3]] as const) if (w.endsWith(end) && w.length - end.length >= least) return w.slice(0, -end.length).replace(/(.)\1$/u, "$1");
  return w;
}

interface Ready { s: Sentence; words: Set<string>; stems: Set<string>; /** The words in their order, and without what is between them. */ line: string; run: string }
/** One transcript's sentences ready to search, made once while it is kept. */
const ready = new WeakMap<Word[], Ready[]>();
function sentences(words: Word[]) {
  let made = ready.get(words);
  if (!made) ready.set(words, (made = sentencesOf(words).map((s) => {
    const all = wordsOf(s.text), each = pieces(all);
    const set = new Set([...each, ...each.flatMap(inside), ...all.map((w) => w.replaceAll("-", ""))]);
    return { s, words: set, stems: new Set([...set].map(stem)), line: ` ${each.join(" ")}`, run: all.join("") };
  })));
  return made;
}

/** How well a sentence says a word: as typed, one that begins like it (so a
 * search works while it is typed), or another form of it. */
function says(x: Ready, w: string): number {
  // Written without spaces, a word is anywhere in a sentence.
  if (unspaced.test(w)) return x.run.includes(w) ? 1 : 0;
  if (w.includes("-")) return Math.max(says(x, w.replaceAll("-", "")), Math.min(...w.split("-").map((p) => says(x, p))));
  if (x.words.has(w)) return 1;
  if (w.length > 1) for (const y of x.words) if (y.startsWith(w)) return 0.8;
  // "dont" finds "don't", but "we're" is not "were".
  if (w.includes("'")) return Math.max(0, ...inside(w).map((p) => 0.6 * says(x, p)));
  return (w.length > 3 || arabic.test(w)) && x.stems.has(stem(w)) ? 0.6 : 0;
}

const segments = new Intl.Segmenter(undefined, { granularity: "word" });
/** What is asked for, word by word: a run without spaces by its own words, as
 * they need not stand together. */
const asked = (w: string) => (unspaced.test(w) && w.length > 2 ? [...segments.segment(w)].filter((x) => x.isWordLike).map((x) => x.segment) : [w]);
/** A longer text was pasted by mistake, and would be looked for by the minute. */
const MOST = 32;

/**
 * The sentences that say what is asked for, best first, then in order. "Quoted
 * words" must stand together. A sentence needs a third of what is asked,
 * weighed by how rare each word is, so "the" finds nothing by itself beside
 * "budget", and a word half typed does not hide what the others found.
 */
export function findSaid(files: { asset: string; words: Word[] }[], query: string): Said[] {
  const typed = wordsOf(query).slice(0, MOST), runs = typed.filter((w) => unspaced.test(w)), wanted = [...new Set(typed.flatMap(asked))];
  if (!wanted.length) return [];
  const phrases = [...query.matchAll(/["“«]([^"”»]+)["”»]/g)].map((m) => pieces(wordsOf(m[1]))).filter((p) => p.length);
  const together = (line: string, run: string) => phrases.every((p) => (p.some((w) => unspaced.test(w)) ? run.includes(p.join("")) : line.includes(` ${p.join(" ")}`)));
  const all = files.flatMap((f) => sentences(f.words).map((x) => ({ x, asset: f.asset })));
  const marks = wanted.map((w) => all.map(({ x }) => says(x, w)));
  const weight = marks.map((m) => Math.log(1 + all.length / (1 + m.filter(Boolean).length)));
  const sum = weight.reduce((a, b) => a + b, 0);
  return all.flatMap(({ x, asset }, i) => {
    let part = 0, score = 0;
    marks.forEach((m, k) => { if (m[i]) { part += weight[k] / sum; score += (m[i] * weight[k]) / sum; } });
    if (!together(x.line, x.run)) {
      // Said over a breath, the phrase is in two sentences here.
      const next = all[i + 1]?.asset === asset ? all[i + 1].x : undefined;
      if (!next || together(next.line, next.run) || !together(x.line + next.line, x.run + next.run)) return [];
      return [{ asset, start: x.s.start, end: next.s.end, said: x.s.text + (spaceBetween(x.s.text, next.s.text) ? " " : "") + next.s.text, score: 1 }];
    }
    if (part < 0.35) return [];
    if (runs.some((r) => !x.run.includes(r))) score *= 0.95;
    return [{ asset, start: x.s.start, end: x.s.end, said: x.s.text, score: +score.toFixed(3) }];
  }).sort((a, b) => b.score - a.score);
}
