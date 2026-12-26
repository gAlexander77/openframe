// What set_param accepts (ADR-152). It wrote any number at any path: a length
// of 90.5 or -3 overlapped the clip after it and the saved file did not
// reopen, a misspelled path was reported as set, and a crop of 5 left no
// picture. Fields that move other clips have their own commands, named here.

import { animates, animatablePaths } from "./animatable";
import { EFFECTS } from "./catalog";
import { MIN_CROP, validCrop } from "./crop";
import { didYouMean } from "./didYouMean";
import { setPath } from "./keyframes";
import { normalizeClip } from "./project/defaults";
import type { Clip } from "./project/types";
import { TILT_MAX } from "./tilt";

/** The parts of a JSON schema the title's look is read from. */
interface Look {
  properties?: Record<string, Look>;
  minimum?: number;
  maximum?: number;
  type?: string;
}

const OWNED: [RegExp, string][] = [
  [/^start$/, "move_clip"],
  [/^duration$/, "trim_clip"],
  [/^(in|imageIn)$/, "trim_clip mode slip"],
  [/^speed$/, "set_speed"],
  [/^speedCurve\./, "set_speed curve"],
  [/^transitionOut\./, "set_transition"],
  [/^anim(In|Out|Loop)\./, "set_animation"],
  [/^crossfade$/, "set_crossfade"],
  [/^anchor\./, "pin_to_footage"],
  [/^keyframes\./, "set_keyframes"],
  [/^counter\./, "set_text counter"],
  [/^cutout\./, "remove_background"],
  [/^deflicker\./, "clean_up_clip fix flicker"],
];

/** The command that sets this field and what must move with it, if any. */
export const ownerOf = (path: string) => OWNED.find(([re]) => re.test(path))?.[1];

const PERCENT = [-100, 100] as const, UNIT = [0, 1] as const;

function rangeOf(clip: Clip, path: string, look: Look): readonly [number, number] | null {
  const effect = /^effects\.([^.]+)\.(.+)$/.exec(path);
  if (effect) {
    const def = "effects" in clip ? EFFECTS[clip.effects.find((e) => e.id === effect[1])?.type ?? ""]?.params[effect[2]] : undefined;
    return def ? [def.min, def.max] : null;
  }
  if (path.startsWith("style.")) {
    const s = path.split(".").slice(1).reduce<Look | undefined>((at, k) => at?.properties?.[k], look);
    return s?.type === "number" ? [s.minimum ?? -Infinity, s.maximum ?? Infinity] : null;
  }
  if (path === "opacity" || path === "adjust.lut.intensity" || path === "adjust.colorize.amount" || path === "filter.intensity" || /^(chromaKey|lumaKey)\./.test(path)) return UNIT;
  if (path === "volume" || path === "transform.scale" || path === "transform.scaleY") return [0, Infinity];
  if (path === "pan") return [-1, 1];
  if (path === "transform.rotateX" || path === "transform.rotateY") return [-TILT_MAX, TILT_MAX];
  if (/^eq\./.test(path)) return [-12, 12];
  if (path === "canvas.amount" || path === "denoise.amount" || /^adjust\.(fade|sharpen|vignette|grain)$/.test(path)) return [0, 100];
  if (path.startsWith("adjust.") || path === "lens.amount") return PERCENT;
  if (path === "fadeIn" || path === "fadeOut") return [0, Math.floor(clip.duration / 2)];
  return null;
}

/** Every number the clip holds, by path, and what animates on it. */
function known(clip: Clip): string[] {
  const out: string[] = [];
  const walk = (o: object, at: string) => {
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === "number") out.push(at + k);
      else if (v && typeof v === "object" && !Array.isArray(v)) walk(v, `${at}${k}.`);
    }
  };
  walk(clip, "");
  return [...out.filter((x) => !ownerOf(x)), ...animatablePaths(clip).filter((x) => !x.includes("<"))];
}

/** The path a wrong one most likely meant: a near spelling, or the last
 * part of one ("scale" for transform.scale). */
export function meantPath(clip: Clip, path: string): string | undefined {
  const paths = known(clip);
  return didYouMean(path, paths) ?? paths.find((x) => x.endsWith(`.${path}`));
}

/** What stands at `path`; the parts of a list go by id, as setPath's do. */
const numberAt = (c: Clip, path: string) => path.split(".").reduce<unknown>((o, k) => (Array.isArray(o) ? o.find((e) => e.id === k) : o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), c);

/**
 * Why `value` cannot stand at `path` (as stored), or null when it can.
 * `now` is what stands there: a path that holds nothing and that nothing
 * reads is unknown. A range not listed above is the file loader's: a number
 * it would change on opening is refused, so what is set is what reopens.
 */
export function paramProblem(clip: Clip, path: string, value: number, now: unknown, look: Look, lutIds: Set<string>): string | null {
  if (!Number.isFinite(value)) return `${path} needs a number`;
  const range = rangeOf(clip, path, look);
  const optional = path === "crop.feather" || (path.startsWith("style.") && range) || (/^eq\.(low|mid|high)$/.test(path) && "volume" in clip);
  if (now === undefined && !optional && !animates(clip, path)) {
    const meant = meantPath(clip, path);
    return `unknown parameter ${path}${meant ? `; did you mean ${meant}?` : ` on a ${clip.type} clip`}`;
  }
  if (path === "style.bend" && clip.type === "text" && clip.style.vertical) return "a vertical title does not bend: set_text style {\"vertical\": \"none\", \"bend\": ...} writes it across, bent";
  if (path === "fadeIn" || path === "fadeOut") {
    if (!Number.isInteger(value) || value < 0 || value > range![1]) return `${path} is whole frames here, 0..${range![1]} (half the clip): set_fades takes seconds`;
    return null;
  }
  if (range && (value < range[0] || value > range[1])) {
    return `${path} is ${range[1] === Infinity ? `${range[0]} or more` : range[0] === -Infinity ? `${range[1]} or less` : `${range[0]}..${range[1]}`}, not ${value}`;
  }
  if (path.startsWith("crop.") && path !== "crop.feather" && "crop" in clip && !validCrop({ ...clip.crop, [path.slice(5)]: value })) {
    return `${path} ${value} leaves no picture: each side is 0 or more, and opposite sides together at most ${1 - MIN_CROP}`;
  }
  if (range || path.startsWith("effects.")) return null;
  const read = numberAt(normalizeClip(setPath(clip, path, value), "clip", lutIds), path);
  // A part left out for being at its default (no radius, fully drawn).
  if (read === undefined && (value === 0 || value === 1)) return null;
  if (typeof read === "number" && Math.abs(read - value) < 1e-9) return null;
  return `${path} ${value} is out of range${typeof read === "number" ? `: the closest it takes is ${read}` : ""}`;
}
