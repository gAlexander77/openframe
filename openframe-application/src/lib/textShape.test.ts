import { afterEach, describe, expect, it } from "vitest";
import { runCommand } from "./commands";
import { checkProject } from "./designCheck";
import { layoutAtoms } from "./kinetic";
import { createProject, normalizeProject } from "./project/defaults";
import type { Project, TextClip } from "./project/types";
import { setTextMeasure } from "./render/size";
import { versionProject } from "./versions";
import { arcOf, bentWidth, breakable, cleanBend, columnForm, columnRuns, neighbor, outline } from "./textShape";

const runs = (line: string, upright = false) => columnRuns(line, upright).map((r) => `${r.up ? "|" : "_"}${line.slice(r.start, r.end)}`);

describe("vertical text", () => {
  it("stands Japanese, Chinese and Korean up and lays Latin on its side, as text-orientation mixed", () => {
    expect(runs("東京TOKYO2026年、夏")).toEqual(["|東京", "_TOKYO2026", "|年、夏"]);
    expect(runs("「ラーメン」…")).toEqual(["|「ラーメン」", "_…"]);
    expect(runs("서울 2026")).toEqual(["|서울", "_ 2026"]);
    expect(runs("夏😀☝️go")).toEqual(["|夏😀☝️", "_go"]);
    expect(runs("東京TOKYO", true)).toEqual(["|東京TOKYO"]);
    expect(runs("")).toEqual([]);
  });

  it("keeps an apostrophe with its Latin word and a quote with its Chinese", () => {
    expect(runs("DON’T")).toEqual(["_DON’T"]);
    expect(runs("“你好”")).toEqual(["|“你好”"]);
  });

  it("breaks Japanese between letters, never before a closing mark or small kana nor after an opening one", () => {
    expect(breakable("「ちょっと」、待って！")).toEqual(["「ちょっ", "と」、", "待っ", "て！"]);
    expect(breakable("東京2026年")).toEqual(["東", "京", "2026", "年"]);
    // Words with spaces between them stay whole: Latin, and Korean.
    expect(breakable("title")).toEqual(["title"]);
    expect(breakable("안녕하세요")).toEqual(["안녕하세요"]);
    for (const text of ["「ちょっと」、待って！", "A東京B"]) expect(breakable(text).join("")).toBe(text);
  });

  it("counts a word broken over two lines once, so a word animation keeps its order", () => {
    const words = (joined: boolean[]) => layoutAtoms(["はじ", "まる よ"], "word", joined).atoms.map((a) => a.word);
    expect(words([false, false])).toEqual([0, 1, 2]);
    expect(words([false, true])).toEqual([0, 0, 1]);
  });

  it("finds the writing a mark belongs to", () => {
    // Where the font cannot be asked: Unicode's own forms, each pair in order.
    expect([..."「あ」（1）、。…—"].map((c) => columnForm(c).text).join("")).toBe("﹁あ﹂︵1︶︑︒︙︱");
    expect([columnForm("ー").as, columnForm("ッ").as, columnForm("ツ").as, columnForm("").text]).toEqual(["lie", "small", undefined, ""]);
    expect(neighbor("好，世", 1)).toBe("好");
    expect(neighbor("「ラ", 0)).toBe("ラ");
    expect(neighbor("ラーメン", 1)).toBe("ラ");
    expect([neighbor("好A", 1), neighbor("好2", 1), neighbor("好😀", 1), neighbor("A，", 1)]).toEqual(["", "", "", ""]);
  });
});

