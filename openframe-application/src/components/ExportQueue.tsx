import { useState, type CSSProperties } from "react";
import { Check, CircleAlert, ListVideo } from "../icons";
import { APP_NAME } from "../lib/brand";
import { formatEta } from "../lib/export";
import { cancelQueued, clearFinished, isUnfinished, useExportQueue, type QueuedExport } from "../state/exportQueue";
import { toast } from "../state/toast";
import { Dialog } from "./Dialog";
import "./export.css";

/** The export queue (ADR-168) in the title bar, on Home as in the editor:
 * how far it is, and on a click every export in it. Nothing while empty. */
export function ExportQueueButton() {
  const list = useExportQueue();
  const [open, setOpen] = useState(false);
  if (!list.length) return null;
  const running = list.findIndex((x) => x.state === "running");
  const left = list.filter(isUnfinished).length;
  const failed = list.filter((x) => x.state === "failed").length;
  const text =
    running >= 0 ? `Exporting ${running + 1} of ${list.length} · ${Math.floor(list[running].fraction * 100)}%`
    : left ? `${left} waiting to export`
    : failed ? `${failed} not exported`
    : "Exports finished";
  return (
    <>
      <button className="btn ghost queue-btn" data-tip="Show the export queue" onClick={() => setOpen(true)}>
        {left ? <ListVideo size={14} /> : failed ? <CircleAlert size={14} /> : <Check size={14} />} <span className="num">{text}</span>
      </button>
      {open && (
        <Dialog title="Export queue" className="queue-dialog" onClose={() => setOpen(false)}>
          <p className="lib-hint">Each exports its project as it was when you added it: later edits are not in the file. Go on editing or open another project meanwhile, but keep {APP_NAME} open.</p>
          <ul className="queue-list">
            {list.map((x) => <Item key={x.jobId} x={x} />)}
          </ul>
          <footer>
            <button className="btn ghost" disabled={left === list.length} onClick={() => { clearFinished(); if (!left) setOpen(false); }}>Clear finished</button>
            <button className="btn primary" onClick={() => setOpen(false)}>Close</button>
          </footer>
        </Dialog>
      )}
    </>
  );
}

const STATES: Record<QueuedExport["state"], string> = { waiting: "Waiting", running: "Exporting", done: "Done", failed: "Not exported", canceled: "Canceled" };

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
      {x.reveal && <button className="btn" onClick={() => void x.reveal!.run().catch((e) => toast(`Couldn't open it: ${e instanceof Error ? e.message : e}`, "error"))}>{x.reveal.label}</button>}
      {x.state === "running" && <div className="queue-bar" role="progressbar" aria-label={x.name} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} style={{ "--p": x.fraction } as CSSProperties} />}
      {x.message && <p role={x.state === "failed" ? "alert" : undefined}>{x.message}</p>}
    </li>
  );
}
