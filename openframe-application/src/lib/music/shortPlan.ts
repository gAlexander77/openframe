// What the render tests share. They are seconds of work each, so they are
// split over files: vitest gives each file a worker of its own.

import { planMusic, type MusicRequest } from "./arrange";

export const RATE = 24000;
export const short = (style: MusicRequest["style"], extra: Partial<MusicRequest> = {}) => planMusic({ style, seed: 11, sections: [{ name: "intro", bars: 2 }, { name: "build", bars: 2 }, { name: "drop", bars: 4 }, { name: "outro", bars: 2 }], ...extra });