describe("curved text", () => {
  const line = { left: 100, width: 600, top: 50, base: 100 };

  it("lays a line along the arc: ends level, middle highest on an arch and lowest on a smile", () => {
    const up = arcOf(180, [line], 400, "center", 0).at, down = arcOf(-180, [line], 400, "center", 0).at;
    const [a, m, z] = [100, 400, 700].map((x) => up(x, 100, 0));
    expect(m).toMatchObject({ x: 400, turn: 0 });
    expect(m.y).toBeCloseTo(100, 9);
    expect(a.y).toBeCloseTo(z.y, 9);
    expect(a.turn).toBeCloseTo(-Math.PI / 2, 9);
    // Half a circle around: as wide as its diameter, as tall as its radius.
    expect(z.x - a.x).toBeCloseTo(1200 / Math.PI, 6);
    expect(a.y - m.y).toBeCloseTo(600 / Math.PI, 6);
    expect(down(100, 50, 0).y).toBeLessThan(down(400, 50, 0).y);
    expect(down(100, 50, 0).turn).toBeCloseTo(Math.PI / 2, 9);
  });

  it("leaves a space between the end and the start of a full circle", () => {
    const at = arcOf(360, [line], 400, "center", 30).at, a = at(100, 100, 0), z = at(700, 100, 0);
    expect(Math.hypot(z.x - a.x, z.y - a.y)).toBeCloseTo(30, 0);
  });

  it("keeps the lines apart and bends the longest one by the number asked", () => {
    const second = { left: 250, width: 300, top: 170, base: 220 };
    const arc = arcOf(90, [line, second], 400, "center", 0);
    expect(arc.longest).toBe(0);
    expect((arc.at(700, 100, 0).turn - arc.at(100, 100, 0).turn) * (180 / Math.PI)).toBeCloseTo(90, 6);
    for (const x of [300, 400, 500]) {
      const over = arc.at(x, 100, 0), c = { x: 400, y: arc.at(400, 100, 0).y + 600 / (Math.PI / 2) };
      expect(Math.hypot(over.x - c.x, over.y - c.y) - Math.hypot(arc.at(x, 220, 1).x - c.x, arc.at(x, 220, 1).y - c.y)).toBeCloseTo(120, 6);
    }
  });

  it("knows how wide a bent line is drawn", () => {
    expect(bentWidth(0)).toBe(1);
    expect(bentWidth(-180)).toBeCloseTo(2 / Math.PI, 9);
    expect(bentWidth(360)).toBeCloseTo(1 / Math.PI, 9);
  });

  it("rounds a box's corners within its sides", () => {
    const at = outline(10, 20, 100, 40, 500);
    expect([Math.min(...at.map((q) => q[0])), Math.max(...at.map((q) => q[0])), Math.min(...at.map((q) => q[1])), Math.max(...at.map((q) => q[1]))]).toEqual([10, 110, 20, 60]);
  });
});

describe("the style", () => {
  const title = (p: Project) => p.tracks.flatMap((t) => t.clips).find((c) => c.type === "text") as TextClip;
  const add = (style: Record<string, unknown>) => runCommand(createProject(), "add_text", { text: "東京の夏", start: 0, duration: 3, style });

  it("runs in columns or along an arc, one ending the other", () => {
    const p = add({ vertical: "mixed" }), id = title(p).id;
    expect(title(p).style.vertical).toBe("mixed");
    const bent = runCommand(p, "set_text", { clip_id: id, style: { bend: 90 } });
    expect(title(bent).style).toMatchObject({ bend: 90 });
    expect("vertical" in title(bent).style).toBe(false);
    const back = runCommand(bent, "set_text", { clip_id: id, style: { vertical: "upright" } });
    expect(title(back).style.vertical).toBe("upright");
    expect("bend" in title(back).style).toBe(false);
    expect("vertical" in title(runCommand(back, "set_text", { clip_id: id, style: { vertical: "none" } })).style).toBe(false);
    expect("bend" in title(runCommand(bent, "set_text", { clip_id: id, style: { bend: 0 } })).style).toBe(false);
    expect(() => add({ vertical: "mixed", bend: 90 })).toThrow(/not both/);
    expect(() => add({ bend: 500 })).toThrow();
    expect(() => add({ vertical: "sideways" })).toThrow();
  });

  it("keeps a vertical title's columns as long in a version of another shape", () => {
    const tall = runCommand(createProject(), "set_project", { width: 1080, height: 1920 });
    const wrap = (style: Record<string, unknown>) => title(versionProject(runCommand(tall, "add_text", { text: "東京の夏", start: 0, duration: 3, style }), { ratio: "16:9" })).style.maxWidth;
    // 0.4 of 1920 is 768 of the new 1080, not 0.4 of 1080 across 1920.
    expect(wrap({ vertical: "mixed", maxWidth: 0.4 })).toBeCloseTo(0.711, 3);
    expect(wrap({ maxWidth: 0.4 })).toBeCloseTo(0.225, 3);
  });

  it("opens an old project as it was and drops what a file may not say", () => {
    const p = add({}), t = title(p);
    const open = (style: Record<string, unknown>) => title(normalizeProject({ ...p, tracks: p.tracks.map((x) => ({ ...x, clips: x.clips.map((c) => (c.id === t.id ? { ...c, style: { ...t.style, ...style } } : c)) })) } as never)).style;
    expect(open({})).toEqual(t.style);
    expect(open({ vertical: "upright" })).toEqual({ ...t.style, vertical: "upright" });
    expect(open({ bend: 1e9 })).toEqual({ ...t.style, bend: 360 });
    expect(open({ vertical: "left", bend: "90" })).toEqual(t.style);
    expect(open({ vertical: "mixed", bend: 90 })).toEqual({ ...t.style, vertical: "mixed" });
    expect([cleanBend(NaN), cleanBend(0.2), cleanBend(-400)]).toEqual([undefined, undefined, -360]);
  });
});

