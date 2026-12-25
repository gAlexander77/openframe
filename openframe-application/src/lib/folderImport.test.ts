import { expect, it } from "vitest";
import { FOLDER_MAX, folderQuestion, folderRefusal, folderSummary, planFolder } from "./folderImport";

const f = (path: string, size = 10) => ({ path, size });

it("takes media, LUTs and fonts in reading order, and names media folders by their path", () => {
  const { take, skipped } = planFolder({ name: "Trip", files: [f("notes.txt"), f("Day 10/a.mp4"), f("Day 2/b.MOV"), f("Day 2/raw/c.wav"), f("look.cube"), f("title.ttf"), f("cover.jpg")] });
  expect(take.map((t) => [t.path, t.folder])).toEqual([
    ["cover.jpg", "Trip"],
    ["Day 2/b.MOV", "Trip/Day 2"],
    ["Day 2/raw/c.wav", "Trip/Day 2/raw"],
    ["Day 10/a.mp4", "Trip/Day 10"],
    ["look.cube", "Trip"],
    ["title.ttf", "Trip"],
  ]);
  expect(skipped).toEqual(["notes.txt"]);
});

it("says nothing about what the system left there", () => {
  const { take, skipped } = planFolder({ name: "Card", files: [f(".DS_Store"), f("DCIM/._clip.mp4"), f("DCIM/Thumbs.db"), f("desktop.ini"), f("__MACOSX/clip.mp4"), f(".git/config"), f("$RECYCLE.BIN/x.mp4"), f("DCIM/clip.mp4"), f("My thumbs.db.txt")] });
  expect(take.map((t) => t.path)).toEqual(["DCIM/clip.mp4"]);
  expect(skipped).toEqual(["My thumbs.db.txt"]);
});

it("uses the media folder that is there, whatever its case", () => {
  const { take } = planFolder({ name: "trip", files: [f("a.mp4"), f("DAY 1/b.mp4"), f("day 1/c.mp4")] }, ["Trip", "Other"]);
  expect(take.map((t) => t.folder)).toEqual(["Trip", "trip/DAY 1", "trip/DAY 1"]);
});

it("keeps a media folder's name within what the project takes", () => {
  const deep = Array.from({ length: 12 }, (_, i) => `a long folder ${i}`).join("/");
  const [t] = planFolder({ name: "Trip", files: [f(`${deep}/a.mp4`)] }).take;
  expect(t.folder).toHaveLength(80);
  expect(t.folder.endsWith("/a long folder 11")).toBe(true);
  expect(planFolder({ name: "", files: [f("a.mp4")] }).take[0].folder).toBe("Folder");
});

it("refuses what is too much or nothing, and asks with numbers", () => {
  const many = Array.from({ length: FOLDER_MAX + 1 }, (_, i) => f(`${i}.jpg`));
  expect(folderRefusal({ name: "All", files: many }, many)).toContain("2,001 files to import, and one import takes up to 2,000");
  expect(folderRefusal({ name: "C", files: [], cut: true }, [])).toContain("more than 20,000 files");
  expect(folderRefusal({ name: "Docs", files: [f("a.txt")] }, [])).toContain("no video, audio");
  expect(folderRefusal({ name: "Trip", files: many }, many.slice(1))).toBeUndefined();
  expect(folderQuestion("Trip", [f("a", 3e9), f("b", 4e8)])).toBe("“Trip” has 2 files to import (3.4 GB).");
});

it("sums up what came of it once", () => {
  expect(folderSummary("Trip", 24, 0, [])).toBe("Imported 24 files from “Trip”.");
  expect(folderSummary("Trip", 1, 3, ["x/notes.txt", "b.xlsx", "c.pdf", "d.doc"])).toBe("Imported 1 file from “Trip”. 3 files were already in the project. Skipped 4 files that can't be imported: notes.txt, b.xlsx and 2 more.");
  expect(folderSummary("Trip", 0, 1, [])).toBe("Nothing new in “Trip”. 1 file was already in the project.");
});
