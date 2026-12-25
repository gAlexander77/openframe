import { interpolate } from "./keyframes";
import { fittedSize } from "./render/size";
import { createColorClip, createTrack, uid } from "./project/defaults";
import { addClip, addTrack, findClip, updateClip } from "./project/ops";
import type { Clip, Id, Project, VisualClip } from "./project/types";
import { secondsToFrames } from "./time";

export const LAYOUTS = ["split-vertical", "split-horizontal", "grid-2x2", "triptych", "pip-top-right", "pip-top-left", "pip-bottom-right", "pip-bottom-left", "pip-center-card"] as const;
export type Layout = typeof LAYOUTS[number];
export interface Cell { x: number; y: number; w: number; h: number }
/** cover fills the cell, cropping the picture; contain shows the whole
 * picture inside it (a screen recording), centered. */
export type LayoutFit = "cover" | "contain";
/** A point of a clip's picture (fractions) its cell centers on, as far as the
 * picture reaches; several with `at` (timeline seconds) are followed. zoom
 * (the first point's) shows less of the picture, larger. */
export interface LayoutFocus { clip_id: Id; x: number; y: number; at?: number; zoom?: number }
export interface LayoutOptions { focus?: LayoutFocus[]; gap?: number; margin?: number; radius?: number; border?: { width: number; color: string }; animate?: "none" | "slide" | "scale"; fit?: LayoutFit; background?: string }

/** Gap and margin are fractions of the shorter canvas side: equal pixel gutters. */
export function layoutCells(layout: Layout, count: number, width: number, height: number, gap = 0.02, margin = 0.04): Cell[] {
  if (!LAYOUTS.includes(layout) || !Number.isInteger(count) || count < 2 || count > 4) throw new Error("Choose a layout and 2 to 4 distinct visual clips");
  if (layout === "triptych" && count !== 3) throw new Error("Triptych needs exactly 3 clips");
  if (![width, height, gap, margin].every(Number.isFinite) || width <= 0 || height <= 0 || gap < 0 || margin < 0) throw new Error("Invalid canvas, gap or margin");
  const unit = Math.min(width, height), g = gap * unit, m = margin * unit;
  const w = width - 2 * m, h = height - 2 * m;
  let cells: Cell[];
  if (layout.startsWith("pip-")) {
    const center = layout === "pip-center-card";
    const cw = w * (center ? 0.64 : 0.32), ch = (h * (center ? 0.64 : 0.48) - g * (count - 2)) / (count - 1);
    const total = ch * (count - 1) + g * (count - 2);
    const x = center ? (width - cw) / 2 : layout.endsWith("left") ? m : width - m - cw;
    const y = center ? (height - total) / 2 : layout.includes("bottom") ? height - m - total : m;
    cells = [{ x: 0, y: 0, w: width, h: height }, ...Array.from({ length: count - 1 }, (_, i) => ({ x, y: y + i * (ch + g), w: cw, h: ch }))];
  } else {
    const cols = layout === "split-horizontal" ? 1 : layout === "grid-2x2" ? 2 : count;
    const rows = layout === "split-horizontal" ? count : layout === "grid-2x2" ? 2 : 1;
    const cw = (w - g * (cols - 1)) / cols, ch = (h - g * (rows - 1)) / rows;
    cells = Array.from({ length: count }, (_, i) => ({ x: m + (i % cols) * (cw + g), y: m + Math.floor(i / cols) * (ch + g), w: cw, h: ch }));
  }
  if (cells.some(c => c.w <= 0 || c.h <= 0)) throw new Error("Gap and margin leave no room for cells");
  return cells;
}

export function coverCell(source: { w: number; h: number }, cell: Cell, width: number, height: number, focus: { x: number; y: number; zoom?: number } = { x: 0.5, y: 0.5 }, flip: { flipX?: boolean; flipY?: boolean } = {}) {
  const scale = Math.max(cell.w / source.w, cell.h / source.h) * (focus.zoom ?? 1);
  const w = Math.min(1, cell.w / (source.w * scale)), h = Math.min(1, cell.h / (source.h * scale));
  const left = Math.max(0, Math.min(1 - w, focus.x - w / 2)), top = Math.max(0, Math.min(1 - h, focus.y - h / 2));
  // A crop is cut before the flip (ADR-048), so what it leaves is off the
  // other side of a flipped picture's middle.
  return {
    scale,
    x: (cell.x + cell.w / 2) / width - 0.5 - ((left + w / 2 - 0.5) * (flip.flipX ? -1 : 1) * source.w * scale) / width,
    y: (cell.y + cell.h / 2) / height - 0.5 - ((top + h / 2 - 0.5) * (flip.flipY ? -1 : 1) * source.h * scale) / height,
    crop: { left, right: 1 - w - left, top, bottom: 1 - h - top },
  };
}

/** The whole picture inside the cell, centered: no crop, the cell's empty
 * sides left to its background. */
