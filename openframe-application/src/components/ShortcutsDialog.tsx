import { EmptyState } from "./EmptyState";
import { useEffect, useId, useRef, useState } from "react";
import { Keyboard, Pencil, RotateCcw, X } from "../icons";
import { ACTION_LABELS, bindChord, chordOf, chordText, DEFAULT_KEYMAP, differing, usersOf, type ActionId, type KeymapChanges } from "../lib/keymap";
import { KEYMAP_PRESETS } from "../lib/keymapPresets";
import { isMac } from "../platform/env";
import { baseKeymap, currentKeymapChanges, currentKeymapPreset, keymap, setKeymapChanges } from "../state/actions";
import "./shortcuts.css";

const MODIFIERS = new Set(["Control", "Shift", "Alt", "Meta", "OS", "AltGraph"]);

/** A chord as key caps. */
function Chord({ chord }: { chord: string }) {
  const text = chordText(chord, isMac);
  return (
    <span className="shortcuts-chord" aria-label={text}>
      {(isMac ? [text] : text.split("+")).map((key, index) => (
        <kbd key={index}>{key}</kbd>
      ))}
    </span>
  );
}

/**
 * The searchable shortcut list, editable as in Premiere's Keyboard
 * Shortcuts: Edit on a row, press the new keys; a chord another action uses
 * asks before moving it. Changes are per viewer (src/state/actions.ts).
 * Above it, the keys of another editor to start from (ADR-172): a row that
 * differs shows OpenFrame's key too, and the viewer's own changes stay.
 */
