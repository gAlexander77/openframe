// The shots found in video files, kept between sessions: finding them takes
// seconds a file (ADR-160), and check_project can only point at a flash of
// another shot in a file whose cuts it knows (ADR-162).

import type { Asset } from "../lib/project/types";
import type { FileShot } from "./ai";

export interface ShotList {
  shots: FileShot[];
  /** Every cut, those too close together to make a shot too. */
  every: number[];
}

const KEY = "ve.shotLists";
/** Characters saved at most (28 minutes of fast cutting take 88,000): the
 * same storage holds the last edits of a window closed in a hurry
 * (state/project.ts). */
export const MOST = 400_000;

const load = (): [string, ShotList][] => {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(saved) ? saved.filter((x) => Array.isArray(x?.[1]?.shots) && Array.isArray(x[1].every)) : [];
  } catch {
    return [];
  }
};
const lists = new Map(load());

type File = Pick<Asset, "src" | "size" | "duration">;
/** `how`: the settings the cuts were found with. A file replaced by another
 * under the same name is a new file. */
const keyOf = (a: File, how: unknown) => JSON.stringify([a.src, a.size, a.duration, how]);

export const shotListOf = (a: File, how: unknown): ShotList | undefined => lists.get(keyOf(a, how));

export function keepShotList(a: File, how: unknown, list: ShotList): void {
  lists.set(keyOf(a, how), list);
  const saved = [...lists];
  while (JSON.stringify(saved).length > MOST) saved.shift();
  try {
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Kept for this session only.
  }
}