import { describe, expect, it } from "vitest";
import { applyLayout, coverCell, LAYOUTS, layoutCells } from "./layouts";
import { createColorClip, createProject, createTrack } from "./project/defaults";
import type { VisualClip } from "./project/types";
import { layerAt } from "./render/plan";
import { fittedSize } from "./render/size";

describe("layout cells", () => {
  for (const [width, height] of [[1920, 1080], [1080, 1920], [1080, 1080], [1080, 1350]]) {
    for (const layout of LAYOUTS) it(`${layout} at ${width}x${height}`, () => {
      for (const count of layout === "triptych" ? [3] : [2, 3, 4]) {
        const cells = layoutCells(layout, count, width, height);
        expect(cells).toHaveLength(count);
        cells.forEach((c, i) => {
          expect(c.x).toBeGreaterThanOrEqual(0); expect(c.y).toBeGreaterThanOrEqual(0);
          expect(c.x + c.w).toBeLessThanOrEqual(width + 0.001); expect(c.y + c.h).toBeLessThanOrEqual(height + 0.001);
          if (layout.startsWith("pip-") && i === 0) expect(c).toEqual({ x: 0, y: 0, w: width, h: height });
          const fit = coverCell({ w: 1600, h: 900 }, c, width, height);
          expect(1600 * fit.scale * (1 - fit.crop.left - fit.crop.right)).toBeCloseTo(c.w);
          expect(900 * fit.scale * (1 - fit.crop.top - fit.crop.bottom)).toBeCloseTo(c.h);
          for (const other of cells.slice(i + 1)) if (!(layout.startsWith("pip-") && i === 0)) expect(c.x + c.w <= other.x + 0.001 || other.x + other.w <= c.x + 0.001 || c.y + c.h <= other.y + 0.001 || other.y + other.h <= c.y + 0.001).toBe(true);
        });
      }
    });
  }
  it("rejects impossible gutters and nonoverlapping clips", () => {
    expect(() => layoutCells("triptych", 2, 1920, 1080)).toThrow();
    expect(() => layoutCells("grid-2x2", 4, 100, 100, 1, 1)).toThrow();
    const p = createProject(); const a = createColorClip("red", 0, 30), b = createColorClip("blue", 30, 30);
    p.tracks = [{ ...createTrack("video", "A"), clips: [a, b] }];
    expect(() => applyLayout(p, [a.id, b.id], "split-vertical")).toThrow(/overlap/);
  });
  it("leaves a main-track clip in place: no gap, no ripple", () => {
    const p = createProject(); const a = createColorClip("red", 0, 60), b = createColorClip("blue", 0, 60), after = createColorClip("green", 60, 30);
    p.tracks = [{ ...createTrack("video", "Card"), clips: [b] }, { ...createTrack("video", "Main"), main: true, clips: [a, after] }];
    const q = applyLayout(p, [a.id, b.id], "pip-top-right");
    const main = q.tracks.find(t => t.main)!;
    expect(main.clips.map(c => [c.id, c.start])).toEqual([[a.id, 0], [after.id, 60]]);
    const cardTrack = q.tracks.findIndex(t => t.clips.some(c => c.id === b.id));
    expect(cardTrack).toBeLessThan(q.tracks.indexOf(main));
    expect(() => applyLayout(p, [b.id, a.id], "pip-top-right")).toThrow(/main-track clip stays underneath/);
    const split = applyLayout(p, [b.id, a.id], "split-vertical");
    expect(split.tracks.find(t => t.main)!.clips.map(c => c.id)).toEqual([a.id, after.id]);
  });
  it("shows the same point of a flipped picture, in the same cell", () => {
    const cell = { x: 0, y: 960, w: 1080, h: 960 }, source = { w: 1080, h: 607.5 };
    const f = coverCell(source, cell, 1080, 1920, { x: 0.25, y: 0.3, zoom: 1.5 }, { flipX: true, flipY: true });
    // What is left of the crop lies on the other side of the middle.
    const left = (0.5 - f.crop.left - (1 - f.crop.left - f.crop.right) / 2) * source.w * f.scale, up = (0.5 - f.crop.top - (1 - f.crop.top - f.crop.bottom) / 2) * source.h * f.scale;
    expect((0.5 + f.x) * 1080 + left).toBeCloseTo(540);
    expect((0.5 + f.y) * 1920 + up).toBeCloseTo(1440);
    expect(f.crop).toEqual(coverCell(source, cell, 1080, 1920, { x: 0.25, y: 0.3, zoom: 1.5 }).crop);
  });
  it("cuts a path that runs past the clip where it has got to by then", () => {
    const p = createProject(), a = createColorClip("red", 30, 60), b = createColorClip("blue", 30, 60);
    p.tracks = [a, b].map(c => ({ ...createTrack("video", "Picture"), clips: [c] }));
    const x = (...at: [number, number][]) => {
      const q = applyLayout(p, [a.id, b.id], "split-vertical", { focus: at.map(([t, x]) => ({ clip_id: a.id, x, y: 0.5, at: t })) });
      const c = q.tracks.flatMap(t => t.clips).find(c => c.id === a.id) as VisualClip;
      return c.keyframes?.["mask.x"]?.map(k => [k.f, +k.v.toFixed(3)]);
    };
    // The clip plays from 1 s to 3 s (30 fps): halfway from 0 to 2 s is where it starts.
    expect(x([0, 0.3], [2, 0.7])).toEqual([[0, 0], [30, 0.2]]);
    expect(x([1, 0.3], [2, 0.3], [2.5, 0.7], [5, 0.7])).toEqual([[0, -0.2], [30, -0.2], [45, 0.2], [59, 0.2]]);
    // All of it before the clip: the cell stands where the path ended.
    expect(x([0, 0.3], [0.5, 0.7])).toBeUndefined();
    expect(() => applyLayout(p, [a.id, b.id], "split-vertical", { focus: [{ clip_id: a.id, x: 0.3, y: 0.5 }, { clip_id: a.id, x: 0.7, y: 0.5 }] })).toThrow(/without at/);
  });
  it("centers a cell on the point asked for, and follows it, never past the picture's edge", () => {
    const cell = { x: 0, y: 960, w: 1080, h: 960 }, source = { w: 1080, h: 607.5 };
    // What the cell shows: its window over the picture, and where that lands.
    const seen = (f: ReturnType<typeof coverCell>) => ({ x: (f.crop.left + 1 - f.crop.right) / 2, w: 1 - f.crop.left - f.crop.right, at: (0.5 + f.x) * 1080 + ((f.crop.left + 1 - f.crop.right) / 2 - 0.5) * source.w * f.scale });
    const near = seen(coverCell(source, cell, 1080, 1920, { x: 0.45, y: 0.5 }));
    expect(near.x).toBeCloseTo(0.45);
    expect(near.at).toBeCloseTo(540);
    const edge = seen(coverCell(source, cell, 1080, 1920, { x: 0.02, y: 0.5, zoom: 1.5 }));
    expect(edge.x).toBeCloseTo(edge.w / 2);
    expect(edge.at).toBeCloseTo(540);
    const p = createProject(); const a = createColorClip("red", 0, 60), b = createColorClip("blue", 0, 60);
    p.tracks = [a, b].map(c => ({ ...createTrack("video", "Picture"), clips: [c] }));
    const q = applyLayout(p, [a.id, b.id], "split-vertical", { focus: [{ clip_id: a.id, x: 0.3, y: 0.5 }, { clip_id: a.id, x: 0.6, y: 0.5, at: 1 }] });
    const followed = q.tracks.flatMap(t => t.clips).find(c => c.id === a.id)! as VisualClip;
    // As drawn: the window the mask leaves stays on the cell all the way.
    const window = (f: number) => {
      const l = layerAt(q, followed, f)!, size = fittedSize(q, followed);
      return { on: l.x * q.width + l.mask!.x * size.w * l.scale, wide: l.mask!.width * size.w * l.scale, point: 0.5 + l.mask!.x };
    };
    const [was, half, now] = [0, 15, 30].map(window);
    expect(was.point).toBeCloseTo(0.3);
    expect(half.point).toBeCloseTo(0.45);
    expect(now.point).toBeCloseTo(0.6);
    expect(half.on).toBeCloseTo(was.on);
    expect(now.on).toBeCloseTo(was.on);
    expect(now.wide).toBeCloseTo(was.wide);
    // Solid up to the cell's own edge: the mask's soft edge lies outside it.
    const cellWide = layoutCells("split-vertical", 2, q.width, q.height)[0].w, soft = 0.002 * fittedSize(q, followed).w * layerAt(q, followed, 0)!.scale;
    expect(was.wide).toBeCloseTo(cellWide + soft);
    expect(followed.crop).toMatchObject({ left: 0, right: 0 });
    expect(() => applyLayout(p, [a.id, b.id], "split-vertical", { animate: "slide", focus: [{ clip_id: a.id, x: 0.3, y: 0.5 }] })).toThrow(/animate none/);
    expect(() => applyLayout(p, [a.id, b.id], "split-vertical", { focus: [{ clip_id: "nope", x: 0.3, y: 0.5 }] })).toThrow(/not in clip_ids/);
  });
  it("adds editable borders and entrance keys atomically", () => {
    const p = createProject(); const a = createColorClip("red", 0, 30), b = createColorClip("blue", 0, 30);
    p.tracks = [a, b].map(c => ({ ...createTrack("video", "Picture"), clips: [c] }));
    const q = applyLayout(p, [a.id, b.id], "pip-top-left", { radius: 0.2, border: { width: 2, color: "white" }, animate: "scale" });
    const clips = q.tracks.flatMap(t => t.clips);
    expect(clips).toHaveLength(3);
    expect(clips.find(c => c.id === b.id)?.keyframes?.["transform.scale"]).toHaveLength(2);
    expect(clips[0].group).toBe(clips.find(c => c.id === b.id)?.group);
    expect(p.tracks.flatMap(t => t.clips)).toHaveLength(2);
  });
});