export function containCell(source: { w: number; h: number }, cell: Cell, width: number, height: number) {
  const scale = Math.min(cell.w / source.w, cell.h / source.h);
  return { scale, x: (cell.x + cell.w / 2) / width - 0.5, y: (cell.y + cell.h / 2) / height - 0.5, crop: { left: 0, right: 0, top: 0, bottom: 0 }, w: source.w * scale, h: source.h * scale };
}

/** The frames of a path that lie on the clip, 0 to `last`: a path that
 * runs past either end is cut there, where it has got to by then. */
function onClip(path: { f: number; x: number; y: number }[], last: number) {
  const at = (f: number) => ({ f, x: interpolate(path.map((q) => ({ f: q.f, v: q.x })), f), y: interpolate(path.map((q) => ({ f: q.f, v: q.y })), f) });
  return [
    ...(path[0].f < 0 ? [at(0)] : []),
    ...path.filter((q, i) => q.f >= 0 && q.f <= last && path[i + 1]?.f !== q.f),
    ...(path[path.length - 1].f > last ? [at(last)] : []),
  ].filter((q, i, all) => all[i + 1]?.f !== q.f);
}

/** Layers in new tracks named `name` directly above track index `at`,
 * bottom layer first: each one row above every earlier layer it overlaps. */
function stackAt(p: Project, clips: Clip[], at: number, name: string): Project {
  const rows: number[] = [];
  clips.forEach((c, i) => {
    const under = clips.slice(0, i).flatMap((o, j) => (o.start < c.start + c.duration && o.start + o.duration > c.start ? [rows[j]] : []));
    rows.push(under.length ? Math.max(...under) + 1 : 0);
  });
  for (let row = 0; row <= Math.max(...rows); row++) {
    const track = createTrack("video", name);
    p = addTrack(p, track, at);
    clips.forEach((c, i) => {
      if (rows[i] === row) p = addClip(p, track.id, c);
    });
  }
  return p;
}

/** A mask's edge is soft over this much of the picture (the shader's least
 * feather). Kept outside the cell: on the line two cells share, two
 * half-clear edges drew a hairline of what lies behind. */
const SOFT = 0.002;

