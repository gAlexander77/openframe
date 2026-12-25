import { describe, expect, it } from "vitest";
import { FINE_BANDS, FLOOR, LOUD_RATE, type SoundAnalysis } from "./analysis/spectrum";
import { describeProject, runCommand } from "./commands";
import { createProject, normalizeProject } from "./project/defaults";
import { findClip } from "./project/ops";
import type { Asset, Clip, ColorClip, ImageClip, Project } from "./project/types";
import { planFrame, planLayers } from "./render/plan";
import { cleanShape } from "./shapes";
import { boxOf, versionProject } from "./versions";
import { drawnLevels, heardIn, heardProject, heardSignature, heardSpan, LOOKS, soundSources, visualizerClip } from "./soundGraphic";

const clips = (p: Project) => p.tracks.flatMap((t) => t.clips);
const asset = (id: string, a: Partial<Asset> = {}): Asset => ({ id, kind: "audio", name: `${id}.wav`, src: `/${id}.wav`, duration: 20, hasVideo: false, hasAudio: true, ...a }) as Asset;
const run = (p: Project, ...steps: [string, Record<string, unknown>][]) => steps.reduce((q, [name, args]) => runCommand(q, name, args), p);
const trackOf = (p: Project, name: string) => p.tracks.find((t) => t.name === name)!;

/** A song and a voice for ten seconds, a whoosh, and a square cover. */
function edit(): Project {
  let p: Project = { ...createProject({ fps: { num: 30, den: 1 }, width: 1920, height: 1080 }), assets: [asset("song"), asset("voice"), asset("whoosh"), asset("cover", { kind: "image", width: 1000, height: 1000, hasVideo: true, hasAudio: false })] };
  for (const [name, id, start, duration] of [["Music", "song", 0, 10], ["Voice", "voice", 0, 10], ["Effects", "whoosh", 2, 1]] as const) {
    p = run(p, ["add_track", { kind: "audio", name }]);
    p = run(p, ["add_media_clip", { asset_id: id, start, duration, track_id: trackOf(p, name).id }]);
  }
  p = run(p, ["update_track", { track_id: trackOf(p, "Effects").id, role: "effects" }]);
  return run(p, ["add_media_clip", { asset_id: "cover", start: 0, duration: 10 }]);
}
const visualizer = (p: Project) => clips(p).find((c) => c.type === "color" && c.shape?.sound) as ColorClip;
const added = (args: Record<string, unknown> = { look: "bars" }, p = edit()) => run(p, ["add_audio_visualizer", args]);
const of = (p: Project, assetId: string) => clips(p).find((c) => "assetId" in c && c.assetId === assetId)!;
const files = (p: Project) => clips(p).flatMap((c) => (c.type === "audio" ? [c.assetId] : []));

describe("add_audio_visualizer", () => {
  it("runs over the whole project, above everything, and says what it is", () => {
    const p = added(), v = visualizer(p);
    expect([v.start, v.duration, v.name]).toEqual([0, 300, "Bars visualizer"]);
    expect(p.tracks[0].clips[0].id).toBe(v.id);
    const said = describeProject(p).tracks.flatMap((t) => t.clips).find((c) => c.id === v.id) as unknown as { shape: Record<string, unknown> };
    expect(said.shape.visualizer).toEqual({ ...LOOKS.bars.sound, shows: "spectrum", sound_from: "mix" });
  });

  it("goes around a picture: cut to a circle, inside the frame, pinned to it", () => {
    const p = edit(), cover = of(p, "cover").id, r = added({ look: "ring", around_clip_id: cover }, p);
    const v = visualizer(r), c = of(r, "cover") as ImageClip;
    expect(c.mask?.shape).toBe("circle");
    expect(v.anchor?.clipId).toBe(cover);
    expect(v.shape!.width * 1920).toBeCloseTo(v.shape!.height * 1080, 6);
    expect(v.shape!.height).toBeCloseTo(0.92, 6);
    // The picture is as wide as the hole, less the gap.
    expect(c.transform.scale * 1080 * 1.07).toBeCloseTo(v.shape!.height * 1080 * 0.6, 6);
    // Done again, nothing moves.
    const again = run(r, ["set_shape", { clip_ids: [v.id], visualizer: { around_clip_id: cover } }]);
    expect([of(again, "cover"), visualizer(again).shape]).toEqual([c, v.shape]);
  });

  it("refuses what it cannot do, in words", () => {
    const p = edit(), cover = of(p, "cover").id;
    expect(() => added({ look: "bars", around_clip_id: cover }, p)).toThrow(/ring look/);
    expect(() => added({ look: "ring", around_clip_id: cover, width: 0.5 }, p)).toThrow(/not both/);
    expect(() => added({ look: "bars", sound_from: cover }, p)).toThrow(/no sound of its own/);
    expect(() => added({ look: "bars", sound_from: "c_nope" }, p)).toThrow(/not a clip, a track, or mix/);
    expect(() => added({ look: "bars" }, createProject())).toThrow(/empty/);
    const q = added({ look: "bars" }, p);
    expect(() => run(q, ["set_shape", { clip_ids: [visualizer(q).id], stroke_width: 4 }])).toThrow(/does not change an audio visualizer/);
    const box = run(p, ["add_shape", { kind: "rectangle", start: 0, duration: 1 }]);
    expect(() => run(box, ["set_shape", { clip_ids: [clips(box).find((c) => c.type === "color")!.id], visualizer: { bars: 20 } }])).toThrow(/not an audio visualizer/);
  });

  it("changes look with that look's size, keeping its color and what it hears", () => {
    let p = edit();
    p = added({ look: "bars", color: "#ff0000", sound_from: of(p, "song").id }, p);
    const id = visualizer(p).id;
    p = run(p, ["set_shape", { clip_ids: [id], visualizer: { look: "dots", thickness: 0.4 }, height: 0.5 }]);
    const v = visualizer(p);
    expect(v.shape!.sound).toEqual({ ...LOOKS.dots.sound, thickness: 0.4, source: { assetId: "song" } });
    expect([v.color, v.name, v.shape!.height]).toEqual(["#ff0000", "Dots visualizer", 0.5]);
  });
});

