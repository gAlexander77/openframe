// What making an app's promo over MCP found (ADR-150, the RacePulse promo
// test): a caption drawn across the part a callout rings, and the check
// silent; the check naming add_ad_element's own tilted badge; captions in
// a third font beside the brand's two; a font nobody installed drawn as
// the fallback with nothing said.

import { describe, expect, it } from "vitest";
import { runCommand, type CommandReport } from "./commands";
import { checkProject } from "./designCheck";
import { personFindings } from "./checkFindings";
import { versionProject, versionReview } from "./versions";
import { clipForAsset, createProject } from "./project/defaults";
import { mainTrack } from "./project/ops";
import type { Asset, Project, TextClip } from "./project/types";
import { setTextMeasure } from "./render/size";
import { lookReach } from "./textLook";
import { textOverCallouts } from "./versionCallouts";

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

const recording: Asset = { id: "a_rec", kind: "video", name: "overlay.mp4", src: "overlay.mp4", duration: 20, width: 1920, height: 1080, fps: 30, hasVideo: true, hasAudio: false };

/** A screen recording on the main track with one caption over it, low on
 * the frame where captions sit by default. */
function shot(): { p: Project; clip: string; caption: string } {
  let p: Project = { ...createProject(), assets: [recording] };
  const c = { ...clipForAsset(recording, 0, p.fps), id: "c_rec" };
  p = { ...p, tracks: p.tracks.map((t) => (t.id === mainTrack(p).id ? { ...t, clips: [c] } : t)) };
  p = runCommand(p, "add_captions", { captions: [{ start: 1, end: 5, text: "Live inputs on your screen." }] });
  const caption = p.tracks.flatMap((t) => t.clips).find((x) => x.type === "text")!.id;
  return { p, clip: "c_rec", caption };
}

/** The pedal trace of an overlay: bottom center, under the captions. */
const PEDALS = { x: 0.3, y: 0.8, w: 0.4, h: 0.14 };
const rules = (p: Project, rule: string) => checkProject(p, "ad").findings.filter((f) => f.rule === rule);

describe("a caption over what a callout points at", () => {
  it("is named by the check, with the move that clears it", () => {
    const { p, clip, caption } = shot();
    const q = runCommand(p, "add_callout", { clip_id: clip, region: PEDALS, at: 1.5, duration: 3 });
    const [f] = rules(q, "text_over_callout");
    expect(f.clip_id).toBe(caption);
    expect(f.message).toMatch(/^The caption "Live inputs on your scre" is drawn across what a ring \(c_\w+\) points at: it covers \d+% of that part at [\d.]+ s$/);
    const y = Number(/set_param transform\.y (-?[\d.]+) on/.exec(f.fix!)![1]);
    expect(f.fix).toContain(`set_caption_look y ${y} moves every caption there`);
    // The move it names clears it.
    const moved = runCommand(q, "set_caption_look", { y });
    expect(rules(moved, "text_over_callout")).toEqual([]);
  });

  it("is said by add_callout at once, the ring and its dim as one", () => {
    const { p, clip } = shot();
    const report: CommandReport = {};
    runCommand(p, "add_callout", { clip_id: clip, region: PEDALS, at: 1.5, duration: 3 }, report);
    expect(report.notes).toHaveLength(1);
    expect(report.notes![0]).toMatch(/is drawn across what a ring .* points at: .*set_param transform\.y/);
  });

  it("leaves alone a callout the text is clear of, one it only shares the frame with, and a title pinned by hand", () => {
    const { p, clip, caption } = shot();
    // A part at the top of the frame: the caption is nowhere near it.
    const top = runCommand(p, "add_callout", { clip_id: clip, region: { x: 0.02, y: 0.02, w: 0.2, h: 0.2 }, at: 1.5, duration: 3 });
    expect(textOverCallouts(top)).toEqual([]);
    // A callout that has gone before the caption starts.
    const early = runCommand(p, "add_callout", { clip_id: clip, region: PEDALS, at: 0, duration: 0.9 });
    expect(textOverCallouts(early)).toEqual([]);
    // A label pinned to the part itself was put there on purpose.
    let pinned = runCommand(runCommand(p, "delete_clips", { clip_ids: [caption] }), "add_callout", { clip_id: clip, region: PEDALS, at: 1.5, duration: 3 });
    pinned = runCommand(pinned, "add_text", { text: "Pedals", start: 1.5, duration: 3, anchor: { clip_id: clip, x: 0.5, y: 0.87 } });
    expect(textOverCallouts(pinned)).toEqual([]);
  });
});

