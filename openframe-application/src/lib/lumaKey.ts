// The luma key (ADR-167): the dark or the bright part of a picture made
// transparent, for what was filmed on black (smoke, sparks, ink, light
// leaks) or drawn on white paper. The layer shader does the keying
// (engine/shaders.ts); this is what the plan, the loader and the commands
// need, and the chroma key's keyframes, which nothing read before.

import { paramAt } from "./keyframes";
import type { ChromaKey, LumaKey, VisualClip } from "./project/types";

/** A new luma key: clears video black with its noise, and paper that is
 * not quite white, then lets the rest in as slowly as it brightens. A
 * quicker one shows a glow's dim parts as gray (ADR-167). */
export const LUMA_DEFAULT: LumaKey = { enabled: true, threshold: 0.05, softness: 1 };

/** The numbers that keyframe, as lumaKey.<name> and chromaKey.<name>. */
export const LUMA_PARAMS = ["threshold", "softness"] as const;
export const CHROMA_PARAMS = ["similarity", "smoothness", "spill"] as const;

/** A luma key from untrusted JSON: numbers defaulted and clamped;
 * undefined when it is not one. */
export function cleanLumaKey(raw: unknown): LumaKey | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const r = raw as Record<string, unknown>;
  const unit = (k: (typeof LUMA_PARAMS)[number]) => (typeof r[k] === "number" && Number.isFinite(r[k]) ? Math.min(1, Math.max(0, r[k])) : LUMA_DEFAULT[k]);
  return { enabled: r.enabled !== false, threshold: unit("threshold"), softness: unit("softness"), ...(r.invert === true ? { invert: true } : {}) };
}

/** The clip's keys at clip frame `r`, keyframes applied; one that is off or
 * absent is undefined, and the stored object is kept when nothing on it is
 * animated. */
export function resolveKeys(clip: VisualClip, r: number): { chromaKey?: ChromaKey; lumaKey?: LumaKey } {
  const at = <T extends object>(field: string, key: T, names: readonly (keyof T & string)[]): T => {
    const keyed = names.filter((k) => clip.keyframes?.[`${field}.${k}`]?.length);
    return keyed.length ? { ...key, ...Object.fromEntries(keyed.map((k) => [k, paramAt(clip, `${field}.${k}`, r)])) } : key;
  };
  return {
    ...(clip.chromaKey?.enabled ? { chromaKey: at("chromaKey", clip.chromaKey, CHROMA_PARAMS) } : {}),
    ...(clip.lumaKey?.enabled ? { lumaKey: at("lumaKey", clip.lumaKey, LUMA_PARAMS) } : {}),
  };
}
