import { afterEach, describe, expect, it, vi } from "vitest";
import { COMMANDS, describeProject, PLAIN_COMMANDS, runAgentCommand, runCommand, type CommandReport } from "./commands";
import { handleMcp, listTools, offeredTools, plainTools, type McpHost } from "./mcp";
import { CORE_TOOLS, TOOL_GROUPS, UNLISTED } from "./mcpGuide";
import { createProject } from "./project/defaults";
import type { Clip, Project } from "./project/types";

/** The same ids for the same edits, so two ways to one result compare whole. */
function counted<T>(run: () => T): T {
  let n = 0;
  const spy = vi.spyOn(crypto, "randomUUID").mockImplementation(() => `${String(++n).padStart(10, "0")}-0000-0000-0000-000000000000`);
  try {
    return run();
  } finally {
    spy.mockRestore();
  }
}
afterEach(() => vi.restoreAllMocks());

const ids: Record<string, string> = {};
/** Two shots that touch on the main track, a third, a title, a shape, a
 * song, a grade, a caption and a marker. */
const film: Project = counted(() => {
  let p: Project = { ...createProject(), assets: [
    { id: "a1", kind: "video", name: "talk.mp4", src: "talk.mp4", duration: 60, width: 1920, height: 1080, hasVideo: true, hasAudio: true },
    { id: "a2", kind: "audio", name: "song.mp3", src: "song.mp3", duration: 60, hasAudio: true },
  ] as Project["assets"], luts: [{ id: "a3", name: "Film", src: "film.cube", size: 33 }] as Project["luts"] };
  const add = (key: string, name: string, args: object) => {
    const had = new Set(clipsOf(p).map((c) => c.id));
    p = runCommand(p, name, args);
    ids[key] = clipsOf(p).find((c) => !had.has(c.id))!.id;
  };
  add("v1", "add_media_clip", { asset_id: "a1", start: 0, in: 5, duration: 4 });
  add("v2", "add_media_clip", { asset_id: "a1", start: 4, in: 20, duration: 4 });
  add("v3", "add_media_clip", { asset_id: "a1", start: 8, in: 40, duration: 4 });
  add("grade", "add_adjustment_clip", { start: 0, duration: 12 });
  add("title", "add_text", { text: "{n} users", start: 1, duration: 3 });
  add("shape", "add_shape", { kind: "rectangle", start: 5, duration: 2 });
  add("song", "add_media_clip", { asset_id: "a2", start: 0, duration: 12 });
  add("caption", "add_captions", { captions: [{ start: 0, end: 2, text: "free today" }] });
  p = runCommand(p, "add_marker", { at: 3, label: "Drop" });
  p = runCommand(p, "add_keyframe", { clip_id: ids.v1, path: "opacity", at: 1, value: 0.5 });
  return p;
});
function clipsOf(p: Project): Clip[] {
  return p.tracks.flatMap((t) => t.clips);
}
const { v1, v2, v3, grade, title, shape, song } = ids;
const marker = film.markers[0].id, songTrack = film.tracks.find((t) => t.clips.some((c) => c.id === song))!.id, main = film.tracks.find((t) => t.clips.some((c) => c.id === v1))!.id;

