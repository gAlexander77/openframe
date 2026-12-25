# ADR-164: Auto reframe finds the subject by itself

2026-12-24. Accepted. Amends [[ADR-054 Tracking writes position keyframes]];
builds on [[ADR-097 Checks and versions judge by the picture]].

## Context

Turning wide footage into a tall video was the slowest manual step of a
short. `auto_reframe` followed a box the caller drew, or a centered square: a
guess that the subject starts in the middle. It took one clip a call, and did
not see cuts inside it. `make_short`, `build_video` and `export_versions`
already framed each shot from saliency maps; an ordinary timeline could not.

## Decision

**`auto_reframe` without a box means "find it".** One tool, not a new mode of
`frame_clips`: `clip_id`, `clip_ids`, or neither for the whole main track. The
AI tools card does the same, and the inspector's Frame row has **Subject**.

- `src/state/autoFrame.ts` reads small frames, `src/lib/autoFrame.ts` turns
  them into ordinary position keys: one scale, few keys, a still frame for a
  still subject, each hard cut its own framing, bars left out.
- **The maps gained two cues** (`src/lib/analysis/subject.ts`): skin's hue,
  which the older callers get too, and motion with the camera's own taken out.
- **In a busy picture the center is the default.** Where much of the picture
  stands out, what stands out most is often not the subject, and people compose
  near the middle. A pull to the center grows with how much stands out
  (`centerPull`), and a window that holds less than half of it is not followed
  at all. In a calm picture nothing pulls. `make_short`, `build_video` and
  `export_versions` get the pull too.
- **"high" has to mean it:** something with skin or motion is in the frame, and
  four fifths of all that stands out. "medium" is a frame with much of it
  outside, "low" one that went by what stands out alone, or kept to the center.
  `look_at` lists both.
- **A framing made by hand is not overwritten.** What the tool wrote is kept
  on the clip as `framed`; a clip that differs from it, and from Fit and Fill,
  is skipped unless `replace`.
- **The box tracker searches the whole picture when its match is lost.**

## Measured

141 labeled clips, 9:16 from 16:9: how often the subject's center is in the
middle 60% of the frame. The method and its limits are in
[[Finding the subject 2026-12-24]].

| | Filmed (37) | Synthesized (84) | A real edit (77) |
|---|---|---|---|
| Center crop | 40% | 9% | **76%** |
| `auto_reframe` with a centered box | 40% | 7% | |
| `auto_reframe`, first version | 77% | 93% | **57%** |
| `auto_reframe` now | 82% | 92% | 74% |
| `make_short`'s path, first version | 72% | 90% | 60% |
| `make_short`'s path now | 79% | 89% | 74% |

**The first version lost to a center crop on a real edit** (77 shots, framed by
hand). It left the middle for whatever stood out most, and said "high" on 21 of
the shots it got wrong. The 141 clips did not show it: their subjects are far
from the center and little else stands out.

**It now ties with the center crop there and does not beat it:** 58 shots right
against 60. Leaving the center won 8 shots and lost 10. On the half kept out of
the choosing it is 69% against 72%. Settings that match the center crop cost
about 12 points on filmed clips and 28 on synthesized ones, where the subject
is off center, so they were not taken.

**"high" was wrong in 0 of 27 answers on the halves held out**, and 1 of 64 in
all. The price is a longer list to look at: 59 of the 77 shots of that edit.

**In the desktop app**, the same edit after a few of its shots had changed: 55
of 77 in the middle 60%, a center crop 55 of 79. "high" on 26, and 5 of those
differ from the framing by hand. All five frame a subject: the other one of two,
or where a movement starts and not where it ends. So "high" says a subject is in
the frame, not that it is the one an editor would take.

70 shots of 2.1 s, headless Chromium, other work keeping the CPU at 60 to 100%:

| Source | Time |
|---|---|
| 4K 60 fps H.264, a keyframe every 4 s: one shot at a time | 321 s |
| The same, two at a time, fewer false cuts to check | 172, 179 s |
| The same with its 720p playback proxy | 57 s |
| 720p | 40 s |

**4K misses the goal of 20 s.** Of 3.4 s a shot, decoding the looks is 2.5,
checking for cuts 0.7 and the maps 0.2.

## A layout's cells use it too

A cell is a small canvas, so the same finder places the picture in it:
`apply_layout` with `follow_subjects`, and **Subject** in the inspector's
Layouts. The points it finds are the `focus` the layout already took
(ADR-162), straight lines between them, with one on the last frame before a
cut so the cell jumps on the cut. Bars burned into a picture are left out by
coming closer. Text and shapes keep their middle.

## Considered and left out

- **Reading the frames with FFmpeg in Rust**, as `scenes.rs` does: 1.1 s a
  shot on the NVIDIA decoder, three at once, against 1.6 in the webview. Still
  over a minute for 70 shots, so not worth a second decode path. The playback
  proxy is the larger gain and was already there.
- A third shot at once: 1.59 s a shot against 1.67 with two.
- A face model, untried, and a download. These cues have reached their limit on
  busy pictures, so it is the next thing to try there.
- One fixed pull to the center for every picture: what helped the real edit lost
  up to 40 points on subjects at the edge.

## Consequences

- `make_short`, `build_video` and `export_versions` frame differently: 66% to 79%
  on filmed clips over both rounds, 89% on synthesized ones as before.
- The 77 shots took 131 s in the desktop app. In a headless browser a shot took
  1 s: 0.6 to decode up to it, 0.26 to look for cuts inside it, 0.12 for the
  maps. Opening the file again for each clip is 0.02, so there was nothing cheap
  to save.
- The maps run on the main thread, pausing between looks. On a 220 s clip the
  longest stall was 1.2 s, once. A worker is the upgrade.
