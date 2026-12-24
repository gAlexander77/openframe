# ADR-160: Scene scores come from FFmpeg on the desktop

2026-12-24. Accepted. Amends [[ADR-018 Local analysis is our own signal
processing in the webview]] for one path.

## Context

Listing a file's shots (`preview_media` with `shots: true`) and Split scenes
read every frame of a video. In the webview each frame is decoded, drawn
into a small canvas and read back, one at a time. For 4K at 60 fps that is
slower than playing the file.

The question was wider: which slow paths written in TypeScript would be
faster in Rust? A path was worth moving if Rust was at least twice as fast
end to end, with what crosses IPC counted, and saved half a second or more
on a realistic input, or if it took a freeze off the main thread.

## Decision

**Only the scene scores move.** `src-tauri/src/scenes.rs` runs the app's
FFmpeg on the file, reads frames 128 pixels wide from its pipe and computes
the score `lib/analysis/scenes.ts` computes. Times and scores cross IPC, no
pixels. `sceneCuts` still decides where the cuts are, in one place.

**The webview path stays** for the browser build, and for a desktop where
FFmpeg is missing or cannot read the file. `engine/analyze.ts` asks
`platform.sceneScores` first and falls back on any failure but a cancel.

**Four ways to decode, tried in order:** NVIDIA with the scaling on the GPU,
Intel QuickSync the same way, whatever `-hwaccel auto` picks, software. One
that cannot start or fails partway gives way to the next. `auto` alone is
not enough: here it decoded AV1 no faster than software. `scale_d3d11` is
left out because it could not create its texture on this Intel GPU.

**It is a job like the shot log's.** The same process group, progress and
`shotlog_cancel`; `shotlog.rs` now offers its job and spawn steps to both.

No new crate.

## The path that moved

Intel Core Ultra 7 155H, an NVIDIA GPU beside the Intel one, release build,
FFmpeg 9.0.2, WebView2 drawing on the Intel GPU. Synthetic files, 60 s,
3840x2160 at 60 fps. Whole `frameScores` call in the desktop app, median of
three runs.

| File | Webview | Rust and FFmpeg | |
|---|---|---|---|
| VP9, 191 MB | 108.3 s | 10.5 s | 10x |
| AV1, 153 MB | 137.5 s | 10.8 s | 13x |
| H.264, 382 MB | 103.0 s | 16.5 s | 6x |

FFmpeg alone on the same files, both runs, in seconds. The spread on AV1 is
other work on the same machine.

| Decoder | VP9 | AV1 | H.264 |
|---|---|---|---|
| NVIDIA, scaled on the GPU | 10.9, 10.3 | 26.4, 10.8 | 16.1, 15.6 |
| QuickSync, scaled on the GPU | 20.9, 15.1 | 20.0, 15.8 | 17.6, 18.6 |
| NVIDIA, scaled in software | 21.1, 22.5 | 38.9, 50.6 | 20.1, 21.6 |
| `-hwaccel auto` | 29.0, 29.8 | 145.9, 111.1 | 30.4, 32.2 |
| Software | 59.5, 58.2 | 126.6, 172.7 | 29.9, 30.7 |

So a machine with no GPU FFmpeg can use gains less: about 2x on this VP9,
3x on this H.264, and nothing sure on this AV1.

**Same answer.** Twelve 14 s files at 1080p (VP9, AV1 and H.264 at 24, 30
and 60 fps, two with a variable frame rate, one rotated), whole and from the
middle, and the three files above: the same number of frames, the same
timestamps and the same cuts from both detectors, every time. The four
decoders found the same cuts on the six of those files tried.

**One sample a pixel, not a mean.** The first version averaged sixteen
samples for each small pixel. Every synthetic file agreed, and a dark, grainy
recording did not: a cut between two dark shots scored 13.7 against the
webview's 15.2, and a cut needs 15. Averaging takes out grain, and the floor
was set on pictures that have it.