describe("what a visualizer listens to", () => {
  it("is the music and voices, or all there is when that is effects alone", () => {
    const p = edit();
    expect(files(heardProject(p, undefined)).sort()).toEqual(["song", "voice"]);
    const alone = run(p, ["delete_clips", { clip_ids: [of(p, "song").id, of(p, "voice").id] }]);
    expect(files(heardProject(alone, undefined))).toEqual(["whoosh"]);
  });

  it("is one track or one file when told, and the whole mix once that is gone", () => {
    const p = edit(), track = trackOf(p, "Voice").id;
    expect(files(heardProject(p, { trackId: track }))).toEqual(["voice"]);
    expect(files(heardProject(p, { assetId: "whoosh" }))).toEqual(["whoosh"]);
    expect(files(heardProject(p, { trackId: "t_gone" })).sort()).toEqual(["song", "voice"]);
    expect(heardIn(p, { assetId: "whoosh" }, 0, 60)).toBe(false);
    expect(heardIn(p, { assetId: "whoosh" }, 60, 61)).toBe(true);
  });

  it("is measured once for the pieces of one that was cut, so none changes height", () => {
    const p = added(), id = visualizer(p).id;
    const cut = run(p, ["split", { clip_ids: [id], at: 4 }]);
    expect(clips(cut).filter((c) => c.type === "color")).toHaveLength(2);
    expect(heardSpan(cut, undefined)).toEqual(heardSpan(p, undefined));
    expect(soundSources(cut)).toEqual([undefined]);
    expect(heardSpan(edit(), undefined)).toBeNull();
  });

  it("is measured again when the sound changes, and only then", () => {
    const p = added(), id = visualizer(p).id, song = of(p, "song").id;
    const sign = (q: Project) => heardSignature(q, heardProject(q, undefined), heardSpan(q, undefined)!);
    const same = (...step: [string, Record<string, unknown>]) => expect([step[0], sign(run(p, step)) === sign(p)]).toEqual([step[0], true]);
    const other = (...step: [string, Record<string, unknown>]) => expect([step[0], sign(run(p, step)) === sign(p)]).toEqual([step[0], false]);
    same("set_param", { clip_ids: [id], path: "transform.y", value: 0.1 });
    same("set_shape", { clip_ids: [id], visualizer: { bars: 20 }, color: "#00ff00" });
    same("set_param", { clip_ids: [of(p, "cover").id], path: "opacity", value: 0.5 });
    same("set_param", { clip_ids: [of(p, "whoosh").id], path: "volume", value: 0.5 });
    other("set_param", { clip_ids: [song], path: "volume", value: 0.5 });
    other("trim_clip", { clip_id: song, edge: "start", to: 1 });
    other("set_speed", { clip_id: song, speed: 2 });
    other("set_fades", { clip_ids: [song], fade_in: 1 });
    other("update_track", { track_id: trackOf(p, "Music").id, muted: true });
    other("update_track", { track_id: trackOf(p, "Music").id, volume: 0.5 });
    const relinked = { ...p, assets: p.assets.map((a) => (a.id === "song" ? { ...a, src: "/other.wav" } : a)) };
    expect(sign(relinked)).not.toBe(sign(p));
  });

  it("is what plays at the frame watched, inside a compound clip too", () => {
    let p = added({ look: "bars", start: 0, duration: 10 });
    p = run(p, ["create_compound_clip", { clip_ids: clips(p).map((c) => c.id) }]);
    const k = clips(p).find((c) => c.type === "compound") as Clip;
    p = run(p, ["move_clip", { clip_id: k.id, start: 2 }]);
    const l = planLayers(planFrame(p, 100)).find((x) => x.source.kind === "shape")!;
    expect(l.source.kind === "shape" && l.source.heardAt).toBe(100);
    expect(heardSpan(p, undefined)![0]).toBe(0);
    expect(findClip(p, k.id)).toBeTruthy();
  });
});

