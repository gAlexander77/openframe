import { beforeAll, describe, expect, it, vi } from "vitest";
import { EDIT_STYLES } from "../lib/editStyles";
import type { HeadBox } from "../lib/heads";
import { createProject } from "../lib/project/defaults";
import type { TextClip } from "../lib/project/types";
import { setTextMeasure } from "../lib/render/size";
import { runCommand } from "../lib/commands";
import { checkProject } from "../lib/designCheck";
import { applyEditStyle, captionsLow, openWith, pass, passRunning, titled } from "./autoEdit";
import { generateCaptions } from "./captions";
import { store } from "./store";
import { toast } from "./toast";

vi.mock("./toast", async (real) => ({ ...(await real<typeof import("./toast")>()), toast: vi.fn(() => 0) }));

describe("a pass owns the timeline until it ends", () => {
  const text = (label: string) => store.edit(label, (p) => runCommand(p, "add_text", { text: label, start: 0, duration: 1 }));
  const words = () => store.get().project.tracks.flatMap((t) => t.clips).flatMap((c) => (c.type === "text" ? [c.text] : []));
  const open = () => { store.load(createProject()); text("mine"); };

  it("is one undo step, which undo waits for", async () => {
    open();
    await pass("Styling", async () => {
      text("one");
      store.undo();
      store.endRun(); // a color input going away
      await Promise.resolve();
      text("two");
      expect(passRunning()).toBe("Styling");
    });
    expect(words().sort()).toEqual(["mine", "one", "two"]);
    store.undo();
    expect(words()).toEqual(["mine"]);
    store.redo();
    expect(words()).toHaveLength(3);
  });

  it("leaves nothing behind when it fails or is canceled", async () => {
    open();
    await expect(pass("Styling", async () => { text("one"); throw new Error("no"); })).rejects.toThrow("no");
    expect(words()).toEqual(["mine"]);
    expect(store.history()).toEqual({ undo: ["mine"], redo: [] });
    expect(passRunning()).toBeUndefined();
  });

  it("refuses a second one before that opens a project over the first", async () => {
    open();
    const id = store.document().id;
    await pass("Styling", async () => {
      await expect(openWith("Another", [])).rejects.toThrow("still at work");
      await expect(pass("Again", async () => 1)).rejects.toThrow("still at work");
      expect(store.document().id).toBe(id);
    });
  });

  it("says a locked track before it starts, with nothing changed", async () => {
    open();
    store.edit("color", (p) => runCommand(p, "add_color_clip", { color: "#123456", start: 0, duration: 3 }));
    store.edit("lock", (p) => ({ ...p, tracks: p.tracks.map((t) => (t.main ? { ...t, locked: true } : t)) }));
    const before = store.document();
    await expect(applyEditStyle({ style: "clean" })).rejects.toThrow("is locked");
    expect(store.document()).toBe(before);
  });
});

it("captions to be replaced on a locked track are refused before anything is listened to", async () => {
  store.load(createProject());
  store.edit("captions", (p) => runCommand(p, "add_captions", { captions: [{ start: 0, end: 1, text: "Hi" }] }));
  store.edit("lock", (p) => ({ ...p, tracks: p.tracks.map((t) => (t.clips.length ? { ...t, locked: true } : t)) }));
  const before = store.document();
  await generateCaptions({ model: "none", language: null, replace: true });
  expect(vi.mocked(toast).mock.lastCall).toEqual([expect.stringContaining("is locked. Unlock it"), "error"]);
  expect(store.document()).toBe(before);
});

describe("where a style's title goes", () => {
  // Two lines of letters, half the frame wide.
  beforeAll(() => setTextMeasure((c, w, h) => ({ width: 0.5 * w, height: ((c.style.size * h) / 1080) * c.style.lineHeight * 2 })));
  const p = createProject({ width: 1080, height: 1920 });
  const place = (head?: HeadBox) => {
    const r = titled(p, "Global warming vs climate change", 0, 90, EDIT_STYLES.boldPunch, head);
    const c = r.project.tracks.flatMap((t) => t.clips).find((x) => x.id === r.id) as TextClip;
    return { y: 0.5 + c.transform.y, tight: r.tight };
  };

  it("captions go as low as the phone apps leave room for, and the check agrees", () => {
    for (const size of [60, 104]) {
      const made = runCommand(p, "add_captions", { captions: [{ start: 0, end: 1, text: "Hi" }, { start: 1, end: 3, text: "Whole globe over" }], look: "boldPunch", style: { size } });
      const low = captionsLow(made), at = (q: typeof p) => q.tracks.flatMap((t) => t.clips).map((c) => (c as TextClip).transform.y);
      expect(new Set(at(low)).size).toBe(1);
      expect(at(low)[0]).toBeGreaterThanOrEqual(at(made)[0]);
      if (size === 60) expect(at(low)[0]).toBeGreaterThan(at(made)[0]);
      const { findings } = checkProject(low, "social_short");
      expect(findings.filter((f) => f.rule === "text_under_app_buttons" && at(low)[0] > at(made)[0])).toEqual([]);
    }
    // A wide canvas keeps them where they are unless a head is behind them.
    const wide = runCommand(createProject(), "add_captions", { captions: [{ start: 0, end: 1, text: "Hi" }] });
    expect(captionsLow(wide)).toBe(wide);
  });

  it("takes the band over the speaker", () => {
    const { y, tight } = place({ left: 0.3, right: 0.7, top: 0.4, bottom: 0.6 });
    expect(y).toBeLessThan(0.32);
    expect(tight).toBe(false);
  });

  it("stays in that band on a close-up, whose head is measured only down to the eyes", () => {
    const { y, tight } = place({ left: 0.05, right: 0.95, top: 0.03, bottom: 0.35 });
    expect(y).toBeLessThan(0.3);
    expect(tight).toBe(true);
  });

  it("goes under the chin of a face that was found and fills the band, clear of every other face", () => {
    const face = { left: 0.2, right: 0.8, top: 0.1, bottom: 0.4 }, other = { left: 0.1, right: 0.4, top: 0.41, bottom: 0.5 };
    const { y, tight } = place({ ...face, faces: [face] });
    expect(y).toBeGreaterThan(0.4);
    expect(tight).toBe(false);
    expect(place({ ...face, faces: [face, other] }).y).toBeGreaterThan(0.5);
    // No room clear of both: over the smaller one, never the speaker.
    const crowded = place({ ...face, faces: [face, { ...other, bottom: 0.95 }] });
    expect(crowded.y).toBeGreaterThan(0.4);
    expect(crowded.tight).toBe(false);
  });

  it("goes under a small head that is in the band", () => {
    expect(place({ left: 0.4, right: 0.6, top: 0.16, bottom: 0.3 }).y).toBeGreaterThan(0.3);
  });
});
