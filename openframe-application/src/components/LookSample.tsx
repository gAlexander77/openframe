// A caption look drawn as "Say this" in CSS, near enough to choose by: the
// cards of the Captions tab and of the Styles tab.

import { CAPTION_LOOKS, lookStyle } from "../lib/captionLooks";
import type { TextStyle } from "../lib/project/types";
import { pillInk } from "../lib/spoken";
import { fontWeight } from "../lib/textLook";

/** Outline, glow, box and case as the renderer draws them, at a card's size. */
function lookCss(s: TextStyle): React.CSSProperties {
  return {
    fontFamily: s.font,
    color: s.color,
    fontWeight: fontWeight(s),
    textTransform: s.case === "upper" ? "uppercase" : s.case === "lower" ? "lowercase" : s.case === "title" ? "capitalize" : undefined,
    WebkitTextStroke: s.stroke?.width ? `${Math.min(2, s.stroke.width / 4)}px ${s.stroke.color}` : undefined,
    paintOrder: "stroke fill",
    textShadow: s.shadow ? `${s.shadow.x / 4}px ${s.shadow.y / 4}px ${s.shadow.blur / 3}px ${s.shadow.color}` : undefined,
    background: s.background?.color,
    padding: s.background ? "1px 6px" : undefined,
    borderRadius: s.background ? 4 : undefined,
  };
}

/** The sample's second word: the one being said, else one still to come,
 * else (a look that marks no spoken word) a keyword. */
function wordCss(s: TextStyle): React.CSSProperties {
  if (s.highlight && s.highlightStyle === "pill") return { background: s.highlight, color: pillInk(s), padding: "0 5px", borderRadius: 4 };
  if (s.highlight) return { color: s.highlight, ...(s.highlightStyle === "pop" ? { display: "inline-block", margin: "0 0.08em", transform: "scale(1.12)" } : {}) };
  const k = s.keyword;
  return { ...(k ? { color: k.color, fontFamily: k.font, fontStyle: k.italic ? "italic" : undefined, fontWeight: k.weight, fontSize: k.scale ? `${k.scale}em` : undefined } : {}) };
}

export function LookSample({ look }: { look: string }) {
  const s = lookStyle(look);
  return (
    <span className="cap-look-sample" aria-hidden="true" style={lookCss(s)}>
      Say {CAPTION_LOOKS[look].words !== 1 && <span style={wordCss(s)}>this</span>}
    </span>
  );
}
