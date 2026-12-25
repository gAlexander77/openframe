# ADR-163: Optical flow is measured on the GPU, between the frames that differ

2026-12-24. Accepted. Extends [[ADR-051 Frame blending draws the layer twice from two cursors]].
What it does where it cannot follow, its cut test and its known flaws are now
[[ADR-176 Optical flow knows what passes in front, and blends whole regions it cannot follow]].

## Context

A slowed clip repeats its frames or mixes two neighbors, and a mix shows
everything that moves twice. CapCut, Premiere, Resolve, VEGAS and Final Cut
all offer optical flow: a picture made by moving pixels along the motion.

Some footage needs more than that. A file whose rate is higher than its
picture's (footage converted to another rate, a screen recording, a render
made at half the rate) holds each picture for two or three of its frames, so between neighbors there is either no motion or all of
it, and interpolating neighbors changes nothing the eye sees.

## Decision

**The compositor makes the picture** (`engine/flow.ts`, `flowShaders.ts`,
WebGL2), before the layer's own pass, so color, masks, effects, transitions
and compound clips see an ordinary frame, and preview and export are one path.

- The motion is measured both ways on pictures 960 px long, coarse to fine
  from about 24 px, on light less the light around it (a flicker is not
  motion). It is measured once per pair of frames; each moment between them is
  a few short passes.
- At a moment, both motions are moved to it, and each point takes the one whose
  two pictures agree. What only one frame shows comes from that frame.
- **Where it cannot follow, it blends**: no motion agrees, something as large
  as an arm went missing, or neither frame finds the other's picture around
  there. That mix changes over in the middle half of the way, so a ghost is
  brief. When under a fifth of the picture finds a match, the pair is a cut or
  a flash: the first frame stands until the second's time.

**It draws between frames that differ** (`lib/render/inBetween.ts`,
`engine/heldFrames.ts`). A frame repeats the one before when no more than 2 of
its 160 x 90 gray pixels differ by more than 7 levels. The pair is then the
picture held at this moment and the next different one, and the motion spreads
over the whole hold. The answer depends on the file alone, so scrubbing,
playing and exporting agree.

**It knows where the file's frames are** (`lib/frameGrid.ts`; frame blending
too). Both work in frame numbers, and two things put those off. A rate measured
from a file's first packets, whose times are rounded to the millisecond, read
29.973 or 29.965 for 29.970 on 11 of 20 files, 0.2 of a frame wrong a minute in
and 2 frames after ten: it is taken for the standard rate it is. And a file cut
without encoding it again starts partway through a frame, so its frames sit
between the numbers: the import keeps by how much (`frameShift`). Before, a hit
in such a file came 50 ms after its moment at 0.4x.

**A far picture is not reached for.** A hold up to a sixth of a second (four
frames of 24) becomes motion; a longer one is meant to stand still, does, and
moves over its last sixth of a second.

**What it means elsewhere.** Reversed clips and speed curves work, with a
second reverse cursor. The background matte moves with the picture. A freeze
and a clip's last source frame have nothing after them and stand still. A
compound clip has no choice of its own: its clips do. Without half-float
targets the frames blend, and the control says so.

**Saved as** `frameBlend: "flow"`, beside `true` for blending: an older reader
takes it as blending.

## Numbers

Every other frame dropped, or pictures held, then rebuilt by the app's own
export path and compared with the true frames by FFmpeg (PSNR dB, SSIM):

| 19 to 30 rebuilt frames of | Repeat | Blending | Optical flow |
|---|---|---|---|
| Filmed hands and a face | 25.99, 0.9153 | 28.66, 0.9330 | **31.30, 0.9615** |
| Filmed ground, seen from above | 24.71, 0.6811 | 26.54, 0.7161 | **32.67, 0.8537** |
| Filmed, slow, low contrast | 39.76, 0.9764 | 41.45, 0.9804 | **41.78, 0.9819** |
| Filmed building | 36.65, 0.9618 | 40.32, 0.9747 | **41.73, 0.9787** |
| FFmpeg testsrc2, every frame | 28.08, 0.9477 | 30.61, 0.9495 | **34.57, 0.9757** |
| FFmpeg testsrc2, held 3 | 25.03, 0.9356 | 25.64, 0.9369 | **32.64, 0.9678** |
| Fast graphics, every frame new | 27.16, 0.9649 | 29.02, 0.9626 | **32.29, 0.9848** |
| Fast graphics, each picture held 2 | 25.77, 0.9573 | 26.69, 0.9585 | **28.31, 0.9689** |
| Fast graphics, each picture held 3 | 25.12, 0.9534 | 25.71, 0.9546 | **27.31, 0.9620** |
| Slower graphics, each held 2 | 27.99, 0.9704 | 29.12, 0.9726 | **34.46, 0.9894** |
| Slower graphics, each held 3 | 27.14, 0.9664 | 27.88, 0.9681 | **31.78, 0.9828** |

Five clips with held pictures (102 frames), each compressed five ways (H.264 at CRF 18 to
34, H.265 at 28), were sorted into new and held with no mistake. Film copied to
another rate repeats frames in a pattern, and those were found too.

On an NVIDIA RTX 500 Ada, on a machine in use: exporting 120 frames at a
quarter speed took 4.9 and 5.7 s against 3.0 s for blending at 1080p (16 to
23 ms more a frame), and 13.2 and 17.0 s against 9.4 s at 4K (32 to 63 ms more).
On the GPU alone one more moment of a pair is 1.1 to 2.5 ms at 1080p and 1.4 to
3.9 ms at 4K. In playback at a quarter speed, 1080p and 4K dropped about as many
frames as with nothing between them. It holds about 75 MB at 1080p, 308 MB at 4K.

**Tried and dropped.** FFmpeg's `minterpolate` took about 6.5 s per 1080p frame
and measured no better. A block-matching pass in Rust would leave the web build
out, and a learned model is a download. A wider first search, and falling back
pixel by pixel, tore the picture.

## Consequences

- The Direct3D compiler writes out every loop whose length it knows: the first
  version took 8 s to compile. One loop per pass, its length a uniform, takes
  half a second, spent when the viewer opens.
- Known flaws: something that jumps over 100 px between pictures blends, or
  tears at its edge; a thin line whipping past breaks up; a small flat graphic
  that grows can have a ragged edge for a frame.
- A background that moves on every frame under a figure held for three makes
  every frame new, so the figure still steps. Separating the two needs layers
  the file does not have.
- `scripts/drive/optical-flow.js` checks held pictures, a cut, the last frame,
  reverse, a matte, a compound clip, a curve, playback, and viewer against
  export.
