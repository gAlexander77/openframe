import { describe, expect, it } from "vitest";
import { describeProject, runCommand, type CommandReport } from "./commands";
import { describeChanges, handleMcp, listTools, type McpHost, TOOLS_META, toolsFingerprint, shotLooks, shotTimes } from "./mcp";
import { createProject } from "./project/defaults";
import type { Project } from "./project/types";
import { CORE_TOOLS } from "./mcpGuide";

function host() {
  const start: Project = { ...createProject(), assets: [{ id: "a1", kind: "video", name: "a.mp4", src: "a.mp4", duration: 10, hasVideo: true, hasAudio: true }] };
  const h = {
    project: start,
    name: "OpenFrame",
    version: "0.1.0",
    exec(name: string, args: unknown) {
      const report: CommandReport = {};
      h.project = runCommand(h.project, name, args, report);
      return { ...describeProject(h.project), ...report };
    },
    describe: () => describeProject(h.project),
    projectJson: () => h.project,
    catalog: () => ({}),
    importMedia: async () => [],
    undo: () => ({}),
    redo: () => ({}),
    seek: () => ({}),
    frame: async () => "iVBOR",
    sheets: [] as unknown[][],
    async sheet(times: number[], width: number, columns: number) {
      h.sheets.push([times, width, columns]);
      return "iVBOR";
    },
    async mediaSheet(assetId: string, times: number[], width: number, columns: number, grid?: boolean) {
      h.sheets.push([assetId, times, width, columns, ...(grid ? ["grid"] : [])]);
      return "iVBOR";
    },
    async fileSheet(src: string, times: number[] | undefined, count: number, width: number, columns: number) {
      h.sheets.push([src, times, count, width, columns]);
      return { image: "/9j/", file: { file: src, kind: "video", seconds: 46.5, width: 1920, height: 1080, frames: [1, 2] } };
    },
    checkProject: (kind: string) => ({ ok: true, kind }),
    auditions: [] as unknown[],
    async audition(o: { audio?: boolean }) {
      h.auditions.push(o);
      return { ...(o.audio === false ? {} : { data: "SUQz", mimeType: "audio/mpeg" }), summary: { integrated_lufs: -16.2, stems: { dialog: -17 } } };
    },
    exports: [] as unknown[],
    async exportVideo(o: unknown) {
      h.exports.push(o);
      return { state: "done", path: "C:/Users/me/Videos/OpenFrame/x.mp4" };
    },
    exportStatus: () => null,
    versionCalls: [] as unknown[],
    async exportVersions(o: unknown) {
      h.versionCalls.push(o);
      return { state: "done", versions: [] };
    },
    async versionsSheet(o: unknown) {
      h.versionCalls.push(o);
      return { image: "iVBOR", subjects: [{ version: "Roast 9x16", reports: [{ clip_id: "c1", at: 1, kept: 0.4 }] }] };
    },
    async saveVersions(o: unknown) {
      h.versionCalls.push(o);
      return [{ id: "p_v", name: "Roast 9x16" }];
    },
    voiced: [] as unknown[][],
    async voiceover(lines: unknown, options: unknown) {
      h.voiced.push([lines, options]);
      return { lines: [], end: 0 };
    },
    aiCalls: [] as unknown[][],
    async ai(tool: string, target: unknown, options: unknown) {
      h.aiCalls.push([tool, target, options]);
      return { removed: 2 };
    },
    saved: [
      { id: "p1", name: "Race demo", updatedAt: 100, duration: 23.3, width: 1920, height: 1080, open: true },
      { id: "p2", name: "Race Demo", updatedAt: 300, duration: 5, width: 1080, height: 1920 },
      { id: "p3", name: "Trip", updatedAt: 200, duration: 60, width: 1920, height: 1080 },
    ],
    opened: [] as string[],
    listProjects: async () => h.saved,
    async openProject(id: string) {
      h.opened.push(id);
      return { name: h.saved.find((p) => p.id === id)!.name };
    },
    newProject: async (name?: string) => ({ name: name ?? "Untitled" }),
    saveCopy: async (name: string, open: boolean) => ({ saved: name, open: open ? name : "Race demo" }),
    restored: [] as unknown[],
    listBackups: async (id: string) => ({ now: { duration: 23.3, clips: 5 }, versions: id === "p3" ? [] : [{ at: 2000, bytes: 9, duration: 30, clips: 7, restore: true }, { at: 1005, bytes: 9 }] }),
    async restoreBackup(id: string, at: number) {
      h.restored.push([id, at]);
      return { copy: id === "p2" };
    },
  };
  return h;
}

const call = (h: McpHost, method: string, params?: Record<string, unknown>) => handleMcp({ jsonrpc: "2.0", id: 1, method, params }, h);

const text = (r: Awaited<ReturnType<typeof call>>) => (r!.result as { content: { text: string }[] }).content[0].text;

describe("MCP highlight discovery", () => {
  it("passes source options through and accepts auto or boolean scene sampling", async () => {
    const h = host();
    for (const scenes of [true, false, "auto"]) {
      const args = { asset_id: "a1", count: 3, scenes, weights: { audio: 0.7 }, times: [4], keywords: ["no way"], transcribe: false };
      await call(h, "tools/call", { name: "find_highlights", arguments: args });
      expect(h.aiCalls.at(-1)).toEqual(["findHighlights", "", args]);
    }
    for (const args of [{ asset_id: "a1", scenes: "all" }, { asset_id: "a1", count: -1 }, { asset_id: "a1", weights: { audio: -1 } }]) {
      expect((await call(h, "tools/call", { name: "find_highlights", arguments: args }))!.result).toMatchObject({ isError: true });
    }
    expect(h.aiCalls).toHaveLength(3);
    expect(listTools().find(t => t.name === "find_highlights")!.annotations.readOnlyHint).not.toBe(true);
  });
});

describe("MCP projects", () => {
  it("lists saved projects newest first, marking the open one", async () => {
    const list = JSON.parse(text(await call(host(), "tools/call", { name: "list_projects", arguments: {} })));
    expect(list.map((p: { id: string }) => p.id)).toEqual(["p2", "p3", "p1"]);
    expect(list[2]).toMatchObject({ name: "Race demo", canvas: "1920x1080", open: true });
    expect(list[0].open).toBeUndefined();
  });

  it("opens by id, or by name in any case with the newest winning a tie", async () => {
    const h = host();
    await call(h, "tools/call", { name: "open_project", arguments: { project: "p3" } });
    await call(h, "tools/call", { name: "open_project", arguments: { project: "race DEMO" } });
    expect(h.opened).toEqual(["p3", "p2"]);
    const miss = await call(h, "tools/call", { name: "open_project", arguments: { project: "Nope" } });
    expect(miss!.result).toMatchObject({ isError: true });
    expect(text(miss)).toContain('Recent: "Race Demo", "Trip", "Race demo"');
  });

  it("lists a project's earlier versions and restores the one named", async () => {
    const h = host();
    const run = (name: string, args = {}) => call(h, "tools/call", { name, arguments: args });
    const { project, backups } = JSON.parse(text(await run("list_backups")));
    expect(project).toEqual({ id: "p1", name: "Race demo", duration: 23.3, clips: 5 });
    expect(backups).toEqual([
      { backup: "1970-01-01T00:00:02.000Z", duration: 30, clips: 7, differs: "2 clips more, 6.7 s longer", kept_before_a_restore: true },
      // Its summary was damaged: it can still be restored.
      { backup: "1970-01-01T00:00:01.005Z" },
    ]);
    expect(JSON.parse(text(await run("restore_backup", { backup: backups[1].backup })))).toMatchObject({ restored: backups[1].backup, duration: 0 });
    expect(JSON.parse(text(await run("restore_backup", { backup: backups[0].backup, project: "p2" })))).toMatchObject({ copy: true });
    expect(h.restored).toEqual([["p1", 1005], ["p2", 2000]]);
    expect(text(await run("restore_backup", { backup: "yesterday" }))).toContain("The newest is 1970-01-01T00:00:02.000Z");
    expect(text(await run("restore_backup", { backup: "1970-01-01T00:00:02.000Z", project: "Trip" }))).toContain("None has been kept of it yet");
    h.saved[0].open = false;
    expect(text(await run("list_backups"))).toContain("No project is open");
    expect(h.restored).toHaveLength(2);
  });

  it("starts a new project with an optional name", async () => {
    expect(JSON.parse(text(await call(host(), "tools/call", { name: "new_project", arguments: { name: "Agent scratch" } })))).toEqual({ name: "Agent scratch" });
  });
});

