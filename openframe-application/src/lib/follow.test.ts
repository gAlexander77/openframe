import { expect, it } from "vitest";
import { bridge, centerKeys, followedTo, inSource, maskKeys, maskRegion, onCanvas, pin, pinKeys, pointAt, smooth, type Path, type PinKeys } from "./follow";
import { paramAt } from "./keyframes";
import { newMask, type MaskShape } from "./mask";
import { clipForAsset, createAdjustmentClip, createProject, createTextClip } from "./project/defaults";
import type { AdjustmentClip, Asset, VideoClip } from "./project/types";
import { layerAt, resolveMasks } from "./render/plan";

const asset: Asset = { id: "v", src: "v.mp4", name: "v", kind: "video", duration: 4, width: 1280, height: 720, fps: 30, hasAudio: false, hasVideo: true };
function setup() {
  const p = createProject();
  p.assets = [asset];
  const video = clipForAsset(asset, 0, p.fps) as VideoClip;
  const text = createTextClip("Hi", 0, 90);
  text.transform.x = -0.1;
  p.tracks[0].clips = [video];
  p.tracks.push({ ...p.tracks[0], id: "t2", clips: [text] });
  return { p, video, text };
}
// The subject crosses the picture's middle half in two seconds.
const path: Path = { times: [0, 2], x: [0.25, 0.75], y: [0.5, 0.5] };

it("maps picture points to the canvas and back through the clip's transform", () => {
  const { p, video } = setup();
  Object.assign(video.transform, { x: 0.2, y: -0.1, scale: 0.5, rotation: 30, flipX: true });
  const l = layerAt(p, video, 0)!;
  const q = onCanvas(p, video, l, 0.3, 0.8);
  const back = inSource(p, video, l, q.x, q.y);
  expect(back.u).toBeCloseTo(0.3, 6);
  expect(back.v).toBeCloseTo(0.8, 6);
  // The picture's center sits at the layer's position.
  expect(onCanvas(p, video, l, 0.5, 0.5)).toMatchObject({ x: 1920 * 0.7, y: 1080 * 0.4 });
});

it("carries a path across the frames the subject was hidden on", () => {
  const held: Path = { times: [0, 1, 2, 3, 4, 5], x: [0.1, 0.2, 0.2, 0.2, 0.8, 0.8], y: [0.5, 0.5, 0.5, 0.5, 0.2, 0.2] };
  const out = bridge(held, [false, false, true, true, false, false]);
  expect(out.x.map((v) => +v.toFixed(3))).toEqual([0.1, 0.2, 0.4, 0.6, 0.8, 0.8]);
  expect(out.y[2]).toBeCloseTo(0.4, 6);
  // Its size and angle with it, when they are known.
  expect(bridge({ ...held, scale: [1, 1, 1, 1, 1.6, 1.6], turn: [0, 0, 0, 0, 0.3, 0.3] }, [false, false, true, true, false, false])).toMatchObject({ scale: [1, 1, expect.closeTo(1.2, 6), expect.closeTo(1.4, 6), 1.6, 1.6], turn: [0, 0, expect.closeTo(0.1, 6), expect.closeTo(0.2, 6), 0.3, 0.3] });
  // Never seen again: held where it was last.
  expect(bridge(held, [false, false, true, true, true, true]).x).toEqual(held.x);
});

it("smooths jitter but keeps a steady move and both ends", () => {
  const jitter = Array.from({ length: 20 }, (_, i) => i + (i % 2 ? 0.3 : -0.3));
  const s = smooth(jitter);
  expect(s[0]).toBe(jitter[0]);
  expect(s[19]).toBe(jitter[19]);
  for (let i = 2; i < 18; i++) expect(Math.abs(s[i] - i)).toBeLessThan(0.05);
  expect(smooth([0, 1, 2, 3, 4])).toEqual([0, 1, 2, 3, 4]);
});

it("reads the path between and past its samples", () => {
  expect(pointAt(path, 1).x).toBeCloseTo(0.5);
  expect(pointAt(path, -1).x).toBe(0.25);
  expect(pointAt(path, 9).x).toBe(0.75);
});

