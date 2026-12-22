import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { titleZone } from "./align";
import { commandSounds, runCommand } from "./commands";
import { checkProject } from "./designCheck";
import { elementPreview, ELEMENT_CARDS } from "./elementCards";
import { addBeforeAfter, addChat, addNameCard, addRankedList, addSocialCard, CARD_KINDS, type Made } from "./elements";
import { clipForAsset, createProject, createTrack } from "./project/defaults";
import type { Asset, ColorClip, Project, TextClip, VideoClip, VisualClip } from "./project/types";
import { setTextMeasure } from "./render/size";
import { lookReach } from "./textLook";
import { boxOf, versionProject } from "./versions";

// The engine's measure, near enough: 0.55 em a character, wrapped between
// words, a run's scale on its own letters.
const measure: Parameters<typeof setTextMeasure>[0] = (c, w, h) => {
  const size = (c.style.size * h) / 1080, max = c.style.maxWidth * w;
  const lines: string[] = [];
  let widest = 0, at = 0, tall = 0;
  const em = (i: number) => size * 0.55 * (c.style.runs?.find((r) => i >= r.start && i < r.end)?.scale ?? 1);
  for (const para of c.text.split("\n")) {
    let line = "", wide = 0, first = at;
    for (const word of para.split(" ")) {
      const ww = [...word].length * em(at), space = line ? em(at) : 0;
      if (line && wide + space + ww > max) {
        lines.push(line);
        tall += (em(first) / 0.55) * c.style.lineHeight;
        line = word;
        wide = ww;
        first = at;
      } else {
        line = line ? `${line} ${word}` : word;
        wide += space + ww;
      }
      widest = Math.max(widest, wide);
      at += word.length + 1;
    }
    lines.push(line);
    tall += (em(first) / 0.55) * c.style.lineHeight;
  }
  const pad = Math.ceil(lookReach(c.style, h / 1080).total + 2);
  return { width: widest + 2 * pad, height: tall + 2 * pad, layout: { pad, lines } };
};
beforeAll(() => setTextMeasure(measure));
afterAll(() => setTextMeasure((c, w, h) => ({ width: c.style.maxWidth * w, height: ((c.style.size * h) / 1080) * c.style.lineHeight * c.text.split("\n").length })));

const asset = (id: string, kind: "video" | "image"): Asset => ({ id, kind, name: `${id}.x`, src: id, duration: kind === "video" ? 20 : 0, width: 1920, height: 1080, hasVideo: true, hasAudio: false });
const SHAPES = [[1080, 1920], [1920, 1080], [1080, 1080]] as const;
function film(width: number, height: number, clip: Partial<VideoClip> = {}): Project {
  const p = { ...createProject({ width, height, fps: { num: 30, den: 1 } }), assets: [asset("shot", "video"), asset("still", "image")] };
  const c = { ...(clipForAsset(p.assets[0], 0, p.fps) as VideoClip), id: "c_shot", ...clip };
  return { ...p, tracks: [{ ...createTrack("video", "Main", true), clips: [c] }] };
}
const clipsOf = (p: Project) => p.tracks.flatMap((t) => t.clips);
const made = (r: Made) => clipsOf(r.project).filter((c): c is VisualClip => r.clipIds.includes(c.id) && c.type !== "audio");
const texts = (r: Made) => made(r).filter((c): c is TextClip => c.type === "text");

const LONG = "Rindfleischetikettierungsüberwachungsaufgabe is my whole job 😭🔥 please make a tutorial";
const ELEMENTS: Record<string, (p: Project) => Made> = {
  ...Object.fromEntries(CARD_KINDS.map((kind) => [kind, (p: Project) => addSocialCard(p, { kind, name: "Alexandria Featherstonehaugh-Montgomery", handle: "@alexandria.makes.things.daily", text: LONG, likes: "1.2K", time: "2h", start: 30 })])),
  chat: (p) => addChat(p, { name: "Sam", start: 0, messages: [{ from: "them", text: "Is it done?" }, { from: "me", text: "Almost" }, { from: "me", text: "Rendering the last version right now, five minutes" }, { from: "them", text: "You said that an hour ago 😂" }, { from: "me", text: "https://example.com/a-very-long-link-to-the-final-cut" }, { from: "them", text: "Finally" }] }),
  ranked: (p) => addRankedList(p, { title: "Best ramen in town", start: 0, items: ["Kojima", "Ten Ten, by the old station", "Moto 🍜"].map((text) => ({ text })), order: "down", style: "ranked" }),
  ranked10: (p) => addRankedList(p, { title: "Ten habits that quietly changed how I work", start: 0, items: ["Sleep", "Walk first", "One list", "No phone", "Deep work before lunch every single day", "Say no", "Batch email", "Read", "Ship small", "Rest"].map((text) => ({ text })) }),
  name: (p) => addNameCard(p, { clipId: "c_shot", at: 60, name: "Alexandria Featherstonehaugh", role: "Vice president of fermentation", duration: 60 }),
  beforeAfter: (p) => addBeforeAfter(p, { before: "c_shot", after: "still", labels: ["Raw camera file", "Graded"] }),
};

