import { afterAll, describe, expect, it } from "vitest";
import { VERTICAL_SAFE } from "./align";
import { createProject, createTextClip } from "./project/defaults";
import { setTextMeasure } from "./render/size";
import { shrinkToLines, titleSpot } from "./titleSpot";

const wide = { width: 1920, height: 1080 }, tall = { width: 1080, height: 1920 };

describe("titleSpot", () => {
  it("leaves a wide canvas's presets where they were drawn", () => {
    expect(titleSpot(wide, { size: 150 })).toMatchObject({ y: 0, style: { size: 150, maxWidth: 0.9 } });
    expect(titleSpot(wide, { size: 64 }, 0.32).y).toBe(0.32);
  });

  it("sizes a title by a tall canvas's width, in the upper third", () => {
    const { style, y } = titleSpot(tall, { size: 150, stroke: { color: "#000", width: 8 } });
    // The pixels it has on 1920 x 1080, not 1.78 times them.
    expect((style.size * tall.height) / 1080).toBeCloseTo(150, 1);
    expect(style.stroke!.width).toBe(4.5);
    expect(0.5 + y).toBeLessThan(1 / 3);
    expect(0.5 + y).toBeGreaterThan(VERTICAL_SAFE.top);
  });

  it("keeps a low preset above what the apps cover", () => {
    expect(0.5 + titleSpot(tall, { size: 64 }, 0.36).y).toBeLessThan(1 - VERTICAL_SAFE.bottom);
  });
});

describe("shrinkToLines", () => {
  // Letters half as wide as the type is high, broken every maxWidth.
  const measure: Parameters<typeof setTextMeasure>[0] = (c, w, h) => {
    const px = (c.style.size * h) / 1080, perLine = Math.floor((c.style.maxWidth * w) / (px / 2));
    const lines = c.text.split("\n").flatMap((l) => l.match(new RegExp(`.{1,${perLine}}`, "g")) ?? [""]);
    return { width: c.style.maxWidth * w, height: px * lines.length, layout: { pad: 0, lines } };
  };
  afterAll(() => setTextMeasure((c, w, h) => ({ width: c.style.maxWidth * w, height: ((c.style.size * h) / 1080) * c.style.lineHeight })));

  it("shrinks a title that wraps to its own lines, and leaves one that fits", () => {
    setTextMeasure(measure);
    const p = createProject(tall);
    const title = (text: string) => createTextClip(text, 0, 30, { size: 84, maxWidth: 0.62 });
    const long = shrinkToLines(p, title("Your title here"));
    expect(long.style.size).toBeLessThan(84);
    expect(measure(long, 1080, 1920).layout!.lines).toHaveLength(1);
    expect(shrinkToLines(p, title("Title")).style.size).toBe(84);
  });
});