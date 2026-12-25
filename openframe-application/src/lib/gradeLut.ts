// A clip's color as a LUT (ADR-172): every input color through the same math
// as the shader, on a 33 point grid. A LUT knows one pixel's color and
// nothing else, so what depends on where the pixel is, on its neighbors or
// on the time (vignette, grain, sharpen, masks, effects) is left out and
// named. adjustRgb mirrors adjustColor in src/engine/shaders.ts: change both
// together. The export-lut drive compares it with the viewer's pixels.

import { colorizeRgb, luma } from "./colorize";
import { bakeCurves } from "./curves";
import { gradeStages, resolveGrade, smooth, type GradeParams } from "./grade";
import { identityLut, type Lut } from "./lut";
import { masksOf } from "./mask";
import type { Adjust, Clip, Project } from "./project/types";
import { resolveAdjust, type Tone } from "./render/plan";

type Rgb = [number, number, number];
export type GradedClip = Extract<Clip, { adjust: unknown }>;

/** The usual size of a .cube: 35,937 colors, under 1 MB of text. */
export const LUT_POINTS = 33;

/** The sliders that need a pixel's place or its neighbors. */
const NOT_COLOR = ["vignette", "grain", "sharpen"] as const;

const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

function hueRotate([r, g, b]: Rgb, a: number): Rgb {
  const y = 0.299 * r + 0.587 * g + 0.114 * b;
  const i = 0.596 * r - 0.274 * g - 0.322 * b;
  const q = 0.211 * r - 0.523 * g + 0.312 * b;
  const h = Math.atan2(q, i) + a, chroma = Math.hypot(i, q);
  const i2 = chroma * Math.cos(h), q2 = chroma * Math.sin(h);
  return [y + 0.956 * i2 + 0.621 * q2, y - 0.272 * i2 - 0.647 * q2, y - 1.106 * i2 + 1.703 * q2];
}

/** One straight sRGB color through a clip's color, without the vignette and
 * the grain. */
export function adjustRgb(rgb: Rgb, adjust: Adjust, tone?: Tone, grade: GradeParams = {}, lut?: Lut, curves?: Uint8Array): Rgb {
  const k = (key: keyof Adjust) => adjust[key] / 100;
  let c = grade.colorize ? colorizeRgb(rgb, grade.colorize.rgb, grade.colorize.amount) : rgb;
  const each = (f: (v: number, i: number) => number) => void (c = c.map(f) as Rgb);
  const warm = k("temperature") * 0.2, tint = k("tint"), magenta = tint >= 0 ? 1 + tint * 0.08 : 1;
  const balance = [(1 + warm) * magenta, 1 - tint * 0.15, (1 - warm) * magenta];
  const black = k("blacks") * 0.15, range = Math.max(1 + k("whites") * 0.25 - black, 0.05);
  each((v, i) => ((v * 2 ** (k("exposure") * 2) + k("brightness") * 0.25) * balance[i] - black) / range);
  let l = luma(c);
  for (const [amount, weight] of [[k("highlights"), smooth(0.45, 1, l)], [k("shadows"), 1 - smooth(0, 0.55, l)]]) {
    each((v) => v + amount * 0.35 * weight * (amount > 0 ? 1 - v : v));
  }
  each((v) => (v - 0.5) * (1 + k("contrast")) + 0.5);
  l = luma(c);
  const chroma = Math.hypot(...c.map((v) => v - l));
  const sat = 1 + k("saturation") + k("vibrance") * (1 - smooth(0, 0.5, chroma));
  each((v) => l + (v - l) * sat);
  if (adjust.hue !== 0) c = hueRotate(c, (adjust.hue / 180) * Math.PI);
  if (tone && tone.amount > 0) {
    const t = luma(c.map(clamp01) as Rgb);
    each((v, i) => v + ((tone.shadows[i] - 0.5) * (1 - t) + (tone.highlights[i] - 0.5) * t) * 0.6 * tone.amount);
  }
  c = gradeStages(c, grade, lut, curves);
  each((v) => clamp01(v + (0.12 + v * 0.82 - v) * k("fade")));
  return c;
}

export interface GradeCube {
  lut: Lut;
  /** What the clip's picture has that a LUT cannot hold, in words. */
  leftOut: string[];
  /** Its color is animated: the LUT is one moment of it. */
  moving: boolean;
}

/** A clip's color at frame r (from its start) as a LUT, or null when it has
 * none. `file` is the parsed table of the LUT the clip itself uses. */
export function gradeCube(p: Project, clip: GradedClip, r: number, file?: Lut): GradeCube | null {
  const { adjust, tone } = resolveAdjust(clip, r);
  const grade = resolveGrade(p, clip, r);
  if (grade?.lut && !file) throw new Error("The LUT this clip uses could not be read, so its color cannot be exported.");
  const curves = grade?.curves && bakeCurves(grade.curves);
  const lut = identityLut("3d", LUT_POINTS);
  let changed = false;
  for (let i = 0; i < lut.data.length; i += 3) {
    const from: Rgb = [lut.data[i], lut.data[i + 1], lut.data[i + 2]];
    const to = adjustRgb(from, adjust, tone, grade, file, curves);
    changed ||= to.some((v, ch) => Math.abs(v - from[ch]) > 1e-4);
    lut.data.set(to, i);
  }
  if (!changed) return null;
  const leftOut = [
    ...NOT_COLOR.filter((k) => adjust[k] !== 0),
    ...(masksOf(clip).length ? ["the mask"] : []),
    ...("effects" in clip && clip.effects.some((e) => e.enabled) ? ["effects"] : []),
    ...(clip.type === "adjustment" && clip.opacity < 1 ? ["the layer's opacity"] : []),
  ];
  const moving = Object.entries(clip.keyframes ?? {}).some(([path, keys]) => path.startsWith("adjust.") && !NOT_COLOR.some((k) => path === `adjust.${k}`) && keys.length > 1);
  return { lut, leftOut, moving };
}