| 40 s of that recording | Median score | At the cut | Cuts |
|---|---|---|---|
| Webview | 2.46 | 15.2 | 14 |
| Sixteen samples, averaged | 1.73 | 13.8 | 13 |
| Four samples, averaged | 1.92 | 14.3 | 13 |
| Bilinear | 0.97 | 13.7 | 13 |
| One sample | 2.54 | 15.1 | 14 |

`scenes.fixture.json` holds the shared numbers `scenes.test.ts` and
`scenes.rs` are both tested on.

## The paths that stayed

Desktop app, median of three runs unless marked. "Freeze" is the longest
stretch the main thread could not answer. No Rust time means none was
measured.

| Path | Input | Time | Freeze | Why it stays |
|---|---|---|---|---|
| Noise reduction | 240 s stereo | 8.4 s | 8.5 s | Moved to a worker, see below |
| | 60 s stereo | 2.1 s | 2.3 s | |
| Music sections | 240 s | 1.0 s | 1.1 s | Short; made faster, see below |
| Beats | 240 s | 0.8 s | 0.8 s | The same work as sections |
| Audio sync | 600 s and 597 s | 1.0 s | 1.0 s | Short: Rust could save half a second at most |
| True peak | 240 s stereo | 1.1 s | 1.1 s | Reads the mix the webview renders: 92 MB would cross IPC |
| Loudness meter | 240 s stereo | 0.14 s | 0.15 s | Short |
| Loudness of a file | 240 s WAV, M4A, MP3 | 1.5, 1.9, 1.9 s | 0.25 s (WAV) | Mostly decoding |
| Decode for analysis, mono | 240 s WAV, M4A, MP3 | 0.5, 0.7, 0.8 s | none | WebCodecs |
| | 600 s M4A | 1.7 s | none | WebCodecs |
| Decode, stereo at full rate | 240 s | 0.7 s | none | WebCodecs |
| Silences | 600 s | 0.01 s | none | Short |
| Waveform peaks, one run | 240 s WAV, M4A | 0.6, 1.8 s | 0.07 s | Decoding, in the background |
| | 600 s M4A | 4.1 s | none | The same |
| Filmstrip, one run | 180 s 4K60 VP9 | 5.8 s | none | GPU decoding, in the background |
| Music generation | 60 s with stems | 12.6 s | 0.12 s | Already in a worker; two engines would have to sound the same |
| Contrast check | 200 boxes and 20 fades | 0.8 s | 0.85 s | About 4 ms a box |
| Retiming sound | 60 s mono | 2.1 s | 2.2 s | Done in short blocks as it plays |
| Project to and from JSON | 5,000 clips, 5 MB | 0.01, 0.02 s | none | Short |
| Project save, load | the same | 0.24, 0.13 s | 0.08 s | Short, and already Rust |

**Noise reduction went to a worker** (`engine/denoise.worker.ts`), not to
Rust. It was the worst freeze found. A Rust prototype (FFmpeg in, the same
gate, samples out) took 2.0, 5.8, 8.4 and 9.1 s in four runs of one 240 s
file, too unsteady to call twice as fast. The worker takes as long as before,
but the longest freeze went from 9.2, 9.7 and 11.5 s to 0.07, 0.07 and 0.04 s,
in the browser build too, and Cancel now works while it runs.

**`Math.sqrt` in place of `Math.hypot`** in the two loops over every
frequency: finding the beats in 240 s of sound went from 0.92 to 0.55 s.
Keeping the FFT's sines in a table made no difference.
**Not measured:** stabilization, motion tracking, auto-reframe, the sparse
scan for cuts, the whole loudness report of a timeline, and an H.264
filmstrip.

## Consequences

- The desktop and the browser can disagree on a score near a threshold,
  though no test file showed a different cut.
- AMD GPUs go through `-hwaccel auto`, untested here. HDR files are untested
  too.
- A development build compiles Rust without optimization, so it scores more
  slowly than the times above.
