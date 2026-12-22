import { readFileSync, writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { validate, type JsonSchema } from "./commands";
import { guide, handleMcp, instructions, listTools, type McpHost } from "./mcp";
import { agentPlaybook, DESIGN, EXAMPLES, UNLISTED, fullCatalog, groupOf, helpText, HELP_TOPICS, promptMessages, PROMPTS, TOOL_GROUPS, toolReference } from "./mcpGuide";

const tools = listTools();
// The docs live beside the app, at the repository root.
const DOC = "../docs/MCP tools.md";

describe("the MCP guide", () => {
  it("files every tool in a group, and groups only tools that exist", () => {
    expect(tools.filter((t) => groupOf(t.name) === "More").map((t) => t.name)).toEqual([]);
    const names = new Set(tools.map((t) => t.name));
    expect(TOOL_GROUPS.flatMap((g) => g.tools).filter((n) => !names.has(n))).toEqual([]);
  });

  it("gives every tool a title and hints, and only read tools are read-only", () => {
    // A hint is given where it departs from the spec's default: read-only
    // tools say so; the rest say whether they destroy (default true).
    for (const t of tools) {
      expect(t.title, t.name).toBeTruthy();
      expect(t.annotations.readOnlyHint === true || typeof t.annotations.destructiveHint === "boolean", t.name).toBe(true);
    }
    expect(tools.find((t) => t.name === "describe_project")!.annotations).toEqual({ readOnlyHint: true, openWorldHint: false });
    expect(tools.find((t) => t.name === "delete_clips")!.annotations).toEqual({ destructiveHint: true, openWorldHint: false });
    expect(tools.find((t) => t.name === "add_text")!.annotations).toEqual({ destructiveHint: false, openWorldHint: false });
    expect(tools.find((t) => t.name === "import_media")!.annotations).toEqual({ destructiveHint: false });
  });

  it("explains every parameter, nested ones included: an unexplained field is one a model guesses", () => {
    const bare: string[] = [];
    const walk = (tool: string, s: JsonSchema, at: string) => {
      for (const [k, p] of Object.entries(s.properties ?? {})) {
        if (!p.description) bare.push(`${tool} ${at}${k}`);
        if (p.properties) walk(tool, p, `${at}${k}.`);
        if (p.items?.properties) walk(tool, p.items, `${at}${k}[].`);
      }
    };
    for (const t of tools) walk(t.name, t.inputSchema, "");
    expect(bare).toEqual([]);
  });

  it("names only listed tools, or shows the call_tool that runs one: in the guide, the playbooks and what the checks say", () => {
    const names = new RegExp(`(call_tool |command )?\\b(${Object.keys(UNLISTED).filter((n) => n.includes("_")).join("|")})\\b`, "g");
    // highlight_words is set_caption_look's parameter now.
    const old = (text: string) => [...text.matchAll(names)].filter((m) => !m[1] && m[2] !== "highlight_words").map((m) => m[2]);
    for (const topic of HELP_TOPICS) if (topic !== "overview") expect(old(helpText(topic, tools, guide())), topic).toEqual([]);
    expect(old(guide())).toEqual([]);
    // Findings and errors: the words a model acts on next. Comments are ours.
    for (const f of ["designCheck", "analysis/edges", "voiceReview", "behind", "animatable", "musicCut", "epic", "jobs", "overlays", "project/splitEdit"])
      expect(old(readFileSync(`src/lib/${f}.ts`, "utf8").split("\n").filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join("\n")), f).toEqual([]);
    // Listed tools' own words, and their parameters'.
    const said = tools.filter((t) => !(t.name in UNLISTED)).flatMap((t) => old(JSON.stringify([t.description, t.inputSchema])).map((n) => `${t.name}: ${n}`));
    expect(said).toEqual([]);
  });

  it("has examples that pass their tool's own schema, one for every listed tool that takes something", () => {
    expect(tools.filter((t) => !(t.name in UNLISTED) && (t.inputSchema.required ?? []).length && !EXAMPLES[t.name]).map((t) => t.name)).toEqual([]);
    for (const [name, args] of Object.entries(EXAMPLES)) {
      const t = tools.find((x) => x.name === name);
      expect(t, name).toBeDefined();
      expect(validate(args, t!.inputSchema), name).toEqual([]);
    }
  });

  it("answers every topic and every tool, and says what exists when asked wrong", () => {
    for (const topic of HELP_TOPICS) expect(helpText(topic, tools, guide()).length).toBeGreaterThan(100);
    for (const t of tools) expect(helpText(t.name, tools, guide())).toContain(`## ${t.name}`);
    expect(() => helpText("efects", tools, guide())).toThrow("Topics:");
  });

  it("serves a catalog index and each section, and searches stickers", () => {
    const index = fullCatalog() as { sections: string[] };
    for (const s of index.sections) expect(fullCatalog(s)).toBeTruthy();
    expect((fullCatalog("effects") as { id: string; params: object }[]).find((e) => e.id === "glow")!.params).toHaveProperty("threshold");
    expect((fullCatalog("stickers", "fire") as unknown[]).length).toBeGreaterThan(0);
    expect(() => fullCatalog("colours")).toThrow("No catalog section");
  });

  it("gives the design rules once: the playbooks point to the design topic, a prompt carries them (ADR-105)", () => {
    // The Claude film test read the same 1.2k-token block in ad, epic_edit,
    // social_short and design.
    const rule = DESIGN.split("\n")[1];
    for (const topic of ["ad", "epic_edit", "documentary", "social_short", "voiceover"]) {
      const text = helpText(topic, tools, guide());
      expect(text, topic).not.toContain(rule);
      if (topic !== "voiceover") expect(text, topic).toContain("help topic design");
    }
    expect(helpText("design", tools, guide())).toContain(rule);
    for (const p of PROMPTS) expect(promptMessages(p.name, { product: "x", theme: "x", story: "x", media: "x" }).messages[0].content.text, p.name).toContain(rule);
    expect(agentPlaybook().split(rule)).toHaveLength(2);
  });

  it("lists a title's style fields under add_text alone; other tools name them there (ADR-105)", () => {
    const voice = helpText("add_voiceover", tools, guide());
    expect(voice).not.toContain("`caption_style.size`");
    expect(voice).toMatch(/`caption_style` \|.*help add_text/);
    expect(helpText("add_text", tools, guide())).toContain("`style.size`");
    for (const name of ["set_text", "add_captions"]) expect(helpText(name, tools, guide()), name).not.toContain("`style.size`");
  });

  it("fills a prompt with the user's details, and asks for what it needs", () => {
    const m = promptMessages("make_ad", { product: "A steel water bottle, 20% off", shape: "9:16" });
    expect(m.messages[0].content.text).toContain("- product: A steel water bottle, 20% off");
    expect(m.messages[0].content.text).toContain("end_card");
    expect(() => promptMessages("make_ad", {})).toThrow("needs product");
    expect(PROMPTS.map((p) => p.name)).toEqual(["make_ad", "epic_edit", "documentary", "social_short"]);
    // The documentary prompt carries its playbook: the cut is made on the transcript, the joins with jl_cut.
    expect(promptMessages("documentary", { story: "A potter and her studio" }).messages[0].content.text).toMatch(/get_transcript[\s\S]*jl_cut/);
  });

  it("speaks prompts and guides over MCP", async () => {
    const host = {} as McpHost;
    const call = (method: string, params: Record<string, unknown> = {}) => handleMcp({ jsonrpc: "2.0", id: 1, method, params }, host);
    const init = (await call("initialize")) as { result: { capabilities: object } };
    expect(init.result.capabilities).toHaveProperty("prompts");
    const listed = (await call("prompts/list")) as { result: { prompts: unknown[] } };
    expect(listed.result.prompts).toHaveLength(4);
    const got = (await call("prompts/get", { name: "epic_edit", arguments: { theme: "a ski season" } })) as { result: { messages: { content: { text: string } }[] } };
    expect(got.result.messages[0].content.text).toContain("analyze_music");
    const guide = (await call("resources/read", { uri: "guide://ad" })) as { result: { contents: { text: string }[] } };
    expect(guide.result.contents[0].text).toContain("end_card");
    const help = (await call("tools/call", { name: "help", arguments: { topic: "set_fades" } })) as { result: { content: { text: string }[] } };
    expect(help.result.content[0].text).toContain("fade_in");
  });

  it("keeps docs/MCP tools.md and docs/Agent playbook.md in step with the tools", () => {
    for (const [file, want] of [[DOC, toolReference(tools, instructions(), guide())], ["../docs/Agent playbook.md", agentPlaybook()]]) {
      if (process.env.UPDATE_MCP_DOCS) writeFileSync(file, want);
      const have = readFileSync(file, "utf8").replace(/\r\n/g, "\n");
      // Out of date: run UPDATE_MCP_DOCS=1 npx vitest run src/lib/mcpGuide.test.ts
      expect(have, file).toBe(want);
    }
  });
});
