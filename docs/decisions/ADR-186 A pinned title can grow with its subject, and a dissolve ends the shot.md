# A pinned title can grow with its subject, and a dissolve ends the shot

2026-12-25 · Accepted

Two things left open by [[ADR-174 A tracked mask grows and turns with its subject]]
and [[ADR-179 Tracking ends where the shot does]].

## Size and angle, by choice

A mask is drawn on its subject, so it always grows and turns with it. A title is
often only beside it: a name over a head should not tilt with the head. So the box
has two switches, **Grow with it** and **Turn with it** (`size` and `turn` for
agents). Both are off until chosen, and the last choice is kept while the app is
open, for the box they are beside: an agent that gives a box of its own gets what
it asks for. With them the title's distance from the subject grows and turns too, as if
both were drawn on the same thing.

The mask's code already worked out size and angle. It now serves both
(`subjectOn` in `lib/follow.ts`), and a subject that keeps its size gets no size
keys. Measured in `motion-tracking.js` on a subject that doubles in size, turns 30
degrees and moves: the title is never more than 2 px off on a 1920 px canvas. It
ends at 1.99 times its size and 29.97 degrees. With the box dragged on by hand it is
within 4.4 px.

A title already held to a point of the footage (Pin to footage, ADR-120) is let go
of it when it is tracked. The pin used to write its own position over the tracked
one, so the message said "Pinned to the subject" and nothing followed.

## A dissolve is an end too

Through a dissolve every frame is the first and the last mixed, further on each
time. That is what `nextFade` looks for, on the small gray pictures that are kept
for finding cuts anyway: spans of 0.2 to 2.1 s between two different pictures whose
frames between lie on the line from one to the other. Movement does not do that.
A lamp that comes on does, but leaves the same picture brighter, which is told by
comparing the pattern of light and dark. A fade to or from one color counts, unless
the picture before it comes back within a second: that was a flash.

The keys end where the next shot takes over, halfway. The answer has that as
`cut_at` and the first moment the next shot is seen alone as `next_at`, since a
subject picked from a half-faded picture is a poor one. After a fade to black that
is once the next shot has faded in, and null when the clip ends before it.

Two frames of a grainy video are never the same, and at 60 or 120 frames a second a
change from one to the next is smaller than the grain. So about 30 frames a second
are looked at, whatever the video has, and what lies between its calmest frames
counts as grain.

**Measured on 406 real shots** of 1.3 to 4 s from 35 files. A looser rule marked 40
of them; looked at one by one, 28 did end in a fade or dissolve and 12 did not
(a light passing, graphics building up, fast movement).

| | Of | Wrong |
|---|---|---|
| Real fades and dissolves missed | 28 | 6 |
| Other shots ended for nothing | 378 | 4 |
| Dissolves of 0.27, 0.5, 1 and 1.5 s put in, missed | 307, 307, 307, 162 | 12%, 18%, 23%, 27% |
| Fades to black put in, missed | 1199 | 4% |
| Flashes that fade over 0.3 and 0.7 s, taken for an end | 323 each | 3%, 7% |
| Dips to black or white and back, taken for an end | 323 each | 22%, 21% |

These shots move a lot, and what moves during a long dissolve is no longer a mix of
its two ends. A looser rule missed two of the real ones and ended ten other shots
for nothing. An end that is none shows in the message, and a miss does not, so this
one leans a little towards ending. The rule costs 1 to 5 ms for 100 frames.

In the drive, a dissolve from 1.2 to 2 s ends the keys at 1.53 s and names 1.87 s for
the next shot, and the mask is within 2.1 px of its subject up to where the
dissolve starts.

## Consequences

- A missed dissolve is tracked through as before: look at the end of a clip that
  has one.
- A dissolve of two clips on the timeline was never a problem. Tracking reads one
  clip's file.
- Find cuts does not use this yet. It still looks for hard cuts alone.
