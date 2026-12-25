// Titles that do not run straight across (ADR-166): which characters stand
// upright in a vertical column, where a line of Japanese or Chinese may
// break, and the arc a bent title is laid along. Pure, so the numbers are
// tested without a canvas; engine/text.ts draws with them.

/** Characters that stand upright in a column of vertical text; the rest
 * (Latin, digits, dashes, arrows) lie on their side. Unicode 18's
 * Vertical_Orientation (UAX #50) other than R, its small gaps closed. Curly
 * quotes are upright only beside such a character: in DON’T they lie with
 * their word. */
const STANDS = "§©®±¼-¾×÷\\u1100-\\u11ff\\u1401-\\u167f\\u18b0-\\u18ff\\u2016\\u2020\\u2021\\u2030\\u2031\\u203b\\u203c\\u2042\\u2047-\\u2049\\u2051\\u2100-\\u218f\\u221e\\u2234\\u2235\\u2300-\\u24ff\\u25a0-\\u2619\\u2620-\\u2767\\u2776-\\u2793\\u2b12-\\u2b2f\\u2b50-\\u2bff\\u2e50\\u2e51\\u2e80-\\ua4cf\\ua960-\\ua97f\\uac00-\\ufaff\\ufe10-\\ufe1f\\ufe30-\\ufe6f\\uff01-\\uff0c\\uff0e-\\uff1b\\uff1f-\\uff60\\uffe0-\\uffe7\\u{16fe0}-\\u{191df}\\u{1aff0}-\\u{1b2ff}\\u{1d000}-\\u{1d1ff}\\u{1f000}-\\u{1faff}\\u{20000}-\\u{3ffff}";
const UPRIGHT = new RegExp(`^(?:[${STANDS}]|.\\ufe0f)`, "u");
const QUOTE = /^[‘’“”]$/;

/** A run of a line's characters that all stand, or all lie on their side:
 * UTF-16 offsets into the line. */
export interface ColumnRun {
  start: number;
  end: number;
  up: boolean;
}

/** A line of a vertical title in runs, as CSS `writing-mode: vertical-rl`
 * turns it: `text-orientation: mixed`, or `upright`, where every letter
 * stands. */
export function columnRuns(line: string, upright: boolean): ColumnRun[] {
  if (upright || !line) return line ? [{ start: 0, end: line.length, up: true }] : [];
  const marks = graphemes(line);
  const stands = marks.map((m) => UPRIGHT.test(m.text));
  const out: ColumnRun[] = [];
  marks.forEach((m, i) => {
    const up = stands[i] || (QUOTE.test(m.text) && !!(stands[i - 1] || stands[i + 1]));
    const last = out.at(-1);
    if (last?.up === up) last.end = m.end;
    else out.push({ start: m.start, end: m.end, up });
  });
  return out;
}

const segmenter = typeof Intl !== "undefined" && "Segmenter" in Intl ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;

/** A text's letters as a reader counts them (an emoji or an accented letter
 * is one), with their UTF-16 offsets. */
export function graphemes(text: string): { text: string; start: number; end: number }[] {
  if (segmenter) return [...segmenter.segment(text)].map((s) => ({ text: s.segment, start: s.index, end: s.index + s.segment.length }));
  let at = 0;
  return [...text].map((ch) => ({ text: ch, start: at, end: (at += ch.length) }));
}

/** Text written without spaces, whose lines may break between letters.
 * Korean is not: it has spaces, and its readers expect whole words. */
const UNSPACED = /[\p{scx=Han}\p{scx=Hiragana}\p{scx=Katakana}\p{scx=Bopomofo}\uff01-\uff60]/u;
/** What a line may not start with (closing marks, small kana, the long
 * vowel mark), and what it may not end with (opening marks). */
