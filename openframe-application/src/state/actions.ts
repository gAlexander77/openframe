import { prefsStore } from "./prefs";
// What each keymap action does. Edit actions are defined here on top of the
// store and ops; actions that need the engine or the platform (play, import,
// export) are filled in by the module that owns them at startup, so this
// file never imports the engine. Menus, shortcuts and toolbar buttons all
// call run(id) — one path, so they cannot disagree.

import { edgeFrame, moveEdits, nearestEdit } from "../lib/editPoints";
import { nearestMainCut } from "../lib/defaultTransitions";
import { clampZoom } from "../lib/timeline";
import { GESTURE_CHORDS, ACTION_LABELS, buildIndex, chordOf, chordText, focusKeeps, withChanges, type ActionId, type Focused, type KeymapChanges } from "../lib/keymap";
import { presetOf } from "../lib/keymapPresets";
import { breakCompound, breakProblem, compoundProblem, createCompound, newClipIds } from "../lib/project/compound";
import { bringSources } from "../lib/project/copy";
import { createMarker, createTrack, uid } from "../lib/project/defaults";
import { adjacentMarker } from "../lib/markers";
import { runCommand } from "../lib/commands";
import { enableToggle } from "../lib/clipEnable";
import { nudgeClips } from "../lib/project/gaps";
import { formatTimecode } from "../lib/time";
import { exportRange } from "../lib/export";
import { groupClips, regroupCopies, ungroupClips } from "../lib/project/groups";
import * as ops from "../lib/project/ops";
import type { Clip, Id, Project } from "../lib/project/types";
import { isMac } from "../platform/env";
import { copySelectedKeys, deleteSelectedKeys, forgetCopiedKeys, hasCopiedKeys, pasteKeysAtPlayhead } from "./keyframes";
import { store } from "./store";
import { toast } from "./toast";

type Handler = () => void;
const handlers: Partial<Record<ActionId, Handler>> = {};

export function provide(map: Partial<Record<ActionId, Handler>>) {
  Object.assign(handlers, map);
}

/** Run an action. One that no module provides yet (export, until the export
 * round lands) says so rather than doing nothing: a silent primary button
 * reads as a crash. */
export function run(id: ActionId) {
  const handler = handlers[id];
  if (handler) handler();
  else toast(`${ACTION_LABELS[id]} isn't available yet`);
}

// The viewer's own shortcuts over the defaults (the shortcuts panel edits
// them); per viewer, like the layout, never in the project.
const KEYMAP_KEY = "ve.keymap";
let keymapChanges: KeymapChanges = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEYMAP_KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
})();
// Another editor's keys under the viewer's own (ADR-172).
const PRESET_KEY = "ve.keymapPreset";
let preset = (() => {
  try {
    return presetOf(localStorage.getItem(PRESET_KEY));
  } catch {
    return presetOf(null);
  }
})();
/** The keys before the viewer's own changes. */
export let baseKeymap = withChanges(preset.keys);
export let keymap = withChanges(keymapChanges, baseKeymap);
let index = buildIndex(keymap);
export const currentKeymapChanges = () => keymapChanges;
export const currentKeymapPreset = () => preset.id;
export function setKeymapChanges(next: KeymapChanges, presetId = preset.id) {
  keymapChanges = next;
  preset = presetOf(presetId);
  baseKeymap = withChanges(preset.keys);
  keymap = withChanges(next, baseKeymap);
  index = buildIndex(keymap);
  try {
    localStorage.setItem(KEYMAP_KEY, JSON.stringify(next));
    localStorage.setItem(PRESET_KEY, preset.id);
  } catch {
    /* storage blocked: the shortcuts last this session */
  }
}

/** The first chord bound to an action, for tooltips and menus. */
export const chordFor = (id: ActionId) => keymap[id]?.[0];

/** A pointer gesture as this platform writes it ("Shift+click", "⇧click"). */
export const gestureText = (id: keyof typeof GESTURE_CHORDS) => chordText(GESTURE_CHORDS[id], isMac);

/** A tooltip with the action's current chord: "Split (Ctrl+B)". */
export function tipFor(id: ActionId | "viewerZoom", label = id === "viewerZoom" ? "Viewer zoom" : ACTION_LABELS[id]) {
  const c = id === "viewerZoom" ? GESTURE_CHORDS[id] : chordFor(id);
  return c ? `${label} (${chordText(c, isMac)})` : label;
}