describe("MCP", () => {
  it("routes timeline interchange to the app host, validates format and returns import warnings with a project summary", async () => {
    const h = host(), received: unknown[] = [];
    h.exec = ((name: string, args: unknown) => {
      received.push([name, args]);
      return name === "import_timeline" ? { opened: true, project: describeProject(h.project), warnings: ["Speed ramp could not be mapped."] } : { files: ["D:/edits/cut.fcpxml"], warnings: [] };
    }) as unknown as typeof h.exec;
    const imported = JSON.parse(text(await call(h, "tools/call", { name: "import_timeline", arguments: { file: "D:/edits/cut.otio" } })));
    expect(imported).toMatchObject({ opened: true, project: { counts: { tracks: 1 } }, warnings: ["Speed ramp could not be mapped."] });
    const exported = JSON.parse(text(await call(h, "tools/call", { name: "export_timeline", arguments: { format: "fcpxml", folder: "D:/edits" } })));
    expect(exported.files).toEqual(["D:/edits/cut.fcpxml"]);
    expect(received).toEqual([["import_timeline", { file: "D:/edits/cut.otio" }], ["export_timeline", { format: "fcpxml", folder: "D:/edits" }]]);
    const bad = await call(h, "tools/call", { name: "export_timeline", arguments: { format: "avi" } });
    expect(text(bad)).toMatch(/otio, fcpxml, edl/);
    // A specialist, run through call_tool: the same host, the same checks.
    await call(h, "tools/call", { name: "call_tool", arguments: { name: "export_lut", arguments: { clip_id: "c1", at: 2, folder: "D:/luts" } } });
    expect(received[2]).toEqual(["export_lut", { clip_id: "c1", at: 2, folder: "D:/luts" }]);
    expect(text(await call(h, "tools/call", { name: "export_lut", arguments: { at: 2 } }))).toContain("clip_id is required");
    expect(received).toHaveLength(3);
  });
  it("initializes with tools and resources", async () => {
    const r = await call(host(), "initialize", { protocolVersion: "2025-06-18" });
    expect(r?.result).toMatchObject({ capabilities: { tools: {}, resources: {} }, serverInfo: { name: "OpenFrame" } });
  });

  it("lists every registry command and the app tools, each with an object schema", () => {
    const names = listTools().map((t) => t.name);
    expect(names).toContain("add_media_clip");
    expect(names).toContain("preview_frame");
    expect(names).toContain("remove_background");
    expect(new Set(names).size).toBe(names.length);
    expect(listTools().every((t) => t.inputSchema.type === "object")).toBe(true);
  });

  it("offers a short list on request, under a quarter of the size, and call_tool for every tool it leaves out", async () => {
    const list = async (tools?: string) => ((await handleMcp({ jsonrpc: "2.0", id: 1, method: "tools/list" }, host(), tools))!.result as { tools: { name: string; description: string; inputSchema: { properties?: Record<string, { properties?: object }> } }[] }).tools;
    const all = await list(), core = await list("core");
    expect(core.map((t) => t.name)).toEqual([CORE_TOOLS[0], "call_tool", ...CORE_TOOLS.slice(1)]);
    const said = async (tools?: string) => ((await handleMcp({ jsonrpc: "2.0", id: 1, method: "initialize" }, host(), tools))!.result as { instructions: string }).instructions;
    expect(await said("core")).toContain("call_tool");
    expect(await said()).toContain("call_tool");
    const bytes = (l: unknown) => JSON.stringify(l).length;
    expect(bytes(core)).toBeLessThan(bytes(listTools()) / 4);
    // The budget: a description is its opening sentences, the rest help's.
    for (const [l, cap] of [[all, 500], [core, 300]] as const) for (const t of l) expect(t.description.length, t.name).toBeLessThanOrEqual(cap * 2 + 60);
    const long = core.find((t) => t.name === "duck_under_speech")!;
    expect(long.description).toMatch(/\. More: help topic duck_under_speech\.$/);
    expect(text(await call(host(), "tools/call", { name: "help", arguments: { topic: "duck_under_speech" } }))).toContain(listTools().find((t) => t.name === "duck_under_speech")!.description);
    // A title's style is spelled out once, by add_text.
    expect(all.find((t) => t.name === "add_text")!.inputSchema.properties!.style.properties).toBeDefined();
    expect(all.find((t) => t.name === "set_text")!.inputSchema.properties!.style.properties).toBeUndefined();
    expect(text(await call(host(), "tools/call", { name: "help" }))).toContain("call_tool");
  });

  it("call_tool runs the tool it names, however a small model shapes the arguments", async () => {
    for (const args of [{ name: "add_media_clip", arguments: { asset_id: "a1", start: 0, duration: 4 } }, { name: "add_media_clip", arguments: '{"asset_id":"a1","start":0,"duration":4}' }, { name: "add_media_clip", asset_id: "a1", start: 0, duration: 4 }]) {
      const r = await call(host(), "tools/call", { name: "call_tool", arguments: args });
      expect(JSON.parse(text(r)).duration, JSON.stringify(args)).toBe(4);
    }
    const bad = await call(host(), "tools/call", { name: "call_tool", arguments: { name: "add_media_clip", arguments: { asset: "a1" } } });
    expect(JSON.stringify(bad!.result)).toContain("args.asset is not a known argument; did you mean asset_id?");
    expect((await call(host(), "tools/call", { name: "call_tool", arguments: { name: "set_pictur" } }))!.error!.message).toContain("did you mean set_picture?");
  });

  it("runs a command and reports tool errors as results the model can read", async () => {
    const h = host();
    const r = await call(h, "tools/call", { name: "add_media_clip", arguments: { asset_id: "a1", start: 0, duration: 4 } });
    expect(JSON.parse((r!.result as { content: { text: string }[] }).content[0].text).duration).toBe(4);
    const bad = await call(h, "tools/call", { name: "split", arguments: { at: "soon" } });
    expect(bad!.result).toMatchObject({ isError: true });
    expect(JSON.stringify(bad!.result)).toContain("args.at must be a number");
  });

  it("returns an image for preview_frame", async () => {
    const r = await call(host(), "tools/call", { name: "preview_frame", arguments: { at: 1 } });
    expect((r!.result as { content: { type: string }[] }).content[0]).toMatchObject({ type: "image", mimeType: "image/png" });
  });

  it("ignores notifications and rejects unknown methods", async () => {
    expect(await handleMcp({ jsonrpc: "2.0", method: "notifications/initialized" }, host())).toBeNull();
    expect((await call(host(), "nope"))!.error!.code).toBe(-32601);
  });

  it("serves the project as a resource", async () => {
    const r = await call(host(), "resources/read", { uri: "project://summary" });
    expect((r!.result as { contents: { text: string }[] }).contents[0].text).toContain("canvas");
  });
});

describe("MCP AI tools", () => {
  it("routes to the app's AI tools with only the options given", async () => {
    const h = host() as ReturnType<typeof host> & { aiCalls: unknown[][] };
    const r = await call(h, "tools/call", { name: "remove_silences", arguments: { clip_id: "c1", padding: 0.2 } });
    expect(JSON.parse(text(r))).toMatchObject({ removed: 2 });
    await call(h, "tools/call", { name: "normalize_loudness", arguments: { clip_ids: ["c1", "c2"] } });
    await call(h, "tools/call", { name: "remove_background", arguments: { clip_id: "c3" } });
    await call(h, "tools/call", { name: "sync_audio", arguments: { clip_id: "c4", video_clip_id: "c1", mute_camera: true } });
    expect(h.aiCalls).toEqual([
      ["removeSilences", "c1", { padding: 0.2 }],
      ["normalizeLoudness", ["c1", "c2"], {}],
      ["removeBackground", "c3", {}],
      ["syncAudio", "c4", { videoId: "c1", muteCamera: true }],
    ]);
    expect(listTools().map((t) => t.name)).toEqual(expect.arrayContaining(["split_scenes", "mark_beats", "duck_under_speech", "sync_audio", "sync_to_clip"]));
  });

  it("measures loudness against a named spec, and normalizes to one", async () => {
    const h = host() as ReturnType<typeof host> & { aiCalls: unknown[][] };
    await call(h, "tools/call", { name: "measure_loudness", arguments: { spec: "ebu_r128", loudness: -23, end: 10 } });
    await call(h, "tools/call", { name: "measure_loudness", arguments: {} });
    await call(h, "tools/call", { name: "normalize_loudness", arguments: { clip_ids: ["c1"], spec: "atsc_a85" } });
    expect(h.aiCalls).toEqual([
      ["loudnessReport", "ebu_r128", { loudness: -23, end: 10 }],
      ["loudnessReport", "", {}],
      ["normalizeLoudness", ["c1"], { spec: "atsc_a85" }],
    ]);
    const tools = listTools();
    expect(tools.find((t) => t.name === "measure_loudness")?.inputSchema.properties?.spec?.enum).toEqual(["online", "ebu_r128", "atsc_a85"]);
    expect(tools.map((t) => t.name)).toEqual(expect.arrayContaining(["set_audio_filter", "set_reverb", "set_echo", "set_tape_stop"]));
  });
});

describe("MCP edits answer with what changed", () => {
  const run = async (h: ReturnType<typeof host>, name: string, args: unknown) => JSON.parse(text(await call(h, "tools/call", { name, arguments: args })));

  it("names added, changed and removed clips with their track, never the whole timeline", async () => {
    const h = host();
    const added = await run(h, "add_media_clip", { asset_id: "a1", start: 0, duration: 4 });
    expect(added.duration).toBe(4);
    expect(added.added_clips).toHaveLength(1);
    expect(added.added_clips[0]).toMatchObject({ type: "video", start: 0, end: 4, track: h.project.tracks[0].id });
    expect(added.tracks).toBeUndefined();
    expect(added.assets).toBeUndefined();
    const id = added.added_clips[0].id;
    const changed = await run(h, "set_param", { clip_ids: [id], path: "volume", value: 0.5 });
    expect(changed.changed_clips).toEqual([expect.objectContaining({ id, volume: 0.5 })]);
    expect(changed.added_clips).toBeUndefined();
    const removed = await run(h, "delete_clips", { clip_ids: [id] });
    expect(removed).toMatchObject({ removed_clips: [id], duration: 0 });
  });

  it("says when nothing changed, and passes other parts through", () => {
    const before = { name: "A", duration: 1, assets: [], tracks: [{ id: "t", clips: [] }], markers: [] };
    expect(describeChanges(before, before)).toEqual({ unchanged: true, duration: 1 });
    const after = { ...before, markers: [{ id: "m", at: 0.5 }], assets: [{ id: "x" }] };
    expect(describeChanges(before, after)).toEqual({ duration: 1, added_markers: [{ id: "m", at: 0.5 }], added_assets: [{ id: "x" }] });
    expect(describeChanges(before, { screen: "home" })).toEqual({ screen: "home" });
  });

  it("runs a batch as one edit, all or nothing, naming the failing step", async () => {
    const h = host();
    const r = await run(h, "batch", {
      commands: [
        { command: "add_media_clip", args: { asset_id: "a1", start: 0, duration: 4 } },
        { command: "add_text", args: { text: "Hi", start: 0, duration: 2, style: { background: { color: "rgba(0,0,0,0.6)" } } } },
      ],
    });
    expect(r.added_clips).toHaveLength(2);
    const title = h.project.tracks.flatMap((t) => t.clips).find((c) => c.type === "text")!;
    expect(title.type === "text" && title.style.background).toEqual({ color: "rgba(0,0,0,0.6)", padding: 16, radius: 8 });
    const before = h.project;
    const bad = await call(h, "tools/call", { name: "batch", arguments: { commands: [{ command: "split", args: { at: 1 } }, { command: "split", args: { at: "soon" } }] } });
    expect(bad!.result).toMatchObject({ isError: true });
    expect(text(bad)).toContain("step 2 (split): args.at must be a number");
    expect(h.project).toBe(before);
  });

  it("exports through the host and makes a contact sheet", async () => {
    const h = host();
    const done = await run(h, "export_video", { name: "Promo", loudness: -14 });
    expect(done).toMatchObject({ state: "done" });
    expect(h.exports).toEqual([{ name: "Promo", loudness: -14 }]);
    expect(await run(h, "export_status", {})).toEqual({ state: "none" });
    // A queued one is no job of the tool's: a second is not held up by it.
    const queued = { format: "prores4444", transparent: true, queue: true };
    const listed = async () => ((await run(h, "job_status", {})) as unknown as unknown[]).length, ran = await listed();
    await run(h, "export_video", queued);
    expect(h.exports.at(-1)).toEqual(queued);
    expect(await listed()).toBe(ran);
    const r = await call(h, "tools/call", { name: "preview_frames", arguments: { times: [1, 2, 3] } });
    expect((r!.result as { content: { type: string }[] }).content[0]).toMatchObject({ type: "image" });
    expect(h.sheets).toEqual([[[1, 2, 3], 320, 4]]);
  });

  it("looks at the middle of every shot when preview_frames is given no times, and says which", async () => {
    const h = host();
    expect(text(await call(h, "tools/call", { name: "preview_frames", arguments: {} }))).toContain("The main track is empty");
    await run(h, "add_media_clip", { asset_id: "a1", start: 0, duration: 2 });
    await run(h, "add_media_clip", { asset_id: "a1", start: 2, in: 5, duration: 4 });
    const r = await call(h, "tools/call", { name: "preview_frames", arguments: {} });
    const content = (r!.result as { content: { type: string; text?: string }[] }).content;
    expect(content.map((c) => c.type)).toEqual(["image", "text"]);
    expect(JSON.parse(content[1].text!)).toEqual({ times: [1, 4] });
    expect(h.sheets.at(-1)).toEqual([[1, 4], 320, 4]);
    // More shots than a sheet holds: spread evenly, the first and last kept.
    const many = { tracks: [{ main: true, clips: Array.from({ length: 50 }, (_, i) => ({ start: i, end: i + 1 })) }] };
    const picked = shotTimes(many);
    expect([picked.length, picked[0], picked.at(-1)]).toEqual([24, 0.5, 49.5]);
  });
});

