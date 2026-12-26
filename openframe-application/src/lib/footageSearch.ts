// Finding footage by what is said in it (ADR-189). Pure.

import { UNSPACED, type Word } from "./captions";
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

/** "dias" finds "días", and 5000 "$5,000". */
const plain = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").normalize("NFC").replace(/(\d)[,.'’\u00a0\u202f](?=\d{3}(?!\d))/g, "$1");
const WORD = new RegExp(`(?:(?![${UNSPACED}])[\\p{L}\\p{M}\\p{N}])+|(?:(?=[${UNSPACED}])[\\p{L}\\p{M}\\p{N}])+`, "gu");
const unspaced = new RegExp(`[${UNSPACED}]`, "u");
const wordsOf = (s: string) => plain(s).match(WORD) ?? [];
/** "editing", "edited" and "edits" are one word; "thing" and "the" are not. */
function stem(w: string) {
  for (const [end, least] of [["ing", 4], ["ed", 4], ["es", 4], ["s", 3]] as const) if (w.endsWith(end) && w.length - end.length >= least) return w.slice(0, -end.length).replace(/(.)\1$/u, "$1");
  return w;
}

interface Ready { s: Sentence; words: Set<string>; stems: Set<string>; /** The words in their order, and without what is between them. */ line: string; run: string }
/** One transcript's sentences ready to search, made once while it is kept. */
const ready = new WeakMap<Word[], Ready[]>();
function sentences(words: Word[]) {
  let made = ready.get(words);
  if (!made) ready.set(words, (made = sentencesOf(words).map((s) => {
    const all = wordsOf(s.text);
    return { s, words: new Set(all), stems: new Set(all.map(stem)), line: ` ${all.join(" ")}`, run: all.join("") };
  })));
  return made;
}

/** How well a sentence says a word: as typed, one that begins like it (so a
 * search works while it is typed), or another form of it. */
function says(x: Ready, w: string): number {
  // Written without spaces, a word is anywhere in a sentence.
  if (unspaced.test(w)) return x.run.includes(w) ? 1 : 0;
  if (x.words.has(w)) return 1;
  if (w.length > 1) for (const y of x.words) if (y.startsWith(w)) return 0.8;
  return w.length > 3 && x.stems.has(stem(w)) ? 0.6 : 0;
}

/**
 * The sentences that say what is asked for, best first, then in order. "Quoted
 * words" must stand together. A sentence needs three tenths of what is asked,
 * weighed by how rare each word is, so "the" finds nothing by itself beside
 * "budget", and a word half typed does not hide what the others found.
 */
export function findSaid(files: { asset: string; words: Word[] }[], query: string): Said[] {
  const wanted = [...new Set(wordsOf(query))];
  if (!wanted.length) return [];
  const phrases = [...query.matchAll(/["“«]([^"”»]+)["”»]/g)].map((m) => wordsOf(m[1])).filter((p) => p.length);
  const all = files.flatMap((f) => sentences(f.words).map((x) => ({ x, asset: f.asset })));
  const marks = wanted.map((w) => all.map(({ x }) => says(x, w)));
  const weight = marks.map((m) => Math.log(1 + all.length / (1 + m.filter(Boolean).length)));
  const sum = weight.reduce((a, b) => a + b, 0);
  return all.flatMap(({ x, asset }, i) => {
    let part = 0, score = 0;
    marks.forEach((m, k) => { if (m[i]) { part += weight[k] / sum; score += (m[i] * weight[k]) / sum; } });
    if (part < 0.3 || phrases.some((p) => !(p.some((w) => unspaced.test(w)) ? x.run.includes(p.join("")) : x.line.includes(` ${p.join(" ")}`)))) return [];
    return [{ asset, start: x.s.start, end: x.s.end, said: x.s.text, score: +score.toFixed(3) }];
  }).sort((a, b) => b.score - a.score);
}