it("pins a layer to the subject with a few keyframes", () => {
  const { p, video, text } = setup();
  const keys = pinKeys(p, video, path, text, 0);
  // A steady move, then a hold past the path's end (2 s): the ends and a
  // handful around the smoothed turn, not one a frame.
  expect(keys.x.length).toBeLessThanOrEqual(8);
  expect([keys.x[0].f, keys.x.at(-1)!.f]).toEqual([0, 89]);
  const q = pin(p, text.id, keys);
  const t = q.tracks[1].clips[0];
  // The picture fills the canvas width: half of it is half the canvas.
  expect(paramAt(t, "transform.x", 0)).toBeCloseTo(-0.1);
  expect(paramAt(t, "transform.x", 30)).toBeCloseTo(-0.1 + 0.25, 3);
  expect(paramAt(t, "transform.y", 30)).toBeCloseTo(0);
  // A half-size picture moves the pin half as far.
  video.transform.scale = 0.5;
  expect(paramAt(pin(p, text.id, pinKeys(p, video, path, text, 0)).tracks[1].clips[0], "transform.x", 30)).toBeCloseTo(-0.1 + 0.125, 3);
});

it("pins to the subject on the frame shown, not a quarter of one ahead", () => {
  const { p, video, text } = setup();
  // Still for a second, then on its way.
  const late: Path = { times: [0, 1, 2], x: [0.25, 0.25, 0.75], y: [0.5, 0.5, 0.5] };
  const t = pin(p, text.id, pinKeys(p, video, late, text, 0)).tracks[1].clips[0];
  expect(paramAt(t, "transform.x", 45)).toBeCloseTo(-0.1 + 0.25, 3);
});

it("starts from the playhead and keeps the keys before it", () => {
  const { p, video, text } = setup();
  text.keyframes = { "transform.x": [{ f: 0, v: -0.4 }, { f: 30, v: -0.1 }, { f: 80, v: 0.3 }] };
  const q = pin(p, text.id, pinKeys(p, video, path, text, 30));
  const keys = q.tracks[1].clips[0].keyframes!["transform.x"];
  expect(keys[0]).toEqual({ f: 0, v: -0.4 });
  expect(keys[1].f).toBe(30);
  expect(keys[1].v).toBeCloseTo(-0.1);
  // Past the path's end (2 s) the subject holds, so the pin does too.
  expect(paramAt(q.tracks[1].clips[0], "transform.x", 85)).toBeCloseTo(-0.1 + 0.25, 2);
});

it("reframes a wide shot onto a tall canvas, following the subject but never past an edge", () => {
  const { p, video } = setup();
  // A 9:16 canvas with the 16:9 picture scaled to fill its height: 3.16
  // canvas widths wide.
  Object.assign(p, { width: 1080, height: 1920 });
  video.transform.scale = (1920 / 720) / (1080 / 1280);
  const keys = centerKeys(p, video, path, 0, 1);
  const q = pin(p, video.id, keys);
  const v = q.tracks[0].clips[0];
  // The subject starts a quarter in from the left: the picture slides right
  // to bring it to the center, and the shift is what a quarter of the
  // picture's width is in canvas widths.
  const shown = 1280 * (1080 / 1280) * video.transform.scale; // picture width on canvas
  expect(paramAt(v, "transform.x", 0)).toBeCloseTo((0.25 * shown) / 1080, 1);
  // Halfway (1 s), the subject is at the picture's center: no shift, though
  // the plan looks the frame up a quarter of one late (7 canvas pixels here).
  expect(paramAt(v, "transform.x", 30)).toBeCloseTo(0, 3);
  // It never slides so far that an edge shows.
  const room = (shown - 1080) / 2160;
  for (const k of keys.x) expect(Math.abs(k.v)).toBeLessThanOrEqual(room + 1e-6);
  expect(keys.x.length).toBeLessThan(20);
});

