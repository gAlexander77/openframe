import { useState, type CSSProperties } from "react";
import { Check, CircleAlert, ListVideo } from "../icons";
import { APP_NAME } from "../lib/brand";
import { formatEta } from "../lib/export";
import { platform } from "../platform";
import { cancelQueued, clearFinished, forgetStopped, isStopped, isUnfinished, resumeStopped, useExportQueue, type QueuedExport } from "../state/exportQueue";
import { toast } from "../state/toast";
import { Dialog } from "./Dialog";
import "./export.css";

/** The export queue (ADR-168) in the title bar, on Home as in the editor:
 * how far it is, and on a click every export in it. Nothing while empty. */
export function ExportQueueButton() {
  const list = useExportQueue();
  const [open, setOpen] = useState(false);
  if (!list.length) return null;
  const stopped = list.filter(isStopped), queued = list.filter((x) => !isStopped(x));
  const running = queued.findIndex((x) => x.state === "running");
  const left = queued.filter(isUnfinished).length;
  const failed = list.filter((x) => x.state === "failed").length;
  const text =
    running >= 0 ? `Exporting ${running + 1} of ${queued.length} · ${Math.floor(queued[running].fraction * 100)}%`
    : left ? `${left} waiting to export`
    : stopped.length ? `${stopped.length} left to export`
    : failed ? `${failed} not exported`
    : "Exports finished";
  return (
    <>
      <button className="btn ghost queue-btn" data-tip="Show the export queue" onClick={() => setOpen(true)}>
        {left || stopped.length ? <ListVideo size={14} /> : failed ? <CircleAlert size={14} /> : <Check size={14} />} <span className="num">{text}</span>
      </button>
      {open && (
        <Dialog title="Export queue" className="queue-dialog" onClose={() => setOpen(false)}>
          <p className="lib-hint">Each exports its project as it was when you added it: later edits are not in the file. Go on editing or open another project meanwhile{platform.keptExports ? `. Those not finished when ${APP_NAME} closes are here next time.` : `, but keep ${APP_NAME} open.`}</p>
          <ul className="queue-list">
            {list.map((x) => <Item key={x.jobId} x={x} />)}
          </ul>
          <footer>
            <button className="btn ghost" disabled={left === queued.length} onClick={() => { clearFinished(); if (!left && !stopped.length) setOpen(false); }}>Clear finished</button>
            {stopped.length > 1 && <button className="btn" onClick={async () => { for (const x of stopped) await resumeStopped(x.jobId); }}>Export the {stopped.length} left</button>}
            <button className="btn primary" onClick={() => setOpen(false)}>Close</button>
          </footer>
        </Dialog>
      )}
    </>
  );
}

const STATES: Record<QueuedExport["state"], string> = { waiting: "Waiting", running: "Exporting", done: "Done", failed: "Not exported", canceled: "Canceled", stopped: "Not finished" };

function Item({ x }: { x: QueuedExport }) {
  const pct = Math.floor(x.fraction * 100);
  return (
    <li className={`queue-item ${x.state}`}>
      <div className="queue-text">
        <strong data-tip={x.name}>{x.name}</strong>
        <span className="num">{x.detail}</span>
      </div>
      <span className="queue-state num">{STATES[x.state]}{x.state === "running" ? ` · ${pct}% · ${formatEta(x.eta)}` : ""}</span>
      {isUnfinished(x) && <button className="btn" aria-label={`Cancel ${x.name}`} onClick={() => cancelQueued(x.jobId)}>Cancel</button>}
      {isStopped(x) && (
        <span className="queue-actions">
          <button className="btn" aria-label={`Export ${x.name}`} onClick={() => void resumeStopped(x.jobId)}>Export</button>
          <button className="btn ghost" aria-label={`Remove ${x.name}`} onClick={() => void forgetStopped(x.jobId)}>Remove</button>
        </span>
      )}
      {x.reveal && <button className="btn" onClick={() => void x.reveal!.run().catch((e) => toast(`Couldn't open it: ${e instanceof Error ? e.message : e}`, "error"))}>{x.reveal.label}</button>}
      {x.state === "running" && <div className="queue-bar" role="progressbar" aria-label={x.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} style={{ "--p": x.fraction } as CSSProperties} />}
      {x.message && <p role={x.state === "failed" || isStopped(x) ? "alert" : undefined}>{x.message}</p>}
    </li>
  );
}