describe("the check and the tool's own ad elements", () => {
  it("does not name an offer badge's tilted tag as drawn across its badge", () => {
    let p = runCommand(createProject(), "add_color_clip", { color: "#203040", start: 0, duration: 6 });
    p = runCommand(p, "set_brand", { heading_font: "Anton", body_font: "Inter Tight" });
    p = runCommand(p, "add_ad_element", { element: "offer_badge", headline: "FREE", subline: "No installer", start: 1, duration: 3 });
    expect(rules(p, "text_overlaps_text")).toEqual([]);
  });

  it("still names two tilted titles that do cross", () => {
    let p = runCommand(createProject(), "add_color_clip", { color: "#203040", start: 0, duration: 6 });
    for (const y of [0, 0.02]) {
      p = runCommand(p, "add_text", { text: "Crossing words", start: 1, duration: 3, y, style: { size: 90 } });
      const id = p.tracks.flatMap((t) => t.clips).filter((c) => c.type === "text").at(-1)!.id;
      p = runCommand(p, "set_param", { clip_ids: [id], path: "transform.rotation", value: -4 });
    }
    expect(rules(p, "text_overlaps_text")).toHaveLength(1);
  });
});

describe("captions in a branded project", () => {
  const fonts = (p: Project) => [...new Set(p.tracks.flatMap((t) => t.clips).filter((c): c is TextClip => c.type === "text" && !!c.caption).map((c) => c.style.font))];
  const caps = { captions: [{ start: 0, end: 2, text: "One line." }] };

  it("are set in the brand's body font, and stay in it through a look that names no face", () => {
    let p = runCommand(createProject(), "set_brand", { heading_font: "Anton", body_font: "Inter Tight" });
    p = runCommand(p, "add_captions", caps);
    expect(fonts(p)).toEqual(["Inter Tight"]);
    expect(fonts(runCommand(p, "set_caption_look", { look: "boxed" }))).toEqual(["Inter Tight"]);
    // A look with a face of its own keeps it; a style given wins over both.
    expect(fonts(runCommand(p, "set_caption_look", { look: "yellow" }))).toEqual(["Arial Black"]);
    expect(fonts(runCommand(p, "add_captions", { ...caps, replace: true, style: { font: "Georgia" } }))).toEqual(["Georgia"]);
  });

  it("keep the default face where no brand is set", () => {
    expect(fonts(runCommand(createProject(), "add_captions", caps))).toEqual(["Inter"]);
  });
});