const NO_START = /^[、。，．,.・：；:;！？!?)\]}）］｝〉》」』】〕〗〙〟’”ーゝゞヽヾ々〻゛゜〜～…‥‐–%％‰℃°ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ]/;
const NO_END = /[([{（［｛〈《「『【〔〖〘〝‘“$￥¥＄#＃]$/;

/** The pieces a word may be broken into where a line is full: itself, or
 * for Japanese and Chinese its letters, each with the marks that must stay
 * beside it (kinsoku, CSS `line-break: strict`). */
export function breakable(word: string): string[] {
  if (!UNSPACED.test(word)) return [word];
  const out: string[] = [];
  let before = "";
  for (const { text } of graphemes(word)) {
    if (before && (!(UNSPACED.test(before) || UNSPACED.test(text)) || NO_START.test(text) || NO_END.test(before))) out[out.length - 1] += text;
    else out.push(text);
    before = text;
  }
  return out;
}

/** The most a title bends, degrees: a full circle. */
export const MAX_BEND = 360;

/** A bend from untrusted JSON, within a full circle either way; undefined
 * when it is none. */
export function cleanBend(v: unknown): number | undefined {
  return typeof v === "number" && Number.isFinite(v) && Math.abs(v) >= 0.5 ? Math.max(-MAX_BEND, Math.min(MAX_BEND, v)) : undefined;
}

/** How wide a line bent this far is drawn, against its length (its chord,
 * or past half a circle the circle's width): a line that would be too wide
 * straight may fit once it is bent. */
export function bentWidth(bend: number): number {
  const a = (Math.abs(bend) * Math.PI) / 180;
  return a < 1e-3 ? 1 : a <= Math.PI ? Math.sin(a / 2) / (a / 2) : 2 / a;
}

/** A line as laid out straight, in pixels: its left edge and width, and the
 * heights of its capitals' tops and of its baseline. */
export interface StraightLine {
  left: number;
  width: number;
  top: number;
  base: number;
}

/** A point of the bent title, and how far the letters there turn (radians,
 * clockwise). */
export interface Bent {
  x: number;
  y: number;
  turn: number;
}

/**
 * The arc a title is laid along: `bend` degrees of a circle for its longest
 * line, up (an arch) or, below zero, down (a smile), centered on `cx`. The
 * answer maps a point of the straight layout, on line `i`, to the arc.
 *
 * Letters keep their own spacing along their inner edge (the baseline on an
 * arch, the capitals' tops on a smile) and fan out from it, so they never
 * run into each other whichever way it bends. Lines share one center, each
 * on its own radius, so all of them keep their spacing. A full circle
 * leaves `gap` (a space) between its end and its start.
 */
export function arcOf(bend: number, lines: StraightLine[], cx: number, align: "left" | "center" | "right", gap: number): { at: (x: number, y: number, i: number) => Bent; /** The line that goes furthest around. */ longest: number } {
  const dir = bend < 0 ? -1 : 1;
  const sweep = (Math.abs(bend) * Math.PI) / 180;
  const inner = lines.map((l) => (dir > 0 ? l.base : l.top));
  // Each line's radius past the first one's.
  const past = inner.map((y) => dir * (inner[0] - y));
  const need = lines.map((l) => (Math.max(1, l.width) + (gap * sweep) / (2 * Math.PI)) / sweep);
  const first = Math.max(...need.map((r, i) => r - past[i]));
  const radii = past.map((o) => first + o);
  const spans = lines.map((l, i) => l.width / radii[i]);
  const widest = Math.max(...spans);
  const cy = inner[0] + dir * first;
  const at = (x: number, y: number, i: number) => {
    const start = align === "left" ? -widest / 2 : align === "right" ? widest / 2 - spans[i] : -spans[i] / 2;
    const a = start + (x - lines[i].left) / radii[i];
    const r = radii[i] + dir * (inner[i] - y);
    return { x: cx + r * Math.sin(a), y: cy - dir * r * Math.cos(a), turn: dir * a };
  };
  return { at, longest: spans.indexOf(widest) };
}

const SCRIPT = /[\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}\p{sc=Bopomofo}]/gu;
/** The letter whose writing a punctuation mark at `start` belongs to: the one
 * before it, else the one after. Alone, a mark is drawn from whatever font
 * has it and without its form for columns; empty for anything else. */
export function neighbor(line: string, start: number): string {
  if (!/^(?!\p{Emoji})\p{sc=Common}/u.test(line.slice(start))) return "";
  return line.slice(0, start).match(SCRIPT)?.at(-1) ?? line.slice(start).match(SCRIPT)?.[0] ?? "";
}

const FLAT = "「」『』（）()｛｝{}〔〕【】《》〈〉［］[]、。，：；！？…‥—–";
const TALL = "﹁﹂﹃﹄︵︶︵︶︷︸︷︸︹︺︻︼︽︾︿﹀﹇﹈﹇﹈︑︒︐︓︔︕︖︙︰︱︲";
/** A mark's form for columns where the browser cannot ask the font for it
 * (Firefox): Unicode's own, or `lie` for one that is turned with the line,
 * or `small` for kana that sit in the top right of their cell, not low. */
export function columnForm(ch: string): { text: string; as?: "lie" | "small" } {
  if (/^[ー〜～]$/.test(ch)) return { text: ch, as: "lie" };
  if (/^[ぁぃぅぇぉっゃゅょゎゕゖァィゥェォッャュョヮヵヶ]$/.test(ch)) return { text: ch, as: "small" };
  return { text: ch ? (TALL[FLAT.indexOf(ch)] ?? ch) : ch };
}

/** Points around a box with rounded corners, close enough together to be
 * bent along an arc: a title's box, pill and marker follow its curve. */
export function outline(x: number, y: number, w: number, h: number, radius: number): [number, number][] {
  const r = Math.max(0, Math.min(radius, w / 2, h / 2));
  const out: [number, number][] = [];
  const side = (x0: number, y0: number, x1: number, y1: number) => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 4));
    for (let i = 0; i <= n; i++) out.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  };
  const corner = (cx: number, cy: number, from: number) => {
    if (r) for (let i = 1; i < 8; i++) out.push([cx + r * Math.cos(from + (i * Math.PI) / 16), cy + r * Math.sin(from + (i * Math.PI) / 16)]);
  };
  side(x + r, y, x + w - r, y);
  corner(x + w - r, y + r, -Math.PI / 2);
  side(x + w, y + r, x + w, y + h - r);
  corner(x + w - r, y + h - r, 0);
  side(x + w - r, y + h, x + r, y + h);
  corner(x + r, y + h - r, Math.PI / 2);
  side(x, y + h - r, x, y + r);
  corner(x + r, y + r, Math.PI);
  return out;
}
