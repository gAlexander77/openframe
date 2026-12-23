// A style or a short being made (state/autoEdit.ts) changes the timeline in
// steps for a minute or more. An edit made in between would join its undo
// step, so the editor waits behind this, with the one thing left to do.

import { useWorking } from "../state/autoEdit";
import { Dialog } from "./Dialog";

export function WorkingDialog() {
  const now = useWorking();
  if (!now) return null;
  const pct = Math.round(now.progress * 100);
  return (
    <Dialog title={now.label} busy onClose={now.cancel}>
      <div className="cap-progress">
        <div className="cap-progress-text" role="status"><span>{now.text}…</span><span className="num">{pct}%</span></div>
        <div className="cap-bar" role="progressbar" aria-label={now.label} aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><span style={{ transform: `scaleX(${now.progress})` }} /></div>
        <p>Canceling leaves the timeline as it was.</p>
        <button type="button" className="btn ghost" onClick={now.cancel}>Cancel</button>
      </div>
    </Dialog>
  );
}
