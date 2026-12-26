import { describe, expect, it } from "vitest";
import { frameClips } from "./align";
import { autoFrame, cellFocus, cutAmong, cutSuspects, framedByHand, framingSignature, clipShots, lookFrames, type Shot } from "./autoFrame";
import { inSource } from "./follow";
import { paramAt } from "./keyframes";
import { clipForAsset, createProject } from "./project/defaults";
import { splitParts, updateClip } from "./project/ops";
import type { Asset, Project, VideoClip } from "./project/types";
import { punchMoments } from "./punchIn";
import { restLayer } from "./reframe";

const W = 128, H = 72, FPS = 30;
type Rgb = [number, number, number];
const SKIN: Rgb = [205, 150, 120], WALL: Rgb = [70, 90, 110];

/** A gray-blue wall with people on it: a face over a dark coat, `size` of
 * the picture's height, centered at each u. */
function wall(people: { u: number; size?: number }[], back = WALL, bars = 0): Uint8ClampedArray {
  const px = new Uint8ClampedArray(W * H * 4);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const u = (x + 0.5) / W, v = (y + 0.5) / H;
      let c: Rgb = [back[0] + ((x * 7 + y * 13) % 5), back[1], back[2]];
      for (const { u: at, size = 0.7 } of people) {
        const dx = ((u - at) * 16) / 9, top = 1 - size;
        if (Math.hypot(dx, v - top - size * 0.22) < size * 0.2) c = SKIN;
        else if (v > top + size * 0.42 && Math.abs(dx) < size * 0.3) c = [25, 25, 35];
      }
      if (v < bars || v > 1 - bars) c = [0, 0, 0];
      px.set([...c, 255], (y * W + x) * 4);
    }
  return px;
}

const asset: Asset = { id: "v", src: "v.mp4", name: "v", kind: "video", duration: 4, width: 1920, height: 1080, fps: FPS, hasAudio: false, hasVideo: true };
function tall(): { p: Project; c: VideoClip } {
  const p = { ...createProject(), width: 1080, height: 1920, assets: [asset] };
  const c = clipForAsset(asset, 0, p.fps) as VideoClip;
  p.tracks = [{ ...p.tracks[0], main: true, clips: [c] }];
  return { p, c };
}
/** Four looks a second at a shot of `duration` frames. */
function look(duration: number, at: (rel: number) => Uint8ClampedArray, cuts: number[] = []): Promise<Shot[]> {
  const rels = Array.from({ length: Math.ceil(duration / 8) }, (_, i) => i * 8);
  return clipShots(duration, { w: W, h: H, rels, frames: rels.map(at), cuts });
}
/** The part of the picture the canvas shows at a clip frame. */
function shown(p: Project, c: VideoClip, rel: number) {
  const l = restLayer(c, rel), a = inSource(p, c, l, 0, 0), b = inSource(p, c, l, p.width, p.height);
  return { left: a.u, right: b.u, top: a.v, bottom: b.v, x: (a.u + b.u) / 2 };
}

