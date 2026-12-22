// The graphic elements short-form edits are built from (ADR-154): a social
// card (a comment, post, notification, message or search box), a text
// conversation, a ranked list, a freeze-frame name card and a before/after
// wipe. Each is a few ordinary clips on rows of their own, grouped and
// named alike as an ad element's are (lib/ads.ts), so they move and delete
// together and every part still edits as any clip does.
//
// Everything is laid out in units of a 1080-pixel short side, within the
// widths a phone leaves free (62% of it centered, 70% in the column beside
// the apps' buttons), and no type goes under 56 of them, the readable size
// on every shape. So an element is the same picture on 9:16, 1:1 and 16:9,
// and a version keeps it whole instead of fitting it.
//
// The designs are generic on purpose: no platform's logo, colors or
// layout is copied.

import { titleZone } from "./align";
import { captionBand, crosses, sizeOf, type Rect } from "./ads";
import { brandOf, readableOn, textOn, withAlpha } from "./brandKit";
import { placeStack } from "./overlays";
import { clipForAsset, createColorClip, createTextClip, uid } from "./project/defaults";
import { clipEnd, findClip, freezeFrame, getAsset, isTimed } from "./project/ops";
import type { Animation, Clip, ColorClip, DropShadow, Id, ImageClip, Keyframe, Project, TextClip, TextRun, TextStyle, VideoClip, VisualClip } from "./project/types";
import { textLines, textPad } from "./render/size";
import { framesToSeconds, secondsToFrames } from "./time";

export class ElementError extends Error {}

export const CARD_KINDS = ["comment", "post", "notification", "message", "search"] as const;
export type CardKind = (typeof CARD_KINDS)[number];
export type Theme = "light" | "dark";

/** A sound an element lands with, for the command to place. */
export interface Cue {
  name: string;
  frame: number;
  volume: number;
}

export interface Made {
  project: Project;
  clipIds: Id[];
  notes: string[];
  cues: Cue[];
}

const THEMES: Record<Theme, { card: string; bubble: string; ink: string; muted: string }> = {
  light: { card: "#ffffff", bubble: "#e9ebef", ink: "#111418", muted: "#5b6470" },
  dark: { card: "#1b1f27", bubble: "#2f3541", ink: "#f5f7fa", muted: "#aab3c0" },
};

/** Avatar discs, white type readable on every one. */
const DISCS = ["#c2410c", "#15803d", "#1d4ed8", "#7e22ce", "#be185d", "#0f766e", "#a16207"];

/** Smallest type, in units: over the 5% of the short side check_project
 * asks of a tall frame. */
const SMALL = 56;
/** A centered element's width, and a left-aligned one's on a tall frame:
 * what VERTICAL_SAFE leaves of 1080 either way. */
const CENTERED = 668, COLUMN = 754;
/** The tallest an element goes: the safe column of 9:16 is 979 high, and a
 * version keeps some of it for an outline. */
const TALLEST = 920;

// ---- units ---------------------------------------------------------------------------

/** Canvas pixels per unit. */
const unit = (p: Project) => Math.min(p.width, p.height) / 1080;
/** Units as a style's pixels (at a 1080-pixel-tall canvas). */
const px = (p: Project, v: number) => +((v * unit(p) * 1080) / p.height).toFixed(2);
const frames = (p: Project, seconds: number) => Math.max(1, secondsToFrames(seconds, p.fps));
const anim = (p: Project, type: string, seconds: number, extra: Partial<Animation> = {}): Animation => ({ type, duration: frames(p, seconds), ...extra });
const wordCount = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** The drop shadow that lifts a card off the footage. */
const lift = (p: Project): DropShadow => ({ color: "#000000", blur: px(p, 40), x: 0, y: px(p, 12), opacity: 0.35 });
/** Type over footage with no box: a firm outline and a soft shadow. */
const outlined = (p: Project, width = 5): Partial<TextStyle> => ({ stroke: { color: "#000000", width: px(p, width) }, shadow: { color: "#000000b3", blur: px(p, 12), x: 0, y: px(p, 3) } });

// ---- parts ---------------------------------------------------------------------------

/** A stretch of a text part with its own color, weight or size (units). */
interface Seg {
  t: string;
  color?: string;
  weight?: number;
  size?: number;
}

/** A text part: `size` and `width` (of its letters) in units; box, outline
 * and shadow sizes in `style` are style pixels already. */
function words(p: Project, segs: string | Seg[], size: number, width: number, style: Partial<TextStyle> = {}): TextClip {
  const list = typeof segs === "string" ? [{ t: segs }] : segs;
  const runs: TextRun[] = [];
  let at = 0;
  for (const s of list as Seg[]) {
    const run: TextRun = { start: at, end: (at += s.t.length), ...(s.color ? { color: s.color } : {}), ...(s.weight ? { weight: s.weight } : {}), ...(s.size && s.size !== size ? { scale: +(s.size / size).toFixed(4) } : {}) };
    if (run.end > run.start && Object.keys(run).length > 2) runs.push(run);
  }
  return createTextClip(list.map((s) => s.t).join(""), 0, 1, { font: "Inter", bold: false, weight: 600, align: "left", lineHeight: 1.22, stroke: undefined, ...style, size: px(p, size), maxWidth: +((width * unit(p)) / p.width).toFixed(5), ...(runs.length ? { runs } : {}) });
}

/** How far a text raster reaches past its box (or its letters without
 * one): room for an outline or shadow, in canvas pixels. */
const margin = (p: Project, c: Clip) => (c.type === "text" ? Math.max(0, textPad(p, c) - ((c.style.background?.padding ?? 0) * p.height) / 1080) : 0);

/** A part's own box in canvas pixels: a title's letters and their
 * background, a shape, a picture as cropped. */
function box(p: Project, c: Clip): { w: number; h: number } {
  const s = sizeOf(p, c), m = margin(p, c);
  const k = "crop" in c ? c.crop : { left: 0, right: 0, top: 0, bottom: 0 };
  return { w: s.w * (1 - k.left - k.right) - 2 * m, h: s.h * (1 - k.top - k.bottom) - 2 * m };
}

