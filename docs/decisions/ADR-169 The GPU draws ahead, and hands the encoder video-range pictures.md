# ADR-169: The GPU draws ahead, and hands the encoder video-range pictures

2026-12-24. Accepted. Amends [[ADR-161 The encoder is given pixels, not a GPU canvas]].

## Context

Two things were wrong with exported files' making:

- **Every exported file was full range** (range `pc`; H.264, VP9 and AV1, on
  two graphics cards). Given RGB, the encoders keep black at 0 and white at 255.
  Phones, televisions and upload sites expect 16 to 235. A player that
  ignores the tag shows such a file with crushed blacks and clipped whites.
- **The export stood still most of the time.** Timing its loop on a layered
  1080x1920 edit at 60 fps: of 74 s, 41 were spent inside `readPixels`,
  waiting for the GPU to draw the frame, with the decoder and the encoder
  idle. Then 15 decoding and 8 encoding, each in turn.

## Decision

**The GPU converts.** `Compositor.startRead` packs the finished frame as I420
in BT.709 limited range with one shader pass, and the encoder gets those
bytes with matching tags. It also reads back 1.5 bytes a pixel instead of 4.

**Nothing waits for one frame.** `startRead` copies into a pixel buffer and
returns; `finishRead` gives the bytes once a fence says the GPU has written
them all, which is what keeps ADR-161's damage out. The loop keeps three
frames in flight, and decodes the next frame's sources while the oldest is
encoded.

Waiting for the fence yields a task at a time through a `MessageChannel`: a
timer sleeps a whole second in a hidden window.

## Measured

The same one-minute edit, 3,570 frames, with other work on the machine:

| Export | Time |
|---|---|
| Before | 77 s |
| Limited range alone | 80, 82 s |
| And read back without waiting | 70, 74 s |
| And decoding ahead | 64, 64 s |

- Colors: 50 dB between the old file and the new one after range conversion,
  the encoder's own noise. The new file is tagged `tv`, BT.709 throughout.
- Damage: two exports of each step compared block by block, none in 3,570
  frames.

## Consequences

- The GPU is now the longest wait on a layered edit, so lighter shaders and
  fewer full-frame passes shorten an export, and the read-back no longer does.
- Files exported before this are full range. They are correct in players that
  read the tag; export again where one looks too dark.
- Masters (ADR-168) were read back the same way, as RGBA, and gained little:
  8 MB a frame cost 29 ms to read and as long to hand to FFmpeg in a timed
  export. They are packed on the GPU as well since
  [[ADR-175 The GPU packs a master's frames as FFmpeg encodes them]].
- GIF export and the removed-background video read RGB as before.