describe("a shot framed on its subject", () => {
  it("puts a still subject in a still frame that covers the canvas", async () => {
    const { p, c } = tall();
    const r = autoFrame(p, c, await look(120, () => wall([{ u: 0.75 }])));
    const s = shown(p, r.clip as VideoClip, 60);
    expect(Math.abs(s.x - 0.75)).toBeLessThan(0.05);
    expect(s.top).toBeCloseTo(0, 3);
    expect(s.bottom).toBeCloseTo(1, 3);
    expect(r.clip.keyframes).toBeUndefined();
    expect(r.sure).toBe("high");
  });

  it("goes by the faces found, not by what stands out more, and says when one is left out", async () => {
    const { p, c } = tall();
    const rels = [0, 40, 80], frames = rels.map(() => wall([{ u: 0.8 }])), face = (x: number, size = 0.1) => ({ left: x - size / 2, right: x + size / 2, top: 0.2, bottom: 0.2 + 2 * size });
    const framed = async (faces: ReturnType<typeof face>[][]) => {
      const r = autoFrame(p, c, await clipShots(120, { w: W, h: H, rels, frames, cuts: [], faces }));
      return { x: shown(p, r.clip as VideoClip, 60).x, sure: r.sure, why: r.why };
    };
    const one = await framed(rels.map(() => [face(0.3)]));
    expect(Math.abs(one.x - 0.3)).toBeLessThan(0.03);
    expect(one.sure).toBe("high");
    // A second one as large on the other side: one of them, and it says so.
    const two = await framed(rels.map(() => [face(0.25), face(0.75)]));
    expect(two.sure).toBe("medium");
    expect(two.why).toContain("another face");
    // None: as before.
    expect(Math.abs((await framed([[], [], []])).x - 0.8)).toBeLessThan(0.05);
  });

  it("stays on the picture for a subject at its edge", async () => {
    const { p, c } = tall();
    const s = shown(p, autoFrame(p, c, await look(120, () => wall([{ u: 0.04 }]))).clip as VideoClip, 0);
    expect(s.left).toBeGreaterThanOrEqual(-1e-4);
    expect(s.left).toBeLessThan(0.02);
  });

  it("follows one that walks across, smoothly and with few keys", async () => {
    const { p, c } = tall();
    const at = (rel: number) => 0.2 + (0.6 * rel) / 119;
    const r = autoFrame(p, c, await look(120, (rel) => wall([{ u: at(rel) }])));
    const clip = r.clip as VideoClip, keys = clip.keyframes!["transform.x"];
    expect(keys.length).toBeLessThanOrEqual(6);
    const x = Array.from({ length: 120 }, (_, f) => shown(p, clip, f).x);
    for (let f = 0; f < 120; f++) expect(Math.abs(x[f] - at(f))).toBeLessThan(0.35 * 0.316);
    // No step of the pan jumps: at most three times its even pace.
    const pace = 0.6 / 119;
    for (let f = 1; f < 120; f++) {
      expect(x[f] - x[f - 1]).toBeGreaterThan(-1e-6);
      expect(x[f] - x[f - 1]).toBeLessThan(3 * pace);
    }
  });

  it("gives each shot inside a clip its own framing, jumping on the cut", async () => {
    const { p, c } = tall();
    const r = autoFrame(p, c, await look(120, (rel) => wall([{ u: rel < 50 ? 0.25 : 0.75 }], rel < 50 ? WALL : [150, 160, 140]), [50]));
    const clip = r.clip as VideoClip;
    expect(Math.abs(shown(p, clip, 49).x - 0.25)).toBeLessThan(0.05);
    expect(Math.abs(shown(p, clip, 50).x - 0.75)).toBeLessThan(0.05);
    expect(clip.keyframes!["transform.x"]).toHaveLength(2);
  });

  it("keeps two people who fit, and says when a second one is left out", async () => {
    const { p, c } = tall();
    const near = shown(p, autoFrame(p, c, await look(120, () => wall([{ u: 0.52, size: 0.4 }, { u: 0.66, size: 0.4 }]))).clip as VideoClip, 0);
    expect(near.left).toBeLessThan(0.48);
    expect(near.right).toBeGreaterThan(0.7);
    const apart = autoFrame(p, c, await look(120, () => wall([{ u: 0.2 }, { u: 0.8 }])));
    expect(apart.sure).toBe("medium");
    expect(apart.why).toMatch(apart.x < 0.5 ? /x 0\.[78]/ : /x 0\.[12]/);
  });

  it("leaves burned-in bars out, and zooms when asked", async () => {
    const { p, c } = tall();
    const inside = { left: 0, top: 0.14, right: 1, bottom: 0.86 };
    const seen = await look(120, () => wall([{ u: 0.7 }], WALL, 0.14));
    const s = shown(p, autoFrame(p, c, seen, { inside }).clip as VideoClip, 0);
    expect(s.top).toBeGreaterThanOrEqual(0.14 - 1e-4);
    expect(s.bottom).toBeLessThanOrEqual(0.86 + 1e-4);
    const close = shown(p, autoFrame(p, c, seen, { inside, zoom: 1.5 }).clip as VideoClip, 0);
    expect((close.right - close.left) * 1.5).toBeCloseTo(s.right - s.left, 4);
  });

  it("holds the center, and is not sure, where nothing stands out", async () => {
    const { p, c } = tall();
    const r = autoFrame(p, c, await look(120, () => wall([])));
    expect(shown(p, r.clip as VideoClip, 0).x).toBeCloseTo(0.5, 2);
    expect(r.sure).toBe("low");
  });

  it("follows the picture as shown in a mirrored clip", async () => {
    const { p, c } = tall();
    c.transform = { ...c.transform, flipX: true };
    expect(Math.abs(shown(p, autoFrame(p, c, await look(120, () => wall([{ u: 0.75 }]))).clip as VideoClip, 0).x - 0.75)).toBeLessThan(0.05);
  });
});