describe("a font this computer cannot draw", () => {
  it("is a warning that names its titles and how to bring it in", () => {
    let p = runCommand(createProject(), "add_color_clip", { color: "#203040", start: 0, duration: 6 });
    p = runCommand(p, "add_text", { text: "Headline", start: 0, duration: 3, style: { font: "Anton", stroke: { color: "#000000", width: 6 } } });
    p = runCommand(p, "add_text", { text: "Body", start: 3, duration: 3, style: { font: "Inter", stroke: { color: "#000000", width: 6 } } });
    const found = checkProject(p, "any", { fontsMissing: ["Anton", "Nobody Uses This"] }).findings.filter((f) => f.rule === "font_missing");
    expect(found).toHaveLength(1);
    expect(found[0].message).toBe('The font "Anton" is not on this computer: its title draws in the fallback face');
    expect(found[0].fix).toMatch(/import_media the font's file/);
    expect(checkProject(p, "any").findings.filter((f) => f.rule === "font_missing")).toEqual([]);
  });
});

describe("checking a zoom on a recording", () => {
  const whole = { x: 0, y: 0, w: 1, h: 1 };
  const detail = { x: 0.3, y: 0.3, w: 0.4, h: 0.4 };

  it("reports the tightest move, even when the zoom ends wide again", () => {
    const { p, clip } = shot();
    const report: CommandReport = {};
    const zoom = runCommand(p, "frame_region", { clip_id: clip, moves: [
      { at: 0, region: whole }, { at: 3.5, region: detail }, { at: 6, region: whole },
    ] }, report);
    expect(report.notes).toHaveLength(1);
    expect(report.notes![0]).toContain("2.5x at 3.5 s");
    const hits = rules(zoom, "source_upscaled");
    expect(hits).toMatchObject([{ clip_id: clip, at: 3.5, level: "tip" }]);
    expect(personFindings(zoom, hits)).toMatchObject([{ clipId: clip, at: 3.5, tab: "video" }]);
    expect(checkProject(zoom).findings.some(f => f.rule === "source_upscaled")).toBe(false);
    expect(versionReview(zoom, zoom, undefined, { width: 1280, height: 720 }).upscaling).toBeUndefined();
    expect(versionReview(zoom, zoom).upscaling).toMatchObject([{ factor: 2.5, master_at: 3.5 }]);
  });

  it("uses source pixels, accounting for the fit and the output resolution", () => {
    const { p, clip } = shot();
    const large = { ...p, assets: [{ ...recording, width: 3840, height: 2160 }] };
    const report: CommandReport = {};
    const zoom = runCommand(large, "frame_region", { clip_id: clip, region: detail }, report);
    expect(report.notes).toBeUndefined();
    expect(rules(zoom, "source_upscaled")).toEqual([]);
    const half = runCommand(p, "frame_region", { clip_id: clip, region: { ...whole, w: 0.5, h: 0.5 } });
    expect(rules(half, "source_upscaled")).toEqual([]);
    const small = { ...p, assets: [{ ...recording, width: 1280, height: 720 }] };
    const tall = versionProject(small, { ratio: "9:16" });
    expect(versionReview(small, tall).upscaling).toMatchObject([{ clip_id: clip, factor: 2.67 }]);
    expect(versionReview(small, versionProject(small, { ratio: "9:16", fit: "fit" })).upscaling).toBeUndefined();
  });

  it("skips a hidden shot and a tight zoom covered by a card", () => {
    const { p, clip } = shot();
    const zoom = runCommand(p, "frame_region", { clip_id: clip, moves: [
      { at: 0, region: whole }, { at: 3, region: detail }, { at: 4, region: whole },
    ] });
    const hidden = runCommand(zoom, "set_clip_enabled", { clip_ids: [clip], enabled: false });
    expect(rules(hidden, "source_upscaled")).toEqual([]);
    const covered = runCommand(zoom, "add_color_clip", { start: 1, duration: 4, color: "#000000" });
    expect(rules(covered, "source_upscaled")).toEqual([]);
  });
});

it("offers a portrait-only override when a moving ring glides under the new caption position", () => {
  const { p, clip, caption } = shot();
  const master = runCommand(p, "add_callout", {
    clip_id: clip, at: 1.2, duration: 2.6,
    region: { x: 0.44, y: 0.62, w: 0.12, h: 0.12 },
    to: [{ at: 3.2, region: { x: 0.44, y: 0.49, w: 0.12, h: 0.12 } }],
  });
  const spec = { ratio: "9:16" } as const;
  const hits = versionReview(master, versionProject(master, spec)).text_overlaps!;
  expect(hits).toMatchObject([{ rule: "text_over_callout", override: { clip_id: caption }, master_at: 3.2 }]);
  expect(hits[0].fix).not.toMatch(/set_caption_look|set_param/);
  const fixed = versionProject(master, { ...spec, overrides: [hits[0].override!] });
  expect(versionReview(master, fixed).text_overlaps).toBeUndefined();
  expect(versionReview(master, versionProject(master, { ...spec, textless: true })).text_overlaps).toBeUndefined();
  expect(versionReview(master, master).text_overlaps).toBeUndefined();
});