// ---- clipboard (in-app; clips are not useful outside the editor) -------------

/** The copied clips by id, in the project as it was at the copy: another
 * project may be open at the paste. */
let clipboard: { from: Project; ids: Id[] } | null = null;
// Faces hidden (or shown again) after the copy are so in the paste as well.
let seen: Project["assets"] = [];
store.subscribe(() => {
  const { id, assets } = store.get().project;
  if (assets === seen || !clipboard || clipboard.from.id !== id) return;
  seen = assets;
  const { from } = clipboard;
  clipboard = { ...clipboard, from: { ...from, assets: from.assets.map((a) => assets.find((x) => x.id === a.id) ?? a) } };
});

export const canPaste = () => hasCopiedKeys() || !!clipboard;

function selectedClips(p: Project) {
  const sel = new Set(store.get().selection);
  return p.tracks.flatMap((t) => t.clips.filter((c) => sel.has(c.id)).map((c) => ({ c, t })));
}

/** The magnet and linkage as currently toggled. */
export const settleOptions = () => ({ magnet: store.get().magnet, linkage: store.get().linkage });

/** An undoable edit that then applies the magnet and linkage, so every path
 * into the timeline (menus, keys, drags, library) behaves the same. */
export const edit = (label: string, fn: (p: Project) => Project, options: Partial<ReturnType<typeof settleOptions>> = {}) =>
  store.edit(label, (p) => {
    const next = fn(p);
    return next === p ? p : ops.settle(p, next, { ...settleOptions(), ...options });
  });

/** Premiere's Lift (gap stays) or Extract (closes) of the in/out range on
 * every unlocked track; the marks go with it. */
function takeRange(ripple: boolean) {
  const s = store.get();
  if (s.inPoint === null && s.outPoint === null) return toast("Mark In and Out on the timeline first");
  const { from, to } = exportRange(s.project, "inout", s.inPoint, s.outPoint);
  if (to <= from) return;
  edit(ripple ? "Extract" : "Lift", (p) => ops.liftRange(p, from, to, ripple));
  store.set({ inPoint: null, outPoint: null });
  store.seek(from);
}

/** Premiere's Alt+arrow: the selected clips by frames, when they fit. */
function nudge(frames: number) {
  const s = store.get();
  if (s.selectedEdits.length) return changeEdits({ by: frames });
  if (s.selection.length) edit("Nudge", (p) => nudgeClips(p, s.selection, frames));
}

function editTracks() {
  const s = store.get();
  return s.project.tracks.filter((t) => t.clips.some((c) => s.selection.includes(c.id))).map((t) => t.id);
}
function selectEdit(direction?: -1 | 1) {
  const s = store.get();
  const from = direction && s.selectedEdits.length ? edgeFrame(s.project, s.selectedEdits[0]) ?? s.playhead : s.playhead;
  const edges = nearestEdit(s.project, from, editTracks(), direction);
  if (edges.length) store.set({ selectedEdits: edges });
}
function changeEdits(target: { to: number } | { by: number }) {
  const s = store.get();
  const edits = s.selectedEdits.length ? s.selectedEdits : nearestEdit(s.project, s.playhead, editTracks());
  if (!edits.length) return toast("No unlocked edit point to extend");
  let stops: string[] = [];
  edit("to" in target ? "Extend edit" : "Trim edits", (p) => {
    const r = moveEdits(p, edits, target);
    stops = r.edges.filter((e) => e.stopped).map((e) => {
      const c = ops.findClip(p, e.clipId)?.clip;
      const name = c?.name ?? (c && "assetId" in c ? ops.getAsset(p, c.assetId)?.name : undefined) ?? "Clip";
      const why = e.stopped!.startsWith("source") ? "media limit" : e.stopped!.startsWith("length") ? "one frame must remain" : e.stopped === "neighbor" ? "neighboring clip" : e.stopped === "zero" ? "timeline start" : e.stopped;
      return `${name} ${e.edge} at ${formatTimecode(e.frame, p.fps)} (${why})`;
    });
    return r.project;
  }, { magnet: false });
  store.set({ selectedEdits: edits });
  if (stops.length) toast(`Stopped: ${stops.join("; ")}`);
}