it("passes a voiceover script through with the options given, in the app's names", async () => {
  const h = host();
  const lines = [{ text: "Meet RacePulse." }, { text: "Pick your widgets.", at: 6 }];
  await call(h, "tools/call", { name: "add_voiceover", arguments: { lines, voice: "am_michael", caption_y: 0.4 } });
  expect(h.voiced).toEqual([[lines, { voice: "am_michael", captionY: 0.4 }]]);
});

it("passes a line's pace with its script, and review's second hearing", async () => {
  const h = host();
  await call(h, "tools/call", { name: "add_voiceover", arguments: { lines: [{ text: "Free. Yours.", pace: "slow", pause_after: 0.8 }] } });
  expect(h.voiced).toEqual([[[{ text: "Free. Yours.", pace: "slow", pauseAfter: 0.8 }], {}]]);
  await call(h, "tools/call", { name: "retake_voiceover", arguments: { clip_id: "c1", pace: "slow" } });
  await call(h, "tools/call", { name: "review_voiceover", arguments: { recheck: false } });
  expect(h.aiCalls).toEqual([["retakeVoiceover", "c1", { pace: "slow" }], ["reviewVoiceover", [], { recheck: false }]]);
  const bad = await call(h, "tools/call", { name: "add_voiceover", arguments: { lines: [{ text: "Hi", pace: "dramatic" }] } });
  expect(bad!.result).toMatchObject({ isError: true });
});

describe("MCP ad tools", () => {
  it("puts titles behind the subject through the AI host", async () => {
    const h = host();
    await call(h, "tools/call", { name: "text_behind_subject", arguments: { clip_id: "c1", text_clip_ids: ["t1", "t2"] } });
    expect(h.aiCalls).toEqual([["textBehindSubject", "c1", { textIds: ["t1", "t2"] }]]);
  });

  it("spells versions out from ratios and durations, and exports them", async () => {
    const h = host();
    h.project = runCommand(h.project, "add_media_clip", { asset_id: "a1", start: 0 });
    const r = await call(h, "tools/call", { name: "export_versions", arguments: { ratios: ["16:9", "9:16"], durations: [10, 6], textless: true, loudness: -14 } });
    expect(JSON.parse(text(r))).toMatchObject({ state: "done" });
    expect(h.versionCalls).toEqual([
      {
        versions: [{ ratio: "16:9" }, { ratio: "16:9", duration: 6 }, { ratio: "9:16" }, { ratio: "9:16", duration: 6 }, { ratio: "16:9", textless: true }],
        loudness: -14,
      },
    ]);
  });

  it("answers a contact sheet of the versions when asked to check, exporting nothing", async () => {
    const h = host();
    const r = await call(h, "tools/call", { name: "export_versions", arguments: { versions: [{ ratio: "1:1", fit: "blur" }], check: true } });
    const content = (r!.result as { content: { type: string }[] }).content;
    expect(content[0]).toMatchObject({ type: "image", mimeType: "image/jpeg" });
    expect(h.versionCalls).toEqual([{ versions: [{ ratio: "1:1", fit: "blur" }] }]);
    const none = await call(h, "tools/call", { name: "export_versions", arguments: {} });
    expect(none!.result).toMatchObject({ isError: true });
  });

  it("frames versions on their subject or by hand, says what a framing cuts, and saves versions as projects", async () => {
    const h = host();
    const r = await call(h, "tools/call", { name: "export_versions", arguments: { versions: [{ ratio: "9:16", focus: [{ clip_id: "c1", x: 0.7 }] }, { ratio: "1:1" }], reframe: "center", check: true } });
    expect(h.versionCalls.at(-1)).toEqual({ versions: [{ ratio: "9:16", reframe: "center", focus: [{ clip_id: "c1", x: 0.7 }] }, { ratio: "1:1", reframe: "center" }] });
    const said = JSON.parse((r!.result as { content: { text: string }[] }).content[1].text);
    expect(said.subjects).toEqual([{ version: "Roast 9x16", reports: [{ clip_id: "c1", at: 1, kept: 0.4 }] }]);
    expect(said.note).toMatch(/orange outline marks a subject/);
    const saved = JSON.parse(text(await call(h, "tools/call", { name: "export_versions", arguments: { ratios: ["9:16"], save_projects: true } })));
    expect(saved.projects).toEqual([{ id: "p_v", name: "Roast 9x16" }]);
    expect(saved.note).toMatch(/^Nothing exported\. Each version is a project of its own: open_project/);
    const bad = await call(h, "tools/call", { name: "export_versions", arguments: { ratios: ["9:16"], reframe: "left" } });
    expect(bad!.result).toMatchObject({ isError: true });
  });

  it("passes captions to every version that does not say", async () => {
    const h = host();
    await call(h, "tools/call", { name: "export_versions", arguments: { versions: [{ ratio: "9:16" }, { ratio: "1:1", captions: "burn" }], captions: "none", check: true } });
    expect(h.versionCalls).toEqual([{ versions: [{ ratio: "9:16", captions: "none" }, { ratio: "1:1", captions: "burn" }] }]);
    const bad = await call(h, "tools/call", { name: "export_versions", arguments: { ratios: ["9:16"], captions: "srt" } });
    expect(bad!.result).toMatchObject({ isError: true });
  });
});

describe("what a blind test of the tools found", () => {
  const run = async (h: ReturnType<typeof host>, name: string, args: unknown) => JSON.parse(text(await call(h, "tools/call", { name, arguments: args })));

  it("checks app tools' arguments too, naming the ones it knows", async () => {
    const r = await call(host(), "tools/call", { name: "preview_frame", arguments: { time: 0.7 } });
    expect(r!.result).toMatchObject({ isError: true });
    expect(text(r)).toBe("args.at is required; args.time is not a known argument; did you mean at? (known: before, before_clip_ids, at, max_width, wait)");
  });

  it("says what set_filter and a picture's set_animation changed", async () => {
    const h = host();
    h.project = { ...h.project, assets: [...h.project.assets, { id: "i", kind: "image", name: "p.jpg", src: "p.jpg", duration: 0, width: 600, height: 400, hasVideo: true, hasAudio: false }] };
    const id = (await run(h, "add_media_clip", { asset_id: "i", start: 0, duration: 3 })).added_clips[0].id;
    expect((await run(h, "set_filter", { clip_id: id, type: "noir", intensity: 0.6 })).changed_clips[0]).toMatchObject({ filter: "noir", filter_intensity: 0.6 });
    expect((await run(h, "set_animation", { clip_id: id, slot: "out", type: "fade" })).changed_clips[0].animation).toEqual({ out: "fade" });
  });

  it("lets a batch step name the clips earlier steps added", async () => {
    const h = host();
    const r = await run(h, "batch", {
      commands: [
        { command: "add_text", args: { text: "SALE", start: 1, duration: 2 } },
        { command: "set_animation", args: { clip_id: "$1", slot: "in", type: "pop" } },
      ],
    });
    expect(r.added_clips[0]).toMatchObject({ text: "SALE", animation: { in: "pop" } });
    const bad = await call(h, "tools/call", { name: "batch", arguments: { commands: [{ command: "add_sound_effect", args: { name: "pop" } }] } });
    expect(text(bad)).toContain("add_sound_effect is not an editing command");
    const early = await call(h, "tools/call", { name: "batch", arguments: { commands: [{ command: "set_animation", args: { clip_id: "$2", slot: "in", type: "pop" } }] } });
    expect(text(early)).toContain("$2: step 2 has not run yet");
  });

  it("meets clips given back to back in seconds, frame for frame", async () => {
    const h = host();
    await run(h, "add_color_clip", { color: "#000", start: 6.9, duration: 2.05 });
    const next = await run(h, "add_color_clip", { color: "#fff", start: 8.95, duration: 1, track_id: h.project.tracks.find((t) => t.clips.length)!.id });
    const [a, b] = h.project.tracks.flatMap((t) => t.clips).sort((x, y) => x.start - y.start);
    expect(a.start + a.duration).toBe(b.start);
    // 8.95 s is frame 268.5: a tie lands on the frame on screen then (ADR-102).
    expect(next.added_clips[0].start).toBe(8.933);
  });

  it("slips a shot's source without moving it", async () => {
    const h = host();
    const id = (await run(h, "add_media_clip", { asset_id: "a1", start: 2, duration: 3, in: 1 })).added_clips[0].id;
    const r = await run(h, "slip_clip", { clip_id: id, by: 1.5 });
    expect(r.changed_clips.find((c: { id: string }) => c.id === id)).toMatchObject({ start: 2, end: 5, in: 2.5 });
  });
});

describe("what a second blind test found", () => {
  const run = async (h: ReturnType<typeof host>, name: string, args: unknown) => JSON.parse(text(await call(h, "tools/call", { name, arguments: args })));

  it("sets an effect's parameter by its place, id or type, and refuses one that is not there", async () => {
    const h = host();
    const id = (await run(h, "add_color_clip", { color: "#204060", start: 0, duration: 2 })).added_clips[0].id;
    await run(h, "add_effect", { clip_id: id, type: "glow" });
    const by = async (path: string, value: number) => (await run(h, "set_param", { clip_ids: [id], path, value })).changed_clips[0].effectStack[0].params;
    expect((await by("effects.0.amount", 61)).amount).toBe(61);
    expect((await by("effects.glow.amount", 62)).amount).toBe(62);
    const fx = h.project.tracks.flatMap((t) => t.clips).find((c) => c.id === id)!;
    expect((await by(`effects.${"effects" in fx ? fx.effects[0].id : ""}.amount`, 63)).amount).toBe(63);
    const bad = await call(h, "tools/call", { name: "set_param", arguments: { clip_ids: [id], path: "effects.0.hue", value: 1 } });
    expect(text(bad)).toMatch(/^glow has no parameter hue; it has /);
    const none = await call(h, "tools/call", { name: "add_keyframe", arguments: { clip_id: id, path: "effects.3.amount", at: 1, value: 1 } });
    expect(text(none)).toContain("has no effect 3; its stack: 0 glow");
  });

  it("moves a track within its kind, never under the main track", async () => {
    const h = host();
    await run(h, "add_track", { kind: "video" });
    await run(h, "add_track", { kind: "video" });
    const [top, second] = h.project.tracks;
    const r = await run(h, "move_track", { track_id: top.id, below_track_id: second.id });
    expect(r.track_order.slice(0, 2)).toEqual([second.id, top.id]);
    const main = h.project.tracks.find((t) => t.main)!;
    expect(text(await call(h, "tools/call", { name: "move_track", arguments: { track_id: top.id, below_track_id: main.id } }))).toContain("main track stays");
  });

  it("names a track an earlier batch step added", async () => {
    const h = host();
    const r = await run(h, "batch", { commands: [{ command: "add_track", args: { kind: "video", name: "Grade" } }, { command: "add_adjustment_clip", args: { start: 0, duration: 2, track_id: "$1.track" } }] });
    expect(r.added_clips[0].track).toBe(h.project.tracks.find((t) => t.name === "Grade")!.id);
  });

  it("says up front when this build cannot export", async () => {
    const h = { ...host(), canExport: () => false };
    const init = await call(h, "initialize");
    expect((init!.result as { instructions: string }).instructions).toContain("cannot write files");
    expect((await call(host(), "initialize"))!.result).not.toMatchObject({ instructions: expect.stringContaining("cannot write files") });
  });
});

