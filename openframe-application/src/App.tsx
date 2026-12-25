import { useEffect, useState } from "react";
import { ExportDialog } from "./components/ExportDialog";
import { AssistantPanel } from "./components/AssistantPanel";
import { Home } from "./components/Home";
import { InspectorPanel } from "./components/inspector/Inspector";
import { LibraryPanel } from "./components/LibraryPanel";
import { DragGhost, Toasts } from "./components/Overlays";
import { PlayerPanel } from "./components/Player";
import { ScopesPanel } from "./components/Scopes";
import { ShortcutsDialog } from "./components/ShortcutsDialog";
import { PreferencesDialog } from "./components/PreferencesDialog";
import { WorkingDialog } from "./components/WorkingDialog";
import { Splitter } from "./components/Splitter";
import { Timeline } from "./components/Timeline";
import { TitleBar } from "./components/TitleBar";
import { Upload } from "./icons";
import { platform } from "./platform";
import { onHomeKeyDown, onKeyDown, provide } from "./state/actions";
import { dropped, takeFolders } from "./state/folders";
import { adoptAndImport, importFiles } from "./state/media";
import { projectWork } from "./state/projectWork";
import { useSession } from "./state/project";
import { assistantShare, canDock, dockColumns, DOCK, sideMax } from "./lib/dock";
import { DEFAULT_LAYOUT, toPixels, type Layout } from "./lib/layout";
import { setAssistantWidth, useAssistantValue } from "./state/assistant";
import { setLayout, useLayout } from "./state/layout";
import { useEditor } from "./state/store";
import "./components/shell.css";

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