it("moves a mask with what it covers, on the video's own picture or from an adjustment over it (ADR-167)", () => {
  const { p, video } = setup();
  // A quarter of the picture is cropped off the left, and it is mirrored,
  // shrunk and zooming: none of it is the mask's business, which sits on
  // the visible picture.
  Object.assign(video, { crop: { left: 0.25, right: 0, top: 0, bottom: 0 }, mask: newMask("circle", 1), moreMasks: [{ ...newMask("rectangle", 1), x: -0.3, id: "b" }] });
  Object.assign(video.transform, { flipX: true, scale: 0.5, x: 0.1 });
  video.keyframes = { "transform.scale": [{ f: 0, v: 0.5 }, { f: 90, v: 0.8 }] };
  const own = pin(p, video.id, maskKeys(p, video, path, video, 0, 1), "moreMasks.b").tracks[0].clips[0];
  expect(paramAt(own, "moreMasks.b.x", 0)).toBeCloseTo(-0.3, 4);
  expect(paramAt(own, "moreMasks.b.x", 30)).toBeCloseTo(-0.3 + 0.25 / 0.75, 3);
  expect(paramAt(own, "moreMasks.b.y", 30)).toBeCloseTo(0, 4);
  expect(Object.keys(own.keyframes!).sort()).toEqual(["moreMasks.b.x", "moreMasks.b.y", "transform.scale"]);
  // From above, the mask follows the subject as it is drawn on the canvas.
  const at = (f: number) => { const l = layerAt(p, video, f)!, s = pointAt(path, f / 30); return onCanvas(p, video, l, s.x, s.y); };
  const x0 = at(0).x / p.width - 0.5, over = { ...createAdjustmentClip(0, 60), mask: { ...newMask("circle", 16 / 9), x: x0 } };
  const keyed = { ...over, keyframes: { "mask.x": maskKeys(p, video, path, over, 0, 0).x, "mask.y": maskKeys(p, video, path, over, 0, 0).y } };
  expect(paramAt(keyed, "mask.x", 45) - x0).toBeCloseTo((at(45).x - at(0).x) / p.width, 3);
  expect(paramAt(keyed, "mask.y", 45)).toBeCloseTo((at(45).y - at(0).y) / p.height, 3);
});

// The same, twice the size and 40 degrees round by the end.
const growing: Path = { ...path, scale: [1, 2], turn: [0, (40 * Math.PI) / 180] };
/** The clip with these keys on a mask of it. */
const keyed = (c: VideoClip | AdjustmentClip, keys: PinKeys, at = "mask") => ({ ...c, keyframes: { ...c.keyframes, ...Object.fromEntries(Object.entries(keys).map(([k, v]) => [`${at}.${k}`, v])) } });

it("grows and turns a mask with its subject, as if drawn on it (ADR-174)", () => {
  const { p, video } = setup();
  // A quarter off the subject's middle, so its center swings round it too.
  Object.assign(video, { crop: { left: 0.2, right: 0, top: 0, bottom: 0.1 }, mask: { ...newMask("rectangle", 1), x: -0.2, y: 0.1, width: 0.2, height: 0.3, rotation: 10 } });
  Object.assign(video.transform, { flipX: true, rotation: 25, scale: 0.6 });
  const own = keyed(video, maskKeys(p, video, growing, video, 0, 0));
  expect(Object.keys(own.keyframes!).sort()).toEqual(["mask.height", "mask.rotation", "mask.width", "mask.x", "mask.y"]);
  // A steady change is a few keys, not one a frame.
  for (const k of ["width", "height", "rotation"]) expect(own.keyframes![`mask.${k}`].length).toBeLessThan(12);
  // Any point of the mask is on the same point of the subject at every frame:
  // its corners, carried to the subject's own axes.
  const W = asset.width!, H = asset.height!;
  const corner = (f: number, i: number, j: number) => {
    const m = resolveMasks(own, f).mask!, r = (m.rotation * Math.PI) / 180, kw = 0.8, kh = 0.9;
    const x = (i * m.width * kw * W) / 2, y = (j * m.height * kh * H) / 2;
    const px = (0.2 + (0.5 + m.x) * kw) * W + Math.cos(r) * x - Math.sin(r) * y, py = (0.5 + m.y) * kh * H + Math.sin(r) * x + Math.cos(r) * y;
    const s = pointAt(growing, f / 30), dx = px - s.x * W, dy = py - s.y * H, c = Math.cos(s.turn) / s.scale, d = Math.sin(s.turn) / s.scale;
    return [c * dx + d * dy, -d * dx + c * dy];
  };
  for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const first = corner(0, i, j);
    for (const f of [13, 30, 47, 59]) corner(f, i, j).forEach((v, k) => expect(Math.abs(v - first[k])).toBeLessThan(2));
  }
});

