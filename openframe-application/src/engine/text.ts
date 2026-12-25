import { ByteLru } from "../lib/memory";
import { MiB, onGpuLost, trackCache } from "./memory";
import { baselineShifts, lineScale, measureRuns, runBoxes, runSegments } from "../lib/textRuns";
import { arcOf, bentWidth, breakable, columnForm, columnRuns, graphemes, neighbor, outline } from "../lib/textShape";
// Text clips rasterized with Canvas2D at render resolution, then drawn by
// the compositor as a "native" source (already canvas-scale pixels). The
// raster is cached by content: transform animation moves the quad, so only
// a text or style change, or a new render size, re-rasterizes. A title
// whose letters, words or lines animate (lib/kinetic.ts) rasterizes each
// frame of that animation, every unit drawn at its own place, scale and
// opacity; preview and export plan the same frame, so they agree.
// A title is laid out straight across whichever way it runs (ADR-166): a
// column is that layout on its side, its standing letters turned back
// upright, and an arc places each letter of it along the curve, so what a
// title has (outline, pill, marker, motion) is worked out once.

import { setTextMeasure } from "../lib/align";
import type { Ink } from "../lib/render/size";
import { ANIMATIONS } from "../lib/catalog";
import { casedText } from "../lib/captions";
import { caretAfter, finestUnit, hasSweep, isMoving, KINETIC_PAD, kineticKey, layoutAtoms, lineSweeps, SWEEP_PAD, sweepAt, unitStates, type KineticFrame, type UnitState } from "../lib/kinetic";
import type { TextClip, TextStyle } from "../lib/project/types";
import { letterWidth, lineStart, type TextLayout } from "../lib/textBox";
import { dimAt, highlightOf, pillAt, pillInk, pillShape, popAt, type SpokenMove, type WordBox } from "../lib/spoken";
import { styleKeyed } from "../lib/textAnim";
import { fontWeight, gradientLine, lookReach, stroke2Width } from "../lib/textLook";
import type { SourceImage } from "./compositor";

const FALLBACK_FONTS = `"Segoe UI", "Helvetica Neue", Arial, sans-serif`;

/** The font family list a style draws with; the canvas editor types in the
 * same one, so its caret lands on these glyphs. */
export const textFamily = (s: TextStyle) => `"${s.font}", ${FALLBACK_FONTS}`;
const textFont = (s: TextStyle, size: number) => `${s.italic ? "italic " : ""}${fontWeight(s)} ${size}px ${textFamily(s)}`;

/** Break text into lines that fit `maxWidth`, keeping explicit newlines.
 * Japanese and Chinese, written without spaces, break between letters. */
function wrap(measure: (text: string, start: number) => number, text: string, maxWidth: number): string[] {
  let offset = 0;
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/(\s+)/).flatMap(breakable);
    let line = "";
    for (const w of words) {
      const next = line + w;
      if (line && measure(next.trimEnd(), offset) > maxWidth) {
        lines.push(line.trimEnd());
        offset += line.length + w.length - w.trimStart().length;
        line = w.trimStart();
      } else line = next;
    }
    lines.push(line.trimEnd());
    offset += line.length + 1;
  }
  return lines;
}

/** A text raster, and how its text was laid out (the on-canvas editor
 * sits on it, ADR-030). */
export type TextRaster = SourceImage & { layout: TextLayout };

const cache = new ByteLru<string, TextRaster>(32 * MiB);
trackCache("text_rasters", cache);
onGpuLost(() => cache.clear());

/** How many times fonts arrived since the start: part of every raster's
 * key, so a title drawn before its font was here is drawn again in it. */
let arrivals = 0;
export const fontsArrived = () => {
  arrivals++;
  columns.clear();
};

// ---- vertical titles -----------------------------------------------------------

/** A letter of a column of 100-pixel type: its UTF-16 offsets, where it
 * starts down the column and how much of it it takes. */
interface ColumnLetter {
  start: number;
  end: number;
  at: number;
  size: number;
  up: boolean;
}

/** Hidden elements in the page: the text being measured, and the canvases a
 * column is drawn on. */
function hidden(css = ""): HTMLElement {
  const el = document.createElement("div");
  el.setAttribute("aria-hidden", "true");
  el.style.cssText = `position:fixed;left:0;top:0;width:1px;height:1px;overflow:hidden;visibility:hidden;pointer-events:none;${css}`;
  document.documentElement.append(el);
  return el;
}
let ruler: HTMLElement | undefined, easel: HTMLElement | undefined;

/** Whether a canvas here takes a font's forms for columns from its element:
 * a bracket is as tall as it is wide in one of the two. Firefox does not. */
let forms: boolean | undefined;
function columnForms(): boolean {
  if (forms !== undefined) return forms;
  const el = document.createElement("canvas"), g = el.getContext("2d")!;
  (easel ??= hidden()).append(el);
  const ink = (setting: string) => {
    el.style.fontFeatureSettings = setting;
    g.font = "1px serif";
    g.font = "100px sans-serif";
    const m = g.measureText("あ「");
    return m.actualBoundingBoxRight + m.actualBoundingBoxAscent;
  };
  forms = Math.abs(ink('"vert"') - ink("normal")) > 1;
  el.remove();
  return forms;
}

