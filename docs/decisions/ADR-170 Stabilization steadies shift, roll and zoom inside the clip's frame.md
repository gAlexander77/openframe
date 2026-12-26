# ADR-170: Stabilization steadies shift, roll and zoom inside the clip's frame

2026-12-24. Accepted. Extends [[ADR-058 Motion blur averages the layer over the shutter]]
and [[ADR-160 Scene scores come from FFmpeg on the desktop]].

## Context

Stabilize measured one shift per frame by phase correlation. Handheld footage
also rolls and moves in and out. On such a clip almost all of the shake
stayed, and the picture was cropped for it. The zoom was also a little too
small: most test clips had one to thirty frames with an uncovered edge, up to
1% of the width at the cap. And it took a cut for a jump of the camera.

## Decision

**One shift, roll and zoom per frame, from followed points.** The most
textured point of each cell is followed into the next frame, and the motion
most points agree on is the camera's. A cut or a flash breaks the path instead
of bending it. Three choices made it hold on more than easy pictures:

- A point counts by how exactly it can be placed. A loose limit settled
  between the subject's motion and the background's.
- Points near the picture's edge count more: subjects stand in the middle.
- A cell that has followed the camera so far counts more in the next frame.
  On a drone shot sliding over the ground, near and far ground move apart and
  no one motion fits. Choosing anew each frame jumped between the two, which
  shook a steady shot (3.0 against 2.4 left alone, by the measure below).
  Remembered, it stays with one (2.5). It also halved what was left with a
  tall subject, 0.9 to 0.4 px.

**Shift alone where the background cannot be read.** When less than a sixth of
the picture follows the motion found, in the median frame of a shot, the shot
gets its shift only. A face before a bare wall, in noise, was the one case
found where roll and zoom were worse: the head's own lean was read as 5.5
degrees of camera roll. Every good clip had more than a fifth.

**The picture moves inside the clip, not the clip.** Moving the layer, as
before, moves everything measured on it: a crop, a mask, a border or a
picture-in-picture's own edges shook by what was taken out of the picture. The
correction is now part of the layer's source in the render plan, and the
shader reads another part of the frame. Preview and export share that plan.

**Older clips are drawn as they were.** The new data has `rotation` and
`scale`; without them the old arithmetic runs. Plans made by the code before
and after, for 400 random older clips over 3,600 frames, are the same to the
last digit.

**The least zoom that covers every frame**, in closed form. When a path needs
more than the level's cap, it is held there and smoothed again, 24 times:
holding it once let the shake back in at the limit (twice the frame-to-frame
jump).

**Each frame's own time, when the frame rate varies.** Looked up by the average
rate, corrections went to neighboring frames: on a clip with 28% of its
frames missing 13.0 of 13.4 px stayed, by its own times 0.4.

**A worker, not Rust.** Milliseconds a frame in the browser build, headless,
machine in use:

| | 1080p H.264 | 4K H.264 |
|---|---|---|
| Decoding and reading | 27 | 50 |
| Measuring | 11 to 17 | 5 to 8 |
| One after the other | 38 | 54 to 57 |
| Measured in a worker | 21 to 24 | 43 to 50 |
| The code before | 23 | 47 |

Measuring was over a third of the time at 1080p, but only because it waited
for its turn. In a worker it runs while the next frame is decoded and costs
nothing more, in the browser too, so Rust had nothing left to save.

## Measured

Clips of 180 frames, 1280 x 720, made from real frames with a known camera
path. Shake is what is left after the slow motion is taken out, over the
frame's corners, in pixels (Recommended). Zoom is the crop.

| Clip | Shake | Before | Zoom | After | Zoom |
|---|---|---|---|---|---|
| Shift 14 px | 7.4 | 1.8 | 1.028 | 0.3 | 1.033 |
| Roll 1 degree | 5.4 | 5.4 | 1.001 | 0.4 | 1.027 |
| Roll 4 degrees | 20.1 | 20.2 | 1.016 | 0.2 | 1.118 |
| Zoom 4% | 14.8 | 14.8 | 1.007 | 0.3 | 1.041 |
| 12 px, 2 degrees, 2% | 13.7 | 12.4 | 1.023 | 0.3 | 1.087 |
| The same, a moving subject | 14.6 | 14.6 | 1.043 | 0.3 | 1.080 |
| The same, dark and noisy | 14.6 | 14.7 | 1.042 | 0.5 | 1.079 |
| The same, over a pan | 11.4 | 9.9 | 1.057 | 0.4 | 1.067 |
| The same, over a push-in | 14.1 | 12.7 | 1.023 | 1.5 | 1.078 |
| 14 px, 4 degrees, 4% | 28.0 | 27.4 | 1.046 | 1.1 | 1.150 |
| A quick pan, 8 px, 1 degree | 7.6 | 9.4 | 1.150 | 8.0 | 1.150 |

Roll went from 0.83 to 0.02 degrees on the fifth, 1.57 to 0.02 on the third.
A push-in with no shake at all measures 1.9 this way, so little of its 1.5 is
shake.
Exported from the app over black and over white, no edge pixel differed in
1,080 frames of six such clips.

Eleven real shots (tripods, drones, a slow pan) and darkened copies of two
were judged without the tracker: how unevenly the outer part of the picture
changes from frame to frame. None got worse than left alone by more than 1.2%,
and the pan went from 2.9 to 0.9 (before: 1.6). Three with a cut or a dissolve
inside no longer lurch at it, and take 5 to 7% of zoom where the old code took
15%.

## Consequences

- Better steadying takes more crop where there is roll: that is the price of
  hiding the corners. Least cropping still caps it at 8%.
- A crop or a mask set on a clip stabilized before stays where it was until
  the clip is stabilized again; then it is on the steadied frame.
- A quick pan at the cap is not steadied, only made less jumpy (by a third):
  there is no room left to hide its start and stop.
- The smoothing is on the main thread: 0.1 s for ten minutes, 0.9 s when the
  whole clip is at the cap.
- A split leaves each piece its own frames' moves and five seconds beside them
  ([[ADR-185 A picture is repaired from its own frames, inside its own frame]]).
- One motion for the whole picture: a rolling shutter's skew, a wide lens's
  bend and parallax remain. No truly handheld footage was at hand; the shake
  measured here is synthesized on real frames.