it("grows and turns a pinned title with its subject where asked, its distance from it too (ADR-186)", () => {
  const { p, video, text } = setup();
  text.transform = { ...text.transform, x: 0.1, y: -0.2, scale: 0.8, scaleY: 1.2, rotation: 5 };
  const at = (keys: PinKeys, f: number, param: string) => paramAt(pin(p, text.id, keys).tracks[1].clips[0], `transform.${param}`, f);
  // Where the title is seen from the subject, in the subject's own size and
  // angle: the same all the way.
  const from = (keys: PinKeys, f: number, turned: boolean) => {
    const s = pointAt(growing, f / 30), dx = (at(keys, f, "x") + 0.5 - s.x) * p.width, dy = (at(keys, f, "y") + 0.5 - s.y) * p.height;
    const c = Math.cos(turned ? s.turn : 0) / s.scale, d = Math.sin(turned ? s.turn : 0) / s.scale;
    return [c * dx + d * dy, -d * dx + c * dy];
  };
  const both = pinKeys(p, video, growing, text, 0, { size: true, turn: true }), size = pinKeys(p, video, growing, text, 0, { size: true });
  expect(Object.keys(both).sort()).toEqual(["rotation", "scale", "scaleY", "x", "y"]);
  expect(Object.keys(size).sort()).toEqual(["scale", "scaleY", "x", "y"]);
  for (const f of [13, 30, 47]) {
    const s = pointAt(growing, f / 30);
    for (const keys of [both, size]) {
      expect(Math.abs(at(keys, f, "scale") / 0.8 - s.scale)).toBeLessThan(0.01);
      expect(at(keys, f, "scaleY") / at(keys, f, "scale")).toBeCloseTo(1.5, 2);
    }
    expect(Math.abs(at(both, f, "rotation") - 5 - (s.turn * 180) / Math.PI)).toBeLessThan(0.3);
    for (const [keys, turned] of [[both, true], [size, false]] as const) from(keys, f, turned).forEach((v, i) => expect(Math.abs(v - from(keys, 0, turned)[i])).toBeLessThan(2.5));
  }
  // One pinned to a point of the footage is let go of it; its mask's pin stays.
  text.anchor = { clipId: video.id, keys: [{ f: 0, x: 0.5, y: 0.5 }] };
  expect((pin(p, text.id, both).tracks[1].clips[0] as typeof text).anchor).toBeUndefined();
  expect((pin(p, text.id, both, "mask").tracks[1].clips[0] as typeof text).anchor).toBeDefined();
  // Not asked, or a subject that keeps its size: position alone.
  expect(Object.keys(pinKeys(p, video, growing, text, 0))).toEqual(["x", "y"]);
  expect(Object.keys(pinKeys(p, video, path, text, 0, { size: true, turn: true }))).toEqual(["x", "y"]);
});

it("sizes and turns a mask over a video by what is seen of it, through a zoom, a flip and a speed", () => {
  const { p, video } = setup();
  Object.assign(video, { speed: 2, duration: 60 });
  Object.assign(video.transform, { flipX: true });
  video.keyframes = { "transform.scale": [{ f: 0, v: 1 }, { f: 30, v: 1.5 }] };
  const over = { ...createAdjustmentClip(0, 60), mask: { ...newMask("star", 16 / 9), x: 0.25, y: 0, rotation: 5 } };
  const own = keyed(over, maskKeys(p, video, growing, over, 0, 0));
  // At twice the speed frame 20 is two thirds of the way through the path, a
  // subject 5/3 its size on a picture 4/3 its own; mirrored, it turns the
  // other way.
  const m = resolveMasks(own, 20).mask!;
  expect(m.width / over.mask.width).toBeCloseTo(20 / 9, 1);
  expect(m.height / over.mask.height).toBeCloseTo(20 / 9, 1);
  expect(Math.abs(m.rotation - (5 - 80 / 3))).toBeLessThan(0.3);
  expect(Math.abs(m.x - -1 / 9)).toBeLessThan(0.002);
  // A subject that keeps its size and angle, on a picture that keeps its own:
  // position keys alone.
  video.keyframes = {};
  expect(Object.keys(maskKeys(p, video, path, over, 0, 0))).toEqual(["x", "y"]);
});

