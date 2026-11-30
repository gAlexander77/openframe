# ADR-150: A font file is media, one frame is shown large and ruled, and the check knows what a callout points at

**Date:** 2026-11-30. **Status:** accepted.

## Context

The owner asked whether the MCP tools are at a level to make promotion
videos for his applications, such as RacePulse (overlays that sit at the
edges of a sim racing game's screen), and then for whatever it took to get
them there. He will give the music himself; the generated score is a nice
to have.

The app's own promos had been made over MCP four times (History,
2026-10-17 to 2026-10-20), and the three blind tests of November were
documentaries. Nobody had run the `ad` playbook since. So the promo was
made again, twice: in the web build with the tools as they were, then,
after the fixes below, in the desktop app with real paths and real
exports. The first pass found these.

- **The brand's fonts could not be brought in.** RacePulse is set in Anton
  and Inter Tight, which ship as WOFF2 files. A font was imported by a
  person picking files in the inspector; an agent could only name a family
  already installed, and a family nobody has draws in the fallback face
  with nothing said.
- **One frame of a recording was 320 pixels wide** (640 at most). An
  overlay's widgets and an app's buttons cannot be read at that size, and
  a part's region had to be guessed past the tile's label: a ring placed
  by eye sat 3% of the frame above the pedal trace it meant.
- **A caption sat on the part the shot was about, and the check passed
  it.** Captions rest low on the frame, where an overlay's widgets and an
  app's own bar are. The ring around the pedal trace was drawn under the
  caption naming it; the caption's contrast was fine, so nothing was said.