/** Put a part with the point (ax, ay) of its box (-0.5 its left or top,
 * 0.5 its right or bottom) at x, y canvas pixels. A title is anchored at
 * that point too, so words changed later grow away from it: a comment
 * grows down from its name, a chat's bubble up from its bottom line. */
function put<T extends VisualClip>(p: Project, c: T, ax: number, ay: number, x: number, y: number): T {
  const at = (cx: number, cy: number) => ({ x: +(cx / p.width - 0.5).toFixed(5), y: +(cy / p.height - 0.5).toFixed(5) });
  if (c.type === "text") {
    const m = margin(p, c);
    return { ...c, transform: { ...c.transform, ...at(x + 2 * ax * m, y + 2 * ay * m), ...(ax ? { anchorX: ax } : {}), ...(ay ? { anchorY: ay } : {}) } };
  }
  const b = box(p, c);
  return { ...c, transform: { ...c.transform, ...at(x - ax * b.w, y - ay * b.h) } };
}

/** A rounded box, `w` x `h` canvas pixels, corners of `radius` pixels. */
function rect(p: Project, color: string, w: number, h: number, radius: number): ColorClip {
  return { ...createColorClip(color, 0, 1), shape: { kind: "rectangle", width: +(w / p.width).toFixed(5), height: +(h / p.height).toFixed(5), radius: +Math.min(1, (2 * radius) / Math.min(w, h)).toFixed(4) } };
}

/** One line of `text`, cut with an ellipsis where it would pass `width`
 * units. */
const oneLine = (p: Project, text: string, size: number, width: number, style: Partial<TextStyle> = {}) => cutLines(p, text.replace(/\s+/g, " ").trim(), 1, size, width, style);

/** `text` cut with an ellipsis to at most `most` lines of `width` units. */
function cutLines(p: Project, text: string, most: number, size: number, width: number, style: Partial<TextStyle> = {}): string {
  const fits = (s: string) => {
    const c = words(p, s, size, width, style);
    const lines = textLines(p, c);
    return !lines || (lines.length <= most && box(p, { ...c, style: { ...c.style, background: undefined } }).w <= width * unit(p) + 1);
  };
  if (fits(text)) return text;
  const letters = [...text];
  let lo = 0, hi = letters.length;
  while (lo < hi - 1) {
    const mid = (lo + hi) >> 1;
    if (fits(`${letters.slice(0, mid).join("").trimEnd()}…`)) lo = mid;
    else hi = mid;
  }
  return `${letters.slice(0, lo).join("").trimEnd()}…`;
}

/** Break the words too long for a line (a link, a 30-letter compound)
 * where they reach its end: the rasterizer wraps between words only. */
function breakWords(p: Project, text: string, size: number, width: number, style: Partial<TextStyle> = {}): string {
  const wide = (s: string) => {
    const c = words(p, s, size, 1e4, style);
    return !!textLines(p, c) && box(p, { ...c, style: { ...c.style, background: undefined } }).w > width * unit(p);
  };
  return text.replace(/\S+/g, (w) => {
    if (!wide(w)) return w;
    const out: string[] = [];
    let line = "";
    for (const ch of w) {
      if (line && wide(line + ch)) {
        out.push(line);
        line = ch;
      } else line += ch;
    }
    return [...out, line].join("\n");
  });
}

/** A size to try a title at, in at most so many lines, and what changes
 * with it. */
type Try = [size: number, lines: number, style?: Partial<TextStyle>];

/** `text` as a part at the first try it fits with no word broken; at the
 * last, its long words broken, when it fits none. */
function fitted(p: Project, text: string, tries: Try[], width: number, base: Partial<TextStyle>): TextClip {
  for (const [size, most, more] of tries) {
    const c = words(p, text, size, width, { ...base, ...more });
    const lines = textLines(p, c);
    if (!lines || (lines.length <= most && box(p, { ...c, style: { ...c.style, background: undefined } }).w <= width * unit(p) + 1)) return c;
  }
  const [size, , more] = tries[tries.length - 1], style = { ...base, ...more };
  return words(p, breakWords(p, text, size, width, style), size, width, style);
}

