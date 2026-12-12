# Promo checks report source enlargement and version-specific fixes

2026-12-12 · Accepted

A widescreen demo can pass review while its portrait crop hides the control
being demonstrated. In `promo-review.js` the caption clears the ring at
the midpoint. After the ring glides to the next control, the caption covers
32% of the target at 3.2 s. The existing caption placement pass sees the
midpoint. The master already samples the moving target six times a second.

Run that target check and the text collision check on the final version,
including manual placements. Return both in `text_overlaps`. Suggest a
vertical override only for a single, unpinned top-level title or caption
with a stable ID, static y and room inside the safe area at the sampled
collision. A suggestion can affect other moments. The agent must recheck
the move. Grouped, nested and keyed designs may need a saved copy.

Report the version time and the corresponding master time. The latter
inverts the opening and retained tail mapping in `versionCheckFrames`.
This lets an agent request the exact moment with `check_times` even when
a cut-down moves the end card.

Use the rendered size per source pixel as a prompt to inspect small text.
A 2.5x zoom into a 4K recording on a 1080p canvas enlarges pixels by only
1.25x. The same framing on a 1080p recording enlarges them by 2.5x.
The tip starts above 2x, a heuristic from the previous promo review.
It never blocks a cut. The editor checks canvas size and versions use the
requested delivery size. The calculation checks scale keys and endpoints
on foreground shots, using the existing coverage heuristic in `seenShots`.
It skips nested footage, small insets, animation overshoot and effects.
It cannot measure compression, focus or actual readability.