type Call = [name: string, args: Record<string, unknown>];
/** A merged call, and the older calls it stands for. */
const SAME: [Call, ...Call[]][] = [
  [["edit_track", { action: "add", kind: "audio", name: "Room" }], ["add_track", { kind: "audio", name: "Room" }]],
  [["edit_track", { action: "update", track_id: songTrack, volume: 0.5 }], ["update_track", { track_id: songTrack, volume: 0.5 }]],
  [["edit_track", { action: "delete", track_id: songTrack }], ["delete_track", { track_id: songTrack }]],
  [["set_clip", { clip_ids: [v1, title], enabled: false, name: "Off", label: "blue", group: true }], ["set_clip_enabled", { clip_ids: [v1, title], enabled: false }], ["rename_clip", { clip_ids: [v1, title], name: "Off" }], ["set_clip_label", { clip_ids: [v1, title], label: "blue" }], ["group_clips", { clip_ids: [v1, title] }]],
  [["edit_markers", { delete: { label: "Drop" }, add: [{ at: 5, label: "A" }, { at: 6, label: "B", chapter: true }] }], ["delete_markers", { label: "Drop" }], ["add_marker", { at: 5, label: "A" }], ["add_marker", { at: 6, label: "B", chapter: true }]],
  [["edit_markers", { update: [{ marker_id: marker, at: 4 }] }], ["update_marker", { marker_id: marker, at: 4 }]],
  [["set_keyframes", { clip_ids: [v1], path: "transform.scale", keys: [{ at: 0, value: 1 }, { at: 2, value: 1.4, ease: "easeOut" }] }], ["add_keyframe", { clip_id: v1, path: "transform.scale", at: 0, value: 1 }], ["add_keyframe", { clip_id: v1, path: "transform.scale", at: 2, value: 1.4, ease: "easeOut" }]],
  [["set_keyframes", { clip_ids: [v1], path: "opacity", keys: [{ at: 1, to: 2, ease: "easeIn" }] }], ["move_keyframe", { clip_id: v1, path: "opacity", at: 1, to: 2 }], ["set_keyframe_ease", { clip_id: v1, path: "opacity", at: 2, ease: "easeIn" }]],
  [["set_keyframes", { clip_ids: [v1], path: "opacity", remove_at: [1] }], ["remove_keyframes", { clip_ids: [v1], path: "opacity", at: [1] }]],
  [["set_keyframes", { clip_ids: [v1], clear: true }], ["remove_keyframes", { clip_ids: [v1] }]],
  [["set_picture", { clip_ids: [v1, v2], crop: { left: 0.1 }, flip: { horizontal: true }, blend: "screen", canvas_fill: { fill: "blur" }, border: { width: 4, color: "#ffffff" }, shadow: { blur: 30 }, tilt: { y: 10 }, edge: "mirror", motion_blur: { on: true }, wiggle: { target: "position", amplitude: 6 }, lens: { amount: 75 }, noise_reduction: { amount: 40 } }],
    ["set_crop", { clip_ids: [v1, v2], left: 0.1 }], ["set_flip", { clip_ids: [v1, v2], horizontal: true }], ["set_blend", { clip_ids: [v1, v2], mode: "screen" }], ["set_canvas_fill", { clip_ids: [v1, v2], fill: "blur" }], ["set_border", { clip_ids: [v1, v2], width: 4, color: "#ffffff" }], ["set_shadow", { clip_ids: [v1, v2], blur: 30 }], ["set_tilt", { clip_ids: [v1, v2], y: 10 }], ["set_edge_mode", { clip_ids: [v1, v2], edge: "mirror" }], ["set_motion_blur", { clip_ids: [v1, v2], on: true }], ["set_wiggle", { clip_ids: [v1, v2], target: "position", amplitude: 6 }], ["set_lens", { clip_ids: [v1, v2], amount: 75 }], ["set_noise_reduction", { clip_ids: [v1, v2], amount: 40 }]],
  [["set_picture", { clip_ids: [shape], shape: { color: "#ff0000" }, uniform_scale: false }], ["set_uniform_scale", { clip_ids: [shape], uniform: false }], ["set_shape", { clip_ids: [shape], color: "#ff0000" }]],
  [["set_color", { clip_ids: [grade, v1], filter: { type: "teal", intensity: 0.5 }, lut: { lut_id: "a3" }, adjust: { contrast: 10 }, hsl: [{ band: "red", hue: 5 }], curves: [{ channel: "luma", points: [[0, 0], [1, 0.9]] }], wheels: [{ wheel: "lift", b: 10 }], colorize: { color: "#ffb347" } }],
    ...[grade, v1].map((clip_id): Call => ["set_filter", { clip_id, type: "teal", intensity: 0.5 }]), ...[grade, v1].map((clip_id): Call => ["apply_lut", { clip_id, lut_id: "a3" }]), ["set_param", { clip_ids: [grade, v1], path: "adjust.contrast", value: 10 }], ...[grade, v1].map((clip_id): Call => ["set_hsl", { clip_id, band: "red", hue: 5 }]), ...[grade, v1].map((clip_id): Call => ["set_curve", { clip_id, channel: "luma", points: [[0, 0], [1, 0.9]] }]), ...[grade, v1].map((clip_id): Call => ["set_color_wheel", { clip_id, wheel: "lift", b: 10 }]), ["set_colorize", { clip_ids: [grade, v1], color: "#ffb347" }]],
  [["set_sound", { clip_ids: [song], cleanup: "dialog_cleanup", pitch: 2, compressor: { preset: "voice" }, filter: { type: "lowpass", cutoff: 400 }, reverb: { preset: "hall" }, echo: { time: 0.3 }, tape_stop: { duration: 0.8 }, channel_fill: "left" }],
    ["set_dynamics", { clip_id: song, preset: "dialog_cleanup" }], ["set_pitch", { clip_ids: [song], semitones: 2 }], ["set_compressor", { clip_ids: [song], preset: "voice" }], ["set_audio_filter", { clip_ids: [song], type: "lowpass", cutoff: 400 }], ["set_reverb", { clip_ids: [song], preset: "hall" }], ["set_echo", { clip_ids: [song], time: 0.3 }], ["set_tape_stop", { clip_ids: [song], duration: 0.8 }], ["set_channel_fill", { clip_ids: [song], fill: "left" }]],
  [["set_sound", { clip_ids: [v1], voice_preset: "radio" }], ["apply_voice_preset", { clip_ids: [v1], preset: "radio" }]],
  [["set_sound", { track_id: songTrack, cleanup: "dialog_cleanup" }], ["add_audio_insert", { track_id: songTrack, preset: "dialog_cleanup" }]],
  [["split", { clip_id: v1, source_times: [6, 7] }], ["split_at_times", { clip_id: v1, times: [6, 7] }]],
  [["trim_clip", { clip_id: v1, mode: "roll", to: 5 }], ["roll_edit", { clip_id: v1, to: 5 }]],
  [["trim_clip", { clip_id: v1, by: 1 }], ["slip_clip", { clip_id: v1, by: 1 }]],
  [["trim_clip", { clip_id: v1, mode: "trim", edge: "end", to: 3 }], ["trim_clip", { clip_id: v1, edge: "end", to: 3 }]],
  [["delete_clips", { start: 2, end: 5, ripple: true }], ["lift_range", { start: 2, end: 5, ripple: true }]],
  [["edit_compound", { action: "create", clip_ids: [v1, v2], name: "Open" }], ["create_compound_clip", { clip_ids: [v1, v2], name: "Open" }]],
  [["set_speed", { clip_id: v3, speed: 2, reverse: true, preserve_pitch: false, frame_blending: true, freeze: { at: 9, duration: 1 } }], ["set_speed", { clip_id: v3, speed: 2 }], ["set_reverse", { clip_id: v3, reverse: true }], ["set_preserve_pitch", { clip_id: v3, preserve: false }], ["set_frame_blending", { clip_ids: [v3], on: true }], ["freeze_frame", { clip_id: v3, at: 9, duration: 1 }]],
  [["set_speed", { clip_id: v3, speed: 0.25, optical_flow: true }], ["set_speed", { clip_id: v3, speed: 0.25 }], ["set_frame_blending", { clip_ids: [v3], on: true, method: "flow" }]],
  [["set_speed", { clip_id: v3, speed: 0.5, optical_flow: false }], ["set_speed", { clip_id: v3, speed: 0.5 }], ["set_frame_blending", { clip_ids: [v3], on: false }]],
  [["set_speed", { clip_id: v3, curve: { preset: "hero" } }], ["set_speed_curve", { clip_id: v3, preset: "hero" }]],
  [["set_speed", { clip_id: v3, ramp: { at: 10, moment: "slow" } }], ["set_speed_ramp", { clip_id: v3, at: 10, moment: "slow" }]],
  [["align_clips", { clip_ids: [title], frame: "fit", align: "top", margin: 0.05 }], ["frame_clips", { clip_ids: [title], mode: "fit" }], ["align_clips", { clip_ids: [title], align: "top", margin: 0.05 }]],
  [["align_clips", { clip_ids: [title, shape, v1], distribute: "horizontal" }], ["distribute_clips", { clip_ids: [title, shape, v1], axis: "horizontal" }]],
  [["set_mask", { clip_ids: [v1], matte: { matte_clip_id: title } }], ["set_track_matte", { clip_id: v1, matte_clip_id: title }]],
  [["add_text", { text: "{n}%", start: 20, duration: 3, counter: { from: 0, to: 40 } }], ["add_text", { text: "{n}%", start: 20, duration: 3 }], ["set_counter", { clip_id: "$new", from: 0, to: 40 }]],
  [["set_text", { clip_ids: [title], style: { size: 90 }, counter: { from: 0, to: 12 } }], ["set_text", { clip_ids: [title], style: { size: 90 } }], ["set_counter", { clip_id: title, from: 0, to: 12 }]],
  [["set_caption_look", { look: "pop", replace_text: { find: "today", replace: "now" }, highlight_words: { words: ["free"] } }], ["replace_caption_text", { find: "today", replace: "now" }], ["set_caption_look", { look: "pop" }], ["highlight_words", { words: ["free"] }]],
  [["set_brand", { primary: "#1f6feb", apply_to: { clip_ids: [title], role: "headline" } }], ["set_brand", { primary: "#1f6feb" }], ["apply_brand", { clip_ids: [title], role: "headline" }]],
  [["set_transition", { clip_ids: [v1, v2], type: "dissolve", duration: 0.5 }], ["set_transition", { clip_id: v1, type: "dissolve", duration: 0.5 }], ["set_transition", { clip_id: v2, type: "dissolve", duration: 0.5 }]],
  [["set_transition", { every_cut: true, type: "dissolve", duration: 0.5 }], ["apply_default_transitions", { kind: "video", type: "dissolve", duration: 0.5 }]],
];

