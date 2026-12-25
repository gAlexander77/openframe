# ADR-176: Optical flow knows what passes in front, and blends whole regions it cannot follow

2026-12-25. Accepted. Amends [[ADR-163 Optical flow is measured on the GPU, between the frames that differ]]:
its fallback, its cut test and its known flaws.

## Context

Optical flow tore: a limb that jumped more than about 100 px between pictures
came out in pieces, and thin lines whipping past broke up or vanished. Someone
who turned it on for a fast shot could get a worse picture than blending. A
viewer notices a tear far more than a brief ghost.

Looking at each stage showed that the limb's measured motion was mostly right,
even at 200 px a picture. The picture was lost afterwards:

- A thing that jumps further than its own width leaves two motions that both
  agree perfectly halfway: its own, and that of the still ground behind it. The
  choice between them was a coin toss, pixel by pixel.
- The test for something that "went missing" then flagged the ground behind it,
  and blended holes into it.
- Ground that is covered or uncovered matches nothing, so it carried random
  motions, which drew smoke around whatever moved.

## Decision

**What is in front wins.** The ground's motion near a point is the one most of
the picture there shares. Something that moves over it is in front when the
ground it goes to and the ground it leaves are each seen in one frame only.
Ground that is covered or uncovered moves with the ground.

**Doubt is a region's, not a pixel's.** Of what changes in a region beyond the
ground's motion, the share that no measured motion explains says whether the
region can be followed. A limb that is followed leaves almost none unexplained,
a thin line whipping past almost all of it. Folds count as unexplained too:
neighbors that both move over the ground but not together, which is what the
patches of a torn hand look like, each of them sure of itself. A region in doubt
blends, with a wide, soft border, the same for every moment of the pair.

**A blended region is exactly Blending.** It used to change over in the middle
half of the way, which left one frame standing at a quarter and three quarters,
0.2 to 0.65 dB under a plain mix over a clip.

**A cut is a pair of which less than a tenth matches**, not a fifth. Of the 94
hardest changes FFmpeg finds in the public-domain fixtures, 79 match 4% or
less. Fast graphics over a still ground match 10 to 20%, and stood still.

## Numbers

PSNR in dB over every moment between the pictures, and tears: edge energy that
neither frame nor the true picture has, a picture's sum, the mean of the clip.