export default function App() {
  // Proportions of the window (UX-30), so a bigger screen grows the panels.
  const shares = useLayout();
  const [win, setWin] = useState({ w: innerWidth, h: innerHeight });
  useEffect(() => {
    const on = () => setWin({ w: innerWidth, h: innerHeight });
    window.addEventListener("resize", on);
    return () => window.removeEventListener("resize", on);
  }, []);
  const layout = toPixels(shares, win.w, win.h);
  // The AI assistant docks as a column the editor makes room for
  // (ADR-064); null while it is closed. The editor then lays out as if the
  // window were the editor's width.
  const assistantWidth = useAssistantValue((s) => (s.open ? s.width : null));
  // Too narrow to dock (a browser tab under 1066 px), it floats over the
  // editor's right side: docked, the editor squeezed past its minimum and
  // the player's and timeline's controls ran over each other.
  const floating = assistantWidth !== null && !canDock(win.w);
  const dock = assistantWidth === null || floating ? null : dockColumns(shares, win.w, assistantWidth);

  // Desktop OS drops arrive as paths, not HTML5 events: import them and add
  // each at the playhead, like the media panel's +.
  useEffect(
    () =>
      platform.onFileDrop?.(async (files, folders) => {
        const scope = projectWork.capture();
        if (files.length) await importFiles(files, scope, "playhead");
        await takeFolders(folders, scope);
      }),
    [],
  );

  const resize = (k: keyof Layout, d: number, lo: number, hi: number) => {
    const of = k === "top" ? innerHeight : (dock?.editor ?? innerWidth);
    setLayout((l) => ({ ...l, [k]: clamp(l[k] * of + d, lo, hi) / of }));
  };
  // A side panel stops where the player would drop under the width its
  // transport needs: at 1100 px a library dragged to its 640 px cap left
  // the player 320 px, and the play button slid under the zoom menu.
  const editorWidth = dock?.editor ?? win.w;
  const leftPx = dock ? dock.left : layout.left;
  const rightPx = dock ? dock.right : layout.right;
  const reset = (k: keyof Layout) => setLayout((l) => ({ ...l, [k]: DEFAULT_LAYOUT[k] }));

  const { screen, saveState } = useSession();
  // Scopes take the library's place, as Premiere's Color workspace puts
  // Lumetri Scopes where the Source monitor was.
  const scopes = useEditor((s) => s.scopes);
  const [shortcuts, setShortcuts] = useState(false);
  const [prefs, setPrefs] = useState(false);
  useEffect(() => provide({ showShortcuts: () => setShortcuts((v) => !v), showPreferences: () => setPrefs(true) }), []);

  // Home keeps only project entry points and Help. Editing and playback
  // must never act on the project still held in the store after closing.
  useEffect(() => {
    const handler = screen === "editor" ? onKeyDown : onHomeKeyDown;
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [screen]);

  // Files dropped anywhere but the timeline import into the library
  // (the timeline's own drop also places them). Web build only: on the
  // desktop, Tauri delivers OS drops as paths instead.
  const [dropping, setDropping] = useState(false);
  const isFiles = (e: React.DragEvent) => [...e.dataTransfer.types].includes("Files");

  return (
    <div
      className="app"
      onDragOver={(e) => {
        if (!isFiles(e) || screen !== "editor") return;
        // Over the timeline its own drop preview takes over.
        const overTimeline = !!(e.target as Element).closest?.(".tl-scroll");
        if (overTimeline !== !dropping) setDropping(!overTimeline);
        if (!overTimeline) e.preventDefault();
      }}
      onDragLeave={(e) => {
        if (!e.relatedTarget || !(e.currentTarget as Node).contains(e.relatedTarget as Node)) setDropping(false);
      }}
      onDrop={(e) => {
        if (!isFiles(e)) return;
        e.preventDefault();
        setDropping(false);
        const { files, folders } = dropped(e.dataTransfer);
        if (files.length) void adoptAndImport(files);
        void takeFolders(folders);
      }}
    >
      <TitleBar saveState={saveState} home={screen === "home"} onShortcuts={() => setShortcuts(true)} />
      {screen === "home" ? (
        <Home />
      ) : (
      <div
        className={`workspace${dock ? " docked" : ""}`}
        // The top row gives way the same way the side panels do: a fixed
        // 520 px pushed the timeline 26 px below a 720 px tall window,
        // cutting off its scrollbar and last track.
        style={{
          gridTemplateRows: `minmax(${Math.min(260, layout.top)}px, ${layout.top}px) var(--gap) minmax(180px, 1fr)`,
          gridTemplateColumns: dock ? `minmax(0, 1fr) var(--gap) ${dock.assistant}px` : undefined,
        }}
      >
        <div
          className="top-row"
          // The side panels keep their saved widths but give way when the
          // window is narrow (down to the splitters' own minimums), so the
          // row never overflows: fixed widths cut off the inspector and the
          // Export button at the desktop app's minimum window size. Beside
          // the assistant the widths are worked out (src/lib/dock.ts).
          style={{
            gridTemplateColumns: !dock
              ? `minmax(${Math.min(240, layout.left)}px, ${layout.left}px) var(--gap) minmax(320px, 1fr) var(--gap) minmax(${Math.min(260, layout.right)}px, ${layout.right}px)`
              : dock.left
                ? `${dock.left}px var(--gap) minmax(0, 1fr) var(--gap) ${dock.right}px`
                : `minmax(0, 1fr) var(--gap) ${dock.right}px`,
          }}
        >
          {/* One slot whether shown or not, so the player keeps its place
              (and its canvas) when the library steps aside. */}
          {(!dock || dock.left > 0) && (
            <>
              {scopes ? <ScopesPanel /> : <LibraryPanel />}
              <Splitter dir="x" onDrag={(d) => resize("left", d, 240, sideMax(editorWidth, rightPx + DOCK.gap, 240, 640))} onReset={() => reset("left")} />
            </>
          )}
          <PlayerPanel />
          <Splitter dir="x" onDrag={(d) => resize("right", -d, 260, sideMax(editorWidth, leftPx ? leftPx + DOCK.gap : 0, 260, 560))} onReset={() => reset("right")} />
          <InspectorPanel />
        </div>
        <Splitter dir="y" onDrag={(d) => resize("top", d, 260, window.innerHeight - 260)} onReset={() => reset("top")} />
        <Timeline />
        {dock && (
          <>
            <Splitter
              dir="x"
              onDrag={(d) => setAssistantWidth(assistantShare(dock.assistant - d, innerWidth))}
              onReset={() => setAssistantWidth(DOCK.assistantShare)}
            />
            <AssistantPanel />
          </>
        )}
        {floating && <AssistantPanel floating />}
      </div>
      )}
      {dropping && (
        <div className="drop-overlay" aria-hidden>
          <div className="drop-overlay-card">
            <Upload size={28} />
            <strong>Drop to import</strong>
            <span>Videos, audio, photos and folders go to your media library</span>
          </div>
        </div>
      )}
      <ShortcutsDialog open={shortcuts} onClose={() => setShortcuts(false)} />
      {prefs && <PreferencesDialog onClose={() => setPrefs(false)} />}
      <DragGhost />
      <ExportDialog />
      <WorkingDialog />
      <Toasts />
    </div>
  );
}