const run = (calls: Call[], runner: typeof runCommand) =>
  counted(() => calls.reduce((p, [name, args]) => {
    const made = args.clip_id === "$new" ? clipsOf(p).find((c) => !clipsOf(film).some((x) => x.id === c.id))!.id : args.clip_id;
    return runner(p, name, made === undefined ? args : { ...args, clip_id: made });
  }, film));

describe("merged tools", () => {
  it.each(SAME.map((s) => [`${s[0][0]} ${Object.keys(s[0][1]).filter((k) => !/^clip_ids?$/.test(k)).join(", ")}`, s] as const))("%s does what the older commands did, for a person and for an agent", (_, [merged, ...older]) => {
    for (const runner of [runCommand, runAgentCommand]) {
      const done = run([merged], runner);
      expect(done).not.toEqual(film);
      expect(done).toEqual(run(older, runner));
    }
  });

  it("clears effects with type none, and matches a move to its old command", () => {
    const glow = runCommand(film, "add_effect", { clip_id: v1, type: "glow" });
    expect(runCommand(glow, "add_effect", { clip_id: v1, type: "none" })).toEqual(runCommand(glow, "edit_effects", { clip_id: v1, action: "clear" }));
    const two = counted(() => runCommand(film, "add_track", { kind: "video", name: "Over" })), over = two.tracks.find((t) => t.name === "Over")!.id, titles = two.tracks.find((t) => t.clips.some((c) => c.id === title))!.id;
    expect(runCommand(two, "edit_track", { action: "move", track_id: over, below_track_id: titles })).toEqual(runCommand(two, "move_track", { track_id: over, below_track_id: titles }));
  });

  it("names the part that failed, and says what a call lacks", () => {
    const says = (name: string, args: object) => {
      try { runCommand(film, name, args); } catch (e) { return (e as Error).message; }
      return "";
    };
    expect(says("set_picture", { clip_ids: [v1], shape: { color: "#fff" } })).toMatch(/^shape: /);
    expect(says("set_picture", { clip_ids: [v1] })).toMatch(/^give at least one of crop, flip/);
    expect(says("set_picture", { clip_ids: [v1], border: { colour: "#fff" } })).toContain("did you mean color?");
    expect(says("edit_track", { action: "add" })).toMatch(/^add: .*kind is required/);
    expect(says("split", {})).toMatch(/at is required.*source_times/);
    expect(says("set_transition", { type: "dissolve" })).toContain("every_cut");
    expect(says("set_transition", { clip_id: v1, type: "dissolve", audio: true })).toContain("every_cut");
    expect(says("set_sound", { track_id: songTrack, pitch: 2 })).toContain("track_id goes with cleanup");
    expect(says("edit_markers", { update: [{ marker_id: "nope", at: 1 }] })).toMatch(/^update\[0\]: /);
  });

  it("reports what a new title covered once", () => {
    const report: CommandReport = {}, track_id = film.tracks.find((t) => t.clips.some((c) => c.id === title))!.id;
    runCommand(film, "add_text", { text: "{n}", start: 1, duration: 1, track_id, counter: { from: 0, to: 3 } }, report);
    expect(report.overwritten?.map((o) => o.id)).toEqual([title]);
  });

  it("runs in a batch and in a compound, and takes the older names there too", () => {
    const batch = (commands: { command: string; args: object }[]) => counted(() => runAgentCommand(film, "batch", { commands }));
    expect(batch([{ command: "set_picture", args: { clip_ids: [v1], blend: "screen" } }, { command: "set_color", args: { clip_ids: [v1], filter: { type: "teal" } } }]))
      .toEqual(batch([{ command: "set_blend", args: { clip_ids: [v1], mode: "screen" } }, { command: "set_filter", args: { clip_id: v1, type: "teal" } }]));
    const nested = counted(() => runCommand(film, "edit_compound", { action: "create", clip_ids: [v1, v2] })), compound_id = nested.compounds![0].id, inner = nested.compounds![0].tracks.flatMap((t) => t.clips)[0].id;
    expect(runCommand(nested, "edit_compound", { compound_id, command: "set_picture", args: { clip_ids: [inner], blend: "screen" } }))
      .toEqual(runCommand(nested, "edit_compound", { compound_id, command: "set_blend", args: { clip_ids: [inner], mode: "screen" } }));
  });
});

