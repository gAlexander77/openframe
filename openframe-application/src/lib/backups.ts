// Earlier versions of a project (ADR-172): which saves are kept as
// versions, which of those go again, and how one differs from what is open.
// "Backup" in code and tool names, since lib/versions.ts is an ad's other
// shapes; "earlier version" in the app.

/** One kept version, newest first in every list. */
export interface Backup {
  /** When its last edit was (ms): its name on disk, too. */
  at: number;
  /** The project file's size. */
  bytes: number;
  /** Seconds. */
  duration?: number;
  clips?: number;
  /** Small JPEG data URL of a frame, when one was saved. */
  thumbnail?: string;
  /** The covers its picture was made with (projectSummary). */
  covers?: string;
  /** Kept because an earlier version was restored over it. */
  restore?: boolean;
}

/** A version as the platform finds it: its file, and what was written about
 * it (anything, or nothing, when that part is damaged). */
export function backupOf(at: number, bytes: number, about: unknown): Backup {
  const s = (about && typeof about === "object" ? about : {}) as Record<string, unknown>;
  return {
    at,
    bytes,
    ...(typeof s.duration === "number" ? { duration: s.duration } : {}),
    ...(typeof s.clips === "number" ? { clips: s.clips } : {}),
    ...(typeof s.thumbnail === "string" ? { thumbnail: s.thumbnail } : {}),
    ...(typeof s.covers === "string" ? { covers: s.covers } : {}),
    ...(s.restore === true ? { restore: true } : {}),
  };
}

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
/** Edits closer together than this share a version. */
export const BACKUP_EVERY = 5 * MINUTE;
/** The most one project's versions take on disk. A project file is tens to
 * hundreds of kilobytes, so the count below is reached long before. */
export const BACKUP_BYTES = 50 << 20;
const DAYS = 30;

/**
 * Is the save about to be replaced (last edited at `saved`) worth keeping?
 * When five minutes of edits passed since the `newest` version, and when it
 * stood for five minutes: how a sitting ended is always kept.
 */
export const backupDue = (saved: number, newest: number, now: number) => saved > newest && Math.max(saved - newest, now - saved) >= BACKUP_EVERY;

/**
 * The versions that go: all of the last two hours stay, then the last one of
 * each hour for two days, then the last one of each day, for the newest
 * thirty days that have one (however long ago), within BACKUP_BYTES. What a
 * restore replaced is not thinned with its hour. The newest always stays.
 */
export function backupsToDrop(all: Pick<Backup, "at" | "bytes" | "restore">[], now: number): number[] {
  const slots = new Set<string>(), drop: number[] = [];
  let bytes = 0, days = 0;
  for (const b of [...all].sort((x, y) => y.at - x.at)) {
    const age = now - b.at;
    const daily = age >= 2 * DAY;
    const slot = age < 2 * HOUR || b.restore ? `${b.at}` : daily ? `d${Math.floor(b.at / DAY)}` : `h${Math.floor(b.at / HOUR)}`;
    if (slots.size && (slots.has(slot) || bytes + b.bytes > BACKUP_BYTES || (daily && days >= DAYS))) {
      drop.push(b.at);
      continue;
    }
    slots.add(slot);
    bytes += b.bytes;
    if (daily) days++;
  }
  return drop;
}

/** How a version differs from what is there now: "3 clips fewer, 12 s
 * longer". Empty when what it holds is not known (a damaged summary). */
export function backupDiffers(b: { clips?: number; duration?: number }, now: { clips?: number; duration?: number }): string {
  if (b.duration === undefined) return "";
  const parts: string[] = [];
  if (b.clips !== undefined && now.clips !== undefined && b.clips !== now.clips) {
    const n = Math.abs(b.clips - now.clips);
    parts.push(`${n} ${n === 1 ? "clip" : "clips"} ${b.clips > now.clips ? "more" : "fewer"}`);
  }
  if (now.duration !== undefined) {
    const d = Math.abs(b.duration - now.duration);
    if (d >= 0.05) parts.push(`${d < 10 ? +d.toFixed(1) : Math.round(d)} s ${b.duration > now.duration ? "longer" : "shorter"}`);
  }
  return parts.join(", ") || "Same length and clips";
}