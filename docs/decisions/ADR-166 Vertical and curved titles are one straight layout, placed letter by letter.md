# ADR-166: Vertical and curved titles are one straight layout, placed letter by letter

2026-12-24. Accepted. Amends [[ADR-121 Captions stay on top, ad elements keep rows of their own, and answers count what moved together]].

## Context

Titles only ran straight across. CapCut writes them in columns and along an
arc. A title here already has outlines, a box, a pill, runs, wrapping and
motion by letter, word and line, all worked out on a straight line.

Separately, `text_overlaps_text` compared line boxes, which are taller than
their letters: two tight lines were reported when nothing touched.

## Decision

**The layout stays straight** (`engine/text.ts`). `style.vertical` turns it a
quarter and stands its upright letters back up; `style.bend` maps each letter
through an arc (`lib/textShape.ts`). They exclude each other.

**Columns are measured by the browser and drawn by the canvas.** Edge's canvas
ignores `writing-mode`, but uses a font's vertical forms (brackets, ー, 、。,
small kana) when the canvas is in the page with `font-feature-settings: "vert"`.
A hidden element with `writing-mode: vertical-rl` gives each letter's place.

- `restore()` brings back a font looked up under the older setting, and setting
  the same font again does nothing. Another font is set first.
- A mark drawn alone has no script, so it loses its vertical form and may come
  from another font. It is drawn after a neighboring letter kept off the canvas.

**On an arc, letters keep their spacing along the inner edge** and fan out, so
they never collide. Bend is the angle of the longest line; lines share a center.

**A bent title is typed in the inspector**: no text field runs along an arc.

**The check compares ink** (`designCheck.ts` `inkShared`): the pixels both titles
cover, about 4 x 4 at 1080p or more. Title safe and the apps' zones use the
ink's bounds. Without the rasterizer (unit tests) the boxes decide, as before.

## Consequences

- Straight titles draw the same bytes as before (45 of 46 test cases; the last
  one differs between two runs of the old code too).
- Japanese and Chinese now wrap between letters in straight titles as well. One
  that ran past its width in an old project wraps now.
- Microsoft YaHei keeps its own place for marks, which a canvas cannot read:
  they stay in their cell but up to a third of an em off CSS.
- Title versions (`export_versions`) read a vertical title's `maxWidth` as a
  share of the height.
- Only Edge and WebView2 were checked for `vert` on a canvas.