- **The check named the tool's own offer badge.** `add_ad_element
  offer_badge` tilts its badge and its tag four degrees. The check
  compared their upright boxes, which cross where the letters do not.
- **Captions were a third font.** With a display face and a text face in
  the brand kit, captions stayed in Inter: three families, and the check's
  fix named `set_text`, which is not how captions are restyled.
- **The 9:16 end card fell onto itself.** A version holds a group's type
  at the readable size and shrinks the rest. The card's subline, held at
  size 31, was 984 pixels in a 756 pixel column; no shrinking of the rest
  makes that fit, so the loop shrank the card to a third around it and the
  button was drawn across the url, the subline and the headline.
- **Two titles side by side crossed on a narrow frame.** "15 overlays" on
  the left and "7 sims" on the right of a 16:9 frame were drawn across
  each other on 9:16 and 1:1. Titles one under another were kept apart
  (`separateTitles`); titles in one row were not.

## Decision

**A font file is media to import.** `import_media` takes TTF, OTF, WOFF and
WOFF2 by path or address and answers `{font, kind: "font"}`: the family to
write in `style.font` and `set_brand`, which is the name given (default the
file's name). It is kept where imported fonts already are (the viewer's
private storage, registered at startup), so it serves every project on
that computer and the headless renderer. A font is the viewer's and not
the project's, as before: a project names families.

**A family that does not draw is a warning.** `check_project` measures each
family the titles name beside two generic faces; one that measures as both
is not on this computer (`font_missing`, with the titles that use it and
`import_media` as the fix). The built-in list is left alone: those fall
back by design (Inter draws as the system's sans where it is not
installed), and a check that names the app's own default teaches an agent
to ignore it. `document.fonts.check` cannot tell: it answers
true for a family nobody has, since nothing needs loading.

**One frame is shown large, and ruled when asked.** `preview_media` with one
time (or a still) is 960 pixels wide by default, and `tile_width` goes to
1280 for one or two frames. A sheet of more stays at 640 at most, under
the 3.75 MB a client may pass a model, and says so when it was asked
larger. `grid: true` draws a line every tenth of
the picture, numbered along its top and left, so a region for
`frame_region`, `add_callout` and `set_crop` is read off the frame.

**The check knows what a callout points at.** `text_over_callout`: a title
or caption that covers a tenth or more of the part a ring or a spotlight
points at, judged every sixth of a second both show, once the text has
played its in. Its fix is the shorter move that clears it inside the
title-safe area (`set_param transform.y` on that caption,
`set_caption_look y` for all of them, `transform_group` for a design), or
says there is no room. `add_callout` says the same at once in its notes. A
title pinned to the picture (`anchor`) was put there by hand, and a ring
around a title holds it: neither is judged.

**Titles turned alike are judged in their own frame.** Where two titles
are turned by the same angle the check compares their boxes before the
turn. Two tilted titles that do cross are still named.

**Captions are set in the brand's body font** when the project has a brand
kit: when they are made, and through a caption look that names no face of
its own (Bold yellow keeps Arial Black, Minimal keeps Georgia). A style
given wins. `too_many_fonts` names `set_caption_look style.font`.

**A line held at the readable size wraps to its group's room,** and a part
that was under another in the master is pushed down to stay under it, with
every part below, the stack put back about its center. The loop that
shrinks the rest then has something that can fit.

**Titles side by side are stacked where they would cross:** the left one
over the right, about the row they shared, inside the zone titles keep to.

**The playbook says how an app is shown.** The `ad` playbook names the font
files, the large ruled frame, where captions go on a screen recording,
what a song given needs (`analyze_music`, the cuts on its bars,
`cut_music` or `fit_music`), and that a recording under 1080 pixels tall
goes soft past twice its size: show it whole and ring the part.
`set_brand` and `add_callout` joined the short list (58 tools).

## What the second pass made

In the desktop app, by absolute paths, through the app's own MCP server: a
22.5 s promo for RacePulse in about forty tool calls. Six lines of
voiceover, reviewed (one retaken on the first pass: "widgets" heard as
"widget"); six shots; a ring gliding across four widgets as each is named,
its regions read off the ruled frame; two counters; an offer badge; an end
card with the logo; the brand's two fonts; a song ducked under the voice.
`check_project` kind `ad` found nothing on the first run.

Exported and looked at: 16:9, 9:16 (`fit: "blur"`, so the whole screen
shows) and 1:1, each at -14.3 LUFS (ffmpeg's `ebur128` measured the same),
and a cover with `export_frame`, which had not written a real file before.

## Consequences

- An agent given footage, a logo, the font files and a song can make an
  app's promo and its other shapes without a person, and the check now
  finds the faults this one had.
- A font is still per computer. A project opened elsewhere draws the
  fallback and `check_project` says so; the font files are not collected
  with the project.
- The ruled frame is for an asset's own frames. `preview_frames` (the
  timeline) has none: positions there are offsets from the center, a
  different scale.
- `text_over_callout` knows only callouts. A shot pushed into a part with
  `frame_region` and no ring gives the check nothing to judge.

## Not fixed

- **Footage.** The tools edit; they do not record. RacePulse's clips are
  720p and 540p, silent, one at 12 fps: fine whole, soft past twice their
  size. A promo that fills the frame with a widget needs a 1440p capture.
- **A racing game's sound.** The ambience beds have no engine; the footage
  or the owner supplies it.
- **`generate_music`** still places a score whose fit it reports as failed
  (the owner gives the music).
- **A version's fix for crossed titles names `set_param`**, which moves the
  master; in a version the remedy is `overrides`.
- **The web build cannot export for an agent** ("Agents can export from the
  desktop app only"): a promo is delivered from the desktop app.
- **An export's path is joined with a backslash** after a folder given
  with forward slashes. Windows reads it; it is not tidy.

## Checked

- `npx tsc --noEmit` and the unit suite (new: `appPromo.test.ts`,
  `versions.promo.test.ts`, and `preview_media` in `mcp.test.ts`). The
  end card and badge tests fail on the code before.
- `scripts/drive/app-promo-flow.js`: the playbook over MCP on a screen
  recording, a font file, a logo and a song, ending on a clean check and
  two versions with no title across another.
- The desktop app, run on this computer (the debug build, its window
  minimized, driven only through its MCP server): import by path, fonts,
  voiceover, the check, `export_video`, `export_frame`, `export_versions`.
- Eighteen web drives that touch this work, all passing ([[History]],
  2026-11-30, names them).
- Not run: the Rust gate (no Rust changed), the full sweep of the web
  drives, and three flow drives the session's memory stopped short of
  (`script-captions`, `social-short-flow`, `documentary-flow`). The
  built-in fonts' exemption from `font_missing` came after the last drive:
  tsc and the unit suite only.