describe("the heights drawn", () => {
  // Bass alone: only the lowest eighth of the bands sounds, now and before.
  const bass: SoundAnalysis = {
    from: 0, frames: 30, fps: 30, top: 0, low: 0, high: FINE_BANDS, range: 24, lift: new Float32Array(FINE_BANDS), loudTop: 0, loudRange: 20,
    bands: Int16Array.from({ length: 30 * FINE_BANDS }, (_, i) => (i % FINE_BANDS < FINE_BANDS / 8 ? 0 : FLOOR)),
    loud: new Int16Array(LOUD_RATE).fill(FLOOR),
  };
  const lit = (look: "bars" | "line" | "ring" | "dots", bars: number) => [...drawnLevels({ ...LOOKS[look].sound, bars }, bass, 20)].map((v, i) => (v > 0.9 ? i : -1)).filter((i) => i >= 0);

  it("stand where each look puts the bass", () => {
    expect(lit("bars", 32)).toEqual([14, 15, 16, 17]); // the middle
    expect(lit("ring", 32)).toEqual([14, 15, 16, 17]); // the bottom: bar 0 is at the top
    expect(lit("dots", 32)).toEqual([0, 1, 2, 3]); // the left
    const line = drawnLevels(LOOKS.line.sound, bass, 20);
    expect([line[0], line[line.length - 1]]).toEqual([0, 0]);
    expect(line[line.length >> 1]).toBeGreaterThan(0.9);
  });

  it("are the same on both sides, for an odd number of bars too", () => {
    for (const look of ["bars", "ring", "line"] as const) for (const bars of [31, 32]) {
      const l = [...drawnLevels({ ...LOOKS[look].sound, bars }, bass, 20)];
      l.forEach((v, i) => expect(v).toBeCloseTo(l[l.length - 1 - i], 5));
    }
  });
});

describe("in another shape of the video", () => {
  const boxes = (p: Project) => { const b = boxOf(p, visualizer(p)), c = boxOf(p, of(p, "cover") as ImageClip); return { b, c, w: b.right - b.left, h: b.bottom - b.top, cover: c.bottom - c.top }; };

  it("a ring stays round and around its picture, and bars stay in the frame", () => {
    const p = edit(), ring = added({ look: "ring", around_clip_id: of(p, "cover").id }, p);
    for (const ratio of ["9:16", "1:1", "4:5"] as const) {
      const q = versionProject(ring, { ratio }), a = boxes(ring), b = boxes(q);
      expect([ratio, b.w / b.h]).toEqual([ratio, expect.closeTo(1, 2)]);
      expect([ratio, b.h / b.cover]).toEqual([ratio, expect.closeTo(a.h / a.cover, 2)]);
      expect([ratio, (b.b.left + b.b.right) / 2 - (b.c.left + b.c.right) / 2]).toEqual([ratio, expect.closeTo(0, 0)]);
      const bars = versionProject(added({ look: "bars" }, p), { ratio }), v = boxes(bars).b;
      expect([ratio, v.left >= 0 && v.right <= bars.width && v.bottom <= bars.height]).toEqual([ratio, true]);
    }
  });
});

describe("in a project file", () => {
  it("comes back as it was saved, and is mended or dropped when it is not one", () => {
    const shape = visualizerClip("ring", { width: 1080, height: 1920 }, 0, 30).shape;
    const sound = { ...shape.sound!, shows: "waveform" as const, source: { trackId: "t_1" } };
    expect(cleanShape({ ...shape, sound })).toEqual({ ...shape, sound });
    expect(cleanShape({ ...shape, sound: { look: "bars", bars: 9999, thickness: "x", fall: -1 } })!.sound).toEqual({ look: "bars", bars: 128, thickness: 0.5, fall: 0.05 });
    expect(cleanShape({ ...shape, sound: { look: "hologram" } })).toEqual({ ...shape, sound: undefined });
    const p = added();
    expect(visualizer(normalizeProject(JSON.parse(JSON.stringify(p))))).toEqual(visualizer(p));
  });
});