const columns = new Map<string, { letters: ColumnLetter[]; length: number }>();
/**
 * A line of vertical text as the browser lays it out (CSS `writing-mode:
 * vertical-rl`): a font has measures of its own for columns, and closes up
 * 」、 to a letter and a half, which a canvas neither draws nor tells. Kept by
 * font and text at 100 pixels, so a title that animates measures once.
 */
function column(font: string, text: string, upright: boolean) {
  const key = `${font}|${upright}|${text}`;
  const hit = columns.get(key);
  if (hit) return hit;
  ruler ??= hidden("white-space:pre;writing-mode:vertical-rl;letter-spacing:0;text-transform:none");
  ruler.style.font = font;
  const runs = columnRuns(text, upright);
  ruler.replaceChildren(
    ...runs.map((r) => {
      const span = document.createElement("span");
      span.style.textOrientation = r.up ? "upright" : "sideways";
      span.textContent = text.slice(r.start, r.end);
      return span;
    }),
  );
  const top = ruler.getBoundingClientRect().top;
  const range = document.createRange();
  const letters = runs.flatMap((r, i) => {
    const node = ruler!.childNodes[i].firstChild!;
    return graphemes(text.slice(r.start, r.end)).map((g): ColumnLetter => {
      range.setStart(node, g.start);
      range.setEnd(node, g.end);
      const b = range.getBoundingClientRect();
      return { start: r.start + g.start, end: r.start + g.end, at: b.top - top, size: b.height, up: r.up };
    });
  });
  const last = letters.at(-1);
  const out = { letters, length: last ? last.at + last.size : 0 };
  if (columns.size > 5000) columns.clear();
  columns.set(key, out);
  return out;
}

/** The marker sweep's warm yellow when the style names no accent. */
const MARKER = "#ffd84d";

/** One run of text to draw, left-aligned at x: a whole line (x its left
 * edge as the style aligns it) or a unit of a kinetic title (moved by its
 * state about its center). `spoken` marks the karaoke word. */
interface Piece {
  text: string;
  /** Which line it is on, and where it starts in the text. */
  line: number;
  start: number;
  style?: TextStyle;
  x: number;
  y: number;
  /** Its line's height (lines differ when runs are scaled). */
  h?: number;
  align: CanvasTextAlign;
  /** Unit pieces: the center it moves and scales about, and its state. */
  cx?: number;
  width: number;
  state?: UnitState;
  spoken?: boolean;
  /** Pieces no longer than a word: which word of the text, and which line. */
  at?: { word: number; line: number };
  /** Whole lines: where the karaoke word sits in it, to redraw it on top. */
  word?: { text: string; start: number; x: number };
}

/** A letter of a title that does not run straight across: its offsets in
 * its line, where it starts along that line and how far it reaches. */
interface Letter {
  start: number;
  end: number;
  x: number;
  w: number;
  /** In a column: whether it stands, or lies on its side. */
  up?: boolean;
}

/**
 * Rasterize a text clip for a canvas `width` x `height` render target.
 * Sizes in the style are pixels at a 1080-pixel-tall canvas. `word` is the
 * spoken word (karaoke), `kinetic` the per-unit animations playing now and
 * `move` the spoken word's pop, pill or brightening while it lasts.
 */