/** Frames to move per arrow press when nothing is playing. */
function stepBy(n: number) {
  const s = store.get();
  store.seek(s.playhead + n);
}

function applyDefaults(kind: "video" | "audio") {
  const s = store.get();
  const ids = s.selection.length ? s.selection : nearestMainCut(s.project, s.playhead, kind);
  if (!ids.length) return toast("Select clips before the cuts to transition");
  edit(kind === "video" ? "Apply default video transition" : "Apply default audio crossfade", (p) => runCommand(p, "apply_default_transitions", { clip_ids: ids, kind }));
}
function toggleSelectedTracks(key: "muted" | "solo") {
  const s = store.get();
  const tracks = s.project.tracks.filter((t) => t.clips.some((c) => s.selection.includes(c.id)));
  if (!tracks.length) return toast("Select a clip on the track to mute or solo");
  const on = !tracks.every((t) => !!t[key]);
  store.edit(key === "muted" ? "Mute track" : "Solo track", (p) => tracks.reduce((q, t) => runCommand(q, "update_track", { track_id: t.id, [key]: on }), p));
}

provide({
  applyDefaultVideoTransition: () => applyDefaults("video"),
  applyDefaultAudioCrossfade: () => applyDefaults("audio"),
  muteTrack: () => toggleSelectedTracks("muted"),
  soloTrack: () => toggleSelectedTracks("solo"),
  undo: () => store.undo(),
  redo: () => store.redo(),

  split: () => {
    const s = store.get();
    const sel = s.selection.length ? s.selection : undefined;
    edit("Split", (p) => ops.splitAt(p, s.playhead, sel));
  },
  trimStartToPlayhead: () => {
    const s = store.get();
    edit(ACTION_LABELS.trimStartToPlayhead, (p) => {
      for (const { c } of targetsAtPlayhead(p)) p = ops.trimClip(p, c.id, "start", s.playhead, true);
      return p;
    });
  },
  trimEndToPlayhead: () => {
    const s = store.get();
    edit(ACTION_LABELS.trimEndToPlayhead, (p) => {
      for (const { c } of targetsAtPlayhead(p)) p = ops.trimClip(p, c.id, "end", s.playhead, true);
      return p;
    });
  },
  delete: () => {
    if (!deleteSelectedKeys()) deleteSelected("Delete");
  },
  rippleDelete: () => deleteSelected("Ripple delete", true),
  selectAll: () => store.select(store.get().project.tracks.flatMap((t) => t.clips.map((c) => c.id))),
  // Escape lets go of selected keyframes first, then of clips.
  deselect: () => (store.get().colorMatchPicking ? store.set({ colorMatchPicking: false }) : store.get().keySel ? store.set({ keySel: null }) : store.select([])),
  copy: () => {
    if (!copySelectedKeys()) copyClips();
  },
  cut: () => {
    // Selected keyframes are what Copy takes, so they are what goes.
    if (copySelectedKeys()) return void deleteSelectedKeys("Cut");
    copyClips();
    deleteSelected("Cut");
  },
  paste: () => {
    if (!pasteKeysAtPlayhead()) pasteAt(store.get().playhead);
  },
  duplicate: () => {
    const items = selectedClips(store.get().project);
    if (!items.length) return;
    copyClips();
    pasteAt(Math.max(...items.map(({ c }) => ops.clipEnd(c))), "Duplicate");
  },
  freeze: () => {
    const s = store.get();
    const hit = targetsAtPlayhead(s.project).find(({ c }) => c.type === "video");
    if (hit) edit("Freeze frame", (p) => ops.freezeFrame(p, hit.c.id, s.playhead, Math.round((3 * p.fps.num) / p.fps.den)));
  },
  detachAudio: () => {
    const sel = store.get().selection;
    edit("Extract audio", (p) => sel.reduce((q, id) => ops.detachAudio(q, id), p));
  },
  // CapCut's Alt+G: the selection becomes one clip playing a nested
  // timeline (ADR-037).
  createCompound: () => {
    const s = store.get();
    const problem = compoundProblem(s.project, s.selection);
    if (problem) return void toast(problem);
    let made: Id | null = null;
    edit(ACTION_LABELS.createCompound, (p) => {
      const r = createCompound(p, s.selection);
      made = r.clipId;
      return r.project;
    });
    if (made) store.select([made]);
  },
  breakCompound: () => {
    const s = store.get();
    const ids = s.selection.filter((id) => ops.findClip(s.project, id)?.clip.type === "compound");
    const problem = ids.length ? ids.map((id) => breakProblem(s.project, id)).find(Boolean) : "Select a compound clip to break apart.";
    if (problem) return void toast(problem);
    const before = s.project;
    edit("Break apart", (p) => ids.reduce((q, id) => breakCompound(q, id), p));
    if (store.get().project !== before) store.select(newClipIds(before, store.get().project));
  },
  addMarker: () => {
    const f = store.get().playhead;
    store.edit("Add marker", (p) => ops.addMarker(p, createMarker(f)));
  },
  markIn: () => store.set({ inPoint: store.get().playhead }),
  markOut: () => store.set({ outPoint: store.get().playhead }),
  clearInOut: () => store.set({ inPoint: null, outPoint: null }),
  toggleCompare: () => { const c = store.get().compare; store.set({ compare: { ...c, mode: c.mode === "off" ? "beforeAfter" : "off" } }); },
  toggleProxies: () => prefsStore.set({ proxyPlayback: !prefsStore.get().proxyPlayback }),
  toggleLoop: () => store.set({ loop: !store.get().loop }),
  // The source monitor provides these while it is open.
  fitSource: () => toast("Open a clip in the source monitor first (double-click it in the library)"),
  insertSource: () => toast("Open a clip in the source monitor first (double-click it in the library)"),
  overwriteSource: () => toast("Open a clip in the source monitor first (double-click it in the library)"),
  liftRange: () => takeRange(false),
  extractRange: () => takeRange(true),
  groupClips: () => {
    const ids = store.get().selection;
    if (ids.length > 1) store.edit("Group clips", (p) => groupClips(p, ids));
  },
  ungroupClips: () => store.edit("Ungroup clips", (p) => ungroupClips(p, store.get().selection)),
  nudgeLeft: () => nudge(-1),
  nudgeRight: () => nudge(1),
  nudgeLeft5: () => nudge(-5),
  nudgeRight5: () => nudge(5),

  stepBack: () => stepBy(-1),
  stepForward: () => stepBy(1),
  stepBack10: () => stepBy(-10),
  stepForward10: () => stepBy(10),
  goStart: () => store.seek(0),
  goEnd: () => store.seek(ops.projectDuration(store.get().project)),
  selectNearestEdit: () => selectEdit(),
  selectNextEdit: () => selectEdit(1),
  selectPrevEdit: () => selectEdit(-1),
  extendEdit: () => changeEdits({ to: store.get().playhead }),
  prevEdit: () => {
    const s = store.get();
    const pts = ops.editPoints(s.project).filter((x) => x < s.playhead);
    store.seek(pts.at(-1) ?? 0);
  },
  nextEdit: () => {
    const s = store.get();
    const pts = ops.editPoints(s.project).filter((x) => x > s.playhead);
    if (pts.length) store.seek(pts[0]);
  },

  toolSelect: () => store.set({ tool: "select" }),
  toolBlade: () => store.set({ tool: "blade" }),
  toolRipple: () => store.set({ tool: "ripple" }),
  toolRoll: () => store.set({ tool: "roll" }),
  toolSlip: () => store.set({ tool: "slip" }),
  toolSlide: () => store.set({ tool: "slide" }),
  toolStretch: () => store.set({ tool: "stretch" }),
  toggleSnapping: () => store.set({ snapping: !store.get().snapping }),
  toggleMagnet: () => {
    const on = !store.get().magnet;
    store.set({ magnet: on });
    // Turning the magnet on closes the main track's gaps, as in CapCut.
    if (on) store.edit("Main track magnet", (p) => {
      const q = ops.compactTrack(p, ops.mainTrack(p).id);
      return ops.mainTrack(q).clips.every((c, i) => c.start === ops.mainTrack(p).clips[i].start) ? p : q;
    });
  },
  toggleLinkage: () => store.set({ linkage: !store.get().linkage }),
  togglePreviewAxis: () => store.set({ previewAxis: !store.get().previewAxis, hoverFrame: null }),
  toggleKeyframePanel: () => store.set({ keyframePanel: !store.get().keyframePanel }),
  splitAll: () => {
    const f = store.get().playhead;
    edit("Split all", (p) => ops.splitAt(p, f));
  },
  selectLeft: () => {
    const f = store.get().playhead;
    store.select(store.get().project.tracks.flatMap((t) => t.clips.filter((c) => c.start < f).map((c) => c.id)));
  },
  selectRight: () => {
    const f = store.get().playhead;
    store.select(store.get().project.tracks.flatMap((t) => t.clips.filter((c) => c.start + c.duration > f).map((c) => c.id)));
  },
  // One switch for the selection, through the command an agent runs
  // (ADR-109): toggling each clip turned a mixed selection inside out
  // under a menu item that named only the clicked clip.
  toggleClipEnabled: () => {
    const p = store.get().project;
    const clips = store.get().selection.map((id) => ops.findClip(p, id)?.clip).filter((c): c is Clip => !!c);
    if (!clips.length) return;
    const { enabled, label } = enableToggle(clips);
    store.edit(label, (q) => runCommand(q, "set_clip_enabled", { clip_ids: clips.map((c) => c.id), enabled }));
  },
  nextMarker: () => {
    const s = store.get();
    const m = adjacentMarker(s.project.markers, s.playhead, 1);
    if (m) store.set({ playhead: m.frame, hoverFrame: null });
  },
  prevMarker: () => {
    const s = store.get();
    const m = adjacentMarker(s.project.markers, s.playhead, -1);
    if (m) store.set({ playhead: m.frame, hoverFrame: null });
  },
  rangeToClip: () => {
    const s = store.get();
    const items = selectedClips(s.project);
    if (!items.length) return;
    store.set({
      inPoint: Math.min(...items.map((i) => i.c.start)),
      outPoint: Math.max(...items.map((i) => i.c.start + i.c.duration)),
    });
  },
  zoomIn: () => store.set({ zoom: clampZoom(store.get().zoom * 1.25) }),
  zoomOut: () => store.set({ zoom: clampZoom(store.get().zoom / 1.25) }),
});