describe("what the launch film found (2026-10-18)", () => {
  const run = async (h: ReturnType<typeof host>, name: string, args: unknown) => JSON.parse(text(await call(h, "tools/call", { name, arguments: args })));

  /** Two window compounds, each a title and a picture. */
  function windows() {
    const h = host();
    for (const at of [0, 3]) {
      h.project = runCommand(h.project, "add_media_clip", { asset_id: "a1", start: at, duration: 2 });
      h.project = runCommand(h.project, "add_text", { text: `Window ${at}`, start: at, duration: 2 });
      const ids = h.project.tracks.flatMap((t) => t.clips).filter((c) => c.start === at * 30 && c.type !== "compound").map((c) => c.id);
      h.project = runCommand(h.project, "create_compound_clip", { clip_ids: ids, name: `Window ${at}` });
    }
    return h;
  }

  it("answers an edit inside a compound with that compound alone, summed up, and what changed inside it", async () => {
    const h = windows();
    const [k0] = h.project.compounds!;
    const inner = k0.tracks.flatMap((t) => t.clips).find((c) => c.type === "text")!;
    const r = await run(h, "edit_compound", { compound_id: k0.id, command: "set_text", args: { clip_id: inner.id, text: "Cut." } });
    expect(r.compounds).toBeUndefined();
    expect(r.changed_compounds).toEqual([{ id: k0.id, name: "Window 0", duration: 2, clips: 2, changed_clips: [expect.objectContaining({ id: inner.id, text: "Cut." })] }]);
    const renamed = await run(h, "rename_compound", { compound_id: k0.id, name: "Window: cut" });
    expect(renamed.changed_compounds).toEqual([{ id: k0.id, name: "Window: cut", duration: 2, clips: 2 }]);
    // An edit outside every compound says nothing about them.
    const outside = await run(h, "add_text", { text: "Hi", start: 6, duration: 1 });
    expect(outside.changed_compounds).toBeUndefined();
  });

  it("answers a unique copy of a compound clip with the new compound, summed up", async () => {
    const h = windows();
    const clip = h.project.tracks.flatMap((t) => t.clips).find((c) => c.type === "compound")!;
    const r = await run(h, "duplicate_clips", { clip_ids: [clip.id], at: 8, unique: true });
    expect(r.added_compounds).toEqual([expect.objectContaining({ name: "Window 0 copy", duration: 2, clips: 2 })]);
    expect(r.added_clips[0].compound).toBe(r.added_compounds[0].id);
  });

  it("answers open_project and new_project with a summary, not the timeline", async () => {
    const h = windows();
    h.openProject = async () => describeProject(h.project);
    const r = await run(h, "open_project", { project: "p1" });
    const main = h.project.tracks[0];
    // The tracks' ids: the film test added a clip to learn the main track's (ADR-115).
    expect(r).toEqual({ name: h.project.name, canvas: { width: 1920, height: 1080 }, fps: 30, duration: 5, counts: { tracks: 1, clips: 2, assets: 1, markers: 0, compounds: 2 }, tracks: [{ id: main.id, kind: "video", name: main.name, main: true, clips: 2 }], note: expect.stringContaining("describe_project") });
  });

  it("places a list of sound effects in one call, with their volumes, as one host call", async () => {
    const h = host();
    h.ai = (async (tool: string, target: unknown, options: unknown) => {
      h.aiCalls.push([tool, target, options]);
      return { clipIds: ["c_1", "c_2"] };
    }) as unknown as typeof h.ai;
    const r = await run(h, "add_sound_effect", { sounds: [{ name: "whoosh", start: 1 }, { name: "rise", end_at: 4, volume: 0.5 }] });
    expect(r.clip_ids).toEqual(["c_1", "c_2"]);
    expect(h.aiCalls).toEqual([["addSoundEffects", "", { sounds: [{ name: "whoosh", at: 1 }, { name: "rise", endAt: 4, volume: 0.5 }] }]]);
    const one = await run(h, "add_sound_effect", { name: "pop", start: 2, volume: 0.25 });
    expect(one.clip_id).toBe("c_1");
    expect(h.aiCalls[1]).toEqual(["addSoundEffects", "", { sounds: [{ name: "pop", at: 2, volume: 0.25 }] }]);
    const both = await call(h, "tools/call", { name: "add_sound_effect", arguments: { name: "pop", sounds: [{ name: "pop" }] } });
    expect(text(both)).toMatch(/not both/);
    // A track of the agent's own, for the call or per sound.
    await run(h, "add_sound_effect", { sounds: [{ name: "pop", start: 1 }, { name: "pop", start: 2, track_id: "t_b" }], track_id: "t_a" });
    expect(h.aiCalls[2]).toEqual(["addSoundEffects", "", { sounds: [{ name: "pop", at: 1, trackId: "t_a" }, { name: "pop", at: 2, trackId: "t_b" }] }]);
  });

  it("lays an ambience bed through the host, by name, with its stretch, fades, level and take", async () => {
    const h = host();
    await run(h, "add_ambience", { name: "waterfall", start: 22, end: 34, fade_in: 1.5, volume: 0.7, seed: 2, track_id: "t_amb" });
    expect(h.aiCalls[0]).toEqual(["addAmbience", "", { name: "waterfall", start: 22, end: 34, fadeIn: 1.5, volume: 0.7, seed: 2, trackId: "t_amb" }]);
    expect(text(await call(h, "tools/call", { name: "add_ambience", arguments: { name: "wind", end: 4, length: 3 } }))).toMatch(/not both/);
    expect(text(await call(h, "tools/call", { name: "add_ambience", arguments: { name: "kazoo" } }))).toMatch(/name/);
    const cat = JSON.parse(text(await call(h, "tools/call", { name: "list_catalog", arguments: { section: "ambience" } }))) as { id: string; about: string }[];
    expect(cat.map((b) => b.id)).toEqual(["wind", "stream", "waterfall", "surf", "rain", "rocket", "city", "roomTone"]);
  });

  it("answers preview_audio with an MP3 block and the measurements, or the measurements alone", async () => {
    const h = host();
    const r = await call(h, "tools/call", { name: "preview_audio", arguments: { start: 6, end: 14, solo: "voice" } });
    const content = (r!.result as { content: { type: string; data?: string; mimeType?: string; text?: string }[] }).content;
    expect(content[0]).toEqual({ type: "audio", data: "SUQz", mimeType: "audio/mpeg" });
    expect(JSON.parse(content[1].text!)).toMatchObject({ integrated_lufs: -16.2 });
    expect(h.auditions[0]).toEqual({ start: 6, end: 14, solo: "voice" });
    const quiet = await call(h, "tools/call", { name: "preview_audio", arguments: { start: 0, audio: false } });
    expect((quiet!.result as { content: { type: string }[] }).content.map((c) => c.type)).toEqual(["text"]);
    expect(text(await call(h, "tools/call", { name: "preview_audio", arguments: { start: 0, solo: "drums" } }))).toMatch(/solo/);
    const tool = (await call(h, "tools/list"))!.result as { tools: { name: string; annotations: { readOnlyHint: boolean } }[] };
    expect(tool.tools.find((t) => t.name === "preview_audio")!.annotations.readOnlyHint).toBe(true);
  });

  it("waits for a measured check, takes preview_motion tiles as wide as preview_frames', and checks versions at chosen moments", async () => {
    const h = host();
    h.checkProject = (async (kind: string) => ({ ok: true, kind, measured: true })) as unknown as typeof h.checkProject;
    expect(await run(h, "check_project", { kind: "ad" })).toEqual({ ok: true, kind: "ad", measured: true });
    await call(h, "tools/call", { name: "preview_motion", arguments: { start: 0, end: 1, tile_width: 640 } });
    expect(h.sheets.at(-1)![1]).toBe(640);
    const r = await call(h, "tools/call", { name: "export_versions", arguments: { ratios: ["9:16"], check: true, check_at: [0.3, 0.6] } });
    expect(h.versionCalls.at(-1)).toEqual({ versions: [{ ratio: "9:16" }], at: [0.3, 0.6] });
    expect(text({ ...r!, result: { content: [(r!.result as { content: unknown[] }).content[1]] } } as typeof r)).toContain("30%, 60%");
  });
});

it("names the tool set in every answer, so the stdio bridge can say when it changes", async () => {
  const h = host();
  const init = (await call(h, "initialize")) as { result: { capabilities: { tools: { listChanged: boolean } }; _meta: Record<string, string> } };
  expect(init.result.capabilities.tools.listChanged).toBe(true);
  const mark = init.result._meta[TOOLS_META];
  expect(mark).toMatch(/^[0-9a-f]{8}-[0-9a-f]+$/);
  expect(mark).toBe(toolsFingerprint());
  for (const [method, params] of [["tools/list", {}], ["ping", {}], ["tools/call", { name: "describe_project", arguments: {} }]] as const) {
    const r = (await call(h, method, params)) as { result: { _meta: Record<string, string> } };
    expect(r.result._meta[TOOLS_META], method).toBe(mark);
  }
});

