// export_versions on an app promo's layouts (ADR-150, the RacePulse promo
// test): an end card made by add_ad_element with a logo, a headline, a
// line under it, a button and a url, and two counting titles side by side.
// On 9:16 the end card's button was drawn across its url and its subline,
// and the check named the tool's own card; the two counters, side by side
// on 16:9, were drawn across each other on 9:16 and 1:1.

import { describe, expect, it } from "vitest";
import { runCommand } from "./commands";
import { checkProject } from "./designCheck";
import { createProject } from "./project/defaults";
import type { Asset, Project, VisualClip } from "./project/types";
import { setTextMeasure } from "./render/size";
import { lookReach } from "./textLook";
import { versionProject } from "./versions";

// The engine's measure: about 0.55 em a character plus the tracking,
// wrapping between words, with its margin for the box, outline and shadow.
setTextMeasure((c, w, h) => {
  const size = (c.style.size * h) / 1080, em = size * 0.55 + (c.style.letterSpacing * h) / 1080;
  const lines = c.text.split("\n").flatMap((para) => {
    const out: string[] = [];
    let line = "";
    for (const word of para.split(" ")) {
      const next = line ? `${line} ${word}` : word;
      if (line && next.length * em > c.style.maxWidth * w) {
        out.push(line);
        line = word;
      } else line = next;
    }
    return [...out, line];
  });
  const pad = Math.ceil(lookReach(c.style, h / 1080).total + 2);
  return { width: Math.max(...lines.map((l) => l.length * em)) + 2 * pad, height: size * c.style.lineHeight * lines.length + 2 * pad, layout: { pad } };
});

const logo: Asset = { id: "a_logo", kind: "image", name: "logo.png", src: "logo.png", duration: 0, width: 512, height: 512, hasVideo: true, hasAudio: false };

function promo(): Project {
  let p: Project = { ...createProject(), assets: [logo] };
  p = runCommand(p, "set_brand", { name: "RacePulse", primary: "#E11D48", accent: "#22C55E", background: "#0B0B0F", text: "#FFFFFF", heading_font: "Anton", body_font: "Inter Tight", logo: "a_logo", url: "racepulse.racing" });
  p = runCommand(p, "add_color_clip", { color: "#203040", start: 0, duration: 10 });
  return runCommand(p, "add_ad_element", { element: "end_card", start: 4, duration: 6, headline: "See every lap.", subline: "Telemetry overlays for sim racing", cta: "Download free" });
}

const overlaps = (q: Project) => checkProject(q, "ad").findings.filter((f) => f.rule === "text_overlaps_text").map((f) => f.message);

describe("an app promo's versions", () => {
  it("the master's end card is laid out apart", () => {
    expect(overlaps(promo())).toEqual([]);
  });

  for (const ratio of ["9:16", "1:1", "4:5"] as const)
    it(`keeps the end card's parts apart on ${ratio}`, () => {
      expect(overlaps(versionProject(promo(), { ratio, fit: "fill" }))).toEqual([]);
    });

  for (const ratio of ["9:16", "1:1", "4:5"] as const)
    it(`stacks two titles that sat side by side on ${ratio}`, () => {
      let p = runCommand(createProject(), "add_color_clip", { color: "#203040", start: 0, duration: 10 });
      p = runCommand(p, "add_counter", { text: "{n} OVERLAYS", from: 0, to: 15, start: 1, duration: 3, x: -0.24, y: -0.3, style: { size: 110, bold: true } });
      p = runCommand(p, "add_counter", { text: "{n} SIMS", from: 0, to: 7, start: 2, duration: 2, x: 0.26, y: -0.3, style: { size: 110, bold: true } });
      expect(overlaps(p)).toEqual([]);
      const q = versionProject(p, { ratio, fit: "fill" });
      expect(overlaps(q)).toEqual([]);
      // The left one stays first: over the right one where they were stacked.
      const [a, b] = q.tracks.flatMap((t) => t.clips).filter((c) => c.type === "text").sort((x, y) => x.start - y.start);
      expect((a as VisualClip).transform.y).toBeLessThanOrEqual((b as VisualClip).transform.y);
    });
});
