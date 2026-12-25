# ADR-175: The GPU packs a master's frames as FFmpeg encodes them

- **Date**: 2026-12-25 · **Status**: accepted
- Amends [[ADR-168 Masters are encoded by FFmpeg, and exports wait in one queue]]
  (what goes over the socket) and
  [[ADR-169 The GPU draws ahead, and hands the encoder video-range pictures]]
  (masters gain from it too).

## Context

ProRes and DNxHR exports took up to four times as long as H.264 for the same
edit. Timed in the desktop app on 1080x1920 footage at 60 fps, ProRes 422 HQ,
19.2 ms a frame:

| Where a frame's time went | ms |
|---|---|
| Waiting for the socket to take a frame | 8.5 |
| Copying it from the GPU to the page | 6.3 |
| Drawing | 0.6 |
| Everything else | 3.8 |

With alpha, 27.8 ms went into `readPixels` alone, which waits for the GPU.

FFmpeg was not the limit. Alone, on the same raw frames from a file, it wrote
195 to 210 fps of ProRes from RGBA and 189 to 219 from ready 10-bit 4:2:2;
DNxHR 62 to 122 and 128 to 139. Converting costs it little. **The bytes cost**:
8.3 MB a frame at 1080p, 33 MB at 4K, copied from the GPU, into the socket, out
of it, and into FFmpeg.

## Decision

- **4:2:2 is packed on the GPU as v210** (`V210_FS`): 10-bit BT.709 at video
  levels, 5.7 MB a 1080x1920 frame instead of 8.3. FFmpeg unpacks it without
  converting. Each sample is rounded exactly; FFmpeg's own `scale` is one level
  of 1023 off in 4.5% of them.
- **ProRes 4444 goes as RGB, three bytes a pixel.** 10-bit 4:4:4 would be more
  bytes than the RGB it is made from, so FFmpeg still converts there. With
  alpha it stays RGBA, all four bytes of which are needed.
- **A transparent frame is read back without waiting**, as the others are
  (`startTransparent`), in WebM too.
- **The socket lives in a worker** (`platform/master.worker.ts`). The thread
  that opened a socket feeds it a little at a time, and the page's own thread is
  busy drawing. Frames are handed over, not copied.
- **A frame's memory comes back and is used again.** At 4K, reading into fresh
  memory took 38 to 44 ms and into used memory 12 to 30.

**There is no second path for weaker GPUs, because nothing new is asked of
them.** The words are packed into an ordinary 8-bit RGBA target, as the I420 of
every H.264 export is. No float or integer target, no extension.

## Measured

Whole exports in the desktop app (`--render`, release builds), the build
before and this one in turn, three rounds, all given. Footage is one clip a
frame; layered adds a blurred background, a framed clip, a shape and a title.
1080p is 1080x1920, 1,200 frames; 4K is 480 frames; both 60 fps. **The machine
was loaded** by other builds and drives, so compare within a row, not between
them. Where the ratio moved more than 20% between rounds, its range is given.

On the integrated GPU (Intel Arc), which WebView2 takes on its own:

| Timeline | Format | Before, s | After, s | Median | Times as fast |
|---|---|---|---|---|---|
| Footage, 1080p | ProRes 422 HQ | 30.3, 29.9, 30.0 | 17.3, 16.4, 21.1 | 30.0 to 17.3 | 1.73 (1.42 to 1.82) |
| Footage, 1080p | ProRes 4444 | 31.7, 33.2, 42.1 | 20.6, 18.3, 22.4 | 33.2 to 20.6 | 1.61 (1.54 to 1.88) |
| Footage, 1080p | ProRes 4444, alpha | 35.6, 37.0, 37.3 | 24.3, 25.4, 29.1 | 37.0 to 25.4 | 1.46 |
| Footage, 1080p | DNxHR HQX | 32.3, 32.7, 26.6 | 18.8, 20.3, 18.5 | 32.3 to 18.8 | 1.72 |
| Footage, 1080p | H.264, for scale | 13.0, 11.3, 11.0 | 13.8, 12.4, 11.9 | 11.3 to 12.4 | 0.91 |
| Layered, 1080p | ProRes 422 HQ | 33.9, 36.0, 47.0 | 23.3, 23.2, 23.4 | 36.0 to 23.3 | 1.55 (1.45 to 2.01) |
| Layered, 1080p | ProRes 4444 | 36.1, 33.4, 35.5 | 28.2, 27.1, 28.8 | 35.5 to 28.2 | 1.26 |
| Layered, 1080p | ProRes 4444, alpha | 59.0, 54.8, 57.1 | 33.1, 31.9, 30.9 | 57.1 to 31.9 | 1.79 |
| Layered, 1080p | DNxHR HQX | 38.7, 34.5, 32.8 | 26.7, 24.8, 27.8 | 34.5 to 26.7 | 1.30 (1.18 to 1.45) |
| Layered, 1080p | H.264, for scale | 22.7, 20.0, 24.5 | 21.6, 20.6, 24.6 | 22.7 to 21.6 | 1.05 |
| Footage, 4K | ProRes 422 HQ | 51.3, 43.0, 60.4 | 28.5, 25.5, 23.8 | 51.3 to 25.5 | 2.01 (1.69 to 2.54) |
| Footage, 4K | ProRes 4444 | 46.4, 49.1, 46.5 | 31.6, 32.7, 39.5 | 46.5 to 32.7 | 1.42 (1.18 to 1.50) |
| Footage, 4K | ProRes 4444, alpha | 62.4, 54.0, 68.3 | 37.2, 48.1, 40.9 | 62.4 to 40.9 | 1.52 (1.12 to 1.68) |
| Footage, 4K | DNxHR HQX | 47.3, 53.5, 51.8 | 35.6, 30.9, 29.6 | 51.8 to 30.9 | 1.68 (1.33 to 1.75) |
| Footage, 4K | H.264, for scale | 16.6, 13.6, 15.5 | 17.8, 16.2, 20.3 | 15.5 to 17.8 | 0.87 (0.76 to 0.93) |
| Layered, 4K | ProRes 422 HQ | 40.7, 46.3, 54.8 | 29.2, 32.2, 32.4 | 46.3 to 32.2 | 1.44 (1.39 to 1.69) |
| Layered, 4K | ProRes 4444 | 48.1, 46.6, 46.6 | 36.2, 37.5, 41.7 | 46.6 to 37.5 | 1.24 |
| Layered, 4K | ProRes 4444, alpha | 88.4, 90.8, 69.2 | 41.9, 42.4, 40.3 | 88.4 to 41.9 | 2.11 (1.72 to 2.14) |
| Layered, 4K | DNxHR HQX | 51.5, 54.2, 57.7 | 35.1, 34.6, 33.4 | 54.2 to 34.6 | 1.56 |
| Layered, 4K | H.264, for scale | 24.3, 26.1, 24.1 | 25.3, 25.1, 23.6 | 24.3 to 25.1 | 0.97 |