export function rasterizeText(clip: TextClip, width: number, height: number, word?: number, kinetic?: KineticFrame, move?: SpokenMove): TextRaster {
  // Casing can expand a character (for example sharp s to SS). Saved ranges
  // address original text; map their boundaries into the displayed text.
  const s: TextStyle = clip.style.case && clip.style.runs?.length ? { ...clip.style, runs: clip.style.runs.map(r => ({ ...r,
    start: casedText(clip.text.slice(0, r.start), clip.style.case).length,
    end: casedText(clip.text.slice(0, r.end), clip.style.case).length,
  })) } : clip.style;
  const kin = kinetic && (kinetic.in || kinetic.out || kinetic.loop) ? kinetic : undefined;
  const how = word === undefined ? undefined : highlightOf(s);
  const key = `text:${arrivals}:${height}:${width}:${clip.text}:${JSON.stringify(s)}${how ? `:w${word}${move ? `:${move.from ?? ""}/${move.t}` : ""}` : ""}${kin ? `:k${kineticKey(kin)}` : ""}`;
  const hit = cache.get(key);
  if (hit) return hit;

  const k = height / 1080;
  const size = s.size * k;
  const vertical = !!s.vertical, bend = vertical ? 0 : (s.bend ?? 0);
  // A canvas takes a font's own forms for columns (its brackets, small kana
  // and long vowel mark) from its element's style, while it is in the page.
  if (vertical) easel ??= hidden();
  const sheet = (w: number, h: number): OffscreenCanvas => {
    if (!vertical) return new OffscreenCanvas(w, h);
    const el = document.createElement("canvas");
    el.width = w;
    el.height = h;
    easel!.append(el);
    return el as unknown as OffscreenCanvas;
  };
  const canvas = sheet(2, 2);
  let ctx = canvas.getContext("2d")!;
  const font = textFont(s, size);
  ctx.font = font;
  ctx.letterSpacing = `${s.letterSpacing * k}px`;
  // How long a line may be: the share of the frame it runs along, and for a
  // bent one as long as it takes to be drawn that wide.
  const wrapWidth = (s.maxWidth * (vertical ? height : width)) / bentWidth(bend);
  const shownText = casedText(clip.text, s.case) || " ";
  const columnOf = (part: string, style: TextStyle) => column(textFont(style, 100), part, s.vertical === "upright");
  const measure = (text: string, start: number) => measureRuns(text, start, s, (part, style) => {
    if (vertical) {
      const col = columnOf(part, style);
      return (col.length * style.size * k) / 100 + col.letters.length * s.letterSpacing * k;
    }
    ctx.font = textFont(style, style.size * k);
    return ctx.measureText(part).width;
  });
  const lines = wrap(measure, shownText, wrapWidth);
  let cursor = 0;
  const starts = lines.map(line => { const at = shownText.indexOf(line, cursor); cursor = Math.max(cursor, at) + line.length; return Math.max(0, at); });
  // Lines that go on with a word the line before broke off.
  const joined = starts.map((at, i) => i > 0 && at > 0 && /\S/.test(shownText[at - 1]));
  // Each line is as tall as its tallest piece (After Effects' and
  // Photoshop's auto leading, ADR-124): a line of letters scaled down is
  // not spaced as if full size, nor are a big word's neighbors on other
  // lines. `lineH` is the tallest, for the editor's textarea.
  const lineHs = lines.map((l, i) => size * s.lineHeight * lineScale(l, starts[i], s));
  const lineH = Math.max(...lineHs);
  const blockH = lineHs.reduce((a, b) => a + b, 0);
  const tops = lineHs.map((_, i) => lineHs.slice(0, i).reduce((a, b) => a + b, 0));
  // Lines are as wide as their letters: the spacing the canvas adds after
  // the last one is left out, so tracked titles center on their letters.
  const ls = s.letterSpacing * k;
  const letters = (text: string, start: number) => letterWidth(measure(text, start), ls, text);
  const textW = Math.max(1, ...lines.map((l, i) => letters(l, starts[i])));
  ctx.font = font;
  const reach = lookReach(s, k);
  // Moving units need room to rise, pop and slide without being cut off;
  // a settled title keeps the tight raster the editor and snapping measure.
  // A sweep's marker reaches a little past the letters, at rest too.
  const moving = !!kin && isMoving(kin);
  // A popped word and a pill reach past the letters too, all the while the
  // caption is up, so the raster's size holds from word to word.
  const pill = pillShape(s);
  const lit = how === "pop" ? textW * 0.07 + (size + reach.total) * 0.14 : how === "pill" ? pill.padding * k + size * 0.1 : 0;
  const pad = Math.ceil(reach.total + 2) + Math.ceil(lit) + (moving && finestUnit(kin!) ? Math.ceil(size * KINETIC_PAD) : 0) + (hasSweep(clip, ANIMATIONS) ? Math.ceil(size * SWEEP_PAD) : 0);
  // The straight layout's size; the raster's own is set below when the
  // title does not run straight across.
  const flowW = Math.ceil(textW + pad * 2), flowH = Math.ceil(blockH + pad * 2);
  let w = vertical ? flowH : flowW, h = vertical ? flowW : flowH;
  // "middle" puts the em box's center on the line's center; CSS puts the
  // center of the font's ascent plus descent there instead.
  const font0 = ctx.measureText("");
  const capitals = ctx.measureText("H").actualBoundingBoxAscent, space = ctx.measureText(" ").width;
  ctx.textBaseline = "middle";
  const aboveMiddle = font0.fontBoundingBoxAscent - ctx.measureText("").fontBoundingBoxAscent;
  // A column's letters are drawn where CSS puts them.
  const baselineShift = vertical ? 0 : aboveMiddle - (font0.fontBoundingBoxAscent - font0.fontBoundingBoxDescent) / 2;

  // Each line's left edge and width, whichever way it is aligned; lines
  // are drawn from their left edge, so the canvas never aligns the
  // trailing spacing.
  const geo = lines.map((line, i) => {
    const lw = letters(line, starts[i]);
    return { line, y: pad + tops[i] + lineHs[i] / 2, h: lineHs[i], lw, left: lineStart(s.align, lw, flowW, pad) };
  });

  // The arc of a bent title, and where the raster's corner sits on it.
  const arc = bend ? arcOf(bend, geo.map((g) => {
    const scale = g.h / (size * s.lineHeight), base = g.y + aboveMiddle * scale;
    return { left: g.left, width: g.lw, top: base - capitals * scale, base };
  }), flowW / 2, s.align, space) : undefined;
  let originX = 0, originY = 0;
  if (arc) {
    const around = geo.flatMap((g, i) => {
      const tall = Math.max(g.h, (g.h / s.lineHeight) * 1.3);
      return outline(g.left, g.y - tall / 2, g.lw, tall, 0).map(([x, y]) => arc.at(x, y, i));
    });
    originX = Math.min(...around.map((q) => q.x)) - pad;
    originY = Math.min(...around.map((q) => q.y)) - pad;
    w = Math.ceil(Math.max(...around.map((q) => q.x)) - originX + pad);
    h = Math.ceil(Math.max(...around.map((q) => q.y)) - originY + pad);
  }

  canvas.width = w;
  canvas.height = h;
  // Resizing a canvas resets its state.
  const ready = () => {
    ctx.font = font;
    ctx.letterSpacing = `${s.letterSpacing * k}px`;
    ctx.textBaseline = vertical ? "alphabetic" : "middle";
    ctx.lineJoin = "round";
    // A column is a line turned a quarter clockwise: along it is down the
    // raster, and the next line is to its left.
    if (vertical) ctx.setTransform(0, 1, -1, 0, w, 0);
    else if (arc) ctx.setTransform(1, 0, 0, 1, -originX, -originY);
  };
  ready();

  // Titles that do not run straight across are drawn letter by letter, each
  // where the whole line puts it, so kerning is kept.
  const placed: Letter[][] | undefined = vertical
    ? geo.map((g, i) => {
        let x = 0;
        return runSegments(g.line, starts[i], s).flatMap((r) => {
          const col = columnOf(r.text, r.style), scale = (r.style.size * k) / 100, from = r.start - starts[i], x0 = x;
          x += col.length * scale + col.letters.length * ls;
          return col.letters.map((c, j) => ({ start: from + c.start, end: from + c.end, x: x0 + c.at * scale + j * ls, w: c.size * scale, up: c.up }));
        });
      })
    : arc && geo.map((g, i) => graphemes(g.line).map((c) => {
        const own = measure(c.text, starts[i] + c.start);
        return { start: c.start, end: c.end, x: measure(g.line.slice(0, c.end), starts[i]) - own, w: own - ls };
      }));
  /** Where a stretch of line `i` starts, and how far its letters reach. */
  const span = (i: number, from: number, to: number) => {
    const g = geo[i], own = placed?.[i].filter((c) => c.start >= from && c.end <= to);
    if (!own?.length) return { x: g.left + measure(g.line.slice(0, from), starts[i]), width: letters(g.line.slice(from, to), starts[i] + from) };
    const last = own[own.length - 1];
    return { x: g.left + own[0].x, width: last.x + last.w - own[0].x };
  };
  /** Where a point of line `i` is drawn, and which way it turns there. */
  const spot = (x: number, y: number, i: number) => arc?.at(x, y, i) ?? { x, y, turn: 0 };
  /** A box of the straight layout, along the arc of its line on a bent title. */
  const box = (x: number, y: number, bw: number, bh: number, r: number, i: number) => {
    const path = new Path2D();
    if (!arc) path.roundRect(x, y, bw, bh, r);
    else {
      for (const [px, py] of outline(x, y, bw, bh, r)) {
        const q = arc.at(px, py, i);
        path.lineTo(q.x, q.y);
      }
      path.closePath();
    }
    return path;
  };
  // Lines beside a column of Japanese or Korean go on its right (CSS
  // text-underline-position for them), where a reader looks for them.
  const beside = vertical && /[\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Hangul}]/u.test(shownText);
  /** The top of a line `t` thick, `below` ems under the middle at `y`. */
  const under = (y: number, below: number, t: number) => (beside ? y - size * below - t : y + size * below);

  const unit = kin && finestUnit(kin);
  // A word that pops, dims or has a pill is a piece of its own.
  const fine = how && how !== "color" && unit !== "letter" ? "word" : unit || (s.runs?.length && how ? "word" : undefined);
  let pieces: Piece[];
  let caretAt: { x: number; y: number; line: number } | undefined;
  if (fine) {
    const laid = layoutAtoms(lines, fine, joined);
    const states = kin ? unitStates(laid.atoms, laid, kin, ANIMATIONS) : laid.atoms.map(() => undefined);
    pieces = laid.atoms.map((a, i) => {
      const g = geo[a.line];
      const { x: ax, width: aw } = span(a.line, a.start, a.end);
      return { line: a.line, start: starts[a.line] + a.start, text: g.line.slice(a.start, a.end), x: ax, y: g.y, h: g.h, align: "left", cx: ax + aw / 2, width: aw, state: states[i], spoken: !!how && how !== "pill" && !!s.highlight && a.word === word, at: a };
    });
    const shown = kin && caretAfter(kin, laid.letters, ANIMATIONS);
    if (shown !== undefined) {
      const last = laid.atoms.filter((a) => a.letter < shown).at(-1);
      const p = last && pieces[laid.atoms.indexOf(last)];
      caretAt = p ? { x: p.x + p.width + size * 0.04, y: p.y, line: p.line } : { x: geo[0].left, y: geo[0].y, line: 0 };
    }
  } else {
    let firstWord = 0; // index of each line's first word in the whole text
    pieces = geo.map((g, i) => {
      const lineWords = [...g.line.matchAll(/\S+/g)];
      if (joined[i]) firstWord--;
      const j = how ? word! - firstWord : -1;
      firstWord += lineWords.length;
      const m = j >= 0 && j < lineWords.length ? lineWords[j] : undefined;
      return { line: i, start: starts[i], text: g.line, x: g.left, y: g.y, h: g.h, align: "left", width: g.lw, ...(m ? { word: { text: m[0], start: starts[i] + m.index, x: span(i, m.index, m.index + m[0].length).x } } : {}) };
    });
  }

  if (s.runs?.length) {
    pieces = pieces.flatMap(p => {
      let left = p.align === "left" ? p.x : p.align === "right" ? p.x - p.width : p.x - p.width / 2;
      return runSegments(p.text, p.start, s).map(r => {
        const width = measure(r.text, r.start), from = r.start - starts[p.line];
        if (placed) left = span(p.line, from, from + r.text.length).x;
        const piece = { ...p, text: r.text, start: r.start, style: r.style, x: left, width, align: "left" as const, word: undefined };
        left += width;
        return piece;
      });
    });
    // Mixed sizes share a baseline (ADR-099): each piece is drawn centered
    // on its line, so a bigger one would hang below its neighbors; the
    // line takes its tallest piece's baseline instead.
    // In a column they share its middle, as CSS centers them.
    const above = (st: TextStyle) => {
      if (vertical) return 0;
      ctx.font = textFont(st, st.size * k);
      ctx.textBaseline = "alphabetic";
      const a = ctx.measureText("").fontBoundingBoxAscent;
      ctx.textBaseline = "middle";
      return a - ctx.measureText("").fontBoundingBoxAscent;
    };
    const dy = baselineShifts(pieces.map((p) => ({ y: p.y, above: above(p.style ?? s) })));
    pieces = pieces.map((p, i) => (dy[i] ? { ...p, y: p.y + dy[i] } : p));
  }
  const boxed = new Map<number, WordBox>();
  if (how === "pop" || how === "pill")
    for (const p of pieces) {
      if (!p.at) continue;
      const half = ((p.style ?? s).size * k) / 2, b = boxed.get(p.at.word);
      const right = p.x + letters(p.text, p.start);
      boxed.set(p.at.word, { left: Math.min(p.x, b?.left ?? Infinity), right: Math.max(right, b?.right ?? 0), top: Math.min(p.y - half, b?.top ?? Infinity), bottom: Math.max(p.y + half, b?.bottom ?? 0), line: p.at.line });
    }
  ctx.font = font;

  // The box arrives and leaves with the units: its opacity follows the
  // most visible one, so a boxed title whose letters fade in does not
  // show an empty box first (the ad drive's first frame did).
  const bgPad = reach.box;
  const shown = pieces.some((p) => p.state) ? Math.min(1, Math.max(0, ...pieces.map((p) => p.state?.opacity ?? 1))) : 1;
  if (s.background) {
    const r = s.background.radius * k;
    ctx.save();
    ctx.globalAlpha = shown;
    ctx.fillStyle = s.background.color;
    const long = arc ? geo[arc.longest] : { left: pad, lw: textW };
    ctx.fill(box(long.left - bgPad, pad - bgPad, long.lw + bgPad * 2, blockH + bgPad * 2, r, arc?.longest ?? 0));
    ctx.restore();
  }

  const sweep = kin && sweepAt(kin, ANIMATIONS);
  const shares = (amount: number) => lineSweeps(geo.map((g) => g.lw), amount);
  if (sweep?.marker) {
    const fractions = shares(sweep.marker);
    // A highlighter pass behind the words, left to right, line by line.
    ctx.fillStyle = s.accent ?? MARKER;
    const px = size * 0.18;
    geo.forEach((g, i) => {
      if (fractions[i] <= 0) return;
      ctx.fill(box(g.left - px, g.y - size * 0.42, (g.lw + px * 2) * fractions[i], size * 0.86, size * 0.12, i));
    });
  }

  const pilled = how === "pill" && pillAt(boxed, pill.padding * k, word!, move);
  // On its way between lines it follows the nearer one.
  const middle = pilled ? (pilled.top + pilled.bottom) / 2 : 0;
  const nearest = geo.reduce((best, g, i) => (Math.abs(g.y - middle) < Math.abs(geo[best].y - middle) ? i : best), 0);
  const pillPath = pilled ? box(pilled.left, pilled.top, pilled.right - pilled.left, pilled.bottom - pilled.top, pill.radius * k, nearest) : undefined;
  if (pilled) {
    ctx.save();
    ctx.globalAlpha = shown;
    ctx.fillStyle = s.highlight!;
    ctx.fill(pillPath!);
    ctx.restore();
  }

  // The gradient runs across the whole text block, in raster pixels; a unit
  // drawn moved maps its ends into its own coordinates, so the colors stay
  // put while the letters travel through them.
  // A run's own gradient runs across its own letters (ADR-099).
  const boxes = s.runs?.length ? runBoxes(s.runs, pieces, lineH, ls) : undefined;
  /** A box of the straight layout as it covers the raster. */
  const covers = (b: { left: number; top: number; right: number; bottom: number }) => {
    if (vertical) return { left: w - b.bottom, right: w - b.top, top: b.left, bottom: b.right };
    if (!arc) return b;
    const at = outline(b.left, b.top, b.right - b.left, b.bottom - b.top, 0).map(([x, y]) => arc.at(x, y, geo.reduce((best, g, i) => (Math.abs(g.y - y) < Math.abs(geo[best].y - y) ? i : best), 0)));
    const xs = at.map((q) => q.x - originX), ys = at.map((q) => q.y - originY);
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  };
  const [blockW, blockTall] = arc ? [w - pad * 2, h - pad * 2] : vertical ? [blockH, textW] : [textW, blockH];
  /** The letters' color on the pill, while drawing those. */
  let ink: string | undefined;
  const fillStyle = (p: Piece): string | CanvasGradient => {
    if (ink) return ink;
    const style = p.style ?? s;
    if (p.spoken && !s.runs?.some(r => r.start <= p.start && r.end > p.start && (r.color || r.gradient))) return s.highlight!;
    const gradient = style.gradient;
    const run = boxes && s.runs!.find((r) => r.start <= p.start && p.start < r.end);
    const own = run?.gradient ? boxes!.get(run) : undefined, b = own && covers(own);
    const grad = gradient && (b ? gradientLine((b.left + b.right) / 2, (b.top + b.bottom) / 2, b.right - b.left, b.bottom - b.top, gradient.angle) : gradientLine(w / 2, h / 2, blockW, blockTall, gradient.angle));
    if (!grad || !gradient) return style.color;
    const m = ctx.getTransform().invertSelf();
    const from = m.transformPoint({ x: grad[0], y: grad[1] }), to = m.transformPoint({ x: grad[2], y: grad[3] });
    const g = ctx.createLinearGradient(from.x, from.y, to.x, to.y);
    g.addColorStop(0, gradient.from);
    g.addColorStop(1, gradient.to);
    return g;
  };

  /**
   * Draw a piece's letters: as one run when the title runs straight across,
   * else each at its own place in the column or on the arc. `paint` is asked
   * at every turn, since a gradient stays put while the letters turn.
   */
  const put = (p: Piece, op: "fillText" | "strokeText", paint?: (p: Piece) => string | CanvasGradient) => {
    if (!placed) {
      if (paint) ctx.fillStyle = paint(p);
      ctx[op](p.text, p.x, p.y);
      return;
    }
    const g = geo[p.line], from = p.start - starts[p.line], to = from + p.text.length;
    const own = placed[p.line].filter((c) => c.start >= from && c.end <= to);
    const type = textFont(p.style ?? s, (p.style?.size ?? s.size) * k), em = (p.style?.size ?? s.size) * k;
    for (let i = 0; i < own.length; i++) {
      const c = own[i];
      // A word on its side is drawn whole, as the font shapes it.
      if (vertical && !c.up) while (own[i + 1] && !own[i + 1].up) i++;
      let text = g.line.slice(c.start, own[i].end);
      if (!text.trim()) continue;
      ctx.save();
      ctx.textAlign = "left";
      let x = -c.w / 2, y = 0;
      if (arc) {
        const q = arc.at(g.left + c.x + c.w / 2, p.y, p.line);
        ctx.translate(q.x, q.y);
        ctx.rotate(q.turn);
      } else {
        (ctx.canvas as unknown as HTMLCanvasElement).style.fontFeatureSettings = c.up ? '"vert"' : "normal";
        // restore() brings back a font looked up under the style before, and
        // setting the same one again does nothing: another one first.
        ctx.font = "1px serif";
        ctx.font = type;
        const form = c.up && !columnForms() ? columnForm(text) : undefined;
        if (form) text = form.text;
        const m = ctx.measureText(text), ascent = m.fontBoundingBoxAscent, descent = m.fontBoundingBoxDescent;
        if (form?.as === "lie") {
          x = g.left + c.x + (c.w - m.width + ls) / 2;
          y = p.y + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
        } else if (c.up) {
          ctx.translate(g.left + c.x + c.w / 2, p.y);
          ctx.rotate(-Math.PI / 2);
          x = (ls - m.width) / 2;
          // Where the baseline falls in the letter's share of the column: the
          // font's own place for it in a full em (0.88 down in the fonts of
          // Japanese, Chinese and Korean), its ascent in a font without
          // measures for columns; else the letter's ink is centered.
          const near = (v: number) => Math.abs(c.w - v) < em * 0.02 + 1;
          y = near(em) ? em * 0.88 - c.w / 2 : near(ascent + descent) ? (ascent - descent) / 2 : (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
          // A mark is drawn after a letter of its writing, which the spacing
          // keeps far outside the raster.
          if (form?.as === "small") { x += em * 0.1; y -= em * 0.1; }
          const other = form ? "" : neighbor(g.line, c.start), far = 20000;
          if (other) {
            ctx.letterSpacing = `${far}px`;
            const before = ctx.measureText(other).width;
            text = other + text;
            const both = ctx.measureText(text), above = both.actualBoundingBoxAscent - em * 0.88;
            x = (before + far - both.width) / 2 - before;
            // ponytail: some fonts (Microsoft YaHei) keep another place for
            // their marks, which a canvas cannot read: up to a third of an em
            // off CSS, so at least they stay clear of the letter before. Read
            // the font's vmtx table if that is not enough.
            if (near(em) && above > em * 0.03) y += above + em * 0.05;
          }
        } else {
          x = g.left + c.x;
          y = p.y + (ascent - descent) / 2;
        }
      }
      if (paint) ctx.fillStyle = paint(p);
      ctx[op](text, x, y);
      ctx.restore();
    }
  };

  let some = pieces;
  /** Draw every piece of `some` once, in the given pass, each with its own move. */
  const each = (draw: (p: Piece) => void) => {
    for (const p of some) {
      ctx.font = textFont(p.style ?? s, (p.style?.size ?? s.size) * k);
      const st = p.state;
      if (st && st.opacity <= 0.002) continue;
      const pop = how === "pop" && p.at ? popAt(boxed, p.at.word, word!, move) : 1;
      if (!st && pop === 1) {
        ctx.textAlign = p.align;
        draw(p);
        continue;
      }
      ctx.save();
      if (pop !== 1) {
        const b = boxed.get(p.at!.word)!, { x, y } = spot((b.left + b.right) / 2, (b.top + b.bottom) / 2, b.line);
        ctx.translate(x, y);
        ctx.scale(pop, pop);
        ctx.translate(-x, -y);
      }
      if (!st) {
        ctx.textAlign = p.align;
        draw(p);
        ctx.restore();
        continue;
      }
      ctx.globalAlpha = Math.min(1, st.opacity);
      if (st.blur > 0.05) ctx.filter = `blur(${(st.blur * k).toFixed(2)}px)`;
      // On an arc a letter moves the way it stands: it rises outward.
      const q = spot(p.cx!, p.y, p.line);
      const [dx, dy] = vertical ? [st.y, -st.x] : [st.x * Math.cos(q.turn) - st.y * Math.sin(q.turn), st.x * Math.sin(q.turn) + st.y * Math.cos(q.turn)];
      ctx.translate(q.x + dx * size, q.y + dy * size);
      if (st.rotation) ctx.rotate((st.rotation * Math.PI) / 180);
      if (st.scale !== 1) ctx.scale(st.scale, st.scale);
      ctx.translate(-q.x, -q.y);
      ctx.textAlign = "left";
      draw(p);
      ctx.restore();
    }
  };
  const shadowOn = () => {
    ctx.shadowColor = s.shadow!.color;
    ctx.shadowBlur = s.shadow!.blur * k;
    ctx.shadowOffsetX = s.shadow!.x * k;
    ctx.shadowOffsetY = s.shadow!.y * k;
  };
  const shadowOff = () => {
    ctx.shadowColor = "transparent";
    ctx.shadowBlur = 0;
    ctx.shadowOffsetX = ctx.shadowOffsetY = 0;
  };
  /**
   * One pass over the pieces, casting `shadow` when it has one, `times`
   * over. Letters drawn one at a time would each cast it on the letter
   * before: they go on a sheet of their own, which casts it once.
   */
  const pass = (shadow: (() => void) | false | undefined, draw: (p: Piece) => void, times = 1) => {
    if (!shadow || !placed) {
      return each((p) => {
        if (shadow) shadow();
        for (let i = 0; i < times; i++) draw(p);
        shadowOff();
      });
    }
    const main = ctx, layer = sheet(w, h);
    ctx = layer.getContext("2d")!;
    ready();
    each(draw);
    ctx = main;
    ctx.save();
    ctx.resetTransform();
    shadow();
    for (let i = 0; i < times; i++) ctx.drawImage(layer, 0, 0);
    ctx.restore();
  };
  // The drop shadow goes under the outermost part drawn: the second
  // outline, else the outline, else the fill.
  const outer = reach.stroke2 ? "stroke2" : reach.stroke ? "stroke" : "fill";

  /** The outlines and glow of `some`, bottom up. */
  const behind = () => {
    if (s.glow && reach.glow) {
      const n = Math.max(1, Math.min(3, Math.round(s.glow.strength ?? 1)));
      const glow = () => {
        ctx.shadowColor = s.glow!.color;
        ctx.shadowBlur = reach.glow;
      };
      pass(glow, (p) => {
        ctx.fillStyle = s.glow!.color;
        ctx.strokeStyle = s.glow!.color;
        // The glow surrounds the outlines too.
        const around = (reach.stroke + reach.stroke2) * 2;
        ctx.lineWidth = around;
        put(p, "fillText");
        if (around > 0) put(p, "strokeText");
      }, n);
    }
    if (reach.stroke2) {
      pass(s.shadow && outer === "stroke2" && shadowOn, (p) => {
        ctx.lineWidth = stroke2Width(reach.stroke, reach.stroke2);
        ctx.strokeStyle = s.stroke2!.color;
        put(p, "strokeText");
      });
    }
    if (reach.stroke) {
      pass(s.shadow && outer === "stroke" && shadowOn, (p) => {
        ctx.lineWidth = reach.stroke * 2;
        ctx.strokeStyle = s.stroke!.color;
        put(p, "strokeText");
      });
    }
  };
  const fill = () =>
    pass(s.shadow && outer === "fill" && shadowOn, (p) => {
      put(p, "fillText", fillStyle);
      shadowOff();
      if ((p.style ?? s).underline) {
        const left = p.state ? p.x : p.align === "left" ? p.x : p.align === "right" ? p.x - p.width : p.x - p.width / 2;
        const t = Math.max(1, size * 0.06);
        if (placed) ctx.fillStyle = fillStyle(p);
        if (arc) ctx.fill(box(left, p.y + size * 0.42, p.width, t, 0, p.line));
        else ctx.fillRect(left, under(p.y, 0.42, t), p.width, t);
      }
      // The spoken word, over the line in the highlight color.
      if (p.word) {
        ctx.textAlign = "left";
        ctx.fillStyle = s.highlight!;
        put({ ...p, ...p.word }, "fillText");
      }
    });
  if (how === "dim") {
    // Each opacity's words are drawn whole and then laid down see-through,
    // so an outline or shadow never shows through its letters.
    const faint = new Map<number, Piece[]>();
    for (const p of pieces) {
      const a = p.at ? dimAt(p.at.word, word!, move) : 1;
      faint.set(a, [...(faint.get(a) ?? []), p]);
    }
    const main = ctx;
    for (const [alpha, group] of faint) {
      const layer = sheet(w, h);
      ctx = layer.getContext("2d")!;
      ready();
      some = group;
      behind();
      fill();
      main.save();
      main.resetTransform();
      main.globalAlpha = alpha;
      main.drawImage(layer, 0, 0);
      main.restore();
    }
    ctx = main;
  } else {
    behind();
    if (pillPath) {
      // Letters under the pill take its ink, the rest keep their color, so
      // a word it is still crossing reads on both sides of its edge.
      const rest = new Path2D();
      rest.rect(originX, originY, vertical ? h : w, vertical ? w : h);
      rest.addPath(pillPath);
      ctx.save();
      ctx.clip(rest, "evenodd");
      fill();
      ctx.restore();
      ctx.save();
      ctx.clip(pillPath);
      ink = pillInk(s);
      fill();
      ctx.restore();
    } else fill();
  }

  if (sweep?.underline) {
    const fractions = shares(sweep.underline);
    ctx.fillStyle = s.accent ?? s.color;
    const t = Math.max(2, size * 0.08);
    geo.forEach((g, i) => {
      if (fractions[i] <= 0) return;
      ctx.fill(box(g.left, under(g.y, 0.52, t), g.lw * fractions[i], t, t / 2, i));
    });
  }
  if (caretAt) {
    ctx.fillStyle = s.color;
    const wide = Math.max(2, size * 0.07);
    if (arc) ctx.fill(box(caretAt.x, caretAt.y - size * 0.45, wide, size * 0.9, 0, caretAt.line));
    else ctx.fillRect(caretAt.x, caretAt.y - size * 0.45, wide, size * 0.9);
  }
  easel?.replaceChildren();

  const layout = { width: w, height: h, pad, textWidth: textW, wrapWidth, size, lineHeight: lineH, letterSpacing: s.letterSpacing * k, baselineShift, lines, vertical };
  // A kinetic frame, a spoken word on its way, or a title whose size,
  // spacing or color is keyed
  // (ADR-071), is drawn once: unkeyed, the compositor uploads it into a
  // scratch texture instead of keeping one per frame of the animation.
  const out: TextRaster = { image: canvas, width: w, height: h, rotation: 0, native: true, ...(moving || move || styleKeyed(clip) ? {} : { key }), layout };
  cache.set(key, out, w * h * 4);
  return out;
}

