# ADR-162: An action edit lands the moment of contact on the beat

2026-12-24. Accepted. Builds on [[ADR-148 Punch-ins keep what they applied, angles switch by held opacity, a slideshow is ordinary clips]] (a file's shot list).

## Context

`cut_to_beats` and **Cut clips to beat** put cuts on the beat. Edits of
sports, dance, stunts and games are made the other way around: the ball is
struck or the foot lands on the beat, and the cut falls
where it must. To do that by hand, an editor finds the frame, marks it, and
slides the clip until the marks meet, once per shot.

Two mistakes come with cutting this way from a file that is already edited:

- A clip that starts or ends a few frames past a cut in its own file flashes
  another shot. The file's cuts are not on the timeline, so nothing shows it.
- 24 fps footage on a 30 or 60 fps timeline holds some pictures longer than
  others, and a slow move stutters.

## Decision

**A shot can name the moment that must land.** `cut_to_beats` takes `hit`
instead of `in`: the source second to put on a grid point inside the shot
(`hit_beat`, by default the middle one), with an optional `speed`. A file
that does not reach far enough around it is refused, with the seconds it has
and needs.

**The app finds those moments.** `lib/analysis/action.ts` reads them from the
per-frame scores the cuts are already found in, so they cost nothing more. An
impact is a sudden change, not a large one: a fast pan scores high on every
frame and hits nowhere. So a frame counts by how far it rises above the
quarter second before it. `preview_media` with `shots` lists up to three a
shot, and says they are measured, not understood.

**People get one choice**: AI tools > Beats > On the beat, *Cuts* or *Cuts
and action*.

**`check_project` finds the flash of another shot** (`stray_frames`,
`lib/strayFrames.ts`): up to 0.3 s of a neighboring shot at either end of a
clip, with the exact slip that removes it. It knows the cuts of files
whose shots were listed, in this session or before (`state/shotLists.ts` keeps
them, the newest 400,000 characters; 28 minutes of fast cutting took 88,000).
A cut closer to the next one than a
shot is long may be a flash inside the action, so it counts only up to 0.1 s.

**`even_speeds`** in the shot list names the speeds at which every picture
stays equally long.

**`apply_layout` can follow.** `focus` gives each cell a point of its picture
to center on, or several to follow. A cell showed only the middle of
its picture, so a person at the edge of a wide shot was cut off. The cell is then a mask that slides over the picture while the
picture slides back under it. The mask's soft edge lies outside the cell: on
the line two cells share, two half-clear edges drew a hairline of what lies
behind.

## Measured

A one-minute vertical edit of about 80 shots:

- Laid in 80 ms, framed in 35 ms. Every cut within 0.3 ms of its beat.
- Listing the shots and impacts: 4 to 24 s a file, once.
- The first cut had three shots with a sliver of another one. The first
  version of the rule reported 20, most of them quick cuts inside the action;
  hence the 0.1 s.

## Consequences

- Impacts are the frames with the largest sudden change. A gentle landing is
  missed, and a camera flash is found: look before relying on one.
- Hard cuts in fast motion can score like the motion around them. Those are
  listed as impacts, or not at all.
- `stray_frames` is silent about a file until its shots are listed once:
  4 to 24 s for the files above, too long to do unasked in every check.