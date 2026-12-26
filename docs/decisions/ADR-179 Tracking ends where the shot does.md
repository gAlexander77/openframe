# Tracking ends where the shot does

2026-12-25 · Accepted

A clip can hold a cut: a finished video brought back in, a screen recording, a
download. Tracking went on across it to whatever looked most alike in the next
shot, so a mask or a title ended up on something else, with keys to undo by hand
([[ADR-174 A tracked mask grows and turns with its subject]]).

**Decision.** Tracking stops at the cut and says so. The frames are scored for
change while they are read, with the scores Find cuts uses, and the path is cut
off at the first frame of the next shot (`nextShot` in `lib/analysis/scenes.ts`).

- The message names the time of the cut, and so do the tools that track:
  `cut_at`, in seconds. The next shot is tracked by placing the playhead in it.
- Keys after the cut stay as they were, so shots can be tracked one by one in any
  order.
- **A flash is not a cut.** Every frame of the 0.3 s before it has to differ from
  every frame of the 0.3 s after it by more than a fifth of the change. After a
  flash the same picture comes back, and tracking goes on.
- Starting on the last frame of a shot is refused with the reason, not answered
  with one key.
- **Reading starts on the frame that is shown.** It started one earlier, which
  nobody noticed until that frame could be another shot's: tracking from the first
  frame after a cut, which is what the message says to do, was refused.

**The two numbers, on real footage.** 47 shots of 30 frames from 50 files, each
also with a cut, a flash or both put in. Wrong answers, first by the rule as it was
written (half the change, four frames), then as it is:

| Put in | Of | Half, 4 frames | A fifth, 0.3 s |
|---|---|---|---|
| Nothing | 46 | 3 | 3 |
| A cut | 45 | 2 | 2 |
| A cut under 1, 2 or 3 white frames | 45 each | 27, 27, 22 | 3, 3, 3 |
| A cut under 1, 2 or 3 black frames | 45 each | 3, 3, 2 | 2, 2, 2 |
| A flash of 1, 2 or 3 frames | 46 each | 3, 2, 2 | 3, 2, 2 |
| A flash of 5 or 8 frames | 46 each | 46, 46 | 2, 3 |
| A flash fading over 8 frames | 46 | 46 | 7 |

White is further from any picture than two pictures are from each other, so half
of that change was too much to ask.

`motion-tracking.js` tracks a mask over a video with a flash at frame 20 and a
mirrored shot from frame 45: it goes through the flash, stops at 1.5 s, stays
within 2.4 px of the subject up to there, and leaves a key in the next shot alone.
From 1.5 s on it then follows the subject in the second shot, within 0.8 px.

## Limits

- A dissolve or a fade to black has no first frame of the next shot. Tracking went
  on through it, until
  [[ADR-186 A pinned title can grow with its subject, and a dissolve ends the shot]].
- A flash held for longer than 0.3 s ends it, and so can a slowly fading one.
- A jump cut on the same subject ends it too, where going on might have worked.
- A cutaway shorter than 0.3 s that returns to the same picture counts as a flash.
- The rest of the clip is still read after a cut, which takes its time and
  changes nothing.
