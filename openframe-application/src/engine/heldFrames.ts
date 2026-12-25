// Which frames of a file repeat the one before them, found as optical flow
// asks (ADR-163): a stretch of the file is decoded small once and one bit
// per frame kept, so every look at a frame gives the same pair, playing,
// scrubbing or exporting.
import { frameGrid, type FrameGrid } from "../lib/frameGrid";
import { flowReach, HELD_H, HELD_W, inBetween, samePicture } from "../lib/render/inBetween";
import type { Asset } from "../lib/project/types";
import { frameGrays } from "./analyze";

/** Frames found at a time: about a second. */
const STRETCH = 32;

export class HeldFrames {
  /** By stretch: 1 where a frame differs from the one before. */
  private stretches = new Map<number, Promise<Uint8Array>>();
  private stop = new AbortController();
  private grid: FrameGrid;
  private count: number;

  constructor(private asset: Asset) {
    this.grid = frameGrid({ ...asset, fps: asset.fps || 30 })!;
    this.count = asset.duration > 0 ? Math.ceil(asset.duration * this.grid.rate) : Infinity;
  }

  /** The source times to draw between at `pos` source frames, and how far
   * along. `back`: played backward, so the stretch before is found next. */
  async pair(pos: number, back = false): Promise<{ from: number; to: number; w: number }> {
    const reach = flowReach(this.grid.rate), i = Math.floor(pos + 1e-6);
    const first = Math.floor(Math.max(0, i - reach) / STRETCH), last = Math.floor(Math.min(i + reach, this.count - 1) / STRETCH);
    const found = await this.find(first, last);
    const next = back ? first - 1 : last + 1;
    if (next >= 0 && next * STRETCH < this.count) void this.find(next, next);
    const { from, to, w } = inBetween(pos, reach, (n) => n < this.count && !!found.get(Math.floor(n / STRETCH))?.[n % STRETCH]);
    return { from: this.grid.time(from), to: this.grid.time(to), w };
  }

  private async find(first: number, last: number) {
    const missing = [];
    for (let k = first; k <= last; k++) if (!this.stretches.has(k)) missing.push(k);
    if (missing.length) {
      const [k0, k1] = [missing[0], missing[missing.length - 1]];
      // Unreadable: every frame counts as new, which pairs neighbors.
      const run = this.read(k0 * STRETCH, (k1 + 1) * STRETCH).catch(() => new Uint8Array((k1 + 1 - k0) * STRETCH).fill(1));
      for (const k of missing) this.stretches.set(k, run.then((all) => all.subarray((k - k0) * STRETCH, (k + 1 - k0) * STRETCH)));
    }
    const out = new Map<number, Uint8Array>();
    for (let k = first; k <= last; k++) out.set(k, await this.stretches.get(k)!);
    return out;
  }

  /** Frames [from, to) of the file: which differ from the one before. */
  private async read(from: number, to: number): Promise<Uint8Array> {
    const out = new Uint8Array(to - from);
    let before: Uint8Array | null = null;
    await frameGrays(this.asset, Math.max(0, this.grid.time(from - 1)), this.grid.time(to - 0.5), HELD_W, HELD_H, (time, gray) => {
      // A file of uneven frame times has places no frame falls on: those
      // repeat, as the player shows them.
      const n = Math.round(this.grid.at(time)) - from;
      if (n >= 0 && n < out.length && before && !samePicture(before, gray)) out[n] = 1;
      before = gray;
    }, undefined, this.stop.signal);
    return out;
  }

  dispose() { this.stop.abort(); }
}