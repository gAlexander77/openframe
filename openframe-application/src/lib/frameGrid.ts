// Where a file's frames are, for whatever works between two of them (frame
// blending, optical flow): frame n starts at n / rate + shift seconds.
import { FPS_PRESETS, fpsValue } from "./time";

/** A measured rate, exactly: 29.973 over a file's first packets, whose times
 * are rounded to the millisecond, is 30000/1001. Taken as it is, frame 1,800
 * would be 0.2 of a frame off a minute in. The nearest two rates (24 and
 * 23.976) are 0.1% apart. */
export function exactRate(fps: number): number {
  for (const { fps: r } of FPS_PRESETS) if (Math.abs(fps / fpsValue(r) - 1) < 4e-4) return fpsValue(r);
  return fps;
}

/** How far a file's frames sit past whole frames, in seconds, from the source
 * time of any one of them: a file cut without encoding it again starts
 * anywhere in a frame. Undefined when they sit on them, within what
 * millisecond stamps can say. */
export function frameShift(time: number, fps: number): number | undefined {
  const rate = exactRate(fps), pos = time * rate, part = pos - Math.floor(pos);
  return part > 0.05 && part < 0.95 ? part / rate : undefined;
}

export interface FrameGrid {
  rate: number;
  /** A source time (seconds) in frames: 12.5 is halfway through frame 12. */
  at(time: number): number;
  /** A source time inside frame n, a quarter in, clear of both its edges. */
  time(n: number): number;
}

export function frameGrid(file: { fps?: number; frameShift?: number }): FrameGrid | null {
  if (!file.fps) return null;
  const rate = exactRate(file.fps), shift = file.frameShift ?? 0;
  return { rate, at: (time) => (time - shift) * rate, time: (n) => (n + 0.25) / rate + shift };
}