# ADR-174: A tracked mask grows and turns with its subject

2026-12-25. Accepted. Extends [[ADR-054 Tracking writes position keyframes]]
and [[ADR-167 A luma key of its own, and the first of several masks stays where it was]].

## Context

Track mask wrote position keys only. A subject that came twice as close
outgrew its mask, and one that turned left it behind. Premiere, Resolve and
Mocha follow position, size and angle.

## Decision

**The box search finds the subject, a fit then reads its size and angle.**
`BoxTracker` compares the box's picture at whole positions and knows nothing of
size. From where it lands, `ShapeTracker` solves for the position, size, angle
and brightness that turn the subject's first picture into this frame's (least
squares; pixels that disagree, the background in the box's corners, count
little). Stabilize's estimator ([[ADR-170 Stabilization steadies shift, roll and zoom inside the clip's frame]])
was tried first: it was up to 35 to 52 px off on subjects that grew, and lost a
small one on most frames.

**Never worse than position alone.** Where the picture cannot tell the size (a
bare wall, a blur), the size and angle hold and the box search's own step is
taken. "Cannot tell" is the fit's standard error at the box's corner, over 0.05
of an analysis pixel (the picture is read 320 wide), or a match no better than
what finds a lost subject again.

**Nothing is written when nothing changed.** A size or angle that never moves
the box's corner by more than half an analysis pixel over the shot is taken as
the tracker's error and held, so a mask does not breathe on a subject that only
moves. On 99 such subjects the largest false change was under 0.4 px in nine of
ten; 8 sizes and 7 angles still passed as real, all under 1.5 px.

**Always on for masks, no option.** The keys are ordinary ones on the mask's
own width, height and rotation, so a person who wants the size kept deletes
those. A shape gets only the numbers it has: a line its rotation, a band its
height and rotation. Keys already there are replaced from the playhead on.

**The change is measured where the mask is drawn.** The subject is carried
through the video's crop, flip, rotation, zoom and speed onto the picture the
mask sits on. A zoom keyed on the video therefore also grows an adjustment
layer's mask over it, which position alone got wrong too.

**Keys sit on the frame shown.** The render plan looks a frame up a quarter of
one late, to be sure of landing in it. Pins, masks and reframing all read the
path at that later time and ran a quarter frame ahead of the subject: 2 px at
7.5 px a frame. All three now read it at the frame's own time.

**A locked track is refused before the video is read**, not after.

## Measured

In the app, on encoded H.264 clips of 90 frames with a known motion. How far
the mask's edge is from the subject's, in pixels of a 1920 canvas, RMS and
largest:

| The subject | Before | After |
|---|---|---|
| Stands still | 3.1 / 3.1 | 0.0 / 0.0 |
| Only moves | 2.6 / 3.8 | 0.5 / 0.9 |
| Grows to twice its size | 97 / 168 | 1.2 / 2.0 |
| Turns 30 degrees | 53 / 89 | 0.6 / 1.0 |
| Moves, grows and turns | 122 / 215 | 1.5 / 2.7 |
| Moves, shrinks to half, turns | 175 / 373 | 1.2 / 2.2 |

The largest error in the last four was 1.6 px in position, 0.6% in size and 0.2
degrees; before, 169 px, 100% and 30 degrees. Still and moving subjects get `x`
and `y` keys alone; a steady growth or turn is two keys a number. A clip took
3.2 to 4.9 s instead of 2.8 to 3.8, single runs on a busy machine.

120 random subjects, some small, dim or in heavy noise, drawn as gray frames
without the app. The largest error of the edge over 45 frames:

| | Median | Three in four under | Nine in ten under | Worse by 3 px or more |
|---|---|---|---|---|
| Only moving, before | 6.9 | 15.2 | 105.5 | |
| Only moving, after | 2.2 | 10.3 | 78.7 | 6 |
| Growing and turning, before | 126.9 | 218.8 | 348.7 | |
| Growing and turning, after | 2.6 | 13.1 | 245.6 | 0 |

Two of the six had lost their subject before as well (76 and 486 px). The other
four are flat subjects in noise, where the fit was sure of a size 3 to 5% or an
angle 6 degrees off and took the position along: 11 to 29 px, from 7 to 18. A
stricter limit (0.04) left four, but then three in four of the growing ones were
under 28 px instead of 13.

Real shots were looked at, not measured: heads that lean and nod, a turning
object that comes from far away, a still building, a cut. The mask stayed on
what it had tracked before, and grew where the subject came closer.

## Consequences

- Keys are replaced over the frames that were tracked. Those after them stay, on
  an adjustment layer that goes on over other clips; they were deleted with the
  rest.
- Slow motion drawn between two source frames is followed as far between them. It
  was read at the first, so a pin, a mask or a reframe trailed a fast subject by
  up to a source frame's move and had a key on every frame.
- Where the video is scaled to nothing there is nothing to follow, and those
  frames are left out. Dividing by that scale used to collapse the whole track.
- One size and one angle: a subject seen from another side changes shape in a
  way neither describes. A head that turned to the side pulled the mask off the
  face by about 50 px in one real shot, as it did before. A ball spinning under a
  fixed camera turned its mask by 4.5 degrees, though its outline did not turn.
- A cut inside the clip was not noticed: the mask went on to whatever was most
  alike in the next shot. It ends there now
  ([[ADR-179 Tracking ends where the shot does]]).
- Something that shrank to under a fifth in a second and a half was lost a third
  of the way in, as before; the message says so.
- Pinned titles and stickers still moved only, until
  [[ADR-186 A pinned title can grow with its subject, and a dissolve ends the shot]]. `trackPath` can now read their
  subject's size and angle as well, so growing with it would be a small step.
- `scripts/drive/motion-tracking.js` checks a mask on its own video and one over
  a mirrored half-size video, against the known motion.