describe("what the Codex film test found (2026-10-19)", () => {
  const run = async (h: ReturnType<typeof host>, name: string, args: unknown) => JSON.parse(text(await call(h, "tools/call", { name, arguments: args })));
  const err = async (h: McpHost, name: string, args: unknown) => {
    const r = await call(h, "tools/call", { name, arguments: args });
    expect(r!.result).toMatchObject({ isError: true });
    return text(r);
  };

  it("keeps the server's instructions to a few lines, the guide in help, and no tool repeating either", async () => {
    // Codex's tool discovery prepends the instructions to every tool's
    // description: 156 copies of a 3.5 KB guide were ~135,000 tokens.
    const init = (await call(host(), "initialize"))!.result as { instructions: string };
    expect(init.instructions.length).toBeLessThan(700);
    expect(init.instructions).toContain("Call help first");
    const overview = text(await call(host(), "tools/call", { name: "help", arguments: {} }));
    expect(overview).toContain("To make a video:");
    expect(overview).toContain("Tools by step:");
    for (const t of listTools()) {
      expect(t.description, t.name).not.toContain("To make a video:");
      expect(t.description, t.name).not.toContain(init.instructions.slice(0, 80));
    }
    // The browser's word on export reaches both.
    const web = { ...host(), canExport: () => false };
    expect(text(await call(web, "tools/call", { name: "help", arguments: {} }))).toContain("cannot write files");
  });

  it("answers every imported file in order, and refuses an import where every file failed", async () => {
    const h = host();
    const asked: unknown[] = [];
    h.importMedia = (async (files: unknown) => {
      asked.push(files);
      return [
        { id: "a2", name: "launch", kind: "video", duration: 8, width: 1920, height: 1080 },
        { src: "C:/x/notes.txt", name: "notes", error: "isn't a video, audio or image file" },
      ];
    }) as unknown as typeof h.importMedia;
    const r = await run(h, "import_media", { files: [{ src: "C:/x/launch.mp4", name: "launch" }, { src: "C:/x/notes.txt", name: "notes" }] });
    expect(asked[0]).toEqual([{ src: "C:/x/launch.mp4", name: "launch" }, { src: "C:/x/notes.txt", name: "notes" }]);
    expect(r).toEqual([expect.objectContaining({ id: "a2", name: "launch" }), expect.objectContaining({ error: expect.stringContaining("isn't") })]);
    h.importMedia = (async () => [
      { src: "C:/x/a", name: "a", error: "it could not be read" },
      { src: "C:/x/b.mov", name: "b", error: "this browser can't decode ProRes" },
    ]) as unknown as typeof h.importMedia;
    expect(await err(h, "import_media", { files: [{ src: "C:/x/a" }, { src: "C:/x/b.mov" }] })).toBe("Nothing was imported. C:/x/a: it could not be read; C:/x/b.mov: this browser can't decode ProRes");
    expect(await err(h, "import_media", { files: [] })).toMatch(/at least one/);
  });

  it("exports into a folder the agent names, and says the folder is desktop only rather than ignore it", async () => {
    const h = host();
    await run(h, "export_video", { name: "film", folder: "D:/Deliveries" });
    expect(h.exports.at(-1)).toEqual({ name: "film", folder: "D:/Deliveries" });
    await run(h, "export_versions", { ratios: ["9:16"], folder: "D:/Deliveries" });
    expect(h.versionCalls.at(-1)).toMatchObject({ folder: "D:/Deliveries" });
    const web = { ...host(), canExport: () => false };
    expect(await err(web, "export_video", { folder: "D:/Deliveries" })).toMatch(/folder is desktop only/);
    expect(await err(web, "export_versions", { ratios: ["9:16"], folder: "D:/Deliveries" })).toMatch(/folder is desktop only/);
    expect(listTools().find((t) => t.name === "collect_project")!.inputSchema.properties).toHaveProperty("folder");
  });

  it("imports a folder instead of files, never both and never neither (ADR-172)", async () => {
    const asked: unknown[] = [];
    const h = { ...host(), importFolder: async (path: string, large: boolean) => (asked.push([path, large]), { imported: 3 }) };
    expect(await run(h, "import_media", { folder: "D:/Shoot" })).toEqual({ imported: 3 });
    await run(h, "import_media", { folder: "D:/Shoot", large: true });
    expect(asked).toEqual([["D:/Shoot", false], ["D:/Shoot", true]]);
    expect(await err(h, "import_media", {})).toMatch(/give files.*or folder/);
    expect(await err(h, "import_media", { folder: "D:/Shoot", files: [{ src: "D:/a.mp4" }] })).toMatch(/give files.*or folder/);
    expect(asked).toHaveLength(2);
  });

  it("replaces a file only when asked, and only in the folder named (ADR-125)", async () => {
    const h = host();
    await run(h, "export_video", { name: "film", folder: "D:/Deliveries", replace: true });
    expect(h.exports.at(-1)).toEqual({ name: "film", folder: "D:/Deliveries", replace: true });
    await run(h, "export_versions", { ratios: ["16:9"], folder: "D:/Deliveries", replace: true });
    expect(h.versionCalls.at(-1)).toMatchObject({ folder: "D:/Deliveries", replace: true });
    expect(await err(h, "export_video", { name: "film", replace: true })).toMatch(/replace needs folder/);
    expect(await err(h, "export_versions", { ratios: ["16:9"], replace: true })).toMatch(/replace needs folder/);
    expect(h.exports).toHaveLength(1);
  });

  it("exports a frame as a picture file through the host, and says where it cannot (ADR-147)", async () => {
    const frames: unknown[] = [];
    const h = { ...host(), exportFrame: async (o: unknown) => (frames.push(o), { path: "D:/Deliveries/Trip cover.jpg", width: 1920, height: 1080, bytes: 412345, at: 3.5 }) };
    expect(await run(h, "export_frame", { at: 3.5, format: "jpg", folder: "D:/Deliveries" })).toEqual({ path: "D:/Deliveries/Trip cover.jpg", width: 1920, height: 1080, bytes: 412345, at: 3.5 });
    expect(frames).toEqual([{ at: 3.5, format: "jpg", folder: "D:/Deliveries" }]);
    expect(await err(h, "export_frame", { at: 1, replace: true })).toMatch(/replace needs folder/);
    // The browser build, and a host that cannot: said, with the tool that shows the picture.
    expect(await err({ ...h, canExport: () => false }, "export_frame", { at: 1 })).toMatch(/desktop app only; preview_frame/);
    expect(await err(host(), "export_frame", { at: 1 })).toMatch(/desktop app only/);
    expect(await err(h, "export_frame", {})).toMatch(/at/);
  });

  it("names the argument a model meant, for every tool", async () => {
    expect(await err(host(), "seek", { time: 11 })).toBe("args.at is required; args.time is not a known argument; did you mean at? (known: at)");
    expect(await err(host(), "set_text", { clip_id: "c", style: { fontSize: 80 } })).toContain("args.style.fontSize is not a known argument; did you mean size?");
    // A place or an end these take elsewhere: named, not only refused.
    expect(await err(host(), "set_text", { clip_id: "c", y: 0.1 })).toContain('args.y is not a known argument: set_param {path: "transform.y", value} sets it (known:');
    expect(await err(host(), "trim_clip", { clip_id: "c", end: 4 })).toContain("args.end is not a known argument; did you mean to?");
    const r = await call(host(), "tools/call", { name: "set_fade", arguments: {} });
    expect(r!.error!.message).toBe("unknown tool set_fade; did you mean set_fades?");
    expect((await call(host(), "tools/call", { name: "set_transform", arguments: {} }))!.error!.message).toBe("unknown tool set_transform; did you mean set_param?");
  });

  it("takes as many columns on preview_frames and preview_media as on preview_motion", async () => {
    const h = host();
    await call(h, "tools/call", { name: "preview_frames", arguments: { times: [1, 2], columns: 8 } });
    expect(h.sheets.at(-1)).toEqual([[1, 2], 320, 8]);
    await call(h, "tools/call", { name: "preview_media", arguments: { asset_id: "a1", columns: 8, count: 8 } });
    expect(h.sheets.at(-1)![3]).toBe(8);
    for (const n of ["preview_frames", "preview_motion", "preview_media"]) expect(listTools().find((t) => t.name === n)!.inputSchema.properties!.columns.maximum, n).toBe(8);
  });

  it("shows one frame of a recording large, ruled in tenths when asked, and keeps a sheet of many small (ADR-150)", async () => {
    const h = host();
    const media = (args: Record<string, unknown>) => call(h, "tools/call", { name: "preview_media", arguments: { asset_id: "a1", ...args } });
    // One frame is looked at for what is in it: 960 wide unless a width is given.
    await media({ times: [9] });
    expect(h.sheets.at(-1)).toEqual(["a1", [9], 960, 4]);
    await media({ times: [9], grid: true, tile_width: 1280 });
    expect(h.sheets.at(-1)).toEqual(["a1", [9], 1280, 4, "grid"]);
    // Two frames may be as large; a sheet of more is held to 640 and says so.
    await media({ times: [3, 9], tile_width: 1000 });
    expect(h.sheets.at(-1)![2]).toBe(1000);
    const many = await media({ times: [3, 9, 15], tile_width: 1000 });
    expect(h.sheets.at(-1)![2]).toBe(640);
    const parts = (r: Awaited<ReturnType<typeof call>>) => (r!.result as { content: { type: string; text?: string }[] }).content;
    expect(parts(many).find((c) => c.type === "text")!.text).toBe("These 3 frames are 640 wide, not 1000: a tile over 640 is for one or two frames (times with one or two entries).");
    // A sheet spread over the file keeps its size and says nothing.
    const spread = await media({ count: 8 });
    expect(h.sheets.at(-1)![2]).toBe(320);
    expect(parts(spread)).toHaveLength(1);
    expect(listTools().find((t) => t.name === "preview_media")!.inputSchema.properties!.tile_width.maximum).toBe(1280);
  });

  it("looks inside an exported file with preview_media file, importing nothing", async () => {
    const h = host();
    const r = await call(h, "tools/call", { name: "preview_media", arguments: { file: "D:/Out/film-16x9.mp4", count: 8, columns: 4 } });
    const content = (r!.result as { content: { type: string; text?: string; data?: string }[] }).content;
    expect(content[0]).toMatchObject({ type: "image", data: "/9j/", mimeType: "image/jpeg" });
    expect(JSON.parse(content[1].text!)).toMatchObject({ file: "D:/Out/film-16x9.mp4", seconds: 46.5, width: 1920 });
    expect(h.sheets.at(-1)).toEqual(["D:/Out/film-16x9.mp4", undefined, 8, 320, 4]);
    expect(h.project.assets).toHaveLength(1);
    expect(await err(h, "preview_media", { file: "x.mp4", asset_id: "a1" })).toMatch(/asset_id or file, not both/);
    expect(await err(h, "preview_media", {})).toMatch(/give asset_id .* or file/);
  });

  it("describes a title's type and a custom speed curve, compactly", async () => {
    const h = host();
    const t = (await run(h, "add_text", { text: "Home", start: 0, duration: 2, style: { font: "Georgia", weight: 300, size: 72, maxWidth: 0.5, letterSpacing: 12, lineHeight: 0.95 } })).added_clips[0];
    expect(t).toMatchObject({ weight: 300, size: 72, style: { font: "Georgia", maxWidth: 0.5, letterSpacing: 12, lineHeight: 0.95 } });
    const plain = (await run(h, "add_text", { text: "Plain", start: 3, duration: 1, style: { maxWidth: 0.9 } })).added_clips[0];
    expect(plain.style).toBeUndefined();
    const v = (await run(h, "add_media_clip", { asset_id: "a1", start: 5, duration: 4 })).added_clips[0];
    const ramped = (await run(h, "set_speed_curve", { clip_id: v.id, points: [{ t: 0, speed: 2 }, { t: 0.5, speed: 0.5 }, { t: 1, speed: 2 }] })).changed_clips[0];
    expect(ramped.speed_curve).toBe("custom");
    expect(ramped.speed_points).toEqual([[0, 2], [0.5, 0.5], [1, 2]]);
  });

  it("answers edits beside compound clips without their timelines, and open_project_file with a summary", async () => {
    const h = host();
    for (const at of [0, 3, 6]) {
      h.project = runCommand(h.project, "add_media_clip", { asset_id: "a1", start: at, duration: 2 });
      h.project = runCommand(h.project, "add_text", { text: `Window ${at}`, start: at, duration: 2 });
      const ids = h.project.tracks.flatMap((t) => t.clips).filter((c) => c.start === at * 30 && c.type !== "compound").map((c) => c.id);
      h.project = runCommand(h.project, "create_compound_clip", { clip_ids: ids, name: `Window ${at}` });
    }
    const r = await call(h, "tools/call", { name: "add_text", arguments: { text: "Title", start: 0, duration: 1 } });
    expect(text(r)).not.toContain("compounds");
    expect(text(r).length).toBeLessThan(600);
    h.exec = ((name: string) => (name === "open_project_file" ? { opened: true, project: describeProject(h.project) } : null)) as unknown as typeof h.exec;
    const opened = await run(h, "open_project_file", { path: "D:/films/cut.json" });
    expect(opened).toEqual({ opened: true, project: expect.objectContaining({ counts: expect.objectContaining({ compounds: 3 }), note: expect.stringContaining("describe_project") }) });
    // The tracks' ids and clip counts, never their clips (ADR-115).
    expect(opened.project.tracks.every((t: { clips: unknown }) => typeof t.clips === "number")).toBe(true);
  });
});

