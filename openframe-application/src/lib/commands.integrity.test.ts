// The document stays whole whatever a command is asked (ADR-152): one test
// per defect the 2026-12 audit's random command runs found.

import { describe, expect, it } from "vitest";
import { soundGainAt, soundingClips } from "./audio";
import { COMMANDS, ID_ARGUMENT, LockedTrackError, runAgentCommand, type CommandReport, type JsonSchema } from "./commands";
import { cleanMask } from "./mask";
import { createProject, normalizeProject } from "./project/defaults";
import { clipEnd, setFps, sourceRange, sourceTimeAt } from "./project/ops";
import { lostSync } from "./project/sync";
import type { AudioClip, Clip, Project, VideoClip } from "./project/types";
import { planFrame } from "./render/plan";

type A = Record<string, any>;
const run = (p: Project, ...steps: [string, A][]) => steps.reduce((q, [c, a]) => runAgentCommand(q, c, a, {}), p);
const clips = (p: Project) => p.tracks.flatMap((t) => t.clips);
const of = (p: Project, type: string) => clips(p).filter((c) => c.type === type) as (Clip & A)[];
const byId = (p: Project, id: string) => clips(p).find((c) => c.id === id) as Clip & A;
const main = (p: Project) => p.tracks.find((t) => t.main)!;
const media = (start: number, duration: number, extra: A = {}): [string, A] => ["add_media_clip", { asset_id: "v1", start, duration, ...extra }];

function fresh(): Project {
  const p = createProject();
  p.assets = [
    { id: "v1", kind: "video", name: "talk.mp4", src: "talk.mp4", duration: 20, width: 1920, height: 1080, fps: 30, hasVideo: true, hasAudio: true },
    { id: "a1", kind: "audio", name: "song.mp3", src: "song.mp3", duration: 31, hasVideo: false, hasAudio: true },
    { id: "a2", kind: "audio", name: "click.wav", src: "click.wav", duration: 0.25, hasVideo: false, hasAudio: true },
  ];
  return p;
}

/** What is heard at `t` seconds: each sound's source file and gain. */
const heard = (p: Project, t: number) =>
  soundingClips(p, () => true).map((s) => +soundGainAt(s, p.fps, t).toFixed(4)).filter((g) => g > 0).sort();

describe("transitions", () => {
  it("refuses one between adjustment layers, and plays a file saved with one", () => {
    let p = run(fresh(), media(0, 4), ["add_adjustment_clip", { start: 0, duration: 1 }]);
    const adj = of(p, "adjustment")[0].id;
    p = run(p, ["split", { at: 0.5, clip_ids: [adj] }]);
    expect(() => run(p, ["set_transition", { clip_id: adj, type: "dissolve", duration: 0.4 }])).toThrow(/adjustment layer has no picture/);
    const report: CommandReport = {};
    runAgentCommand(p, "apply_default_transitions", { clip_ids: [adj] }, report);
    expect(report.cuts).toMatchObject({ applied: [], skipped: [{ clip_id: adj, reason: "adjustment layer" }] });
    const saved = { ...p, tracks: p.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => (c.id === adj ? ({ ...c, transitionOut: { type: "dissolve", duration: 12 } } as unknown as Clip) : c)) })) };
    for (let f = 0; f < 30; f++) expect(() => planFrame(saved, f)).not.toThrow();
  });

  it("goes with the cut an overwrite covers", () => {
    let p = run(fresh(), media(0, 2), media(2, 2, { in: 5 }));
    const { id } = main(p).clips[0];
    p = run(p, ["set_transition", { clip_id: id, type: "dissolve", duration: 0.5 }], media(1, 3, { in: 10, track_id: main(p).id }));
    expect(byId(p, id).duration).toBe(30);
    expect(byId(p, id).transitionOut).toBeUndefined();
  });

  it("carries each side's canvas fill", () => {
    let p = run({ ...fresh(), width: 1080, height: 1920 }, media(0, 2, { fit: "blur" }), media(2, 2, { in: 5 }));
    p = run(p, ["set_canvas_fill", { clip_ids: [main(p).clips[1].id], fill: "color", color: "#ff0000" }], ["set_transition", { clip_id: main(p).clips[0].id, type: "dissolve", duration: 0.5 }]);
    const item = planFrame(p, 60).find((x) => x.kind === "transition")!;
    if (item.kind !== "transition") throw 0;
    for (const side of [item.from, item.to]) {
      if (side.source.kind !== "compound") throw new Error("the side lost its fill");
      expect(side.source.items).toHaveLength(2);
      expect(side).toMatchObject({ x: 0, y: 0, scale: 1, opacity: 1 });
    }
  });
});