/** The first letter (or emoji) of a name. */
function initial(name: string): string {
  const clean = name.trim().replace(/^[@#]/, "");
  const first = [...new Intl.Segmenter().segment(clean)][0]?.segment ?? "?";
  return first.toUpperCase();
}

/** Who it is: the picture `asset` cut to a disc (or a rounded square), or
 * the name's initial on a color of its own. */
function avatar(p: Project, name: string, asset: Id | undefined, d: number, x: number, y: number, round = 1, color?: string): VisualClip[] {
  if (asset) {
    const a = getAsset(p, asset);
    if (!a || a.kind !== "image" || !a.width || !a.height) throw new ElementError(`avatar ${asset} is not a picture in this project: import one, or leave avatar out for the name's initial`);
    const base = clipForAsset(a, 0, p.fps) as ImageClip;
    const side = Math.min(a.width, a.height);
    const cx = (1 - side / a.width) / 2, cy = (1 - side / a.height) / 2;
    const fit = Math.min(p.width / a.width, p.height / a.height);
    const c: ImageClip = {
      ...base,
      crop: { left: cx, right: cx, top: cy, bottom: cy },
      mask: { shape: round === 1 ? "circle" : "rectangle", x: 0, y: 0, width: 1, height: 1, rotation: 0, feather: 0, invert: false, ...(round < 1 ? { radius: round } : {}) },
      transform: { ...base.transform, scale: +(d / (side * fit)).toFixed(5) },
    };
    return [put(p, c, -0.5, -0.5, x, y)];
  }
  const hash = [...name].reduce((h, ch) => (h * 31 + ch.codePointAt(0)!) >>> 0, 7);
  const fill = color ?? DISCS[hash % DISCS.length];
  const letter = words(p, initial(name), SMALL, 200, { weight: 700, align: "center", lineHeight: 1, color: readableOn(fill) });
  return [put(p, rect(p, fill, d, d, (round * d) / 2), -0.5, -0.5, x, y), put(p, letter, 0, 0, x + d / 2, y + d / 2)];
}

// ---- placing -------------------------------------------------------------------------

/** A laid-out element: its clips around (0, 0) at its top left corner,
 * their starts in frames after the element's. */
interface Laid {
  clips: VisualClip[];
  w: number;
  h: number;
}

/** Where an element may sit, canvas pixels: the title zone check_project
 * judges by, even about the center line for a centered one. */
function roomOf(p: Project, centered: boolean): Rect {
  const z = titleZone(p);
  const side = centered ? Math.max(z.left, z.right) : 0;
  return { left: (side || z.left) * p.width, right: p.width * (1 - (side || z.right)), top: z.top * p.height, bottom: p.height * (1 - z.bottom) };
}

/** A clip moved by dx, dy canvas pixels, its keyed positions with it. */
function shift<T extends VisualClip>(p: Project, c: T, dx: number, dy: number): T {
  const by = { x: dx / p.width, y: dy / p.height };
  const keyframes = { ...c.keyframes };
  for (const k of ["x", "y"] as const) {
    const keys = keyframes[`transform.${k}`];
    if (keys) keyframes[`transform.${k}`] = keys.map((key) => ({ ...key, v: +(key.v + by[k]).toFixed(5) }));
  }
  return { ...c, transform: { ...c.transform, x: +(c.transform.x + by.x).toFixed(5), y: +(c.transform.y + by.y).toFixed(5) }, ...(c.keyframes ? { keyframes } : {}) };
}

/**
 * Place a laid-out element: centered on the frame (or against the safe
 * area's left edge), its middle at `y` (a fraction of the height from the
 * center), inside the safe area and clear of the captions showing then.
 */
function place(p: Project, laid: Laid, o: { start: number; end: number; y?: number; rest: number; centered: boolean }, notes: string[]): VisualClip[] {
  // Inside with the raster's room for an outline, by which a version judges
  // where in the safe area an element sits (lib/versions.ts).
  const edge = Math.max(0, ...laid.clips.map((c) => margin(p, c))), whole = roomOf(p, o.centered);
  const room = { ...whole, top: whole.top + edge, bottom: whole.bottom - edge };
  const left = o.centered ? p.width / 2 - laid.w / 2 : room.left;
  const topIn = (r: Rect) => Math.max(r.top, Math.min(r.bottom - laid.h, (0.5 + (o.y ?? o.rest)) * p.height - laid.h / 2));
  let top = topIn(room);
  const band = captionBand(p, o.start, o.end);
  if (band && crosses({ left, right: left + laid.w, top, bottom: top + laid.h }, band.box)) {
    const gap = 0.02 * p.height;
    const low = (band.box.top + band.box.bottom) / 2 > p.height / 2;
    const clear = low ? { ...room, bottom: Math.min(room.bottom, band.box.top - gap) } : { ...room, top: Math.max(room.top, band.box.bottom + gap) };
    if (clear.bottom - clear.top >= laid.h) {
      top = topIn(clear);
      notes.push(`Placed ${low ? "above" : "below"} the captions showing then.`);
    } else notes.push("The captions showing then leave too little room, so it crosses them: move them (set_caption_look y), or say less.");
  } else if (o.y !== undefined && Math.abs(top + laid.h / 2 - (0.5 + o.y) * p.height) > 0.01 * p.height) notes.push(`Moved to y ${+((top + laid.h / 2) / p.height - 0.5).toFixed(3)} to stay inside the safe area.`);
  if (laid.h > room.bottom - room.top + 1) notes.push("It is taller than the safe area: use fewer words.");
  return laid.clips.map((c) => shift(p, c, left, top));
}

/** The element's clips on the timeline: `name` on every part and on rows
 * of their own (lib/overlays.ts), one group. */
function land(p: Project, clips: VisualClip[], name: string, start: number, group = uid("g")): { project: Project; clipIds: Id[] } {
  const out = clips.map((c) => ({ ...c, start: start + c.start, name, group }) as Clip);
  return { project: placeStack(p, out, name, true), clipIds: out.map((c) => c.id) };
}

// ---- social card -----------------------------------------------------------------------

export interface SocialCard {
  kind: CardKind;
  name?: string;
  handle?: string;
  text: string;
  avatar?: Id;
  likes?: string;
  time?: string;
  meta?: string;
  start: number;
  /** Frames; default 2.7 s, longer when the words take longer to read. */
  duration?: number;
  y?: number;
  theme?: Theme;
  accent?: string;
}

export const CARD_LABELS: Record<CardKind, string> = { comment: "Comment", post: "Post", notification: "Notification", message: "Message", search: "Search box" };

/** "1.2K" reads as likes; words already there are left alone. */
const likesWords = (s: string) => (/^[\d.,]+\s*[kmb]?$/i.test(s.trim()) ? `${s.trim()} likes` : s.trim());

function cardParts(p: Project, o: SocialCard): Laid {
  const t = THEMES[o.theme ?? "light"];
  const accent = o.accent ?? brandOf(p).colors.primary;
  const u = unit(p);
  const who = (o.name ?? o.handle ?? "").trim();
  const meta: Seg[] = [];
  for (const [s, color] of [[o.time, undefined], [o.likes && likesWords(o.likes), textOn(t.card, accent)], [o.meta, undefined]] as const) if (s?.trim()) meta.push({ t: `${meta.length ? " · " : ""}${s.trim()}`, ...(color ? { color, weight: 700 } : {}) });
  const W = CENTERED;

  if (o.kind === "comment" || o.kind === "message") {
    // One title in a rounded box holds the name, the words and the line
    // under them, so the box follows whatever is typed into it. The person
    // sits on its top left corner.
    const dm = o.kind === "message";
    const fill = dm ? accent : t.card, ink = dm ? readableOn(accent) : t.ink, muted = dm ? withAlpha(ink, 0.85) : t.muted;
    const size = 62, pad = 34, width = W - 2 * pad;
    const segs: Seg[] = [
      ...(who ? [{ t: `${oneLine(p, who, SMALL, width, { weight: 600 })}\n`, color: muted, weight: 600, size: SMALL }] : []),
      { t: breakWords(p, o.text.trim(), size, width, { weight: 700 }) },
      ...(meta.length ? [{ t: "\n", size: SMALL }, ...meta.map((m) => ({ ...m, color: dm ? muted : (m.color ?? muted), weight: m.weight ?? 500, size: SMALL }))] : []),
    ];
    const bubble = { ...words(p, segs, size, width, { color: ink, weight: 700, lineHeight: 1.28, background: { color: fill, padding: px(p, pad), radius: px(p, 28) } }), shadow: lift(p) };
    const b = box(p, bubble);
    // Room for longer words up to the column's right edge, and no farther:
    // the bubble grows from its left, and a short one starts further in.
    bubble.style = { ...bubble.style, maxWidth: +Math.min(bubble.style.maxWidth, ((W * u + b.w) / 2 - 2 * pad * u + 1) / p.width).toFixed(5) };
    const d = 116 * u, over = who ? 88 * u : 0;
    return { clips: [put(p, bubble, -0.5, -0.5, 0, over), ...(who ? avatar(p, who, o.avatar, d, 26 * u, 0) : [])], w: b.w, h: over + b.h };
  }

  const pad = 36 * u, d = 104 * u;
  const card = (h: number, radius = 28) => ({ ...put(p, rect(p, t.card, W * u, h, radius * u), -0.5, -0.5, 0, 0), shadow: lift(p) });

  if (o.kind === "search") {
    const width = W - 114 - 36;
    const typed = words(p, breakWords(p, o.text.trim(), SMALL, width), SMALL, width, { color: t.ink });
    const h = box(p, typed).h + 2 * pad;
    const ring: ColorClip = { ...rect(p, t.muted, 42 * u, 42 * u, 21 * u) };
    ring.shape = { ...ring.shape!, kind: "ellipse", fill: false, stroke: { color: t.muted, width: px(p, 7) } };
    const stem: ColorClip = { ...createColorClip(t.muted, 0, 1), shape: { kind: "line", width: +((22 * u) / p.width).toFixed(5), height: 0.01, stroke: { color: t.muted, width: px(p, 8) } } };
    const lens = { x: pad + 24 * u, y: h / 2 - 5 * u };
    const seconds = Math.max(0.6, Math.min(2, 0.05 * o.text.length));
    return {
      clips: [
        card(h, 44),
        put(p, ring, 0, 0, lens.x, lens.y),
        { ...put(p, stem, 0, 0, lens.x + 23 * u, lens.y + 23 * u), transform: { ...put(p, stem, 0, 0, lens.x + 23 * u, lens.y + 23 * u).transform, rotation: 45 } },
        { ...put(p, typed, -0.5, -0.5, 114 * u, pad), start: frames(p, 0.25), animIn: anim(p, "typewriter", seconds) },
      ],
      w: W * u,
      h,
    };
  }

  if (o.kind === "notification") {
    const icon = who || "!";
    const x = pad + d + 24 * u, width = W - 36 - 104 - 24 - 32;
    const head = oneLine(p, [who, o.time?.trim()].filter(Boolean).join(" · "), SMALL, width, { weight: 700 });
    const cut = who && o.time && head.startsWith(who) ? who.length : head.length;
    const segs: Seg[] = [
      ...(head ? [{ t: head.slice(0, cut), color: t.ink, weight: 700 }, { t: `${head.slice(cut)}\n`, color: t.muted, weight: 500 }] : []),
      { t: breakWords(p, o.text.trim(), SMALL, width, { weight: 500 }), color: t.ink, weight: 500 },
      ...meta.filter((m) => !o.time || !m.t.includes(o.time.trim())).map((m, i) => ({ ...m, t: i ? m.t : `\n${m.t.replace(/^ · /, "")}`, color: m.color ?? t.muted, weight: m.weight ?? 500 })),
    ];
    const body = words(p, segs, SMALL, width, { color: t.ink });
    const b = box(p, body), h = Math.max(b.h, d) + 2 * pad;
    return { clips: [card(h), ...avatar(p, icon, o.avatar, d, pad, pad, 0.5, o.avatar ? undefined : accent), put(p, body, -0.5, -0.5, x, b.h < d ? (h - b.h) / 2 : pad)], w: W * u, h };
  }

  // post
  const x = who ? pad + d + 22 * u : pad, side = W - 2 * 36;
  const width = who ? side - 104 - 22 : side;
  const head: Seg[] = [
    ...(o.name ? [{ t: oneLine(p, o.name, SMALL, width, { weight: 700 }), color: t.ink, weight: 700 }] : []),
    ...(o.handle ? [{ t: `${o.name ? "\n" : ""}${oneLine(p, o.handle, SMALL, width, { weight: 500 })}`, color: t.muted, weight: 500 }] : []),
  ];
  const clips: VisualClip[] = [];
  let y = pad;
  if (who) {
    const title = words(p, head, SMALL, width, { color: t.ink, lineHeight: 1.12 });
    const b = box(p, title), row = Math.max(d, b.h);
    clips.push(...avatar(p, who, o.avatar, d, pad, y + (row - d) / 2), put(p, title, -0.5, -0.5, x, y + (row - b.h) / 2));
    y += row + 26 * u;
  }
  const body = words(p, breakWords(p, o.text.trim(), 60, side, { weight: 500 }), 60, side, { color: t.ink, weight: 500, lineHeight: 1.28 });
  clips.push(put(p, body, -0.5, -0.5, pad, y));
  y += box(p, body).h;
  if (meta.length) {
    y += 24 * u;
    clips.push(put(p, rect(p, o.theme === "dark" ? "#3a414d" : "#dfe3e8", side * u, 3 * u, 0), -0.5, -0.5, pad, y));
    y += 24 * u;
    const line = words(p, meta.map((m) => ({ ...m, color: m.color ?? t.muted, weight: m.weight ?? 500 })), SMALL, side, { color: t.muted, lineHeight: 1.15 });
    clips.push(put(p, line, -0.5, -0.5, pad, y));
    y += box(p, line).h;
  }
  return { clips: [card(y + pad), ...clips], w: W * u, h: y + pad };
}

/** Add a social card: it pops in over 0.2 s, holds, and fades. */
export function addSocialCard(p: Project, o: SocialCard): Made {
  if (!o.text.trim()) throw new ElementError("the card needs text");
  const notes: string[] = [];
  const laid = cardParts(p, o);
  // Long enough to read each part twice, by check_project's measure.
  const reading = laid.clips.map((c) => (c.type === "text" ? c.start + frames(p, 0.4 * wordCount(c.text)) + 1 : 0));
  const duration = Math.max(2, o.duration ?? Math.max(frames(p, 2.7), ...reading));
  const clips = place(p, laid, { start: o.start, end: o.start + duration, y: o.y, rest: -0.2, centered: true }, notes).map((c) => {
    const start = Math.min(c.start, duration - 1);
    return { ...c, start, duration: duration - start, animIn: c.animIn ?? anim(p, "pop", 0.2), animOut: anim(p, "fade", 0.2) } as VisualClip;
  });
  return { ...land(p, clips, CARD_LABELS[o.kind], o.start), notes, cues: [] };
}

// ---- chat -----------------------------------------------------------------------------

export interface ChatMessage {
  from: "me" | "them";
  text: string;
  /** Timeline frame it lands at. */
  at?: number;
}

export interface Chat {
  messages: ChatMessage[];
  name?: string;
  start: number;
  /** Frames between messages; absent: 0.8 to 1.5 s, by how long the one
   * before takes to read. */
  interval?: number;
  typing?: boolean;
  theme?: Theme;
  accent?: string;
  y?: number;
}

/** Add a conversation: bubbles rise in at the bottom line and push the
 * ones before them up; one pushed past the top fades out there. */
export function addChat(p: Project, o: Chat): Made {
  if (!o.messages.length) throw new ElementError("the chat needs at least one message");
  const u = unit(p), t = THEMES[o.theme ?? "light"];
  const accent = o.accent ?? brandOf(p).colors.primary;
  const tall = p.height > p.width;
  const col = tall ? COLUMN : CENTERED;
  const pad = 28, width = Math.round(col * 0.8) - 2 * pad;
  const move = frames(p, 0.2), dotsFor = frames(p, 0.5);
  const sec = (f: number) => +framesToSeconds(f, p.fps).toFixed(2);

  // When each one shows, and the dots before it.
  let at = 0;
  const times = o.messages.map((m, i) => {
    const dots = o.typing !== false && m.from === "them" ? dotsFor : 0;
    const before = o.messages[i - 1];
    const show = m.at !== undefined ? m.at - o.start : !before ? dots : at + (o.interval ?? frames(p, Math.max(0.8, Math.min(1.5, 0.5 + 0.04 * [...before.text].length))));
    if (show < 0 || (before && show < at + 2 * move)) throw new ElementError(`message ${i + 1} is at ${sec(o.start + show)} s: each comes at least ${sec(2 * move)} s after the one before it (${sec(o.start + at)} s)`);
    const from = Math.max(before ? at + move : 0, show - dots);
    at = show;
    return { show, push: dots && from < show ? from : show };
  });
  const end = at + frames(p, Math.max(2, 0.4 * wordCount(o.messages[o.messages.length - 1].text) + 0.6));

  const bubbleStyle = (from: "me" | "them"): Partial<TextStyle> => {
    const fill = from === "me" ? accent : t.bubble;
    return { color: from === "me" ? readableOn(accent) : t.ink, weight: 500, background: { color: fill, padding: px(p, pad), radius: px(p, 40) } };
  };
  const bubbles = o.messages.map((m) => {
    const style = bubbleStyle(m.from);
    const c = words(p, breakWords(p, m.text.trim(), SMALL, width, style), SMALL, width, style);
    return { c, h: box(p, c).h };
  });
  const gaps = o.messages.map((m, i) => (i === 0 ? 0 : (m.from === o.messages[i - 1].from ? 10 : 24) * u));
  const label = o.name?.trim() ? words(p, oneLine(p, o.name, SMALL, col - 120), SMALL, col - 120, { color: t.ink, weight: 700, align: "center", background: { color: t.card, padding: px(p, 20), radius: px(p, 60) } }) : undefined;
  const head = label ? box(p, label).h + 26 * u : 0;
  const total = head + bubbles.reduce((s, b, i) => s + b.h + gaps[i], 0);
  const H = Math.min(TALLEST * u, total), W = col * u;

  const clips: VisualClip[] = [];
  let gone = 0;
  bubbles.forEach(({ c, h }, i) => {
    const me = o.messages[i].from === "me";
    const { show, push } = times[i];
    const base = put(p, c, me ? 0.5 : -0.5, 0.5, me ? W : 0, H);
    const keys: Keyframe[] = [];
    let bottom = H, until = end;
    for (let j = i + 1; j < bubbles.length; j++) {
      const f = times[j].push - show;
      const next = bottom - bubbles[j].h - gaps[j];
      const y = (b: number) => +(base.transform.y + (b - H) / p.height).toFixed(5);
      keys.push({ f, v: y(bottom), ease: "easeOut" }, { f: f + move, v: y(next) });
      bottom = next;
      if (bottom - h < head - 1) {
        until = times[j].push + move;
        gone++;
        break;
      }
    }
    if (push < show) {
      const dots = words(p, "•••", SMALL, width, { ...bubbleStyle("them"), color: t.muted, letterSpacing: px(p, 6) });
      clips.push({ ...put(p, dots, -0.5, -0.5, 0, H - h), start: push, duration: show - push, animIn: anim(p, "fade", 0.1), animLoop: anim(p, "float", 0.5, { unit: "letter", stagger: 1 }) });
    }
    clips.push({ ...base, start: show, duration: until - show, animIn: anim(p, "rise", 0.2), animOut: anim(p, "fade", 0.2), ...(keys.length ? { keyframes: { "transform.y": keys } } : {}) });
  });
  if (label) clips.push({ ...put(p, label, 0, -0.5, W / 2, 0), start: 0, duration: end, animIn: anim(p, "fade", 0.2), animOut: anim(p, "fade", 0.2) });
  const notes: string[] = [];
  const placed = place(p, { clips, w: W, h: H }, { start: o.start, end: o.start + end, y: o.y, rest: tall ? -0.105 : 0, centered: !tall }, notes);
  if (gone) notes.push(`${gone} earlier message${gone > 1 ? "s scroll" : " scrolls"} off the top as later ones come in.`);
  notes.push(`Messages land at ${times.map((x) => sec(o.start + x.show)).join(", ")} s; the chat ends at ${sec(o.start + end)} s.`);
  const cues = o.messages.map((m, i) => ({ name: m.from === "me" ? "messageSent" : "messageReceived", frame: o.start + times[i].show, volume: 0.5 }));
  return { ...land(p, placed, "Chat", o.start), notes, cues };
}

// ---- ranked list -------------------------------------------------------------------------

export interface RankedList {
  title?: string;
  items: { text: string; at?: number }[];
  start: number;
  /** Frames; default 2 s an item and a second more. */
  duration?: number;
  /** up: 1 first; down: a countdown to 1. */
  order?: "up" | "down";
  style?: "numbered" | "ranked";
  y?: number;
}

export const LIST_MAX = 10;
const MEDALS = ["#ffd54a", "#dfe5ec", "#f0a262"];

/** Add a list whose numbers stand from the start and whose items come in
 * one at a time, a bar behind the one being talked about. */
export function addRankedList(p: Project, o: RankedList): Made {
  const n = o.items.length;
  if (n < 1 || n > LIST_MAX) throw new ElementError(`a list takes 1 to ${LIST_MAX} items`);
  const u = unit(p), brand = brandOf(p).colors;
  const notes: string[] = [];
  const sec = (f: number) => +framesToSeconds(f, p.fps).toFixed(2);
  const duration = Math.max(2 * n, o.duration ?? frames(p, 2 * n + 1));

  // Which comes in when: in turn, evenly, unless a time is given.
  const turn = o.items.map((_, i) => (o.order === "down" ? n - 1 - i : i));
  const lead = Math.min(frames(p, 0.5), Math.floor(duration / 6));
  // The last one in stays long enough to read.
  const step = Math.min((duration - lead) / n, Math.max(1, (duration - lead - frames(p, 1.6)) / Math.max(1, n - 1)));
  const shows = o.items.map((it, i) => (it.at !== undefined ? it.at - o.start : lead + Math.round(turn[i] * step)));
  shows.forEach((s, i) => {
    if (s < 0 || s >= duration) throw new ElementError(`item ${i + 1} is at ${sec(o.start + s)} s, outside the list (${sec(o.start)}-${sec(o.start + duration)} s): give a longer duration`);
  });

  const over = outlined(p);
  const inset = margin(p, words(p, "1", SMALL, 100, over)) / u;
  const width = COLUMN - 2 * inset, barPad = 16;
  const heading: Partial<TextStyle> = { font: brandOf(p).fonts.heading, weight: 800, lineHeight: 1.1, color: readableOn(brand.accent), background: { color: brand.accent, padding: px(p, 24), radius: px(p, 20) } };
  const named = o.title?.trim() ?? "", short = cutLines(p, named, 2, SMALL, width - 48, heading);
  const large: Try[] = n > 6 ? [] : [[76, 1], [68, 1]];
  const title = named ? fitted(p, short, [...large, [60, 1], ...large.map(([s]): Try => [s, 2]), [60, 2], [SMALL, 2]], width - 48, heading) : undefined;
  if (short !== named) notes.push("The title is cut to two lines: use fewer words.");
  const titleH = title ? box(p, title).h + 30 * u : 0;
  const room = TALLEST * u - titleH;

  // The largest type every item fits at; items cut to fewer lines when even
  // the smallest does not leave room for all of them.
  const layout = (size: number, most?: number) => {
    const label = (i: number) => `${i + 1}${o.style === "ranked" ? "." : ""}`;
    const numbers = (lineHeight: number) => words(p, o.items.map((_, i) => ({ t: `${label(i)}${i < n - 1 ? "\n" : ""}`, color: o.style === "ranked" ? (MEDALS[i] ?? "#ffffff") : brand.accent })), size, 300, { ...over, weight: 900, lineHeight, align: "right" });
    const numberW = box(p, numbers(1.2)).w / u;
    const textW = width - 2 * barPad - (textLines(p, numbers(1.2)) ? numberW : 90) - 26;
    const style = { ...over, weight: 700, lineHeight: 1.08 };
    const texts = o.items.map((it) => {
      const whole = breakWords(p, it.text.trim(), size, textW, style);
      return words(p, most ? cutLines(p, whole, most, size, textW, style) : whole, size, textW, style);
    });
    // Room to breathe between rows, given up before type is.
    const row = Math.max(...texts.map((c) => box(p, c).h));
    const pitch = Math.max(row + 12 * u, Math.min(row + 36 * u, room / n));
    return { numbers: numbers(+(pitch / (size * u)).toFixed(4)), texts, pitch, textX: width - barPad - textW, fits: pitch * n <= room + 1, size };
  };
  const tries: [number, number?][] = [[72], [66], [60], [SMALL], [SMALL, 2], [SMALL, 1]];
  let made = layout(...tries[0]);
  for (const x of tries.slice(1)) {
    if (made.fits) break;
    made = layout(...x);
  }
  const cutItems = made.texts.flatMap((c, i) => (c.text.endsWith("…") && !o.items[i].text.trim().endsWith("…") ? [i + 1] : []));
  if (cutItems.length) notes.push(`Item${cutItems.length > 1 ? "s" : ""} ${cutItems.join(", ")} cut to fit: fewer words, or fewer items, show whole.`);

  const { pitch, textX } = made;
  const x0 = inset * u, W = COLUMN * u;
  const middle = (i: number) => titleH + pitch * (i + 0.5);
  const reveal = [...shows].sort((a, b) => a - b);
  const fade = anim(p, "fade", 0.25);
  const clips: VisualClip[] = shows.map((s, i) => {
    const until = reveal.find((r) => r > s) ?? duration;
    return { ...put(p, rect(p, brand.primary, width * u, pitch - 8 * u, 18 * u), -0.5, 0, x0, middle(i)), start: s, duration: until - s, animIn: anim(p, "fade", 0.12), animOut: anim(p, "fade", 0.12) };
  });
  clips.push({ ...put(p, made.numbers, -0.5, 0, x0 + barPad * u, titleH + (pitch * n) / 2), start: 0, duration, animIn: fade, animOut: fade });
  made.texts.forEach((c, i) => clips.push({ ...put(p, c, -0.5, 0, x0 + textX * u, middle(i)), start: shows[i], duration: duration - shows[i], animIn: anim(p, "pop", 0.25), animOut: fade }));
  if (title) clips.push({ ...put(p, title, -0.5, -0.5, x0, 0), start: 0, duration, animIn: anim(p, "pop", 0.25), animOut: fade });
  const placed = place(p, { clips, w: W, h: titleH + pitch * n }, { start: o.start, end: o.start + duration, y: o.y, rest: p.height > p.width ? -0.105 : 0, centered: false }, notes);
  notes.push(`Items come in at ${shows.map((s) => sec(o.start + s)).join(", ")} s (1 to ${n}); the list ends at ${sec(o.start + duration)} s.`);
  return { ...land(p, placed, "Ranked list", o.start), notes, cues: [] };
}

// ---- name card ---------------------------------------------------------------------------

export interface NameCard {
  clipId: Id;
  /** Timeline frame it freezes at, and frames it holds. */
  at: number;
  name: string;
  role?: string;
  duration: number;
}

/** Freeze a shot on a person and name them: the picture turns gray, the
 * person stands out of it in color with a white outline when the clip has
 * a matte, and the name lands in big type. */
export function addNameCard(p: Project, o: NameCard): Made {
  const loc = findClip(p, o.clipId);
  if (!loc || loc.clip.type !== "video") throw new ElementError("a name card freezes a video clip");
  if (loc.track.locked) throw new ElementError(`track ${loc.track.name} is locked`);
  const c = loc.clip;
  const sec = (f: number) => +framesToSeconds(f, p.fps).toFixed(2);
  if (o.at < c.start || o.at >= clipEnd(c)) throw new ElementError(`${sec(o.at)} s is outside clip ${c.id} (${sec(c.start)}-${sec(clipEnd(c))} s)`);
  if (!o.name.trim()) throw new ElementError("the name card needs a name");
  const u = unit(p), brand = brandOf(p), W = CENTERED;
  let q = freezeFrame(p, c.id, o.at, o.duration, "insert");
  const still = q.tracks.find((t) => t.id === loc.track.id)!.clips.find((x): x is VideoClip => x.type === "video" && !!x.freeze && x.start === o.at)!;
  const group = uid("g");
  const s = still.transform.scale;
  const hasMatte = !!c.cutout && still.in >= c.cutout.from - 1e-3 && still.in < c.cutout.to;
  const zoom = (to: number, f: number): Record<string, Keyframe[]> => ({ "transform.scale": [{ f: 0, v: s, ease: "easeOut" }, { f: Math.min(f, o.duration - 1), v: +(s * to).toFixed(5) }] });
  const base: VideoClip = {
    ...still,
    name: "Name card",
    group,
    adjust: { ...still.adjust, saturation: -100, brightness: Math.max(-100, still.adjust.brightness - 12) },
    ...(still.cutout ? { cutout: { ...still.cutout, enabled: false } } : {}),
    // Nothing stands out of the picture: the whole of it moves in.
    ...(hasMatte ? {} : { keyframes: zoom(1.08, o.duration - 1) }),
  };
  q = { ...q, tracks: q.tracks.map((t) => (t.id === loc.track.id ? { ...t, clips: t.clips.map((x) => (x.id === still.id ? base : x)) } : t)) };
  const all: VisualClip[] = [];
  if (hasMatte) {
    const { canvas: _fill, transitionOut: _cut, ...rest } = still;
    all.push({ ...rest, id: uid("c"), start: 0, cutout: { ...c.cutout!, enabled: true }, border: { color: "#ffffff", width: px(p, 14), opacity: 1 }, shadow: lift(p), keyframes: zoom(1.06, frames(p, 0.2)) });
  }
  const flash = frames(p, 0.2);
  all.push({ ...createColorClip("#ffffff", 0, Math.min(flash, o.duration)), keyframes: { opacity: [{ f: 0, v: 0.8, ease: "easeOut" }, { f: flash, v: 0 }] } });
  // Capitals as large as they go: on one line while that is big, on two
  // below it, and in lower case before a long name is broken.
  const caps = (sizes: number[], lines: number) => sizes.map((s): Try => [s, lines, { case: "upper" }]);
  const title = fitted(p, o.name.trim(), [...caps([150, 132, 116, 104], 1), ...caps([132, 116, 100, 88, 76, 68, 60, SMALL], 2), [76, 3], [68, 3], [60, 3], [SMALL, 3]], W - 40, { font: brand.fonts.heading, weight: 900, align: "center", lineHeight: 1.02, color: "#ffffff", ...outlined(p, 8) });
  const role = o.role?.trim() ? words(p, breakWords(p, o.role.trim(), SMALL, W - 88), SMALL, W - 88, { font: brand.fonts.body, weight: 700, align: "center", color: readableOn(brand.colors.accent), background: { color: brand.colors.accent, padding: px(p, 20), radius: px(p, 14) } }) : undefined;
  const th = box(p, title).h, rh = role ? box(p, role).h : 0, gap = role ? 18 * u : 0;
  const land0 = Math.min(frames(p, 0.13), o.duration - 1), land1 = Math.min(frames(p, 0.28), o.duration - 1);
  const out = anim(p, "fade", 0.15);
  const lines: VisualClip[] = [
    ...(role ? [{ ...put(p, role, 0, -0.5, (W * u) / 2, th + gap), start: land1, duration: o.duration - land1, animIn: anim(p, "rise", 0.2), animOut: out }] : []),
    { ...put(p, title, 0, -0.5, (W * u) / 2, 0), start: land0, duration: o.duration - land0, animIn: anim(p, "pop", 0.2), animOut: out },
  ];
  const notes: string[] = [];
  all.push(...place(q, { clips: lines, w: W * u, h: th + gap + rh }, { start: o.at, end: o.at + o.duration, rest: 0.5, centered: true }, notes));
  if (!hasMatte) notes.push("The shot has no matte there, so the whole frame is held; for the person cut out with an outline, run remove_background on the clip first.");
  const r = land(q, all, "Name card", o.at, group);
  return { project: r.project, clipIds: [still.id, ...r.clipIds], notes, cues: [{ name: "shutter", frame: o.at, volume: 0.7 }, { name: "impact", frame: o.at + land0, volume: 0.5 }] };
}

// ---- before and after -----------------------------------------------------------------------

export const WIPE_DIRECTIONS = ["right", "left", "down", "up"] as const;
export type WipeDirection = (typeof WIPE_DIRECTIONS)[number];

export interface BeforeAfter {
  /** An asset, or a clip: a clip stays where it is and is wiped over. */
  before: Id;
  /** An asset, or a clip to show a copy of (its look with it). */
  after: Id;
  start?: number;
  duration?: number;
  /** The way the line travels. */
  direction?: WipeDirection;
  labels?: [string, string];
}

/** The picture `id` (an asset, or a copy of a clip) over [start, start +
 * length), covering the frame, `skip` frames into it. */
function picture(p: Project, id: Id, what: string, start: number, length: number, skip: number): VideoClip | ImageClip {
  const own = findClip(p, id)?.clip;
  const asset = getAsset(p, own && "assetId" in own ? own.assetId : id);
  if (!asset || (asset.kind !== "video" && asset.kind !== "image") || (own && own.type !== "video" && own.type !== "image")) throw new ElementError(`${what} ${id} is neither a video or picture in the project nor a clip of one`);
  let c = (own ?? clipForAsset(asset, start, p.fps)) as VideoClip | ImageClip;
  const { group: _g, animIn: _i, animOut: _o, animLoop: _l, transitionOut: _t, ...rest } = c;
  c = { ...rest, id: uid("c"), start } as VideoClip | ImageClip;
  if (!own && asset.width && asset.height) {
    const w = p.width / asset.width, h = p.height / asset.height;
    c = { ...c, transform: { ...c.transform, scale: +(Math.max(w, h) / Math.min(w, h)).toFixed(5) } };
  }
  if (c.type === "image") return { ...c, duration: length };
  if (c.duration < skip + length) throw new ElementError(`${what} ${id} lasts ${framesToSeconds(c.duration, p.fps).toFixed(2)} s, the wipe needs ${framesToSeconds(skip + length, p.fps).toFixed(2)} s: give a shorter duration`);
  return { ...c, in: isTimed(c) && !c.freeze ? c.in + framesToSeconds(skip, p.fps) * c.speed : c.in, duration: length, muted: true };
}

/** Wipe from one picture to another behind a line that stops halfway, both
 * named. */
export function addBeforeAfter(p: Project, o: BeforeAfter): Made {
  const under = findClip(p, o.before)?.clip;
  const start = o.start ?? under?.start ?? 0;
  const length = Math.max(10, o.duration ?? Math.min(frames(p, 4), under ? clipEnd(under) - start : Infinity));
  const sec = (f: number) => +framesToSeconds(f, p.fps).toFixed(2);
  if (under && (start < under.start || start + length > clipEnd(under))) throw new ElementError(`the wipe (${sec(start)}-${sec(start + length)} s) must lie inside the before clip (${sec(under.start)}-${sec(clipEnd(under))} s)`);
  if (under && under.type !== "video" && under.type !== "image") throw new ElementError(`before ${o.before} is a ${under.type} clip: give a video or picture`);
  const dir = o.direction ?? "right", across = dir === "right" || dir === "left", sign = dir === "right" || dir === "down" ? 1 : -1;
  const at = (k: number) => Math.round(k * length);
  const wait = at(0.12);

  const clips: VisualClip[] = [];
  if (!under) clips.push({ ...picture(p, o.before, "before", 0, length, 0) });
  // The line is the after picture's own border along its masked edge, so it
  // stays on the edge in any frame; past the picture's sides (0.53) both
  // are off the frame.
  const path = across ? "mask.x" : "mask.y";
  const keys: Keyframe[] = [
    { f: 0, v: -0.53 * sign, ease: "easeInOut" },
    { f: at(0.36) - wait, v: 0 },
    { f: at(0.64) - wait, v: 0, ease: "easeInOut" },
    { f: at(0.88) - wait, v: 0.53 * sign },
  ];
  const after = picture(p, o.after, "after", wait, length - wait, wait), size = box(p, after), short = Math.max(p.width / size.w, p.height / size.h);
  const notes = short > 1.01 ? [`The after picture leaves bands at the frame's edges, so its line runs all round it: scale both pictures to cover the frame (transform.scale ${+(after.transform.scale * short).toFixed(3)} for this one).`] : [];
  clips.push({
    ...after,
    mask: { shape: "linear", x: across ? keys[0].v : 0, y: across ? 0 : keys[0].v, width: 1, height: 1, rotation: { right: -90, left: 90, down: 0, up: 180 }[dir], feather: 0, invert: false },
    border: { color: "#ffffff", width: px(p, 8), opacity: 1 },
    keyframes: { [path]: keys },
  });

  const u = unit(p), pad = 22, inset = 4 * u, whole = roomOf(p, true);
  const room = { left: whole.left + inset, right: whole.right - inset, top: whole.top + inset, bottom: whole.bottom - inset };
  const full = Math.floor((room.right - room.left) / u), width = (across ? full / 2 - 14 : full) - 2 * pad;
  const [b, a] = o.labels ?? ["Before", "After"];
  const pill = (text: string) => words(p, breakWords(p, text.trim(), SMALL, width), SMALL, width, { weight: 700, color: "#ffffff", background: { color: "#0b1020e6", padding: px(p, pad), radius: px(p, 18) } });
  // The after picture enters from the side the line starts at.
  const low = room.bottom, high = room.top;
  const side = (first: boolean) => {
    const start = first === sign > 0;
    return across ? { ax: start ? -0.5 : 0.5, ay: 0.5, x: start ? room.left : room.right, y: low } : { ax: 0, ay: start ? -0.5 : 0.5, x: p.width / 2, y: start ? high : low };
  };
  const label = (text: string, first: boolean, from: number, to: number) => {
    const s = side(first);
    return { ...put(p, pill(text), s.ax, s.ay, s.x, s.y), start: from, duration: Math.max(1, to - from), animIn: anim(p, "fade", 0.2), animOut: anim(p, "fade", 0.2) };
  };
  if (b.trim()) clips.push(label(b, false, 0, at(0.7)));
  if (a.trim()) clips.push(label(a, true, at(0.3), length));
  return { ...land(p, clips, "Before and after", start), notes, cues: [] };
}
