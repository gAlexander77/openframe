# ADR-185: A picture is repaired from its own frames, inside its own frame

2026-12-25. Accepted. Builds on [[ADR-163 Optical flow is measured on the GPU, between the frames that differ]]
and [[ADR-170 Stabilization steadies shift, roll and zoom inside the clip's frame]].

## Context

Four things other editors have were missing: noise reduction that uses time,
deflicker, lens correction, and curves over the hue. The effect named Reduce
image noise works inside one frame, so it buys less noise with less detail.

## Decision

**Noise: five frames, moved along the motion between them, then a light touch
inside the frame.** `clip.denoise { amount }`. The two frames before and the two
after are aligned to this one by optical flow and two rounds of refining, each
patch counts by how well it agrees with this frame, and the average is finished
by a small edge-keeping blur, scaled to the noise that is left. Where nothing
agrees (something new, a cut) only the finish works.

- The frames are source frames, found by source time, so a frame looks the same
  in the viewer, an export, after a seek, and in a clip that is split, trimmed,
  reversed, retimed or inside a compound. Frame blending and optical flow mix
  frames that were cleaned first.
- The cursor lends copies, never the decoder's own frames. Five of those held at
  once starve the hardware decoder: it stops answering, and the viewer hangs.
- A field of the clip, not an effect: an effect gets one finished picture, after
  crop, scale and grade, and has no way to its neighbors.

**Lens: one amount, a fisheye's own geometry.** `clip.lens { amount, fill }`. A
point at the angle t from the lens's axis is drawn t from the middle where a
straight picture has it at tan(t). That has an exact inverse, so tracking, pins,
masks that follow and reframing map points through it in both directions. It
works inside the clip's frame, under its crop and masks, as Stabilize does: the
frame, the crop box and the handles do not move. In a clip with both, the
straightened picture is the one that is steadied, though the shake was measured
on the filmed one.

**Deflicker: measured once, stored on the clip.** `clip.deflicker { from, rate,
times?, gain[] }`, a gain per source frame, by the same kind of job as Stabilize.
Smoothing the light needs about a second on either side, which a live pass
cannot have after a seek. A frame's light is compared with the last one's patch
by patch, and the median change is the light's, so what moves through the picture
has no say. A cut starts over. Light more than a fifth off the smooth path is a
flash or a lamp, and stays, unless it swings that far more than six times in two
seconds: a flash is rare, and what comes again and again is flicker, however
strong. The answer says how far the light strayed before and after, and how many
flashes were left. Light that strays by less than 0.3% is not touched. White that
is burnt out stays white.

Five seconds past each end of the clip are measured too, since a transition shows
them, and slips and trims take them back. Beyond that a frame is drawn as filmed.
Holding the nearest gain there is worse: the light of one frame says nothing about
the next one's (5.6 to 8.2% off, against 5.0, where the light pumps by 7%).

**A piece keeps its own measures.** Splitting a clip leaves each piece the frames
it shows and five seconds beside them, of Deflicker's gains and of Stabilize's
moves, which had the same flaw. Whole in every piece, an hour cut 300 times saved
224 MB of gains, and its moves came to more than a string can hold, so such a
project could not be saved at all. A piece trimmed out by more than five seconds
shows the frames beyond as filmed (Deflicker) or as steadied last (Stabilize)
until it is measured again.

**Curves over the hue live with the other curves**: `adjust.curves.hueSat`,
`hueHue`, `hueLuma`, points `[hue, change]`, 0.5 leaves it, the ends joined.
They run in the HSL bands' step and add to them, grays untouched. So copy and
paste, presets, adjustment layers and .cube files carry them without code of
their own. Match color keeps them, as it keeps the luma curve. 0 and 1 are the same
red: `set_curve` refuses two different changes there, where it used to drop one.

**Another shot in the clip's place** (Replace clip) keeps the lens correction and the
noise reduction, with their keyframes: they are settings, and the next take is
often from the same camera. What was measured on the old frames goes.

## Numbers

NVIDIA RTX 500 Ada, D3D11. Noise added to a clean clip, the exported file against
the clean one, in dB:

| Noise (of 255) | As filmed | Reduce image noise (its best) | Now, usual amount | Now, 100 |
|---|---|---|---|---|
| 10 | 31.4 | 42.0 | **45.0** (40) | |
| 20 | 25.4 | 36.0 | 37.3 (50) | **39.8** |
| 35 | 20.7 | 27.4 | 30.5 (65) | **33.6** |

On frames without compression the picture keeps 95 to 98% of its sharpness at
noise 5, 86 to 90% at 10, and 64 to 73% at 20. Averaging without following the
motion reached 32 to 37.7 dB at noise 5, against 39.6 to 42.9, and smeared what
moves. A frame takes 5.1 ms at 1080p and 11.6 at 4K (medians).

- Lens: the worst line of a drawn grid is 20.7 px off straight at 640 px wide,
  and 0.3 after; one bent the other way, 22.6 and 0.7.
- Drawn at two thirds of its size, a clip keeps 99.9% of its sharpness at the least
  amount. Read through mipmaps, as motion is measured, it lost 13%.
- Flicker: 8.4% from frame to frame before, 0.4% after, in a shot with a lamp
  switched on, a flash and a cut. The light is at most 2.1% off the true one (6.8
  before), and the flash is as filmed. Every third frame a quarter darker: 25.2%
  before, 0.4 after, and 0.5 through a dissolve past the clip's end.
- Noise and flicker in one clip: 26 to 28 dB as filmed, 34 to 38 with the noise
  taken out, 37.4 to 38.5 with both. Neighbors are evened out before they are
  averaged, so a pumping frame is not taken for a changed one: one a quarter
  darker goes from 27.8 to 33.9 dB, and to 30.9 without that.
- Hue curves: the viewer and the .cube's own arithmetic differ by at most 1 of
  255; FFmpeg applying the file differs by 0.5 on average.

**In the desktop app, on an Intel Arc chip,** the first version of the drive passed
but for two of its limits. The grid's worst line went from 20.79 px to 0.63 filled
and 0.55 whole, but one line fewer was found in the whole picture (8 of 9), which
the drive took for a failure; it now asks for lines under 1 px off. And a point
dragged to 0.2 on a hue curve landed at 0.178: the drive measured the graph while
its pane was still rising into place. Strong flicker, pieces of a split, a picture
drawn smaller and the other later checks have not run there yet.

**Tried and dropped.** Averaging only what stands still (smears). A cut test on
the spread of the patches alone (missed a cut between equally bright shots; the
scene detector finds it).

## Consequences

- Old projects have none of the four fields and draw as before, at no cost: the
  passes and the extra frames exist only for a clip that asks for them.
- Noise reduction is heavy: about 220 MB of the GPU's memory at 1080p and 880 at
  4K (estimated), and five frames decoded per seek. A slow machine drops frames
  while playing; the export has them all.
- Not corrected: the bands a rolling shutter draws under mains light, pumping
  slower than about a second, a lens whose bend is not centered, color fringes.
- A flash's own frame keeps its pump, and a real step of the light smaller than a
  fifth is softened over about a second.
- Lengthening a clip by more than five seconds needs Deflicker again, as
  lengthening it at all does Stabilize.
- Light that flashes more than three times in two seconds on purpose (a strobe) is
  evened out: leave Deflicker off there. A lamp switched on in light that pumps by
  more than a fifth comes on over some six frames.
- FCPXML and OTIO exports say that none of this, nor stabilization, is in them.
- `scripts/drive/repair-picture.js` measures all of this but the .cube, which is
  `export-lut.js`'s.