/** Delete the selected clips (Delete, Ripple delete, Cut). Those on a
 * locked track stay, and the toast says why. */
function deleteSelected(label: string, ripple = false) {
  const { project, selection } = store.get();
  const locked = selectedClips(project).find(({ t }) => t.locked);
  if (locked) toast(`${locked.t.name} is locked, so its clips stay. Unlock the track to change them.`);
  edit(label, (p) => {
    const next = ops.deleteClips(p, selection, ripple);
    return next === p ? p : ops.pruneEmptyTracks(next);
  });
}

function copyClips() {
  const from = store.get().project;
  const items = selectedClips(from);
  if (!items.length) return;
  clipboard = { from, ids: items.map((i) => i.c.id) };
  forgetCopiedKeys();
}

/** Paste the clipboard so its earliest clip starts at `at`, each clip on the
 * track it was copied from, spilling to new tracks rather than overwriting.
 * In another project the clips bring their media, at its frame rate, and go
 * on its track of the same kind and name (a new one when it has none). */
function pasteAt(at: number, label = "Paste") {
  if (!clipboard) return;
  const { from, ids } = clipboard;
  const pasted: Id[] = [];
  edit(label, (p) => {
    const src = ops.setFps(from, p.fps);
    const items = ids.map((id) => ops.findClip(src, id)!);
    const clips = regroupCopies(items.map((i) => i.clip));
    const origin = Math.min(...clips.map((c) => c.start));
    p = bringSources(p, src, clips);
    clips.forEach((c, i) => {
      const was = items[i].track;
      const copy = { ...c, id: uid("c"), start: at + c.start - origin } as Clip;
      pasted.push(copy.id);
      let track = ops.findTrack(p, was.id) ?? (was.main ? ops.mainTrack(p) : p.tracks.find((t) => !t.main && !t.locked && t.kind === was.kind && t.name === was.name));
      if (!track) {
        track = { ...createTrack(was.kind, was.name), ...(was.role ? { role: was.role } : {}) };
        p = ops.addTrack(p, track);
      }
      p = ops.placeClip(p, track.id, copy, { collision: "newTrack", magnet: store.get().magnet });
    });
    return p;
  });
  store.select(pasted);
}

