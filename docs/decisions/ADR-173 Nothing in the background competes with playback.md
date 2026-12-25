# ADR-173: Nothing in the background competes with playback

- **Date**: 2026-12-24 · **Status**: accepted, amended 2026-12-25 (key frames first)

## Context

A one-minute 1080x1920 edit at 60 fps, 104 clips from 27 files, dropped 14 to
30% of its frames in the desktop app's viewer. Drawing was not the reason: a
frame took 0.9 ms of the page's time, waiting for its pictures included. The
GPU process was busy for 3.9 of every 4 seconds, and not with the viewer:

- **Timeline thumbnails.** Two files at a time were decoded for their strips,
  while playing as well as paused, and again each time the project was opened,
  since strips lasted for the session. Opening this one decoded 52,000 frames
  over 80 seconds. The strips' budget (64 MiB) held 8 files at full detail; past
  that, each strip made dropped another that the timeline asked for again, so a
  larger project never settled. 31 files held 8 strips and were still decoding
  after 160,000 frames.
- **Retimed sound** ([[ADR-028 Reverse and retimed sound are made in the engine]]).
  Half a second of it is made at a time, 45 ms of work on the thread that draws:
  slowed, ramped, reversed and pitched clips missed two or three refreshes twice
  a second.

## Decision

- **A strip's pictures are decoded only while nothing plays** (`quiet` in
  `engine/thumbs.ts`). Waveforms are not held back, and go before the strips:
  they are quick, and a cut to the sound needs them.
- **A finished strip and waveform are kept on this computer**, in the browser's
  Cache storage under `timeline-thumbs`: a strip as one JPEG sheet (about 300
  KB), a waveform as its numbers. The key is the file's place, size and length,
  so a file replaced under its name is made again. Past 600 entries the oldest
  go. Where there is no such storage they last for the session, as before.
- **Key frames first** (2026-12-25). A key frame decodes alone, any other picture
  needs every frame since its key. A new strip is filled from the nearest key
  frames, then the pictures over an eighth of a step off are decoded exactly.
- **Every file of a project gets its share of the strips' budget** (now 192
  MiB): past 24 files each holds one picture in two, then in three (`oneIn`),
  and none pushes another out.
- **Retimed sound is made in a worker** (`lib/retime.ts`, run by
  `engine/retime.worker.ts`), from the clip's own values, so its samples are the
  ones the page made. A clip that starts sounding before the worker is up stays
  on the page, as does one the worker fails.

## Measured

Frames dropped in 4 seconds (228 frames) of that edit, in the desktop app on a
57 Hz screen, which cannot show 12 of them:

| | Before | After |
|---|---|---|
| Seconds after opening | 34 to 73 | 27 to 45 |
| Half a minute later | 46 to 78 | 15 to 19 |
| Frames decoded for thumbnails, opened again | 52,231 | 0 |
| Waveforms there after | 80 s | 5 s, then at once |

In a headless browser at 1080p30, dropped in 3 seconds of a speed ramp and of
the same ramp reversed: 3 to 13 and 5 to 27 before, 0 and 1 to 3 after (five
runs).

From the end of the import to a strip with every picture, and to the finished
one, in a browser that never saw the file (2026-12-25):

| | Every picture: before | After | Finished: before | After |
|---|---|---|---|---|
| 10 minutes of 4K, a key every 8 s | 41 s | 2.5 s | 42 s | 42 s |
| Half an hour of 4K, a key every 2 s | 11 s | 3.7 s | 11 s | 3.9 s |

The first file's finished strip is the same to the pixel as before.

**Look at an idle window first.** Hours later the same edit dropped 18 to 42, and
so did the window with the app doing nothing: 12 to 58 refreshes in 4 seconds,
some of 0.4 s, inside Windows' own `Present`. A number from such a moment says
nothing about the app.

## Considered and left out

- **Rust for the stretch.** The web build needs it too, and the cost was the
  thread it ran on: 45 ms in every 500 is nothing on another one.
- **Strips from key frames only**: a finished strip would show the shot before or
  after a cut for up to 4 seconds. Taking the key when it was within half a step
  was tried too, and thumbnails beside cuts still showed the wrong shot.
- Holding exports or analyses back during playback: a person started those.

## Consequences

- A file imported while something plays has no strip or card picture until it
  stops.
- The first play of a session still starts about 0.3 s late, while the sound
  device opens; the picture waits for it. Just after the app starts, its first
  second can also lose frames to the browser compiling shaders of its own.
- Reversed footage waits up to 0.2 s if played the instant it is reversed: the
  stretch below is still being decoded.
- `scripts/drive/thumbs.js` holds the rules, and `speed.js` and `frame-blend.js`
  now judge the second play, not the browser's first.