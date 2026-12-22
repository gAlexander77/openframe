# ADR-153: The app brings its caption fonts, and the spoken word pops, sits on a pill or lights up

**Date:** 2026-12-22. **Status:** accepted.

## Context

Captions on TikTok, Reels and Shorts have a look of their own: heavy faces,
the word being said popping, a colored pill sliding along the line, words
lighting up as they are spoken, a keyword in an italic serif. The app could
only color the spoken word, had six caption looks, and shipped no font: a
look named a system face and hoped. Two facts made that worse than it looks:

- A canvas asked for a font it does not have draws the fallback and says
  nothing. The default title font, Inter, was drawn as Segoe UI on every
  computer without Inter.
- An `@font-face` font loads only when something on the page uses it. A
  title is drawn into a canvas that is not on the page, so its first frame
  is drawn before the font is here.

## Decision

**Seven families ship with the app**: Inter, TikTok Sans, Montserrat, Anton,
Bebas Neue, Instrument Serif (and its italic) and Permanent Marker, cut to
Latin and Latin Extended, 316 KB in all, in `public/fonts`
(`styles/fonts.css`). Variable files where they exist, so every weight is
real. Permanent Marker is Apache-2.0, not OFL as the others are. Families
with one weight claim all of them, so a bold title in Anton is not smeared
by the browser. Sources, licenses and the recipe are in
[[Third-party licenses]].

**Nothing is drawn before they are loaded.** `main.tsx` loads every face and
then renders the app and starts a headless render. The start waits for 316 KB
from the app's own folder; a face that fails to load does not stop it.
Each raster's cache key counts the fonts that arrived, so a title drawn
before its imported font is drawn again when the font comes.
`font_missing` now judges the bundled families too (they must draw), and the
fonts of single words; only the common system fonts keep ADR-150's exemption.

**`style.highlightStyle` says what the spoken word does besides its color**:
`pop`, `pill` or `dim`; absent, the color alone, as every saved project has
it. `lib/spoken.ts` decides the word and how far its move has come from the
word times, inside `planFrame`, so preview, scrubbing, stills, export and
compound clips agree.

- A move takes the same time at any frame rate (4 frames of 30 for a pop or
  a dimmed word, 5 for the pill, which sets off 2 early) and always ends
  before the next word starts. Its progress is a step a frame, so a word
  costs the raster cache a handful of pictures and then one; a moving frame
  goes through the compositor's scratch texture, as kinetic frames do.
- **A popped word never moves its neighbors**, and grows only into the gap
  beside it (seven tenths of it): a long word in a tight face grows less
  than the 12% a short one does. The word before gives up its size exactly as
  the new one takes it. Both growing at once nearly touched in Stack.
- **The pill's word takes its ink where the pill is**, black or white by
  contrast, and the caption's color outside it, so letters it is crossing
  read on both sides of its edge.
- **Dimmed words are drawn whole and laid down at 40%**, or their outlines
  and shadows would show through the letters.
- A caption's only word is still never lit (ADR-115), except by a pill: a
  box that vanishes on a one-word caption reads as a fault.

**A run may have a font** (`TextRun.font`). Lines already took their tallest
piece's baseline (ADR-099), measured per face, so a serif word sits right.

**Looks are named for how they look**, never for a creator: Bold punch, Pill,
Serif accent, Quiet, Stack, Clean, Marker. The six there were are unchanged.
A look may say how `highlight_words` styles a word (`keyword`, kept in the
caption's style so splits, saved styles and versions carry it) and how many
words a caption it is made for (`words`: Quiet one, Stack three), used when
no count is asked. Sizes are the pixels they have on 1080x1920; on a wide or
square canvas a look is held to 72, the largest there was, so ADR-118's rule
for landscape versions stands.

**One word at a time is a choice, not a fault.** `create_clips` and
`add_voiceover` no longer join single words that are up briefly when one word
was asked for (this takes back ADR-121's joining for `caption_words` 1, and
only for it), and `check_project` does not name them on a track captioned
that way. Words with under 0.3 s between them are held to the next: the gaps
Whisper hears, 1 to 4 frames, read as blinking. The run is still judged for
reading speed as the line it makes.

`create_clips` boxes generated text for contrast. A caption look's own solid
box is kept when its letters measure 4.5:1 on it, so Clean and Marker survive.

## Consequences

- **Old projects whose titles are in Inter look slightly different** where
  Inter was not installed: they now draw in Inter. The width changes by about
  3%, which can move a line break.
- A project looks the same on another computer as long as it keeps to the
  bundled families.
- Greek, Cyrillic and other scripts are not in the bundled files; those
  letters come from the system's fonts, as before.
- An older version of the app opens a new project and shows the spoken word's
  color and the title's own font.
- A pill crosses to the next line in a straight glide, over whatever words
  are between. White letters stay readable under it.

## Checked

- `spoken.test.ts`, and new cases beside the looks, the runs, the chunks and
  the clip template.
- `scripts/drive/caption-shorts.js`, with the font files held back 1.5 s:
  the first viewer frame and the exported still in each of the eight faces
  are as wide as that face (loaded under a second name) and not as the
  fallback; a title whose font is imported later redraws by itself; each new
  look on a person speaking at three frames of one word's change, nothing
  reaching the raster's edge; the last line identical to the pixel while the
  words over it pop; the viewer and the MP4 against the exported still.
- `auto_captions` with `look: "quiet"` on 40 s of real speech: 105 captions of
  one word, no speed finding.
