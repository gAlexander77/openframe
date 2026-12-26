# HDR footage is converted as it leaves the decoder

2026-12-25 · Accepted

Phones record HLG by default and cameras PQ, both in the wide BT.2020 colors. The
editor works in standard range, BT.709. Nothing here ever converted between the
two, and the browser was believed to.

It does, but not in one way. A test picture of 32 patches with known colors,
recorded as HLG and as PQ, came out of Edge like this (SDR white should be 255):

| Read by | From a hardware decoder | From a software decoder |
|---|---|---|
| WebGL (viewer, export) | 191 HLG, 148 PQ: the raw signal | 254 HLG |
| 2D canvas (thumbnails) | 187 | 187 |

So footage from a phone looked gray and washed out, full red was a brown
(180, 68, 32), and a thumbnail did not match the viewer. The error over all
patches was 30 of 255 on average for HLG and 48 for PQ, 0.3 for the same picture in
SDR.

**Decision.** Every frame of an HLG or PQ video is converted once, right where it
leaves the decoder (`src/engine/hdr.ts`). All that reads video, which is the
viewer, exports, thumbnails, tracking, cutouts and scene detection in the browser,
gets an ordinary frame and needs to know nothing.

- mediabunny makes the decoders, so the page's `VideoDecoder` is wrapped. It has a
  hook for a decoder of one's own, but that would lose the care it takes of each
  codec's quirks (skipped leading pictures, packets to be cleaned for Chromium).
- The decoder is told that the video is SDR, so that a software decoder's frames
  arrive raw too. Hardware HEVC ignores this and is raw anyway.
- A small WebGL2 pass of its own turns the signal into light (BT.2100, a 1000 nit
  screen for HLG), BT.2020 into BT.709, and puts SDR white at 203 nits (BT.2408).
  Frames go in with ten bits a channel, so dark gradients do not band.
- **The curve.** Up to 0.7 of SDR white, code value 220, nothing is changed, so
  skin and midtones are exactly as recorded. Above, a Möbius curve on the brightest
  channel folds everything up to 1000 nits in below 255 and keeps the hue: SDR
  white lands on 239, twice as bright on 250, four times on 254.

**Measured**, the 25 patches up to SDR white against the colors they should have:
3 of 255 on average for HLG and for PQ, most of it white and the full colors,
which are lower on purpose. Grays up to code value 204 are within 5, and skin within 3. The viewer and an
exported picture are the same in Edge and in the desktop app. Proxies made by
FFmpeg keep the color tags and are converted the same way. An upright phone file
with a rotation tag comes out upright.

Playing 4K at 60 frames a second in ten bits (HEVC, 46 Mbps) costs the desktop app no
more than the same picture in SDR: of about 270 frames in 4.5 seconds each dropped 18, eight
runs each by turns, all as play begins. In headless Edge it was 48 against 20, as each frame is
converted whole before it is drawn; a playback copy avoids that. Exporting 3 seconds of
it in 4K took 4.3 to 4.5 s either way.

`hdr.js` makes an HLG, a PQ and a VP9 file and checks eight patches in the viewer,
the library's thumbnail and an exported picture. The converted frames come from a
canvas on the GPU, which an encoder once read half drawn (ADR-161). These go to the
compositor and never to an encoder as they are, and the drive exports 300 flat
frames of rising brightness to see that each is whole and in its place.

## Consequences

- Exports are standard range, as before. HDR output needs WebGPU
  ([[Roadmap]]).
- Dolby Vision from an iPhone is HLG with extra data, which is left out. No real
  phone file was at hand: the files are made with FFmpeg to the same standards.
- PQ brighter than 1000 nits is clipped. The mastering data in the file is not
  read.
- A video wrongly tagged as HLG will now look wrong, where it happened to look
  right.
- Scene cuts found by FFmpeg on the desktop (ADR-160) and HDR photos are not
  touched by this.
- A look made by hand to correct washed-out HDR footage is now too much.
