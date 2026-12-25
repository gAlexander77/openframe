import { useEffect, useRef, useState } from "react";
import { Clapperboard, RotateCcw } from "../icons";
import { backupDiffers, BACKUP_EVERY } from "../lib/backups";
import { formatDuration } from "../lib/time";
import { listBackups, restoreBackup } from "../state/project";
import { toast } from "../state/toast";
import { Dialog } from "./Dialog";

const DAY = 86_400_000;
const midnight = (t: number) => new Date(t).setHours(0, 0, 0, 0);

/** "Today 14:32", "Yesterday 9:05", "Dec 20, 18:11". */
function when(t: number): string {
  const time = new Date(t).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
  // Rounded: a day the clocks change on is not 24 hours long.
  const days = Math.round((midnight(Date.now()) - midnight(t)) / DAY);
  if (days === 0) return `Today ${time}`;
  if (days === 1) return `Yesterday ${time}`;
  return `${new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", ...(days > 300 ? { year: "numeric" } : {}) })}, ${time}`;
}

const holds = (b: { clips?: number; duration?: number }) =>
  [b.duration === undefined ? "Length not known" : b.duration ? formatDuration(b.duration) : "Empty", b.clips !== undefined && `${b.clips} ${b.clips === 1 ? "clip" : "clips"}`];

/** File > Earlier versions, and the same in a project's menu on Home
 * (ADR-172). */
export function BackupsDialog({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const [list, setList] = useState<Awaited<ReturnType<typeof listBackups>> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const open = useRef(true);
  const failed = (e: unknown) => {
    const text = e instanceof Error ? e.message : String(e);
    // Restoring from Home opens the project, and this goes with Home.
    if (open.current) setError(text);
    else toast(text, "error");
  };
  useEffect(() => {
    open.current = true;
    void listBackups(id).then(setList, failed);
    return () => {
      open.current = false;
    };
  }, [id]);
  const restore = async (at: number) => {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await restoreBackup(id, at);
      onClose();
    } catch (e) {
      failed(e);
    } finally {
      setBusy(false);
    }
  };
  const picture = (src?: string) => <span className="trash-thumb">{src ? <img src={src} alt="" /> : <Clapperboard size={16} strokeWidth={1.3} />}</span>;
  return (
    <Dialog title="Earlier versions" className="backups-dialog" busy={busy} onClose={onClose}>
      <p className="home-trash-note">
        One is kept about every {BACKUP_EVERY / 60_000} minutes while you edit “{name}”: all of the last two hours, then one an hour, then one a day. A version holds the edit, not the media files.
      </p>
      {error && <p className="dialog-error" role="alert">{error}</p>}
      {list && (
        <ul className="trash-list">
          <li className="trash-row">
            {picture(list.now.thumbnail)}
            <span className="trash-info">
              <strong>As it is now</strong>
              <span className="project-meta num">{holds(list.now).filter(Boolean).join(" · ")}</span>
            </span>
          </li>
          {list.versions.map((b) => (
            <li key={b.at} className="trash-row">
              {picture(b.thumbnail)}
              <span className="trash-info">
                <strong className="num">
                  {when(b.at)}
                  {b.restore ? ", before a restore" : ""}
                </strong>
                <span className="project-meta num">{[...holds(b), backupDiffers(b, list.now)].filter(Boolean).join(" · ")}</span>
              </span>
              {/* Never disabled: with the focus on it Escape would do nothing after a failure. */}
              <button className="btn" aria-disabled={busy} aria-label={`Restore the version from ${when(b.at)}`} onClick={() => void restore(b.at)}>
                <RotateCcw size={13} /> Restore
              </button>
            </li>
          ))}
        </ul>
      )}
      {list && !list.versions.length && <p className="lib-hint">No earlier versions yet.</p>}
      {list && list.versions.length > 0 && <p className="home-trash-note">Restoring keeps the project as it is now as a version too, and undo takes it back.</p>}
    </Dialog>
  );
}