const inks = new WeakMap<TextRaster, Ink>();
/** What a title covers: its letters with their outlines and box, not the
 * soft light or shadow around them, nor the empty rest of its lines. */
function textInk(clip: TextClip, width: number, height: number): Ink {
  const { shadow: _s, glow: _g, ...style } = clip.style;
  const r = rasterizeText({ ...clip, style }, width, height);
  const hit = inks.get(r);
  if (hit) return hit;
  const { data } = (r.image as OffscreenCanvas).getContext("2d")!.getImageData(0, 0, r.width, r.height);
  const ink: Ink = { width: r.width, height: r.height, left: r.width, top: r.height, right: 0, bottom: 0, covered: new Uint8Array(r.width * r.height) };
  for (let i = 0, y = 0; y < r.height; y++)
    for (let x = 0; x < r.width; x++, i++) {
      if (data[i * 4 + 3] < 64) continue;
      ink.covered[i] = 1;
      ink.left = Math.min(ink.left, x);
      ink.right = Math.max(ink.right, x + 1);
      ink.top = Math.min(ink.top, y);
      ink.bottom = y + 1;
    }
  inks.set(r, ink);
  return ink;
}

// Align and snap measure text by the same raster the compositor draws, and
// check_project judges titles by its letters.
setTextMeasure(rasterizeText, textInk);