// ---- the app's side: routes, and which tools are listed --------------------------

function mcp(over: Partial<McpHost> = {}) {
  const calls: [string, unknown][] = [];
  const h: Record<string, any> & { project: Project } = {
    project: film, name: "OpenFrame", version: "0", calls,
    exec(name: string, args: unknown) {
      calls.push([name, args]);
      if (COMMANDS.some((c) => c.name === name)) h.project = runAgentCommand(h.project, name, args);
      return describeProject(h.project);
    },
    describe: () => describeProject(h.project), projectJson: () => h.project,
    ai: async (tool: string, target: unknown, options: unknown) => { calls.push([tool, { target, options }]); return {}; },
    frame: async (at: number) => { calls.push(["frame", at]); return "iVBOR"; },
    listProjects: async () => [{ id: "p1", name: "Trip", updatedAt: 1, duration: 3, width: 1920, height: 1080 }],
    openProject: async (id: string) => { calls.push(["open", id]); return describeProject(h.project); },
    newProject: async () => describeProject((h.project = createProject())),
    exportFrame: async (o: unknown) => { calls.push(["exportFrame", o]); return { path: "cover.jpg" }; },
    exportProjects: async (o: unknown) => { calls.push(["exportProjects", o]); return { state: "done" }; },
    undo: () => { calls.push(["undo", 0]); return describeProject(h.project); }, redo: () => { calls.push(["redo", 0]); return describeProject(h.project); },
    exportStatus: () => ({ state: "done", path: "x.mp4" }),
    ...over,
  };
  return h as unknown as McpHost & { calls: typeof calls; project: Project };
}
const ask = async (h: McpHost, name: string, args: object = {}) => {
  const r = (await handleMcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, h))!;
  const res = r.result as { content: { text: string }[]; isError?: boolean } | undefined;
  return { error: res?.isError ? res.content[0].text : r.error?.message, text: res?.content[0]?.text ?? "" };
};

