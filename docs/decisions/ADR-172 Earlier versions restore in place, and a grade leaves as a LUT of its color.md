# ADR-172: Earlier versions restore in place, and a grade leaves as a LUT of its color

2026-12-24. Accepted.

## Context

Four everyday things were missing: going back to an earlier version of a
project, importing a folder, another editor's keys, and taking a grade
elsewhere. Two of them hid a problem.

- **There was no earlier version to go back to.** The desktop kept one
  backup, `<id>.json.bak`, and wrote it again at every autosave, 800 ms after
  every edit. A bad edit an hour ago was in both files. The web build kept
  none.
- **A LUT cannot hold a whole grade.** It maps a color to a color. It knows
  nothing of where a pixel is, of its neighbors or of the time.

## Decision

**Versions, thinned by age.** While a project is edited, the state before a
save is kept about every 5 minutes: all of the last two hours, then the last
of each hour for two days, then the last of each day, for the newest 30 days
that have one. At most 50 MB a project; the newest always stays. The rule is
one function (`lib/backups.ts`) and the platforms only copy, list, load and
drop files. The `.json.bak` stays as it was: it guards against a damaged
write, not against a bad edit.

**A restore replaces the open project, and the present state is kept first.**
If that cannot be kept, nothing is restored. It is one undo step, and the
project keeps its id and its present name. Opening a copy instead was the
other choice: safe too, but every restore would leave two projects of one
name on Home, and what refers to the project's id would follow the wrong one.
Only when the project's own file cannot be read does a version open as a
copy, "<name> (restored)", because there is no present state to keep; the
damaged file is left alone. A damaged version changes nothing and says so.

**A folder goes to the library, not the timeline**, as one undo step.
Subfolders become media folders, a file the project has is not taken twice,
and one message counts what was skipped. Over 200 files it asks; over 2,000
to import, or 20,000 in all, it refuses and says to take a folder inside.

**A preset of keys lies under a person's own changes.** Defaults, then the
preset, then their changes; a chord an upper layer claims leaves every other
action. Choosing a preset therefore never replaces a person's change, and
there is nothing to ask. Only actions we have are mapped, from the vendors'
own lists ([[Keymaps of other editors]]).

**Exporting a grade evaluates it at 33 points a side.** `lib/gradeLut.ts`
mirrors the shader's color on the CPU: colorize, sliders, look, the clip's own
LUT, curves, wheels, HSL and fade. Vignette, grain, sharpen, masks, effects
and an adjustment layer's opacity are left out, and the message and the
tool's answer name the ones the clip has. An animated color is taken at the
playhead, and the answer says so. Rendering an identity picture through
the GPU would have avoided the mirror, but it reads back 8 bits a channel,
and those steps would show once the LUT is graded further.

## Measured

- Of 7 real projects the largest is 94 KB, with a summary of about 6 KB: some
  75 versions come to about 7 MB.
- 201 small pictures imported as a folder in 12.2 s (web build, headless).
- The LUT, on 4,900 colors in 8-bit levels against the viewer's own picture:

| Grade | Moves colors by | File in our app, mean / max | FFmpeg `lut3d`, mean / max |
|---|---|---|---|
| A light correction | 18.5 | 0.08 / 3 | 0.41 / 3 |
| Every tool at once | 18.9 | 0.23 / 3 | 0.53 / 3 |
| Pushed until colors clip | 51.5 | 0.16 / 8 | 0.28 / 8 |
| An adjustment layer | 9.6 | 0.15 / 2 | 0.44 / 2 |

  The CPU mirror itself is never more than 1 level from the viewer. What is
  left is the grid: between two points a LUT rounds the corner where a color
  starts to clip.

## Consequences

- `adjustRgb` and `adjustColor` in `shaders.ts` must change together;
  `scripts/drive/export-lut.js` fails when they part.
- A version holds the edit, not the media: footage deleted since stays gone.
- A preset is as current as the vendor's page. Resolve's published list is an
  old one; the research page says which of its keys are unconfirmed.
