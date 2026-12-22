import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BUNDLED_FONTS } from "./catalog";
import { createProject, createTextClip } from "./project/defaults";
import type { HighlightStyle, TextClip } from "./project/types";
import { planFrame, planLayers } from "./render/plan";
import { highlightOf, pillAt, pillInk, popAt, spokenAt, type WordBox } from "./spoken";

const cap = (highlightStyle: HighlightStyle | undefined, wordTimes: number[], text = "one two three"): TextClip => ({ ...createTextClip(text, 0, 300, { highlight: "#ffd400", ...(highlightStyle ? { highlightStyle } : {}) }), caption: true, wordTimes });

describe("the spoken word's move", () => {
  it("leaves a plain color highlight as it was: the word and nothing more", () => {
    for (const how of [undefined, "color"] as const) expect(spokenAt(cap(how, [0, 20, 40]), 20, 30)).toEqual({ word: 1 });
    expect(highlightOf({ ...cap(undefined, []).style, highlight: undefined })).toBeUndefined();
  });

  it("takes a pop to its size in 4 frames at 30 fps, 3 at 24 and 8 at 60, then holds still", () => {
    for (const [fps, n] of [[30, 4], [24, 3], [60, 8]]) {
      const at = (r: number) => spokenAt(cap("pop", [0, 20, 40]), 20 + r, fps);
      expect(at(0)).toEqual({ word: 1, move: { t: +(1 / n).toFixed(3), from: 0 } });
      expect(at(n - 2)!.move!.t).toBeLessThan(1);
      expect(at(n - 1)).toEqual({ word: 1 });
      expect(at(n + 5)).toEqual({ word: 1 });
    }
  });

  it("starts the pill's glide two frames before the word is said", () => {
    const c = cap("pill", [0, 20, 40]);
    expect(spokenAt(c, 17, 30)).toEqual({ word: 0 });
    expect(spokenAt(c, 18, 30)).toEqual({ word: 1, move: { t: 0.2, from: 0 } });
    expect(spokenAt(c, 22, 30)).toEqual({ word: 1 });
  });

  it("finishes each move before the next word, and skips words stamped alike", () => {
    // Two frames a word: the second frame has arrived.
    const quick = cap("pop", [0, 2, 4]);
    expect(spokenAt(quick, 2, 30)).toEqual({ word: 1, move: { t: 0.5, from: 0 } });
    expect(spokenAt(quick, 3, 30)).toEqual({ word: 1 });
    expect(spokenAt(cap("pop", [0, 10, 10]), 10, 30)).toEqual({ word: 2, move: { t: 0.25, from: 0 } });
  });

  it("puts a pill behind a caption's only word, and pops or colors none (ADR-115)", () => {
    expect(spokenAt(cap("pill", [0], "one"), 10, 30)).toEqual({ word: 0 });
    for (const how of ["pop", "dim", undefined] as const) expect(spokenAt(cap(how, [0], "one"), 10, 30)).toBeUndefined();
  });

  it("reaches the picture's plan, so preview and export draw the same frame", () => {
    const p = createProject();
    p.tracks[0].clips = [cap("pill", [0, 20, 40])];
    const source = (f: number) => planLayers(planFrame(p, f))[0].source;
    expect(source(19)).toMatchObject({ kind: "text", word: 1, move: { t: 0.4, from: 0 } });
    expect(source(30)).not.toHaveProperty("move");
  });
});

const boxes = new Map<number, WordBox>([[0, { left: 0, right: 100, top: 0, bottom: 50, line: 0 }], [1, { left: 112, right: 512, top: 0, bottom: 50, line: 0 }], [2, { left: 0, right: 60, top: 60, bottom: 110, line: 1 }]]);

it("grows a popped word only into the gap beside it, and shrinks the one before", () => {
  // A long word next to another: seven tenths of the 12 px gap at each side.
  expect((popAt(boxes, 1, 1) - 1) * 400).toBeCloseTo(2 * 0.7 * 12);
  // Alone on its line it takes the whole 12%.
  expect(popAt(boxes, 2, 2)).toBeCloseTo(1.12);
  // On the way, what the two take together stays under the gap between them.
  for (const t of [0.125, 0.25, 0.5, 0.75]) expect(((popAt(boxes, 0, 1, { t, from: 0 }) - 1) * 100 + (popAt(boxes, 1, 1, { t, from: 0 }) - 1) * 400) / 2).toBeLessThan(12);
  expect(popAt(boxes, 0, 1, { t: 0.125, from: 0 })).toBeGreaterThan(1);
  expect(popAt(boxes, 0, 1)).toBe(1);
});

it("glides the pill from the last word's box to this one's, and picks an ink that reads", () => {
  expect(pillAt(boxes, 10, 1)).toEqual({ left: 102, right: 522, top: -5, bottom: 55 });
  expect(pillAt(boxes, 10, 1, { t: 0.5, from: 0 })).toEqual({ left: 46, right: 316, top: -5, bottom: 55 });
  expect(pillAt(boxes, 10, 9)).toBeUndefined();
  const s = cap("pill", []).style;
  expect([pillInk(s), pillInk({ ...s, highlight: "#2563eb" }), pillInk({ ...s, pill: { color: "#ff0000" } })]).toEqual(["#111111", "#ffffff", "#ff0000"]);
});

it("ships a file for every font the app calls its own", () => {
  const css = readFileSync("src/styles/fonts.css", "utf8");
  const faces = [...css.matchAll(/font-family: "([^"]+)"; src: url\("\/([^"]+)"\)/g)];
  expect([...new Set(faces.map((f) => f[1]))].sort()).toEqual([...BUNDLED_FONTS].sort());
  for (const [, , file] of faces) expect(existsSync(`public/${file}`), file).toBe(true);
  expect(existsSync("public/fonts/LICENSES.txt")).toBe(true);
});
