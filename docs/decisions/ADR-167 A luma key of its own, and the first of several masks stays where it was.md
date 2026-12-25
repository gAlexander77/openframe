# ADR-167: A luma key of its own, and the first of several masks stays where it was

2026-12-24. Accepted. Extends [[ADR-049 Masks turn rigidly and grow shapes without new fields]],
[[ADR-054 Tracking writes position keyframes]] and [[ADR-133 Crop softness, continuous rotation and regional masks]].

## Context

Premiere, Resolve, VEGAS and Final Cut have four things we did not: a key on
brightness, the Hue, Saturation, Color and Luminosity blends, more than one
mask on a clip, and a mask that follows what it covers.

## Decision

**The luma key is its own field and command** (`lumaKey`, `set_luma_key`;
agents reach it as `remove_background` with `luma`). A kind on the chroma key
would have given one object two sets of numbers, and a clip can need both.
`invert` keys the bright part.

**What is half gone is un-mixed, and a new key is fully soft** (threshold 0.05,
softness 1). Smoke on black is smoke mixed with black, so the shader divides the
black (inverted: the white) back out. That only works while a pixel is no more
opaque than it is bright. A quicker key makes dim parts opaque while they are
still gray. A soft glow over a flat picture of brightness 200:

| Threshold, softness | Darkest point |
|---|---|
| 0.1, 0.2 | 76 |
| 0.03, 0.6 | 149 |
| 0, 0.8 | 184 |
| 0.05, 1 (a new key) | 199 |

The price is that something solid is partly see-through until Softness is
lowered. Smoke, sparks and light leaks are the common case.

**The first mask stays in `mask`; the rest are in `moreMasks`, each with an
id.** Turning `mask` into a list would have meant a migration, and older builds
would have dropped the mask they can draw. Ids keep a mask's keyframes its own
when another is removed. Removing the first moves the second into its place,
keyframes too.

**Commands count from 1** (`set_mask` with `mask: 2`, keyframes as
`mask.2.x`), because an agent reads the list before it knows any id. Without
`mask`, `set_mask` does what it always did.

**Several masks are joined into one picture, then used as one mask.** Each is
drawn into it with the GPU's own blending: add is `a + b - ab`, subtract
`a(1 - b)`, intersect `ab`. One plain mask skips this and takes the old path.

**A mask is its own tracking box.** The middle 70% of it is what gets followed:
the corners of a round mask's box are mostly background. The keys are ordinary
ones on the mask's `x` and `y`. A video's mask follows that video, any other
clip's the video under it.

## Measured

1080p frame through the compositor, GPU included, median of 15 runs of 60
(NVIDIA RTX 500 Ada, machine in use):

| Milliseconds | Before, two runs | After, two runs |
|---|---|---|
| No mask or key | 0.733, 0.803 | 0.785, 0.798 |
| One circle | 0.658, 0.723 | 0.703, 0.720 |
| One star | 0.728, 0.798 | 0.778, 0.772 |
| Chroma key | 0.738, 0.805 | 0.777, 0.807 |
| Masked adjustment | 0.785, 0.857 | 0.805, 0.818 |
| Overlay blend | 0.742, 0.810 | 0.782, 0.790 |
| Two masks | | 1.055 |
| Four masks | | 1.298 |
| Luma key | | 0.775 |
| Color blend | | 0.833 |

24 stills of the old masks, blends and chroma key are the same to the last bit.

## Consequences

- The chroma key's keyframes now animate. The inspector offered them, and the
  renderer never read them.
- A layer that is partly see-through is held in 8 bits, so a Hue blend of a
  nearly gray picture at 60% opacity is up to 5 levels from the browser's own
  canvas. At full opacity all four blends are within 1.
- The joined picture is the canvas's size: a hard-edged mask on a picture
  zoomed in four times is a few pixels softer when it is one of several.
- Tracking moves a mask but does not size or turn it, until
  [[ADR-174 A tracked mask grows and turns with its subject]].
- `scripts/drive/keys-and-masks.js` checks the key, the blends and the masks
  against their formulas; `motion-tracking.js` checks the tracked masks.