On the discrete one (NVIDIA RTX 500 Ada, `--force_high_performance_gpu`):

| Timeline | Format | Before, s | After, s | Median | Times as fast |
|---|---|---|---|---|---|
| Footage, 1080p | ProRes 422 HQ | 23.0, 28.0, 27.4 | 15.9, 16.2, 15.3 | 27.4 to 15.9 | 1.72 (1.44 to 1.79) |
| Footage, 1080p | ProRes 4444, alpha | 31.4, 36.9, 30.2 | 22.8, 22.4, 19.0 | 31.4 to 22.4 | 1.40 |
| Footage, 1080p | DNxHR HQX | 30.1, 29.8, 24.1 | 19.4, 17.1, 15.1 | 29.8 to 17.1 | 1.74 |
| Footage, 1080p | H.264, for scale | 8.7, 9.6, 7.9 | 9.4, 9.7, 8.7 | 8.7 to 9.4 | 0.92 |
| Layered, 1080p | ProRes 422 HQ | 24.7, 27.2, 23.3 | 18.5, 17.5, 14.3 | 24.7 to 17.5 | 1.42 (1.34 to 1.63) |
| Layered, 1080p | ProRes 4444, alpha | 44.2, 41.0, 34.3 | 29.6, 22.5, 22.6 | 41.0 to 22.6 | 1.81 (1.49 to 1.83) |
| Layered, 1080p | DNxHR HQX | 31.3, 30.9, 24.8 | 20.3, 18.2, 15.1 | 30.9 to 18.2 | 1.70 |
| Layered, 1080p | H.264, for scale | 10.5, 9.1, 8.6 | 10.0, 8.8, 8.6 | 9.1 to 8.8 | 1.03 |
| Footage, 4K | ProRes 422 HQ | 40.8, 36.2, 32.8 | 25.3, 22.4, 19.6 | 36.2 to 22.4 | 1.62 |
| Footage, 4K | ProRes 4444, alpha | 51.7, 59.4, 47.6 | 41.1, 36.5, 29.5 | 51.7 to 36.5 | 1.42 (1.26 to 1.63) |
| Layered, 4K | ProRes 422 HQ | 44.7, 42.7, 34.5 | 28.7, 28.6, 20.6 | 42.7 to 28.6 | 1.49 |
| Layered, 4K | ProRes 4444, alpha | 59.6, 53.5, 43.9 | 39.4, 33.8, 31.6 | 53.5 to 33.8 | 1.59 |

H.264 shows no change that can be told from the noise. Footage at 1080p on the
discrete GPU, 12 more pairs in a quieter hour: 7.59 s before, 7.46 after. At 4K
on the integrated one, 10 pairs: 16.67 (15.5 to 18.3) and 17.18 (15.9 to 19.2).

## Accuracy

Against the viewer's own picture, frames 0, 45 and 89 of 90, the build before
and this one: the same to 0.1 dB in all 30 pairs.