describe("what the Claude film test found (2026-10-20)", () => {
  const run = async (h: ReturnType<typeof host>, name: string, args: unknown) => JSON.parse(text(await call(h, "tools/call", { name, arguments: args })));
  /** Two shots with a 7-frame breath between them, [2, 2.233), and a PiP on the second. */
  const breath = async () => {
    const h = host();
    await run(h, "add_media_clip", { asset_id: "a1", start: 0, duration: 2 });
    await run(h, "add_media_clip", { asset_id: "a1", start: 2.233, duration: 2, in: 3 });
    await run(h, "add_track", { kind: "video", name: "PiP" });
    await run(h, "add_media_clip", { asset_id: "a1", start: 2.5, duration: 1, track_id: h.project.tracks[0].id });
    return h;
  };

  it("lists every clip an app tool moved, and says in a sentence when a gap on the main track closed", async () => {
    // An AI tool whose edit packed the main track (as the magnet did after
    // add_voiceover) and answered in its own words.
    const h = await breath();
    h.ai = (async () => {
      h.project = runCommand(h.project, "close_gaps", { track_id: h.project.tracks.find((t) => t.main)!.id });
      h.project = runCommand(h.project, "move_clip", { clip_id: h.project.tracks[0].clips[0].id, start: 2.267 });
      return [{ clipId: "c_music", gain: 0.7 }];
    }) as unknown as typeof h.ai;
    const r = await call(h, "tools/call", { name: "normalize_loudness", arguments: { clip_ids: ["c_music"] } });
    const parts = (r!.result as { content: { text: string }[] }).content;
    expect(JSON.parse(parts[0].text)).toEqual([{ clip_id: "c_music", gain: 0.7, gain_db: -3.1 }]);
    const moved = JSON.parse(parts[1].text);
    expect(moved.changed_clips.map((c: { start: number }) => c.start)).toEqual([2.267, 2]);
    expect(moved.notes).toEqual(["The main track closed the 0.233 s gap at 2 s: the clip after it moved 0.233 s earlier."]);
  });

  it("says so when an edit closes a gap, and lists nothing extra when the tool's answer already has it", async () => {
    const h = await breath();
    const closed = await run(h, "close_gaps", { track_id: h.project.tracks.find((t) => t.main)!.id });
    expect(closed.notes).toEqual(["The main track closed the 0.233 s gap at 2 s: the clip after it moved 0.233 s earlier."]);
    expect(closed.changed_clips).toHaveLength(1);
    const h2 = await breath();
    const r = await run(h2, "trim_clip", { clip_id: h2.project.tracks.find((t) => t.main)!.clips[0].id, edge: "end", to: 2.1 });
    expect(r.notes).toBeUndefined();
  });
});

describe("what the second Claude film found (ADR-113)", () => {
  it("reads a number a client sent as a string, for commands and app tools, and refuses anything else", async () => {
    // set_speed_ramp hold "1.0" (the client's way of sending 1.0) was
    // refused as "args.hold must be a number".
    const h = host();
    const ok = await call(h, "tools/call", { name: "add_media_clip", arguments: { asset_id: "a1", start: "0", duration: " 4.0 " } });
    expect(JSON.parse(text(ok)).duration).toBe(4);
    const frame = await call(h, "tools/call", { name: "preview_frame", arguments: { at: "1.0" } });
    expect(frame!.result).not.toMatchObject({ isError: true });
    for (const at of ["1.0s", "", "Infinity", "0x10", "soon", "1,5"]) {
      expect(text(await call(h, "tools/call", { name: "split", arguments: { at } }))).toContain("args.at must be a number");
    }
    expect(text(await call(h, "tools/call", { name: "preview_frame", arguments: { at: "later" } }))).toContain("args.at must be a number");
  });
});

describe("what the third Claude film found (ADR-121)", () => {
  it("counts the clips a ripple carried by one amount instead of listing each with its style", async () => {
    // retake_voiceover ripple answered about 40 captions with their whole
    // style, some 4k tokens a retake.
    const h = host();
    h.project = runCommand(h.project, "add_media_clip", { asset_id: "a1", start: 0, duration: 4 });
    const words = Array.from({ length: 8 }, (_, i) => ({ text: `word ${i}`, start: 4 + i * 0.5, end: 4.5 + i * 0.5 }));
    h.project = runCommand(h.project, "add_captions", { captions: words });
    const caps = h.project.tracks[0].clips.map((c) => c.id);
    h.ai = (async () => {
      // The retaken line shortens (the main clip stands in for it), and every caption after it moves 0.3 s earlier.
      h.project = runCommand(h.project, "trim_clip", { clip_id: h.project.tracks.find((t) => t.main)!.clips[0].id, edge: "end", to: 3.7 });
      for (const id of caps) h.project = runCommand(h.project, "move_clip", { clip_id: id, start: (h.project.tracks[0].clips.find((c) => c.id === id)!.start - 9) / 30 });
      return { voice_clip: "c_line", shifted: -0.3 };
    }) as unknown as typeof h.ai;
    const r = await call(h, "tools/call", { name: "normalize_loudness", arguments: { clip_ids: ["c_music"] } });
    const answer = JSON.parse(text(r));
    expect(answer.shifted_clips).toEqual([{ by: -0.3, clips: 8, from: 3.7, to: 7.7, tracks: { [h.project.tracks[0].id]: 8 } }]);
    expect(answer.changed_clips).toHaveLength(1);
    expect(JSON.stringify(answer)).not.toMatch(/word 3/);
  });
});


describe("ungraded previews and shot matching", () => {
  it("validates before and clip IDs for both preview tools and forwards them", async () => {
    const h = host(), frames: unknown[][] = [];
    const frameHost: McpHost = { ...h, frame: async (...args) => { frames.push(args); return "iVBOR"; }, sheet: async (...args) => { frames.push(args); return "/9j/"; } };
    for (const name of ["preview_frame", "preview_frames"]) {
      const base = name === "preview_frame" ? { at: 1 } : { times: [1, 2] };
      for (const invalid of [{ before: "yes" }, { before: 1 }, { before_clip_ids: "a" }, { before_clip_ids: [5] }]) {
        const r = await call(frameHost, "tools/call", { name, arguments: { ...base, ...invalid } });
        expect(r!.result).toMatchObject({ isError: true });
      }
      const r = await call(frameHost, "tools/call", { name, arguments: { ...base, before: true, before_clip_ids: ["a"] } });
      expect(r!.result).not.toHaveProperty("isError");
    }
    expect(frames).toEqual([[1, 640, true, ["a"]], [[1, 2], 320, 4, true, ["a"]]]);
  });

  it("validates matching strength and passes all targets through one async tool", async () => {
    const h = host();
    const args = { reference_clip_id: "ref", clip_ids: ["a", "b"] };
    const good = await call(h, "tools/call", { name: "match_color", arguments: args });
    expect(good!.result).not.toHaveProperty("isError");
    expect(h.aiCalls).toEqual([["matchColor", ["a", "b"], { referenceClipId: "ref", strength: 1, matchSaturation: true }]]);
    const bad = await call(h, "tools/call", { name: "match_color", arguments: { ...args, strength: 2 } });
    expect(bad!.result).toMatchObject({ isError: true });
  });
});
describe("find_clips", () => {
  it("searches titles inside compounds over handleMcp and returns compact read-only rows", async () => {
    const h = host();
    h.project = runCommand(h.project, "add_text", { text: "Sale now", start: 2, duration: 3 });
    const title = h.project.tracks.flatMap((t) => t.clips).find((c) => c.type === "text")!;
    h.project = runCommand(h.project, "create_compound_clip", { clip_ids: [title.id], name: "Ad" });
    const outer = h.project.tracks.flatMap((t) => t.clips).find((c) => c.type === "compound")!;
    const before = h.project;
    const r = await call(h, "tools/call", { name: "find_clips", arguments: { query: "SALE", kind: "text", start: 0, end: 3, limit: 1 } });
    const body = JSON.parse((r!.result as { content: { text: string }[] }).content[0].text);
    expect(body).toMatchObject({ total: 1, shown: 1, clips: [{ clip_id: title.id, name: "Sale now", kind: "text", start: 0, end: 3, compound_clip_id: outer.id }] });
    expect(h.project).toBe(before);
    expect(listTools().find((t) => t.name === "find_clips")?.annotations).toMatchObject({ readOnlyHint: true });
    const bad = await call(h, "tools/call", { name: "find_clips", arguments: { limit: 0 } });
    expect(bad?.result).toMatchObject({ isError: true });
  });
});


it("keeps bulk transition cut results in MCP's compact edit answer and in a batch", async () => {
  const h = host();
  for (let i = 0; i < 3; i++) h.project = runCommand(h.project, "add_media_clip", { asset_id: "a1", start: i * 2, duration: 2 });
  h.exec = (name, args) => {
    const report: CommandReport = {};
    h.project = runCommand(h.project, name, args, report);
    return { ...describeProject(h.project), ...report };
  };
  const r = await call(h, "tools/call", { name: "batch", arguments: { commands: [{ command: "apply_default_transitions", args: {} }] } });
  const body = JSON.parse((r!.result as { content: { text: string }[] }).content[0].text);
  expect(body.cuts.applied).toHaveLength(2);
  expect(body.cuts.skipped[0]).toMatchObject({ reason: "no neighbor" });
  expect(body.changed_clips).toHaveLength(2);
});

