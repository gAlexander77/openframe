import { expect, it } from "vitest";
import { BACKUP_BYTES, backupDiffers, backupDue, backupOf, backupsToDrop, type Backup } from "./backups";

const MIN = 60_000, HOUR = 60 * MIN, DAY = 24 * HOUR;
const now = Date.UTC(2026, 11, 24, 18, 30);
const b = (at: number, more: Partial<Backup> = {}): Backup => ({ at, bytes: 1000, ...more });

/** An editing day through the two rules, a save every `step`. */
function edit(from: number, to: number, step: number, kept: Backup[] = []) {
  let saved = kept[0]?.at ?? 0;
  for (let t = from; t <= to; t += step) {
    if (saved && backupDue(saved, kept[0]?.at ?? 0, t)) {
      kept = [b(saved), ...kept];
      const gone = new Set(backupsToDrop(kept, t));
      kept = kept.filter((x) => !gone.has(x.at));
    }
    saved = t;
  }
  return { kept, saved };
}

it("still has what an hour ago looked like, after an hour of saving every ten seconds", () => {
  const { kept } = edit(now - 3 * HOUR, now, 10_000);
  const before = kept.filter((x) => x.at <= now - HOUR);
  expect(now - HOUR - before[0].at).toBeLessThanOrEqual(5 * MIN);
  // Five minutes apart for two hours, hourly before that.
  expect(kept.length).toBeGreaterThanOrEqual(24);
  expect(kept.length).toBeLessThanOrEqual(28);
});

it("keeps how a sitting ended, however short its last stretch was", () => {
  const { kept, saved } = edit(now - DAY, now - DAY + 12 * MIN, 10_000);
  // Two minutes after the last version, the app is closed; the next edit is a day later.
  expect(saved - kept[0].at).toBeLessThan(5 * MIN);
  expect(backupDue(saved, kept[0].at, now)).toBe(true);
  // One already kept is not kept again.
  expect(backupDue(saved, saved, now)).toBe(false);
});

it("thins to hours, then days, and keeps the newest of each", () => {
  const day = Date.UTC(2026, 11, 10);
  const all = [b(now - MIN), b(now - 30 * HOUR), b(now - 30 * HOUR - MIN), b(day + 9 * HOUR), b(day + 15 * HOUR)];
  expect(backupsToDrop(all, now)).toEqual([now - 30 * HOUR - MIN, day + 9 * HOUR]);
});

it("does not lose a project left alone for a year", () => {
  const old = Array.from({ length: 40 }, (_, i) => b(now - 365 * DAY - i * DAY));
  const drop = backupsToDrop(old, now);
  expect(drop).toHaveLength(10);
  expect(drop).not.toContain(old[0].at);
});

it("does not thin away what a restore replaced", () => {
  const all = [b(now - 5 * HOUR), b(now - 5 * HOUR - MIN, { restore: true }), b(now - 5 * HOUR - 2 * MIN)];
  expect(backupsToDrop(all, now)).toEqual([now - 5 * HOUR - 2 * MIN]);
});

it("stays within its size, but always has the newest", () => {
  const big = [0, 1, 2, 3].map((i) => b(now - i * 5 * MIN, { bytes: BACKUP_BYTES / 2 }));
  expect(backupsToDrop(big, now)).toEqual([big[2].at, big[3].at]);
  expect(backupsToDrop([b(now, { bytes: BACKUP_BYTES * 2 })], now)).toEqual([]);
});

it("says in plain numbers how a version differs", () => {
  expect(backupDiffers({ clips: 3, duration: 10 }, { clips: 5, duration: 22.4 })).toBe("2 clips fewer, 12 s shorter");
  expect(backupDiffers({ clips: 6, duration: 12.25 }, { clips: 5, duration: 10 })).toBe("1 clip more, 2.3 s longer");
  expect(backupDiffers({ clips: 5, duration: 10 }, { clips: 5, duration: 10.01 })).toBe("Same length and clips");
  // Saved before clips were counted: its length still says something.
  expect(backupDiffers({ duration: 10 }, { clips: 5, duration: 20 })).toBe("10 s shorter");
  // A damaged summary: nothing is known, so nothing is claimed.
  const damaged = backupOf(7, 100, "cut sh");
  expect(damaged).toEqual({ at: 7, bytes: 100 });
  expect(backupDiffers(damaged, { clips: 5, duration: 20 })).toBe("");
  // Its picture is shown only when it was made with the covers of now.
  expect(backupOf(7, 100, { thumbnail: "x", covers: "a 2" })).toMatchObject({ thumbnail: "x", covers: "a 2" });
});