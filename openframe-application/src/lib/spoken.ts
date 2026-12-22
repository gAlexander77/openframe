// How a caption shows the word being said (ADR-153): in a color, popped
// larger, on a pill that glides from word to word, or with the words still
// to come dimmed. The plan asks spokenAt which word it is and how far its
// move has come; the text rasterizer asks for the word's size, the pill's
// place or the word's opacity then. Both preview and export plan the same
// frame, so they draw the same one.

import { readableOn } from "./brandKit";
import { spokenWord } from "./captions";
import { ease } from "./keyframes";
import { easeOutBack } from "./kinetic";
import type { HighlightStyle, TextClip, TextStyle } from "./project/types";

export const HIGHLIGHT_STYLES: Record<HighlightStyle, string> = { color: "Color", pop: "Pop", pill: "Pill", dim: "Dim" };

/** The spoken word's arrival, until it settles: `t` in steps of a frame, up
 * to 1, and the word it comes from. A few values a word, so the raster
 * cache holds a few pictures a word. */
export interface SpokenMove {
  t: number;
  from?: number;
}

/** Frames each move takes at 30 fps; other rates take the same time. */
const POP = 4, GLIDE = 5;
/** The pill sets off this many frames (at 30 fps) before the word is said,
 * so it is there when the word is. */
const LEAD = 2;

/** What a style does with the spoken word, or undefined for nothing. */
export const highlightOf = (s: TextStyle): HighlightStyle | undefined => (s.highlightStyle === "dim" || s.highlightStyle === "pop" ? s.highlightStyle : s.highlight ? (s.highlightStyle ?? "color") : undefined);

/**
 * The spoken word of a caption at clip frame `r`, and its move while that
 * lasts. A move ends before the next word starts, however short the word, so
 * the next always sets off from where the last one arrived. A caption's only
 * word keeps its color (spokenWord, ADR-115), but a pill sits behind it.
 */
export function spokenAt(clip: TextClip, r: number, fps: number): { word: number; move?: SpokenMove } | undefined {
  const how = highlightOf(clip.style);
  if (!how) return undefined;
  const frames = (n: number) => Math.max(1, Math.round((n * fps) / 30));
  const at = how === "pill" ? r + frames(LEAD) : r;
  const times = clip.wordTimes;
  const word = spokenWord(clip.text, times, at, how === "pill");
  if (word === undefined) return undefined;
  if (how === "color" || word < 0) return { word };
  const start = times![word];
  const t = (at - start + 1) / Math.min(frames(how === "pill" ? GLIDE : POP), (times![word + 1] ?? Infinity) - start);
  if (t >= 1) return { word };
  // Words stamped with the same start were never shown: the last one before.
  let from = word - 1;
  while (from >= 0 && times![from] === start) from--;
  return { word, move: { t: +t.toFixed(3), ...(from >= 0 ? { from } : {}) } };
}

/** How opaque word `i` of a dimmed caption is: said 1, still to come 0.4. */
export const dimAt = (i: number, word: number, move?: SpokenMove) => (i < word ? 1 : i > word ? 0.4 : 0.4 + 0.6 * (move?.t ?? 1));

/** A word's letters in the raster, on the line `line`. */
export interface WordBox {
  left: number;
  right: number;
  top: number;
  bottom: number;
  line: number;
}

/** How much larger the spoken word is drawn. */
const POPPED = 0.12;

/**
 * Word `i`'s scale in a popped caption: up past 1.12 and back to it as the
 * word starts, down to 1 as the next one does. Its neighbors stay where they
 * are, so a long word grows only into the space beside it (seven tenths of
 * the gap).
 */
export function popAt(boxes: Map<number, WordBox>, i: number, word: number, move?: SpokenMove): number {
  const t = move?.t ?? 1;
  // The one before gives up what this one takes, so the two never meet.
  const amount = i === word ? easeOutBack(t) : i === move?.from ? Math.max(0, 1 - easeOutBack(t)) : 0;
  const b = boxes.get(i);
  if (!amount || !b) return 1;
  const beside = [boxes.get(i - 1), boxes.get(i + 1)].filter((x): x is WordBox => x?.line === b.line);
  const room = Math.min(...beside.map((x) => Math.max(b.left - x.right, x.left - b.right)));
  return 1 + Math.min(POPPED, (1.4 * Math.max(0, room)) / Math.max(1, b.right - b.left)) * amount;
}

/** The pill's shape in style pixels: as given, else in proportion to the type. */
export const pillShape = (s: TextStyle) => ({ padding: s.pill?.padding ?? s.size * 0.2, radius: s.pill?.radius ?? s.size * 0.22 });

/** The color of the word on the pill. */
export const pillInk = (s: TextStyle) => s.pill?.color ?? readableOn(s.highlight ?? "#000000");

/** A pill's sizes through `r`, as the other pixel measures of a style scale. */
export const scaledPill = (p: NonNullable<TextStyle["pill"]>, r: (v: number) => number): TextStyle["pill"] => ({
  ...p,
  ...(p.padding !== undefined ? { padding: r(p.padding) } : {}),
  ...(p.radius !== undefined ? { radius: r(p.radius) } : {}),
});

/** Where the pill is: around the spoken word, or on its way there. The em
 * box already leaves room over and under most letters, so half the padding
 * goes there. */
export function pillAt(boxes: Map<number, WordBox>, padding: number, word: number, move?: SpokenMove): Omit<WordBox, "line"> | undefined {
  const to = boxes.get(word);
  if (!to) return undefined;
  const from = (move?.from !== undefined && boxes.get(move.from)) || to;
  const k = ease("easeInOut", move?.t ?? 1);
  const at = (side: "left" | "right" | "top" | "bottom") => from[side] + (to[side] - from[side]) * k;
  return { left: at("left") - padding, right: at("right") + padding, top: at("top") - padding / 2, bottom: at("bottom") + padding / 2 };
}