it("keeps quiet batch additions in step order and names each adding step", async () => {
  const h = host();
  const r = await handleMcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "batch", arguments: { quiet: true, commands: [
    { command: "add_media_clip", args: { asset_id: "a1", start: 0, duration: 3 } },
    { command: "add_text", args: { text: "Headline", start: 0, duration: 3 } },
    { command: "set_text", args: { clip_id: "$2", text: "Changed" } },
    { command: "add_text", args: { text: "Subhead", start: 0, duration: 3 } },
  ] } } }, h);
  const out = JSON.parse((r!.result as { content: { text: string }[] }).content[0].text);
  expect(out.added_clips).toEqual([out.added_by_step["1"][0], out.added_by_step["2"][0], out.added_by_step["4"][0]]);
  expect(Object.keys(out.added_by_step)).toEqual(["1", "2", "4"]);
  expect(out.added_clips.map((id: string) => h.project.tracks.flatMap((t) => t.clips).find((c) => c.id === id)!.type)).toEqual(["video", "text", "text"]);
});

it("formats internal AI answers only at the MCP boundary", async () => {
  const h: McpHost = host();
  h.ai = async (tool) => tool === "clipTranscript" ? { clipId: "c1", words: [{ text: " to", start: 26.099999999999998, end: 26.23456 }] } : [{ clipId: "c1", lufs: -20.123456, gain: 1.6158931678266677, limitedBy: "peak" }];
  const call = async (name: string, args: unknown) => {
    const r = await handleMcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, h);
    return JSON.parse((r!.result as { content: { text: string }[] }).content[0].text);
  };
  expect(await call("get_transcript", { clip_id: "c1" })).toEqual({ clip_id: "c1", sentences: [{ text: "to", start: 26.1, end: 26.23 }], words: [{ text: "to", start: 26.1, end: 26.235 }] });
  expect(await call("normalize_loudness", { clip_ids: ["c1"] })).toEqual([{ clip_id: "c1", lufs: -20.123, gain: 1.616, gain_db: 4.2, limited_by: "peak", now_lufs: -15.96 }]);
});


it("includes remaining text-overlap findings in a version check", async () => {
  const h: McpHost = host();
  const reports = [{ version: "Film 9x16", reports: [{ rule: "text_overlaps_text", clip_ids: ["head", "sub"], at: 1 }] }];
  h.versionsSheet = async () => ({ image: "iVBOR", text_overlaps: reports });
  const r = await handleMcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "export_versions", arguments: { ratios: ["9:16"], check: true } } }, h);
  const result = r!.result as { content: { type: string; text?: string }[] };
  expect(JSON.parse(result.content.find((c) => c.type === "text")!.text!).text_overlaps).toEqual(reports);
});


it("rounds raw app measurements and imported media at the response boundary", async () => {
  const h: McpHost = host();
  h.importMedia = async () => [{ id: "asset", duration: 8.12345678 }];
  h.seek = () => ({ playhead: 1.23456789 });
  h.fileSheet = async () => ({ image: "jpeg", file: { fps: 29.97002997, frames: [1.23456789] } });
  h.audition = async () => ({ summary: { integrated_lufs: -16.12345678, start: 1.23456789 } });
  const run = async (name: string, args: unknown) => {
    const r = await handleMcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, h);
    const content = (r!.result as { content: { type: string; text?: string }[] }).content;
    return JSON.parse(content.find((c) => c.type === "text")!.text!);
  };
  expect(await run("import_media", { files: [{ src: "speech.wav" }] })).toEqual([{ id: "asset", duration: 8.123 }]);
  expect(await run("seek", { at: 1.23456789 })).toEqual({ playhead: 1.235 });
  expect(await run("preview_media", { file: "film.mp4" })).toEqual({ fps: 29.97, frames: [1.235] });
  expect(await run("preview_audio", { start: 1, audio: false })).toEqual({ integrated_lufs: -16.123, start: 1.235 });
});