describe("which tools are listed", () => {
  const every = listTools().map((t) => t.name), listed = TOOL_GROUPS.flatMap((g) => g.tools);

  it("files every tool once: in TOOL_GROUPS, or in UNLISTED with what replaced it", () => {
    // A new tool: add its name to a group in TOOL_GROUPS (mcpGuide.ts).
    expect([...listed, ...Object.keys(UNLISTED)].sort()).toEqual([...every].sort());
    expect(new Set(listed).size).toBe(listed.length);
    // What replaced it is a listed tool, and the words after it its parameters.
    for (const [old, now] of Object.entries(UNLISTED)) if (now) {
      const [name, ...words] = now.split(" "), t = listTools().find((x) => x.name === name)!;
      expect(listed, old).toContain(name);
      const params = Object.keys(t.inputSchema.properties!);
      if (words.length && now !== "open_project with nothing given") expect(words.some((w) => params.includes(w)), `${old}: ${now}`).toBe(true);
    }
    expect(CORE_TOOLS.filter((n) => !listed.includes(n))).toEqual([]);
  });

  it("offers them by default, core on request, and every name with full", () => {
    expect(offeredTools().map((t) => t.name)).toEqual([listed[0], "call_tool", ...listed.slice(1)]);
    expect(offeredTools("full").map((t) => t.name)).toEqual(every);
    const size = (l: unknown) => JSON.stringify(l).length;
    expect(size(offeredTools())).toBeLessThan(size(offeredTools("full")) * 0.62);
  });

  it("spells out the fields of every object a call takes, or names where in the same tool they are", () => {
    type S = { type?: string; description?: string; properties?: Record<string, S>; items?: S };
    const lost: string[] = [];
    for (const set of ["listed", "core", "full"] as const) for (const t of offeredTools(set)) {
      const spelled = new Set<string>(), named: [string, string][] = [];
      const walk = (s: S, own: S | undefined, at: string, key: string) => {
        if (s.properties) spelled.add(key);
        else if (own?.properties) named.push([at, /\(the fields of (.+)\)$/.exec(s.description ?? "")?.[1] ?? ""]);
        for (const [k, p] of Object.entries(s.properties ?? {})) walk(p, own?.properties?.[k], `${at}.${k}`, k);
        if (s.items) walk(s.items, own?.items, `${at}[]`, key);
      };
      walk(t.inputSchema as S, listTools().find((x) => x.name === t.name)?.inputSchema as S | undefined, `${set} ${t.name}`, "");
      for (const [at, where] of named) if (where !== "add_text's style" && !spelled.has(where)) lost.push(`${at}: ${where}`);
    }
    expect(lost).toEqual([]);
  });

  it("keeps the short schemas for the app's own assistant", () => {
    const trim = plainTools().find((t) => t.name === "trim_clip")!, describe = plainTools().find((t) => t.name === "describe_project")!;
    expect(trim.inputSchema).toBe(PLAIN_COMMANDS.get("trim_clip")!.input);
    expect(trim.inputSchema.properties).not.toHaveProperty("mode");
    expect(describe.inputSchema.properties).not.toHaveProperty("query");
  });

  it("offers a listed name for a misspelled one, and tells an old name's help what it is now", async () => {
    expect((await ask(mcp(), "set_pictures")).error).toContain("did you mean set_picture?");
    expect((await ask(mcp(), "help", { topic: "set_border" })).text).toContain("Now set_picture border.");
    expect((await ask(mcp(), "help", { topic: "detach_audio" })).text).toContain("call_tool");
  });
});