describe("a layout's cell on its subject", () => {
  // Half of a tall canvas, stacked: 1080 by 960, wider than the picture's shape allows.
  const cell = { w: 1080, h: 960 };
  it("follows one that walks across, inside the picture", async () => {
    const { p, c } = tall();
    const at = (rel: number) => 0.2 + (0.6 * rel) / 119;
    const points = cellFocus(p, { ...c, start: 30 }, await look(120, (rel) => wall([{ u: at(rel) }])), cell);
    expect(points.length).toBeGreaterThan(1);
    // Of the clip's own time on the timeline, and never far from the walker.
    expect(points[0].at).toBeCloseTo(1, 6);
    for (const q of points) expect(Math.abs(q.x - Math.min(1 - 0.316, Math.max(0.316, at(q.at! * FPS - 30))))).toBeLessThan(0.2);
    expect(points[0]).not.toHaveProperty("zoom");
  });
  it("jumps on a cut inside the clip, not before it", async () => {
    const { p, c } = tall();
    const points = cellFocus(p, c, await look(120, (rel) => wall([{ u: rel < 50 ? 0.35 : 0.65 }], rel < 50 ? WALL : [150, 160, 140]), [50]), cell);
    expect(points.map((q) => Math.round(q.at! * FPS))).toEqual([0, 49, 50]);
    expect(points[1].x).toBe(points[0].x);
    expect(points[2].x - points[1].x).toBeGreaterThan(0.2);
  });
  it("comes closer to leave burned-in bars out", async () => {
    const { p, c } = tall();
    const seen = await look(120, () => wall([{ u: 0.6 }], WALL, 0.14));
    const [q] = cellFocus(p, c, seen, cell, { left: 0, top: 0.14, right: 1, bottom: 0.86 });
    expect(q.zoom).toBeCloseTo(1 / 0.72, 6);
  });
});

describe("a busy picture", () => {
  /** A shot whose maps show columns [from, to, how much], over `floor`
   * everywhere, with something moving at 0.4 to 0.6 of the width. */
  const shot = (columns: [number, number, number][], floor: number): Shot[] => {
    const v = new Float32Array(W * H).fill(floor), moves = new Float32Array(W * H);
    for (let i = 0; i < v.length; i++) {
      const u = ((i % W) + 0.5) / W;
      for (const [a, b, s] of columns) if (u >= a && u < b) v[i] = s;
      if (u > 0.4 && u < 0.6) moves[i] = 40;
    }
    return [{ from: 0, to: 120, rels: [0, 60, 119], maps: [0, 1, 2].map(() => ({ w: W, h: H, v, moves, skin: new Float32Array(W * H) })) }];
  };
  it("keeps to the middle where a calm one goes to what stands out a little more at the side", () => {
    const { p, c } = tall();
    const two: [number, number, number][] = [[0.47, 0.53, 0.9], [0.85, 0.9, 1]];
    expect(autoFrame(p, c, shot(two, 0)).x).toBeGreaterThan(0.75);
    expect(Math.abs(autoFrame(p, c, shot(two, 0.2)).x - 0.5)).toBeLessThan(0.1);
    // One that stands out far more is still gone to.
    expect(autoFrame(p, c, shot([[0.47, 0.53, 0.5], [0.8, 0.9, 1]], 0.2)).x).toBeGreaterThan(0.7);
  });
  it("is framed on its center, and unsure, when no window holds half of what stands out", () => {
    const { p, c } = tall();
    const r = autoFrame(p, c, shot([[0.02, 0.14, 0.9], [0.3, 0.42, 0.9], [0.58, 0.7, 0.9], [0.84, 0.96, 1]], 0.2));
    expect(r.x).toBe(0.5);
    expect(r.sure).toBe("low");
    expect(r.why).toMatch(/too much stands out/);
  });
  it("is not sure of a frame that leaves much of what stands out outside", () => {
    const { p, c } = tall();
    expect(autoFrame(p, c, shot([[0.42, 0.58, 1]], 0)).sure).toBe("high");
    expect(autoFrame(p, c, shot([[0.42, 0.58, 1], [0.85, 0.95, 0.88]], 0)).sure).toBe("medium");
  });
});