| | Blending | Flow before | Flow now | Tears before | now |
|---|---|---|---|---|---|
| Limb jumping 60 px | 27.96 | 34.84 | **35.86** | 1.06 | 0.33 |
| Limb jumping 120 px | 26.15 | 30.92 | **37.76** | 2.62 | 0.66 |
| Limb jumping 200 px | 24.35 | 25.91 | **32.22** | 3.48 | 0.74 |
| Limb jumping 120 px, motion blur | 28.35 | 31.32 | **34.41** | 3.64 | 1.14 |
| Limb swinging | 27.63 | 30.35 | **31.34** | 2.15 | 0.66 |
| Thin lines, 90 px | 20.23 | **21.02** | 20.26 | 1.47 | 0.08 |
| Thin lines, 40 px | 19.73 | **21.76** | 20.74 | 1.07 | 0.25 |
| Bare branches, 110 px | 14.15 | **15.94** | 15.02 | 6.05 | 1.20 |
| Sparks | 27.63 | 27.62 | **27.68** | 1.42 | 0.73 |
| Whip pan, 220 px | 18.42 | 28.14 | **44.74** | 3.14 | 0.00 |
| Zoom | 21.69 | 28.74 | **31.49** | 3.26 | 1.29 |
| Large flat shapes, 90 to 180 px | 17.40 | 18.06 | **20.42** | 1.41 | 0.78 |
| Evenly spaced bars | **13.66** | 11.78 | 13.58 | 253.73 | 9.20 |
| Cut | 16.26 | held | held | 0 | 0 |
| Flash | **30.02** | 13.44 | 13.44 | 0 | 0 |
| Filmed hands, 1 frame of 2 | 25.00 | **26.02** | 25.70 | 0.75 | 0.12 |
| Filmed hands, 1 of 4 | 22.88 | 22.71 | **23.24** | 1.01 | 0.11 |
| Filmed hands, later, 1 of 2 | 26.89 | **29.36** | 28.53 | 1.03 | 0.21 |
| Filmed hands, later, 1 of 4 | 24.11 | **24.37** | 24.30 | 1.57 | 0.15 |
| Filmed from above, 1 of 2 | **38.29** | 37.46 | 37.45 | 0.00 | 0.01 |
| Filmed from above, 1 of 4 | 37.38 | **39.47** | **39.47** | 0.00 | 0.00 |
| Filmed street, 1 of 2 | 30.57 | 36.73 | **36.76** | 0.01 | 0.00 |
| Filmed trees, 1 of 4 | 35.39 | **36.23** | 36.20 | 0.00 | 0.00 |
| Filmed close-up, 1 of 4 | 32.21 | 32.64 | **32.92** | 0.59 | 0.19 |
| Filmed grass, 1 of 4 | 32.34 | **33.65** | **33.65** | 0.00 | 0.00 |
| A photo panned, 1 of 4 | 30.60 | **32.36** | **32.36** | 0.00 | 0.00 |
| Satellite pictures with a cut, 1 of 4 | **24.77** | 20.73 | 20.73 | 0.00 | 0.00 |
| Rendered lines over a globe, 1 of 4 | 27.12 | 32.73 | **32.77** | 0.23 | 0.25 |
| Graphics with cuts, every frame new | **17.86** | 15.76 | 16.23 | 1.03 | 0.43 |
| Graphics with cuts, held 3 | **17.38** | 13.44 | 13.57 | 0.68 | 0.00 |
| Sliding panels, every frame new | 23.55 | 23.89 | **23.95** | 0.52 | 0.00 |
| Sliding panels, held 2 | 23.16 | **24.98** | 24.42 | 2.22 | 1.49 |
| Wiping panels, held 3 | 23.16 | 23.10 | **23.96** | 0.27 | 0.00 |
| Moving titles | 22.99 | 22.79 | **23.94** | 6.88 | 3.91 |
| FFmpeg testsrc2, every frame | 21.48 | 25.14 | **25.66** | 0.42 | 0.04 |
| FFmpeg testsrc2, held 3 | 21.44 | 22.15 | **23.37** | 0.31 | 0.03 |

**The trade.** Six of these lost more than 0.2 dB to a clean blend: thin lines
(0.8 and 1.0), branches (0.9), filmed hands at half rate (0.3 and 0.8) and
sliding panels held 2 (0.6). Torn pieces that lie in the right
place score better than two faint whole hands, and look worse. All of them
still score above blending. What scores below it is a cut or a flash, where the
first frame stands on purpose, one slow shot that has not changed, and the bars
by 0.1 dB.

On an NVIDIA RTX 500 Ada at 1080p, measuring a pair went from 5.1 to 5.5 ms and
each moment from 2.1 to 1.9; at 4K from 5.7 to 6.0, and from 3.3 to 3.1. On an
Intel Arc at 1080p, on a machine busy with other work, a pair went from 12.5 to
14.8 ms and a moment from 5.4 to 6.4 (medians of 50; the quietest tenth took 7.7
and 8.7, and 3.0 both times). All passes compile in about a third of a second,
as before. Memory at 1080p went from 79 to 85 MB.

**Tried and dropped.** Blending the whole pair when much of it is in doubt was
no better than blending its regions. Doubt pooled twice as wide lost more of
what was followed well. Calling a pixel hidden only when its own match is poor
cost 7 dB at 120 px. Counting ground that looks alike in both frames as matched
let dark cuts pass the cut test. A looser rule for flat colors, without the
one for folds, gained up to 2.8 dB on the drawn limbs and left the filmed hands
torn.

## Consequences

- Known flaws: a repeating pattern (bars, a fence) that moves by more than half
  its spacing can be taken to move the other way, as wheels seem to in film;
  small letters that slide can garble; one large flat shape can be sharp on one
  side and doubled on the other.
- A cut between shots that share a large still part (black bars) blends for
  the length of one source frame instead of holding.
- A source 640 px wide blends more than the same picture at 1920, as the
  distances are in pixels of the picture motion is measured on. There a limb
  jumping 20 and 40 px lost 0.8 and 0.5 dB, and thin lines 1.1; one jumping
  67 px gained 0.6.
- `scripts/drive/optical-flow.js` jumps a limb by 60, 120 and 200 px and sweeps
  thin lines, against the true pictures. The version before fails it.
