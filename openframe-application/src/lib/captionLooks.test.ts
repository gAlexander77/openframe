import { expect, it } from "vitest";
import { applyCaptionLook, CAPTION_LOOKS, captionMax, captionSized, lookStyle, lookWords } from "./captionLooks";
import { runCommand } from "./commands";
import { createProject, createTextClip } from "./project/defaults";

it("gives every caption the look's style and height, and leaves titles alone", () => {
  const p = createProject();
  const cap = { ...createTextClip("hello there", 0, 30, { stroke: { color: "#000000", width: 6 } }), caption: true, words: [0, 0.4] } as never;
  const title = createTextClip("Title", 30, 30);
  p.tracks[0].clips = [cap, title];
  const q = applyCaptionLook(p, "boxed");
  const [c, t] = q.tracks[0].clips as ReturnType<typeof createTextClip>[];
  expect(c.style.background).toEqual({ color: "#000000b3", padding: 14, radius: 10 });
  // The box replaces the outline the caption had.
  expect(c.style.stroke).toBeUndefined();
  expect(c.transform.y).toBe(CAPTION_LOOKS.boxed.y);
  expect(c.text).toBe("hello there");
  expect((c as unknown as { words: number[] }).words).toEqual([0, 0.4]);
  expect(t).toBe(title);
});

it("carries the spoken-word highlight in Word pop, and refuses unknown looks", () => {
  expect(lookStyle("pop").highlight).toBe("#2ee59d");
  expect("highlight" in lookStyle("classic")).toBe(false);
  expect(() => lookStyle("sparkly")).toThrow("No caption look");
});

it("sizes captions by the canvas's short side: as many pixels on 9:16 as on 16:9", () => {
  const tall = { width: 1080, height: 1920 };
  expect(captionSized(tall, { size: 64, stroke: { color: "#000", width: 6 } })).toEqual({ size: 36, stroke: { color: "#000", width: 3.38 } });
  expect(captionSized({ width: 1920, height: 1080 }, { size: 64 })).toEqual({ size: 64 });
  // add_captions' default and a look on a tall canvas; a size asked for stays.
  let p = runCommand(createProject({ width: 1080, height: 1920 }), "add_captions", { captions: [{ start: 0, end: 1, text: "Hello" }] });
  const cap = () => p.tracks.flatMap((t) => t.clips)[0] as ReturnType<typeof createTextClip>;
  expect(cap().style.size).toBe(36);
  p = applyCaptionLook(p, "yellow");
  expect(cap().style.size).toBeCloseTo(72 * (1080 / 1920), 1);
  p = runCommand(createProject({ width: 1080, height: 1920 }), "add_captions", { captions: [{ start: 0, end: 1, text: "Hello" }], style: { size: 80 } });
  expect(cap().style.size).toBe(80);
});

it("draws a look made for a phone at its size there, and no larger than Word pop on a wide frame (ADR-153)", () => {
  const tall = { width: 1080, height: 1920 }, wide = { width: 1920, height: 1080 };
  // 58.5 of 1080 is 104 pixels of 1920.
  expect(captionSized(tall, lookStyle("boldPunch")).size).toBe(58.5);
  expect(captionSized(wide, lookStyle("boldPunch"))).toMatchObject({ size: 72, stroke: { width: 7.62 } });
  expect(captionMax(wide)).toBe(72);
});

it("styles a look's keywords its own way unless told otherwise, and clears a highlight whole", () => {
  let p = runCommand(createProject(), "add_captions", { captions: [{ start: 0, end: 2, text: "this one matters" }], look: "serifAccent" });
  const style = () => (p.tracks.flatMap((t) => t.clips)[0] as ReturnType<typeof createTextClip>).style;
  expect(style()).toMatchObject({ font: "Inter", highlightStyle: "dim" });
  expect(style().stroke).toBeUndefined();
  p = runCommand(p, "highlight_words", { words: ["matters"] });
  expect(style().runs).toEqual([{ start: 9, end: 16, font: "Instrument Serif", italic: true, weight: 400, scale: 1.35, color: "#f2c14e" }]);
  p = runCommand(p, "highlight_words", { words: ["one"], font: "Anton", color: "#ff0000" });
  expect(style().runs![0]).toMatchObject({ start: 5, end: 8, font: "Anton", color: "#ff0000" });
  // A pill needs a color, so one is given; turning the highlight off turns the pill off.
  p = runCommand(p, "set_caption_look", { style: { highlightStyle: "pill" } });
  expect(style()).toMatchObject({ highlightStyle: "pill", highlight: "#ffd84d" });
  p = runCommand(p, "set_caption_look", { style: { highlight: "" } });
  expect(style().highlight ?? style().highlightStyle).toBeUndefined();
});

it("splits into the words a look is made for unless a count is asked", () => {
  expect([lookWords("quiet"), lookWords("quiet", 3), lookWords("stack"), lookWords("pill"), lookWords(undefined)]).toEqual([1, 3, 3, undefined, undefined]);
});
