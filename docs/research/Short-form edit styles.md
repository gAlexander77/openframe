# Short-form edit styles

What makes a 2026 short look the way it does, as numbers an editor can
apply. Read on 2026-12-22 for [[ADR-158 A finished short in one call]]
(edit styles) and ADR-153 (the caption looks).

**How far to trust it.** There is no public count of how often each format
appears. The best numbers come from tools that sell the formats: OpusClip
says 78.6% of 13.5 million clips made with it use animated captions, and its
catalog of 82 named presets can be counted by keyword. That is what one
vendor offers, not what people watch. Rows marked *judgment* are ours, tuned
by looking at the result.

## What comes up most

| Technique | In OpusClip's 82 presets | In OpenFrame |
|---|---|---|
| Hard or jump cuts | 44 | `remove_silences`, `punch_in_cuts` |
| A serif or a second font for the key word | 40 | `serifAccent` look, a font on a single word |
| One word at a time | 24 | `quiet` look |
| Paper, collage, cutout | 13 and 11 | `marker` look |
| Punch-in on emphasis | 10 | `punch_in_cuts` with `moments` |
| Lists and rankings; chat and social cards | 8 and 8 | ADR-154's elements |
| Whips; flashes | 3; 6 | transitions, `add_beat_hits` |
| Presenter cut out over a changing background | 2 | `remove_background`; no one-call style yet |

## The recipes

Sizes are pixels at 1080 x 1920. `style.size` counts at a 1080-tall canvas,
so multiply by 0.5625.

| Style | Captions | Picture | Sound |
|---|---|---|---|
| Bold punch | Anton capitals, 1 to 3 words, black outline, spoken word yellow | punch-ins 1.3x on key words, 1.15x at jump cuts, pauses over 0.25 s cut | pop on key words |
| Moving pill | Montserrat, 3 to 4 words, a pill gliding to the spoken word | 1.15x at cuts, cutaways 2 to 4 s | swish on cutaways |
| Serif accent | small sans, words not yet said dimmed, key word in an italic serif | slow push 1.00 to 1.06 on each shot | music only |
| Quiet word | one small word, no motion | no zooms, matte | quiet bed |
| Split stack | huge capitals on the seam | speaker above, second video below | pop |
| Paper and marker | handwriting on paper strips | vintage | shutter on cutaways |

- **A punch-in means something when it is big enough and lands on the word.**
  At least 1.3x, centered on the face, held for the phrase and back out at
  its end (OpusClip's own rules for its producer). Under 1.1x it reads as a
  mistake.
- **A picture arrives just before the word that names it,** at most 0.3 s
  early and never after, and stays 2 to 4 s (same source).
- **Caption motion is small.** Remotion's published elements pop a word from
  1 to 1.03 in 4 frames, and glide a pill in 5 frames starting 2.5 early.
- *Judgment:* one sound effect every 3 s at most; music 16 to 20 LU under the
  voice; the video ends within half a second of the last word.
- **Safe area.** YouTube's own overlay keeps 288 px at the top, 672 at the
  bottom, 48 on the left and 192 on the right clear on a 1080 x 1920 short.

## What we chose not to copy

Films of the style's name often flash or shake on every line. Past one every
20 s or so it stops being emphasis, and flashes have a safety limit
(`add_beat_hits` holds it), so no style adds them by itself.

## Sources

- OpusClip: [presets](https://producer.opus.pro/llms-full.txt),
  [editing numbers](https://www.opus.pro/blog/video-editing-tips),
  [2026 aesthetics](https://www.opus.pro/blog/editing-aesthetics-dominating-short-form-2026),
  [producer rules](https://github.com/opus-pro/ai-producer-plugin/blob/main/plugins/aip/skills/aip/references/aesthetic-rules.md)
- [Submagic's documentation](https://docs.submagic.co/llms-full.txt) and [Captions' styles](https://www.captions.ai/styles)
- Remotion: [moving pill](https://www.remotion.dev/elements/captions/moving-pill-captions.md), [popping words](https://www.remotion.dev/elements/captions/popping-word-captions.md)
- [YouTube's safe zone overlay](https://services.google.com/fh/files/misc/youtubesafezoneoverlay_vertical_final.png)