describe("fit and stacking", () => {
  const recording = (p: ReturnType<typeof createProject>) => ({ ...p, assets: [{ id: "rec", kind: "video" as const, name: "rec.mp4", src: "rec.mp4", duration: 10, width: 1920, height: 1080, fps: 30, hasVideo: true, hasAudio: false }] });
  const media = (start: number) => ({ ...createColorClip("x", start, 60), type: "video" as const, assetId: "rec", in: 0, speed: 1, volume: 1, muted: false, fadeIn: 0, fadeOut: 0 }) as never;

  it("contains a screen recording in its cell: the whole picture, centered, over an optional background", () => {
    const p = recording(createProject());
    const a = media(0), b = media(0);
    p.tracks = [{ ...createTrack("video", "B"), clips: [b] }, { ...createTrack("video", "A"), clips: [a] }];
    const q = applyLayout(p, [(a as { id: string }).id, (b as { id: string }).id], "split-vertical", { fit: "contain", background: "#202020", radius: 0.1 });
    const all = q.tracks.flatMap(t => t.clips);
    const cells = layoutCells("split-vertical", 2, 1920, 1080);
    for (const [id, cell] of [[(a as { id: string }).id, cells[0]], [(b as { id: string }).id, cells[1]]] as const) {
      const c = all.find(x => x.id === id) as unknown as { crop: object; transform: { scale: number; x: number; y: number }; group: string };
      expect(c.crop).toEqual({ left: 0, right: 0, top: 0, bottom: 0 });
      // A 16:9 picture in a tall cell: as wide as the cell, centered in it.
      expect(1920 * c.transform.scale).toBeCloseTo(cell.w, 3);
      expect(c.transform.x).toBeCloseTo((cell.x + cell.w / 2) / 1920 - 0.5, 5);
      const bg = all.find(x => x.name === "Layout background" && x.group === c.group) as unknown as { shape: { width: number; height: number; fill: boolean }; transform: { x: number } };
      expect(bg.shape).toMatchObject({ width: cell.w / 1920, height: cell.h / 1080, fill: true });
      // The background under its picture.
      const row = (x: string) => q.tracks.findIndex(t => t.clips.some(k => k.id === x));
      expect(row((bg as unknown as { id: string }).id)).toBeGreaterThan(row(id));
    }
    // Cover is still the default.
    const cover = applyLayout(p, [(a as { id: string }).id, (b as { id: string }).id], "split-vertical");
    expect((cover.tracks.flatMap(t => t.clips).find(x => x.id === (a as { id: string }).id) as unknown as { crop: { left: number } }).crop.left).toBeGreaterThan(0);
  });

  it("puts the Layout tracks just above the highest chosen clip, under titles already above it", () => {
    const p = createProject();
    const a = createColorClip("red", 0, 60), b = createColorClip("blue", 0, 60), label = { ...createColorClip("white", 0, 60), name: "Label" };
    p.tracks = [{ ...createTrack("video", "Labels"), clips: [label] }, { ...createTrack("video", "B"), clips: [b] }, { ...createTrack("video", "A"), clips: [a] }, ...p.tracks];
    const q = applyLayout(p, [a.id, b.id], "split-vertical");
    const row = (id: string) => q.tracks.findIndex(t => t.clips.some(c => c.id === id));
    expect(row(label.id)).toBe(0);
    expect(row(a.id)).toBeGreaterThan(0);
    expect(row(b.id)).toBeGreaterThan(0);
    // The tracks the clips left empty are gone; the Layout ones replace them.
    expect(q.tracks.map(t => t.name)).toEqual(["Labels", "Layout", "Layout", ...p.tracks.slice(3).map(t => t.name)]);
  });
});