describe("one call for another tool", () => {
  it("turns each merged call into the tool that does it", async () => {
    const cases: [string, object, [string, unknown]][] = [
      ["pin_to_footage", { clip_ids: [title], anchor: { clip_id: v1, x: 0.5, y: 0.4 } }, ["set_anchor", { clip_ids: [title], anchor: { clip_id: v1, x: 0.5, y: 0.4 } }]],
      ["pin_to_footage", { clip_ids: [title], follow: { video_clip_id: v1 } }, ["trackMotion", expect.anything()]],
    ["pin_to_footage", { clip_ids: [v1], follow: { mask: 2 } }, ["trackMotion", expect.anything()]],
      ["clean_up_clip", { clip_id: v1, fix: "noise", strength: 0.5 }, ["reduceNoise", { target: v1, options: { strength: 0.5 } }]],
      ["clean_up_clip", { clip_id: v1, fix: "noise", remove: "steady" }, ["reduceNoise", { target: v1, options: { remove: "steady" } }]],
      ["clean_up_clip", { clip_id: v1, fix: "shake" }, ["stabilizeClip", expect.anything()]],
      ["clean_up_clip", { clip_id: v1, fix: "flicker" }, ["deflickerClip", expect.anything()]],
      ["clean_up_clip", { clip_id: v1, fix: "exposure" }, ["autoAdjustClip", expect.anything()]],
      ["remove_background", { clip_id: v1, color: "#00b140" }, ["set_chroma_key", { clip_ids: [v1], color: "#00b140" }]],
      ["remove_background", { clip_id: v1 }, ["removeBackground", expect.anything()]],
      ["sync_audio", { clip_id: song, video_clip_id: v1, offset: 0 }, ["sync_to_clip", { clip_id: song, to_clip_id: v1, offset: 0 }]],
      ["analyze_music", { clip_id: song, correct: true, bpm: 120, first_downbeat: 0, cues: [{ at: 0, label: "intro" }] }, ["set_music_grid", { clip_id: song, bpm: 120, first_downbeat: 0, sections: [{ at: 0, label: "intro" }] }]],
      ["auto_captions", { captions: [{ start: 1, end: 2, text: "hi" }] }, ["add_captions", { captions: [{ start: 1, end: 2, text: "hi" }], replace: true }]],
      // The look goes on the new captions alone, not over the ones kept.
      ["auto_captions", { captions: [{ start: 1, end: 2, text: "hi" }], look: "pop", y: 0.2, replace: false }, ["add_captions", { captions: [{ start: 1, end: 2, text: "hi" }], look: "pop", y: 0.2, replace: false }]],
      ["preview_frames", { at: 2, max_width: 800 }, ["frame", 2]],
      ["export_video", { frame_at: 2, format: "jpg" }, ["exportFrame", expect.anything()]],
      ["export_video", { project_ids: ["p1"], loudness: -14 }, ["exportProjects", expect.anything()]],
      ["open_project", { project: "Trip" }, ["open", "p1"]],
    ];
    for (const [name, args, want] of cases) {
      const h = mcp(), r = await ask(h, name, args);
      expect(h.calls[0], `${name} ${JSON.stringify(args)}: ${r.error}`).toEqual(want);
    }
  });

  it("answers reads the same way as the tool it stands for", async () => {
    const pairs: [string, object, string, object][] = [
      ["describe_project", { query: "users", kind: "text" }, "find_clips", { query: "users", kind: "text" }],
      ["describe_project", { query: "talk", track_ids: [main] }, "find_clips", { query: "talk", track_id: main }],
      ["open_project", {}, "list_projects", {}],
      ["generate_music", { style: "lofi", length: 20, seed: 7, plan_only: true, loudness: -20 }, "plan_music", { style: "lofi", length: 20, seed: 7 }],
    ];
    for (const [name, args, older, was] of pairs) {
      const a = await ask(mcp(), name, args), b = await ask(mcp(), older, was);
      expect(a.error, name).toBeUndefined();
      expect(a.text, name).toBe(b.text);
    }
  });

  it("says plainly which arguments do not go together", async () => {
    const says = async (name: string, args: object) => (await ask(mcp(), name, args)).error;
    expect(await says("export_video", { format: "png" })).toContain("frame_at");
    expect(await says("export_video", { ratios: ["9:16"] })).toContain("export_versions");
    expect(await says("export_video", { project_ids: ["p1"], name: "x" })).toMatch(/^export_video with project_ids: args.name/);
    expect(await says("preview_frames", { at: 1, times: [1, 2] })).toMatch(/^preview_frames with at: args.times/);
    expect(await says("sync_audio", { clip_id: song, offset: 1 })).toContain("video_clip_id");
    expect(await says("pin_to_footage", { clip_ids: [title, shape], follow: {} })).toContain("one clip at a time");
    expect(await says("preview_frames", { tims: [1] })).toContain("did you mean times?");
  });

  it("works as a step of a batch when it ends in an edit", async () => {
    const h = mcp();
    const r = await ask(h, "batch", { commands: [{ command: "add_text", args: { text: "Here", start: 1, duration: 2 } }, { command: "pin_to_footage", args: { clip_ids: ["$1"], anchor: { clip_id: v1, x: 0.5, y: 0.5 } } }, { command: "remove_background", args: { clip_id: v2, color: "#00b140" } }] });
    expect(r.error).toBeUndefined();
    expect(clipsOf(h.project).some((c) => (c as { anchor?: unknown }).anchor)).toBe(true);
    expect((await ask(mcp(), "batch", { commands: [{ command: "preview_frames", args: {} }] })).error).toContain("preview_frames");
  });

  it("turns off every key a clip has on, and back on again", async () => {
    const h = mcp(), keys = () => { const c = clipsOf(h.project).find((c) => c.id === v1) as { chromaKey?: { enabled: boolean }; lumaKey?: { enabled: boolean } }; return [c.chromaKey?.enabled, c.lumaKey?.enabled]; };
    const set = async (name: string, args: object) => { expect((await ask(h, name, { clip_id: v1, ...args })).error).toBeUndefined(); return keys(); };
    await set("remove_background", { color: "#00b140" });
    expect(await set("remove_background", { luma: {} })).toEqual([true, true]);
    expect(await set("remove_background", { enabled: false })).toEqual([false, false]);
    expect(await set("remove_background", { enabled: true })).toEqual([true, true]);
    // The color key off already: the luma key is what is meant.
    await ask(h, "set_chroma_key", { clip_ids: [v1], enabled: false });
    expect(await set("remove_background", { enabled: false })).toEqual([false, false]);
  });

  it("undoes several steps, redoes, and starts a project in the shape asked for", async () => {
    const h = mcp();
    await ask(h, "undo", { steps: 3 });
    await ask(h, "undo", { redo: true });
    expect(h.calls.map(([n]) => n)).toEqual(["undo", "undo", "undo", "redo"]);
    const made = JSON.parse((await ask(h, "new_project", { name: "Short", width: 1080, height: 1920 })).text);
    expect(made.canvas ?? made).toMatchObject({ width: 1080, height: 1920 });
  });

  it("follows and stops a job with one tool", async () => {
    const h = mcp({ ai: () => new Promise(() => {}) } as Partial<McpHost>);
    const { job_id } = JSON.parse((await ask(h, "remove_silences", { clip_id: v1, wait: 0 })).text);
    expect(JSON.parse((await ask(h, "job_status")).text)).toMatchObject([{ job_id }, { last_export: { path: "x.mp4" } }]);
    expect(JSON.parse((await ask(h, "job_status", { job_id, cancel: true })).text).state).toMatch(/cancel/);
    expect((await ask(h, "job_status", { cancel: true })).error).toContain("job_id");
  });

  it("still runs every older name: directly, through call_tool and in a batch", async () => {
    const args = { clip_ids: [v1], mode: "screen" };
    const blended = async (name: string, a: object) => {
      const h = mcp();
      expect((await ask(h, name, a)).error).toBeUndefined();
      return (clipsOf(h.project).find((c) => c.id === v1) as { blend?: string }).blend;
    };
    expect(await blended("set_blend", args)).toBe("screen");
    expect(await blended("call_tool", { name: "set_blend", arguments: args })).toBe("screen");
    expect(await blended("batch", { commands: [{ command: "set_blend", args }] })).toBe("screen");
  });
});