describe("a framing made by hand", () => {
  it("is told from Fit, Fill and what the tool wrote, also after a split, a new canvas and a punch-in", async () => {
    const { p, c } = tall();
    expect(framedByHand(p, c)).toBe(false);
    const filled = frameClips(p, [c.id], "fill", 0);
    expect(framedByHand(filled, filled.tracks[0].clips[0] as VideoClip)).toBe(false);
    const moved = { ...c, transform: { ...c.transform, x: 0.1 } };
    expect(framedByHand(p, moved)).toBe(true);
    expect(framedByHand(p, { ...c, crop: { ...c.crop, left: 0.2 } })).toBe(true);

    const own = autoFrame(p, c, await look(120, (rel) => wall([{ u: 0.2 + rel / 200 }]))).clip as VideoClip;
    expect(framedByHand(p, own)).toBe(false);
    expect(framedByHand({ ...p, width: 1080, height: 1080 }, own)).toBe(false);
    for (const half of splitParts(own, 45, p.fps)) expect(framedByHand(p, half as VideoClip)).toBe(false);
    const q = updateClip(p, c.id, () => own);
    const punched = punchMoments(q, [{ from: 0, to: c.duration }]).project.tracks[0].clips[0] as VideoClip;
    expect(punched.punch).toBeDefined();
    expect(framedByHand(p, punched)).toBe(false);
    // One key nudged is a hand's framing.
    const keys = own.keyframes!["transform.x"];
    expect(framedByHand(p, { ...own, keyframes: { ...own.keyframes, "transform.x": [{ ...keys[0], v: keys[0].v + 0.05 }, ...keys.slice(1)] } })).toBe(true);
    expect(own.framed).toBe(framingSignature(own));
    expect(paramAt(own, "transform.x", 0)).not.toBe(paramAt(own, "transform.x", 110));
  });
});

describe("looking at a clip", () => {
  it("takes its first and last frame, four at least, and a bounded number", () => {
    expect(lookFrames(1, 30)).toEqual([0]);
    expect(lookFrames(10, 30)).toEqual([0, 3, 6, 9]);
    expect(lookFrames(90, 30)).toHaveLength(13);
    const hour = lookFrames(3600 * 30, 30);
    expect(hour.length).toBeLessThanOrEqual(1201);
    expect(hour[hour.length - 1]).toBe(3600 * 30 - 1);
  });
  it("pauses after every look, and stops when the pause throws", async () => {
    const seen = { w: W, h: H, rels: [0, 8, 16, 24], frames: Array.from({ length: 4 }, () => wall([{ u: 0.5 }])), cuts: [16] };
    let n = 0;
    const shots = await clipShots(32, seen, async () => void n++);
    expect(n).toBe(4);
    expect(shots.map((s) => [s.from, s.to, s.rels])).toEqual([[0, 16, [0, 8]], [16, 32, [16, 24]]]);
    await expect(clipShots(32, seen, () => Promise.reject(new Error("canceled")))).rejects.toThrow("canceled");
  });
});

describe("a hard cut inside a clip", () => {
  const other = wall([{ u: 0.7 }], [190, 170, 90]);
  it("is suspected between two looks and found on its frame", () => {
    const a = wall([{ u: 0.3 }]);
    expect(cutSuspects([a, wall([{ u: 0.32 }]), other, other])).toEqual([2]);
    expect(cutAmong([a, a, a, other, other])).toBe(3);
  });
  it("is not suspected everywhere in footage that changes all the time", () => {
    const a = wall([{ u: 0.3 }]);
    expect(cutSuspects([a, other, a, other, a, other])).toEqual([]);
  });
  it("is not taken from steady motion", () => {
    expect(cutAmong(Array.from({ length: 6 }, (_, i) => wall([{ u: 0.1 + i * 0.15 }])))).toBe(-1);
  });
});