describe("batch and captions", () => {
  it("reads $2 as a step in an id argument only", () => {
    const p = run(fresh(), ["batch", { commands: [
      { command: "add_text", args: { text: "$49", start: 0, duration: 2 } },
      { command: "add_text", args: { text: "$1", start: 3, duration: 2 } },
      { command: "set_animation", args: { clip_id: "$1", slot: "in", type: "pop" } },
      { command: "set_param", args: { clip_ids: ["$2"], path: "opacity", value: 0.5 } },
    ] }]);
    expect(of(p, "text").map((c) => [c.text, c.opacity, !!c.animIn])).toEqual([["$49", 1, true], ["$1", 0.5, false]]);
  });

  it("knows every argument that takes a clip or track id", () => {
    // A new command's id argument named another way would not take "$1".
    const missed: string[] = [];
    const walk = (s: JsonSchema, at: string, key = "") => {
      for (const [k, v] of Object.entries(s.properties ?? {})) walk(v, `${at}.${k}`, k);
      if (s.items) walk(s.items, at, key);
      if (/\b(clip|track)('s)? id\b/i.test(s.description ?? "") && s.type !== "object" && !s.enum && !ID_ARGUMENT.test(key)) missed.push(at);
    };
    for (const c of COMMANDS) walk(c.input, c.name);
    expect(missed.filter((m) => !/\.path$/.test(m))).toEqual([]);
  });

  it("replace_caption_text keeps the highlight on its word", () => {
    let p = run(fresh(), ["add_captions", { captions: [{ start: 0, end: 2, text: "our big sale" }] }], ["highlight_words", { words: ["sale"], color: "#ff0000" }]);
    p = run(p, ["replace_caption_text", { find: "big", replace: "enormous" }]);
    const c = of(p, "text")[0];
    expect(c.style.runs.map((r: A) => c.text.slice(r.start, r.end))).toEqual(["sale"]);
  });
});

describe("the end of the file", () => {
  it("refuses an in point past it", () => {
    expect(() => run(fresh(), media(0, 2, { in: 25 }))).toThrow(/past the end of talk\.mp4 \(20 s\)/);
  });

  it("is after every frame of a retimed clip, and a clip slowed back is as long as it was", () => {
    const p = run(fresh(), media(0, 20), ["add_media_clip", { asset_id: "a2", start: 0 }]);
    const v = of(p, "video")[0], a = of(p, "audio")[0];
    const fast = byId(run(p, ["set_speed", { clip_id: v.id, speed: 7 }]), v.id) as unknown as VideoClip;
    expect(sourceTimeAt(fast, clipEnd(fast) - 1, p.fps)).toBeLessThan(20);
    expect(byId(run(p, ["set_speed", { clip_id: a.id, speed: 50 }], ["set_speed", { clip_id: a.id, speed: 1 }]), a.id).duration).toBe(a.duration);
    // A ramp reads a hair less than the whole file; backward and at one speed again, no frame is lost.
    const back = run(p, ["set_reverse", { clip_id: v.id, reverse: true }], ["set_speed_curve", { clip_id: v.id, preset: "montage" }], ["set_speed_curve", { clip_id: v.id, preset: "none" }]);
    expect(byId(back, v.id).duration).toBe(v.duration);
  });
});

describe("sound", () => {
  it("detach_audio takes the volume's and the pan's keyframes", () => {
    let p = run(fresh(), media(0, 4));
    const { id } = main(p).clips[0];
    p = run(p, ["add_keyframe", { clip_id: id, path: "volume", at: 0, value: 1 }], ["add_keyframe", { clip_id: id, path: "volume", at: 3.9, value: 0 }], ["add_keyframe", { clip_id: id, path: "pan", at: 0, value: -1 }]);
    const q = run(p, ["detach_audio", { clip_id: id }]);
    expect(heard(q, 3)).toEqual(heard(p, 3));
    expect(Object.keys(of(q, "audio")[0].keyframes!)).toEqual(["volume", "pan"]);
  });

  it("a video's detached sound is retimed with it", () => {
    let p = run(fresh(), media(0, 4), media(4, 4, { in: 8 }));
    const { id } = main(p).clips[0];
    p = run(p, ["detach_audio", { clip_id: id }]);
    const at = (q: Project) => [byId(q, id), of(q, "audio")[0]].map((c) => [c.start, c.duration, c.in, c.speed, !!c.reverse, c.speedCurve?.points.length]);
    for (const step of [["set_speed", { speed: 2 }], ["set_speed", { speed: 0.5 }], ["set_speed_curve", { preset: "montage" }], ["set_reverse", { reverse: true }]] as [string, A][]) {
      const q = run(p, [step[0], { clip_id: id, ...step[1] }]);
      const [picture, sound] = at(q);
      expect(sound, step[0]).toEqual(picture);
      expect(q, step[0]).not.toEqual(p);
    }
  });

  it("later shots, their sounds and the titles on them ripple once", () => {
    let p = run(fresh(), media(0, 3), media(3, 3, { in: 6 }), media(6, 3, { in: 12 }));
    const ids = main(p).clips.map((c) => c.id);
    p = run(p, ...ids.map((clip_id): [string, A] => ["detach_audio", { clip_id }]), ["add_text", { text: "t", start: 3.5, duration: 1 }]);
    for (const speed of [2, 0.5]) {
      const q = run(p, ["set_speed", { clip_id: ids[0], speed }]);
      expect(lostSync(p, q)).toEqual([]);
      expect(of(q, "text")[0].start - byId(q, ids[1]).start).toBe(15);
    }
  });

  it("a filter pasted onto a compound clip, which takes none, leaves nothing behind", () => {
    let p = run(fresh(), media(0, 2), media(3, 2, { in: 5 }));
    const [a, b] = main(p).clips.map((c) => c.id);
    p = run(p, ["set_audio_filter", { clip_ids: [a], type: "highpass", cutoff: 600 }], ["add_keyframe", { clip_id: a, path: "highpass.cutoff", at: 1, value: 900 }], ["set_param", { clip_ids: [a], path: "volume", value: 0.5 }], ["create_compound_clip", { clip_ids: [b] }]);
    const { id } = of(p, "compound")[0];
    const q = byId(run(p, ["paste_attributes", { source_clip_id: a, clip_ids: [id], groups: ["audio"] }]), id);
    expect([q.volume, q.highpass, q.keyframes?.["highpass.cutoff"]]).toEqual([0.5, undefined, undefined]);
  });

  it("a song repeats up to the very end of its clip", () => {
    const p = run(fresh(), ["add_media_clip", { asset_id: "a1", start: 0, duration: 8 }]);
    const q = run(p, ["cut_music", { clip_id: of(p, "audio")[0].id, from: 4, to: 8, snap: "none", repeat: 2 }]);
    expect(of(q, "audio").map((c) => [c.start, c.duration])).toEqual([[0, 240], [240, 120], [360, 120]]);
  });

  it("a J or L cut's sound keeps its lead at a new speed, and what cannot follow is said", () => {
    let p = run(fresh(), media(0, 4, { in: 2 }), media(4, 4, { in: 10 }));
    const [first, second] = main(p).clips;
    p = run(p, ["jl_cut", { clip_id: first.id, by: 0.5 }]);
    const q = run(p, ["set_speed", { clip_id: second.id, speed: 2 }]);
    expect(lostSync(p, q)).toEqual([]);
    const sounds = (x: Project) => (of(x, "audio") as unknown as AudioClip[]).sort((a, b) => a.start - b.start);
    const [a, b] = sounds(q);
    expect(b.speed).toBe(2);
    expect(b.start).toBeLessThanOrEqual(clipEnd(a));
    // The source second under the picture is the one under its sound.
    const v = byId(q, second.id) as unknown as VideoClip;
    expect(b.in + ((v.start - b.start) / 30) * 2).toBeCloseTo(v.in, 5);
    const locked = run(p, ["update_track", { track_id: p.tracks.find((t) => t.clips.some((c) => c.id === sounds(p)[1].id))!.id, locked: true }]);
    const report: CommandReport = {};
    runAgentCommand(locked, "set_speed", { clip_id: second.id, speed: 2 }, report);
    expect(report.notes?.join()).toMatch(/no longer plays at its picture's speed/);
  });

  it("cut_ranges finds the range in a reversed and in a ramped clip", () => {
    const p = run(fresh(), media(0, 6, { in: 2 }));
    const { id } = main(p).clips[0];
    for (const step of [["set_reverse", { reverse: true }], ["set_speed_curve", { preset: "montage" }]] as [string, A][]) {
      const q = run(p, [step[0], { clip_id: id, ...step[1] }]);
      const cut = run(q, ["cut_ranges", { clip_id: id, ranges: [{ start: 4, end: 5 }], ripple: true }]);
      const left = of(cut, "video").map((c) => sourceRange(c as unknown as VideoClip, p.fps));
      expect(left, step[0]).toHaveLength(2);
      // A curve's frames read up to several source frames each.
      for (const [lo, hi] of left) expect(hi <= 4.2 || lo >= 4.8, `${step[0]} keeps ${lo}..${hi}`).toBe(true);
      expect(Math.max(...left.map(([lo, hi]) => (hi <= 4.2 ? hi : 8 - lo)))).toBeGreaterThan(1.8);
    }
  });
});

describe("locked tracks", () => {
  const locked = () => {
    let p = run(fresh(), media(0, 4), media(4, 4, { in: 8 }));
    p = run(p, ["add_text", { text: "above", start: 0, duration: 4 }], ["update_track", { track_id: main(p).id, locked: true }]);
    return { p, id: main(p).clips[0].id, track: main(p).id };
  };
  it("refuse every command that would change their clips, naming the track", () => {
    const { p, id, track } = locked();
    const steps: [string, A][] = [
      media(1, 1, { track_id: track }), ["set_speed", { clip_id: id, speed: 2 }], ["slip_clip", { clip_id: id, by: 1 }], ["freeze_frame", { clip_id: id, at: 1 }], ["set_transition", { clip_id: id, type: "dissolve" }],
      ["set_reverse", { clip_id: id, reverse: true }], ["detach_audio", { clip_id: id }], ["set_param", { clip_ids: [id], path: "opacity", value: 0.5 }], ["set_crop", { clip_ids: [id], left: 0.2 }], ["add_slideshow", { asset_ids: ["v1"], start: 0, seconds_each: 1, track_id: track }],
      ["set_speed_curve", { clip_id: id, preset: "montage" }], ["set_filter", { clip_id: id, type: "noir" }], ["set_colorize", { clip_ids: [id] }], ["set_chroma_key", { clip_ids: [id], color: "#00ff00" }], ["set_blend", { clip_ids: [id], mode: "screen" }], ["set_track_matte", { clip_id: id, matte_clip_id: "above" }],
      ["set_wiggle", { clip_ids: [id], target: "position", amplitude: 4 }], ["set_uniform_scale", { clip_ids: [id], uniform: false }], ["set_preserve_pitch", { clip_id: id, preserve: false }],
    ];
    const through = steps.filter(([name, a]) => {
      try { return run(p, [name, a]) !== p; } catch (e) { if (!(e instanceof LockedTrackError)) throw new Error(`${name}: ${(e as Error).message}`); return false; }
    });
    expect(through.map(([name]) => name)).toEqual([]);
    expect(() => run(p, ["set_speed", { clip_id: id, speed: 2 }])).toThrow(`edit_track {action: "update", track_id: "${track}", locked: false}`);
  });

  it("let a clip land elsewhere, a batch unlock them, and a frame rate change", () => {
    const { p, id, track } = locked();
    const q = run(p, media(20, 1));
    expect(main(q).clips).toEqual(main(p).clips);
    expect(clips(q)).toHaveLength(4);
    expect(byId(run(p, ["batch", { commands: [{ command: "update_track", args: { track_id: track, locked: false } }, { command: "set_speed", args: { clip_id: id, speed: 2 } }] }]), id).speed).toBe(2);
    expect(byId(run(p, ["set_project", { fps: "60" }]), id).duration).toBe(240);
  });

  it("refuse a caption replacement on them", () => {
    const p = run(fresh(), ["add_captions", { captions: [{ start: 0, end: 2, text: "big sale" }] }]);
    const track = p.tracks.find((t) => t.clips.length)!.id;
    expect(() => run(p, ["update_track", { track_id: track, locked: true }], ["replace_caption_text", { find: "big", replace: "huge" }])).toThrow(LockedTrackError);
  });
});

describe("a new frame rate", () => {
  it("retimes a callout's glide and a marker's length, one key a frame", () => {
    let p = run(fresh(), media(0, 10));
    p = run(p, ["add_callout", { clip_id: main(p).clips[0].id, region: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, at: 0, duration: 6, to: [{ region: { x: 0.6, y: 0.6, w: 0.2, h: 0.2 }, at: 4 }] }], ["add_marker", { at: 1, duration: 2 }]);
    const last = (q: Project) => clips(q).map((c) => (c as A).anchor).find(Boolean).keys.at(-1).f / (q.fps.num / q.fps.den);
    const q = setFps(p, { num: 60, den: 1 });
    expect(last(q)).toBeCloseTo(last(p), 1);
    expect(q.markers[0].duration).toBe(120);
    // A step is two keys a frame apart; at half the rate both fall on one.
    const stepped = run(p, ["set_param", { clip_ids: [main(p).clips[0].id], path: "opacity", value: 0.5, at: 1.0333, hold: true }]);
    const keys = byId(setFps(stepped, { num: 15, den: 1 }), main(p).clips[0].id).keyframes!.opacity;
    expect(keys.every((k, i) => !i || k.f > keys[i - 1].f)).toBe(true);
    expect(keys.at(-1)!.v).toBe(0.5);
  });
});

describe("ids", () => {
  it("a frozen frame does not share its clip's inserts", () => {
    let p = run(fresh(), media(0, 4));
    const { id } = main(p).clips[0];
    p = run(p, ["add_audio_insert", { clip_id: id, type: "gate" }], ["freeze_frame", { clip_id: id, at: 2 }]);
    const ids = clips(p).flatMap((c) => ((c as A).inserts ?? []).map((i: A) => i.id));
    expect(ids.length).toBeGreaterThan(0);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("breaking one of two uses of a compound leaves no clip id twice, and pins follow", () => {
    let p = run(fresh(), media(0, 4));
    const shot = main(p).clips[0].id;
    p = run(p, ["add_callout", { clip_id: shot, region: { x: 0.1, y: 0.1, w: 0.2, h: 0.2 }, at: 0, duration: 3 }]);
    p = run(p, ["create_compound_clip", { clip_ids: clips(p).map((c) => c.id) }]);
    p = run(p, ["duplicate_clips", { clip_ids: [of(p, "compound")[0].id] }]);
    p = run(p, ["break_compound_clip", { clip_id: of(p, "compound")[0].id }]);
    const all = [...clips(p), ...p.compounds!.flatMap((k) => k.tracks.flatMap((t) => t.clips))].map((c) => c.id);
    expect(new Set(all).size).toBe(all.length);
    const here = new Set(clips(p).map((c) => c.id));
    const pins = clips(p).flatMap((c) => ((c as A).anchor ? [(c as A).anchor.clipId as string] : []));
    expect(pins.length).toBeGreaterThan(0);
    expect(pins.every((x) => here.has(x))).toBe(true);
  });

  it("a title asked onto an audio track is refused in words", () => {
    const p = run(fresh(), ["add_media_clip", { asset_id: "a1", start: 0 }]);
    const track_id = p.tracks.find((t) => t.kind === "audio" && t.clips.length)!.id;
    for (const step of [["add_counter", { from: 0, to: 9 }], ["add_text", { text: "x" }], ["add_shape", { kind: "ellipse" }], ["add_media_clip", { asset_id: "v1" }]] as [string, A][])
      expect(() => run(p, [step[0], { ...step[1], start: 0, duration: 2, track_id }]), step[0]).toThrow(/is an audio track/);
  });
});

describe("compound clips keep what is heard", () => {
  const two = (over: A) => {
    let p = run(fresh(), media(0, 4), ["add_track", { kind: "video" }]);
    const top = p.tracks.find((t) => t.kind === "video" && !t.clips.length)!.id;
    p = run(p, media(0, 4, { in: 8, track_id: top }));
    const q = { ...p, tracks: p.tracks.map((t) => (t.main ? { ...t, ...over.main } : t.id === top ? { ...t, ...over.top } : t)) };
    return { p: q, ids: of(q, "video").map((c) => c.id) };
  };
  it("through its track's volume, pan and solo, in and out again", () => {
    for (const over of [{ main: { volume: 0.5 }, top: { volume: 0.8 } }, { main: { pan: -0.5, solo: true }, top: {} }, { main: {}, top: { solo: true } }, { main: {}, top: { muted: true } }]) {
      const { p, ids } = two(over);
      const made = run(p, ["create_compound_clip", { clip_ids: ids }]);
      expect(heard(made, 1), JSON.stringify(over)).toEqual(heard(p, 1));
      const broken = run(made, ["break_compound_clip", { clip_id: of(made, "compound")[0].id }]);
      expect(heard(broken, 1), `broken ${JSON.stringify(over)}`).toEqual(heard(p, 1));
    }
  });
  it("and refuses to put a sound on a muted track", () => {
    const { p, ids } = two({ main: { muted: true }, top: {} });
    expect(() => run(p, ["create_compound_clip", { clip_ids: ids }])).toThrow(/would fall silent/);
  });
});

describe("opening a file", () => {
  const saved = () => JSON.parse(JSON.stringify(run(fresh(), media(0, 4), ["add_text", { text: "x", start: 0, duration: 2 }]))) as A;
  const mainOf = (j: A) => j.tracks.find((t: A) => t.main);
  it("mends a frame rate of 0, an id used twice and a scale that is no number", () => {
    const j = saved();
    j.fps = { num: 0, den: 1 };
    const first = mainOf(j).clips[0];
    first.transform.scale = "big";
    mainOf(j).clips.push({ ...first, start: 200 });
    const p = normalizeProject(j);
    expect(p.fps.num / p.fps.den).toBeGreaterThan(0);
    const ids = clips(p).map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(byId(p, first.id)).toMatchObject({ start: 0, transform: { scale: 1 } });
  });
  it("keeps a callout's mask that reaches past the frame", () => {
    const mask = { shape: "rectangle", x: 1.6, y: -1.3, width: 2.4, height: 0.004, rotation: 0, feather: 0, invert: true };
    expect(cleanMask(mask)).toMatchObject(mask);
  });
});

it("cinematic bars that slide in and out over half the clip each keep one key a frame", () => {
  const p = run(fresh(), media(0, 5), ["add_cinematic_bars", { animate_in: 4, animate_out: 4 }]);
  const keys = Object.values(of(p, "adjustment")[0].keyframes!)[0].map((k) => k.f);
  expect(keys.every((f, i) => !i || f > keys[i - 1])).toBe(true);
});