| | 422 HQ | 4444 | DNxHR HQX |
|---|---|---|---|
| Footage | 56.3 to 68.1 dB | 60.4 to 73.4 | 55.7 to 68.0 |
| Footage under saturated titles and shapes | 47.4 to 48.2 | 57.9 to 60.9 | 47.6 to 48.5 |

The second row is what 4:2:2 does to a hard edge between full colors: FFmpeg's
own conversion of the same picture gives the same figures. ProRes 4444, with
alpha and without, decodes to exactly the pictures it did. BT.709 video levels
and tags, 24-bit sound, frame counts and the times of ten flashes and ten beeps
are what they were. H.264 files hold the same bytes, but for a second version of one
file that both builds write now and then.

## Tried, and not kept

- RGB for 4:2:2 as well: 61.1, 62.1 and 61.9 fps against 65, 69 and 73.2.
- RGBA for 4444 without alpha: 41.8, 48 and 51 fps against 64.8, 61.9 and 61.3.
- `-thread_type slice` for DNxHR: faster alone (119 to 122 fps against 103),
  not in the app (60, 67, 69 against 73, 69, 70).
- Two or three sockets, larger receive buffers, more frames in flight, a thread
  of its own for FFmpeg's pipe, frames sent in parts, FFmpeg at a lower
  priority, 12 threads: no gain beyond the noise.

- A new read-back buffer for every frame, oldest or newest first, another usage
  hint, 15 ms of extra waiting: 5 to 7 ms a 1080p RGBA frame every time, on both
  GPUs. Chromium warns that a "shadow copy" was discarded whenever a buffer is
  used again; without the warning it is no faster, and no frame came back wrong.

## Found on the way

**The reason for a failure was lost.** When FFmpeg stopped, `master.rs` told the
page why and closed the socket with frames still unread. Windows then resets
the connection, and the browser drops what it had not delivered: with a
stand-in FFmpeg that reports a full disk, 24 of 24 exports said only "FFmpeg
stopped before the file was finished". What is on its way is now read before
the socket goes, and 24 of 24 give the reason.

**An FFmpeg that stopped listening held the queue for good.** On a drive that
hangs it neither writes nor ends, so the socket's goodbye waited behind frames
nobody took, Cancel did nothing and no later export started. The page now waits
three seconds, and dropping an export ends its FFmpeg.

**A frame wider or taller than the GPU can draw came out black**, in masters
only, as nothing else is packed there. Drawing at such a size is refused now,
with the limit.

**An FFmpeg older than 5.1 was offered masters it cannot make**: it has the
encoders, and not every option. The dialog now has it make one frame of each.

*Later the same day:* the option was `-fps_mode`, called `-vsync` before 5.1
(Ubuntu 22.04 still has 4.4), and proxies, playback copies and shot detection
failed on it too. A master does not need it: 42 of 42 pairs, seven frame rates and
two codecs on three versions, are the same bytes with it and without. The others
do, or an older FFmpeg fills a variable frame rate up with copies, so
`ffmpeg::spelled` writes the option as the installed version knows it, by its own
list of options: a build can call its version a date or a commit. The Rust tests
pass on 4.4.1, 5.0.1 and 9.0.2.

**Read against the published formats**, as no other editor was at hand. The boxes
and frame headers of a 422 HQ, a 4444 with alpha and a DNxHR HQX master, byte by
byte:

- ProRes frames are as [RDD 36](https://pub.smpte.org/pub/rdd36/rdd36-2022.pdf)
  has them: size, 4:2:2 or 4:4:4, progressive, BT.709 three times, 16-bit alpha and
  version 1 where there is alpha.
- DNxHR frames have the header and compression ID 1271 of
  [ST 2019-1](https://pub.smpte.org/doc/st2019-1/20160518-pub/st2019-1-2016.pdf).
- The sample descriptions follow Apple's
  [QuickTime format](https://developer.apple.com/documentation/quicktime-file-format/video_sample_description):
  depth 24, or 32 with alpha, `fiel` 1 and `colr` 1-1-1, and sound marked as
  little-endian (`enda`).
- Avid's range box (`ACLR`) says video range as FFmpeg understands it. No document
  of Avid's was found that says so.
- The vendor in the description is FFmpeg's (`FFMP`), which the format allows. A
  few automatic checks are said to want Apple's. There is no timecode track: some
  broadcasters ask for one.

Nothing had to change. It is not the same as opening them in Premiere, Resolve or
Final Cut, which is still to do.

## Consequences

- `scripts/drive/master-frames.js` holds the packing against FFmpeg's own
  conversion, and whole masters against the viewer's picture.
- **What limits it now: moving the bytes.** At 4K, handing a frame to FFmpeg
  takes 20 to 50 ms and copying it from the GPU 14 to 32, together 59 to 89% of
  an export, on either GPU. At 1080p they take 3 to 13 and 5 to 9 ms, and a
  layered edit on the integrated GPU waits up to 11 more for the drawing. A
  master takes 1.0 to 2.5 times as long as H.264, whose frames are smaller and
  never leave the browser.
- WebView2's shared buffers would do without the socket. That needs
  `webview2-com` as a dependency of ours, for Windows only.
