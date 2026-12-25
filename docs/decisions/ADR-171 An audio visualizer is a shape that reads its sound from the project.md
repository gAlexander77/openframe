# ADR-171: An audio visualizer is a shape that reads its sound from the project

2026-12-24. Accepted. Extends [[ADR-057 Shape layers are color clips with a shape]]
and [[ADR-120 Callouts and overlays pinned to footage, and frame_region moves]].

## Context

Music shorts, lyric videos and podcast clips use a graphic that moves with the
sound, and we had none. After Effects has Audio Spectrum; VEGAS and Resolve have
them through plugins. CapCut's guides point to **Stickers**, found by searching
"audio wave" or "spectrum". They describe looping stickers, with no choice of
track. We read the guides and did not try the app, so whether any of its
stickers follow the real sound is not known.

A browser's live analyser cannot do this. It hears what is playing now, so a
still, a backward scrub and an export would each draw something else.

## Decision

**It is a shape with a `sound` field, not a new kind of clip.** The inspector,
keyframes, blends, undo, copy and other video shapes then work without new code.
Older builds draw its box.

**The heights are a function of the project and the frame.** The mix it hears is
rendered as the export renders it and measured once, from 4 s before its first
frame to 3 s after its last. A bar's height is the highest it stood lately, less
what it has fallen since (`1 - (t / fall)²`), worked out from the sound before
the frame and never from the last frame drawn. A window ends with its frame, so
a hit shows on the frame it sounds in.

**It hears music and voices.** A whoosh under a song is not what people watch
it for. A project of nothing but effects is heard whole. A chosen clip is kept as
its file, so cutting it later changes nothing. The master volume does not count.

**The scale is made from the sound.** Bands are even in pitch, from 40 Hz to
16 kHz, tilted 3 dB an octave. Only the loudest 5% of moments fill the height. The
range shown is twice what the sound moves by, 12 to 40 dB: with one fixed
range, a loud song stood as a wall of bars. The width is where there is sound.

**Two window lengths.** 43 ms follows a hi-hat but cannot tell bass notes
apart; under 300 Hz a 171 ms window does.

**The viewer draws what is measured so far, nearest the playhead first.** Stills
and exports wait for all of it, and an export fails when the sound cannot be
read, since a flat graphic would look finished.

**A waveform is not held.** It flows outward by itself; holding its peaks
smeared them into a solid block.

**Ring around a picture** cuts it to a circle, makes it smaller if the ring would
leave the frame, and pins the ring to it.

## Measured

A 3 minute MP3, headless Edge, the machine 57 to 97% busy with other work:

| | Time |
|---|---|
| Add to first moving picture | 0.3 to 1.3 s (9 runs) |
| Add to whole song measured | 3.1 to 9.0 s, 12.4 s beside a test run |
| Whole song, first version (10 s pieces, main thread) | 15 to 22 s |
| Heights for one frame | 0.05 to 0.11 ms |
| 1080p frame, seek to pixels, no visualizer | 17.9 to 20.1 ms |
| The same with each of the four looks | 18.6 to 20.4 ms |

Playing 5 s beside a plain box: 276 to 282 frames drawn, against 226 to 279.

The browser renders a mix more slowly with the square of its length, because
every decoded packet is a node of its graph. A minute of the MP3 took 3.3 to
4.0 s in pieces of 10 s, 1.4 to 1.6 s in pieces of 2 s, and 0.7 s with four of
those at once.

## Consequences

- Changing the sound (trim, speed, volume, mute, a replaced file) measures it
  again; changing the picture does not. Six measurements are kept, about 0.5 MB
  a minute each.
- Each piece is played in for at most 3 s, where the export replays a
  compressor's whole history. A height can differ by a decibel after a long
  release; preview and export still agree, as both use this measurement.
- Heights change a little while a long song is still being measured, because the
  scale is made from all of it.
- White or pale lines over a bright picture need a shadow or another color.
- `scripts/drive/audio-visualizer.js` checks a sweep, a click, the viewer, still
  and export of one frame, edits to the sound, a compound clip and the library.