it("routes desktop playback proxy tools with a half-size default and clear browser refusal", async () => {
  const h = host();
  const call = (name: string, args: unknown) => handleMcp({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, h);
  const missing = await call("create_proxies", { asset_ids: ["a1"] });
  expect(JSON.stringify(missing)).toContain("not available in the browser build");
  const sizes: unknown[] = [];
  Object.assign(h, { createProxies: async (ids: string[], size: string) => { sizes.push([ids, size]); return [{ asset_id: "a1", proxy: "ready", size, seconds: 2 }]; }, deleteProxies: async () => [{ asset_id: "a1", proxy: "none", seconds: 0.1 }] });
  expect(JSON.stringify(await call("create_proxies", { asset_ids: ["a1"] }))).toContain("ready");
  expect(sizes).toEqual([[["a1"], "half"]]);
  await call("create_proxies", { asset_ids: ["a1"], size: "quarter" });
  expect(sizes[1]).toEqual([["a1"], "quarter"]);
  expect(JSON.stringify(await call("create_proxies", { asset_ids: ["a1"], size: "bad" }))).toContain("isError");
  expect(JSON.stringify(await call("create_proxies", { asset_ids: [] }))).toContain("Choose at least one");
  expect(JSON.stringify(await call("delete_proxies", { asset_ids: ["a1"] }))).toContain("none");
});

it("accepts master seconds for version checks and rejects mixed units and out-of-range times", async () => {
  const h = host();
  h.project = runCommand(h.project, "add_color_clip", { color: "#203040", start: 0, duration: 44 });
  const run = (arguments_: unknown) => call(h, "tools/call", { name: "export_versions", arguments: arguments_ });
  await run({ ratios: ["9:16"], check: true, check_times: [1, 11.5, 29] });
  expect(h.versionCalls.at(-1)).toMatchObject({ times: [1, 11.5, 29] });
  // Film 5 A55 asked for nine moments, silently losing the end card.
  expect((await run({ ratios: ["9:16"], check: true, check_times: [1.5, 5, 14, 18, 23, 28, 36, 41, 43] }))!.result).toMatchObject({ isError: true });
  expect((await run({ ratios: ["9:16"], check: true, check_at: Array(9).fill(0.5) }))!.result).toMatchObject({ isError: true });
  expect((await run({ ratios: ["9:16"], check: true, check_at: [0.5], check_times: [1] }))!.result).toMatchObject({ isError: true });
  expect((await run({ ratios: ["9:16"], check: true, check_times: [45] }))!.result).toMatchObject({ isError: true });
});


it("passes an explicit preview format and preserves the fallback audio MIME and format", async () => {
  const h: McpHost & { auditions: unknown[] } = host();
  h.audition = async (o) => { h.auditions.push(o); return { data: "UklGRg==", mimeType: "audio/wav", summary: { format: "wav", seconds: 1 } }; };
  const r = await call(h, "tools/call", { name: "preview_audio", arguments: { start: 0, format: "m4a" } });
  expect(h.auditions[0]).toMatchObject({ format: "m4a" });
  const content = (r!.result as { content: { type: string; mimeType?: string; text?: string }[] }).content;
  expect(content[0]).toMatchObject({ type: "audio", mimeType: "audio/wav" });
  expect(JSON.parse(content[1].text!)).toEqual({ format: "wav", seconds: 1 });
  expect((await call(h, "tools/call", { name: "preview_audio", arguments: { start: 0, format: "flac" } }))!.result).toMatchObject({ isError: true });
});


it("returns a running job, reuses retries, and collects the complete finished answer", async () => {
  const h: McpHost = host();
  let finish!: (value: unknown) => void, calls = 0;
  h.ai = async () => { calls++; return new Promise(resolve => { finish = resolve; }); };
  const invoke = async (name: string, args: object) => JSON.parse(text(await call(h, "tools/call", { name, arguments: args })));
  const first = await invoke("auto_captions", { wait: 0 });
  expect(first).toMatchObject({ state: "running", tool: "auto_captions", progress: 0 });
  // The next call is spelled out: a small model sent job_status the first tool's arguments.
  expect(first.note).toContain(`job_status with {"job_id":"${first.job_id}","wait":45}`);
  const retry = await invoke("auto_captions", {});
  expect(retry.job_id).toBe(first.job_id);
  expect(calls).toBe(1);
  const answer = { words: ["Every", "word"], audio_seconds: 36, elapsed_seconds: 12 };
  finish(answer);
  // Let registry completion and the original MCP answer settle.
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(await invoke("job_status", { job_id: first.job_id })).toMatchObject({ state: "done", result: answer });
  const [row] = (await invoke("job_status", {})) as Record<string, unknown>[];
  expect(row).toMatchObject({ job_id: first.job_id, state: "done", note: expect.stringContaining("has its answer") });
  expect(row.result).toBeUndefined();
});

it("holds edits, and tools that open a project, while a style is being made", async () => {
  const base = host(), opened: boolean[] = [];
  let finish!: (value: unknown) => void, busy: string | undefined;
  const h: McpHost = { ...base, busy: () => busy, autoEdit: async (_tool, _args, opening) => { opened.push(!!opening); return opening ? undefined : new Promise((resolve) => { busy = "Styling the edit"; finish = (v) => { busy = undefined; resolve(v); }; }); } };
  const invoke = async (name: string, args: object) => text(await call(h, "tools/call", { name, arguments: args }));
  const { job_id } = JSON.parse(await invoke("apply_edit_style", { style: "clean", wait: 0 }));
  expect(await invoke("make_short", { asset_id: "a1" })).toContain("still at work");
  expect(await invoke("undo", {})).toContain("still at work");
  expect(opened).toEqual([false]);
  // Looking, asking after the job and stopping it go on.
  expect(JSON.parse(await invoke("describe_project", {}))).toHaveProperty("name");
  expect(JSON.parse(await invoke("job_status", { job_id }))).toMatchObject({ state: "running" });
  finish({ done: true });
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(await invoke("undo", {})).not.toContain("still at work");
});

it("describe_project with a kind and fields answers both", async () => {
  const h = host();
  h.exec("add_text", { text: "Hello there", start: 0, duration: 2 });
  const r = text(await call(h, "tools/call", { name: "describe_project", arguments: { kind: "text", fields: ["text"] } }));
  expect(r).toContain("Hello there");
});

it("cancel_job aborts the host work and job_status never publishes its late answer", async () => {
  const base = host();
  let signal!: AbortSignal, finish!: (value: unknown) => void;
  const h: McpHost = { ...base, runJob: async (context, work) => { signal = context.signal; return work(); }, ai: async () => new Promise(resolve => { finish = resolve; }) };
  const invoke = async (name: string, args: object) => JSON.parse(text(await call(h, "tools/call", { name, arguments: args })));
  const first = await invoke("get_transcript", { clip_id: "c1", wait: 0 });
  expect(await invoke("cancel_job", { job_id: first.job_id })).toMatchObject({ state: "canceled" });
  expect(signal.aborted).toBe(true);
  finish({ words: ["late"] });
  await new Promise(resolve => setTimeout(resolve, 0));
  expect(await invoke("job_status", { job_id: first.job_id })).toMatchObject({ state: "canceled" });
  expect((await invoke("job_status", { job_id: first.job_id })).result).toBeUndefined();
});

describe("MCP shot log surface", () => {
  it("forwards all five tools, preserving plain screenplay text and job responses", async () => {
    const h: McpHost = host();
    const seen: unknown[] = [];
    h.shotLog = async (name, args) => { seen.push([name, args]); return name === "get_shot_log" ? "00:05.00          CUT" : { asset_id: "a1", complete: false }; };
    for (const [name, args] of [
      ["analyze_footage", { asset_id: "a1", interval: 8, wait: 0 }], ["get_shot_log", { clip_id: "clip" }],
      ["find_shots", { query: "NASA" }], ["suggest_edit_points", { asset_id: "a1", ranges: [{ start: 2, end: 4 }] }], ["describe_moment", { asset_id: "a1", time: 3, span: 1 }],
    ] as const) {
      const r = await call(h, "tools/call", { name, arguments: args });
      expect((r!.result as { isError?: boolean }).isError).not.toBe(true);
      expect(seen.at(-1)).toEqual([name, args]);
      if (name === "get_shot_log") expect(text(r)).toBe("00:05.00          CUT");
    }
  });
  it("rejects invalid ranges, intervals and formats before calling the host; hosts without shot logs explain desktop", async () => {
    const h = host();
    for (const [name, args] of [["analyze_footage", { asset_id: "a1", interval: 3 }], ["find_shots", { query: "NASA", limit: 101 }], ["get_shot_log", { asset_id: "a1", format: "html" }], ["suggest_edit_points", { ranges: [{ start: -1, end: 3 }] }], ["describe_moment", { time: -1 }]] as const) expect((await call(h, "tools/call", { name, arguments: args }))!.result).toMatchObject({ isError: true });
    expect(text(await call(h, "tools/call", { name: "analyze_footage", arguments: { asset_id: "a1" } }))).toContain("Shot logs need the desktop app");
  });
});

// What the blind documentary test found in the tool layer (ADR-148).
describe("what a blind documentary test found", () => {
  const invoke = async (h: McpHost, name: string, args: object) => JSON.parse(text(await call(h, "tools/call", { name, arguments: args })));

  it("does not hand a second call of a long tool the first call's job", async () => {
    const h: McpHost = host();
    const finish: ((value: unknown) => void)[] = [], asked: unknown[] = [];
    h.ai = async (_tool, target) => { asked.push(target); return new Promise(resolve => { finish.push(resolve); }); };
    const first = await invoke(h, "split_scenes", { clip_id: "c_reel_1", wait: 0 });
    // A tool that edits, asked for something else while at work: told it was not started, by job.
    const other = await call(h, "tools/call", { name: "split_scenes", arguments: { clip_id: "c_reel_2", wait: 0 } });
    expect(other!.result).toMatchObject({ isError: true });
    expect(text(other)).toContain(`split_scenes is still at work on an earlier call (job ${first.job_id}`);
    expect(text(other)).toContain("so it was not started");
    expect(asked).toEqual(["c_reel_1"]);
    // The same call again still follows its job.
    expect((await invoke(h, "split_scenes", { clip_id: "c_reel_1", wait: 0 })).job_id).toBe(first.job_id);
    // Given a wait, the other call takes its turn: it starts once the first is done.
    const second = invoke(h, "split_scenes", { clip_id: "c_reel_2", wait: 5 });
    await new Promise(resolve => setTimeout(resolve, 0));
    expect(asked).toEqual(["c_reel_1"]);
    finish[0]({ cuts: [1] });
    for (let i = 0; i < 100 && asked.length < 2; i++) await new Promise(resolve => setTimeout(resolve, 10));
    expect(asked).toEqual(["c_reel_1", "c_reel_2"]);
    finish[1]({ cuts: [2, 3] });
    expect(await second).toEqual({ cuts: [2, 3] });
  });

  it("lets tools that only look run side by side: a shot list does not shut other looks out", async () => {
    const done: ((value: { image: string; shots: unknown; total: number }) => void)[] = [];
    const h = { ...host(), mediaShots: async () => new Promise<{ image: string; shots: unknown; total: number }>(resolve => { done.push(resolve); }) };
    const list = await invoke(h, "preview_media", { asset_id: "a1", shots: true, wait: 0 });
    expect(list.state).toBe("running");
    // Frames of the same file meanwhile: answered, not refused and not the shot list's job.
    const frames = await call(h, "tools/call", { name: "preview_media", arguments: { asset_id: "a1", times: [1, 2] } });
    expect((frames!.result as { content: { type: string }[] }).content[0].type).toBe("image");
    expect(h.sheets.at(-1)).toEqual(["a1", [1, 2], 320, 4]);
    // The same shot list again follows its job; another file's is a job of its own.
    expect((await invoke(h, "preview_media", { asset_id: "a1", shots: true, wait: 0 })).job_id).toBe(list.job_id);
    expect((await invoke(h, "preview_media", { asset_id: "a2", shots: true, wait: 0 })).job_id).not.toBe(list.job_id);
    done.forEach((d) => d({ image: "/9j/", shots: [], total: 0 }));
  });
  it("looks at a long shot more than once, because a dissolve is not a cut the list finds", () => {
    const looks = shotLooks([{ start: 0, end: 4 }, { start: 4, end: 14 }, { start: 14, end: 50 }]);
    // One tile at the middle of a short shot, two for 10 s, six at most for 36 s.
    expect(looks.map((l) => l.of)).toEqual([1, 2, 2, 6, 6, 6, 6, 6, 6]);
    expect(looks.slice(0, 3).map((l) => l.at)).toEqual([2, 6.5, 11.5]);
    expect(looks.slice(3).map((l) => l.at)).toEqual([17, 23, 29, 35, 41, 47]);
    // A sheet holds whole shots: the one that would pass its tiles is the next call's.
    const many = Array.from({ length: 30 }, (_, i) => ({ start: i * 12, end: i * 12 + 12 }));
    const sheet = shotLooks(many, 9);
    expect(sheet).toHaveLength(8);
    expect(sheet.at(-1)!.shot).toBe(many[3]);
    expect(shotLooks([{ start: 0, end: 60 }], 4)).toHaveLength(6);
  });

  it("job_status hands a finished job's picture over as a picture, not as text", async () => {
    let finish!: (value: { image: string; shots: unknown; total: number }) => void;
    const h: McpHost = { ...host(), mediaShots: async () => new Promise(resolve => { finish = resolve; }) };
    const job = await invoke(h, "preview_media", { asset_id: "a1", shots: true, wait: 0 });
    finish({ image: "/9j/4AAQ", shots: [{ n: 1, start: 0, end: 4 }], total: 1 });
    await new Promise(resolve => setTimeout(resolve, 0));
    const r = await call(h, "tools/call", { name: "job_status", arguments: { job_id: job.job_id } });
    const content = (r!.result as { content: { type: string; text?: string; data?: string }[] }).content;
    expect(content.map((c) => c.type)).toEqual(["text", "image"]);
    expect(content[1].data).toBe("/9j/4AAQ");
    // The text is the status and the shot list, with none of the picture in it.
    expect(content[0].text).not.toContain("/9j/");
    expect(JSON.parse(content[0].text!)).toMatchObject({ state: "done", result: { shots: [{ n: 1, start: 0, end: 4 }], total: 1 } });
  });
  it("job_status waits for a job when asked, one call instead of a poll", async () => {
    const h: McpHost = host();
    let finish!: (value: unknown) => void;
    h.ai = async () => new Promise(resolve => { finish = resolve; });
    const job = await invoke(h, "get_transcript", { clip_id: "c1", wait: 0 });
    expect((await invoke(h, "job_status", { job_id: job.job_id })).state).toBe("running");
    const waited = invoke(h, "job_status", { job_id: job.job_id, wait: 5 });
    finish({ words: [{ text: " Done.", start: 0, end: 0.4 }] });
    expect(await waited).toMatchObject({ state: "done", result: { sentences: [{ text: "Done.", start: 0, end: 0.4 }] } });
  });

  it("answers a transcript as sentences with the pause after each, and the words unless told not", async () => {
    const h: McpHost = host();
    const w = (t: string, start: number, end: number) => ({ text: t, start, end });
    h.ai = async () => ({ clipId: "c1", model: "base.en", words: [w(" Not", 5.8, 6.1), w(" quite.", 6.1, 6.56), w(" They", 6.62, 6.8), w(" differ", 6.8, 7.2), w(" So", 9, 9.2), w(" what", 9.2, 9.4), w(" then?", 9.4, 11.9)] });
    const full = await invoke(h, "get_transcript", { clip_id: "c1" });
    // A sentence ends at its punctuation, or at a long pause where there is none; the last word's end is where it was said, not where the silence ends.
    expect(full.sentences).toEqual([{ text: "Not quite.", start: 5.8, end: 6.56, pause_after: 0.06 }, { text: "They differ", start: 6.62, end: 7.2, pause_after: 1.8 }, { text: "So what then?", start: 9, end: 10.05 }]);
    expect(full.words).toHaveLength(7);
    expect(await invoke(h, "get_transcript", { clip_id: "c1", words: false })).not.toHaveProperty("words");
  });

  it("answers a reel's shot list from preview_media, and says where it cannot", async () => {
    const asked: unknown[] = [];
    const h: McpHost = { ...host(), mediaShots: async (id, o) => { asked.push([id, o]); return { image: "/9j/", shots: [{ n: 1, start: 0, end: 4.2 }, { n: 2, start: 4.2, end: 9 }], total: 60, more_from: 9 }; } };
    const r = await call(h, "tools/call", { name: "preview_media", arguments: { asset_id: "a1", shots: true, from: 0 } });
    const content = (r!.result as { content: { type: string; text?: string }[] }).content;
    expect(content[0].type).toBe("image");
    expect(JSON.parse(content[1].text!)).toMatchObject({ shots: [{ n: 1, start: 0, end: 4.2 }, { n: 2, start: 4.2, end: 9 }], total: 60, more: "shots past 9 s: call again with from 9" });
    expect(asked).toEqual([["a1", { from: 0, tileWidth: 240, columns: 6 }]]);
    expect(text(await call(host(), "tools/call", { name: "preview_media", arguments: { asset_id: "a1", shots: true } }))).toContain("cannot find a file's shots");
    expect(text(await call(h, "tools/call", { name: "preview_media", arguments: { shots: true } }))).toContain("shots needs asset_id");
  });

  it("says where a normalized clip's loudness is now, not only where it was", async () => {
    const h: McpHost = host();
    h.ai = async () => [{ clipId: "c1", lufs: -15.68, gain: 1.0839, limitedBy: null }];
    expect(await invoke(h, "normalize_loudness", { clip_ids: ["c1"], target: -15 })).toEqual([{ clip_id: "c1", lufs: -15.68, gain: 1.084, limited_by: null, gain_db: 0.7, now_lufs: -14.98 }]);
  });
});