it("writes only what a shape has, and replaces the keys that were there", () => {
  const { p, video } = setup();
  const of = (shape: MaskShape, more = {}) => ({ ...video, mask: { ...newMask(shape, 16 / 9), ...more } });
  const names = (c: VideoClip, by = growing, from = 0) => Object.keys(maskKeys(p, video, by, c, from, 0)).slice(2);
  expect(names(of("linear"))).toEqual(["rotation"]);
  expect(names(of("mirror"))).toEqual(["height", "rotation"]);
  expect(names(of("circle"))).toEqual(["width", "height", "rotation"]);
  // From the playhead on, from the size the mask has there by its own keys;
  // those before it stay.
  const c = { ...of("circle", { width: 0.2 }), keyframes: { "mask.width": [{ f: 0, v: 0.1 }, { f: 20, v: 0.4 }, { f: 80, v: 0.9 }] } };
  const after = pin({ ...p, tracks: [{ ...p.tracks[0], clips: [c] }] }, c.id, maskKeys(p, video, growing, c, 30, 0), "mask").tracks[0].clips[0];
  const w = after.keyframes!["mask.width"], here = paramAt(c, "mask.width", 30);
  expect(w.slice(0, 2)).toEqual(c.keyframes["mask.width"].slice(0, 2));
  expect(w[2]).toEqual({ f: 30, v: expect.closeTo(here, 4) });
  expect(paramAt(after, "mask.width", 60)).toBeCloseTo((here * 2) / 1.5, 2);
  // Nothing changes size here, so an old track's keys must not go on doing so.
  expect(maskKeys(p, video, path, c, 30, 0)).toMatchObject({ width: [{ f: 30, v: expect.closeTo(here, 4) }] });
  expect(names(c, path, 30)).toEqual(["width"]);
});

it("leaves the keys of a layer that goes on over another clip", () => {
  const { p, video } = setup();
  video.duration = 60;
  const c = { ...createAdjustmentClip(0, 120), mask: newMask("circle", 16 / 9), keyframes: { "mask.width": [0, 70, 110].map((f) => ({ f, v: 0.2 + f / 200 })), "mask.x": [{ f: 90, v: 0.4 }] } };
  const q = { ...p, tracks: [p.tracks[0], { ...p.tracks[1], clips: [c] }] };
  const k = pin(q, c.id, maskKeys(q, video, path, c, 0, 0), "mask").tracks[1].clips[0].keyframes!;
  expect(k["mask.width"].map((x) => x.f)).toEqual([0, 70, 110]);
  expect(k["mask.x"].slice(-2).map((x) => x.f)).toEqual([59, 90]);
});

it("ends with the shot, and leaves the keys of the next one (ADR-179)", () => {
  const { p, video, text } = setup();
  // The next shot starts on the picture at 1 s.
  const shot: Path = { times: [0, 29 / 30], x: [0.25, 0.5], y: [0.5, 0.5], cut: 1 };
  expect([followedTo(p, video, shot, 0, 90), followedTo(p, video, path, 0, 90)]).toEqual([30, 90]);
  // Whatever the file's own rate, up to the frame that first draws the next shot.
  for (const rate of [24, 25, 30, 60]) for (let n = 1; n < rate; n++) {
    const slow = { ...p, assets: [{ ...asset, fps: rate }] }, cut = n / rate;
    let drawn = 0;
    while ((layerAt(slow, video, drawn)!.source as { time: number }).time < cut) drawn++;
    expect(followedTo(slow, video, { ...shot, cut }, 0, 90), `${rate} fps, frame ${n}`).toBe(drawn);
  }
  text.keyframes = { "transform.x": [10, 30, 60].map((f) => ({ f, v: 0.3 })) };
  const x = pin(p, text.id, pinKeys(p, video, shot, text, 0)).tracks[1].clips[0].keyframes!["transform.x"];
  expect(x.filter((k) => k.f >= 29).map((k) => k.f)).toEqual([29, 30, 60]);
  expect(x.at(-1)!.v).toBe(0.3);
  expect(centerKeys(p, video, shot, 0).x.at(-1)!.f).toBeLessThanOrEqual(29);
  video.mask = newMask("circle", 16 / 9);
  expect(maskKeys(p, video, shot, video, 0, 0).x.at(-1)!.f).toBe(29);
});

it("follows a picture that is scaled to nothing for as long as there is one", () => {
  const { p, video } = setup();
  Object.assign(video, { mask: newMask("circle", 1), keyframes: { "transform.scale": [{ f: 0, v: 1 }, { f: 60, v: 0 }] } });
  const x = maskKeys(p, video, path, video, 0, 0).x;
  expect(x.at(-1)).toEqual({ f: 59, v: expect.closeTo(0.5 * (59 / 60), 2) });
  // Nothing is drawn there, on the frame it starts from.
  const over = { ...createAdjustmentClip(0, 60), mask: newMask("circle", 16 / 9) };
  video.keyframes = { "transform.scale": [{ f: 0, v: 0 }, { f: 60, v: 1 }] };
  expect(maskKeys(p, video, path, over, 0, 0)).toEqual({ x: [], y: [] });
});

