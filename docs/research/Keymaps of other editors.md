# Keymaps of other editors

2026-12-24. Where the presets in Keyboard shortcuts take their keys from
(`src/lib/keymapPresets.ts`, [[ADR-172 Earlier versions restore in place, and a grade leaves as a LUT of its color]]).

Rules for all of them:

- Only actions we have are mapped, and only when the other editor's action
  does the same thing. A near miss stays on our key.
- An action a list does not name keeps OpenFrame's key, unless the preset
  gives that key to another action.
- Chords with the Mac's Control key are left out: Windows has no such key.
- An action a preset leaves without a key is still in its menu or on its
  button. `keymap.test.ts` lists them, so a new one is a choice.

| Preset | Left without a key |
|---|---|
| Premiere Pro | Preview axis |
| Final Cut Pro | Lift, Extract |
| DaVinci Resolve | Select next and previous edit |
| VEGAS Pro | Duplicate, Slide tool, Preview axis |

## CapCut

OpenFrame's defaults are CapCut's already, with additions; the preset drops
the additions.

- [CapCut Desktop tutorial](https://www.capcut.com/resource/capcut-desktop-tutorial)
  (map "Shortcut 1", version 9.9.0). Delete and close the gap is
  Ctrl+Shift+D.
- The page gives M as Mute. The app's own list ([[CapCut desktop]], section
  7) gives M as Marker, and we keep that.

## Premiere Pro

- [Default keyboard shortcuts](https://helpx.adobe.com/premiere/desktop/get-started/keyboard-shortcuts/default-keyboard-shortcuts.html).
  The site refuses automated reading, so this was read **only as search
  excerpts**, not as the whole page.
- Tools: [V, C, B](https://helpx.adobe.com/premiere/desktop/edit-projects/intro-to-editing/edit-video-in-premiere.html),
  and N, R, Y and U from Adobe's pages on rolling edits, rate stretch, slip
  and slide.
- **Less sure:** Track Select (A, Shift+A) and Zoom to sequence (`\`) were
  confirmed only in Adobe's list for
  [Premiere Elements](https://helpx.adobe.com/premiere-elements/using/default-keyboard-shortcuts.html).

## Final Cut Pro

- [Keyboard shortcuts](https://support.apple.com/guide/final-cut-pro/keyboard-shortcuts-ver90ba5929/mac),
  read in full.
- Left out: Replace with Gap (Shift+Delete), as our Shift+Delete closes the
  gap; `[` and `]`, which pick an edge there and clips here.

## DaVinci Resolve

- [Keyboard shortcuts PDF](https://documents.blackmagicdesign.com/UserManuals/DaVinci-Resolve-15-Keyboard-Shortcuts.pdf).
  The address says 15, and the pages say **"DaVinci Resolve 11"**. It is
  the only list of its keys we found from Blackmagic itself, and it is old.
- Confirmed by Blackmagic's later manuals and guides (15 to 18.6): T trim, A
  selection, N snapping, Up and Down for edits, Shift+Up and Shift+Down for
  markers, Shift+Delete to close the gap.
- **The rest is not confirmed for the current version.**

## VEGAS Pro

- [Keyboard shortcuts, VEGAS Pro 2026](https://cdn.borisfx.com/borisfx/Documentation/vegas/2026/en/content/topics/13-appendix/shortcutkeys.htm),
  read in full.
- Auto Ripple (Ctrl+L) maps to the magnet, which also closes the gaps an edit
  leaves.
- Left out: Enter for play and pause, as Enter edits a title here; Ignore
  event grouping, which we do not have.
- The nudge keys are the keypad's 1 and 3. The keymap tells keypad digits
  from the row above the letters.

## Not checked

The keys on a real Mac, a non-US layout, or side by side with any of the
other editors. In the web build the browser keeps some chords for itself
(Ctrl+T, Ctrl+N).
