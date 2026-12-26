# ADR-187: The export dialog makes the other shapes too

2026-12-25. Accepted. Builds on [[ADR-168 Masters are encoded by FFmpeg, and exports wait in one queue]].

## Context

An agent could make a project in any set of shapes with `export_versions`, each
shot framed on its subject. A person could not: Home's **Export selected** added one
more shape, and anything else meant a copy of the project for each. The same video
in 16:9 and 9:16 is an ordinary wish.

## Decision

**The dialog has an "Also in" row** with the shapes the project is not in. The
export button then says how many files it makes. The project's own shape goes in
the queue first, with the dialog's settings. The others are made from the project
as it was at that click, by the code `export_versions` uses, and join the queue with
the same settings.

**One question about where.** Asking for each file would be up to four save dialogs,
and a system save dialog cannot be answered for four files. The first file's folder
is used for the rest, under its name and the shape ("Trip 9x16.mp4"). They go in by
the way agents' files do, which never replaces a file: a second time gives
"Trip 9x16 (2).mp4".

**Desktop only.** A browser gives a page one file for one click, so the row is not
shown there.

**The choice is not remembered.** It would make extra files, and minutes of work,
the next time someone exports for another reason.

## Consequences

- When part of a subject does not fit a shape, a message says in how many shots.
  Which ones is in `export_versions`' answer and not in the dialog.
- `scripts/drive/export-also-in.js` checks the files, their sizes and lengths, that
  the folder is asked for once and that the project is unchanged. It needs the
  desktop app.
