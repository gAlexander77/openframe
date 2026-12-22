import { ByteLru } from "../lib/memory";
import { MiB, trackCache } from "./memory";
import { baselineShifts, lineScale, measureRuns, runBoxes, runSegments } from "../lib/textRuns";
// Text clips rasterized with Canvas2D at render resolution, then drawn by
// the compositor as a "native" source (already canvas-scale pixels). The
// raster is cached by content: transform animation moves the quad, so only
// a text or style change, or a new render size, re-rasterizes. A title
// whose letters, words or lines animate (lib/kinetic.ts) rasterizes each
// frame of that animation, every unit drawn at its own place, scale and
// opacity; preview and export plan the same frame, so they agree.

import { setTextMeasure } from "../lib/align";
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

/** Break text into lines that fit `maxWidth`, keeping explicit newlines. */
function wrap(measure: (text: string, start: number) => number, text: string, maxWidth: number): string[] {
  let offset = 0;
  const lines: string[] = [];
  for (const para of text.split("\n")) {
    const words = para.split(/(\s+)/);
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

/** How many times fonts arrived since the start: part of every raster's
 * key, so a title drawn before its font was here is drawn again in it. */
let arrivals = 0;
export const fontsArrived = () => void arrivals++;

/** The marker sweep's warm yellow when the style names no accent. */
const MARKER = "#ffd84d";

/** One run of text to draw, left-aligned at x: a whole line (x its left
 * edge as the style aligns it) or a unit of a kinetic title (moved by its
 * state about its center). `spoken` marks the karaoke word. */
interface Piece {
  text: string;
  start?: number;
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
  word?: { text: string; x: number };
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
  const canvas = new OffscreenCanvas(2, 2);
  let ctx = canvas.getContext("2d")!;
  const font = textFont(s, size);
  ctx.font = font;
  ctx.letterSpacing = `${s.letterSpacing * k}px`;
  const wrapWidth = s.maxWidth * width;
  const shownText = casedText(clip.text, s.case) || " ";
  const measure = (text: string, start: number) => measureRuns(text, start, s, (part, style) => {
    ctx.font = textFont(style, style.size * k);
    return ctx.measureText(part).width;
  });
  const lines = wrap(measure, shownText, wrapWidth);
  let cursor = 0;
  const starts = lines.map(line => { const at = shownText.indexOf(line, cursor); cursor = Math.max(cursor, at) + line.length; return Math.max(0, at); });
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
  const w = Math.ceil(textW + pad * 2);
  const h = Math.ceil(blockH + pad * 2);
  // "middle" puts the em box's center on the line's center; CSS puts the
  // center of the font's ascent plus descent there instead.
  const font0 = ctx.measureText("");
  ctx.textBaseline = "middle";
  const aboveMiddle = font0.fontBoundingBoxAscent - ctx.measureText("").fontBoundingBoxAscent;
  const baselineShift = aboveMiddle - (font0.fontBoundingBoxAscent - font0.fontBoundingBoxDescent) / 2;
  canvas.width = w;
  canvas.height = h;
  // Resizing a canvas resets its state.
  const ready = () => {
    ctx.font = font;
    ctx.letterSpacing = `${s.letterSpacing * k}px`;
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
  };
  ready();

  // Each line's left edge and width, whichever way it is aligned; lines
  // are drawn from their left edge, so the canvas never aligns the
  // trailing spacing.
  const geo = lines.map((line, i) => {
    const lw = letters(line, starts[i]);
    return { line, y: pad + tops[i] + lineHs[i] / 2, h: lineHs[i], lw, left: lineStart(s.align, lw, w, pad) };
  });

  const unit = kin && finestUnit(kin);
  // A word that pops, dims or has a pill is a piece of its own.
  const fine = how && how !== "color" && unit !== "letter" ? "word" : unit || (s.runs?.length && how ? "word" : undefined);
  let pieces: Piece[];
  let caretAt: { x: number; y: number } | undefined;
  if (fine) {
    const laid = layoutAtoms(lines, fine);
    const states = kin ? unitStates(laid.atoms, laid, kin, ANIMATIONS) : laid.atoms.map(() => undefined);
    pieces = laid.atoms.map((a, i) => {
      const g = geo[a.line];
      const ax = g.left + measure(g.line.slice(0, a.start), starts[a.line]);
      const aw = letters(g.line.slice(a.start, a.end), starts[a.line] + a.start);
      return { start: starts[a.line] + a.start, text: g.line.slice(a.start, a.end), x: ax, y: g.y, h: g.h, align: "left", cx: ax + aw / 2, width: aw, state: states[i], spoken: !!how && how !== "pill" && !!s.highlight && a.word === word, at: a };
    });
    const shown = kin && caretAfter(kin, laid.letters, ANIMATIONS);
    if (shown !== undefined) {
      const last = laid.atoms.filter((a) => a.letter < shown).at(-1);
      const p = last && pieces[laid.atoms.indexOf(last)];
      caretAt = p ? { x: p.x + p.width + size * 0.04, y: p.y } : { x: geo[0].left, y: geo[0].y };
    }
  } else {
    let firstWord = 0; // index of each line's first word in the whole text
    pieces = geo.map((g, i) => {
      const lineWords = [...g.line.matchAll(/\S+/g)];
      const j = how ? word! - firstWord : -1;
      firstWord += lineWords.length;
      const m = j >= 0 && j < lineWords.length ? lineWords[j] : undefined;
      return { start: starts[i], text: g.line, x: g.left, y: g.y, h: g.h, align: "left", width: g.lw, ...(m ? { word: { text: m[0], x: g.left + measure(g.line.slice(0, m.index), starts[i]) } } : {}) };
    });
  }

  if (s.runs?.length) {
    pieces = pieces.flatMap(p => {
      let left = p.align === "left" ? p.x : p.align === "right" ? p.x - p.width : p.x - p.width / 2;
      return runSegments(p.text, p.start ?? 0, s).map(r => {
        const width = measure(r.text, r.start);
        const piece = { ...p, text: r.text, start: r.start, style: r.style, x: left, width, align: "left" as const, word: undefined };
        left += width;
        return piece;
      });
    });
    // Mixed sizes share a baseline (ADR-099): each piece is drawn centered
    // on its line, so a bigger one would hang below its neighbors; the
    // line takes its tallest piece's baseline instead.
    const above = (st: TextStyle) => {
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
      const right = p.x + letters(p.text, p.start ?? 0);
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
    ctx.beginPath();
    ctx.roundRect(pad - bgPad, pad - bgPad, textW + bgPad * 2, blockH + bgPad * 2, r);
    ctx.fill();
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
      ctx.beginPath();
      ctx.roundRect(g.left - px, g.y - size * 0.42, (g.lw + px * 2) * fractions[i], size * 0.86, size * 0.12);
      ctx.fill();
    });
  }

  const pilled = how === "pill" && pillAt(boxed, pill.padding * k, word!, move);
  const pillPath = pilled ? new Path2D() : undefined;
  if (pilled) {
    pillPath!.roundRect(pilled.left, pilled.top, pilled.right - pilled.left, pilled.bottom - pilled.top, pill.radius * k);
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
  /** The letters' color on the pill, while drawing those. */
  let ink: string | undefined;
  const fillStyle = (p: Piece): string | CanvasGradient => {
    if (ink) return ink;
    const style = p.style ?? s;
    if (p.spoken && !s.runs?.some(r => r.start <= (p.start ?? 0) && r.end > (p.start ?? 0) && (r.color || r.gradient))) return s.highlight!;
    const gradient = style.gradient;
    const run = boxes && s.runs!.find((r) => r.start <= (p.start ?? 0) && (p.start ?? 0) < r.end);
    const box = run?.gradient ? boxes!.get(run) : undefined;
    const grad = gradient && (box ? gradientLine((box.left + box.right) / 2, (box.top + box.bottom) / 2, box.right - box.left, box.bottom - box.top, gradient.angle) : gradientLine(w / 2, h / 2, textW, blockH, gradient.angle));
    if (!grad || !gradient) return style.color;
    const m = ctx.getTransform().invertSelf();
    const a = m.transformPoint({ x: grad[0], y: grad[1] }), b = m.transformPoint({ x: grad[2], y: grad[3] });
    const g = ctx.createLinearGradient(a.x, a.y, b.x, b.y);
    g.addColorStop(0, gradient.from);
    g.addColorStop(1, gradient.to);
    return g;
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
        const b = boxed.get(p.at!.word)!, x = (b.left + b.right) / 2, y = (b.top + b.bottom) / 2;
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
      ctx.translate(p.cx! + st.x * size, p.y + st.y * size);
      if (st.rotation) ctx.rotate((st.rotation * Math.PI) / 180);
      if (st.scale !== 1) ctx.scale(st.scale, st.scale);
      ctx.translate(-p.cx!, -p.y);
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
  // The drop shadow goes under the outermost part drawn: the second
  // outline, else the outline, else the fill.
  const outer = reach.stroke2 ? "stroke2" : reach.stroke ? "stroke" : "fill";

  /** The outlines and glow of `some`, bottom up. */
  const under = () => {
    if (s.glow && reach.glow) {
      const n = Math.max(1, Math.min(3, Math.round(s.glow.strength ?? 1)));
      each((p) => {
        ctx.shadowColor = s.glow!.color;
        ctx.shadowBlur = reach.glow;
        ctx.fillStyle = s.glow!.color;
        ctx.strokeStyle = s.glow!.color;
        // The glow surrounds the outlines too.
        const outline = (reach.stroke + reach.stroke2) * 2;
        ctx.lineWidth = outline;
        for (let i = 0; i < n; i++) {
          ctx.fillText(p.text, p.x, p.y);
          if (outline > 0) ctx.strokeText(p.text, p.x, p.y);
        }
        shadowOff();
      });
    }
    if (reach.stroke2) {
      each((p) => {
        if (s.shadow && outer === "stroke2") shadowOn();
        ctx.lineWidth = stroke2Width(reach.stroke, reach.stroke2);
        ctx.strokeStyle = s.stroke2!.color;
        ctx.strokeText(p.text, p.x, p.y);
        shadowOff();
      });
    }
    if (reach.stroke) {
      each((p) => {
        if (s.shadow && outer === "stroke") shadowOn();
        ctx.lineWidth = reach.stroke * 2;
        ctx.strokeStyle = s.stroke!.color;
        ctx.strokeText(p.text, p.x, p.y);
        shadowOff();
      });
    }
  };
  const fill = () =>
    each((p) => {
      if (s.shadow && outer === "fill") shadowOn();
      ctx.fillStyle = fillStyle(p);
      ctx.fillText(p.text, p.x, p.y);
      shadowOff();
      if ((p.style ?? s).underline) {
        const left = p.state ? p.x : p.align === "left" ? p.x : p.align === "right" ? p.x - p.width : p.x - p.width / 2;
        ctx.fillRect(left, p.y + size * 0.42, p.width, Math.max(1, size * 0.06));
      }
      // The spoken word, over the line in the highlight color.
      if (p.word) {
        ctx.textAlign = "left";
        ctx.fillStyle = s.highlight!;
        ctx.fillText(p.word.text, p.word.x, p.y);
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
      const layer = new OffscreenCanvas(w, h);
      ctx = layer.getContext("2d")!;
      ready();
      some = group;
      under();
      fill();
      main.save();
      main.globalAlpha = alpha;
      main.drawImage(layer, 0, 0);
      main.restore();
    }
    ctx = main;
  } else {
    under();
    if (pillPath) {
      // Letters under the pill take its ink, the rest keep their color, so
      // a word it is still crossing reads on both sides of its edge.
      const beside = new Path2D();
      beside.rect(0, 0, w, h);
      beside.addPath(pillPath);
      ctx.save();
      ctx.clip(beside, "evenodd");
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
      ctx.beginPath();
      ctx.roundRect(g.left, g.y + size * 0.52, g.lw * fractions[i], t, t / 2);
      ctx.fill();
    });
  }
  if (caretAt) {
    ctx.fillStyle = s.color;
    ctx.fillRect(caretAt.x, caretAt.y - size * 0.45, Math.max(2, size * 0.07), size * 0.9);
  }

  const layout = { width: w, height: h, pad, textWidth: textW, wrapWidth, size, lineHeight: lineH, letterSpacing: s.letterSpacing * k, baselineShift, lines };
  // A kinetic frame, a spoken word on its way, or a title whose size,
  // spacing or color is keyed
  // (ADR-071), is drawn once: unkeyed, the compositor uploads it into a
  // scratch texture instead of keeping one per frame of the animation.
  const out: TextRaster = { image: canvas, width: w, height: h, rotation: 0, native: true, ...(moving || move || styleKeyed(clip) ? {} : { key }), layout };
  cache.set(key, out, w * h * 4);
  return out;
}

// Align and snap measure text by the same raster the compositor draws.
setTextMeasure(rasterizeText);
