// Which tab the inspector shows: the one last picked for clips of that
// kind, or one an action asked for (Speed in the clip menu, a new effect).

import type { Clip } from "../lib/project/types";

export type Tab = "mask" | "video" | "audio" | "speed" | "animation" | "adjust" | "effects" | "text" | "captions" | "transition";

const kindOf = (c: Clip) => (c.type === "text" && c.caption ? "caption" : c.type);
const picked = new Map<string, Tab>();
/** The tab last picked for this kind of clip, for the next one selected. */
export const pickedTab = (c: Clip) => picked.get(kindOf(c));
export const pickTab = (c: Clip, t: Tab) => void picked.set(kindOf(c), t);

// A request waits for the clip's inspector if it is not showing yet (the
// menu selects the clip first).
let requested: Tab | null = null;
let effect: string | null = null;
const listeners = new Set<(t: Tab) => void>();

/** Show a tab of the selected clip's inspector; `effectId` is the effect
 * to bring into view there. */
export function showInspectorTab(t: Tab, effectId: string | null = null) {
  requested = t;
  effect = effectId;
  listeners.forEach((l) => l(t));
}

export function takeRequestedTab(): Tab | null {
  const t = requested;
  requested = null;
  return t;
}

export function onTabRequest(l: (t: Tab) => void) {
  const take = (t: Tab) => {
    requested = null;
    l(t);
  };
  listeners.add(take);
  return () => void listeners.delete(take);
}

/** Whether this is the effect to bring into view; true once. */
export function takeEffect(id: string): boolean {
  if (effect !== id) return false;
  effect = null;
  return true;
}
