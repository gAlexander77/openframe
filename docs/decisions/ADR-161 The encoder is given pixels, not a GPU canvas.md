# ADR-161: The encoder is given pixels, not a GPU canvas

2026-12-24. Accepted. Amends [[ADR-014 Export is a deterministic frame loop]].

## Context

An exported video had black tiles in single frames, growing from its
bottom-left corner: up to a tenth of the picture, for a thirtieth of a second.
Two exports of one project had them in 21 and 26 of 1,786 frames, and not one
frame was in both. The file is valid, so a clean decode, ffprobe and
`check_project` all pass it.

The export handed the encoder the WebGL canvas (mediabunny's `CanvasSource`,
which makes a `VideoFrame` from it). On this machine (WebView2 159, Intel Arc
drawing, an NVIDIA GPU beside it) the encoder could read that frame before the
GPU had written all of it. No error is raised.

## Decision

**The export reads each frame back and gives the encoder the bytes**
(`engine/export.ts`): `Compositor.readPixels` into a `VideoSample` tagged with
the canvas's own color space. Reading back waits for the GPU.

**The removed-background video is drawn in memory** (`engine/cutout.ts`,
`willReadFrequently`). It had the same fault, and a hole there is stored with
the project.

| 30 s of one flat color, 900 frames | Damaged | Time |
|---|---|---|
| Export, WebGL canvas | 14, then 7 | 8.3, 8.2 s |
| Export, pixels read back | 0, 0 | 9.0, 11 s |
| 2D canvas on the GPU, 720x1280 | 27 | 3.7 s |
| 2D canvas in memory, 720x1280 | 0 | 4.6 s |
| 2D canvas on the GPU, 1920x1080 | 7 | 6.7 s |
| 2D canvas in memory, 1920x1080 | 0 | 8.9 s |

A one-minute 1080x1920 edit with layers took 119 and 124 s before, 86 and
124 s after: no slower, with the machine in use. Ten seconds of it at 4K took
17.6 and 18.1 s instead of 15.0 and 14.3. The colors
are the same: 50 dB between the two files on the median frame, which is the
encoder's own noise, and equal color tags.

**Tried and dropped:** `gl.finish()` before the hand-over changed nothing (28
damaged frames). A `VideoFrame` from `transferToImageBitmap()` could not be
made here.

## Consequences

- `scripts/drive/export-intact.js` exports a flat light color and fails on any
  dark pixel. It has to run on a GPU that shows the fault: in the app over its
  debug port, on a laptop with Intel graphics.
- No canvas on the GPU goes to `CanvasSource` or `new VideoFrame` for encoding.
  `src/engine/encoderInput.test.ts` fails when one does.
- Files exported before this may have such frames. Export them again.