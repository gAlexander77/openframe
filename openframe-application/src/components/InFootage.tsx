import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { mediaName } from "../lib/mediaKind";
import type { Asset } from "../lib/project/types";
import { shotTime } from "../lib/shotlog";
import { formatDuration } from "../lib/time";
import { searchShotLogs } from "../state/shotlog";
import { useEditor } from "../state/store";
import { hearFiles, notHeard, recallHeard, searchHeard, speechFiles, transcribing, useTranscriptVersion } from "../state/transcript";
import { SourceMonitor } from "./SourceMonitor";
import "./shotlog.css";

/** By the file's id: it may be renamed or starred while the results show. */
interface Row { asset: string; start: number; end: number; text: string }
const MOST = 30;

/** Under the Media search: where the footage says it, and where its shot logs
 * show it (ADR-189). `files` are those the panel's other filters leave; `none`
 * is what the panel says when no name matches, for when nothing else does. */
export function InFootage({ query, files, none }: { query: string; files: Asset[]; none: ReactNode }) {
  const version = useTranscriptVersion();
  const assets = useEditor((s) => s.project.assets);
  const [open, setOpen] = useState<Row>();
  const [seen, setSeen] = useState<Row[]>([]);
  const speech = useRef<HTMLElement>(null);
  // A file put in place of another keeps its id.
  const key = files.map((a) => `${a.id} ${a.src}`).join("\n"), talking = speechFiles(files), waiting = notHeard(files);
  useEffect(() => void recallHeard(talking), [key]);
  // The logs are read from disk when there are many: not at every key press.
  useEffect(() => {
    let live = true;
    const wait = setTimeout(() => void searchShotLogs(files.filter((a) => a.hasVideo), query, MOST)
      .then(({ moments }) => { if (live) setSeen(moments.map((m) => ({ asset: m.asset, start: m.start, end: m.end, text: m.action }))); })
      .catch(() => { if (live) setSeen([]); }), 200);
    return () => { live = false; clearTimeout(wait); };
  }, [key, query]);
  const said = useMemo(() => searchHeard(talking, query), [key, query, version]);
  const heard = talking.length - waiting.length;
  const rows = (list: Row[]) => list.flatMap((m) => {
    const a = files.find((x) => x.id === m.asset);
    return a ? [(
      <button className="shotlog-moment" key={`${m.asset}:${m.start}`} data-tip="Open in the Source monitor" onClick={() => setOpen(m)}>
        <span className="shotlog-time">{mediaName(a)}, {shotTime(m.start)}</span>{" "}
        <strong>{m.text}</strong>
      </button>
    )] : [];
  });
  const listen = async () => {
    if (transcribing()) return;
    await hearFiles(waiting.map((w) => w.asset));
    // The button is gone once all is heard: the keyboard goes on from the results.
    if (document.activeElement === document.body) speech.current?.focus();
  };
  const opened = open && assets.find((a) => a.id === open.asset);
  return (
    <>
      {!said.length && !seen.length && none}
      {talking.length > 0 && (
        <section className="lib-section" aria-label="Said in the footage" ref={speech} tabIndex={-1}>
          <h4 className="lib-group">Said in the footage</h4>
          <div className="shotlog-moments">
            {/* The words' times are good to about a tenth of a second. */}
            {rows(said.slice(0, MOST).map((m) => ({ asset: m.asset, start: Math.max(0, m.start - 0.1), end: m.end + 0.15, text: m.said })))}
            {said.length > MOST && <p className="lib-hint">The best {MOST} of {said.length}. More words find fewer.</p>}
            {!said.length && heard > 0 && <p className="lib-hint">Not said in the {heard === 1 ? "file" : `${heard} files`} heard so far.</p>}
            {waiting.length > 0 && (
              <button className="btn" aria-disabled={transcribing()} data-tip="Heard on this computer, once for each file" onClick={() => void listen()}>
                Listen to {waiting.length === 1 ? "1 file" : `${waiting.length} files`} ({formatDuration(waiting.reduce((n, w) => n + w.seconds, 0))})
              </button>
            )}
          </div>
        </section>
      )}
      {seen.length > 0 && (
        <section className="lib-section" aria-label="Seen in the footage">
          <h4 className="lib-group">Seen in the footage</h4>
          <div className="shotlog-moments">{rows(seen)}</div>
        </section>
      )}
      {open && opened && <SourceMonitor key={`${open.asset}:${open.start}`} asset={opened} initialTime={open.start} initialIn={open.start} initialOut={Math.min(opened.duration, open.end)} onClose={() => setOpen(undefined)} />}
    </>
  );
}