/** Clips under the playhead: the selection if any is there, else all of them
 * on unlocked tracks (CapCut's Q/W act on the main track clip by default). */
function targetsAtPlayhead(p: Project) {
  const f = store.get().playhead;
  const under = p.tracks.flatMap((t) =>
    t.locked ? [] : t.clips.filter((c) => c.start < f && f < c.start + c.duration).map((c) => ({ c, t })),
  );
  const sel = new Set(store.get().selection);
  const picked = under.filter((x) => sel.has(x.c.id));
  const targets = picked.length ? picked : under.filter((x) => x.t.main).length ? under.filter((x) => x.t.main) : under;
  // A stream trim already carries every band; trim its head only once.
  return targets.filter((x, i) => !x.c.streamLayout || !x.c.group || targets.findIndex(o => o.c.group === x.c.group) === i);
}

/** Inputs whose keys are not text: a focused slider or swatch must not
 * swallow play, shuttle and the other shortcuts, as CapCut's never do. */
const NOT_TEXT = new Set(["range", "checkbox", "radio", "color", "button", "submit", "reset", "file"]);
/** What a key presses when focused (lib/keymap.ts focusKeeps). */
const PRESSABLE = "button, input, summary, [role=button], [role=switch], [role=checkbox], [role=radio], [role=tab], [role=option], [role^=menuitem]";

