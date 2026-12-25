// Which two frames of a file an in-between picture is made from (optical
// flow, ADR-163). Filmed footage moves on every frame, so it is the frame
// before and the one after. Film copied to video, a screen recording
// or a render at half the rate holds a picture for several: there nothing
// moves between neighbors and everything moves at the next different one, so
// the picture has to travel from one to the next over the whole hold.

/** Frames are compared as gray pictures this size. */
export const HELD_W = 160, HELD_H = 90;

/** Whether two small gray pictures (HELD_W x HELD_H) show the same picture:
 * no more than a few pixels differ by more than a compressor's noise. A few
 * is a share of the picture a talking mouth is well past. */
export function samePicture(a: Uint8Array, b: Uint8Array): boolean {
  let moved = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    if ((d > 7 || d < -7) && ++moved > 2) return false;
  }
  return true;
}

/** Frames a motion may span: a sixth of a second, so pictures held for up to
 * four frames of 24. A longer hold is meant to stand still: it does, and
 * moves to the next picture over its last sixth of a second. */
export const flowReach = (fps: number) => Math.max(2, Math.round(fps / 6));

/** The frames to draw between at `pos` (in source frames) and how far along.
 * `changed(n)`: frame n differs from frame n - 1. */
export function inBetween(pos: number, reach: number, changed: (n: number) => boolean): { from: number; to: number; w: number } {
  const i = Math.floor(pos + 1e-6);
  let to = i + 1;
  while (to <= i + reach && !changed(to)) to++;
  // Nothing new in reach: neighbors, whose motion (if any) is too small to
  // have counted as a change.
  if (to > i + reach) return { from: i, to: i + 1, w: Math.max(0, pos - i) };
  let from = i;
  while (from > to - reach && from > 0 && !changed(from)) from--;
  return { from, to, w: Math.max(0, pos - from) / (to - from) };
}