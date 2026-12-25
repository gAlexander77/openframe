// The keys of other editors, for the actions we have (ADR-172). Every chord
// is from the vendor's own list; docs/research/Keymaps of other editors.md
// says which page, and what was left out. An action not named here keeps
// OpenFrame's chord, unless the preset gives that chord to another action.
// "Mod" is Ctrl on Windows and Cmd on a Mac. Final Cut Pro's and Resolve's
// chords with the Mac's Control key are left out: Windows has no such key.

import type { KeymapChanges } from "./keymap";

export interface KeymapPreset {
  id: string;
  label: string;
  keys: KeymapChanges;
}

export const KEYMAP_PRESETS: KeymapPreset[] = [
  { id: "openframe", label: "OpenFrame", keys: {} },
  {
    // OpenFrame's keys are CapCut's already: this one drops our additions.
    id: "capcut",
    label: "CapCut",
    keys: {
      split: ["Mod+B"],
      toolBlade: ["B"],
      redo: ["Mod+Shift+Z"],
      rippleDelete: ["Mod+Shift+D"],
      zoomIn: ["Mod+="],
      zoomOut: ["Mod+-"],
    },
  },
  {
    id: "premiere",
    label: "Premiere Pro",
    keys: {
      toolSelect: ["V"],
      toolBlade: ["C"],
      toolRipple: ["B"],
      toolRoll: ["N"],
      toolStretch: ["R"],
      // Its Track Select tools pick everything ahead or behind.
      selectRight: ["A", "]"],
      selectLeft: ["Shift+A", "["],
      split: ["Mod+K"],
      splitAll: ["Mod+Shift+K"],
      rippleDelete: ["Shift+Delete", "Alt+Backspace"],
      duplicate: ["Mod+Shift+/"],
      deselect: ["Escape", "Mod+Shift+A"],
      toggleClipEnabled: ["Shift+E"],
      toggleSnapping: ["S"],
      rangeToClip: ["X"],
      clearInOut: ["Mod+Shift+X", "Alt+X"],
      prevMarker: ["Mod+Shift+M"],
      applyDefaultVideoTransition: ["Mod+D"],
      applyDefaultAudioCrossfade: ["Mod+Shift+D"],
      zoomIn: ["=", "Mod+="],
      zoomOut: ["-", "Mod+-"],
      zoomFit: ["\\"],
      newProject: ["Mod+Alt+N"],
      export: ["Mod+M"],
      showShortcuts: ["Mod+Alt+K", "Mod+/"],
    },
  },
  {
    id: "finalcut",
    label: "Final Cut Pro",
    keys: {
      split: ["Mod+B"],
      toolBlade: ["B"],
      trimStartToPlayhead: ["Alt+["],
      trimEndToPlayhead: ["Alt+]"],
      extendEdit: ["Shift+X"],
      rangeToClip: ["X"],
      selectNearestEdit: ["\\"],
      prevEdit: ["ArrowUp", ";"],
      nextEdit: ["ArrowDown", "'"],
      insertSource: ["W"],
      overwriteSource: ["D"],
      nudgeLeft: [","],
      nudgeRight: ["."],
      nudgeLeft5: ["Shift+,"],
      nudgeRight5: ["Shift+."],
      deselect: ["Escape", "Mod+Shift+A"],
      // Its Break Apart Clip Items; Ungroup, ours, takes the key that frees.
      breakCompound: ["Mod+Shift+G"],
      ungroupClips: ["Alt+Shift+G"],
      applyDefaultVideoTransition: ["Mod+T", "Mod+Alt+D"],
      playInToOut: ["/"],
      showShortcuts: ["Mod+Alt+K", "Mod+/"],
    },
  },
  {
    id: "resolve",
    label: "DaVinci Resolve",
    keys: {
      split: ["Mod+B", "Mod+\\"],
      toolBlade: ["B"],
      trimStartToPlayhead: ["Shift+["],
      trimEndToPlayhead: ["Shift+]"],
      selectNearestEdit: ["V"],
      selectRight: ["Alt+Y", "]"],
      toggleClipEnabled: ["D"],
      toggleLinkage: ["Mod+Shift+L"],
      deselect: ["Escape", "Mod+Shift+A"],
      nudgeLeft: [","],
      nudgeRight: ["."],
      nudgeLeft5: ["Shift+,"],
      nudgeRight5: ["Shift+."],
      insertSource: ["F9"],
      overwriteSource: ["F10"],
      fitSource: ["Shift+F11"],
      rangeToClip: ["X"],
      prevMarker: ["Shift+ArrowUp"],
      nextMarker: ["Shift+ArrowDown"],
      applyDefaultVideoTransition: ["Mod+T", "Mod+Alt+D"],
      playInToOut: ["Alt+/"],
      toggleLoop: ["Mod+/"],
      // Loop's old key, now that Loop has this one's.
      showShortcuts: ["Mod+L"],
      fullscreenPreview: ["Mod+F", "Shift+F"],
    },
  },
  {
    id: "vegas",
    label: "VEGAS Pro",
    keys: {
      stepBack: ["Alt+ArrowLeft", "ArrowLeft"],
      stepForward: ["Alt+ArrowRight", "ArrowRight"],
      prevEdit: ["Mod+Alt+ArrowLeft"],
      nextEdit: ["Mod+Alt+ArrowRight"],
      prevMarker: ["Mod+ArrowLeft"],
      nextMarker: ["Mod+ArrowRight"],
      goStart: ["Mod+Home", "W", "Home"],
      goEnd: ["Mod+End", "End"],
      zoomIn: ["ArrowUp", "Mod+="],
      zoomOut: ["ArrowDown", "Mod+-"],
      split: ["S"],
      trimStartToPlayhead: ["Alt+["],
      trimEndToPlayhead: ["Alt+]"],
      nudgeLeft: ["Num1"],
      nudgeRight: ["Num3"],
      cut: ["Mod+X", "Shift+Delete"],
      copy: ["Mod+C", "Mod+Insert"],
      paste: ["Mod+V", "Shift+Insert"],
      undo: ["Mod+Z", "Alt+Backspace"],
      deselect: ["Escape", "Mod+Shift+A"],
      createCompound: ["Alt+C"],
      groupClips: ["G"],
      ungroupClips: ["U"],
      toolSelect: ["Mod+D", "A"],
      toggleSnapping: ["F8"],
      // Its Auto Ripple closes the gaps an edit leaves, as the magnet does.
      toggleMagnet: ["Mod+L"],
      toggleLoop: ["Q", "Mod+Shift+L"],
      muteTrack: ["Z"],
      soloTrack: ["X"],
    },
  },
];

export const presetOf = (id: string | null | undefined): KeymapPreset => KEYMAP_PRESETS.find((p) => p.id === id) ?? KEYMAP_PRESETS[0];