// Two tight lines were reported as text over text: their line boxes cross,
// their letters do not (ADR-166).
describe("titles judged by their ink", () => {
  const measured = (c: TextClip, w: number, h: number) => ({ width: c.style.maxWidth * w, height: ((c.style.size * h) / 1080) * c.style.lineHeight });
  afterEach(() => setTextMeasure(measured));
  /** Letters that fill the middle 40% of their line's height and half its width. */
  const middle = () => {
    setTextMeasure((c, w, h) => ({ width: 400, height: measured(c, w, h).height }), (c, w, h) => {
      const width = 400, height = Math.round(measured(c, w, h).height), covered = new Uint8Array(width * height);
      const ink = { width, height, left: 100, right: 300, top: Math.round(height * 0.3), bottom: Math.round(height * 0.7), covered };
      for (let y = ink.top; y < ink.bottom; y++) covered.fill(1, y * width + ink.left, y * width + ink.right);
      return ink;
    });
  };
  const two = (apart: number, more: Record<string, unknown> = {}) => {
    const p = runCommand(createProject(), "add_text", { text: "Over", start: 0, duration: 3, y: 0, style: { size: 100, lineHeight: 1.2 } });
    return runCommand(p, "add_text", { text: "Under", start: 0, duration: 3, y: apart, style: { size: 100, lineHeight: 1.2 }, ...more });
  };
  const overlaps = (p: Project) => checkProject(p).findings.filter((f) => f.rule === "text_overlaps_text");

  it("passes tight lines whose letters stay apart, and names letters that touch", () => {
    // 120 px lines 70 px apart: their boxes share 50 px, their letters none.
    expect(overlaps(two(70 / 1080))).toHaveLength(1);
    middle();
    expect(overlaps(two(70 / 1080))).toEqual([]);
    const [hit] = overlaps(two(30 / 1080));
    expect(hit.message).toMatch(/their letters share 200 x 1[78] px/);
  });

  it("follows a title's turn, size and mirror", () => {
    middle();
    const turned = (rotation: number) => {
      const p = two(110 / 1080), under = p.tracks.flatMap((t) => t.clips).find((c) => c.type === "text" && c.text === "Under")!;
      return runCommand(p, "set_param", { clip_ids: [under.id], path: "transform.rotation", value: rotation });
    };
    expect(overlaps(turned(0))).toEqual([]);
    expect(overlaps(turned(180))).toEqual([]);
    // Turned a quarter, its 200 px of letters reach 100 px up and cross.
    expect(overlaps(turned(90))).toHaveLength(1);
  });

  it("holds a title to the safe area by its letters", () => {
    const unsafe = (p: Project) => checkProject(p).findings.filter((f) => f.rule === "text_outside_title_safe");
    const low = (y: number) => runCommand(createProject(), "add_text", { text: "Low", start: 0, duration: 3, y, style: { size: 100, lineHeight: 1.2 } });
    expect(unsafe(low(0.42))).toHaveLength(1);
    middle();
    expect(unsafe(low(0.42))).toEqual([]);
    expect(unsafe(low(0.44))).toHaveLength(1);
  });
});