// How the focus arrived. Chromium matches :focus-visible on whatever has
// the focus as soon as a key is pressed, the Space being decided included,
// so the handler cannot ask it. A focus that came with a key (Tab, a
// menu's arrows, Escape handing it back) is the keyboard's; a pointer
// press makes it a click's, even on the control that already had it.
let lastInput: "key" | "pointer" = "pointer";
let keyboardFocus: EventTarget | null = null;
if (typeof window !== "undefined") {
  window.addEventListener("keydown", () => void (lastInput = "key"), true);
  window.addEventListener("pointerdown", () => void ((lastInput = "pointer"), (keyboardFocus = null)), true);
  window.addEventListener("focusin", (e) => void (keyboardFocus = lastInput === "key" ? e.target : null), true);
}

/** Did the event being handled come from the keyboard? */
export const byKeyboard = () => lastInput === "key";

/** The focused element as the shortcuts see it (lib/keymap.ts Focused). */
function focused(el: HTMLElement | null): Focused {
  if (!el?.closest) return { kind: "none", keyboard: false };
  const input = el instanceof HTMLInputElement ? el : null;
  const kind: Focused["kind"] =
    (input && !NOT_TEXT.has(input.type)) || el.tagName === "TEXTAREA" || el.isContentEditable ? "text"
    : input?.type === "range" ? "slider"
    : el.tagName === "SELECT" ? "dropdown"
    : el.closest(PRESSABLE) ? "control"
    : el.closest("a[href]") ? "link"
    : "none";
  return { kind, keyboard: keyboardFocus === el };
}

/** Global key handling: what the focused element keeps for itself
 * (focusKeeps: typing, a slider's arrows, Enter or a keyboard user's Space
 * on a button) is left to it; the rest goes to the shortcuts. */
export function onKeyDown(e: KeyboardEvent) {
  if (focusKeeps(e, focused(e.target as HTMLElement | null))) return;
  const id = index.get(chordOf(e, isMac));
  if (!id) return;
  e.preventDefault();
  run(id);
}

/** The action a key press is bound to, for a dialog that answers a few of
 * the app's shortcuts itself (dialogs keep the rest from the editor). */
export const actionFor = (e: KeyboardEvent) => index.get(chordOf(e, isMac));

/** Home keeps project entry points, Help and Preferences (per viewer, not
 * per project), without editing the closed project. */
export function onHomeKeyDown(e: KeyboardEvent) {
  const id = index.get(chordOf(e, isMac));
  if (id !== "newProject" && id !== "openProject" && id !== "showShortcuts" && id !== "showPreferences") return;
  e.preventDefault();
  run(id);
}