describe("short-form elements", () => {
  for (const [w, h] of SHAPES)
    it.each(Object.keys(ELEMENTS))(`%s is one named group, readable and inside the safe area on ${w}x${h}`, (name) => {
      const p = film(w, h), r = ELEMENTS[name](p), z = titleZone(r.project);
      const parts = made(r);
      expect(new Set(parts.map((c) => c.group)).size).toBe(1);
      expect(new Set(parts.map((c) => c.name)).size).toBe(1);
      for (const c of parts.filter((x) => x.type === "text" || (x.type === "color" && x.shape))) {
        const b = boxOf(r.project, c, Math.min(12, c.duration - 1)), pad = 45; // the raster's room for an outline
        expect(b.left, name).toBeGreaterThan(z.left * w - pad);
        expect(b.right, name).toBeLessThan(w * (1 - z.right) + pad);
        expect(b.top, name).toBeGreaterThan(z.top * h - pad);
        expect(b.bottom, name).toBeLessThan(h * (1 - z.bottom) + pad);
      }
      expect(checkProject(r.project, "any").findings.filter((f) => f.level !== "tip" && /text|title/.test(f.rule)).map((f) => f.message)).toEqual([]);
    });

  it.each(Object.keys(ELEMENTS))("%s keeps its layout in every version", (name) => {
    const share = (q: Project) => clipsOf(q).filter((c): c is TextClip => c.type === "text").map((c) => (c.style.size * c.transform.scale * q.height) / 1080 / Math.min(q.width, q.height));
    const r = ELEMENTS[name](film(1080, 1920)), was = share(r.project);
    for (const ratio of ["16:9", "1:1", "4:5"] as const) {
      const q = versionProject(r.project, { ratio, fit: "fill" });
      // One scale for all of it, near its own size; 4:5 has half the height.
      const by = share(q).map((s, i) => s / was[i]);
      if (ratio !== "4:5") expect(Math.max(...by) - Math.min(...by), ratio).toBeLessThan(0.002);
      expect(Math.min(...by), ratio).toBeGreaterThan(ratio === "4:5" ? 0.7 : 0.9);
      expect(checkProject(q, "any").findings.filter((f) => f.level !== "tip" && (ratio === "4:5" ? /overlap|small/ : /overlap|safe|small/).test(f.rule)).map((f) => f.message), ratio).toEqual([]);
    }
  });

  it("a card stays long enough to read, and says what is wrong", () => {
    const p = film(1080, 1920);
    const [short, long] = ["Nice", LONG].map((text) => made(addSocialCard(p, { kind: "comment", text, start: 0 }))[0].duration);
    expect(short).toBe(81);
    expect(long).toBeGreaterThan(120);
    expect(() => runCommand(p, "add_social_card", { kind: "comment", text: " ", start: 0 })).toThrow("needs text");
    expect(() => runCommand(p, "add_social_card", { kind: "comment", text: "Hi", name: "Mo", avatar: "shot", start: 0 })).toThrow("not a picture");
  });

  it("a chat lands messages by reading time or on a given second, pushes them up and lets the first go", () => {
    const p = film(1080, 1920), r = ELEMENTS.chat(p);
    const bubbles = texts(r).filter((c) => c.text !== "•••" && c.text !== "Sam").sort((a, b) => a.start - b.start);
    expect(bubbles).toHaveLength(6);
    const gaps = bubbles.slice(1).map((c, i) => c.start - bubbles[i].start);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(24);
    expect(Math.max(...gaps)).toBeLessThanOrEqual(45);
    // Dots stand half a second before each of theirs.
    expect(texts(r).filter((c) => c.text === "•••").map((c) => c.start + c.duration).sort((a, b) => a - b)).toEqual(bubbles.filter((_, i) => [0, 3, 5].includes(i)).map((c) => c.start));
    const ys = bubbles[1].keyframes!["transform.y"].map((k) => k.v);
    expect([...ys].sort((a, b) => b - a)).toEqual(ys);
    expect(bubbles[0].start + bubbles[0].duration).toBeLessThan(bubbles[5].start + bubbles[5].duration);
    expect(r.cues.map((c) => c.name)).toEqual(["messageReceived", "messageSent", "messageSent", "messageReceived", "messageSent", "messageReceived"]);
    const at = made(addChat(p, { start: 0, typing: false, messages: [{ from: "me", text: "One", at: 15 }, { from: "them", text: "Two", at: 90 }] })).map((c) => c.start);
    expect(at.sort((a, b) => a - b)).toEqual([15, 90]);
    expect(() => addChat(p, { start: 0, messages: [{ from: "me", text: "One", at: 15 }, { from: "me", text: "Two", at: 16 }] })).toThrow("message 2");
  });

  it("a ranked list counts down with one bar at a time", () => {
    const r = ELEMENTS.ranked(film(1080, 1920));
    const item = (t: string) => texts(r).find((c) => c.text.replace(/\n/g, " ").startsWith(t))!;
    expect(item("Moto").start).toBeLessThan(item("Ten").start);
    expect(item("Ten").start).toBeLessThan(item("Kojima").start);
    const bars = made(r).filter((c): c is ColorClip => c.type === "color").sort((a, b) => a.start - b.start);
    expect(bars).toHaveLength(3);
    bars.slice(1).forEach((b, i) => expect(bars[i].start + bars[i].duration).toBe(b.start));
    // Row, number and words on one line.
    expect(bars[0].transform.y).toBeCloseTo(item("Moto").transform.y, 3);
    expect(() => addRankedList(film(1080, 1920), { start: 0, items: Array(11).fill({ text: "x" }) })).toThrow("1 to 10");
  });

  it("a name card holds the shot, and cuts the person out where there is a matte", () => {
    const plain = addNameCard(film(1080, 1920), { clipId: "c_shot", at: 60, name: "Ana Ruiz", duration: 60 });
    const main = plain.project.tracks.find((t) => t.main)!.clips as VideoClip[];
    expect(main).toHaveLength(3);
    expect(main[1]).toMatchObject({ start: 60, duration: 60, adjust: { saturation: -100 } });
    expect(main[2].start).toBe(120);
    expect(plain.notes.join()).toContain("remove_background");
    const cut = addNameCard(film(1080, 1920, { cutout: { matteId: "m", from: 0, to: 20, enabled: true } as unknown as VideoClip["cutout"] }), { clipId: "c_shot", at: 60, name: "Ana Ruiz", duration: 60 });
    const person = made(cut).filter((c): c is VideoClip => c.type === "video" && !!c.cutout?.enabled);
    expect(person).toHaveLength(1);
    expect(person[0].border).toMatchObject({ color: "#ffffff" });
    expect(cut.notes.join()).not.toContain("remove_background");
    expect(() => addNameCard(film(1080, 1920), { clipId: "c_shot", at: 9000, name: "Ana", duration: 60 })).toThrow("outside clip");
  });

  it("a version frames a held shot and a wipe as the shot under them", () => {
    const matte = { cutout: { matteId: "m", from: 0, to: 20, enabled: true } as unknown as VideoClip["cutout"] };
    for (const scale of [1, 3.1605]) {
      const p = film(1080, 1920, { ...matte, transform: { x: 0, y: 0, scale, rotation: 0 } as VideoClip["transform"] });
      for (const r of [ELEMENTS.name(p), addBeforeAfter(p, { before: "c_shot", after: "c_shot" })]) {
        const shots = clipsOf(versionProject(r.project, { ratio: "1:1", fit: "fill" })).filter((c): c is VideoClip => c.type === "video");
        expect(new Set(shots.map((c) => c.transform.scale)).size).toBe(1);
      }
    }
  });

  it("a wipe travels across and stops halfway, each way", () => {
    for (const [direction, path, from] of [["right", "mask.x", -0.53], ["left", "mask.x", 0.53], ["down", "mask.y", -0.53], ["up", "mask.y", 0.53]] as const) {
      const r = addBeforeAfter(film(1080, 1920), { before: "c_shot", after: "still", direction });
      expect(made(r).find((c) => c.mask)!.keyframes![path].map((k) => k.v)).toEqual([from, 0, 0, -from]);
    }
    expect(() => addBeforeAfter(film(1080, 1920), { before: "nope", after: "still" })).toThrow("neither");
    expect(() => addBeforeAfter(film(1080, 1920), { before: "c_shot", after: "still", start: 590, duration: 90 })).toThrow("inside the before clip");
  });

  it("the sounds a command needs are known before it runs", () => {
    expect(commandSounds("add_chat", { messages: [{ from: "me", text: "x" }] })).toEqual(["messageSent"]);
    expect(commandSounds("add_name_card", {})).toEqual(["shutter", "impact"]);
    expect(commandSounds("add_name_card", { sound: false })).toEqual([]);
  });

  it("every library card has a preview made of the element's own clips", () => {
    for (const id of Object.keys(ELEMENT_CARDS)) {
      const clips = elementPreview(id);
      expect(clips.length, id).toBeGreaterThan(0);
      expect(clips.every((c) => c.type === "text" || c.type === "color"), id).toBe(true);
    }
  });
});
