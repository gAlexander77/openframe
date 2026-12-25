# ADR-177: Queued exports outlive the app, and wait to be asked

2026-12-25. Accepted. Amends [[ADR-168 Masters are encoded by FFmpeg, and exports wait in one queue]].

## Context

The export queue lived in the page. Closing the app, a crash or a reload lost
every export in it, and a person who queued five before bed and found the
computer restarted had to set up all five again. `--render` could not leave
the background out, though the dialog and agents could.

## Decision

**Each queued export is a file** in the app's local data (`export-queue/`),
from the moment it is added until its file is made or a person cancels or
removes it. It holds what the page needs to make it: the project as it was, the
worked-out plan and the captions. It gets its name only once it is whole.
Desktop only: a browser cannot open the file it was given again.

**One that fails stays, with the reason**, to be exported again once that is put
right: a drive plugged in, space made, a file brought back. At first a failure
ended it, so a night's queue whose media was on a drive nobody had plugged in
was gone after one press of Export.

**The path stays in Rust** (ADR-012). The page asks for an entry by its key,
and never sees or sends where it goes.

**Its file is locked while an app has the export.** The system lets go of the
lock even when an app crashes, so what is not locked is left over, and a second
copy of the app does not offer the first one's running exports. There is no
"in progress" flag to be wrong after a crash.

**It waits to be asked.** After a restart the title bar says "3 left to export";
the list has Export and Remove for each and one button for all. An app that
starts exporting by itself slows down whoever opened it to edit. Premiere's
Media Encoder and Resolve wait too.

**It starts over, and replaces only what it was meant to.** The half-made file
is deleted when the app closes, as before. The entry holds the size and the time
of the file that was there when it was added: any other under that name now,
newer or older, is not the one the person agreed to replace, and the export takes
a numbered name.

**`--render` takes `--transparent`**, for ProRes 4444 and WebM; with another
format it ends with the reason and exit code 1.

## Checked

In the desktop app: three exports queued, the window closed at 56% of the
first, the app started again. All three were listed and nothing else was left
in the folder. Two were made, with the background the project had when they were
added and not the later one, and a newer file under one's name was kept. A
reload of the page keeps the queue too, and an export whose folder is gone says
so and stays. The lock, the numbered name and the keys have Rust tests
(`export.rs`), the list `exportQueue.test.ts`.

## Consequences

- An export started from the dialog and watched there is not in the queue, and
  closing the app ends it for good. The dialog is in the way of nothing else,
  and it asks before closing.
- The reason one failed is in the list until the app closes. After that it is
  left to export like any other, and trying says it again.
- An agent's `job_id` does not outlive the app; the export is in the person's
  list.
- An export of 40 s with one title is a 2 KB file. A long project is as big as
  its project file.
