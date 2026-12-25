# Finding the subject, 2026-12-24

What was measured for [[ADR-164 Auto reframe finds the subject by itself]].

## The clips

141 short clips, 16:9, each with the subject's center labeled through time.

- **Filmed, 37:** public-domain footage from `fixtures/media`: people talking,
  a person crossed by a panning camera, vehicles, aircraft, satellites, globes,
  scenery. Labeled by eye.
- **Synthesized, 84:** 21 kinds of flat-colored picture made by a script with
  known positions, four of each: walking, dashing, at an edge, two near and two
  apart, one of two moving, a crowd, a face filling the frame, night, a
  silhouette, a panning camera, a cut inside, burned-in bars, subtitles, gray.
  Half (42) were used to choose weights, half held out.
- **Hard, 20:** five kinds of synthesized scene with busy surroundings, also
  halved.

- **A real edit, 77 (second round):** shots framed by hand. Half were used to
  choose, half held out. Only the numbers are kept here.

The score is the share of frames with the subject's center in the middle 60%
of the 9:16 frame. "Right" is a clip where that holds for 90% of its frames.

## Results

| Middle 60% / clips right | Filmed | Synthesized, tuned on | Synthesized, held out |
|---|---|---|---|
| Center crop | 40 / 41 | 11 / 5 | 8 / 2 |
| `auto_reframe` before (centered box, tracked) | 40 / 35 | 9 / 5 | 6 / 2 |
| The maps before, as `make_short` | 66 / 54 | 91 / 88 | 88 / 81 |
| The maps with skin | 72 / 62 | 89 / 86 | 91 / 86 |
| `auto_reframe`, first version, from the keys it writes | 77 / 76 | 93 / 93 | 93 / 93 |
| `auto_reframe`, second round | 82 / 81 | 92 / 90 | 92 / 93 |

On the hard set it is right in 10 of 10 and 9 of 10, in both rounds. A clip gets
1.5 keys on average. Without motion the filmed clips drop to 75, the synthesized
to 92 (both from the first version).

| Middle 60%, a real edit | Used to choose (39) | Held out (38) |
|---|---|---|
| Center crop | 80 | 72 |
| `auto_reframe`, first version | 56 | 59 |
| `auto_reframe`, second round | 78 | 69 |

**How sure it is, first version.** 16 clips were framed wrong: 14 said "low", 1 "medium", and 1
"high" (sand, which has skin's hue). Of the 125 framed right, 31 said "low" and
7 "medium". So on this set, chosen to be difficult, about a third of the clips
are to be looked at, and that finds 15 of the 16 mistakes. On the real edit that
did not hold: 48 shots said "high" and 21 of them were off.

**Second round.** "high" on 37 shots of the halves used to choose, 1 off, and on
27 of those held out, none off. The real edit gets 18 "high", 33 "medium" and 26
"low", so most of it is listed to be looked at.

## What was learned

- The old default did no better than a center crop. The box tracker faithfully
  follows whatever happens to be in the middle.
- Skin's hue is cheap and worth 6 points on filmed clips, but only as an
  addition to what already stands out: sand, wood and warm light share it.
- Motion helps only after the camera's own is taken out, and by 1 or 2 points.
- If fewer than half of a clip's frames have a clear subject, the center is
  better than following the few that do.
- Clips made or picked to test finding a subject have subjects far from the
  center. A real edit mostly does not: the center crop is right in 60 of 77.
  Test against the center crop on real edits.
- How much of a picture stands out says how far to trust what stands out most.
  Where leaving the center was right, the map's mean was 0.12; where it was
  wrong, 0.22. No fixed pull works for both.
- A window that counts its edges at 0.2 of its middle centers on one bright
  detail; at 0.5 it holds more of the subject (filmed 80 to 82, the real edit's
  first half 70 to 78).
- A frame that holds four fifths of all that stands out is rarely wrong. How
  strong the next best window is said nothing.
- Some misses are a choice: with two subjects, an editor may take the other one,
  or the space between them.
- What still fails: scenery with no subject, a dark figure at night, clouds, a
  small satellite.

## Limits

- The real edit is one edit by one editor. A shot is 1.3 points, so a few points
  either way are noise. Its held-out half was looked at twice: once with a flatter
  window and no rule for the center, then with the final settings. Filmed and
  synthesized clips were all used, as a limit on what could be lost.
- The filmed set is small and was used to choose the threshold for "nothing
  stands out" and the cost of a pan, so its numbers are optimistic.
- Synthesized figures are easier than real footage: clean edges, no shading.
- The skin cue is a hue, not a person detector. How evenly it serves every skin
  tone and light was not measured.
