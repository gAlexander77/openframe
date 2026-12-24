# ADR-159: The app says what it measured, and says where to go next

2026-12-24. Accepted.

## Context

An agent made a one-minute, music-cut vertical video from start to finish
over MCP. The editing worked. What cost time was the app being wrong, or
silent, about its own work: a song cut twice slipped off its beat, a check
warned about a contrast nobody could see, a font fell back without a word.

## Decision

**A song keeps its beat however many times it is cut** (`carryOn`,
`lib/musicCut.ts`). A cut closes its gap by whole frames and takes up the
rest in the piece after it. The pieces joined on after that one were not
told, so cutting a song from its end to its start put them 18.6 ms off,
then 37 ms, at a tempo whose bar is not a whole number of frames. They now take up the same part of a frame.
A piece with a gap before it, or retimed, is left where it was put.

**A part is a drop only if the music rises into it** (`lib/analysis/beats.ts`).
Every loud part was named a drop, so a song at one level had up to 25 beside
an empty list of drops. A drop now starts at a rise of `SECTION_CHANGE_DB`
or follows straight on from one. A song that opens loud opens on a drop only
if it falls away next. Other loud parts are verses; their energy still says
how loud.

**A beat has to come back** (`lib/analysis/audioRole.ts`). The import guess
took any level that resembles itself a moment later for a pulse, which one
slow swell does too. The likeness must now fall and return. The guess still
cannot name most finished songs: of those tried it calls none music and two
speech. That is a limit of judging by loudness alone, and unset is the safe
answer.

**Contrast is measured where letters are seen.** Behind its subject, a title
was judged against the subject in front of it. `measureBehind` already
renders the subject alone; its coverage now masks those pixels.

**A dip between two fades is not a tick.** `click_at_join` skips the hole
where either clip has a fade of 0.1 s or more. A click there still counts.

**Answers name the way on.**

- A title set in a font that is not here says so in the edit's own answer,
  with the near names. A font added from a file goes by its file's name.
- `x`, `y`, `scale`, `rotation` and `opacity` on a tool that takes a clip but
  not these name the `set_param` path. `trim_clip`'s `end` names `to`, and
  `set_transform` names `set_param`.
- `preview_media` with `shots` reports black bars burned into the file and
  the region inside them, for `frame_region`. Bars are black in every frame
  and alike on both sides, and four frames are needed, so a dark sky is not
  taken for one.
- A reversed clip's `out` is where it stops. It read one frame too far.

## Consequences

- The font note is added where agents call in (`mcpHost.exec`), because it
  has to wait for the browser. `window.openFrame.exec` stays synchronous and
  does not have it.
- `measureForCheck` looks for titles behind their subject before it measures
  contrast.
- Songs analyzed earlier keep the section names they were saved with until
  `analyze_music` runs again.