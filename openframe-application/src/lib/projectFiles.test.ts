import { expect, it } from "vitest";
import { createProject, normalizeProject } from "./project/defaults";
import { familiesOf, resolveProjectPath, rewriteProjectPaths } from "./projectFiles";
it("lists each family once, from hidden tracks, single words and compound clips too", () => {
  const text = (font: string, word?: string) => ({ type: "text", text: "Two words", start: 0, duration: 30, style: { font, ...(word ? { runs: [{ start: 0, end: 3, font: word }] } : {}) } });
  const p = normalizeProject({
    tracks: [{ kind: "video", main: true, clips: [text("Anton", "Mine")] }, { kind: "video", hidden: true, clips: [text("Anton")] }],
    compounds: [{ id: "k", name: "Card", tracks: [{ kind: "video", main: true, clips: [text("Theirs")] }] }],
  });
  expect(familiesOf(p).sort()).toEqual(["Anton", "Mine", "Theirs"]);
});
it("resolves relative paths without changing absolute locations", () => {
  expect(resolveProjectPath("media/a.gif", "C:/edits/project.json")).toBe("C:/edits/media/a.gif");
  expect(resolveProjectPath("../a.gif", "/edits/folder/project.json")).toBe("/edits/a.gif");
  expect(resolveProjectPath("https://example.test/a", "/edits/p.json")).toBe("https://example.test/a");
});
it("rewrites media paths recursively without mutating the document", () => {
  const p = createProject(); p.luts = [{ id: "lut", name: "Look", src: "look.cube", size: 2, kind: "3d" }];
  const q = rewriteProjectPaths(p, s => `media/${s}`);
  expect(q.luts?.[0].src).toBe("media/look.cube"); expect(p.luts[0].src).toBe("look.cube"); expect(q.name).toBe(p.name);
});