export function ShortcutsDialog(props: { open: boolean; onClose: () => void }) {
  const { open, onClose } = props;
  const [query, setQuery] = useState("");
  // Editing a row: listening for keys, or asking about a taken chord.
  const [editing, setEditing] = useState<{ action: ActionId; chord?: string } | null>(null);
  const [, setVersion] = useState(0);
  const [onlyDiffering, setOnlyDiffering] = useState(false);
  const titleId = useId();
  const searchRef = useRef<HTMLInputElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const editingRef = useRef(editing);
  editingRef.current = editing;

  const save = (action: ActionId, chord: string | null) => {
    apply(bindChord(currentKeymapChanges(), action, chord, baseKeymap));
  };
  const apply = (changes: KeymapChanges, preset?: string) => {
    setKeymapChanges(changes, preset);
    setEditing(null);
    setVersion((v) => v + 1);
  };

  const groups = {
    Playback: [
      "playPause", "stepBack", "stepForward", "stepBack10", "stepForward10",
      "prevEdit", "nextEdit", "goStart", "goEnd", "shuttleBack", "shuttleStop",
      "shuttleForward", "toggleLoop", "toggleProxies", "playInToOut", "fullscreenPreview", "toggleCompare",
    ],
    Editing: [
      "extendEdit", "split", "splitAll", "trimStartToPlayhead", "trimEndToPlayhead", "delete",
      "rippleDelete", "duplicate", "copy", "cut", "paste", "freeze", "detachAudio",
      "createCompound", "breakCompound", "toggleClipEnabled", "editText", "nudgeLeft", "nudgeRight", "nudgeLeft5", "nudgeRight5", "groupClips", "ungroupClips", "undo", "redo",
    ],
    "Selection & tools": [
      "selectNearestEdit", "selectNextEdit", "selectPrevEdit", "selectAll", "deselect", "selectLeft", "selectRight", "toolSelect", "toolBlade",
      "toolRipple", "toolRoll", "toolSlip", "toolSlide", "toolStretch",
    ],
    Timeline: [
      "toggleMagnet", "toggleSnapping", "toggleLinkage", "togglePreviewAxis", "toggleKeyframePanel",
      "zoomIn", "zoomOut", "zoomFit", "addMarker", "nextMarker", "prevMarker",
      "markIn", "markOut", "rangeToClip", "clearInOut", "liftRange", "extractRange", "insertSource", "overwriteSource", "fitSource",
    ],
    Project: [
      "newProject", "openProject", "saveProject", "importMedia", "export", "saveFrame", "showShortcuts", "showPreferences",
    ],
  } as const satisfies Record<string, readonly ActionId[]>;

  useEffect(() => {
    if (!open) return;
    const previousFocus = document.activeElement;
    setQuery("");
    setEditing(null);
    setOnlyDiffering(false);
    searchRef.current?.focus();
    return () => {
      if (previousFocus instanceof HTMLElement && previousFocus.isConnected) {
        previousFocus.focus();
      }
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      const ed = editingRef.current;
      // Listening for a new chord: every key belongs to the editor.
      if (ed && !ed.chord) {
        if (MODIFIERS.has(event.key) || event.key === "Tab") return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (event.key === "Escape" && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) {
          setEditing(null);
          return;
        }
        const chord = chordOf(event, isMac);
        if (usersOf(keymap, chord, ed.action).length) setEditing({ action: ed.action, chord });
        else save(ed.action, chord);
        return;
      }
      if (event.key !== "Escape") return;
      event.preventDefault();
      // Capture before the app's window-level shortcut listener.
      event.stopImmediatePropagation();
      if (ed) setEditing(null);
      else onClose();
    };
    window.addEventListener("keydown", onKeyDown, true);
    return () => window.removeEventListener("keydown", onKeyDown, true);
  }, [open, onClose]);

  if (!open) return null;

  const changed = currentKeymapChanges();
  const own = Object.keys(changed).length;
  const preset = currentKeymapPreset();
  const differs = new Set(differing(keymap, DEFAULT_KEYMAP));
  const groupedActions = new Set<ActionId>(Object.values(groups).flat());
  const otherActions = (Object.keys(DEFAULT_KEYMAP) as ActionId[])
    .filter((action) => !groupedActions.has(action));
  const sections: [string, readonly ActionId[]][] = [
    ...Object.entries(groups),
    ["Other", otherActions],
  ];
  const search = query.trim().toLowerCase();
  const visibleSections = sections.map(([title, actions]) => ({
    title,
    rows: actions.map((action) => ({
      action,
      label: ACTION_LABELS[action],
      chords: keymap[action],
    })).filter((row) =>
      (!onlyDiffering || !differs.size || differs.has(row.action)) &&
      (row.label.toLowerCase().includes(search) ||
      row.chords.some((c) => chordText(c, isMac).toLowerCase().includes(search))),
    ),
  })).filter((section) => section.rows.length > 0);

  return (
    <div
      className="shortcuts-overlay"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key !== "Tab") return;
        // Keep Tab inside the dialog.
        const stops = [...(panelRef.current?.querySelectorAll<HTMLElement>("button:not(:disabled), input, select") ?? [])];
        const at = stops.indexOf(document.activeElement as HTMLElement);
        if (event.shiftKey && at <= 0) {
          event.preventDefault();
          stops.at(-1)?.focus();
        } else if (!event.shiftKey && at === stops.length - 1) {
          event.preventDefault();
          stops[0]?.focus();
        }
      }}
    >
      <div className="shortcuts-panel" ref={panelRef} role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="shortcuts-header">
          <h2 id={titleId}>Keyboard shortcuts</h2>
          <button
            ref={closeRef}
            type="button"
            className="icon-btn"
            aria-label="Close keyboard shortcuts"
            onClick={onClose}
          >
            <X aria-hidden="true" />
          </button>
        </div>
        <div className="shortcuts-search">
          <input
            ref={searchRef}
            type="search"
            className="field"
            aria-label="Search keyboard shortcuts"
            placeholder="Search shortcuts"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
          <label className="shortcuts-preset">
            Keys of
            <select className="field" value={preset} onChange={(event) => apply(changed, event.target.value)}>
              {KEYMAP_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
            </select>
          </label>
        </div>
        {differs.size > 0 && (
          <div className="shortcuts-differs">
            <span role="status">
              {differs.size === 1 ? "1 shortcut differs" : `${differs.size} shortcuts differ`} from OpenFrame's.
              {own > 0 && preset !== "openframe" && ` Your ${own === 1 ? "own change stays" : `${own} own changes stay`} on top.`}
            </span>
            <label><input type="checkbox" checked={onlyDiffering} onChange={(event) => setOnlyDiffering(event.target.checked)} /> Show only these</label>
          </div>
        )}
        <div className="shortcuts-body">
          {visibleSections.length === 0 ? (
            <EmptyState icon={<Keyboard size={24} />} title="No shortcut matches" hint="Try another action name or clear the search." />
          ) : visibleSections.map(({ title, rows }) => (
            <section className="shortcuts-section" key={title} aria-label={title}>
              <h3>{title}</h3>
              <ul className="shortcuts-list">
                {rows.map(({ action, label, chords }) => {
                  const ed = editing?.action === action ? editing : null;
                  return (
                    <li className={`shortcuts-row${ed ? " editing" : ""}`} key={action}>
                      <span className="shortcuts-label">
                        {label}
                        {differs.has(action) && <small>OpenFrame: {DEFAULT_KEYMAP[action].map((c) => chordText(c, isMac)).join(" or ") || "none"}</small>}
                      </span>
                      {ed && !ed.chord && (
                        <span className="shortcuts-listen" role="status">
                          Press the new shortcut (Esc cancels)
                          <button type="button" className="btn ghost" onClick={() => save(action, null)}>Remove</button>
                        </span>
                      )}
                      {ed?.chord && (
                        <span className="shortcuts-conflict" role="alert">
                          <Chord chord={ed.chord} /> is used by {usersOf(keymap, ed.chord, action).map((a) => ACTION_LABELS[a]).join(", ")}.
                          <button type="button" className="btn primary" onClick={() => save(action, ed.chord!)}>Replace</button>
                          <button type="button" className="btn ghost" onClick={() => setEditing(null)}>Cancel</button>
                        </span>
                      )}
                      {!ed && (
                        <span className="shortcuts-chords">
                          {chords.length ? chords.map((chord) => <Chord key={chord} chord={chord} />) : <span className="shortcuts-none">None</span>}
                          <button type="button" className="icon-btn small shortcuts-edit" aria-label={`Change shortcut for ${label}`} data-tip="Change shortcut" onClick={() => setEditing({ action })}>
                            <Pencil size={12} />
                          </button>
                          {changed[action] && (
                            <button type="button" className="icon-btn small" aria-label={`Reset shortcut for ${label}`} data-tip="Undo my change" onClick={() => {
                              const { [action]: _, ...rest } = changed;
                              apply(rest);
                            }}>
                              <RotateCcw size={12} />
                            </button>
                          )}
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </div>
        <div className="shortcuts-footer">
          <button
            type="button"
            className="btn ghost"
            disabled={!own}
            onClick={() => apply({})}
          >
            Undo all my changes
          </button>
        </div>
      </div>
    </div>
  );
}
