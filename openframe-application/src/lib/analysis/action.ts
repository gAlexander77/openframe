// Where a shot hits (ADR-162): the frames a ball is struck, a foot lands or
// something bursts. They come from the same per-frame scores the cuts are
// found in (scenes.ts), so listing them costs nothing more.
//
// An impact is a sudden change, not a large one: a fast pan scores high on
// every frame and hits nowhere. So a frame counts by how far it rises above
// the quarter second before it.

/** Seconds before a frame that it is compared with. */
const BEFORE = 0.25;
/** Two impacts closer than this are one: a flash and the shake after it. */
const APART = 0.3;
/** The least rise, in the units of the scores (0..255). */
const LEAST = 6;

/** A shot's strongest impacts, at most `limit`, in time order: source
 * seconds, rounded up so that the frame itself is on screen then. The
 * shot's own first frames are its cut, not an impact. */
export function impacts(times: ArrayLike<number>, scores: ArrayLike<number>, start: number, end: number, limit = 3): number[] {
  const found: { t: number; rise: number }[] = [];
  let lo = 0;
  for (let i = 1; i < times.length && times[i] < end - 1e-6; i++) {
    if (times[i] < start + 0.1) continue;
    while (times[lo] < Math.max(start + 1e-6, times[i] - BEFORE)) lo++;
    let most = 0, sum = 0;
    for (let j = lo; j < i; j++) (sum += scores[j]), (most = Math.max(most, scores[j]));
    // Against the highest frame before it too, softened: some footage holds
    // each picture for two or three frames, and every new one is a rise.
    const rise = scores[i] - Math.max(sum / Math.max(1, i - lo), most * 0.8);
    // Too soon after the cut to know what is usual in this shot: be twice as sure.
    if (rise >= (times[i] < start + BEFORE ? 2 * LEAST : LEAST)) found.push({ t: times[i], rise });
  }
  const kept: typeof found = [];
  for (const f of found.sort((a, b) => b.rise - a.rise)) if (kept.length < limit && kept.every((k) => Math.abs(k.t - f.t) >= APART)) kept.push(f);
  return kept.map((k) => Math.ceil(k.t * 1000 - 1e-6) / 1000).sort((a, b) => a - b);
}

/** The speeds, 0.4 to 2, at which every picture of a `source` fps file is
 * on screen for the same number of frames of a `project` fps timeline,
 * fastest first; none when normal speed already does. 24 fps film on a 30
 * fps timeline shows every fourth picture twice, which reads as a stutter in
 * a pan; at 1.25x it is one frame each. */
export function evenSpeeds(source: number, project: number): number[] {
  if (!(source > 0) || !(project > 0)) return [];
  const each = project / source, whole = Math.max(each, 1 / each);
  if (Math.abs(whole - Math.round(whole)) < 0.01) return [];
  return Array.from({ length: 10 }, (_, i) => +(each / (i + 1)).toFixed(3)).filter((s) => s >= 0.4 && s <= 2);
}