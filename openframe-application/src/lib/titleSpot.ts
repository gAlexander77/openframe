// Where a text preset lands on the canvas it is added to. The presets are
// drawn for 1920 x 1080 and text sizes go by the canvas's height, so on
// 1080 x 1920 the default Title filled the frame under the captions and
// stickers: there it keeps its size against the width, on one line in the
// upper third (ADR-156).

import { titleWrap } from "./ads";
import { captionSized } from "./captionLooks";
import { DEFAULT_TEXT_STYLE } from "./project/defaults";
import type { Project, TextClip, TextStyle } from "./project/types";
import { textLines } from "./render/size";

/** A tall canvas's title height: four lines of a hook stay between the
 * apps' header (14%) and the captions just under the middle. */
const TALL_TITLE = -0.22;
/** Its lowest preset (a lower third), clear of the bottom 35% the apps
 * cover and just under the captions. */
const TALL_LOW = 0.12;

/** A preset's style and height on this canvas; `y` is where it sits on a
 * wide one (none: the middle). */
export function titleSpot(p: Pick<Project, "width" | "height">, style: Partial<TextStyle>, y?: number): { style: TextStyle; y: number } {
  const drawn = { ...DEFAULT_TEXT_STYLE, maxWidth: titleWrap(p, 0), ...style };
  // (On a wide canvas captionSized would cap it as a caption.)
  if (p.height <= p.width) return { style: drawn, y: y ?? 0 };
  return { style: captionSized(p, drawn), y: y === undefined ? TALL_TITLE : Math.min(y, TALL_LOW) };
}

/** The clip's type made smaller until its words keep the lines they were
 * written in. (Without the engine's rasterizer, as it is.) */
export function shrinkToLines(p: Project, clip: TextClip): TextClip {
  const lines = clip.text.split("\n").length;
  let c = clip;
  for (let i = 0; i < 12 && (textLines(p, c)?.length ?? 0) > lines; i++) c = { ...c, style: { ...c.style, size: Math.round(c.style.size * 0.92) } };
  return c;
}