export function applyLayout(p: Project, ids: string[], layout: Layout, options: LayoutOptions = {}): Project {
  if (new Set(ids).size !== ids.length) throw new Error("Clip ids must be distinct");
  const cells = layoutCells(layout, ids.length, p.width, p.height, options.gap, options.margin);
  const clips = ids.map(id => {
    const loc = findClip(p, id);
    if (!loc || !("transform" in loc.clip) || loc.track.locked || loc.track.hidden) throw new Error("Choose unlocked, visible visual clips");
    return loc.clip as VisualClip;
  });
  if (Math.max(...clips.map(c => c.start)) >= Math.min(...clips.map(c => c.start + c.duration))) throw new Error("Layout clips must overlap in time");
  const focus = options.focus ?? [];
  if (focus.some((f) => !ids.includes(f.clip_id))) throw new Error("focus names a clip that is not in clip_ids");
  if (ids.some((id) => focus.filter((f) => f.clip_id === id && f.at === undefined).length > 1)) throw new Error("focus has several points for one clip without at: give each the second it is for");
  if (focus.length && (options.fit === "contain" || (options.animate ?? "none") !== "none")) throw new Error("focus works with fit cover and animate none");
  // A clip on the main track stays there, refit in place: taking it off left
  // a gap, and with the magnet on rippled every later shot. The others stack
  // above it, so in picture in picture it must be the full-frame picture.
  const onMain = new Set(p.tracks.find(t => t.main)?.clips.filter(c => ids.includes(c.id)).map(c => c.id));
  if (layout.startsWith("pip-") && ids.slice(1).some(id => onMain.has(id))) throw new Error("A main-track clip stays underneath: put it first, as the full-frame picture, or move the card off the main track");
  // The Layout tracks go directly above the highest of the chosen clips'
  // tracks, so titles already above them (a split screen's labels) stay
  // above; they once went above every title showing then and hid them.
  const top = Math.min(...ids.map((id) => p.tracks.findIndex((t) => t.clips.some((c) => c.id === id))));
  const homes = new Set(ids.map((id) => findClip(p, id)!.track.id));
  const stack: VisualClip[] = [];
  clips.forEach((c, i) => {
    const cell = cells[i], main = layout.startsWith("pip-") && i === 0;
    const contain = options.fit === "contain" && !main;
    const path = focus.filter((f) => f.clip_id === c.id).map((f) => ({ ...f, f: f.at === undefined ? 0 : secondsToFrames(f.at, p.fps) - c.start })).sort((a, b) => a.f - b.f);
    const points = path.length > 1 ? onClip(path, c.duration - 1) : path;
    const shown = points.map((f) => coverCell(fittedSize(p, c), cell, p.width, p.height, { x: f.x, y: f.y, zoom: path[0].zoom }, c.transform));
    const fit = contain ? containCell(fittedSize(p, c), cell, p.width, p.height) : { ...(shown[0] ?? coverCell(fittedSize(p, c), cell, p.width, p.height)), w: cell.w, h: cell.h };
    const backed = contain && !!options.background;
    const group = ((options.border?.width || backed) && !main) ? c.group ?? uid("g") : c.group;
    const keyframes = Object.fromEntries(Object.entries(c.keyframes ?? {}).filter(([path]) => !/^(transform|crop|mask|moreMasks)\./.test(path)));
    // Followed, the cell is the clip's mask (a crop has no keyframes): it
    // slides over the picture and the picture slides back under it, both in
    // straight lines between points, so the cell stays exactly filled.
    const follows = shown.length > 1;
    const middle = (crop: { left: number; right: number; top: number; bottom: number }) => ({ x: (crop.left - crop.right) / 2, y: (crop.top - crop.bottom) / 2 });
    if (follows) {
      const keyed = (path: string, v: (q: (typeof shown)[number]) => number) => (keyframes[path] = points.map((f, j) => ({ f: f.f, v: v(shown[j]) })));
      keyed("transform.x", (q) => q.x);
      keyed("transform.y", (q) => q.y);
      keyed("mask.x", (q) => middle(q.crop).x);
      keyed("mask.y", (q) => middle(q.crop).y);
    }
    const duration = Math.min(c.duration - 1, Math.max(1, Math.round(p.fps.num / p.fps.den * 0.4)));
    const animate = (clip: VisualClip): VisualClip => {
      if (!duration || !options.animate || options.animate === "none" || main) return clip;
      const path = options.animate === "slide" ? "transform.x" : "transform.scale";
      const target = options.animate === "slide" ? clip.transform.x : clip.transform.scale;
      const from = options.animate === "slide" ? target + 0.12 : target * 0.8;
      return { ...clip, keyframes: { ...clip.keyframes, [path]: [{ f: 0, v: from, ease: "easeOut" }, { f: duration, v: target }] } };
    };
    const next = animate({ ...c, group, keyframes, crop: follows ? { left: 0, right: 0, top: 0, bottom: 0 } : fit.crop,
      transform: { ...c.transform, x: fit.x, y: fit.y, scale: fit.scale, scaleY: undefined, rotation: 0, anchorX: 0, anchorY: 0, rotateX: 0, rotateY: 0 },
      mask: { shape: "rectangle", x: 0, y: 0, width: 1, height: 1, ...(follows ? { ...middle(fit.crop), width: 1 - fit.crop.left - fit.crop.right + SOFT, height: 1 - fit.crop.top - fit.crop.bottom + SOFT } : {}), rotation: 0, feather: 0, invert: false, radius: main ? 0 : options.radius ?? 0 }, moreMasks: undefined,
      animIn: undefined, animOut: undefined, animLoop: undefined, canvas: undefined, edge: undefined, wiggle: undefined,
    });
    p = updateClip(p, c.id, () => next);
    // A contained picture's cell, filled behind it: an editable shape.
    if (backed) {
      const bg = createColorClip(options.background!, c.start, c.duration);
      bg.name = "Layout background";
      bg.group = group;
      bg.shape = { kind: "rectangle", width: cell.w / p.width, height: cell.h / p.height, radius: options.radius ?? 0, fill: true, draw: 1 };
      bg.transform = { ...bg.transform, x: fit.x, y: fit.y };
      stack.push(animate(bg));
    }
    stack.push(next);
    // ponytail: borders are ordinary editable shapes, not linked layout
    // objects. Remove an old border before applying another bordered layout.
    if (options.border && options.border.width > 0 && !main) {
      const border = createColorClip(options.border.color, c.start, c.duration);
      border.name = "Layout border";
      border.group = group;
      // Around the cell; a contained picture without a background, around the picture.
      const [bw, bh] = contain && !backed ? [fit.w, fit.h] : [cell.w, cell.h];
      border.shape = { kind: "rectangle", width: bw / p.width, height: bh / p.height, radius: options.radius ?? 0, fill: false, stroke: options.border, draw: 1 };
      border.transform = { ...border.transform, x: fit.x, y: fit.y };
      stack.push(animate(border));
    }
  });
  // Stack the chosen clips in input order, main PIP picture first, above
  // the highest of their tracks. A track they leave empty goes; other clips
  // stay untouched; borders remain editable shapes.
  p = { ...p, tracks: p.tracks.map(t => ({ ...t, clips: t.clips.filter(c => !ids.includes(c.id) || onMain.has(c.id)) })) };
  p = stackAt(p, stack.filter(c => !onMain.has(c.id)), top, "Layout");
  return { ...p, tracks: p.tracks.filter(t => !homes.has(t.id) || t.main || t.clips.length > 0) };
}
