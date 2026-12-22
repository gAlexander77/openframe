// The MCP guide, live: through window.videoEditor.mcp, as a client sees it.
// initialize names the guide and offers prompts; tools carry titles and
// hints; help answers a playbook and a tool; list_catalog has an index and
// sections; a prompt comes back filled in; guide and catalog resources
// read; and the new commands work over MCP (set_fades in seconds,
// set_picture, duplicate_clips). The list is short, and every tool that is
// not in it still runs, by its own name or through call_tool (ADR-157).
async (page) => {
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.reload();
  await page.waitForFunction(() => !!window.videoEditor);
  await page.locator(".create-card").click();
  await page.locator(".timeline-panel").waitFor();
  const rpc = (method, params = {}) => page.evaluate(([method, params]) => window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method, params }), [method, params]);
  const call = async (name, args = {}) => {
    const r = await rpc("tools/call", { name, arguments: args });
    const text = r.result?.content?.[0]?.text ?? "";
    if (r.result?.isError) throw new Error(`${name}: ${text}`);
    try {
      return JSON.parse(text);
    } catch {
      return text;
    }
  };
  const details = {};
  const init = await rpc("initialize");
  // The instructions point at help; help's overview is the guide (ADR-095).
  const overview = (await rpc("tools/call", { name: "help", arguments: {} })).result.content[0].text;
  details.initialize = { ok: !!init.result.capabilities.prompts && /Call help first/.test(init.result.instructions) && /list_catalog/.test(overview) };
  const tools = (await rpc("tools/list")).result.tools;
  const byName = Object.fromEntries(tools.map((t) => [t.name, t]));
  details.hints = { ok: tools.every((t) => t.title && t.annotations) && byName.preview_frames.annotations.readOnlyHint && byName.delete_clips.annotations.destructiveHint, count: tools.length };
  const ad = await call("help", { topic: "ad" });
  const tool = await call("help", { topic: "set_picture" }), older = await call("help", { topic: "set_canvas_fill" });
  details.help = { ok: /end_card/.test(ad) && /canvas_fill/.test(tool) && /Example/.test(tool) && /set_picture/.test(older) };
  const index = await call("list_catalog");
  const effects = await call("list_catalog", { section: "effects" });
  details.catalog = { ok: index.sections.includes("sound_effects") && index.text_templates.includes("lowerThird") && effects.some((e) => e.id === "glow" && e.params.threshold), sections: index.sections.length };
  const prompt = await rpc("prompts/get", { name: "make_ad", arguments: { product: "A trail running shoe" } });
  details.prompt = { ok: /trail running shoe/.test(prompt.result.messages[0].content.text) };
  const guide = await rpc("resources/read", { uri: "guide://epic_edit" });
  const cat = await rpc("resources/read", { uri: "catalog://all" });
  details.resources = { ok: /analyze_music/.test(guide.result.contents[0].text) && JSON.parse(cat.result.contents[0].text).fonts.builtin.length > 5 };
  const proj = await call("describe_project");
  await call("add_color_clip", { color: "#204060", start: 0, duration: 4 });
  const origin = await page.evaluate(() => location.origin);
  const [m] = await call("import_media", { files: [{ src: origin + "/fixtures/media/music-30s.mp3", name: "music-30s.mp3" }] });
  const added = await call("add_media_clip", { asset_id: m.id, start: 0, duration: 4 });
  const music = added.added_clips.find((c) => c.type === "audio");
  const faded = await call("set_fades", { clip_ids: [music.id], fade_in: 0.5, fade_out: 1.5 });
  const color = (await call("describe_project")).tracks.flatMap((t) => t.clips).find((c) => c.type === "color");
  await call("set_picture", { clip_ids: [color.id], blend: "screen" });
  const dup = await call("duplicate_clips", { clip_ids: [color.id] });
  // Three lists: the usual one, a shorter one for a small model (ADR-149)
  // and every tool (ADR-157). call_tool runs one that was not offered.
  const offered = (set) => page.evaluate((set) => window.videoEditor.mcp({ jsonrpc: "2.0", id: 1, method: "tools/list" }, set).then((r) => r.result.tools), set);
  const [core, full] = [await offered("core"), await offered("full")];
  const size = (list) => JSON.stringify(list).length;
  const through = await call("call_tool", { name: "set_blend", arguments: { clip_ids: [dup.added_clips[0].id], mode: "multiply" } });
  details.short = { ok: core.length < 60 && core.some((t) => t.name === "call_tool") && !core.some((t) => t.name === "set_blend") && size(core) < size(tools) * 0.6 && tools.length < 110 && !byName.set_blend && size(tools) < size(full) * 0.7 && full.some((t) => t.name === "set_blend") && through.changed_clips[0].blend === "multiply", tools: core.length, bytes: size(core), listed: tools.length, listed_bytes: size(tools), all: full.length, all_bytes: size(full) };
  details.commands = { ok: faded.changed_clips[0].fade_in === 0.5 && faded.changed_clips[0].fade_out === 1.5 && dup.added_clips[0].start === 4 && dup.added_clips[0].blend === "screen", name: proj.name };
  // A variant to work by hand: the copy opens, the original stays saved.
  const copy = await call("save_project_copy", { name: `${proj.name} 16x9` });
  const now = await call("describe_project");
  const saved = (await call("list_projects")).map((x) => x.name);
  details.copy = { ok: copy.open === `${proj.name} 16x9` && now.name === `${proj.name} 16x9` && saved.includes(proj.name) && saved.includes(`${proj.name} 16x9`) && now.tracks.flatMap((t) => t.clips).length >= 3 };
  return { ok: Object.values(details).every((d) => d.ok), details };
};
