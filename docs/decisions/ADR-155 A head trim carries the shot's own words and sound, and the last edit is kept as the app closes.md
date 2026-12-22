# A head trim carries the shot's own words and sound, and the last edit is kept as the app closes

2026-12-22 · Accepted

An audit of the running app found two ways to lose work without a word: a
caption that slides off its speech, and an edit that is gone after a reload.

## Head trims

With the magnet on, trimming the start of a main-track shot leaves the
shot's start where it was and pulls everything later forward. The old
linkage compared starts, saw no move, and left the captions behind by the
frames trimmed.

`settle` in `ops.ts` now sees a head trim as its own kind of move. What
belongs to the shot moves by the frames trimmed. What lies over the removed
part depends on what it is:

- A caption, or sound extracted from the shot, is trimmed with it and
  removed when nothing of it is left. Its words are no longer in the edit.
- A title or overlay keeps its length and its offset from the shot's start.
  Someone placed it on the shot, not on a word.
- Captions of a voiceover follow the voice clip, not the picture.
- A music bed over two or more complete shots stays, as before.

This changes one part of [[ADR-147 Story tools reuse the title, the roll and the detached sound]].
It left a person's edge drag on an extracted pair out of sync, with the red
counts. With magnet and linkage on, a head trim now takes the sound along,
as `trim_clip` does for agents. The picture's end and both edges of the sound
still trim alone, which is how a J or an L cut is made by hand, and with
either switch off so does the picture's start; the counts show then.

A shot with a speed curve or a freeze carries nothing on a head trim: its
frames trimmed are not its seconds of source.

## The last edit

Autosave waits 800 ms after a change. A page that is closing cannot finish
a write to the origin private file system: those calls are asynchronous and
the browser may end the page before they settle. `localStorage` is
synchronous, so what it accepted is there at the next start.

- When the page is hidden, the app starts a normal save and also puts the
  unsaved project in `localStorage` under `ve.unsaved.<id>`. When the page
  goes away it does the second part again.
- The next start saves each kept copy into its project before the project
  list or a project can be read, then removes it.
- `localStorage` holds about 5 MB for the site. A larger project does not
  fit; then the browser's own "Leave site?" question appears.
- A crash or a power cut inside the 800 ms still loses that edit.

On the desktop, the close request is held until the save is done, for at
most four seconds. If the edit was neither saved nor kept, the window stays
open once with a notice, and the second close goes through. Tauri's
`onCloseRequested` closes the window with `destroy()` after the handler, so
the capability file needs `core:window:allow-destroy`. Without it the
window would never close.

## Missing media

A project whose files moved played black and exported an error with no name.
Opening a project now runs the check Manage media ran on request, four files
at a time. The format is judged by the file's name or bytes, never by the
label in the library, which a person can change to anything. A file that is
there but that this machine cannot decode is not called missing.