it("follows slow motion drawn between two frames as far between them", () => {
  const { p, video } = setup();
  Object.assign(video, { speed: 0.25, duration: 120, frameBlend: "blend", mask: newMask("circle", 1) });
  const x = maskKeys(p, video, path, video, 0, 0).x;
  // A steady move at a steady speed is two keys, not one on every frame.
  expect(x.map((k) => k.f)).toEqual([0, 119]);
  expect(x[1].v).toBeCloseTo((0.25 * 119) / 120, 3);
});

it("takes the middle of a mask as the subject, in the picture under it", () => {
  const { p, video } = setup();
  const near = (r: object | null, want: Record<string, number>) => expect(r).toEqual(Object.fromEntries(Object.entries(want).map(([k, v]) => [k, expect.closeTo(v, 5)])));
  const m = { ...newMask("circle", 16 / 9), x: 0.1, y: -0.2, width: 0.2, height: 0.4 };
  // On its own picture, a cropped one: fractions of what is left of it.
  near(maskRegion(p, video, m, video, 0), { x: 0.6 - 0.07, y: 0.3 - 0.14, w: 0.14, h: 0.28 });
  const cropped = { ...video, crop: { left: 0.5, right: 0, top: 0, bottom: 0 } };
  near(maskRegion(p, cropped, m, cropped, 0), { x: 0.8 - 0.035, y: 0.3 - 0.14, w: 0.07, h: 0.28 });
  // An adjustment's mask is on the canvas, over a video half its size.
  const small = { ...video, transform: { ...video.transform, scale: 0.5 } };
  const q = { ...p, tracks: [{ ...p.tracks[0], clips: [small] }, ...p.tracks.slice(1)] };
  near(maskRegion(q, createAdjustmentClip(0, 60), m, small, 0), { x: 0.7 - 0.14, y: 0.1 - 0.1, w: 0.28, h: 0.38 });
  // A line has no box of its own; off the picture there is nothing to follow.
  near(maskRegion(p, video, { ...newMask("linear", 1), x: 0 }, video, 0), { x: 0.5 - (0.7 / 12) * (9 / 16), y: 0.5 - 0.7 / 12, w: (1.4 / 12) * (9 / 16), h: 1.4 / 12 });
  expect(maskRegion(q, createAdjustmentClip(0, 60), { ...m, x: 0.45 }, small, 0)).toBeNull();
});

it.each([[{}, 0.5], [{ lens: { amount: 75, fill: true } }, 10]])("carries points through a stabilized clip's picture, and keeps its masks on its frame (ADR-170, ADR-185) %j", (more, off) => {
  const { p, video } = setup();
  Object.assign(video.transform, { x: 0.1, scale: 0.8, rotation: 10, flipX: true });
  const steady = { ...video, ...more, stabilize: { level: "recommended" as const, from: 0, rate: 30, x: [0.03], y: [-0.02], rotation: [2], scale: [1.01], zoom: 1.1 } };
  const l = layerAt(p, steady, 0)!;
  const q = onCanvas(p, steady, l, 0.3, 0.8), back = inSource(p, steady, l, q.x, q.y);
  expect(back.u).toBeCloseTo(0.3, 6);
  expect(back.v).toBeCloseTo(0.8, 6);
  // Its middle has moved off the clip's own, which stays where it was put.
  expect(onCanvas(p, steady, l, 0.5, 0.5).x).not.toBeCloseTo(onCanvas(p, steady, { ...l, source: undefined }, 0.5, 0.5).x, 0);
  expect(onCanvas(p, steady, { ...l, source: undefined }, 0.5, 0.5)).toEqual(onCanvas(p, video, layerAt(p, video, 0)!, 0.5, 0.5));
  // A mask on the frame's middle covers what stabilization put there.
  const r = maskRegion(p, steady, newMask("circle", 16 / 9), steady, 0)!;
  const mid = inSource(p, steady, l, q.x, q.y), at = onCanvas(p, steady, l, r.x + r.w / 2, r.y + r.h / 2);
  expect(mid).toEqual(back);
  // (Through a lens the region is bent, and its box's middle a little off.)
  expect(Math.hypot(at.x - p.width * 0.6, at.y - p.height * 0.5)).toBeLessThan(off);
});
