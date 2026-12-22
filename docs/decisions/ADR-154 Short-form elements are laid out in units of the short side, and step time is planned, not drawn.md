# ADR-154: Short-form elements are laid out in units of the short side, and step time is planned, not drawn

**Date:** 2026-12-22. **Status:** accepted.

## Context

Modern shorts are assembled from a handful of graphics: the comment being
answered, a post, a chat, a ranking that fills in, a freeze frame with a
name, a before and after. OpenFrame had the parts (titles with boxes,
shapes, masks, freeze frames) and none of the things. An agent built a
comment bubble from four calls and got its padding wrong; a chat took
thirty keyframes.

## Decision

**Five commands, each leaving ordinary clips in one group**, as
`add_ad_element` does (`src/lib/elements.ts`): `add_social_card`,
`add_chat`, `add_ranked_list`, `add_name_card`, `add_before_after`. The
library's Text tab has a card for each, previewed with the element's own
clips. The designs are generic: no platform's logo, colors or layout.

- **One unit: a 1080th of the frame's short side.** Every width, margin and
  type size is in it, so an element is the same picture on 9:16, 1:1 and
  16:9 and a version moves it instead of refitting it. A centered card is
  668 units wide, **62% of a phone's width, not the 78% asked for**: 78%
  runs under the apps' buttons (`VERTICAL_SAFE`), and a version would
  shrink it. No type is under 56 units (the check's floor on tall is 54).
- **A box that follows the words where one title can hold them all.** A
  comment, a message and a chat's bubble are one title with a rounded
  background, name and small print as styled ranges, pinned by a corner
  (`transform.anchorX/Y`), so edited words grow the box away from it. A
  post and a notification have parts beside each other, so their card is a
  shape that does not follow: the description says to add it again.
- **A list's numbers are one title**, its line height the rows' pitch, so
  they stand in one column at any count; the bar behind the current item is
  a shape per interval.
- **The wipe's line is the after picture's border** along its masked edge:
  it cannot drift off the edge in a version. A picture that leaves bands at
  the frame's edges is outlined all round, and a note says to scale it.
- **Sounds are made before the command** (`commandSounds`, which now also
  serves `add_callout`), so the element and its sounds are one undo step.
- **A command never starts a model.** `add_name_card` cuts the person out
  when the clip has a matte over that frame, else holds the whole frame,
  moving in slightly, and says how to get the cut-out.

**Step time is in the plan** (`steppedFrame`, `lib/render/plan.ts`), not a
shader: a clip, or every track under an adjustment clip, is planned at the
frame its step began, never before the clip's own start, so cuts stay on
time and the export matches by construction.

**Transitions** whip up and down, 3D flip, luma fade, film burn, paper tear
and flash cut; a transition can carry its own default length (`seconds`,
the flash cut's 0.15). **Effects** camcorder and dust, drawn in 1080p
pixels (ADR-117). The check counts cuts through white or fire with the
flashes (more than three in a second).

**Not added**

- **Echo trails**: the compositor draws each frame from a pure plan with no
  memory of the one before. Trails need several decoded frames held per
  clip, or feedback that a seek or an export would not reproduce.
- **A sticker outline effect**: `set_border` (ADR-099) already follows a
  matte's or a key's edge; looked at on both.
- **A swish and a shutter sound**: they exist.

## What this changed elsewhere

- `freezeFrame` keeps keyed values: a shot frozen midway through a push-in
  held the values from before the push.
- Versions: a pinned layer is measured where it is drawn; a group's part
  that moves inside the frame moves by the layout's scale, not the frame
  edges'; a held frame or a wipe over a shot is framed as that shot; and
  where type held at the readable size would cross other type of its group,
  the whole group keeps one readable scale instead (a ten-line list on
  4:5), past the safe area where it must be.
- The app's own sounds keep the role they are made with: each used to be
  analyzed and announced as "Uncertain audio content".

## Consequences

- An element is many rows: a post is seven clips on seven tracks while they
  overlap, as an ad element's parts are.
- A chat message edited to more lines grows over the one above it: the
  bubbles before it are keyed for the old height. Add the chat again.
- On 4:5 a full chat or a ten-item list reaches into the area the check
  keeps clear, and the check says so.
- FCPXML carries every transition as a cross dissolve, the new ones too.

## Checked

See [[History]], 2026-12-22.
